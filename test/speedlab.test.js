// HOME-02F: the speed lab's market maker (public/speedlab-core.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, compare, day, raceLoss, simulate, FIELDS } from '../public/speedlab-core.js';

test('the parts add up, and the same seed gives the same days', () => {
  const a = simulate({ seed: 3 }), b = simulate({ seed: 3 });
  assert.deepEqual(a.curve, b.curve); assert.notDeepEqual(a.curve, simulate({ seed: 4 }).curve);
  for (const d of a.days) { assert.ok(Math.abs(d.total - (d.spread + d.picked + d.held + d.fees + d.close)) < 1e-9); assert.ok(d.maxHeld <= a.o.cap); assert.ok(d.lost <= d.races); assert.ok(d.picked <= 0 && d.spread >= 0 && d.close <= 0); }
});

test('being slower never helps: more races lost and a lower average', () => {
  for (const seed of [1, 2, 3]) {
    const rows = compare({ seed, days: 120 });
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].avg.lost >= rows[i - 1].avg.lost - 1, `seed ${seed}`);
    assert.ok(rows[0].avg.total > 0, 'the fastest earns the spread'); assert.ok(rows.at(-1).avg.total < 0, 'from home it loses');
  }
  assert.ok(raceLoss(200, 0.01) > 0.999); assert.ok(raceLoss(0.001, 0.01) < 0.1);
});

test('without price jumps nobody is picked off, and with no orders nothing happens', () => {
  const calm = simulate({ jumps: 0 }); assert.equal(calm.avg.races, 0); assert.ok(calm.avg.picked === 0 && calm.avg.held === 0); assert.ok(calm.avg.total > 0);
  assert.equal(simulate({ jumps: 0, orders: 0 }).total, 0); assert.equal(day(clean({ jumps: 0, orders: 0 }), 1).fills, 0);
  assert.ok(simulate({ jumps: 0, fee: -0.2 }).avg.fees > 0, 'a rebate is income');
});

test('any input is made safe', () => {
  const o = clean({ latency: 'x', half: -5, days: 1e9, size: 1e9, cap: 0, seed: 'no', orders: '' });
  assert.equal(o.latency, FIELDS.latency[0]); assert.equal(o.half, FIELDS.half[1]); assert.equal(o.days, 120); assert.equal(o.size, 1000); assert.equal(o.cap, 1000); assert.equal(o.seed, 1); assert.equal(o.orders, 4);
  const t = performance.now(); compare({ orders: 30, jumps: 10, days: 120 }); assert.ok(performance.now() - t < 5000);
});
