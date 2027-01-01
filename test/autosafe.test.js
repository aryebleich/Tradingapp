// X-05: limits and a dry run for orders nobody presses a button for. Closing a position is never held back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const A = await import('../src/trading/autosafe.js');
const { all, one } = await import('../src/core/db.js');
const { placeOrder, accountSummary } = await import('../src/trading/brokers.js');
const { checkOrder } = await import('../src/trading/risk.js');
let srv, n = 0; before(async () => { srv = await serve(); }); after(() => srv.close());
const member = async () => { const c = srv.client(), u = await c.signup(`auto${++n}@example.com`); return { c, id: u.id, set: b => c('/risk/auto', b, 'PUT'), buy: (symbol, source, o = {}) => placeOrder(u.id, 'paper', { symbol, side: 'buy', notional: 50, ...o }, source) }; };

test('what is saved is cleaned, and the tighter limit wins', () => {
  const s = A.cleanAuto({ perDay: '7.9', each: -1, maxUsd: 'x', dry: 'yes', one: { 'aibot:3': { perDay: 2, maxUsd: 90 }, 'bot:1': {}, '__proto__x': { dry: true }, 'a b': { dry: true }, webhook: { dry: true } } });
  assert.deepEqual(s, { perDay: 7, each: 0, maxUsd: 0, dry: false, one: { 'aibot:3': { perDay: 2, maxUsd: 90, dry: false }, webhook: { perDay: 0, maxUsd: 0, dry: true } } });
  assert.deepEqual(A.limitsFor({ ...s, maxUsd: 50 }, 'aibot:3'), { all: 7, each: 2, maxUsd: 50, dry: false }); assert.equal(A.limitsFor(s, 'webhook').dry, true);
  assert.equal(Object.keys(A.cleanAuto({ one: Object.fromEntries(Array.from({ length: 150 }, (_, i) => ['bot:' + i, { dry: true }])) }).one).length, A.MAX_ONE);
  assert.equal(A.autoKey({}, 'strategy:4:stop'), 'strategy:4'); assert.equal(A.autoKey({ autoId: 'aibot:9' }, 'aibot'), 'aibot:9');
  for (const s of ['web', 'sms', 'close-all', 'paper-limit', 'guard', 'ai']) assert.equal(A.isAuto({}, s), false, s); assert.equal(A.isAuto({ byHand: true }, 'equalize'), false); assert.equal(A.isAuto({}, 'webhook'), true);
});

test('the daily limit holds for all automations together, also when they fire at once; hand orders and closing go on', async () => {
  const { c, id, set, buy } = await member(); assert.equal((await srv.client()('/risk/auto')).status, 401);
  assert.equal((await set({ perDay: 3 })).status, 200);
  const r = await Promise.allSettled(['bot', 'webhook', 'scanner:1', 'strategy:1', 'aibot', 'fleet:1'].map(s => buy('SPY', s))); const why = r.map(x => x.reason?.message || 'ok').join(' | ');
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 3, why); assert.match(r.find(x => x.status === 'rejected').reason.message, /limit of 3 automatic orders a day/);
  assert.equal((await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', notional: 50 })).status, 200);
  const held = (await accountSummary(id, 'paper')).positions.find(p => p.symbol === 'SPY').qty;
  assert.ok(await placeOrder(id, 'paper', { symbol: 'SPY', side: 'sell', qty: held / 2 }, 'bot'));
  const v = (await c('/risk/auto')).body; assert.equal(v.today, 3); assert.equal(v.list.reduce((a, x) => a + x.today, 0), 3);
});

test('one automation has its own number and size; the others are not touched', async () => {
  const { set, buy } = await member(); await set({ maxUsd: 100, one: { 'aibot:1': { perDay: 1 }, 'aibot:2': { maxUsd: 20 } } });
  await buy('SPY', 'aibot', { autoId: 'aibot:1' }); await assert.rejects(buy('SPY', 'aibot', { autoId: 'aibot:1' }), /reached its 1 order for today/);
  await assert.rejects(buy('SPY', 'aibot', { autoId: 'aibot:2' }), /\$50.00 is over your limit of \$20/); await buy('SPY', 'aibot', { autoId: 'aibot:3' });
  await assert.rejects(buy('SPY', 'bot', { notional: 101 }), e => e.risk && e.rule === 'auto');
  // An order that was counted and then waited in the queue is not refused by its own count.
  await buy('SPY', 'aibot', { autoId: 'aibot:1', _counted: true, _fromQueue: true });
});

test('a dry run writes the order down once a day, sends nothing, and still lets a position be closed', async () => {
  const { c, id, set, buy } = await member(); await buy('SPY', 'strategy:1'); await set({ dry: true });
  const before = (await accountSummary(id, 'paper')).cash, dry = e => e.dryRun === true && !/hold|position|insufficient/i.test(e.message);
  for (let i = 0; i < 3; i++) await assert.rejects(buy('AAPL', 'bot', { autoId: 'bot:5', why: 'Rule bot "Dip": RSI <b>.' }), dry);
  await assert.rejects(placeOrder(id, 'paper', { symbol: 'SPY', side: 'sell', qty: 0.01 }, 'strategy:1'), dry, 'a rebalance sells nothing when it may not buy');
  assert.equal((await accountSummary(id, 'paper')).cash, before);
  assert.ok(await placeOrder(id, 'paper', { symbol: 'SPY', side: 'sell', qty: 0.01 }, 'strategy:1:stop')); assert.ok(await placeOrder(id, 'paper', { symbol: 'SPY', side: 'sell', qty: 0.01 }, 'bot'));
  const v = (await c('/risk/auto')).body; assert.deepEqual(v.dry.map(d => [d.symbol, d.side]), [['SPY', 'sell'], ['AAPL', 'buy']]); assert.equal(v.dry[1].value, 50); assert.match(v.dry[1].why, /Dip/);
  assert.equal((await all("SELECT 1 FROM risk_log WHERE user_id = ? AND kind = 'block'", id)).length, 1, 'one message a day');
  assert.equal((await srv.client().signup(`auto${++n}@example.com`)).id > id, true);
});

test('an order another rule refuses is not in the dry-run list; a short that opens is limited, one that closes is not', async () => {
  const { c, id, set, buy } = await member(); await set({ dry: true }); await c('/risk', { denySymbols: 'GME' }, 'PUT');
  await assert.rejects(buy('GME', 'bot'), /blocked list/); assert.equal((await one("SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND kind = 'dry'", id)).n, 0);
  await set({ maxUsd: 10 });
  const at = qty => ({ summarize: async () => ({ equity: 1e5, positions: qty ? [{ symbol: 'XYZ', qty, value: qty * 10 }] : [] }), price: async () => 10 }), chk = (o, q) => checkOrder(id, 'paper', { symbol: 'XYZ', qty: 5, ...o }, 'livepair:1', at(q));
  await assert.rejects(chk({ side: 'sell' }, 0), /over your limit/); assert.equal((await chk({ side: 'sell' }, 9)).auto, null); assert.equal((await chk({ side: 'buy' }, -5)).auto, null); await assert.rejects(chk({ side: 'buy', qty: 6 }, -5), /over your limit/);
  assert.equal((await chk({ side: 'sell', qty: 1 }, 0)).auto, 'livepair:1');
});
