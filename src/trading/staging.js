// Order lists (STAGE-01): orders added one by one, checked together, sent with one review. Nothing is sent
// until the member confirms, and each order goes through placeOrder, so every rule and limit still applies.
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { isOutage } from '../core/reliability.js';
import { placeOrder, lastPrice, accountSummary, riskDeps } from './brokers.js';
import { checkOrder } from './risk.js';
import { LEVERAGED, RISK_NOTE } from './leveraged.js';
import { leverageOf } from './riskpreview.js';
import { cleanStaged, combine, lineOf, sendOrderOf, MAX_STAGED } from '../../public/staging-core.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const LEV = new Set(LEVERAGED.map(x => x[0]));
const parse = r => ({ id: r.id, order: JSON.parse(r.body), error: r.error || null, unsure: !!r.unsure });
const listOf = async (userId, account) => (await all('SELECT * FROM staged_orders WHERE user_id = ? AND account = ? ORDER BY id', userId, account)).map(parse);
const shown = rows => ({ max: MAX_STAGED, orders: rows.map(r => ({ id: r.id, symbol: r.order.symbol, side: r.order.side, text: lineOf(r.order), error: r.error, unsure: r.unsure })) });
async function accountOf(userId, id) {
  const a = (await (await import('../ext/routes.js')).accountsFor(userId)).find(x => x.id === String(id || 'paper'));
  if (!a?.connected) throw bad('That account is not connected', 409);
  return a;
}
const add = (userId, account, order, error = null, unsure = 0) => run('INSERT INTO staged_orders (user_id, account, body, error, unsure, created_at) VALUES (?,?,?,?,?,?)', userId, account, JSON.stringify(order), error, unsure, now());

// The review: each order's estimated value and whether the member's own rules would refuse it, then the totals.
export async function check(userId, account, rows) {
  let sum = await accountSummary(userId, account);
  // The practice account: shares promised to waiting sell orders can't be sold twice.
  if (account === 'paper') { const { reservedSells } = await import('./desk.js'); sum = { ...sum, positions: await Promise.all(sum.positions.map(async p => ({ ...p, qtyAvailable: p.qty - await reservedSells(userId, p.symbol) }))) }; }
  const deps = { ...riskDeps(userId), summarize: async () => sum }, prices = new Map();
  await Promise.all([...new Set(rows.map(r => r.order.symbol))].map(async s => prices.set(s, await lastPrice(s, userId).catch(() => null))));
  const out = [];
  for (const r of rows) {
    const o = r.order, price = prices.get(o.symbol), bracket = o.order_class === 'bracket' ? { entry: o.limit_price || price || 0, stopLoss: o.stop_loss.stop_price, takeProfit: o.take_profit.limit_price } : {};
    let blocked = null;
    try { await checkOrder(userId, account, { symbol: o.symbol, side: o.side, qty: o.qty || 0, notional: o.notional || 0, ...bracket }, 'web', deps); }
    catch (e) { if (!e.risk && !e.locked && !(e.status >= 400 && e.status < 500)) throw e; blocked = e.message; }
    out.push({ ...r, price, blocked });
  }
  const c = combine(out, sum, leverageOf);
  if (rows.some(r => LEV.has(r.order.symbol))) c.warnings.push(RISK_NOTE);
  return c;
}

// Sends the reviewed orders one after another. An order leaves the list before it is sent, so two taps (or two
// open tabs) can never send it twice; one that was not accepted comes back to the list with the reason.
export async function sendAll(userId, account, ids, { place = placeOrder } = {}) {
  const want = new Set(ids), rows = sendOrderOf((await listOf(userId, account)).filter(r => want.has(r.id))), results = [];
  for (const r of rows) {
    if (!(await run('DELETE FROM staged_orders WHERE id = ? AND user_id = ? AND account = ?', r.id, userId, account)).changes) continue;
    const text = lineOf(r.order);
    try {
      const x = await place(userId, account, r.order, 'web');
      results.push({ ok: true, text, status: x.status, price: x.price || null, notes: x.notes || [] });
    } catch (e) {
      // No clear answer from a brokerage: the order may have arrived, so sending it again needs a look first.
      const unsure = account !== 'paper' && isOutage(e) && !e.breakerOpen && e.status !== 429;
      const error = unsure ? 'No clear answer from the brokerage. Check your open orders before you send this one again.' : String(e.message || 'The order was refused').slice(0, 300);
      await add(userId, account, r.order, error, unsure ? 1 : 0);
      results.push({ ok: false, text, error, unsure });
    }
  }
  return results;
}

export const stagingRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => res.json(shown(await listOf(req.user.id, String(req.query.account || 'paper')))));
  r.post('/', async (req, res) => {
    if (!rateLimit('stage:' + req.user.id, 60, 60e3)) throw bad('Too many orders in a minute', 429);
    const a = await accountOf(req.user.id, req.body?.account), order = cleanStaged(req.body?.order);
    (await import('./brokers.js')).advancedOf(order); // the same checks a stop or bracket order gets when it is sent
    const n = (await one('SELECT COUNT(*) n FROM staged_orders WHERE user_id = ? AND account = ?', req.user.id, a.id)).n;
    if (n >= MAX_STAGED) throw bad(`The list holds up to ${MAX_STAGED} orders. Send or remove some first.`, 409);
    await add(req.user.id, a.id, order);
    res.json(shown(await listOf(req.user.id, a.id)));
  });
  r.delete('/:id', async (req, res) => {
    if (!(await run('DELETE FROM staged_orders WHERE id = ? AND user_id = ?', +req.params.id, req.user.id)).changes) throw bad('That order is no longer in the list', 404);
    res.json({ ok: true });
  });
  r.delete('/', async (req, res) => res.json({ removed: (await run('DELETE FROM staged_orders WHERE user_id = ? AND account = ?', req.user.id, String(req.query.account || 'paper'))).changes }));
  r.post('/check', async (req, res) => {
    if (!rateLimit('stagecheck:' + req.user.id, 30, 60e3)) throw bad('Too many requests; try again in a minute', 429);
    const a = await accountOf(req.user.id, req.body?.account), rows = await listOf(req.user.id, a.id);
    if (!rows.length) throw bad('The list is empty');
    res.json({ account: a.name, live: a.live, ...(await check(req.user.id, a.id, rows)) });
  });
  // ids: exactly the orders the review showed, so one added in another tab meanwhile is never sent unseen.
  r.post('/send', async (req, res) => {
    if (!rateLimit('stagesend:' + req.user.id, 10, 60e3)) throw bad('Too many orders in a minute', 429);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger).slice(0, MAX_STAGED) : [];
    if (req.body?.confirmed !== true || !ids.length) throw bad('Review the list first');
    const a = await accountOf(req.user.id, req.body.account), results = await sendAll(req.user.id, a.id, ids), sent = results.filter(x => x.ok).length;
    await audit(req.user.id, 'staged_orders_sent', { account: a.id, sent, refused: results.length - sent }, req.ip);
    res.json({ sent, refused: results.length - sent, results, ...shown(await listOf(req.user.id, a.id)) });
  });
  return r;
})();
