// BTOOL-01: a short list of orders the member reviews together and confirms once. Bright Cash, rebalancing, the
// tax-loss finder and strategies on members' own brokers all end here. Nothing is sent until the member confirms the
// exact list on the screen, each list works once and only for four minutes, and every order goes through placeOrder(),
// so all limits and rules still apply. In a SnapTrade account each order carries the broker's own estimate.
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt, randomToken } from '../core/crypto.js';
import { isOutage } from '../core/reliability.js';
import { isSnap, snapAccounts } from '../ext/snaptrade.js';
import { toolFor } from '../admin/brokertools.js';
import { placeOrder, accountSummary, lastPrice, riskDeps, isExt, validSymbol } from './brokers.js';
import { checkOrder } from './risk.js';
import { costs } from './desk.js';

const bad = (m, status = 400, more = {}) => Object.assign(new Error(m), { status, ...more });
const r2 = x => Math.round((+x || 0) * 100) / 100;
export const MAX_ORDERS = 15, PLAN_MS = 4 * 60e3;
const after = new Map(); // kind → what to record once the member's orders were sent
export const onSent = (kind, fn) => after.set(kind, fn);

/** The linked broker accounts (SnapTrade) where this member can trade with one of the tools. Empty while its switch is off. */
export async function ownAccounts(userId, tool) { return toolFor(tool, await one('SELECT id, role FROM users WHERE id = ?', userId)) ? (await snapAccounts(userId)).filter(a => !a.viewOnly) : []; }
export const SHORT = 'This account has cash for only part of the buys.', LATER = 'Some buys need the money from these sales. Come back for the rest once your broker shows that cash.';
/** Buys only with cash that is there now: a broker refuses a buy that counts on a sale it has not seen. cash: { account: dollars } */
export function fitCash(orders, cash) {
  const left = { ...cash }, out = [], later = [];
  for (const o of orders) {
    if (o.side === 'sell') { out.push(o); continue; }
    const q = Math.min(o.qty, o.price > 0 ? Math.floor(Math.max(0, left[o.account] || 0) * 0.99 / o.price + 1e-9) : 0);
    if (q >= 1) { out.push({ ...o, qty: q }); left[o.account] -= q * o.price; }
    if (o.qty - q >= 1) later.push({ ...o, qty: o.qty - q });
  }
  return { orders: out, later };
}

