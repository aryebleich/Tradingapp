// GAP-01 and SIMCOST-01: gaps from the right close, a plan only after a real break of the range, the stretched
// note, and drop odds on return series whose answer is known.
import '../server.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapRows, planFrom, gapPlan, gapList } from '../src/market/gapplan.js';
import { extendedMovers } from '../src/market/extscan.js';
import { projectAnnual } from '../src/trading/engine.js';

// Wednesday 2026-11-25, New York is UTC-5.
const at = (h, m, s = 0) => Date.UTC(2026, 10, 25, h + 5, m, s), iso = t => new Date(t).toISOString(), midnight = iso(at(0, 0)), yday = iso(at(0, 0) - 864e5), open = at(9, 30);
const bar = (m, h, l, c, v = 100) => ({ t: iso(open + m * 60e3), h, l, c, v });

test('the gap is measured from the last close, before and after the open', () => {
  const pre = { A: { latestTrade: { p: 110, t: iso(at(8, 0)) }, dailyBar: { t: yday, c: 100, o: 90 }, prevDailyBar: { c: 80 } } }; // no bar for today yet
  assert.deepEqual(gapRows(pre, at(9, 0))[0], { symbol: 'A', base: 100, open: null, last: 110, gapPct: 10, sincePct: null }); assert.equal(extendedMovers(pre, 'pre', at(9, 0))[0].gapPct, 10);
  const day = { A: { latestTrade: { p: 104.5, t: iso(at(10, 0)) }, dailyBar: { t: midnight, o: 95, c: 104 }, prevDailyBar: { c: 100 } }, B: { latestTrade: { p: 100.5, t: iso(at(10, 0)) }, dailyBar: { t: midnight, o: 100.5 }, prevDailyBar: { c: 100 } }, C: { latestTrade: { p: 50, t: iso(at(10, 0) - 864e5) }, dailyBar: { t: yday, c: 50 }, prevDailyBar: { c: 20 } } };
  assert.deepEqual(gapRows(day, at(10, 0)).map(r => [r.symbol, r.gapPct, r.sincePct]), [['A', -5, 10]], 'under 1% and not traded today are left out');
});

test('the plan waits for the range, then for a break, and sizes by the risk', () => {
  const bars = [bar(0, 101, 99, 100), bar(4, 102, 100, 101), bar(5, 110, 101, 102)], q = { open, range: 5, risk: 50, now: at(9, 40) };
  assert.equal(planFrom(bars, { ...q, last: 103, now: at(9, 34) }).state, 'forming');
  const inside = planFrom(bars, { ...q, last: 102 }); assert.deepEqual([inside.state, inside.high, inside.low, inside.qty], ['inside', 102, 99, undefined], 'the bar at 9:35 is not in the range; touching the high is not a break');
  assert.equal(planFrom(bars, { ...q, last: 99 }).state, 'below');
  const p = planFrom(bars, { ...q, last: 104 }); assert.deepEqual([p.state, p.stop, p.target, p.perShare, p.qty, p.loss, p.gain], ['broke', 99, 114, 5, 10, 50, 100]);
  assert.equal(planFrom(bars, { ...q, risk: 4, last: 104 }).qty, 0); assert.equal(planFrom([bar(7, 1, 1, 1)], { ...q, last: 2 }).state, 'none');
  assert.equal(planFrom(bars, { ...q, last: 104, stretch: 5 }).stretched, false); assert.equal(planFrom(bars, { ...q, last: 104, stretch: 1 }).stretched, true); assert.equal(planFrom([bar(0, 101, 99, 100, 0)], { ...q, last: 104 }).vwap, null);
});

test('the route logic: inputs are checked, holidays and early hours need no prices', async () => {
  const data = { bars: async () => ({ AAPL: [bar(0, 101, 99, 100)] }), snapshots: async () => ({ AAPL: { latestTrade: { p: 104, t: iso(at(9, 44)) } } }) };
  for (const q of [{ symbol: '$$' }, { symbol: 'AAPL', range: 7 }, { symbol: 'AAPL', risk: -1 }, { symbol: 'AAPL', reward: 'x' }]) await assert.rejects(gapPlan(q, { now: at(10, 0), data }), e => e.status === 400);
  assert.equal((await gapPlan({ symbol: 'aapl', range: 5 }, { now: at(9, 45), data })).state, 'broke'); assert.equal((await gapPlan({ symbol: 'AAPL' }, { now: at(9, 40) })).state, 'forming');
  assert.equal((await gapPlan({ symbol: 'AAPL' }, { now: Date.UTC(2026, 10, 26, 16) })).state, 'closed', 'Thanksgiving'); assert.equal((await gapPlan({ symbol: 'AAPL', range: 5 }, { now: at(9, 45), data: { ...data, snapshots: async () => ({ AAPL: { latestTrade: { p: 104, t: iso(at(8, 0)) } } }) } })).state, 'none', 'a price from before the open');
  assert.equal((await gapList({ data: { dataEnabled: () => false } })).available, false);
});

test('drop odds on series with a known answer', () => {
  const series = f => { const eq = [100]; for (let i = 0; i < 300; i++) eq.push(eq.at(-1) * (1 + f(i))); return eq; };
  const up = projectAnnual(series(() => 0.001)), down = projectAnnual(series(() => -0.001)), crash = projectAnnual(series(() => -0.01));
  assert.deepEqual(up.odds, { 10: 0, 20: 0, 30: 0, 50: 0 }); assert.equal(up.typicalDrop, 0);
  assert.deepEqual(down.odds, { 10: 100, 20: 100, 30: 0, 50: 0 }, '0.999^252 leaves 77.7%'); assert.ok(Math.abs(down.typicalDrop - 22.29) < 0.01); assert.equal(crash.odds[50], 100);
  const mixed = projectAnnual(series(i => (i % 2 ? 0.02 : -0.018))).odds; assert.ok(mixed[10] >= mixed[20] && mixed[20] >= mixed[30] && mixed[30] >= mixed[50]);
});
