// BRKT-01: bracket templates and bracket orders on the practice account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const C = await import('../public/bracket-core.js');
const P = await import('../src/trading/paperorders.js');
P.deps.status = () => 'open'; // the clock of the computer never decides a test (E-13)
const { one, all, run } = await import('../src/core/db.js');

let srv; before(async () => { srv = await serve(); await srv.client().signup('brk-owner@example.com'); }); after(() => srv.close());
const T = Date.parse('2026-10-21T15:00:00Z');
const member = async name => { const c = srv.client(), u = await c.signup(`${name}@example.com`); await c('/account'); const px = (await c('/quote/AAPL')).body.price; return { c, id: u.id, px, up: f => +(px * f).toFixed(2) }; };
const bracket = (m, x = {}) => m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 10, type: 'market', order_class: 'bracket', take_profit: { limit_price: m.up(1.1) }, stop_loss: { stop_price: m.up(0.9) }, time_in_force: 'gtc', ...x });
const book = id => all('SELECT * FROM paper_orders WHERE user_id = ? ORDER BY id', id);
const held = async id => (await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = 'AAPL'", id))?.qty || 0;
// The next check finds the price past the order's level.
const reach = (id, role, px) => run(`UPDATE paper_orders SET ${role === 'target' ? 'limit_price' : 'stop_price'} = ? WHERE user_id = ? AND role = ? AND status = 'open'`, role === 'target' ? px * 0.99 : px * 1.01, id, role);

test('a template gives the stop, the target and the shares, for buys and short sales', () => {
  const t = { name: 'x', stopPct: 2, targetPct: 4, riskPct: 1 };
  assert.deepEqual(C.planOf(t, { entry: 100, equity: 10000, money: 10000 }), { stop: 98, target: 104, qty: 50, capped: false });
  assert.deepEqual(C.planOf(t, { entry: 100, equity: 10000, money: 1000 }), { stop: 98, target: 104, qty: 10, capped: true });
  assert.deepEqual(C.planOf({ ...t, riskPct: 0 }, { entry: 100, side: 'sell', equity: 1, money: 1 }), { stop: 102, target: 96, qty: null, capped: false });
  assert.equal(C.planOf(t, { entry: 0 }), null); assert.equal(C.tick(0.12345), 0.1235);
  const o = C.outcome({ entry: 100, stop: 98, target: 104, qty: 50 }); assert.deepEqual([o.loss, o.gain, o.rr], [100, 200, 2]); assert.equal(C.outcome({ entry: 100, stop: 101, target: 104, qty: 1 }), null);
  for (const bad of [{ stopPct: 0 }, { stopPct: 60 }, { targetPct: '' }, { riskPct: 11 }, { name: ' ' }]) assert.throws(() => C.cleanTemplate({ ...t, ...bad }));
  assert.throws(() => C.cleanTemplates([t, { ...t, name: 'X' }]), /same name/); assert.throws(() => C.cleanTemplates(Array(9).fill(t)));
});

test('templates are saved per member', async () => {
  const a = await member('brk-a'), b = await member('brk-b');
  assert.equal((await a.c('/brackets')).body.examples, true);
  const r = await a.c('/brackets', { templates: [{ name: 'Mine<b>', stopPct: '3', targetPct: '6', riskPct: '' }] }, 'PUT');
  assert.deepEqual(r.body, { templates: [{ name: 'Mineb', stopPct: 3, targetPct: 6, riskPct: 0 }], examples: false });
  assert.equal((await b.c('/brackets')).body.examples, true); assert.equal((await srv.client()('/brackets')).status, 401);
  assert.equal((await a.c('/brackets', { templates: 'x' }, 'PUT')).status, 400);
});

test('the target fills, the stop is cancelled, and the shares are sold once', async () => {
  const m = await member('brk-target'), r = await bracket(m);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.status, 'filled'); assert.equal(r.body.type, 'bracket');
  assert.deepEqual((await book(m.id)).map(o => [o.role, o.status]), [['entry', 'filled'], ['target', 'open'], ['stop', 'open']]);
  assert.equal((await m.c('/desk/quote/AAPL?account=paper')).body.holding.available, 0, 'the two exits promise the same 10 shares once');
  assert.match((await m.c('/orders?account=paper')).body[0].source, /bracket stop/);
  await P.runPaperOrders(T); assert.equal(await held(m.id), 10, 'between the two prices nothing happens');
  await reach(m.id, 'target', m.px); await P.runPaperOrders(T); await P.runPaperOrders(T);
  assert.deepEqual((await book(m.id)).map(o => o.status), ['filled', 'filled', 'cancelled']); assert.equal(await held(m.id), 0);
  assert.match((await one("SELECT why FROM fills WHERE user_id = ? AND side = 'sell'", m.id)).why, /reached your target/);
});

