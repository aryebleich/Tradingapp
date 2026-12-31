// E-08: an order that is sent when its conditions are true, on the practice account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const K = await import('../public/cond-core.js'), C = await import('../src/trading/conditional.js');
const { one, all, run } = await import('../src/core/db.js'), { nyAt } = await import('../src/core/time.js');

let srv; const real = { ...C.deps }, told = []; let px = {};
const DAY = '2026-12-30', at = m => nyAt(DAY, m), bars = Array.from({ length: 60 }, (_, i) => ({ t: Date.parse('2026-10-31') + i * 864e5, c: 100 + i }));
before(async () => { srv = await serve(); await srv.client().signup('cd-owner@example.com'); Object.assign(C.deps, { price: async s => px[s] ?? null, bars: async () => bars, open: () => true, notify: async (u, m) => { told.push([u, m]); } }); });
after(() => { Object.assign(C.deps, real); srv.close(); });
const member = async n => { const c = srv.client(), u = await c.signup(`${n}@example.com`); await c('/account'); return { c, id: u.id }; };
const order = { symbol: 'AAPL', side: 'buy', qty: 2, type: 'market' }, above = (value, symbol = 'AAPL') => ({ kind: 'price', symbol, dir: 'above', value });
const row = id => one('SELECT * FROM cond_orders WHERE id = ?', id), look = async (id, t) => C.checkOne(await row(id), t);

