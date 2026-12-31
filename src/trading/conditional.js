// Conditional orders on the practice account (E-08): an order that is sent when all its conditions are true. Checked here
// every minute of the regular session (crypto around the clock), each check kept in cond_checks. Sent through placeOrder
// like any automation, so the kill switch, pause days and every limit still apply. A row is claimed before it is sent,
// so two server processes never send it twice, and one that broke off in between is never sent again by itself.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { nyTime } from '../core/time.js';
import { marketStatus, isTradingDay, nextTradingDay } from '../../public/market-calendar.js';
import { cleanConds, look, condText, orderText, MAX_DAYS } from '../../public/cond-core.js';
import { lastPrice, validSymbol, placeOrder, riskDeps } from './brokers.js';
import { checkOrder } from './risk.js';
import { dailyBars } from './scripts.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const MAX_OPEN = 10, KEEP_CHECKS = 800, STUCK_MS = 3 * 60e3;
export const deps = { price: lastPrice, bars: dailyBars, place: placeOrder, open: t => marketStatus(t).open, notify: (...a) => import('../messaging/notify-user.js').then(m => m.notifyUser(...a)) }; // replaced in tests
const crypto = s => s.includes('/');
const symbolsOf = conds => [...new Set(conds.filter(c => c.symbol).map(c => c.symbol))];
/** What a look needs, read once per symbol. Daily closes only where a condition uses them, and only from days before today. */
async function facts(userId, conds, t, kept = new Map()) {
  const ny = nyTime(t), out = {};
  for (const s of symbolsOf(conds)) {
    const deep = conds.some(c => c.symbol === s && c.kind !== 'price'), k = `${userId}|${s}|${deep}`;
    if (!kept.has(k)) kept.set(k, (async () => {
      const price = await deps.price(s, userId).catch(() => null), bars = deep ? await deps.bars(s, 420, userId).catch(() => []) : [];
      return { price, closes: bars.filter(b => !(b.t > 1e11) || new Date(b.t).toISOString().slice(0, 10) < ny.day).map(b => b.c).filter(v => v > 0) };
    })());
    out[s] = await kept.get(k);
  }
  return c => look(c, c.kind === 'time' ? { min: ny.minutes } : out[c.symbol]);
}
function cleanOrder(b = {}) {
  const symbol = String(b.symbol || '').trim().toUpperCase(); if (!validSymbol(symbol)) throw bad('Check the symbol');
  const qty = +b.qty, type = b.type === 'limit' ? 'limit' : 'market', lim = +b.limit_price;
  if (!(qty > 0 && qty <= 1e7)) throw bad('Enter how many shares');
  if (type === 'limit' && !(lim > 0 && lim <= 1e7)) throw bad('Enter the limit price');
  return { symbol, side: b.side === 'sell' ? 'sell' : 'buy', qty, type, ...(type === 'limit' ? { limit_price: lim } : {}) };
}
const days = v => { const n = Math.round(+v || 30); if (n < 1 || n > MAX_DAYS) throw bad(`It can wait 1 to ${MAX_DAYS} days`); return n; };
// Today when the time is still ahead, else the next trading day: "at 10:30" set at noon means tomorrow.
function firstDay(conds, symbol, t) {
  const ny = nyTime(t), at = Math.max(-1, ...conds.filter(c => c.kind === 'time').map(c => +c.at.slice(0, 2) * 60 + +c.at.slice(3))), today = crypto(symbol) || isTradingDay(ny.day);
  if (at < 0 || (today && ny.minutes < at)) return ny.day;
  return crypto(symbol) ? nyTime(t + 864e5).day : nextTradingDay(ny.day);
}
/** The conditions as they read now, for the review. Nothing is saved. */
export async function preview(userId, b = {}, t = now()) {
  const order = cleanOrder(b.order), conds = cleanConds(b.conds, crypto(order.symbol)), wait = days(b.days), see = await facts(userId, conds, t);
  const from = firstDay(conds, order.symbol, t), rows = conds.map(c => ({ text: condText(c), ...(({ met, text }) => ({ now: text, met }))(see(c)) }));
  return { order, conds, days: wait, from, orderText: orderText(order), rows, readyNow: from <= nyTime(t).day && rows.every(r => r.met) };
}
export async function create(userId, b, t = now()) {
  const p = await preview(userId, b, t);
  // One statement, so two requests at once can't pass the limit.
  const r = await run(`INSERT INTO cond_orders (user_id, conds, body, status, from_day, created_at, expires_at) SELECT ?,?,?,'waiting',?,?,? WHERE (SELECT COUNT(*) FROM cond_orders WHERE user_id = ? AND status = 'waiting') < ?`,
    userId, JSON.stringify(p.conds), JSON.stringify(p.order), p.from, t, t + p.days * 864e5, userId, MAX_OPEN);
  if (!r.changes) throw bad(`Up to ${MAX_OPEN} conditional orders can wait at a time`, 409);
  return view(await one('SELECT * FROM cond_orders WHERE id = ?', Number(r.lastInsertRowid)));
}
export const view = r => { const order = JSON.parse(r.body), conds = JSON.parse(r.conds); return { id: r.id, order, orderText: orderText(order), conds: conds.map(condText), status: r.status, note: r.note, orderId: r.order_id, createdAt: r.created_at, expiresAt: r.expires_at, checkedAt: r.checked_at, doneAt: r.done_at, last: r.last ? JSON.parse(r.last) : null }; };
const finish = (id, from, status, note, t, orderId = null) => run('UPDATE cond_orders SET status = ?, note = ?, done_at = ?, order_id = COALESCE(?, order_id) WHERE id = ? AND status = ?', status, note && String(note).slice(0, 300), t, orderId, id, from);

