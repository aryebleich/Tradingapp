// WALK-01: the period check gives known answers, compares with a benchmark, and stays silent on thin or broken data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodCheck, periodHtml } from '../public/period-check.js';

const grow = (n, f) => { const v = [100]; for (let i = 0; i < n; i++) v.push(v.at(-1) * (1 + f(i))); return v; };
test('four equal, back-to-back periods with the right returns', () => {
  const v = grow(40, i => (i < 10 ? 0.05 : -0.01)), b = grow(40, () => 0), c = periodCheck(v, { bench: b, dates: v.map((_, i) => `2026-01-${String(i + 1).padStart(2, '0')}T00`) });
  assert.ok(Math.abs(c.rows[0].ret - (1.05 ** 10 - 1) * 100) < 1e-9); assert.ok(Math.abs(c.rows[1].ret - (0.99 ** 10 - 1) * 100) < 1e-9);
  assert.deepEqual([c.gains, c.beat, c.steady], [1, 1, false], 'a great total from one stretch is called out'); assert.ok(v.at(-1) > 100);
  assert.deepEqual([c.rows[0].from, c.rows[0].to, c.rows[1].from], ['2026-01-01', '2026-01-11', '2026-01-11']);
  const total = c.rows.reduce((a, r) => a * (1 + r.ret / 100), 1); assert.ok(Math.abs(total - v.at(-1) / 100) < 1e-9, 'the periods chain back to the whole test'); assert.equal(periodCheck(grow(43, () => 0.01)).steady, true);
});
test('thin or broken data gives no verdict; labels are escaped', () => {
  for (const v of [null, [], [1, 2, 3], grow(40, () => 0.01).map((x, i) => (i === 5 ? NaN : x)), grow(40, () => 0.01).map((x, i) => (i === 9 ? 0 : x))]) assert.equal(periodCheck(v), null);
  assert.equal(periodCheck(grow(40, () => 0.01), { bench: [1, 2] }).beat, null); assert.equal(periodCheck(grow(40, () => 0.01), { bench: grow(40, () => 0).map((x, i) => (i ? x : null)) }).beat, null);
  assert.match(periodHtml([1]), /Too little history/); const h = periodHtml(grow(40, () => 0.01), { bench: grow(40, () => 0), benchName: '<b>x' }); assert.ok(!h.includes('<b>x') && h.includes('&lt;b&gt;x')); assert.match(h, /Gained in 4 of 4/);
});
