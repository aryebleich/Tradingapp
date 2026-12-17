// The growth plan (GROW-01): each step measured from the site's numbers, the current step is the first
// one not done, owner ticks only for known items, the value is a range, and the card is admin only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { stages, MANUAL } from '../src/admin/billion-plan.js';

const { app } = await import('../server.js');
let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());

test('a new site is on step 1; the numbers move the steps', () => {
  const p0 = stages({ paying: 0, mrr: 0 });
  assert.equal(p0.current, 1); assert.equal(p0.stages.length, 6); assert.equal(p0.membersFor1M, 4167);
  const ready = { deposits: true, stripeLive: true, done: { lawyer: true } };
  assert.equal(stages({ ...ready, paying: 40 }).current, 2);
  assert.equal(stages({ ...ready, paying: 40 }).stages[1].progress, 20); // 40% of 100 members, the text line off
  const p3 = stages({ ...ready, paying: 120, textLine: true, mrr: 1e6 / 12, signups90: 90, referred90: 40 });
  assert.equal(p3.current, 4);
  assert.deepEqual([p3.value.arr, p3.value.low, p3.value.high].map(Math.round), [1e6, 3e6, 10e6]);
});

test('admin only; the owner ticks only the listed items', async () => {
  let cookie = '';
  const c = async (path, body, method) => {
    const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  assert.equal((await c('/admin/plan-progress')).status, 401);
  const reg = await c('/auth/register', { email: 'planowner@example.com', password: 'Str0ngPassword' });
  if (reg.body?.user?.role !== 'admin') { assert.equal((await c('/admin/plan-progress')).status, 403); return; }
  assert.equal((await c('/admin/plan-progress', { key: 'nope', done: true }, 'PUT')).status, 400);
  const r = await c('/admin/plan-progress', { key: 'lawyer', done: true }, 'PUT');
  assert.equal(r.status, 200); assert.ok(r.body.stages[0].checks.find(x => x.label === MANUAL.lawyer).ok);
});
