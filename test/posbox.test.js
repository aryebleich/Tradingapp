// The positions pages' Total box and table (public/pages/posbox.js): the sums, the filters, sorting and the CSV.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarize, view, toCsv, enrich, rangeOf, rangeStats } from '../public/pages/posbox.js';

test('value over time: the ranges and the change, high, low and largest drop', () => {
  const h = [['2025-11-01', 100], ['2026-06-01', 120], ['2026-09-15', 90], ['2026-10-15', 110], ['2026-11-29', 108], ['2026-11-30', 0]].map(([day, equity]) => ({ day, equity }));
  const today = '2026-11-30';
  assert.deepEqual(rangeOf(h, 'all', today).map(x => x.equity), [100, 120, 90, 110, 108], 'a zero value is left out');
  assert.deepEqual(rangeOf(h, '1m', today).map(x => x.equity), [108]);
  assert.deepEqual(rangeOf(h, '3m', today).map(x => x.equity), [90, 110, 108]);
  assert.deepEqual(rangeOf(h, 'ytd', today).map(x => x.equity), [120, 90, 110, 108]);
  const s = rangeStats(rangeOf(h, 'all', today));
  assert.equal(s.change, 8); assert.ok(Math.abs(s.changePct - 8) < 1e-9);
  assert.equal(s.high, 120); assert.equal(s.low, 90);
  assert.ok(Math.abs(s.drawdown - -25) < 1e-9, '120 down to 90 is the largest drop');
  assert.equal(rangeStats([]), null);
});

const rows = [
  { symbol: 'AAPL', qty: 10, avg: 100, price: 110, value: 1100, day: 20, pl: 100 },
  { symbol: 'MSFT', qty: 2, avg: 300, price: 250, value: 500, day: -10, pl: -100 },
  { symbol: 'TSLA', qty: 1, avg: 200, price: 220, value: 220, day: null, pl: 20 },
];

test('the Total box adds up value, cost, P&L, today and the counts', () => {
  const t = summarize(rows, { cash: 180, equity: 2000 });
  assert.equal(t.value, 1820); assert.equal(t.cost, 1800); assert.equal(t.pl, 20);
  assert.ok(Math.abs(t.plPct - 20 / 1800 * 100) < 1e-9);
  assert.equal(t.day, 10, 'unknown days are left out, not counted as 0');
  assert.ok(Math.abs(t.dayPct - 10 / 1990 * 100) < 1e-9);
  assert.equal(t.total, 2000); assert.equal(t.up, 2); assert.equal(t.down, 1);
  assert.equal(t.best.symbol, 'AAPL'); assert.equal(t.worst.symbol, 'MSFT'); assert.equal(t.largest.symbol, 'AAPL');
  const sum = t.alloc.reduce((s, a) => s + a.pct, 0);
  assert.ok(Math.abs(sum - 100) < 1e-6, 'the allocation bar fills to 100%');
  assert.ok(t.alloc.some(a => a.cash), 'cash has its own segment');
});

test('without market data, today is unknown rather than zero', () => {
  const t = summarize(rows.map(r => ({ ...r, day: null })));
  assert.equal(t.day, null); assert.equal(t.dayPct, null); assert.equal(t.best, null);
});

test('more than 6 holdings fold into Other', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ symbol: 'S' + i, qty: 1, avg: 10, price: 10, value: 10 + i, day: 0, pl: 0 }));
  const t = summarize(many);
  assert.equal(t.alloc.length, 7); assert.equal(t.alloc[6].label, 'Other');
});

test('filters, search and sorting', () => {
  assert.deepEqual(view(rows, { show: 'win' }).map(p => p.symbol), ['AAPL', 'TSLA']);
  assert.deepEqual(view(rows, { show: 'lose' }).map(p => p.symbol), ['MSFT']);
  assert.deepEqual(view(rows, { show: 'downday' }).map(p => p.symbol), ['MSFT']);
  assert.deepEqual(view(rows, { q: 'ms' }).map(p => p.symbol), ['MSFT']);
  assert.deepEqual(view(rows, { k: 'symbol', dir: 'asc' }).map(p => p.symbol), ['AAPL', 'MSFT', 'TSLA']);
  assert.deepEqual(view(rows, { k: 'plPct', dir: 'desc' }).map(p => p.symbol), ['AAPL', 'TSLA', 'MSFT'], 'a tie (both +10%) goes to the larger holding');
  assert.deepEqual(view(rows, { k: 'day', dir: 'desc' }).map(p => p.symbol), ['AAPL', 'MSFT', 'TSLA'], 'no day sorts last');
});

test('options count their 100-share multiplier in the cost', () => {
  const [o] = enrich([{ symbol: 'X', qty: 1, avg: 2, mult: 100, price: 3, value: 300, day: null, pl: 100 }]);
  assert.equal(o.cost, 200); assert.equal(o.plPct, 50);
});

test('the CSV has a header, plain numbers and quoted text', () => {
  const csv = toCsv(view([...rows, { symbol: 'A,B', qty: 1, avg: 1, price: 1, value: 1, day: null, pl: 0 }]));
  const lines = csv.trim().split('\n');
  assert.match(lines[0], /^Symbol,Side,Quantity,/);
  assert.equal(lines.length, 5);
  assert.ok(lines.some(l => l.startsWith('"A,B",')));
  assert.ok(lines.some(l => l.startsWith('AAPL,long,10,100,110,1100,1000,')));
});

test('both Positions pages use the shared box and keep their actions', () => {
  const simple = readFileSync(new URL('../public/pages/simple.js', import.meta.url), 'utf8');
  const trading = readFileSync(new URL('../public/pages/trading.js', import.meta.url), 'utf8');
  for (const s of [simple, trading]) {
    assert.match(s, /PB\.totalBox\(H, t/); assert.match(s, /mountWithStrategies\(H, view, \{ rows, mopts, mount: PB\.mountPositions/);
    assert.match(s, /data-close=/); assert.match(s, /data-later=/);
  }
  assert.match(trading, /data-ex=/); assert.match(trading, /id="closeAll"/); assert.match(trading, /id="eqPos"/); assert.match(trading, /priceAttr: 'data-px'/);
});
