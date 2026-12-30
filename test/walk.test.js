// E-12: a limit order that walks from the middle toward the other side, on the practice account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const K = await import('../public/walk-core.js'), W = await import('../src/trading/walk.js'), P = await import('../src/trading/paperorders.js');
const { one, all } = await import('../src/core/db.js');

let srv; const real = { ...W.deps }; let Q = null;
before(async () => { srv = await serve(); await srv.client().signup('wk-owner@example.com'); W.deps.quote = async () => Q; W.deps.open = () => true; });
after(() => { Object.assign(W.deps, real); srv.close(); });
const member = async name => { const c = srv.client(), u = await c.signup(`${name}@example.com`); await c('/account'); const px = (await c('/quote/AAPL')).body.price; Q = { bid: +(px - 0.1).toFixed(2), ask: +(px + 0.1).toFixed(2) }; return { c, id: u.id, px }; };
const walk = (m, x = {}) => m.c('/paper/orders/walk', { symbol: 'AAPL', side: 'buy', qty: 2, step: 0.04, secs: 5, worst: Q?.ask, ...x });
const row = id => one('SELECT * FROM paper_orders WHERE id = ?', id);
const later = (o, s) => ({ t: o.walk_at + s * 1000 });

test('the math: start, steps, worst price, fills', () => {
  const q = { bid: 10, ask: 10.05 }; assert.equal(K.startOf('buy', q), 10.02); assert.equal(K.startOf('sell', q), 10.03); assert.equal(K.startOf('buy', { bid: 10 }), null); assert.equal(K.startOf('buy', { bid: 11, ask: 10 }), null);
  assert.equal(K.nextPrice({ side: 'buy', limit: 10.02, step: 0.02, worst: 10.03 }), 10.03); assert.equal(K.nextPrice({ side: 'sell', limit: 10.03, step: 0.02, worst: 9.5 }), 10.01); assert.equal(K.nextPrice({ side: 'sell', limit: 0.01, step: 0.02, worst: 0.005 }), 0.005);
  assert.equal(K.fillAt({ side: 'buy', limit: 10.04 }, q), null); assert.equal(K.fillAt({ side: 'buy', limit: 10.06 }, q), 10.05); assert.equal(K.fillAt({ side: 'sell', limit: 10 }, q), 10);
  assert.deepEqual(K.planWalk({ side: 'buy', step: 0.01, secs: 10, worst: 10.05 }, q), { start: 10.02, step: 0.01, secs: 10, worst: 10.05, steps: 3, seconds: 30 }); assert.deepEqual(K.suggest('sell', q), { step: 0.01, worst: 10, secs: 10 });
  assert.equal(K.suggest('buy', { bid: 328.5, ask: 328.72 }).step, 0.01, 'whole cents'); assert.throws(() => K.planWalk({ side: 'buy', step: 0.004, secs: 10, worst: 10.05 }, q), /step of/); assert.equal(K.planWalk({ side: 'buy', step: 0.001, secs: 5, worst: 0.52 }, { bid: 0.5, ask: 0.52 }).step, 0.001);
  for (const x of [{ step: 0 }, { secs: 7 }, { worst: 10 }, { worst: '' }, { worst: 99 }]) assert.throws(() => K.planWalk({ side: 'buy', step: 0.01, secs: 10, worst: 10.05, ...x }, q)); assert.throws(() => K.planWalk({ side: 'buy', step: 1, secs: 5, worst: 9 }, null), /no live bid and ask/);
});
test('it steps to the ask, fills there and never pays more than the worst price', async () => {
  const m = await member('wk-a'), r = await walk(m); assert.equal(r.status, 200, r.body?.error); assert.equal(r.body.status, 'open'); const id = r.body.id; let o = await row(id); const start = o.limit_price; assert.ok(start < Q.ask);
  assert.equal(await W.tick(id, later(o, 1)), null, 'not before its time'); assert.equal(await W.tick(id, later(o, 5)), 'moved'); o = await row(id); assert.equal(o.limit_price, +(start + 0.04).toFixed(2));
  assert.match((await m.c('/orders')).body.find(x => x.orderId === id).bracket, /^walking to/);
  assert.deepEqual((await Promise.all([W.tick(id, later(o, 5)), W.tick(id, later(o, 5))])).filter(x => x === 'moved').length, 1, 'two processes move it once'); o = await row(id);
  assert.equal(await W.tick(id, later(o, 5)), 'filled'); o = await row(id); assert.equal(o.status, 'filled'); assert.equal(o.fill_price, Q.ask);
  const steps = (await m.c('/paper/orders/' + id)).body.timeline.map(x => x.state); assert.ok(steps.filter(x => x === 'modified').length >= 3 && steps.at(-1) === 'filled');
});
test('at the worst price it waits; without a usable quote or after the close it does nothing', async () => {
  const m = await member('wk-b'), r = await walk(m, { worst: +(Q.ask - 0.05).toFixed(2), step: 0.5 }), id = r.body.id; assert.equal(await W.tick(id, later(await row(id), 5)), 'moved'); let o = await row(id); assert.equal(o.limit_price, +(Q.ask - 0.05).toFixed(2)); assert.equal(await W.tick(id, later(o, 60)), null);
  await P.runPaperOrders(); assert.equal((await row(id)).status, 'open', 'the last price alone does not fill it');
  const good = Q; for (const bad of [null, { bid: null, ask: good.ask }, { ...good, quoteTime: new Date(Date.now() - 600e3).toISOString() }, { bid: good.bid / 2, ask: good.ask / 2 }]) { Q = bad; assert.equal(await W.tick(id, later(o, 60)), null); assert.equal((await walk(m, { worst: good.ask })).status, 409); }
  Q = { bid: good.bid - 1, ask: good.bid }; W.deps.open = () => false; assert.equal(await W.tick(id), null); assert.equal((await walk(m)).status, 409); W.deps.open = () => true; assert.equal(await W.tick(id), 'filled'); assert.equal((await row(id)).fill_price, good.bid, 'a better price is kept');
});
test('changing it by hand stops the walk; limits on count, money and owner', async () => {
  const m = await member('wk-c'), id = (await walk(m)).body.id; const c = await m.c('/paper/orders/' + id, { limit_price: +(Q.bid - 1).toFixed(2) }, 'PATCH'); assert.equal(c.status, 200, c.body?.error); assert.equal((await row(id)).walk, null); assert.equal(await W.tick(id), null);
  assert.equal((await walk(m, { qty: 1e6 })).status, 409); assert.equal((await walk(m, { side: 'sell', worst: Q.bid })).status, 409, 'nothing to sell'); assert.equal((await walk(m, { symbol: '<b>' })).status, 400);
  for (let i = 0; i < W.MAX_WALKS; i++) assert.equal((await walk(m)).status, 200); assert.match((await walk(m)).body.error, /Up to 3/); assert.equal((await srv.client()('/paper/orders/walk', {})).status, 401);
  assert.equal((await m.c('/paper/orders/' + id, undefined, 'DELETE')).status, 200); assert.ok((await all("SELECT 1 FROM paper_orders WHERE user_id = ? AND status = 'open'", m.id)).length === W.MAX_WALKS);
});
test('a fill price sent by a browser is ignored', async () => {
  const m = await member('wk-d'), r = await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1, fillAt: 0.01, source: 'paper-walk' }); assert.equal(r.status, 200); assert.ok(r.body.price > 1);
  const o = await m.c('/paper/orders', { symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: 1, walk: { step: 'x' }, pair: r.body.id }); assert.equal(o.status, 200, o.body?.error); assert.deepEqual([(await row(o.body.id)).walk, (await row(o.body.id)).oco], [null, null], 'nor a walk or a pair with a plain order');
});
