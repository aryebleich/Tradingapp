// E-07: two linked orders on the practice account, where the first to fill cancels the other.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const P = await import('../src/trading/paperorders.js'), L = await import('../public/pages/linked.js');
P.deps.status = () => 'open'; // the clock of the computer never decides a test (E-13)
const { all, run } = await import('../src/core/db.js');

let srv; before(async () => { srv = await serve(); await srv.client().signup('lk-owner@example.com'); }); after(() => srv.close());
const member = async name => { const c = srv.client(), u = await c.signup(`${name}@example.com`); await c('/account'); const px = (await c('/quote/AAPL')).body.price; return { c, id: u.id, up: f => +(px * f).toFixed(2) }; };
const pair = (m, a, b, x = {}) => m.c('/paper/orders/pair', { symbol: 'aapl', time_in_force: 'gtc', a, b, ...x });
const book = id => all('SELECT id, side, status, note, oco FROM paper_orders WHERE user_id = ? ORDER BY id', id);
const buy = (m, qty) => m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty });
const entries = m => [{ side: 'buy', type: 'limit', qty: 2, limit_price: m.up(0.9) }, { side: 'buy', type: 'stop', qty: 3, stop_price: m.up(1.1) }];

test('the first to fill cancels the other', async () => {
  const m = await member('lk-a'), r = await pair(m, ...entries(m)); assert.equal(r.status, 200, r.body?.error); assert.equal(r.body.orders.length, 2); assert.equal(r.body.orders[0].pair, r.body.orders[1].pair);
  const list = (await m.c('/orders')).body.filter(o => o.orderId); assert.equal(list.length, 2); assert.match(list[0].bracket, /one fills, the other is cancelled/);
  await P.runPaperOrders(); assert.deepEqual((await book(m.id)).map(o => o.status), ['open', 'open']);
  await run("UPDATE paper_orders SET stop_price = ? WHERE user_id = ? AND type = 'stop'", m.up(0.99), m.id); await P.runPaperOrders();
  const b = await book(m.id); assert.deepEqual(b.map(o => o.status), ['cancelled', 'filled']); assert.match(b[0].note, /linked order filled first/);
  await run("UPDATE paper_orders SET status = 'open', limit_price = ? WHERE id = ?", m.up(1.2), b[0].id); await P.runPaperOrders(); assert.equal((await book(m.id))[0].status, 'cancelled', 'never both, also after a restart in between');
});
test('two sells share the same shares, and other sells still count', async () => {
  const m = await member('lk-b'), exits = q => [{ side: 'sell', type: 'limit', qty: q, limit_price: m.up(1.1) }, { side: 'sell', type: 'trailing_stop', qty: q, trail_percent: 5 }];
  assert.equal((await pair(m, ...exits(5))).status, 409, 'nothing to sell'); await buy(m, 5); assert.equal((await pair(m, ...exits(6))).status, 409);
  const r = await pair(m, ...exits(5)); assert.equal(r.status, 200, r.body?.error); assert.equal((await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'sell', type: 'limit', qty: 1, limit_price: m.up(1.2) })).status, 409, 'the shares are promised');
  assert.equal((await m.c('/paper/orders/' + r.body.orders[0].id, undefined, 'DELETE')).status, 200); assert.deepEqual((await book(m.id)).map(o => o.status).slice(-2), ['cancelled', 'cancelled']);
});
test('a refused half leaves nothing behind, and bad pairs are explained', async () => {
  const m = await member('lk-c'), [a, b] = entries(m), n = async () => (await book(m.id)).filter(o => o.status === 'open').length;
  let r = await pair(m, a, { side: 'sell', type: 'stop', qty: 1, stop_price: m.up(0.8) }); assert.equal(r.status, 409); assert.match(r.body.error, /hold no AAPL/); assert.equal(await n(), 0);
  r = await pair(m, a, { ...b, stop_price: m.up(0.9) }); assert.equal(r.status, 400); assert.match(r.body.error, /Order 2 would fill now/);
  assert.match((await pair(m, a, a)).body.error, /the same/); for (const x of [null, 'x', {}, { ...b, type: 'market' }, { ...b, qty: -1 }]) assert.equal((await pair(m, a, x)).status, 400); assert.equal((await pair(m, a, b, { symbol: '<b>' })).status, 400); assert.equal(await n(), 0);
  const o = await pair(m, a, b), w = await member('lk-d'); assert.equal((await w.c('/paper/orders/' + o.body.orders[0].id, undefined, 'DELETE')).status, 404); assert.equal(await n(), 2); assert.equal((await srv.client()('/paper/orders/pair', { symbol: 'AAPL', a, b })).status, 401);
});
test('the dialog builds the request and reads it back in words', () => {
  const p = L.pairOf({ symbol: ' aapl ', tif: 'day', a_side: 'sell', a_type: 'limit', a_qty: '5', a_limit: '110', a_stop: '9', a_trail: '5', b_side: 'sell', b_type: 'trailing_stop', b_qty: '5', b_limit: '1', b_stop: '', b_trail: '4' }), usd = x => '$' + x;
  assert.deepEqual(p, { symbol: 'AAPL', time_in_force: 'day', a: { side: 'sell', type: 'limit', qty: 5, limit_price: 110, stop_price: null, trail_percent: null }, b: { side: 'sell', type: 'trailing_stop', qty: 5, limit_price: null, stop_price: null, trail_percent: 4 } });
  assert.equal(L.legText(p.a, usd), 'Sell 5 at $110 or better'); assert.equal(L.legText(p.b, usd), 'Sell 5 at the market price once it turns 4% from its best'); assert.equal(L.legText({ side: 'buy', type: 'stop', qty: 1, stop_price: 9 }, usd), 'Buy 1 at the market price once it reaches $9');
});
