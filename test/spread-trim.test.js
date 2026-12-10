// Positions → Add cash evenly and Trim all positions (POS-02): the plan's math, the $1.00 floor,
// cash only (never margin), options and shorts untouched, leveraged ETFs flagged with their risk
// note, and the run route that rebuilds the plan (orders from the browser are never used).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planSpread, SPREAD_MIN } from '../src/trading/equalize.js';
import { spreadRows, spreadSummary, SPREAD_TEXT } from '../public/pages/posactions.js';

const row = { id: 'alpaca', label: 'Main', equity: 12000, cash: 1000.5, buyingPower: 4000, positions: [
  { symbol: 'AAPL', qty: 20, value: 6000, price: 300 }, { symbol: 'MSFT', qty: 5, value: 2000, price: 400 },
  { symbol: 'SPY', qty: 4, value: 2000, price: 500 }, { symbol: 'PENNY', qty: 1, value: 0.6, price: 0.6 },
  { symbol: 'AAPL261218C00300000', qty: 1, value: 500, price: 5 }, { symbol: 'TSLA', qty: -2, value: -500, price: 250 }] };

test('add cash: a percentage of the cash split evenly, never margin', () => {
  const p = planSpread(row, { side: 'buy', mode: 'pct', amount: 100 });
  // $1,000.50 cash less 50 cents of room = $1,000 over 4 holdings; buying power ($4,000) is not used.
  assert.equal(p.usable, 1000); assert.equal(p.each, 250); assert.equal(p.orders.length, 4);
  assert.ok(p.orders.every(o => o.side === 'buy' && o.notional === 250));
  assert.ok(p.sum <= p.usable);
  // Options and shorts are never touched.
  assert.deepEqual(p.untouched.sort(), ['AAPL261218C00300000', 'TSLA']);
  assert.ok(!p.orders.some(o => o.symbol === 'TSLA' || /\d{6}[CP]/.test(o.symbol)));
  // Buying power lower than cash caps it.
  assert.equal(planSpread({ ...row, buyingPower: 200.5 }, { side: 'buy', amount: 100 }).usable, 200);
});

test('add cash: a dollar amount, at most the cash', () => {
  const p = planSpread(row, { side: 'buy', mode: 'usd', amount: 100 });
  assert.equal(p.each, 25); assert.equal(p.sum, 100);
  assert.throws(() => planSpread(row, { side: 'buy', mode: 'usd', amount: 5000 }), /more than the cash/);
});

test('trades under $1.00 are skipped and listed', () => {
  assert.equal(SPREAD_MIN, 1);
  const p = planSpread(row, { side: 'buy', mode: 'usd', amount: 3 });
  assert.equal(p.orders.length, 0);
  assert.equal(p.skipped.length, 4); assert.match(p.skipped[0].why, /under \$1\.00/);
  // A higher minimum is honoured; a lower one is raised to $1.00.
  assert.equal(planSpread(row, { side: 'buy', mode: 'usd', amount: 3, minTrade: 0.1 }).minTrade, 1);
  assert.equal(planSpread(row, { side: 'buy', mode: 'usd', amount: 100, minTrade: 30 }).orders.length, 0);
  // Trim 25%: PENNY's 15 cents is skipped, the others sell a quarter.
  const t = planSpread(row, { side: 'sell', mode: 'pct', amount: 25 });
  assert.deepEqual(t.skipped.map(s => s.symbol), ['PENNY']);
  const by = Object.fromEntries(t.orders.map(o => [o.symbol, o]));
  assert.equal(by.AAPL.notional, 1500); assert.equal(by.MSFT.notional, 500); assert.equal(by.SPY.notional, 500);
});

test('trim: 100% sells each included holding whole, by quantity', () => {
  const t = planSpread(row, { side: 'sell', mode: 'pct', amount: 100, exclude: ['AAPL'] });
  assert.ok(t.orders.every(o => o.all && o.qty > 0));
  assert.ok(!t.orders.some(o => o.symbol === 'AAPL'));
  // A holding worth less than $1.00 is skipped even when selling all of it.
  assert.deepEqual(t.skipped.map(s => s.symbol), ['PENNY']);
});

