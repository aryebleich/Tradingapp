// RISK-03: a member's own limits read an options order as what it can lose, in dollars, and by the stock it is on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { optionWorth, namesOf, closesOnly, optionOf } from '../src/trading/option-worth.js';
const { checkOrder } = await import('../src/trading/risk.js'), srv = await serve(); after(() => srv.close());
const C = k => `AAPL270618C${String(k * 1000).padStart(8, '0')}`, P = k => C(k).replace('C0', 'P0'), leg = (symbol, side, ratio_qty = 1, position_intent) => ({ symbol, side, ratio_qty, ...(position_intent ? { position_intent } : {}) });
const ml = (legs, limitPrice, qty = 1) => ({ order_class: 'mleg', symbol: '', side: 'buy', qty, limitPrice, legs });

test('what an options order puts to work', () => {
  assert.deepEqual(optionOf(C(150)), { root: 'AAPL', call: true, strike: 150 }); assert.equal(optionWorth({ symbol: 'AAPL', qty: 1, limitPrice: 5 }), undefined, 'a stock order is not touched');
  assert.equal(optionWorth({ symbol: C(150), qty: 2, limitPrice: 3.5 }), 700); assert.equal(optionWorth({ symbol: C(150), qty: 2 }), null, 'a market order has no known price');
  const spread = [leg(C(150), 'buy'), leg(C(160), 'sell')]; assert.equal(optionWorth(ml(spread, 4, 3)), 1200, 'a debit spread: what is paid');
  assert.equal(Math.round(optionWorth(ml([leg(P(150), 'sell'), leg(P(145), 'buy')], -1.25, 2))), 750, 'a credit spread: the width less the credit');
  assert.equal(optionWorth(ml([leg(P(140), 'buy'), leg(P(145), 'sell'), leg(C(160), 'sell'), leg(C(165), 'buy')], -2)), 300, 'an iron condor loses on one side only');
  assert.equal(optionWorth(ml([leg(C(150), 'buy'), leg(C(160), 'sell', 2)], 1)), 16000, 'an uncovered call counts as its stock'); assert.equal(optionWorth(ml([leg(P(150), 'sell'), leg(C(150), 'buy')], 1)), 15100);
  assert.equal(optionWorth(ml(spread, undefined)), null);
  assert.deepEqual(namesOf(ml(spread, 1)), [C(150), 'AAPL', C(160)]); assert.equal(closesOnly(ml([leg(C(1), 'sell', 1, 'sell_to_close'), leg(C(2), 'buy', 1, 'buy_to_close')], 1)), true); assert.equal(closesOnly(ml(spread, 1)), false); assert.equal(closesOnly({ symbol: 'AAPL' }), false);
});
test('the limits hold for options orders; an order that only closes still runs', async () => {
  const c = srv.client(), u = await c.signup('optlim@example.com'), deps = { price: async () => null, summarize: async () => ({ equity: 10000, positions: [] }) }, go = o => checkOrder(u.id, 'paper', o, 'web', deps).then(r => r.value, e => e.message);
  const one = { symbol: C(150), side: 'buy', qty: 1, limitPrice: 3 }, spread = ml([leg(P(150), 'sell'), leg(P(145), 'buy')], -1);
  assert.equal(await go(one), 300); assert.equal(await go({ symbol: C(150), side: 'buy', qty: 1 }), 0, 'no limits set: nothing changes');
  await c('/risk', { maxOrderUsd: 250 }, 'PUT'); assert.match(await go(one), /\$300\.00 is over your \$250 limit/); assert.match(await go(spread), /\$400\.00 is over/); assert.match(await go({ symbol: C(150), side: 'buy', qty: 1 }), /Use a limit price/);
  await c('/risk', { maxOrderUsd: 0, maxPositionPct: 3 }, 'PUT'); assert.match(await go(spread), /This options order would be 4\.0% of the account/);
  await c('/risk', { maxPositionPct: 0, denySymbols: 'AAPL' }, 'PUT'); assert.match(await go(one), /AAPL is on your blocked list/); assert.match(await go(spread), /AAPL is on your blocked list/);
  await c('/risk', { denySymbols: '', allowSymbols: 'AAPL' }, 'PUT'); assert.equal(await go(one), 300); await c('/risk', { allowSymbols: 'MSFT' }, 'PUT'); assert.match(await go(one), /AAPL is not on your allowed list/);
  await c('/risk', { allowSymbols: '', maxOrderUsd: 1 }, 'PUT'); assert.equal(await go(ml([leg(C(150), 'sell', 1, 'sell_to_close'), leg(C(160), 'buy', 1, 'buy_to_close')], -4)), undefined, 'closing is never held back');
});
