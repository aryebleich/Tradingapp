// MARGIN-02: the intraday margin meter.
import { test, after as done } from 'node:test';
import assert from 'node:assert/strict';
import { room, after, rateFor, lowest } from '../src/trading/margin-room.js';
import { serve } from './client.js';
const srv = await serve(); done(() => srv.close());

test('room, the fall that uses it up, and the levels', () => {
  const m = room({ equity: 10000, cash: -10000, long: 20000, short: 0, maintenance: 6000 });
  assert.equal(m.room, 4000); assert.equal(m.loan, 10000); assert.equal(m.usedPct, 60); assert.equal(m.fallPct, 28.57); assert.equal(m.level, 'ok');
  const f = m.fallPct / 100; assert.ok(Math.abs((10000 - 20000 * f) - 6000 * (1 - f)) < 3, 'at that fall equity equals the requirement');
  assert.equal(room({ equity: 5000, cash: -15000, long: 20000, short: 0, maintenance: 6000 }).level, 'over');
  assert.equal(room({ equity: 6500, cash: -13500, long: 20000, short: 0, maintenance: 6000 }).level, 'tight');
  const cash = room({ equity: 10000, cash: 0, long: 10000, short: 0, maintenance: 3000 }); assert.equal(cash.borrowed, false); assert.equal(cash.fallPct, null); assert.equal(cash.level, 'ok');
});
test('an order: buying uses room, selling frees it, a short and a leveraged fund ask for more', () => {
  const a = { equity: 10000, cash: 0, long: 10000, short: 0, maintenance: 3000 };
  const b = after(a, { side: 'buy', value: 5000 }); assert.equal(b.room, 5500); assert.equal(b.loan, 5000);
  assert.equal(after(a, { side: 'sell', value: 4000, held: 10000 }).room, 8200);
  const s = after(a, { side: 'sell', value: 4000, held: 0 }); assert.equal(s.short, 4000); assert.equal(s.room, 5800); assert.equal(s.borrowed, true);
  assert.equal(after({ equity: 10000, cash: 14000, long: 0, short: 4000, maintenance: 1200 }, { side: 'buy', value: 4000, held: -4000 }).room, 10000, 'covering frees all of it');
  assert.equal(rateFor('AAPL'), 0.3); assert.ok(rateFor('TQQQ') >= 0.89); assert.ok(rateFor('SQQQ') >= 0.89, 'inverse funds too'); assert.equal(rateFor('BTC/USD'), 1);
});
test('the lowest room is per day', () => {
  const x = lowest(null, 'd1', 50, 1); assert.equal(lowest(x, 'd1', 60, 2), x); assert.equal(lowest(x, 'd1', 40, 3).room, 40); assert.equal(lowest(x, 'd2', 90, 4).room, 90);
});
test('the route: sign-in needed, own account only, input checked, nothing sent', async () => {
  const c = srv.client(); assert.equal((await srv.client()('/invest/margin/room')).status, 401); await c.signup('room@example.com');
  const r = await c('/invest/margin/room?account=paper'); assert.equal(r.status, 200); assert.equal(r.body.estimated, true); assert.equal(r.body.now.borrowed, false); assert.equal(r.body.low.room, r.body.now.room); assert.equal(r.body.after, undefined);
  const o = (await c('/invest/margin/room?symbol=tqqq&side=buy&qty=10')).body; assert.equal(o.order.leveraged, true); assert.ok(o.after.room < o.now.room); assert.equal((await c('/invest/margin/room')).body.now.room, r.body.now.room);
  for (const q of ['symbol=%3Cb%3E&qty=1', 'symbol=AAPL&qty=0', 'symbol=AAPL&qty=x', 'symbol=AAPL&qty=1e9']) assert.equal((await c('/invest/margin/room?' + q)).status, 400, q);
  assert.ok((await c('/invest/margin/room?account=alpaca')).status >= 400, 'an account that is not theirs');
});
