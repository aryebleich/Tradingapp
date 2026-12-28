// FREEZE-03: the ticket's price and the market lists answer within seconds while a data source hangs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sharedSoon, sharedClear } from '../src/core/shared-cache.js';
import { serve } from './client.js';

const srv = await serve(); after(() => srv.close());
const hang = () => new Promise(() => {}), T = { wait: 60, keep: 10 * 60e3 };

test('a late source gives the last good answer with its time; without one it fails fast', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  await assert.rejects(sharedSoon('s:none', 10, 10, hang, T), e => e.status === 503 && e.dataDown);
  assert.equal((await sharedSoon('s:a', 1000, 1000, async () => 7, T)).late, false); t.mock.timers.tick(5000);
  assert.deepEqual(await sharedSoon('s:a', 1000, 1000, hang, T), { v: 7, at: 1e12, late: true });
  t.mock.timers.tick(3000); const t0 = performance.now(); assert.equal((await sharedSoon('s:a', 1000, 1000, hang, { ...T, wait: 2000 })).late, true); assert.ok(performance.now() - t0 < 1000, 'a load that is already late is not waited for again');
  t.mock.timers.tick(11 * 60e3); await assert.rejects(sharedSoon('s:a', 1000, 1000, hang, T), /not answering/, 'too old to show');
});
test('an outage keeps the last good answer; "unknown symbol" is an answer and is passed on; recovery replaces it', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 }); await sharedSoon('s:b', 10, 10, async () => 1, T); t.mock.timers.tick(5000);
  const fail = status => async () => { throw Object.assign(new Error('x'), { status }); };
  assert.equal((await sharedSoon('s:b', 10, 10, fail(503), T)).v, 1); await assert.rejects(sharedSoon('s:b', 10, 10, fail(404), T), e => e.status === 404);
  const r = await sharedSoon('s:b', 10, 10, async () => 2, T); assert.equal(r.v, 2); assert.equal(r.late, false);
});
test('the ticket and the world list still work, and say nothing about being late when prices are fine', async () => {
  const c = srv.client(); await c.signup('soon@example.com'); const q = (await c('/desk/quote/AAPL?account=paper&side=buy&type=market&qty=1')).body; assert.ok(q.price > 0); assert.equal(q.late, undefined); assert.equal(q.holding.qty, 0); assert.ok(q.costs);
  const w = await c('/market/overview/world'); assert.equal(w.status, 200); assert.ok(w.body.groups[0].funds.length); sharedClear(); assert.equal((await c('/desk/quote/NOT A SYMBOL')).status >= 400, true);
});