/** A market order fills now. A limit order rests in the practice book, after the same guardrails (kill switch, lock, pause days, limits, price band). */
async function send(userId, order) {
  if (order.type !== 'limit') return deps.place(userId, 'paper', order, 'conditional');
  const { needConfirmed } = await import('../core/email-confirm.js'); await needConfirmed(userId);
  const chk = await checkOrder(userId, 'paper', order, 'conditional', riskDeps(userId)), qty = chk?.resize?.qty || order.qty;
  await (await import('./protect.js')).protectOrder(userId, 'paper', { symbol: order.symbol, side: order.side, type: 'limit', limit: order.limit_price }, 'conditional', { last: await lastPrice(order.symbol, userId).catch(() => null) });
  if (chk?.auto) await (await import('./autosafe.js')).countAuto(userId, chk.auto, { account: 'paper', symbol: order.symbol, side: order.side });
  const o = await (await import('./paperorders.js')).place(userId, { ...order, qty, time_in_force: 'day', source: 'conditional' }); return { ...o, price: o.fillPrice ?? o.price };
}
/** One waiting order: looks, writes the check down, and sends it when every condition is true. */
export async function checkOne(r, t = now(), kept) {
  if (r.expires_at <= t) { if ((await finish(r.id, 'waiting', 'expired', 'The conditions were not all true in time. Nothing was sent.', t)).changes) await tell(r, `Your conditional order ended: ${orderText(JSON.parse(r.body))}. The conditions were not all true in time, so nothing was sent.`); return 'expired'; }
  const order = JSON.parse(r.body), conds = JSON.parse(r.conds);
  if (r.from_day > nyTime(t).day || (!crypto(order.symbol) && !deps.open(t))) return null;
  const see = await facts(r.user_id, conds, t, kept), seen = conds.map(c => { const x = see(c); return { text: x.text, met: x.met }; }), met = seen.every(x => x.met);
  // Two processes in the same minute: one of them writes the check.
  if (!(await run("UPDATE cond_orders SET checked_at = ?, last = ? WHERE id = ? AND status = 'waiting' AND (checked_at IS NULL OR checked_at < ?)", t, JSON.stringify(seen), r.id, t - 30e3)).changes) return null;
  await run('INSERT INTO cond_checks (cond_id, at, met, seen) VALUES (?,?,?,?)', r.id, t, met ? 1 : 0, JSON.stringify(seen));
  if (!met) return 'checked';
  if (!(await run("UPDATE cond_orders SET status = 'sending', done_at = ? WHERE id = ? AND status = 'waiting'", t, r.id)).changes) return null;
  try {
    const o = await send(r.user_id, order);
    const filled = o.status === 'filled'; await finish(r.id, 'sending', 'sent', filled ? `Filled at $${o.price}` : 'Sent. It waits as an open order today.', t, o.id == null ? null : String(o.id));
    await tell(r, `Conditions met, practice order sent: ${orderText(order)}${filled ? `, filled at $${o.price}` : ''}.`); return 'sent';
  } catch (e) {
    const why = e.expose === false || e.status >= 500 ? 'The order could not be sent.' : e.message;
    await finish(r.id, 'sending', 'failed', why, t); await tell(r, `Conditions met, but your practice order was not sent: ${orderText(order)}. ${why}`); return 'failed';
  }
}
const tell = (r, m) => Promise.resolve(deps.notify(r.user_id, m)).catch(e => console.warn('conditional order notice', e.message));
/** The minute job. */
export async function runConditional(t = now()) {
  let n = 0; const kept = new Map();
  await run("UPDATE cond_orders SET status = 'failed', note = 'The server stopped while sending it. Look at your orders before you set it again.' WHERE status = 'sending' AND done_at < ?", t - STUCK_MS);
  for (const r of await all("SELECT * FROM cond_orders WHERE status = 'waiting' ORDER BY id LIMIT 2000")) {
    try { if (await checkOne(r, t, kept)) n++; } catch (e) { console.warn('conditional order', r.id, e.message); }
  }
  if (nyTime(t).minutes % 60 === 0) await run(`DELETE FROM cond_checks WHERE id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY cond_id ORDER BY id DESC) n FROM cond_checks) WHERE n > ?) OR cond_id IN (SELECT id FROM cond_orders WHERE status <> 'waiting' AND done_at < ?)`, KEEP_CHECKS, t - 30 * 864e5);
  return n;
}

