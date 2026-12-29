// C-03 to C-05, C-15, C-16 (docs/PRO_SPEC.md): chart types that are not one mark per bar, and the Fibonacci tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/chart-types.js';
import * as K from '../public/chart-core.js';
import * as SH from '../public/chart-shapes.js';
import { cleanDrawings } from '../public/chartsync.js';
const DAY = 864e5, t0 = Date.UTC(2026, 0, 28), bar = (c, i, h = c, l = c) => ({ t: t0 + i * DAY, o: c, h, l, c, v: 100 }), of = l => l.map((c, i) => bar(c, i)), pts = { boxBy: 'pts', boxPts: 1 };

const LV = await import('../public/chart-levels.js'), CA = await import('../public/chartai.js'), PT = await import('../public/patterns.js'), { firedAt } = await import('../src/market/ind-alerts.js');
test('C-03: Heikin-Ashi averages each bar and never changes the real bars', () => {
  const b = [{ t: 1, o: 10, h: 12, l: 9, c: 11, v: 5 }, { t: 2, o: 11, h: 14, l: 10, c: 13, v: 5 }], was = JSON.stringify(b), h = T.heikin(b);
  assert.equal(h[1].c, 12); assert.equal(h[1].o, (h[0].o + h[0].c) / 2); assert.equal(JSON.stringify(b), was); assert.match(T.typeNote('heikin'), /averaged prices, not trades/);
});
test('C-04: Renko: a brick per box, two boxes for a turn, dates and volume of each brick', () => {
  const { rows } = T.renko(of([10, 10.9, 12.2, 11.1, 10.1, 9.9]), pts); assert.deepEqual(rows.map(r => [r.o, r.c]), [[10, 11], [11, 12], [11, 10]]);
  assert.equal(rows[0].t0, t0); assert.equal(rows[1].t, rows[0].t + 1, 'bricks of the same bar stay apart on the time axis'); assert.equal(rows[2].t0, t0 + 2 * DAY); assert.equal(Math.round(rows.reduce((s, r) => s + r.v, 0)), 600);
  const hl = [bar(10, 0), bar(10.2, 1, 12.1, 10)]; assert.equal(T.renko(hl, pts).rows.length, 0); assert.equal(T.renko(hl, { ...pts, boxFrom: 'hl' }).rows.length, 2);
  const pc = T.renko(of([100, 111, 122]), { boxBy: 'pct', boxPct: 10 }).rows; assert.ok(pc.length >= 1 && Math.abs(pc[0].c / pc[0].o - 1.1) < 1e-9);
  assert.deepEqual(T.renko([], pts).rows, []); const tiny = T.renko(of([10, 500, 20]), { boxBy: 'pts', boxPts: 0.0001 }); assert.ok(tiny.L.small && tiny.rows.length < 2000);
});
test('C-05: point and figure: boxes, turns, month marks and breakouts', () => {
  const { rows } = T.pnf(of([10, 13, 11, 9.9, 13, 14.2, 12, 9]), { ...pts, rev: 3 });
  assert.deepEqual(rows.map(r => [r.up, r.lo, r.hi]), [[true, 11, 13], [false, 10, 12], [true, 11, 14], [false, 9, 13]]);
  assert.equal(rows[2].sig, 14); assert.equal(rows[3].sig, 9); assert.equal(rows[0].sig, undefined);
  assert.equal(rows.flatMap(r => r.marks).filter(m => m.m === 1).length, 1); assert.equal(T.MONTH_MARK[11], 'C');
  assert.equal(T.pnf(of([10, 13, 11, 13]), { ...pts, rev: 1 }).rows.length > 1, true);
});
test('C-04, C-05: box settings are cleaned', () => {
  const l = K.cleanLook({ type: 'pnf', boxBy: 'pct', boxPct: 500, rev: 99, boxAtr: '7', sig: true, boxPts: 'x' }); assert.deepEqual([l.type, l.boxBy, l.boxPct, l.rev, l.boxAtr, l.sig, l.boxPts], ['pnf', 'pct', 1, 3, 7, true, null]);
});
test('C-15, C-16: own levels, the extension from the pullback, and alerts on the nearest level', () => {
  const p = (t, v) => ({ t, p: v }), x = { type: 'fibx', a: p(1, 100), b: p(2, 110), c: p(3, 105) }; assert.deepEqual(SH.levelsOf(x).map(r => SH.levelPrice(x, r)).map(v => +v.toFixed(2)), [111.18, 115, 121.18, 131.18]); assert.equal(SH.alertOf(x, 114).price, 115);
  const f = { type: 'fib', a: p(1, 100), b: p(2, 110), lv: [0.5] }; assert.equal(SH.alertOf(f, 1).price, 105);
  assert.deepEqual(SH.cleanLevels(['0.5', 0.5, 1e9, 'a', -0.2]), [-0.2, 0.5]); assert.equal(SH.cleanLevels([]), null);
  const [d, r] = cleanDrawings([{ ...x, lv: [2, 1, 'x'] }, { ...f, type: 'rect' }, { ...x, c: null }]); assert.deepEqual(d.lv, [1, 2]); assert.equal(r.lv, undefined); assert.equal(cleanDrawings([{ ...x, c: null }]).length, 0);
  assert.equal(SH.snap({ o: 5, h: 10, l: 1, c: 6 }, 6, { y: v => v }, 12, [10, 1]), 10);
});