async function reviewOne(userId, acct, o, deps) {
  const row = { account: o.account, accountName: acct.name, live: !!acct.live, symbol: o.symbol, side: o.side, qty: o.qty, note: o.note || null, why: o.why || null };
  try {
    if (!validSymbol(o.symbol)) throw bad('This one can only be sold in your broker\'s own app.');
    if (acct.viewOnly) throw bad('This account is linked to view only.');
    if (isSnap(o.account)) {
      try { await placeOrder(userId, o.account, { symbol: o.symbol, side: o.side, qty: o.qty, why: o.why, allowWashSale: o.allowWashSale }, 'web'); }
      catch (e) {
        if (!e.snapReview) throw e;
        const s = e.snapReview;
        return { ...row, ok: true, qty: s.qty, amount: r2(s.raw.amount), fees: s.raw.fees, warn: s.note, token: encrypt(s.token) };
      }
    }
    const price = o.price > 0 ? o.price : await lastPrice(o.symbol, userId);
    await checkOrder(userId, o.account, { symbol: o.symbol, side: o.side, qty: o.qty, notional: 0, byHand: true }, 'web', deps);
    const c = costs({ side: o.side, qty: o.qty, price });
    return { ...row, ok: true, amount: r2(o.qty * price), fees: isExt(o.account) ? null : r2(c.commission + c.regulatory) };
  } catch (e) {
    if (!(e.status >= 400 && e.status < 500) && !e.risk && !e.locked) console.warn('order plan review', e.message);
    return { ...row, ok: false, amount: 0, fees: null, error: e.status >= 500 || !e.message ? 'The broker did not answer. Try again in a minute.' : e.message };
  }
}
const show = (id, kind, title, rows, meta, exp) => {
  const good = rows.filter(r => r.ok), sum = side => r2(good.filter(r => r.side === side).reduce((s, r) => s + r.amount, 0));
  return { id, kind, title, meta, minutes: Math.max(1, Math.floor((exp - now()) / 60e3)), sells: sum('sell'), buys: sum('buy'), feesKnown: good.every(r => r.fees != null), fees: r2(good.reduce((s, r) => s + (r.fees || 0), 0)),
    live: good.some(r => r.live), orders: rows.map(({ token, ...r }) => r) };
};
/** orders: [{ account, symbol, side, qty, price?, why, note?, allowWashSale? }]. Returns the review; nothing is sent. */
export async function makePlan(userId, kind, title, orders, meta = {}) {
  if (!orders.length) throw bad('There is nothing to trade.', 409);
  if (orders.length > MAX_ORDERS) throw bad(`That needs ${orders.length} orders. The most in one review is ${MAX_ORDERS}; pick fewer.`, 409);
  if (!rateLimit('plan:' + userId, 20, 10 * 60e3)) throw bad('Too many reviews. Wait a few minutes.', 429);
  const exp = now() + PLAN_MS, accts = new Map((await (await import('../ext/routes.js')).accountsFor(userId, { manual: true })).map(a => [a.id, a]));
  const ids = [...new Set(orders.map(o => o.account))];
  for (const id of ids) if (!accts.get(id)?.connected) throw bad('One of these accounts is not linked any more.', 409);
  if (new Set(ids.map(id => !!accts.get(id).live)).size > 1) throw bad('Practice and real accounts can\'t share one review.', 409);
  const rows = new Array(orders.length), sums = new Map();
  await Promise.all(ids.map(async id => { // one account at a time per broker, accounts side by side
    const deps = { ...riskDeps(userId), summarize: async (u, a) => { if (!sums.has(a)) sums.set(a, accountSummary(u, a)); return sums.get(a); } };
    for (const [i, o] of orders.entries()) if (o.account === id) rows[i] = await reviewOne(userId, accts.get(id), o, deps);
  }));
  const id = randomToken(18);
  await run('DELETE FROM order_plans WHERE state = ? AND exp < ?', 'ready', now() - 864e5);
  await run('INSERT INTO order_plans (id, user_id, kind, title, body, meta, state, exp, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, userId, kind, title, JSON.stringify(rows), JSON.stringify(meta), 'ready', exp, now());
  return show(id, kind, title, rows, meta, exp);
}
/** Sends the reviewed list: sales first. A buy waits on the sales of its own account and is left out when one failed. */
export async function sendPlan(userId, id, { place = placeOrder } = {}) {
  const p = await one('SELECT * FROM order_plans WHERE id = ? AND user_id = ?', String(id), userId);
  if (!p) throw bad('Not found', 404);
  if (!(await run("UPDATE order_plans SET state = 'sending' WHERE id = ? AND user_id = ? AND state = 'ready' AND exp > ?", p.id, userId, now())).changes) throw bad(p.state === 'ready' ? 'This review is out of date. Make a new one.' : 'These orders were already sent.', 409);
  const rows = JSON.parse(p.body), good = rows.filter(r => r.ok), results = [];
  await Promise.all([...new Set(good.map(r => r.account))].map(async account => {
    let failed = false;
    for (const r of good.filter(x => x.account === account).sort((a, b) => (a.side === 'sell' ? 0 : 1) - (b.side === 'sell' ? 0 : 1))) {
      const out = { account, accountName: r.accountName, symbol: r.symbol, side: r.side, qty: r.qty };
      if (r.side === 'buy' && failed) { results.push({ ...out, ok: false, error: 'Not sent, because a sale in this account did not go through.' }); continue; }
      try {
        const token = r.token ? tryDecrypt(r.token, 'order review') : null;
        const x = await place(userId, account, r.token ? { snapConfirm: token || '' } : { symbol: r.symbol, side: r.side, qty: r.qty, why: r.why, byHand: true }, 'web');
        results.push({ ...out, ok: true, status: x.status, price: x.price || null });
      } catch (e) {
        if (r.side === 'sell') failed = true;
        const unsure = account !== 'paper' && (isOutage(e) || e.status >= 500) && !e.breakerOpen;
        results.push({ ...out, ok: false, unsure, error: unsure ? 'No clear answer from the broker. Look at your orders there before you try this one again.' : String(e.message || 'The order was refused').slice(0, 300) });
      }
    }
  }));
  await run("UPDATE order_plans SET state = 'sent', results = ?, sent_at = ? WHERE id = ?", JSON.stringify(results), now(), p.id);
  await audit(userId, 'order_plan_sent', { kind: p.kind, sent: results.filter(r => r.ok).length, refused: results.filter(r => !r.ok).length });
  await after.get(p.kind)?.(userId, JSON.parse(p.meta), results);
  return { sent: results.filter(r => r.ok).length, refused: results.filter(r => !r.ok).length, results };
}
export const planHistory = async (userId, kind, n = 10) => (await all("SELECT title, results, sent_at FROM order_plans WHERE user_id = ? AND kind = ? AND state = 'sent' ORDER BY sent_at DESC LIMIT ?", userId, kind, n)).map(r => ({ title: r.title, at: r.sent_at, results: JSON.parse(r.results) }));

export const planRouter = (() => { // mounted under /api/order-plans
  const r = express.Router(); r.use(requireUser);
  r.post('/:id/send', async (req, res) => {
    if (req.body?.confirmed !== true) throw bad('Review the orders first');
    res.json(await sendPlan(req.user.id, req.params.id));
  });
  return r;
})();
