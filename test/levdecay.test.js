// LEV-10: a leveraged fund against its multiple of the index, on price paths whose answer is known.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { FUNDS, align, holding, whatIf, openedAt, decay } from '../src/trading/levdecay.js';
import { LEVERAGED } from '../src/trading/leveraged.js';

const path = (moves, L, fee = 0) => { let f = 100, x = 100; const rows = [['2026-01-01', 100, 100]]; moves.forEach((m, i) => { f *= 1 + L * m - fee; x *= 1 + m; rows.push([`2026-01-${String(i + 2).padStart(2, '0')}`, f, x]); }); return rows; };

test('ups and downs cost, a steady trend adds, and fees are told apart', () => {
  const chop = holding(path([0.1, -1 / 11], 3), 3); // the index ends exactly where it started
  assert.equal(chop.index, 0); assert.equal(chop.simple, 0); assert.equal(chop.fund, -5.45); assert.equal(chop.path, -5.45); assert.equal(chop.rest, 0);
  const trend = holding(path([0.01, 0.01, 0.01, 0.01], 3), 3);
  assert.ok(trend.fund > trend.simple && trend.path > 0); assert.equal(trend.rest, 0);
  const fee = holding(path([0.01, 0.01], 3, 0.001), 3); assert.ok(fee.rest < 0);
  const inverse = holding(path([0.05, -0.05], -3), -3); assert.ok(inverse.path < 0); assert.equal(inverse.worstDrop, -15);
  assert.throws(() => holding([['a', 100, 100], ['b', 25, 100]], 3), /split/);
  assert.throws(() => holding([['a', 100, 100]], 3), /at least one/);
});
test('the what-if: zero for no volatility, worse for longer holds, inverse funds lose more', () => {
  assert.equal(whatIf(3, 0, 252, 10), 33.1); assert.equal(whatIf(3, 20, 252), -11.31);
  assert.ok(whatIf(3, 40, 252) < whatIf(3, 40, 21)); assert.ok(whatIf(-3, 20, 252) < whatIf(3, 20, 252));
});
test('days line up, holds start after the last time at zero, and every listed fund has a plain fund', () => {
  const a = { dates: ['1', '2', '3', '4'], closes: [1, 2, 3, 4] }, b = { dates: ['1', '3', '4'], closes: [10, 30, 40] };
  assert.deepEqual(align(a, b, '3', '4').map(r => r[0]), ['3', '4']); assert.deepEqual(align(a, b, '2', '4').map(r => r[0]), ['1', '3', '4']);
  const f = (id, side, qty) => ({ id, at: id, side, qty, symbol: 'TQQQ', account: 'paper' });
  assert.deepEqual(openedAt([f(1, 'buy', 5), f(2, 'sell', 5), f(3, 'buy', 2), f(4, 'buy', 2)]).map(p => [p.at, p.qty]), [[3, 4]]);
  assert.equal(FUNDS.length, LEVERAGED.length);
});

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());
test('the route: sign-in, checks, the risk note and a held fund', async () => {
  assert.equal((await srv.client()('/tools/decay')).status, 401);
  const c = srv.client(); const u = await c.signup('decay@example.com');
  assert.equal((await c('/orders', { account: 'paper', symbol: 'TQQQ', side: 'buy', notional: 500 })).status, 200);
  const l = (await c('/tools/decay')).body; assert.equal(l.mine[0].symbol, 'TQQQ'); assert.equal(l.mine[0].days, 0);
  for (const q of ['symbol=AAPL', 'symbol=TQQQ&from=x', 'symbol=TQQQ&from=2026-05-01&to=2026-04-01', 'symbol=TQQQ&from=2001-01-01']) assert.equal((await c('/tools/decay?' + q)).status, 400, q);
  // The sample prices end in 2025, so the calculation runs with that day as today.
  const { syntheticBars } = await import('../src/trading/brokers.js'), last = syntheticBars('QQQ').dates.at(-1);
  const r = await decay(u.id, { symbol: 'TQQQ' }, Date.parse(last)).catch(e => e);
  assert.ok(r.days > 100, r.message); assert.equal(r.holds.length, 6); assert.ok(r.holds.every(h => h.flat <= 0)); assert.match(r.riskNote, /high-risk/); assert.match(r.source, /Sample/);
});
