// BTOOL-01: the tools that work across every broker a member linked. Each has its own switch in Admin → Brokerage
// accounts, off until the owner turns it on; admins always see them, to test. Most need Pro.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { TOOLS, toolOn, toolFor, needTool } from '../admin/brokertools.js';
import { isPaid } from '../trading/fees.js';
import { accountSummary } from '../trading/brokers.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime } from '../core/time.js';
import { isTradingDay } from '../market/market-calendar.js';
import { isSnap } from './snaptrade.js';
import * as BC from '../trading/brightcash.js';

const bad = (m, status = 400, more = {}) => Object.assign(new Error(m), { status, ...more });
const r2 = x => Math.round((+x || 0) * 100) / 100;
export const needPro = (user, feature) => { if (!isPaid(user)) throw bad(`${feature} is part of Pro.`, 402, { upgrade: true, feature }); };

// ---------- every account ----------
const CRYPTO = /^(BTC|ETH|SOL|XRP|ADA|DOGE|LTC|BCH|AVAX|DOT|LINK|UNI|AAVE|SHIB|USDC|USDT)$/;
/** One name for a coin however the broker writes it: BTC, BTCUSD and BTC/USD are the same thing. */
export function coin(p) {
  const s = String(p.symbol || '').toUpperCase(), m = s.match(/^([A-Z0-9]{2,10})[/-]?(USD|USDT|USDC)$/);
  if (s.includes('/') || /crypto/.test(p.kind || '')) return m ? m[1] : s.split('/')[0];
  return m && CRYPTO.test(m[1]) ? m[1] : null;
}
const timed = (p, ms = 15000) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(bad('No answer yet. Refresh in a minute.')), ms); })]).finally(() => clearTimeout(t)); };
/** Every linked account with its balance. Alpaca accounts linked twice, or a main account and its parts, count once. */
export async function readAll(userId) {
  const list = (await (await import('./routes.js')).accountsFor(userId, { manual: true })).filter(a => a.connected && a.id !== 'paper');
  const alp = list.some(a => /^alpaca/.test(a.id)) ? await timed((await import('../trading/consolidate.js')).loadAccounts(userId)).catch(() => []) : [];
  return Promise.all(list.map(async a => {
    const base = { id: a.id, name: a.name, live: !!a.live, viewOnly: !!a.viewOnly, manual: !!a.manual }, x = alp.find(r => r.id === a.id);
    if (/^alpaca/.test(a.id)) return x && !x.error ? { ...base, equity: x.equity, cash: x.cash, positions: x.positions, counted: x.counted !== false } : { ...base, error: 'This broker did not answer. Refresh in a minute.', positions: [] };
    try { const s = await timed(accountSummary(userId, a.id)); return { ...base, equity: +s.equity || 0, cash: +s.cash || 0, currency: s.currency || 'USD', positions: s.positions || [], counted: !s.currency || s.currency === 'USD' }; }
    catch (e) { return { ...base, error: e.status === 409 && !isSnap(a.id) && !/again|first/i.test(e.message) ? `${a.name} asks you to connect again.` : e.status >= 400 && e.status < 500 ? e.message : 'This broker did not answer. Refresh in a minute.', positions: [] }; }
  }));
}
/** Real accounts for a net worth: test money never counts, the same money never twice, and one that didn't answer says so. */
export async function realAccounts(userId) {
  const rows = (await readAll(userId)).filter(r => r.live);
  return { rows: rows.map(r => ({ id: r.id, name: r.name, value: r.error ? null : r2(r.equity), ...(r.error ? { error: r.error } : r.counted === false ? { left: r.currency && r.currency !== 'USD' ? r.currency : 'twice' } : {}) })), total: r2(rows.filter(r => r.counted && !r.error).reduce((s, r) => s + r.equity, 0)) };
}
/** The accounts one member may see here: real ones, or practice ones when there are no real ones. Free members see one. */
export function visible(rows, paid, pick) {
  const mode = rows.some(r => r.live) ? 'live' : 'practice', mine = rows.filter(r => r.live === (mode === 'live'));
  if (paid) return { mode, shown: mine, locked: [] };
  const first = mine.find(r => r.id === pick) || mine[0];
  return { mode, shown: first ? [first] : [], locked: mine.filter(r => r !== first).map(r => ({ id: r.id, name: r.name })) };
}
export function combine(rows) {
  const t = { equity: 0, cash: 0, stocks: 0, crypto: 0, other: 0, pnl: 0, holdings: [] }, by = new Map();
  for (const r of rows.filter(x => x.counted)) {
    t.equity += r.equity; t.cash += r.cash;
    for (const p of r.positions) {
      const c = coin(p), type = c ? 'crypto' : /option|future/.test(p.kind || '') || /\d{6}[CP]\d{8}$/.test(p.symbol) ? 'other' : 'stocks', key = (c ? 'c:' : 's:') + (c || p.symbol);
      const h = by.get(key) || { symbol: c || p.symbol, type, qty: 0, value: 0, pnl: 0, at: [], can: 0, view: 0 };
      h.qty += +p.qty || 0; h.value += +p.value || 0; h.pnl += +p.pnl || 0; if (!h.at.includes(r.name)) h.at.push(r.name); h[r.viewOnly ? 'view' : 'can'] += +p.qty || 0; by.set(key, h);
      t[type] += +p.value || 0; t.pnl += +p.pnl || 0;
    }
  }
  for (const k of ['equity', 'cash', 'stocks', 'crypto', 'other', 'pnl']) t[k] = r2(t[k]);
  t.holdings = [...by.values()].map(h => ({ ...h, qty: +h.qty.toFixed(8), value: r2(h.value), pnl: r2(h.pnl), share: t.equity > 0 ? r2(h.value / t.equity * 100) : 0 })).sort((a, b) => b.value - a.value);
  return t;
}
const IDLE_MIN = 500, IDLE_PCT = 5;
export const idleRows = rows => rows.filter(r => r.counted && r.cash >= IDLE_MIN && r.equity > 0 && r.cash / r.equity * 100 >= IDLE_PCT).map(r => ({ id: r.id, name: r.name, cash: r2(r.cash), pct: Math.round(r.cash / r.equity * 100) }));

