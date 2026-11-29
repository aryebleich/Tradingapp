// BUG-003: with margin on, the practice account's buying power is worked out inside the fill's transaction,
// so two buys sent at once can't both use the same margin room. This checks the behaviour (the limit holds for
// orders sent together, and one order alone still fits); the exact interleaving isn't reproducible here, so
// test/bugfixes.test.js also checks that the room is read inside the transaction.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());

test('two margin buys at once: each fits alone, together they would pass twice the equity, so one is refused', async () => {
  const c = srv.client(); await c.signup('margin-race@example.com');
  assert.equal((await c('/shortdesk/margin', { account: 'paper', on: true }, 'PUT')).body.status, 'on');
  const cash0 = (await c('/account?account=paper')).body?.cash;
  // About 60% of twice the equity each: the first fits, the second would take the account past 2x.
  const price = (await c('/quote/SPY')).body?.price;
  assert.ok(price > 0 && cash0 > 0, 'quote and paper cash');
  const qty = Math.floor((cash0 * 1.2) / price);
  const [a, b] = await Promise.all([1, 2].map(() => c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty })));
  const ok = [a, b].filter(r => r.status === 200);
  assert.equal(ok.length, 1, `one buy fills, the other is refused (got ${a.status} ${JSON.stringify(a.body).slice(0, 80)} / ${b.status} ${JSON.stringify(b.body).slice(0, 80)})`);
  assert.match(([a, b].find(r => r.status !== 200).body.error || ''), /buying power/);
  // Alone, the same order fits: a fresh account takes it.
  const d = srv.client(); await d.signup('margin-alone@example.com');
  await d('/shortdesk/margin', { account: 'paper', on: true }, 'PUT');
  assert.equal((await d('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty })).status, 200);
});
