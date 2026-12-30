// CH-09 and CH-10 (docs/PRO_SPEC.md): range bars, comparing symbols and years, and any date on the chart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../public/chart-core.js';
import * as T from '../public/chart-types.js';
import { history, older } from '../public/chart-data.js';

const DAY = 864e5, D0 = Date.UTC(2020, 0, 1), bar = (i, o, h, l, c, v = 100) => ({ t: D0 + i * DAY, o, h, l, c, v });

test('CH-09: range bars all have the same height, join up, and keep the volume', () => {
  const b = Array.from({ length: 200 }, (_, i) => { const o = 100 + 8 * Math.sin(i / 7), c = 100 + 8 * Math.sin((i + 1) / 7); return bar(i, o, Math.max(o, c) + 0.6, Math.min(o, c) - 0.6, c); }), { rows, L } = T.shape('range', b, { box: 'fixed', boxSize: 2 });
  assert.equal(L.size, 2); assert.ok(rows.length > 50); const done = rows.filter(x => !x.open);
  for (const x of done) assert.ok(Math.abs(x.h - x.l - 2) < 1e-6, `${x.h - x.l}`);
  for (let i = 1; i < rows.length; i++) { assert.ok(rows[i].t > rows[i - 1].t, 'times go up'); assert.ok(Math.abs(rows[i].o - rows[i - 1].c) < 1e-9); }
  assert.ok(Math.abs(rows.reduce((a, x) => a + x.v, 0) - 200 * 100) < 101, 'the volume is shared out, not made up'); assert.equal(rows.filter(x => x.open).length, 1); assert.ok(rows.at(-1).open);
  assert.deepEqual(T.shape('range', [], {}).rows, []);
});
test('CH-09: seconds and ticks get a plain answer', () => {
  for (const x of ['10s', '100t', '30 sec', '500 ticks']) assert.throws(() => K.parseTf(x), /every single trade/); assert.ok(K.parseTf('7m')); assert.ok(K.parseTf('3h'));
});
test('CH-10: what may be compared is checked, with no doubles', () => {
  assert.deepEqual(K.cleanCmp([{ sym: 'QQQ', y: 0 }, { sym: 'QQQ' }, { sym: null, y: 0 }, { y: 1 }, { y: 99 }, { sym: '<b>', y: 1 }, null, { sym: 'BTC/USD', y: 2 }]), [{ sym: 'QQQ', y: 0 }, { sym: null, y: 1 }, { sym: 'BTC/USD', y: 2 }]);
  assert.equal(K.cleanCmp([1, 2, 3, 4, 5, 6].map(y => ({ y }))).length, K.MAX_CMP); assert.deepEqual(K.cleanCmp('x'), []); assert.equal(K.cmpName({ sym: null, y: 1 }, 'SPY'), 'SPY, 1 year earlier'); assert.equal(K.cmpName({ sym: 'QQQ', y: 0 }, 'SPY'), 'QQQ');
});
test('CH-10: a comparison never uses a later price, and leaves a gap where there is none', () => {
  const b = [0, 1, 2, 3, 40].map(i => bar(i, 1, 1, 1, 1)), o = [1, 3].map(i => bar(i, i, i, i, 10 * i)); assert.deepEqual(K.alignTo(b, o), [null, 10, 10, 30, null]);
  const y = [bar(-365, 5, 5, 5, 55), bar(-364, 5, 5, 5, 66)]; assert.deepEqual(K.alignTo([bar(0, 1, 1, 1, 1), bar(1, 1, 1, 1, 1)], y, 1), [55, 66]);
  assert.equal(new Date(K.yearsBack(Date.UTC(2024, 5, 10), 5)).toISOString().slice(0, 10), '2019-06-10');
});
test('CH-10: the start of each range of dates', () => {
  const now = Date.UTC(2026, 11, 30), d = k => new Date(K.spanStart(k, now)).toISOString().slice(0, 10); assert.equal(d('YTD'), '2026-01-01'); assert.equal(d('3M'), '2026-09-30'); assert.equal(d('10Y'), '2016-12-30'); assert.equal(d('5D'), '2026-12-23'); assert.equal(K.spanStart('ALL', now), null);
  for (const k of Object.keys(K.SPANS_BACK)) assert.doesNotThrow(() => K.spanStart(k));
});
test('CH-10: 20 years are asked for in one go, and two charts asking together share it', async () => {
  let n = 0; const now = Math.floor(Date.now() / DAY) * DAY, all = Array.from({ length: 7300 }, (_, i) => ({ t: new Date(now - (7299 - i) * DAY).toISOString(), o: 5, h: 5, l: 5, c: 5, v: 1 }));
  const api = async u => { n++; const q = new URL('http://x' + u).searchParams, a = Date.parse(q.get('start')), z = Date.parse(q.get('end') || '2100-01-01'); return { ZZZ: all.filter(x => Date.parse(x.t) >= a && Date.parse(x.t) <= z) }; };
  const e = await history(api, 'ZZZ', '1Day'), first = e.bars[0].t; assert.ok(first > now - 800 * DAY); assert.equal(n, 1);
  const [a, b] = await Promise.all([older(api, e, now - 7300 * DAY), older(api, e)]); assert.equal(a, b); assert.equal(n, 2); assert.equal(e.bars.length, 7300); assert.ok(e.bars.every((x, i) => !i || x.t > e.bars[i - 1].t));
  assert.equal(await older(api, e, 0), 0); assert.equal(e.done, true);
});