test('conditions: what counts as true, and what never does', () => {
  assert.equal(K.look(above(10), { price: 10 }).met, false); assert.equal(K.look(above(10), { price: 10.01 }).met, true); assert.equal(K.look(above(10), { price: null }).met, false);
  const move = K.cleanCond({ kind: 'move', symbol: 'spy', dir: 'below', value: -1 }); assert.equal(K.look(move, { price: 98.9, closes: [100] }).met, true); assert.equal(K.look(move, { price: 99.5, closes: [100] }).met, false); assert.equal(K.look(move, { price: 1, closes: [] }).met, false);
  const sma = K.cleanCond({ kind: 'indicator', study: 'sma', n: 3, symbol: 'SPY', dir: 'above' }); assert.deepEqual(K.look(sma, { price: 16, closes: [9, 10, 11, 12] }), { met: true, text: 'SPY $16.00, average $13.00' }); assert.equal(K.look(sma, { price: 16, closes: [10] }).met, false);
  const rsi = K.cleanCond({ kind: 'indicator', study: 'rsi', n: 14, symbol: 'SPY', dir: 'below', value: 30 }); assert.equal(K.look(rsi, { price: 40, closes: bars.map(b => 200 - b.c) }).met, true); assert.equal(K.look(rsi, { price: 200, closes: bars.map(b => b.c) }).met, false);
  const time = K.cleanCond({ kind: 'time', at: '10:30' }); assert.equal(K.look(time, { min: 629 }).met, false); assert.equal(K.look(time, { min: 630 }).met, true); assert.equal(K.condText(time), 'it is 10:30 a.m. or later, New York time');
  for (const c of [{}, { kind: 'price', symbol: '<b>', dir: 'above', value: 1 }, { ...above(0) }, { ...above('') }, { ...above(1), dir: 'x' }, { kind: 'time', at: '8:00' }, { kind: 'time', at: '25:00' }, { kind: 'indicator', study: 'constructor', n: 5, symbol: 'SPY', dir: 'above' }, { kind: 'move', symbol: 'SPY', dir: 'above', value: 'x' }]) assert.throws(() => K.cleanCond(c), e => e.status === 400);
});
test('it waits, writes each check down, and is sent once when all conditions are true', async () => {
  const m = await member('cd-a'); px = { AAPL: 100, SPY: 160 }; const b = { order, conds: [above(150, 'SPY'), above(105)], days: 5 };
  const p = (await m.c('/paper/conditional/preview', b)).body; assert.deepEqual(p.rows.map(r => r.met), [true, false]); assert.equal(p.readyNow, false); assert.equal(p.orderText, 'Buy 2 AAPL at the market price');
  const o = await C.create(m.id, b, at(600)); assert.equal(o.status, 'waiting'); assert.equal((await all('SELECT 1 FROM fills WHERE user_id = ?', m.id)).length, 0);
  assert.equal(await look(o.id, at(601)), 'checked'); assert.equal(await look(o.id, at(601) + 5e3), null, 'one check a minute'); px.AAPL = 106;
  const r = await row(o.id); assert.deepEqual((await Promise.all([C.checkOne(r, at(602)), C.checkOne(r, at(602))])).filter(x => x === 'sent').length, 1, 'two processes send it once');
  const d = (await m.c('/paper/conditional/' + o.id)).body; assert.equal(d.status, 'sent'); assert.match(d.note, /^Filled at/); assert.deepEqual(d.checks.map(x => x.met), [true, false]); assert.equal(d.checks[1].seen[1].text, 'AAPL $100.00');
  const f = await all('SELECT qty, source FROM fills WHERE user_id = ?', m.id); assert.deepEqual(f.map(x => x.qty), [2]); assert.ok(told.some(([u, x]) => u === m.id && /practice order sent/.test(x))); assert.equal(await look(o.id, at(603)), null);
});
test('a limit order rests at its price; time of day starts tomorrow when it has passed', async () => {
  const m = await member('cd-b'); px = { AAPL: 100 }; const o = await C.create(m.id, { order: { ...order, type: 'limit', limit_price: 1 }, conds: [{ kind: 'time', at: '10:30' }] }, at(720)); assert.equal((await row(o.id)).from_day, '2026-12-31');
  assert.equal(await look(o.id, at(721)), null); assert.equal(await look(o.id, nyAt('2026-12-31', 600)), 'checked'); assert.equal(await look(o.id, nyAt('2026-12-31', 630)), 'sent'); assert.match((await row(o.id)).note, /open order/);
  assert.equal((await one("SELECT COUNT(*) n FROM paper_orders WHERE user_id = ? AND status = 'open' AND limit_price = 1", m.id)).n, 1);
  // A locked account places nothing, limit or not.
  const l = await C.create(m.id, { order: { ...order, type: 'limit', limit_price: 1 }, conds: [above(50)] }, at(600)), { setSetting } = await import('../src/core/settings.js'); await setSetting(m.id, 'lock', { on: true }); assert.equal(await look(l.id, at(601)), 'failed'); assert.match((await row(l.id)).note, /locked/); await setSetting(m.id, 'lock', { on: false });
  assert.equal((await C.create(m.id, { order, conds: [{ kind: 'time', at: '10:30' }] }, at(600))) && (await one('SELECT from_day d FROM cond_orders ORDER BY id DESC')).d, DAY);
});
test('closed market, missing prices, the kill switch, the end date and a broken-off send', async () => {
  const m = await member('cd-c'); px = {}; const mk = (t = at(600), x = {}) => C.create(m.id, { order, conds: [above(50)], days: 1, ...x }, t); let o = await mk();
  C.deps.open = () => false; assert.equal(await look(o.id, at(601)), null); C.deps.open = () => true; assert.equal(await look(o.id, at(601)), 'checked'); assert.match((await row(o.id)).last, /no price/);
  px = { AAPL: 60 }; await run('INSERT INTO risk_settings (user_id, settings, kill, updated_at) VALUES (?, ?, 1, 1)', m.id, '{}'); assert.equal(await look(o.id, at(603)), 'failed'); assert.match((await row(o.id)).note, /Kill switch/); assert.equal((await all('SELECT 1 FROM fills WHERE user_id = ?', m.id)).length, 0);
  o = await mk(); assert.equal(await look(o.id, at(600) + 864e5), 'expired');
  o = await mk(); await run("UPDATE cond_orders SET status = 'sending', done_at = 1 WHERE id = ?", o.id); await C.runConditional(at(605)); assert.equal((await row(o.id)).status, 'failed'); assert.match((await row(o.id)).note, /Look at your orders/);
});
test('only its owner; at most ten; a cancelled one is never sent', async () => {
  const m = await member('cd-d'), x = await member('cd-e'); px = { AAPL: 10 }; const b = { order, conds: [above(50)] }, id = (await m.c('/paper/conditional', b)).body.id; assert.ok(id);
  assert.equal((await x.c('/paper/conditional/' + id)).status, 404); assert.equal((await x.c('/paper/conditional/' + id, undefined, 'DELETE')).status, 404); assert.equal((await srv.client()('/paper/conditional')).status, 401);
  const rs = await Promise.all(Array.from({ length: 11 }, () => m.c('/paper/conditional', b))); assert.equal(rs.filter(r => r.status === 200).length, 9); assert.match(rs.find(r => r.status === 409).body.error, /Up to 10/);
  assert.equal((await m.c('/paper/conditional/' + id, undefined, 'DELETE')).status, 200); px.AAPL = 60; assert.equal(await look(id, at(700)), null); assert.equal((await row(id)).status, 'cancelled');
  for (const bad of [{}, { order }, { order, conds: [] }, { order, conds: [above(1), above(1), above(1), above(1)] }, { order: { ...order, qty: 0 }, conds: [above(1)] }, { order: { ...order, type: 'limit' }, conds: [above(1)] }, { order, conds: [above(1)], days: 400 }]) assert.equal((await x.c('/paper/conditional', bad)).status, 400);
  const { deleteUserData } = await import('../src/core/auth.js'); await deleteUserData(m.id); assert.equal((await one('SELECT COUNT(*) n FROM cond_orders WHERE user_id = ?', m.id)).n, 0);
});
