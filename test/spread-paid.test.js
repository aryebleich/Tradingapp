// EXEC-02: what past orders paid in spread, from the quote recorded when each was sent.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one } from '../src/core/db.js';
import { auditAppend } from '../src/trading/execution.js';
const { checkFill, spreadPaid } = await import('../src/trading/spreadpaid.js');
const srv = await serve(); after(() => srv.close());
const T = 1.8e12, q = (bid, ask, more = {}) => ({ bid, ask, capturedAt: T, quoteTime: new Date(T - 1000).toISOString(), ...more });
const S = (more = {}) => ({ event: 'sent', side: 'buy', symbol: 'AAPL', venue: 'alpaca', at: T, quote: q(99.98, 100.02), ...more }), F = (more = {}) => ({ event: 'filled', side: 'buy', symbol: 'AAPL', venue: 'alpaca', qty: 10, price: 100.02, at: T + 500, ...more });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a fill against the middle of the quote: buys, sells, better than the middle, option contracts, dollar orders', () => {
  near(checkFill(S(), F()).cost, 0.2); near(checkFill(S(), F()).atMid, 1000);
  near(checkFill(S(), F({ side: 'sell', price: 99.98 })).cost, 0.2);
  near(checkFill(S(), F({ price: 99.99 })).cost, -0.1);
  near(checkFill(S({ quote: q(1.98, 2.02) }), F({ symbol: 'AAPL270115C00150000', qty: 1, price: 2.02 })).cost, 2);
  near(checkFill(S({ notional: 1000.2 }), F({ qty: null })).cost, 0.2);
});
test('an order is not checked when the quote then is unknown, old or too wide, or it filled later', () => {
  for (const bad of [null, { last: 100, capturedAt: T }, q(null, 100), q(101, 100)]) assert.equal(checkFill(S({ quote: bad }), F()).skip, 'noQuote');
  assert.equal(checkFill(undefined, F()).skip, 'noQuote');
  assert.equal(checkFill(S({ quote: q(99.98, 100.02, { quoteTime: new Date(T - 61e3).toISOString() }) }), F()).skip, 'oldQuote');
  assert.equal(checkFill(S({ quote: q(90, 110) }), F()).skip, 'wideQuote'); assert.equal(checkFill(S(), F({ at: T + 61e3 })).skip, 'lateFill');
});
test('the report: brokerage and practice apart, one fill per order, each member sees only their own', async () => {
  const c = srv.client(), other = srv.client(); await c.signup('sp-a@example.com'); await other.signup('sp-b@example.com');
  assert.equal((await srv.client()('/exec/spread')).status, 401);
  const id = (await one("SELECT id FROM users WHERE email = 'sp-a@example.com'")).id;
  const put = async (ref, s, f, kind = 'order') => { await auditAppend(id, 'order', { ...S(s), orderRef: ref }); if (f) await auditAppend(id, kind, { ...F(f), orderRef: ref }); };
  await put('a', {}, {}); await auditAppend(id, 'fill', { ...F(), orderRef: 'a' });
  await put('b', { at: T + 10 }, { side: 'sell', price: 99.98, at: T + 900 }, 'fill');
  await put('c', { venue: 'paper' }, { venue: 'paper' }); await put('d', { quote: null }, {}); await put('e', {}, { at: T + 9e5 }); await put('f', {}, null);
  const { status, body: r } = await c('/exec/spread'); assert.equal(status, 200);
  assert.equal(r.filled, 5); assert.deepEqual(r.brokerage, { orders: 2, cost: 0.4, bps: 2 }); assert.equal(r.practice.orders, 1);
  assert.equal(r.notChecked.reduce((t, x) => t + x.n, 0), 2); assert.equal(r.orders[0].side, 'sell');
  const none = (await other('/exec/spread')).body; assert.equal(none.filled, 0); assert.equal(none.brokerage.bps, null); assert.deepEqual(none.orders, []);
  assert.equal((await spreadPaid(id)).partial, false);
});