const day = t => new Date(t).toISOString().slice(0, 10), calKept = new Map();
/** Dividends and earnings of what the member holds in the next 30 days. A source that is not set up says so. */
export async function calendar(symbols, t = now()) {
  const syms = [...new Set(symbols)].sort(), key = day(t) + syms.join(); if (calKept.has(key)) return calKept.get(key);
  const I = await import('../wealth/income.js'), E = await import('../market/events.js'), to = day(t + 30 * 864e5), from = nyTime(t).day;
  const [div, ern] = syms.length ? await Promise.all([I.payments(syms, from, to).catch(() => null), E.eventsEnabled() ? E.earningsCalendar(from, to, syms).catch(() => null) : null]) : [[], []];
  const items = [...(div || []).filter(d => d.ex_date >= from).map(d => ({ date: d.ex_date, symbol: d.symbol, kind: 'dividend', rate: d.rate, pays: d.payable_date })), ...(ern || []).map(e => ({ date: e.date, symbol: e.symbol, kind: 'earnings', when: e.when || null }))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol)).slice(0, 200);
  const out = { items, missing: [...(div ? [] : ['dividend dates']), ...(ern ? [] : ['earnings dates'])] };
  if (calKept.size > 300) calKept.clear(); if (!out.missing.length) calKept.set(key, out);
  return out;
}
const settings = async userId => (await getSetting(userId, 'brokerTools', {})) || {};
async function overview(user, pick) {
  const on = Object.fromEntries(Object.keys(TOOLS).map(k => [k, toolFor(k, user)])), paid = isPaid(user), v = visible(await readAll(user.id), paid, pick), t = combine(v.shown), s = await settings(user.id);
  const cal = on.calendar ? await calendar(t.holdings.filter(h => h.type === 'stocks' && h.qty > 0).map(h => h.symbol)) : null;
  if (cal) for (const i of cal.items) if (i.kind === 'dividend') i.amount = r2(i.rate * (t.holdings.find(h => h.type === 'stocks' && h.symbol === i.symbol)?.qty || 0));
  return { on, paid, mode: v.mode, locked: v.locked, accounts: v.shown.map(({ positions, ...a }) => ({ ...a, count: positions.length })), total: t, idle: on.idleCash ? { rows: idleRows(v.shown), notice: !!s.idle, min: IDLE_MIN } : null, calendar: cal,
    ...(user.role === 'admin' && Object.keys(TOOLS).some(k => TOOLS[k].page === 'allbrokers' && !toolOn(k)) ? { note: 'Some of this page is not switched on for members yet (Admin → Brokerage accounts → Tools across brokers).' } : {}) };
}
/** One alert each way on everything held: "tell me when it moves 5% in a day". Alerts already set stay as they are. */
export async function moveAlerts(user, pct) {
  const p = Math.round(+pct * 10) / 10; if (!(p >= 1 && p <= 50)) throw bad('Enter a move between 1% and 50%.');
  const v = visible(await readAll(user.id), isPaid(user)), syms = combine(v.shown).holdings.filter(h => h.type !== 'other' && h.qty > 0 && !/^USD[CT]$/.test(h.symbol)).map(h => (h.type === 'crypto' ? h.symbol + '/USD' : h.symbol));
  const { parseAlert } = await import('../market/price-alerts.js'); let room = 200 - Number((await one('SELECT COUNT(*) n FROM alerts WHERE user_id = ? AND active = 1', user.id)).n), added = 0, left = 0;
  for (const symbol of [...new Set(syms)]) for (const op of ['above', 'below']) {
    let a; try { a = parseAlert({ symbol, kind: 'pct_close', op, price: p, repeat: true, quiet_min: 1440 }); } catch { continue; }
    if (await one("SELECT 1 x FROM alerts WHERE user_id = ? AND symbol = ? AND kind = 'pct_close' AND op = ? AND active = 1", user.id, a.symbol, op)) continue;
    if (room-- <= 0) { left++; continue; }
    await run('INSERT INTO alerts (user_id, symbol, op, price, kind, repeat, quiet_min, line, created_at) VALUES (?,?,?,?,?,?,?,?,?)', user.id, a.symbol, a.op, a.price, a.kind, a.repeat, a.quiet_min, null, now()); added++;
  }
  (await import('../market/streams.js')).resetAlertCache?.();
  return { added, left };
}

