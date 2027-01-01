// X-08: how orders filled: expected against actual, times, and the monthly sums.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, all } from '../src/core/db.js';
import { nyAt } from '../src/core/time.js';
import { auditAppend } from '../src/trading/execution.js';
const Q = await import('../src/trading/execquality.js');
(await import('../src/trading/paperorders.js')).deps.status = () => 'open'; // the clock of the computer never decides a test (E-13)
const srv = await serve(); after(() => srv.close());
const T = Date.now(), quote = (bid, ask, x = {}) => ({ bid, ask, capturedAt: T, quoteTime: new Date(T - 500).toISOString(), ...x });
const S = (x = {}) => ({ event: 'sent', side: 'buy', symbol: 'AAPL', venue: 'alpaca', type: 'market', at: T, quote: quote(99.98, 100), ...x }), F = (x = {}) => ({ event: 'filled', side: 'buy', symbol: 'AAPL', venue: 'alpaca', qty: 10, price: 100.05, at: T + 900, filledAt: 'x', ...x });

test('the expected price: the other side, a better quote than the limit, a stop, or nothing', () => {
  const e = x => Q.expectedPrice(S(x)); assert.equal(e({}).price, 100); assert.equal(e({ side: 'sell' }).price, 99.98);
  assert.equal(e({ type: 'limit', limitPrice: 99 }).price, 99); assert.equal(e({ type: 'limit', limitPrice: 120 }).price, 100, 'a limit above the ask expects the ask'); assert.equal(e({ type: 'limit', limitPrice: 90, side: 'sell' }).price, 99.98);
  assert.equal(e({ type: 'stop', stopPrice: 95, side: 'sell' }).price, 95); assert.ok(e({ type: 'trailing_stop' }).why); assert.equal(e({ source: 'paper-stop', type: undefined }).price, 100);
  for (const q of [null, quote(90, 110), quote(99, 100, { quoteTime: new Date(T - 90e3).toISOString() })]) assert.ok(e({ quote: q }).why); assert.equal(e({ quote: { last: 50, bid: null, ask: null, capturedAt: T } }).price, 50);
});
test('one fill: cents, basis points, dollars and times', () => {
  const m = Q.measure(S(), { at: T + 120 }, F()); assert.equal(m.cents, 5); assert.equal(m.bps, 5); assert.ok(Math.abs(m.cost - 0.5) < 1e-9); assert.deepEqual([m.ackMs, m.fillMs], [120, 900]);
  assert.equal(Q.measure(S({ side: 'sell' }), null, F({ side: 'sell', price: 100 })).cents, -2, 'sold higher is better'); assert.ok(Math.abs(Q.measure(S(), null, F({ symbol: 'AAPL270115C00150000', qty: 1, price: 101 })).cost - 100) < 1e-9);
  const lost = Q.measure(undefined, null, F()); assert.deepEqual([lost.expected, lost.cost, lost.ackMs, lost.fillMs], [null, null, null, null]);
  const h = (m, s = 'AAPL', d = '2026-12-30') => Q.HOURS.indexOf(Q.hourOf(s, nyAt(d, m))); assert.deepEqual([h(500), h(570), h(600), h(720), h(930), h(960), h(600, 'BTC/USD'), h(600, 'AAPL', '2026-12-25'), h(760, 'AAPL', '2026-11-27')], [0, 1, 2, 3, 4, 5, 6, 6, 4]);
});
test('the month: sums, brokerage and practice apart, own orders only; a real practice order is logged with its type', async () => {
  const c = srv.client(), other = srv.client(), id = (await c.signup('xq-a@example.com')).id; await other.signup('xq-b@example.com'); assert.equal((await srv.client()('/exec/quality')).status, 401);
  const put = async (ref, s, f, ack = 100) => { await auditAppend(id, 'order', { ...S(s), orderRef: ref }); await auditAppend(id, 'order', { event: 'accepted', orderRef: ref, venue: 'alpaca', at: T + ack }); if (f) await auditAppend(id, 'fill', { ...F(f), orderRef: ref }); };
  await put('a', {}, {}); await put('b', { type: 'limit', limitPrice: 100 }, { price: 99.95 }, 300); await put('c', { quote: null }, {}); await put('d', {}, null); await auditAppend(id, 'fill', { ...F({ at: T - 70 * 864e5 }), orderRef: 'old' });
  const r = (await c('/exec/quality')).body; assert.deepEqual([r.total.orders, r.total.measured, r.total.cost, r.total.bps, r.total.better, r.total.worse, r.total.fillMs], [3, 2, 0, 0, 1, 1, 900]); assert.deepEqual(r.byType.map(x => [x.name, x.orders]), [['Market', 2], ['Limit', 1]]); assert.equal(r.byBroker.length, 1); assert.equal(r.byHour.length, 1);
  assert.equal((await c('/exec/quality?practice=1')).body.total.orders, 0); assert.equal((await c('/exec/quality?month=1999-01%27')).body.month, r.month); assert.equal((await other('/exec/quality')).body.total.orders, 0);
  await c('/account'); const o = await c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1 }); assert.equal(o.status, 200); await c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: +(o.body.price * 1.01).toFixed(2) });
  const p = (await c('/exec/quality?practice=1')).body; assert.equal(p.total.orders, 2); assert.deepEqual(p.byType.map(x => x.name).sort(), ['Limit', 'Market']); assert.ok(p.orders.every(x => x.expected > 0 && x.ackMs >= 0));
  const sent = (await all("SELECT data FROM exec_audit WHERE user_id = ? AND data LIKE '%\"event\":\"sent\"%'", id)).map(x => JSON.parse(x.data)).filter(x => x.venue === 'paper'); assert.equal(sent[0].type, 'market'); assert.ok((await one('SELECT 1 ok')).ok);
  assert.equal((await c('/exec/verify')).body.ok, true);
});