test('both exits past their price in one check: only one sells', async () => {
  const m = await member('brk-both'); await bracket(m); await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 10 });
  await reach(m.id, 'target', m.px); await reach(m.id, 'stop', m.px); await P.runPaperOrders(T);
  assert.equal(await held(m.id), 10); assert.equal((await book(m.id)).filter(o => o.parent_id && o.status === 'filled').length, 1);
});

test('a waiting entry holds its exits back; cancelling it drops them', async () => {
  const m = await member('brk-wait'), r = await bracket(m, { type: 'limit', limit_price: m.up(0.95) });
  assert.equal(r.body.status, 'open'); let l = (await m.c('/orders?account=paper')).body; assert.equal(l.length, 1); assert.match(l[0].source, /bracket: target .*, stop /);
  assert.equal((await m.c('/paper/orders/' + r.body.id.slice(2), null, 'DELETE')).status, 200);
  assert.deepEqual((await book(m.id)).map(o => o.status), ['cancelled', 'cancelled', 'cancelled']);
  const r2 = await bracket(m, { type: 'limit', limit_price: m.up(0.95) }); await run('UPDATE paper_orders SET limit_price = ? WHERE id = ?', m.px * 1.01, +r2.body.id.slice(2)); await P.runPaperOrders(T);
  assert.deepEqual((await book(m.id)).slice(3).map(o => o.status), ['filled', 'open', 'open']); assert.equal(await held(m.id), 10);
});

test('prices on the wrong side, short entries, fractions and too little cash are refused, and nothing is left behind', async () => {
  const m = await member('brk-bad');
  for (const x of [{ take_profit: { limit_price: m.up(0.95) } }, { stop_loss: { stop_price: m.up(1.05) } }, { side: 'sell', take_profit: { limit_price: m.up(0.9) }, stop_loss: { stop_price: m.up(1.1) } }, { qty: 1.5 }, { qty: undefined, notional: 500 }, { take_profit: undefined }, { type: 'stop', stop_price: m.up(1.01) }]) assert.equal((await bracket(m, x)).status, 400, JSON.stringify(x));
  const poor = await bracket(m, { qty: 1e6 }); assert.ok(poor.status >= 400 && poor.status < 500); assert.match(poor.body.error, /more buying power/);
  await P.runPaperOrders(T); assert.equal((await book(m.id)).filter(o => ['open', 'held'].includes(o.status)).length, 0); assert.equal(await held(m.id), 0);
});

test('shares sold by hand: the exits end and never sell shares bought later', async () => {
  const m = await member('brk-hand'); await bracket(m);
  assert.equal((await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'sell', qty: 10 })).status, 200);
  await P.runPaperOrders(T); assert.ok((await book(m.id)).slice(1).every(o => o.status === 'cancelled'));
  // Part sold by hand: the exit sells what is left.
  await bracket(m); await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'sell', qty: 4 }); await reach(m.id, 'stop', m.px); await P.runPaperOrders(T); assert.equal(await held(m.id), 0);
});

test('the kill switch and a paused day do not take protection away', async () => {
  const m = await member('brk-kill'); await bracket(m);
  await m.c('/risk/kill', { on: true }); await reach(m.id, 'stop', m.px); await P.runPaperOrders(T);
  assert.equal(await held(m.id), 0, 'the stop still sells'); assert.ok((await bracket(m)).status >= 400, 'new buys stay blocked');
  await m.c('/risk/kill', { on: false });
  const lim = await m.c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1, type: 'limit', limit_price: m.up(0.9) });
  const { nyTime } = await import('../src/core/time.js'), day = nyTime().day; assert.equal((await m.c('/risk/pause', { dates: [{ from: day, to: day }], fomc: false, earnings: 'off' }, 'PUT')).status, 200);
  await run('UPDATE paper_orders SET limit_price = ? WHERE id = ?', m.px * 1.01, lim.body.id); await P.runPaperOrders(T); assert.equal(await held(m.id), 1, 'an order placed by hand fills on a paused day');
});

test('one bracket counts once toward the daily order limit; a reset clears waiting orders', async () => {
  const m = await member('brk-count'); await bracket(m);
  assert.equal((await one("SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND kind = 'order'", m.id)).n, 1);
  await m.c('/paper/reset', {}); assert.equal((await book(m.id)).filter(o => ['open', 'held'].includes(o.status)).length, 0);
});
