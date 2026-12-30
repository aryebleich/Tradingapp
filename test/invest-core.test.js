// BOOKS-03: brokerage accounting, the calculations. Symbols and amounts are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../src/business/invest-core.js';
import { csvRows, toCents, toDay } from '../src/business/bankbooks-core.js';

let id = 0; const e = (type, day, x = {}) => ({ id: ++id, account: 1, type, day, ...x }), A = [{ id: 1 }, { id: 2 }, { id: 9, retirement: true }];
const run = (l, a = A, o) => I.replay(l, a, o), gains = s => s.realized.map(r => [r.qty, r.gain, r.long]);
const b = (day, qty, price, x = {}) => e('buy', day, { symbol: 'AAA', qty, price, ...x }), s = (day, qty, price, x = {}) => e('sell', day, { symbol: 'AAA', qty, price, ...x });

test('first in, last in, highest cost and named lots; commissions are part of cost and proceeds', () => {
  const l = [b('2024-01-02', 10, 10, { fee: 1 }), b('2024-06-03', 10, 20), b('2024-07-01', 10, 15), s('2025-02-03', 10, 30, { fee: 2 })];
  assert.deepEqual(gains(run(l)), [[10, 197, true]]); assert.deepEqual(gains(run(l, [{ id: 1, method: 'lifo' }])), [[10, 148, false]]); assert.deepEqual(gains(run(l, [{ id: 1, method: 'hifo' }])), [[10, 98, false]]);
  assert.deepEqual(gains(run([...l.slice(0, 3), { ...l[3], lots: [{ id: String(l[2].id), qty: 4 }, { id: String(l[1].id), qty: 6 }] }])).map(x => x[0]), [4, 6]);
  const st = run(l), h = I.holdings(st, () => 30)[0]; assert.deepEqual([h.qty, h.basis, h.avg, h.value, h.gain], [20, 350, 17.5, 600, 250]); assert.equal(st.accounts[1].cash, -101 - 200 - 150 + 298);
});
test('more than one year, counted from the day after buying', () => { assert.equal(I.longTerm('2024-03-01', '2025-03-01'), false); assert.equal(I.longTerm('2024-03-01', '2025-03-02'), true); assert.equal(I.longTerm('2024-02-29', '2025-03-01'), true); });
test('wash sales: after, before, in part, in another account, in a retirement account, and not the rest of one purchase', () => {
  let st = run([b('2025-01-02', 10, 20), s('2025-03-03', 10, 15), b('2025-03-20', 10, 16)]); assert.equal(st.realized[0].disallowed, 50); assert.equal(st.realized[0].net, 0); let h = I.holdings(st)[0]; assert.equal(h.basis, 210); assert.equal(h.lots[0].held, '2025-01-19', 'the older holding time is kept');
  st = run([b('2025-01-02', 10, 20), b('2025-02-20', 4, 16), s('2025-03-03', 10, 15)]); assert.equal(st.realized[0].disallowed, 20); assert.equal(st.realized[0].net, -30);
  st = run([b('2025-01-02', 10, 20), s('2025-03-03', 10, 15), b('2025-03-20', 3, 16, { account: 2 })]); assert.equal(st.realized[0].disallowed, 15); assert.equal(I.holdings(st)[0].basis, 63);
  st = run([b('2025-01-02', 10, 20), s('2025-03-03', 10, 15), b('2025-03-20', 10, 16, { account: 9 })]); assert.equal(st.realized[0].disallowed, 50); assert.equal(I.holdings(st)[0].basis, 160, 'lost for good');
  st = run([b('2025-01-02', 10, 20), s('2025-03-03', 10, 15), b('2025-04-03', 10, 16)]); assert.equal(st.realized[0].disallowed, 0); st = run([b('2025-02-20', 10, 20), s('2025-03-03', 5, 15)]); assert.equal(st.realized[0].disallowed, 0);
  st = run([b('2025-01-02', 10, 20), s('2025-03-03', 10, 15), b('2025-03-20', 10, 16), s('2025-08-01', 10, 30)]); assert.equal(I.r2(st.realized.reduce((t, r) => t + r.net, 0)), 90, 'nothing is lost over the whole story: 450 − 360');
});
test('shorts, options that expire, are closed, exercised and assigned, and futures 60/40', () => {
  let st = run([e('short', '2025-01-02', { symbol: 'AAA', qty: 10, price: 20 }), e('cover', '2025-01-09', { symbol: 'AAA', qty: 4, price: 15 })]); assert.deepEqual([st.realized[0].gain, st.realized[0].long], [20, false]); assert.deepEqual([I.holdings(st, () => 25)[0].qty, I.holdings(st, () => 25)[0].gain], [-6, -30]);
  const C = 'AAA250117C00010000', P = 'AAA250117P00010000'; st = run([e('buy', '2025-01-02', { symbol: C, qty: 1, price: 2 }), e('expire', '2025-01-17', { symbol: C, qty: 1 }), e('short', '2025-01-02', { symbol: P, qty: 1, price: 3 }), e('expire', '2025-01-17', { symbol: P, qty: 1 })]); assert.deepEqual(st.realized.map(r => r.gain).sort((x, y) => x - y), [-200, 300]);
  st = run([e('buy', '2025-01-02', { symbol: C, qty: 1, price: 2 }), e('exercise', '2025-01-17', { symbol: C, qty: 1 })]); assert.deepEqual([I.holdings(st)[0].symbol, I.holdings(st)[0].basis, st.accounts[1].cash], ['AAA', 1200, -1200]);
  st = run([e('short', '2025-01-02', { symbol: P, qty: 1, price: 3 }), e('exercise', '2025-01-17', { symbol: P, qty: 1 })]); assert.deepEqual([I.holdings(st)[0].basis, st.accounts[1].cash], [700, -700]);
  st = run([b('2024-01-02', 100, 8), e('short', '2025-01-02', { symbol: C, qty: 1, price: 3 }), e('exercise', '2025-01-17', { symbol: C, qty: 1 })]); assert.deepEqual([st.realized[0].gain, st.realized[0].long, st.accounts[1].cash], [500, true, 500]);
  st = run([e('futures', '2025-05-01', { symbol: 'FUT', amount: 100, fee: 10 })]); const p = I.period(st, '2025-01-01', '2025-12-31'); assert.deepEqual([p.shortTerm, p.longTerm, p.realized], [36, 54, 90]);
});
test('splits, reverse splits with cash, mergers, spin-offs, rights, reinvesting and return of capital', () => {
  let st = run([b('2024-01-02', 10, 30), e('split', '2024-06-03', { symbol: 'AAA', ratio: 3 })]); assert.deepEqual([I.holdings(st)[0].qty, I.holdings(st)[0].basis], [30, 300]);
  st = run([b('2024-01-02', 15, 2), e('split', '2024-06-03', { symbol: 'AAA', ratio: 0.1, amount: 12 })]); assert.deepEqual([I.holdings(st)[0].qty, I.holdings(st)[0].basis, st.realized[0].gain], [1, 20, 2]);
  st = run([b('2024-01-02', 10, 30), e('merger', '2024-06-03', { symbol: 'AAA', to: 'BBB', ratio: 0.5, amount: 100, price: 90 })]); assert.deepEqual([I.holdings(st)[0].symbol, I.holdings(st)[0].basis, st.realized[0].gain, st.accounts[1].cash], ['BBB', 300, 100, -200]);
  st = run([b('2024-01-02', 10, 30), e('merger', '2024-06-03', { symbol: 'AAA', amount: 350 })]); assert.equal(st.realized[0].gain, 50);
  st = run([b('2024-01-02', 10, 30), e('spinoff', '2024-06-03', { symbol: 'AAA', to: 'CCC', ratio: 0.2, pct: 10 })]); assert.deepEqual(I.holdings(st).map(h => [h.symbol, h.qty, h.basis, h.lots[0].held]), [['AAA', 10, 270, '2024-01-02'], ['CCC', 2, 30, '2024-01-02']]);
  st = run([b('2024-01-02', 10, 30), e('spinoff', '2024-06-03', { symbol: 'AAA', to: 'AAA.R', ratio: 1 }), e('convert', '2024-06-20', { symbol: 'AAA.R', to: 'AAA', ratio: 0.5, amount: 100 })]); assert.deepEqual([I.holdings(st).length, I.holdings(st)[0].qty, I.holdings(st)[0].basis], [1, 15, 400]);
  st = run([b('2024-01-02', 10, 30), e('drip', '2024-06-03', { symbol: 'AAA', qty: 0.5, amount: 16 }), e('roc', '2024-07-03', { symbol: 'AAA', amount: 21 })]); assert.deepEqual([I.holdings(st)[0].qty, I.holdings(st)[0].basis, st.accounts[1].cash], [10.5, 295, -279]); assert.equal(I.period(st, '2024-01-01', '2024-12-31').dividends, 16);
});
test('other currencies, transfers between accounts, and history that is missing is said out loud', () => {
  let st = run([b('2024-01-02', 10, 10, { fx: 1.1 }), s('2024-03-04', 10, 10, { fx: 1.2 })]); assert.equal(st.realized[0].gain, 10); assert.equal(st.accounts[1].cash, 0);
  st = run([e('deposit', '2024-01-01', { amount: 500 }), b('2024-01-02', 10, 10), e('move', '2024-02-01', { to: 2, symbol: 'AAA', qty: 4 }), e('move', '2024-02-02', { to: 2, amount: 50 })]); assert.deepEqual([st.accounts[1].cash, st.accounts[2].cash, st.accounts[2].long.AAA[0].held], [350, 50, '2024-01-02']); const f = I.cashFlow(st.flows, '2024-01-01', '2024-12-31'); assert.deepEqual([f.deposits, f.bought, f.change], [500, -100, 400]);
  st = run([s('2024-03-04', 10, 10)]); assert.equal(st.realized[0].unknown, true); assert.match(st.problems[0].text, /10 more AAA/);
});
test('the 1099 next to the books, and losses that could be taken', () => {
  const st = run([b('2025-01-02', 10, 20), s('2025-03-03', 5, 25), e('dividend', '2025-02-01', { symbol: 'AAA', amount: 7 })]), c = I.compare1099(st, 1, 2025, { proceeds: 125, basis: 90, dividends: 7 }); assert.deepEqual(c.map(x => [x.key, x.difference]), [['proceeds', 0], ['basis', -10], ['dividends', 0], ['qualified', null]]);
  const h = I.harvest(st, () => 12, '2025-03-10'); assert.deepEqual([h[0].loss, h[0].short, h[0].recent], [-40, -40, false]); assert.equal(I.harvest(run([b('2025-03-01', 5, 20, { account: 9 })]), () => 1, '2025-03-10').length, 0);
});
test('broker files: actions in their own words, option names, the oldest first, and lines nobody should guess', () => {
  const t = 'Brokerage statement\n"Run Date","Action","Symbol","Description","Quantity","Price","Commission","Amount","Settlement Date"\n03/05/2025,YOU SOLD,AAA,ALPHA,-5,25,1,124,03/06/2025\n03/04/2025,Sell to Open,AAA 04/17/2025 30.00 C,CALL,1,2,0.65,199.35,\n03/03/2025,DIVIDEND RECEIVED,AAA,,,,,7.10,\n03/02/2025,Reverse Split,AAA,,,,,,\n03/01/2025,Mystery,ZZZ,,1,1,,1,\n02/01/2025,YOU BOUGHT,AAA,ALPHA,10,20,1,-201,\n01/15/2025,Margin Interest,,,,,,-3.20,\nTotals,,,,,,,\n';
  const r = I.readBroker(csvRows(t), { num: v => { const c = String(v).replace(/[$,]/g, ''); return c === '' || isNaN(+c) ? (toCents(v) ?? null) : +c; }, day: toDay }); assert.deepEqual(r.rows.map(x => x.type), ['margin', 'buy', 'dividend', 'short', 'sell']); assert.equal(r.rows[3].symbol, 'AAA250417C00030000'); assert.deepEqual([r.rows[1].amount, r.rows[4].amount], [-201, 124]); assert.equal(r.left.length, 2); assert.equal(I.readBroker([['a', 'b']], { num: Number, day: toDay }), null);
});