export const conditionalRouter = (() => { // mounted under /api/paper/conditional
  const r = express.Router(); r.use(requireUser);
  const mine = async req => (await one('SELECT * FROM cond_orders WHERE id = ? AND user_id = ?', +req.params.id || 0, req.user.id)) || (() => { throw bad('Not found', 404); })();
  const slow = req => { if (!rateLimit('cond:' + req.user.id, 60, 3600e3)) throw bad('Too many tries. Wait a little and try again.', 429); };
  r.get('/', async (req, res) => res.json({ max: MAX_OPEN, orders: (await all("SELECT * FROM cond_orders WHERE user_id = ? ORDER BY status = 'waiting' DESC, id DESC LIMIT 40", req.user.id)).map(view) }));
  r.post('/preview', async (req, res) => { slow(req); res.json(await preview(req.user.id, req.body)); });
  r.post('/', async (req, res) => { slow(req); const o = await create(req.user.id, req.body); await audit(req.user.id, 'conditional_order_set', { id: o.id, order: o.orderText, when: o.conds }, req.ip); res.json(o); });
  r.get('/:id', async (req, res) => { const o = await mine(req); res.json({ ...view(o), checks: (await all('SELECT at, met, seen FROM cond_checks WHERE cond_id = ? ORDER BY id DESC LIMIT ?', o.id, KEEP_CHECKS)).map(c => ({ at: c.at, met: !!c.met, seen: JSON.parse(c.seen) })) }); });
  r.delete('/:id', async (req, res) => {
    const o = await mine(req); if (!(await finish(o.id, 'waiting', 'cancelled', null, now())).changes) throw bad('That order is not waiting any more', 409);
    await audit(req.user.id, 'conditional_order_cancelled', { id: o.id }, req.ip); res.json({ ok: true });
  });
  return r;
})();