export const brokerToolsRouter = (() => { // mounted under /api/broker-tools
  const r = express.Router(); r.use(requireUser);
  const limit = req => { if (!rateLimit('btools:' + req.user.id, 60, 10 * 60e3)) throw bad('Too many requests. Wait a few minutes.', 429); };
  r.get('/all', async (req, res) => { if (!['oneScreen', 'crypto', 'calendar', 'idleCash', 'brokerPerks'].some(k => toolFor(k, req.user))) needTool('oneScreen', req.user); limit(req); res.json(await overview(req.user, String(req.query.account || ''))); });
  // BRK-01: what brokers offer, beside the member's own cash at each one. Reads only.
  r.get('/perks', async (req, res) => {
    needTool('brokerPerks', req.user); limit(req); const P = await import('./perks.js'), rows = P.perkRows(), v = visible(await readAll(req.user.id), isPaid(req.user), String(req.query.account || ''));
    res.json({ rows, mine: P.mine(v.shown, rows), mode: v.mode, note: P.NOTE });
  });
  r.put('/idle', async (req, res) => { needTool('idleCash', req.user); needPro(req.user, 'The idle cash notice'); await setSetting(req.user.id, 'brokerTools', { ...(await settings(req.user.id)), idle: req.body?.on === true }); res.json({ ok: true, on: req.body?.on === true }); });
  r.post('/alerts', async (req, res) => { needTool('crypto', req.user); limit(req); res.json(await moveAlerts(req.user, req.body?.pct)); });
  r.use('/cash', (req, res, next) => { needTool('brightCash', req.user); next(); }, BC.cashRouter);
  return r;
})();

// ---------- the daily job (src/core/jobs.js) ----------
const usd = v => '$' + Math.round(v).toLocaleString('en-US');
/** After 10:30 New York on a trading day: the weekly idle cash notice, and Bright Cash's low-cash notice. */
export async function runBrokerTools(t = now()) {
  const n = nyTime(t); if (n.minutes < 630 || n.minutes > 900 || !isTradingDay(n.day)) return 0;
  const { notifyUser } = await import('../messaging/notify-user.js'); let sent = 0;
  for (const { user_id: id, v } of await all("SELECT user_id, v FROM user_settings WHERE k = 'brokerTools'")) {
    let s; try { s = JSON.parse(v); } catch { continue; }
    if (!s.idle || t - (s.idleAt || 0) < 6.5 * 864e5) continue;
    const u = await one('SELECT * FROM users WHERE id = ?', id); if (!u || !isPaid(u) || !toolFor('idleCash', u)) continue;
    const rows = idleRows((await readAll(id)).filter(r => r.live));
    await setSetting(id, 'brokerTools', { ...(await settings(id)), idleAt: t });
    if (rows.length) { await notifyUser(id, `Cash that is not invested: ${rows.slice(0, 4).map(r => `${usd(r.cash)} at ${r.name}`).join(', ')}. See Every broker for details.`).catch(() => {}); sent++; }
  }
  return sent + await BC.runLowCash(t, u => toolFor('brightCash', u));
}
