// E-13 and E-14: practice orders outside regular hours. A plain order waits for the open; one marked for it fills at a fresh bid or ask.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import * as P from '../src/trading/paperorders.js';
import { nyAt } from '../src/core/time.js';

let srv, c, uid, status = 'open', quote = null, px;
const old = { ...P.deps }, up = f => +(px * f).toFixed(2), q = (b, a) => ({ bid: up(b), ask: up(a) }), row = id => one('SELECT * FROM paper_orders WHERE id = ?', id), idOf = r => +String(r.body.id).replace(/\D/g, '');
const buy = (o = {}) => c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 10, type: 'limit', limit_price: up(1.01), ...o });
before(async () => { srv = await serve(); c = srv.client(); await c.signup('hours@x.test'); uid = (await one("SELECT id FROM users WHERE email = 'hours@x.test'")).id; await c('/account'); px = (await c('/quote/AAPL')).body.price; await run('UPDATE paper_accounts SET cash = 1e6 WHERE user_id = ?', uid); P.deps.status = () => status; P.deps.quote = async () => quote; });
after(() => { Object.assign(P.deps, old); return srv.close?.(); });

test('a plain limit order waits for the open, and a market order still fills at once', async () => {
  for (status of ['pre-market', 'after-hours', 'closed']) {
    quote = q(0.999, 1.001); const r = await buy(); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.status, /^open/); const id = idOf(r);
    await P.runPaperOrders(); assert.equal((await row(id)).status, 'open'); status = 'open'; await P.runPaperOrders(); const o = await row(id); assert.equal(o.status, 'filled'); assert.equal(o.fill_price, px);
  }
  status = 'closed'; assert.equal((await c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1 })).body.status, 'filled');
});
test('marked for it: fills at the ask or the bid, only with a fresh quote and only from 4 AM to 8 PM', async () => {
  status = 'closed'; quote = q(0.99, 1.004); let r = await buy({ extended_hours: true }); const id = idOf(r); assert.match(r.body.status, /^open/); assert.equal((await row(id)).extended, 1);
  status = 'pre-market'; quote = null; await P.runPaperOrders(); assert.equal((await row(id)).status, 'open', 'no quote, no fill');
  quote = q(1.01, 1.015); await P.runPaperOrders(); assert.equal((await row(id)).status, 'open', 'the ask is above the limit');
  quote = q(0.99, 1.004); await P.runPaperOrders(); let o = await row(id); assert.equal(o.status, 'filled'); assert.equal(o.fill_price, up(1.004));
  assert.equal((await one('SELECT source FROM fills WHERE user_id = ? ORDER BY id DESC LIMIT 1', uid)).source, 'paper-extended');
  status = 'after-hours'; r = await c('/orders', { account: 'paper', symbol: 'AAPL', side: 'sell', qty: 5, type: 'limit', limit_price: up(0.98), extended_hours: true }); o = await row(idOf(r)); assert.equal(o.status, 'filled'); assert.equal(o.fill_price, up(0.99), 'a sale gets the bid');
});
test('what can not trade then is refused', async () => {
  const no = async (o, re) => { const e = await P.place(uid, { symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: up(0.9), extended: true, ...o }).then(() => null, x => x); assert.match(e?.message || '', re); };
  await no({ type: 'stop', stop_price: 120 }, /plain limit/); await no({ bracket: { tp: 120, sl: 80 } }, /plain limit/); await no({ qty: 1.5 }, /whole shares/);
});
test('a day order that trades after hours ends at 8 PM, the others at the close; 5 PM after an early close', async () => {
  const at = (d, h) => nyAt(d, h * 60);
  assert.equal(P.dayOf(false, at('2027-01-04', 17)), '2027-01-05'); assert.equal(P.dayOf(true, at('2027-01-04', 17)), '2027-01-04'); assert.equal(P.dayOf(true, at('2027-01-04', 20.5)), '2027-01-05');
  assert.equal(P.dayOf(true, at('2027-11-26', 16)), '2027-11-26'); assert.equal(P.dayOf(true, at('2027-11-26', 17.5)), '2027-11-29');
  status = 'closed'; const a = await P.place(uid, { symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: up(0.5) }), b = await P.place(uid, { symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: up(0.5), extended: true }); assert.equal(b.extended, true);
  await run("UPDATE paper_orders SET day = '2027-01-04' WHERE id IN (?, ?)", a.id, b.id); await P.runPaperOrders(at('2027-01-04', 16.5)); assert.equal((await row(a.id)).status, 'expired'); assert.equal((await row(b.id)).status, 'open');
  await P.runPaperOrders(at('2027-01-04', 20)); const o = await row(b.id); assert.equal(o.status, 'expired'); assert.match(o.note, /8 PM/);
});
test('a stop waits for regular hours', async () => {
  status = 'open'; const o = await P.place(uid, { symbol: 'AAPL', side: 'sell', qty: 1, type: 'stop', stop_price: up(0.95) }); status = 'pre-market'; await run('UPDATE paper_orders SET stop_price = ? WHERE id = ?', up(1.01), o.id); quote = q(0.9, 0.901); await P.runPaperOrders(); assert.equal((await row(o.id)).status, 'open');
  status = 'open'; await P.runPaperOrders(); assert.equal((await row(o.id)).status, 'filled');
  status = 'closed'; assert.equal(await P.runPaperOrders(), 0);
});
