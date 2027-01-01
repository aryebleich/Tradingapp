// CRED-01: this month's credits follow the plan. An account that lost a plan or admin access kept the old amount ("10,000 of 100").
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { run, one, now } from '../src/core/db.js';
import { serve } from './client.js';
import { balance, spend, grant } from '../src/billing/credits.js';

const srv = await serve(); after(() => srv.close());
let n = 0;
const mk = async (o = {}) => { const r = await run('INSERT INTO users (email, pass_hash, plan, role, created_at) VALUES (?,?,?,?,?)', `cp${++n}@example.com`, 'x', o.plan || 'free', o.role || 'user', now()); return one('SELECT * FROM users WHERE id = ?', +r.lastInsertRowid); };
const as = (u, o) => ({ ...u, plan_status: 'active', ...o }), left = async u => { const b = await balance(u); return [b.monthly, b.allowance]; };

test('a new Starter account gets 100', async () => assert.deepEqual(await left(await mk()), [100, 100]));
test('an admin who becomes a Starter member has 100, not 10,000; bought credits stay', async () => {
  const u = await mk({ role: 'admin' }); assert.deepEqual(await left(u), [10000, 10000]); await grant(u.id, 500);
  const b = await balance(as(u, { role: 'user' })); assert.deepEqual([b.monthly, b.bought, b.total], [100, 500, 600]);
});
test('up and down in one month never gives used credits back', async () => {
  const u = await mk(), pro = as(u, { plan: 'pro' }); await spend(u, 'ai', { n: 40 }); assert.deepEqual(await left(pro), [9960, 10000]);
  await spend(pro, 'ai', { n: 9860 }); assert.deepEqual(await left(u), [0, 100]); assert.deepEqual(await left(pro), [100, 10000]); assert.deepEqual(await left(u), [0, 100]);
});
test('rows from before the change: too much is cut to the allowance, the rest stays; next month starts fresh', async () => {
  const u = await mk(), old = v => run('UPDATE credit_state SET monthly_left = ?, allowance = NULL, used = NULL WHERE user_id = ?', v, u.id); await balance(u);
  await old(10000); assert.deepEqual(await left(u), [100, 100]); await old(30); assert.deepEqual(await left(u), [30, 100]); assert.deepEqual(await left(as(u, { plan: 'pro' })), [9930, 10000]);
  await run("UPDATE credit_state SET period = '2000-01' WHERE user_id = ?", u.id); assert.deepEqual(await left(u), [100, 100]);
  const r = await Promise.allSettled(Array.from({ length: 5 }, () => spend(u, 'ai', { n: 30 }))); assert.equal(r.filter(x => x.status === 'fulfilled').length <= 3, true); const s = await one('SELECT * FROM credit_state WHERE user_id = ?', u.id); assert.equal(s.monthly_left + s.used, 100);
});