// ---------- C-17, C-19, C-20 ----------
const walk = l => l.map((c, i) => { const p = l[i - 1] ?? c; return { t: t0 + i * DAY, o: p, h: Math.max(c, p - 0.05) + 0.2, l: Math.min(c, p + 0.05) - 0.2, c, v: 1000 }; }); // the bar after a turn stays just inside it, as real bars do
test('C-19: volume by price adds up, with the busiest price, the value area and thin prices', () => {
  const b = [...Array(20).fill(0).map((_, i) => bar(10, i, 11, 9)), bar(15, 20, 20, 10)], V = LV.profile(b, { rows: 22 }); assert.ok(Math.abs(V.total - 2100) < 1e-6); assert.ok(V.price(V.poc) < 11.1);
  const inside = V.v.slice(V.from, V.to + 1).reduce((s, x) => s + x, 0); assert.ok(inside >= V.total * 0.7); assert.ok(LV.profile(b, { rows: 22, area: 95 }).to >= V.to); assert.equal(LV.profile(b.map(x => ({ ...x, v: 0 }))), null); assert.equal(LV.profile([bar(5, 0)]), null);
});
test('C-17: levels the price turned back from score higher, with the count and the reasons', () => {
  const l = []; for (let k = 0; k < 6; k++) { for (let i = 0; i < 10; i++) l.push(100 + i); for (let i = 10; i > 0; i--) l.push(100 + i); } l.push(103, 104, 105);
  const z = LV.levels(walk(l)), lo = z.find(x => x.lo <= 100.3 && x.hi >= 99.7), hi = z.find(x => x.lo <= 110.3 && x.hi >= 109.7); assert.ok(lo && hi); assert.equal(lo.kind, 'support'); assert.equal(hi.kind, 'resistance'); assert.ok(lo.held >= 4 && lo.held <= lo.tests && lo.score > 40 && lo.score <= 100); assert.ok(lo.why.some(w => /round number 100/.test(w)));
  assert.match(LV.levelText(lo, String), /turned back \d+ of \d+ times/); assert.deepEqual(LV.levels(walk([1, 2, 3])), []); assert.equal(LV.roundStep(480), 50); assert.equal(LV.roundStep(48), 5); assert.equal(LV.roundStep(620), 100);
});
test('C-20: flags and wedges are found, every shape says how well it fits and when it could first be known', () => {
  const flat = Array.from({ length: 40 }, (_, i) => 100 + (i % 2) * 0.3), up = [102, 105, 108, 111, 114, 116], rest = [115, 114.6, 114.8, 114.2, 114.4, 113.9, 114, 113.8], f = CA.flags(walk([...flat, ...up, ...rest])); assert.equal(f.length, 1); assert.equal(f[0].key, 'bflag'); assert.ok(f[0].fit >= 45 && f[0].fit <= 95); assert.equal(f[0].seen, 50);
  const down = CA.flags(walk([...flat, ...up, ...rest].map(x => 200 - x))); assert.equal(down[0].key, 'sflag'); assert.equal(CA.flags(walk(flat)).length, 0);
  const zig = [], hi = [110, 113, 116], lo = [100, 106, 112]; for (let k = 0; k < 3; k++) { for (let i = 0; i <= 8; i++) zig.push(lo[k] + (hi[k] - lo[k]) * i / 8); const n = lo[k + 1] ?? 115; for (let i = 1; i < 8; i++) zig.push(hi[k] + (n - hi[k]) * i / 8); } const w = CA.patterns(walk([106, 104, 103, 102, 101, ...zig])).find(p => p.key === 'rwedge'); assert.ok(w); assert.ok(w.seen >= w.points.at(-1).i);
  assert.deepEqual(CA.parsePrompt('any bull flags or wedges?').patterns, ['bflag', 'rwedge', 'fwedge']);
  const c = walk([...flat, 95, 107]), hit = PT.detect(c).find(p => p.name === 'bull_engulfing' && p.i === c.length - 1); assert.ok(hit); const s = PT.strength(c, hit); assert.ok(s > 60 && s <= 100);
});
test('C-20: an alert on a pattern fires once, on the finished bar where it could first be known', () => {
  assert.throws(() => K.cleanCond({ tf: '1Day', pat: 'toString' }), /chart pattern/); assert.throws(() => K.cleanCond({ tf: '1Day', candle: 'nope' }), /candlestick/); assert.throws(() => K.cleanCond({ tf: '1Min', pat: 'bflag' }), /5 minutes/);
  const c = K.cleanCond({ tf: '1Day', pat: 'bflag', x: 1 }); assert.deepEqual(c, { tf: '1Day', pat: 'bflag' }); assert.equal(K.condText(c), 'bull flag pattern on 1D bars (a match, not a prediction)');
  const flat = Array.from({ length: 40 }, (_, i) => 100 + (i % 2) * 0.3), b = walk([...flat, 102, 105, 108, 111, 114, 116, 115, 114.6, 114.8, 114.2, 114.4]), now = b.at(-1).t + 2 * DAY, a = { symbol: 'BTC/USD', created_at: b[45].t };
  assert.equal(firedAt(a, c, b, now)?.t, b[50].t); assert.equal(firedAt(a, { ...c, seen: b[50].t }, b, now), null); assert.equal(firedAt(a, c, [...b, ...walk([114]).map(x => ({ ...x, t: b.at(-1).t + DAY }))], now + DAY), null, 'an old one is not reported');
  const e = walk([...flat, 95, 107]); assert.equal(firedAt({ ...a, created_at: e[30].t }, K.cleanCond({ tf: '1Day', candle: 'bull_engulfing' }), e, e.at(-1).t + 2 * DAY)?.t, e.at(-1).t);
});
test('C-17, C-20: people who had the old switch on keep both parts', () => {
  assert.equal(K.cleanOverlays({ ai: true }).shape, true); assert.equal(K.cleanOverlays({ ai: true, shape: false }).shape, false); assert.equal(K.cleanOverlays({}).shape, false);
});
