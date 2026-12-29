// C-03 to C-05, C-15, C-16 (docs/PRO_SPEC.md): chart types that are not one mark per bar, and the Fibonacci tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/chart-types.js';
import * as K from '../public/chart-core.js';
import * as SH from '../public/chart-shapes.js';
import { cleanDrawings } from '../public/chartsync.js';
const DAY = 864e5, t0 = Date.UTC(2026, 0, 28), bar = (c, i, h = c, l = c) => ({ t: t0 + i * DAY, o: c, h, l, c, v: 100 }), of = l => l.map((c, i) => bar(c, i)), pts = { boxBy: 'pts', boxPts: 1 };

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