test('trim: a dollar amount split evenly; what a small holding cannot give goes to the rest', () => {
  const t = planSpread(row, { side: 'sell', mode: 'usd', amount: 3000.6 });
  const by = Object.fromEntries(t.orders.map(o => [o.symbol, o]));
  // PENNY can give only $0.60 (then skipped as under $1.00); the other three share the rest: $1,000 each.
  assert.equal(by.AAPL.dollars, 1000); assert.equal(by.MSFT.dollars, 1000); assert.equal(by.SPY.dollars, 1000);
  // More than everything: every included holding is sold whole.
  const all = planSpread(row, { side: 'sell', mode: 'usd', amount: 1e9, exclude: ['PENNY'] });
  assert.ok(all.orders.every(o => o.all));
});

test('whole shares: quantities, never more than held', () => {
  const p = planSpread(row, { side: 'buy', mode: 'usd', amount: 900, wholeShares: true });
  const by = Object.fromEntries(p.orders.map(o => [o.symbol, o]));
  assert.equal(by.AAPL, undefined); // $225 is less than one $300 share
  assert.equal(p.skipped.find(s => s.symbol === 'AAPL').why, 'less than one share');
  assert.equal(by.PENNY.qty, 375);
  const s = planSpread(row, { side: 'sell', mode: 'pct', amount: 50, wholeShares: true });
  assert.equal(Object.fromEntries(s.orders.map(o => [o.symbol, o])).AAPL.qty, 10);
});

test('bad input is refused', () => {
  assert.throws(() => planSpread(row, { amount: 0 }), /above 0/);
  assert.throws(() => planSpread(row, { mode: 'pct', amount: 150 }), /at most 100/);
  assert.throws(() => planSpread(row, { amount: 10, exclude: ['ZZZ'] }), /Not held/);
  assert.throws(() => planSpread(row, { amount: 10, exclude: ['AAPL', 'MSFT', 'SPY', 'PENNY'] }), /at least one/);
  assert.throws(() => planSpread({ id: 'x', cash: 10, positions: [] }, { amount: 10 }), /no stock or fund/);
});

test('leveraged ETFs are flagged with their risk note', () => {
  const p = planSpread({ id: 'a', cash: 100, positions: [{ symbol: 'TQQQ', qty: 1, value: 50, price: 50 }, { symbol: 'SPY', qty: 1, value: 50, price: 50 }] }, { amount: 50 });
  assert.deepEqual(p.leveraged, ['TQQQ']); assert.match(p.leveragedNote, /high-risk/i);
  assert.equal(planSpread(row, { amount: 10 }).leveragedNote, null);
});

test('the page rows and summary', () => {
  globalThis.H = undefined;
  const p = planSpread(row, { side: 'sell', mode: 'pct', amount: 25, exclude: ['SPY'] });
  const rows = spreadRows(p);
  const by = Object.fromEntries(rows.map(r => [r.symbol, r]));
  assert.equal(by.AAPL.after, 4500); assert.equal(by.SPY.included, false); assert.equal(by.SPY.trade, null);
  assert.match(by.PENNY.skipped, /under/);
  assert.ok(SPREAD_TEXT.buy.lead.includes('Margin is never used'));
  assert.equal(typeof spreadSummary, 'function');
});

test('the routes: password to run, plan rebuilt on the server, toolbar on Positions', () => {
  const src = fs.readFileSync(new URL('../src/trading/equalize.js', import.meta.url), 'utf8');
  const run = src.slice(src.indexOf("r.post('/spread/run'"), src.indexOf("r.delete('/pending'"));
  assert.match(run, /pw\(req\)/); assert.match(run, /orders: _ignored/); assert.match(run, /spreadPlan\(req\.user\.id, b\)/);
  assert.match(run, /place\(req\.user\.id, p\.orders/); // placeOrder: guardrails, Shabbos and wash-sale checks
  const page = fs.readFileSync(new URL('../public/pages/trading.js', import.meta.url), 'utf8');
  for (const id of ['sprBuy', 'sprSell', 'eqPos', 'closeAll']) assert.ok(page.includes(`id="${id}"`), id);
  assert.match(page, /role="toolbar"/);
  const pa = fs.readFileSync(new URL('../public/pages/posactions.js', import.meta.url), 'utf8');
  assert.match(pa, /secureConfirm/); assert.match(pa, /\/equalize\/spread\/run/);
});
