// BOOKS-04: returns, risk, targets, goals and reports of the books. Every number here is worked out by hand; symbols are made up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../src/admin/site.js');
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('stat-owner@example.com')].filter(Boolean).join(',');
const T = await import('../src/business/invest-stats.js'), { serve } = await import('./client.js'), { run } = await import('../src/core/db.js'), srv = await serve(); after(() => srv.close());
const near = (a, b, e = 0.011) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`), E = (id, day, type, x) => ({ id, day, type, account: 1, ...x }), A = [{ id: 1, ccy: 'USD' }, { id: 2, ccy: 'USD' }];

test('the value of each day: prices as they were, a split on its day, deposits and transfers apart from results', () => {
  const days = ['2025-01-02', '2025-01-03', '2025-01-06', '2025-01-07'], close = { ABC: { dates: days, closes: [10, 12, 6, 6.6] } };
  const ev = [E(1, '2025-01-02', 'deposit', { amount: 100 }), E(2, '2025-01-02', 'buy', { symbol: 'ABC', qty: 10, price: 10 }), E(3, '2025-01-04', 'deposit', { amount: 50 }), E(4, '2025-01-06', 'split', { symbol: 'ABC', ratio: 2 }), E(5, '2025-01-07', 'move', { to: 2, amount: 30 })];
  const h = T.history(ev, A, new Set([1]), days, close); assert.deepEqual(h.map(x => [x.equity, x.flow]), [[100, 100], [120, 0], [170, 50], [152, -30]]); assert.equal(T.history(ev, A, new Set([1, 2]), days, close).at(-1).flow, 0, 'inside the household');
  const p = T.performance(h); near(p.twr, 28.47, 0.01); assert.equal(p.gain, 32); assert.equal(p.twrYear, null);
  assert.equal(T.history([E(1, '2025-01-02', 'sharesin', { symbol: 'NOP', qty: 5, amount: 40 })], A, new Set([1]), days, close).at(-1).equity, 40, 'no price: what it cost');
});
test('a large deposit into a small account is no gain', () => near(T.performance([{ day: '2025-01-02', equity: 10, flow: 10 }, { day: '2025-01-03', equity: 10110, flow: 10000 }]).twr, 1));
test('two years: both returns are a year each, and the same money in a fund', () => {
  const h = [{ day: '2023-01-01', equity: 1000, flow: 1000 }, { day: '2025-01-01', equity: 1210, flow: 0 }], p = T.performance(h); near(p.twr, 21); near(p.twrYear, 10, 0.02); near(p.mwr, 10, 0.02); assert.equal(T.sameMoney(h, [100, 150]), 1500); assert.equal(T.sameMoney([h[0], { ...h[1], flow: 300 }], [100, 150]), 1800);
});
test('risk against a market it copies twice over', () => {
  const m = Array.from({ length: 80 }, (_, i) => (i % 2 ? 0.01 : -0.008)), k = T.risk(m.map(x => 2 * x), m, m.map(() => 0)); near(k.beta, 2, 1e-9); near(k.sharpe, 0.001 / 0.009 * Math.sqrt(252)); assert.equal(k.worst, -1.6); assert.equal(T.risk(m.slice(0, 40), m, m), null);
});
test('targets: sell and buy, stay inside the room, or only use new money', () => {
  const rows = [{ name: 'A', value: 700 }, { name: 'B', value: 300 }], t = { A: 50, B: 50 }, mv = o => Object.fromEntries(T.rebalance(rows, t, o).map(x => [x.name, x.move])); assert.deepEqual(mv(), { A: -200, B: 200 }); assert.deepEqual(mv({ band: 25 }), { A: 0, B: 0 }); assert.deepEqual(mv({ add: 100, noSell: true }), { A: 0, B: 100 }); assert.deepEqual(mv({ add: 1000 }), { A: 300, B: 700 }); assert.equal(T.rebalance([...rows, { name: 'C', value: 100 }], t).find(x => x.name === 'C').move, -100);
});
test('goals: the growth they need, and what to add without any', () => {
  const g = T.goal({ amount: 1210, date: '2027-01-01' }, 1000, '2025-01-01'); near(g.need, 10, 0.05); near(g.add, 210 / 24); assert.equal(T.goal({ amount: 500, date: '2027-01-01' }, 1000, '2025-01-01').done, true); assert.equal(T.goal({ amount: 1e9, date: '2026-01-01' }, 1, '2025-01-01').need, null);
});
test('a look back on a fixed mix, and your own report', () => {
  const up = Array.from({ length: 70 }, (_, i) => 1.01 ** i), flat = up.map(() => 5); near(T.lookBack({ U: 50, F: 50 }, { U: up, F: flat })[0], 0.005, 1e-9); assert.deepEqual(T.lookBack({ U: 1 }, { U: up.slice(0, 20) }), []);
  const r = T.byGroup({ realized: [{ symbol: 'A', sold: '2025-02-01', net: 10, proceeds: 50, long: true }, { symbol: 'A', sold: '2025-03-01', net: 100, proceeds: 100, futures: true }], income: [{ symbol: 'A', day: '2025-02-01', kind: 'dividend', amount: 3 }, { symbol: 'B', day: '2025-02-01', kind: 'fee', amount: -1 }, { symbol: 'B', day: '2024-02-01', kind: 'fee', amount: -9 }] }, x => x.symbol, '2025-01-01', '2025-12-31'); assert.deepEqual(r.map(x => [x.name, x.shortTerm, x.longTerm, x.total]), [['A', 40, 70, 113], ['B', 0, 0, -1]]);
});
test('the routes: who may, targets that must be 100%, budgets, and nothing personal for an accountant', async () => {
  const own = srv.client(), acc = srv.client(), no = srv.client(); await own.signup('stat-owner@example.com'); await acc.signup('stat-acc@example.com'); await no.signup('stat-no@example.com'); const ok = async p => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const biz = (await ok(own('/books/invest/accounts', { name: 'Biz', use: 'business' }))).id, me = (await ok(own('/books/invest/accounts', { name: 'Mine', use: 'personal' }))).id; for (const [a, s] of [[biz, 'BZZ'], [me, 'PRV']]) { await ok(own('/books/invest/tx', { account: a, type: 'deposit', day: '2025-01-02', amount: 100 })); await ok(own('/books/invest/tx', { account: a, type: 'buy', day: '2025-01-02', symbol: s, qty: 1, price: 60 })); }
  await ok(own('/books/invest/label', { symbol: 'PRV', strategy: 'Hidden plan' }, 'PUT')); const plan = b => own('/books/invest/plan', b, 'PUT'); assert.equal((await plan({ targets: 'BZZ 60' })).status, 400); await ok(plan({ targets: 'BZZ 50\nCASH 50' })); await ok(plan({ goal: { name: 'House', amount: '5,000', date: '2099-01-01' } })); await ok(own('/books/invest/plan', { limits: { holding: 30 } }, 'PUT'));
  const a = await ok(own('/books/invest/analysis')); assert.equal(a.allocation.strategy.find(x => x.name === 'Hidden plan').value, 60); assert.equal(a.warnings.length, 2); assert.equal(a.plan.rows.length, 3); assert.equal(a.plan.goals[0].name, 'House');
  await ok(own('/books/access', { email: 'stat-acc@example.com', role: 'accountant' })); await run("UPDATE users SET email_verified = 1 WHERE email = 'stat-acc@example.com'"); const x = await ok(acc('/books/invest/analysis')); assert.equal(x.plan, undefined); assert.doesNotMatch(JSON.stringify([x, await ok(acc('/books/invest/custom?group=account')), await ok(acc('/books/budget'))]), /PRV|Hidden|Mine|House/);
  for (const [p, b, m] of [['/invest/label', { symbol: 'X' }, 'PUT'], ['/invest/plan', {}, 'PUT'], ['/budget', { code: '1' }, 'PUT']]) { assert.equal((await acc('/books' + p, b, m)).status, 403, p); assert.equal((await no('/books' + p, b, m)).status, 403, p); assert.equal((await srv.client()('/books' + p, b, m)).status, 401, p); } for (const p of ['/invest/analysis', '/invest/custom', '/invest/custom.csv', '/budget']) { assert.equal((await no('/books' + p)).status, 403); assert.equal((await srv.client()('/books' + p)).status, 401); } assert.equal((await no('/books/invest/lookback', { mix: 'SPY 100' })).status, 403);
  const code = Object.keys((await ok(own('/books/budget'))).names)[0]; await ok(own('/books/budget', { code, amount: '25' }, 'PUT')); assert.equal((await ok(own('/books/budget'))).rows[0].budget, 25); assert.equal((await own('/books/budget', { code: 'nope', amount: 1 }, 'PUT')).status, 400);
});
