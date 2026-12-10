// Passive vs active (HOME-02C): the paper account against one index fund bought on the same day, after
// costs: estimated trading costs on the active side, the expense ratio on the fund side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { passiveVsActive, FUNDS, DEFAULT_COST_BPS, NOTE } from '../src/wealth/passive.js';

const day = n => new Date(Date.UTC(2025, 0, 2) + n * 864e5).toISOString().slice(0, 10);
// One year of days; the fund rises 10%, the account rises 12% before costs.
const hist = Array.from({ length: 366 }, (_, i) => ({ day: day(i), equity: 100000 * (1 + 0.12 * i / 365) }));
const fund = { dates: hist.map(h => h.day), closes: hist.map((_, i) => 400 * (1 + 0.1 * i / 365)) };
const fills = [{ at: Date.parse(day(10)), qty: 100, price: 400 }, { at: Date.parse(day(200)), qty: -100, price: 420 }]; // $40,000 + $42,000 traded

test('after costs: the trading-cost estimate and the expense ratio come off', () => {
  const r = passiveVsActive({ hist, fund, fills, expensePct: 0.03, costBps: 5 });
  assert.equal(r.enough, true); assert.equal(r.start, day(0)); assert.equal(r.startValue, 100000);
  assert.equal(r.active.traded, 82000); assert.equal(r.active.trades, 2);
  assert.equal(r.active.costs, 41); // 82,000 × 0.05%
  assert.equal(r.active.value, 112000 - 41);
  // The fund: 100,000 × 1.10, less 0.03% a year for (almost exactly) a year.
  const years = (Date.parse(day(365) + 'T21:00:00Z') - Date.parse(day(0) + 'T21:00:00Z')) / (365.25 * 864e5);
  assert.ok(Math.abs(r.passive.value - 110000 * (1 - 0.0003) ** years) < 0.01);
  assert.ok(r.passive.expense > 32 && r.passive.expense < 34);
  assert.equal(r.differencePct, +(r.active.returnPct - r.passive.returnPct).toFixed(2));
  assert.equal(r.active.turnover, 0.82);
});

test('costs grow with the estimate and with trading; no trades means no cost', () => {
  const a = passiveVsActive({ hist, fund, fills, costBps: 20 }), b = passiveVsActive({ hist, fund, fills: [], costBps: 20 });
  assert.equal(a.active.costs, 164); assert.equal(b.active.costs, 0); assert.equal(b.active.value, 112000);
  // A fill before the start day is not counted.
  assert.equal(passiveVsActive({ hist, fund, fills: [{ at: Date.parse('2024-12-01'), qty: 10, price: 100 }] }).active.trades, 0);
});

test('the start is the first day with a fund close; too little history says so', () => {
  const r = passiveVsActive({ hist, fund: { dates: fund.dates.slice(3), closes: fund.closes.slice(3) } });
  assert.equal(r.start, day(3)); assert.equal(r.startValue, +hist[3].equity.toFixed(2));
  assert.deepEqual(passiveVsActive({ hist: hist.slice(0, 1), fund }), { enough: false, days: 1 });
  assert.equal(passiveVsActive({ hist, fund: { dates: [], closes: [] } }).enough, false);
});

test('the curve is aligned by day and kept to at most about 400 points', () => {
  const long = Array.from({ length: 1200 }, (_, i) => ({ day: day(i), equity: 1000 + i }));
  const r = passiveVsActive({ hist: long, fund: { dates: long.map(x => x.day), closes: long.map(() => 50) } });
  assert.ok(r.curve.length <= 401); assert.equal(r.curve.at(-1).day, day(1199));
});

test('the funds, the default estimate and the note; wired on #/wealth', () => {
  assert.equal(FUNDS.VOO.expensePct, 0.03); assert.equal(FUNDS.SPY.expensePct, 0.0945); assert.equal(DEFAULT_COST_BPS, 5);
  assert.match(NOTE, /not a forecast/); assert.match(NOTE, /Taxes are not included/);
  assert.match(fs.readFileSync('src/wealth/wealth.js', 'utf8'), /wealthRouter\.get\('\/passive'/);
  const page = fs.readFileSync('public/pages/wealth.js', 'utf8');
  assert.match(page, /\['passive', 'Passive vs active'\]/); assert.match(page, /\/wealth\/passive\?/);
});
