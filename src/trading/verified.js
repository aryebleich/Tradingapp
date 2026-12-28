// BTOOL-01: verified results. A member who joins shares percentages from all their linked real accounts together (they
// can't pick only the good one). Each trading day the server reads the value of every account from the broker and takes
// deposits, withdrawals and transfers out, so adding money is never a gain. Shown three days late, under the public
// alias, never with amounts, brokers or holdings.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { publicName } from '../core/crypto.js';
import { nyTime } from '../core/time.js';
import { isTradingDay } from '../market/market-calendar.js';
import { needTool, toolFor } from '../admin/brokertools.js';
import { snapAccounts, transactions, isSnap } from '../ext/snaptrade.js';
import { accountSummary } from './brokers.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), DAY = 864e5, r2 = x => Math.round(x * 100) / 100;
export const MIN_DAYS = 20, MIN_VALUE = 500, LATE = 3, JUMP = 0.25;
export const NOTE = 'Past results do not promise future results, and a short record can be luck. Deposits and withdrawals are taken out. A gain over 25% in one day is left out, because it is usually a transfer the broker did not label. Not advice to copy anyone.';
const FLOWS = new Set(['CONTRIBUTION', 'WITHDRAWAL', 'TRANSFER', 'EXTERNAL_ASSET_TRANSFER_IN', 'EXTERNAL_ASSET_TRANSFER_OUT', 'ADJUSTMENT', 'CSD', 'CSW', 'JNLC', 'JNLS', 'ACATC', 'ACATS']);
/** Money and shares that came in (+) or went out (-), by day. */
export function flowsOf(rows) {
  const by = {};
  for (const x of rows) {
    if (!FLOWS.has(x.type)) continue;
    const v = x.amount || (x.price > 0 && x.qty ? Math.abs(x.price * x.qty) * (/OUT$/.test(x.type) || x.qty < 0 ? -1 : 1) : 0);
    by[x.day] = r2((by[x.day] || 0) + v);
  }
  return by;
}
/** rows: { account, day, equity, flow } with flow = money added since that account's row before. */
export function record(rows, until = '9999') {
  const accts = {}, days = [...new Set(rows.map(r => r.day))].filter(d => d <= until).sort(), at = {};
  for (const r of rows) (at[r.day] ||= []).push(r);
  let g = 1, skipped = 0; const curve = [];
  for (const d of days) {
    let was = 0, is = 0;
    for (const r of at[d]) { const p = accts[r.account]; if (p > 0) { was += p; is += r.equity - r.flow; } accts[r.account] = r.equity; }
    if (was > 0) { const x = is / was - 1; if (x > JUMP) skipped++; else g *= Math.max(0, 1 + x); }
    curve.push({ day: d, g });
  }
  const over = n => {
    const from = n ? iso(Date.parse(curve.at(-1)?.day || 0) - n * DAY) : '', xs = curve.filter(c => c.day >= from); if (xs.length < 2) return null;
    let peak = 0, dd = 0; for (const x of xs) { peak = Math.max(peak, x.g); if (peak > 0) dd = Math.min(dd, x.g / peak - 1); }
    return { ret: r2((xs.at(-1).g / xs[0].g - 1) * 100), drop: r2(dd * 100), days: xs.length };
  };
  return { days: days.length, skipped, m1: over(31), m3: over(92), y1: over(366) };
}
const iso = t => new Date(t).toISOString().slice(0, 10);

