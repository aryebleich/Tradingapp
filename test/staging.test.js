// STAGE-01: a list of orders, one review, one send; every order goes through placeOrder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const C = await import('../public/staging-core.js');
const S = await import('../src/trading/staging.js');
const { one, run } = await import('../src/core/db.js');

let srv; before(async () => { srv = await serve(); await srv.client().signup('stage-owner@example.com'); }); after(() => srv.close());
const member = async name => { const c = srv.client(), u = await c.signup(`${name}@example.com`); await c('/account'); return { c, id: u.id }; };
const add = (m, order) => m.c('/staging', { account: 'paper', order: { symbol: 'AAPL', side: 'buy', type: 'market', qty: 1, ...order } });

test('only known fields are kept, and an incomplete order is refused with a plain message', () => {
  assert.deepEqual(C.cleanStaged({ symbol: ' aapl ', qty: '2', side: 'x', evil: 1, byHand: true, _fromQueue: true, expectedPrice: 5 }), { symbol: 'AAPL', side: 'buy', type: 'market', qty: 2, time_in_force: 'day' });
  assert.deepEqual(C.cleanStaged({ symbol: 'AAPL', qty: 2, order_class: 'bracket', take_profit_price: '12', stop_loss_price: '9' }).stop_loss, { stop_price: 9 });
  const mk = C.cleanStaged({ symbol: 'AAPL', qty: 1, type: 'market', limit_price: '5', stop_price: '4', trail_percent: '2' });
  assert.deepEqual([mk.limit_price, mk.stop_price, mk.trail_percent, C.lineOf(mk)], [undefined, undefined, undefined, 'Buy 1 AAPL · market'], 'a price typed for another type is dropped');
  assert.equal(C.cleanStaged({ symbol: 'AAPL', qty: 1, side: 'buy', allow_short: true }).allowShort, undefined);
  for (const b of [{ symbol: 'BTC/USD', qty: 1 }, { symbol: 'AAPL' }, { symbol: 'AAPL', qty: -1 }, { symbol: 'AAPL', qty: 1, type: 'limit' }, { symbol: 'AAPL', qty: 1, type: 'stop' }, { symbol: 'AAPL', qty: 1, order_class: 'oco' }, { symbol: 'AAPL', qty: 1, type: 'magic' }]) assert.throws(() => C.cleanStaged(b), { status: 400 });
});

test('the review adds the list up: sells first, cash, weights, leverage and what would be refused', () => {
  const o = (id, x) => ({ id, price: 100, order: C.cleanStaged({ symbol: 'AAA', qty: 10, ...x }) });
  const acct = { equity: 10000, cash: 1000, positions: [{ symbol: 'BBB', qty: 20, value: 2000 }] };
  const r = C.combine([o(1, {}), o(2, { symbol: 'BBB', side: 'sell', qty: 20 }), o(3, { symbol: 'CCC', qty: 20, order_class: 'bracket', type: 'limit', limit_price: 50, take_profit_price: 60, stop_loss_price: 45 })], acct, s => (s === 'CCC' ? 3 : 1));
  assert.deepEqual(r.orders.map(x => x.id), [2, 1, 3]);
  assert.deepEqual([r.buys, r.sells, r.atStop, r.cash.after], [2000, 2000, 100, 1000]);
  assert.deepEqual(r.exposure, { before: 20, after: 40 }); // 1,000 plain + 1,000 at three times
  assert.ok(r.warnings.some(w => /money from the sells/.test(w))); assert.ok(r.warnings.some(w => /1 buy has no stop/.test(w)));
  // Two sells of the same shares: the second has nothing left. A refused order moves no totals.
  const two = C.combine([o(1, { symbol: 'BBB', side: 'sell', qty: 15 }), o(2, { symbol: 'BBB', side: 'sell', qty: 15 })], acct);
  assert.equal(two.orders[0].blocked, null); assert.match(two.orders[1].blocked, /Only 5 BBB left/); assert.equal(two.sells, 1500);
  // More than the cash, a price that is missing, and a short sale.
  assert.ok(C.combine([o(1, { qty: 30 })], acct).warnings.some(w => /\$2,000\.00 more than the cash/.test(w)));
  const np = C.combine([{ ...o(1, {}), price: null }], acct); assert.equal(np.orders[0].value, null); assert.ok(np.warnings.some(w => /No price right now for AAA/.test(w)));
  assert.ok(C.combine([o(1, { side: 'sell', allow_short: true })], acct).warnings.some(w => /no upper limit/.test(w)));
});

