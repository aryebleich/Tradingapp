// Scheduled exports (EXPORT-01): trades, profit and loss, and open tax lots as CSV files, made every week or month
// and kept in the app to download. Nothing is emailed. A file is deleted when 24 newer periods exist or the account closes.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime, nyAt, addDays } from '../core/time.js';
import { pushToUser } from '../messaging/webpush.js';
import { realizedGains } from './tax.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), r2 = x => Math.round(x * 100) / 100, r6 = x => Math.round(x * 1e6) / 1e6;
export const EVERY = ['off', 'weekly', 'monthly'], KINDS = { trades: 'Trades', pnl: 'Profit and loss', lots: 'Open tax lots' }, KEEP = 24;
// A cell that starts with = + - @ could run as a formula in a spreadsheet; numbers are written as numbers.
const cell = v => { if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''; let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = rows => rows.map(r => r.map(cell).join(',')).join('\n') + '\n';

// The last full week (Saturday to Friday) or month before `today`.
export function lastPeriod(every, today) {
  if (every === 'monthly') { const to = addDays(today.slice(0, 7) + '-01', -1); return { from: to.slice(0, 7) + '-01', to }; }
  const back = (new Date(today + 'T12:00:00Z').getUTCDay() + 1) % 7 + 1, to = addDays(today, -back); // the Friday before
  return { from: addDays(to, -6), to };
}
export function build(fills, equity, { from, to }) {
  const start = nyAt(from, 0), end = nyAt(addDays(to, 1), 0), day = t => nyTime(t).day, inside = t => t >= start && t < end;
  const past = fills.filter(f => f.at < end), accounts = [...new Set(past.map(f => f.account).concat(equity.map(e => e.account)))].sort();
  const trades = [['Date', 'Account', 'Symbol', 'Side', 'Quantity', 'Price', 'Amount', 'Placed by']], pnl = [['Account', 'Symbol', 'Realized gain or loss', 'Of that short-term', 'Of that long-term', 'Sales', 'Wash-sale flag']], lots = [['Account', 'Symbol', 'Type', 'Quantity', 'Opened', 'Price', 'Cost or proceeds', 'Term if sold on ' + to]];
  for (const f of past) if (inside(f.at)) trades.push([day(f.at), f.account, f.symbol, f.side, +f.qty, +f.price, r2(f.qty * f.price), f.source]);
  for (const a of accounts) {
    const open = [], by = new Map();
    for (const g of realizedGains(past.filter(f => f.account === a), open)) if (inside(g.sold)) { const s = by.get(g.symbol) || { gain: 0, st: 0, lt: 0, n: 0, wash: false }; s.gain += g.gain; s[g.longTerm ? 'lt' : 'st'] += g.gain; s.n++; s.wash ||= !!g.washSale; by.set(g.symbol, s); }
    let sum = 0; for (const [sym, s] of [...by].sort()) { pnl.push([a, sym, r2(s.gain), r2(s.st), r2(s.lt), s.n, s.wash ? 'yes' : '']); sum += s.gain; }
    pnl.push([a, 'All sales', r2(sum), '', '', [...by.values()].reduce((x, s) => x + s.n, 0), '']);
    const eq = equity.filter(e => e.account === a).sort((x, y) => (x.day < y.day ? -1 : 1)), first = eq.filter(e => e.day < from).at(-1) || eq.find(e => e.day >= from && e.day <= to), last = eq.filter(e => e.day <= to).at(-1);
    if (first && last) pnl.push([a, `Account value on ${first.day}`, r2(first.equity), '', '', '', ''], [a, `Account value on ${last.day}`, r2(last.equity), '', '', '', '']);
    for (const l of open) lots.push([a, l.symbol, l.short ? 'short' : 'long', r6(l.qty), day(l.at), +l.price, r2(l.qty * l.price), l.short || end - l.at <= 365 * 864e5 ? 'short-term' : 'long-term']);
  }
  return { trades: csv(trades), pnl: csv(pnl), lots: csv(lots) };
}
async function make(userId, period) {
  const [fills, equity] = await Promise.all([all('SELECT id, account, symbol, side, qty, price, source, at FROM fills WHERE user_id = ? ORDER BY at, id', userId), all('SELECT account, day, equity FROM equity_history WHERE user_id = ? AND day <= ?', userId, period.to)]);
  const files = build(fills, equity, period); let fresh = 0;
  for (const kind of Object.keys(KINDS)) fresh += (await run('INSERT INTO export_files (user_id, kind, from_day, to_day, data, at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, kind, from_day, to_day) DO NOTHING', userId, kind, period.from, period.to, files[kind], now())).changes;
  await run('DELETE FROM export_files WHERE user_id = ? AND id NOT IN (SELECT id FROM export_files WHERE user_id = ? ORDER BY id DESC LIMIT ?)', userId, userId, KEEP * 3);
  return fresh;
}
// From 7:00 New York time: weekly files on Saturday, monthly on the 1st. A server that was asleep catches up the next day.
export async function runExports(t = now()) {
  const n = nyTime(t); if (n.minutes < 420) return 0; let made = 0;
  for (const s of await all("SELECT user_id, v FROM user_settings WHERE k = 'exportEvery' AND v IN ('\"weekly\"', '\"monthly\"')")) {
    const period = lastPeriod(JSON.parse(s.v), n.day);
    if (await one('SELECT 1 x FROM export_files WHERE user_id = ? AND from_day = ? AND to_day = ?', s.user_id, period.from, period.to)) continue;
    if (await make(s.user_id, period).catch(e => (console.warn('export', s.user_id, e.message), 0))) { made++; await pushToUser(s.user_id, { title: 'Your export is ready', body: `Trades, profit and loss, and open tax lots from ${period.from} to ${period.to}.`, url: '/app#/tax', kind: 'reports' }).catch(() => {}); }
  }
  return made;
}
export const router = express.Router();
router.use(requireUser);
const view = async id => ({ every: await getSetting(id, 'exportEvery', 'off'), kinds: KINDS, files: await all('SELECT id, kind, from_day, to_day, length(data) AS size FROM export_files WHERE user_id = ? ORDER BY to_day DESC, from_day DESC, id LIMIT 72', id) });
router.get('/', async (req, res) => res.json(await view(req.user.id)));
router.put('/', async (req, res) => { if (!EVERY.includes(req.body?.every)) throw bad('Choose off, weekly or monthly'); await setSetting(req.user.id, 'exportEvery', req.body.every); res.json(await view(req.user.id)); });
router.post('/now', async (req, res) => {
  if (!rateLimit('export:' + req.user.id, 6, 3600e3)) throw bad('You can make up to 6 exports an hour.', 429);
  const every = req.body?.every === 'monthly' ? 'monthly' : 'weekly'; await make(req.user.id, lastPeriod(every, nyTime().day)); res.json(await view(req.user.id));
});
router.get('/:id', async (req, res) => {
  const f = await one('SELECT * FROM export_files WHERE id = ? AND user_id = ?', +req.params.id || 0, req.user.id); if (!f) throw bad('File not found', 404);
  res.set('Cache-Control', 'private, no-store').type('text/csv').attachment(`brightolio-${f.kind}-${f.from_day}-to-${f.to_day}.csv`).send(f.data);
});