async function realAccounts(userId) {
  const { accountsFor } = await import('../ext/routes.js');
  return [...(await accountsFor(userId)).filter(a => a.live && a.connected && /^alpaca/.test(a.id)), ...(await snapAccounts(userId)).filter(a => a.live)];
}
async function moves(userId, account, from, to) {
  if (isSnap(account)) return transactions(userId, account, from, to);
  const t = await (await import('../alpaca/connections.js')).requireTradingFor(userId, account), out = [];
  for (const type of ['CSD', 'CSW', 'JNLC', 'JNLS', 'ACATC', 'ACATS']) for (const x of await t.activitiesOf(type, { after: from, until: iso(Date.parse(to) + DAY), page_size: 100 })) out.push({ type, day: String(x.date || x.transaction_time || '').slice(0, 10), amount: +x.net_amount || 0, qty: +x.qty || 0, price: +x.price || 0 });
  return out;
}
/** Saves today's value of each account, and corrects the last ten days when a broker reported a deposit late. */
export async function saveDay(userId, t = now(), { read = accountSummary, list = moves } = {}) {
  const day = nyTime(t).day; let n = 0;
  for (const a of await realAccounts(userId)) {
    try {
      const s = await read(userId, a.id); if (!(s.equity >= 0) || (s.currency && s.currency !== 'USD')) continue;
      const old = await all('SELECT day FROM verified_days WHERE user_id = ? AND account = ? AND day < ? ORDER BY day DESC LIMIT 10', userId, a.id, day), days = [...old.map(r => r.day).reverse(), day];
      const by = old.length ? flowsOf(await list(userId, a.id, days[0], day)) : {};
      await run('INSERT INTO verified_days (user_id, account, day, equity, flow) VALUES (?,?,?,?,0) ON CONFLICT(user_id, account, day) DO UPDATE SET equity = excluded.equity', userId, a.id, day, s.equity);
      for (let i = 1; i < days.length; i++) await run('UPDATE verified_days SET flow = ? WHERE user_id = ? AND account = ? AND day = ?', r2(Object.entries(by).filter(([d]) => d > days[i - 1] && d <= days[i]).reduce((x, [, v]) => x + v, 0)), userId, a.id, days[i]);
      n++;
    } catch (e) { console.warn('verified day', e.message); } // no money list, no row: a day is never guessed
  }
  return n;
}
/** From 5 PM New York on trading days, once a day per member. */
export async function runVerified(t = now(), deps) {
  const n = nyTime(t); if (n.minutes < 1020 || !isTradingDay(n.day)) return 0; let k = 0;
  for (const r of await all('SELECT user_id, last_day FROM verified_members WHERE on_list = 1')) {
    if (r.last_day === n.day || !toolFor('leaderboard', await one('SELECT id, role FROM users WHERE id = ?', r.user_id))) continue;
    if (!(await run('UPDATE verified_members SET last_day = ? WHERE user_id = ? AND COALESCE(last_day, \'\') != ?', n.day, r.user_id, n.day)).changes) continue;
    if (await saveDay(r.user_id, t, deps)) k++;
  }
  return k;
}
export async function board(period = 'm3', t = now()) {
  const until = nyTime(t - LATE * DAY).day, out = [];
  for (const m of await all('SELECT user_id FROM verified_members WHERE on_list = 1')) {
    const rows = await all('SELECT account, day, equity, flow FROM verified_days WHERE user_id = ? ORDER BY day', m.user_id), seen = rows.filter(r => r.day <= until), last = seen.at(-1)?.day;
    if (!last || t - Date.parse(last) > 12 * DAY || seen.filter(r => r.day === last).reduce((s, r) => s + r.equity, 0) < MIN_VALUE) continue;
    const x = record(rows, until); if (x.days < MIN_DAYS || !x[period]) continue;
    out.push({ ...x[period], id: m.user_id, name: publicName(m.user_id), days: x.days, skipped: x.skipped });
  }
  return out.sort((a, b) => b.ret - a.ret).slice(0, 100);
}
let kept = {};
export const verifiedRouter = (() => { // mounted under /api/verified
  const r = express.Router(); r.use(requireUser);
  const view = async (user, period) => {
    if (!toolFor('leaderboard', user)) return { available: false };
    const key = period, h = kept[key]; if (!h || now() - h.at > 10 * 60e3) kept[key] = { at: now(), list: await board(period) };
    const me = await one('SELECT on_list FROM verified_members WHERE user_id = ?', user.id), rows = me ? await all('SELECT account, day, equity, flow FROM verified_days WHERE user_id = ?', user.id) : [];
    const on = new Set((await all('SELECT user_id FROM verified_members WHERE on_list = 1')).map(r => r.user_id)); // someone who left is gone at once
    return { available: true, period, list: kept[key].list.filter(x => on.has(x.id)).map(({ id, ...x }) => x), note: NOTE, minDays: MIN_DAYS, minValue: MIN_VALUE, me: { on: !!me?.on_list, name: publicName(user.id), days: new Set(rows.map(x => x.day)).size, accounts: (await realAccounts(user.id)).length } };
  };
  const per = q => (['m1', 'm3', 'y1'].includes(q) ? q : 'm3');
  r.get('/', async (req, res) => res.json(await view(req.user, per(req.query.period))));
  r.put('/', async (req, res) => {
    needTool('leaderboard', req.user); if (!rateLimit('verified:' + req.user.id, 10, 3600e3)) throw bad('Too many changes. Try again later.', 429);
    const on = req.body?.on === true; if (on && req.body?.agreed !== true) throw bad('Tick the box to share your percentages.');
    if (on && !(await realAccounts(req.user.id)).length) throw bad('Link a real brokerage account first.', 409);
    await run('INSERT INTO verified_members (user_id, on_list, at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET on_list = excluded.on_list, at = excluded.at', req.user.id, on ? 1 : 0, now());
    await audit(req.user.id, on ? 'verified_joined' : 'verified_left', null, req.ip); kept = {};
    res.json(await view(req.user, per(req.body?.period)));
  });
  return r;
})();