test('three orders go with one review, and a refused one does not stop the rest', async () => {
  const m = await member('stage-a');
  assert.equal((await add(m, { qty: 2 })).status, 200); await add(m, { symbol: 'MSFT', side: 'sell', qty: 5 }); const l = (await add(m, { symbol: 'MSFT', type: 'limit', limit_price: 0.5, qty: 1, time_in_force: 'gtc' })).body;
  assert.equal(l.orders.length, 3); assert.equal((await one('SELECT COUNT(*) n FROM fills WHERE user_id = ?', m.id)).n, 0, 'nothing is sent by adding');
  const v = (await m.c('/staging/check', { account: 'paper' })).body;
  assert.match(v.orders[0].blocked, /no MSFT left/i); assert.equal(v.live, false);
  assert.equal((await m.c('/staging/send', { account: 'paper', ids: v.orders.map(o => o.id) })).status, 400, 'needs the review');
  const r = (await m.c('/staging/send', { account: 'paper', confirmed: true, ids: v.orders.map(o => o.id) })).body;
  assert.deepEqual([r.sent, r.refused], [2, 1]); assert.equal(r.results[0].ok, false); assert.equal(r.results[1].status, 'filled'); assert.equal(r.results[2].status, 'open');
  assert.equal(r.orders.length, 1); assert.ok(r.orders[0].error); assert.equal(r.orders[0].unsure, false);
  assert.equal((await one("SELECT qty FROM positions WHERE user_id = ? AND symbol = 'AAPL'", m.id)).qty, 2);
});

test('sending twice at once, and orders added after the review, never send anything unseen', async () => {
  const m = await member('stage-b'); await add(m, {}); await add(m, {});
  const ids = (await m.c('/staging?account=paper')).body.orders.map(o => o.id); await add(m, { symbol: 'MSFT' });
  const calls = [], place = async (u, a, o) => { calls.push(o.symbol); await new Promise(r => setTimeout(r, 20)); return { status: 'filled' }; };
  await Promise.all([S.sendAll(m.id, 'paper', ids, { place }), S.sendAll(m.id, 'paper', ids, { place })]);
  assert.deepEqual(calls, ['AAPL', 'AAPL']); assert.equal((await m.c('/staging?account=paper')).body.orders[0].symbol, 'MSFT');
});

test('no clear answer from a brokerage is said plainly; a clear refusal is not', async () => {
  const m = await member('stage-c');
  const go = async e => { await run('DELETE FROM staged_orders WHERE user_id = ?', m.id); await run("INSERT INTO staged_orders (user_id, account, body, created_at) VALUES (?, 'alpaca', ?, 1)", m.id, JSON.stringify(C.cleanStaged({ symbol: 'AAPL', qty: 1 }))); const id = (await one('SELECT id FROM staged_orders WHERE user_id = ?', m.id)).id; return (await S.sendAll(m.id, 'alpaca', [id], { place: async () => { throw e; } }))[0]; };
  const t = await go(Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' })); assert.equal(t.unsure, true); assert.match(t.error, /Check your open orders/);
  assert.equal((await go(Object.assign(new Error('not responding'), { status: 503, breakerOpen: true }))).unsure, false);
  assert.equal((await go(Object.assign(new Error('insufficient buying power'), { status: 403 }))).error, 'insufficient buying power');
});

test('the member\'s own rules, the lock and other members', async () => {
  const m = await member('stage-d'), x = await member('stage-e'); const id = (await add(m, {})).body.orders[0].id;
  assert.equal((await x.c('/staging?account=paper')).body.orders.length, 0); assert.equal((await x.c('/staging/' + id, {}, 'DELETE')).status, 404);
  assert.equal((await x.c('/staging/send', { account: 'paper', confirmed: true, ids: [id] })).body.sent, 0); assert.equal((await srv.client()('/staging')).status, 401);
  assert.equal((await add({ c: (p, b) => m.c(p, { ...b, account: 'alpaca' }) }, {})).status, 409, 'not connected');
  await m.c('/risk/kill', { on: true });
  const v = (await m.c('/staging/check', { account: 'paper' })).body; assert.match(v.orders[0].blocked, /Kill switch/);
  const r = (await m.c('/staging/send', { account: 'paper', confirmed: true, ids: [id] })).body; assert.equal(r.refused, 1);
  for (let i = 1; i < C.MAX_STAGED; i++) await add(x, {}); await add(x, {}); assert.equal((await add(x, {})).status, 409, 'a full list');
  assert.equal((await x.c('/staging?account=paper', {}, 'DELETE')).body.removed, C.MAX_STAGED);
});
