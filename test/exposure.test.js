// XRAY-02: effective exposure, correlation heatmap and the 60/40 benchmark on Portfolio & risk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const X = await import('../src/wealth/exposure.js');
const { run } = await import('../src/core/db.js');

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());

test('a 3x fund counts three times, inverse funds and shorts count against, and the same index is grouped', () => {
  const x = X.exposure([{ symbol: 'TQQQ', value: 1000 }, { symbol: 'QQQ', value: 2000 }, { symbol: 'SQQQ', value: 500 }, { symbol: 'AAPL', value: 1000 }, { symbol: 'TSLA', value: -800 }], 5000);
  assert.deepEqual([x.long, x.short, x.net, x.gross, x.netPct, x.grossPct], [6000, 2300, 3700, 8300, 74, 166]);
  const q = x.groups.find(g => g.name === 'Nasdaq-100'); assert.deepEqual([q.symbols, q.acts, q.pct], [['TQQQ', 'QQQ', 'SQQQ'], 3500, 70]);
  assert.deepEqual(x.funds.map(f => [f.symbol, f.times, f.acts]), [['TQQQ', 3, 3000], ['SQQQ', -3, -1500]]);
  assert.equal(X.multipleOf('SPXL').tracks, 'S&P 500'); assert.equal(X.multipleOf('AAPL').times, 1);
  assert.deepEqual(X.exposure([{ symbol: 'SVIX', value: 10 }], 10).unknown, ['SVIX']); // leveraged, multiple not listed
  assert.equal(X.exposure([{ symbol: 'SPY', value: 10 }], -5).netPct, null);
});

test('prices are lined up by date, so weekends in crypto do not shift the days', () => {
  assert.deepEqual(X.onDates({ dates: ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05'], closes: [1, 2, 3, 4] }, ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-06']), [1, 4, 4]);
});

test('correlations: in step, opposite, flat and short histories', () => {
  const a = Array.from({ length: 100 }, (_, i) => Math.sin(i * 1.7) / 50), series = { A: a, B: a.map(x => x * 2), C: a.map(x => -x), D: a.slice(0, 20), E: a.map(() => 0) };
  const c = X.correlations(['A', 'B', 'C', 'D', 'E'].map((symbol, i) => ({ symbol, value: 100 - i })), series);
  assert.deepEqual(c.symbols, ['A', 'B', 'C', 'E']); assert.deepEqual(c.skipped, ['D']); assert.equal(c.matrix[0][1], 1); assert.equal(c.matrix[0][2], -1); assert.equal(c.matrix[0][3], null); assert.equal(c.matrix[1][0], c.matrix[0][1]);
  assert.equal(c.closest.corr, 1); assert.equal(c.loosest.corr, -1); assert.equal(X.correlations([{ symbol: 'A', value: 1 }], series), null);
});

test('60/40 and the benchmark table use the same days', () => {
  assert.deepEqual(X.mix6040([9, 0.1, -0.1], [0, 0.05]).map(x => +x.toFixed(4)), [0.06, -0.04]);
  const s = X.summarize([0.1, -0.5, 0.2]); assert.deepEqual([s.returnPct, s.maxDrawdownPct], [-34, -50]);
  const up = Array(200).fill(0.001), b = X.benchmarks(Array(100).fill(0), up, up); assert.equal(b.days, 100); assert.equal(b.rows.length, 3); assert.equal(b.rows[1].returnPct, b.rows[2].returnPct);
  assert.equal(X.benchmarks(up, up, null).rows.length, 2); assert.equal(X.benchmarks([1], up, up), null);
});

test('the page data: a loan and a short lower the total, and the cards are filled', async () => {
  const c = srv.client(), u = await c.signup('xray@example.com');
  for (const symbol of ['SPY', 'TQQQ']) assert.equal((await c('/orders', { account: 'paper', symbol, side: 'buy', notional: 10000 })).status, 200);
  const before = (await c('/portfolio-risk?account=paper')).body;
  assert.equal(before.loan, 0); assert.ok(before.exposure.netPct > 35 && before.exposure.netPct < 45, before.exposure.netPct); assert.equal(before.correlations.symbols.length, 2); assert.equal(before.benchmarks.rows.length, 3); assert.equal(before.series, undefined);
  await run('UPDATE paper_accounts SET cash = -5000 WHERE user_id = ?', u.id);
  const { lastPrice } = await import('../src/trading/brokers.js'), px = await lastPrice('AAPL', u.id);
  await run("INSERT INTO positions (user_id, account, symbol, qty, avg_price) VALUES (?, 'paper', 'AAPL', ?, ?)", u.id, -2000 / px, px);
  const d = (await c('/portfolio-risk?account=paper')).body, acct = (await c('/account?account=paper')).body;
  assert.equal(d.loan, 5000); assert.equal(d.shorts.length, 1); assert.ok(Math.abs(d.equity - 13000) < 150, d.equity); if (acct?.equity) assert.ok(Math.abs(d.equity - acct.equity) < 5);
  const m = (await c('/portfolio-risk/checks?account=paper')).body.checks.find(x => x.key === 'margin'); assert.match(m.text, /^You borrow about \$5,000/); // it said "not borrowing" for every account
  assert.ok(d.exposure.short > 1900 && d.exposure.netPct > 200); assert.equal((await srv.client()('/portfolio-risk')).status, 401);
});
