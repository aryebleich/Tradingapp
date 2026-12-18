import { test } from 'node:test';
import assert from 'node:assert/strict';
import { steps, FIXES, STEPS } from '../src/admin/funnel.js';

test('funnel: rates are the share of the step before, and the biggest in-app drop is picked', () => {
  const f = steps({ visit: 1000, signup: 50, trade: 30, trial: 3, paid: 2 });
  assert.deepEqual(f.steps.map(s => s.key), STEPS.map(s => s[0]));
  assert.equal(f.visitRate, 5);
  assert.deepEqual(f.steps.map(s => s.rate), [null, 5, 60, 10, 66.7]);
  assert.equal(f.biggestDrop.key, 'trial');
  assert.equal(f.biggestDrop.fix, FIXES.trial);
  assert.equal(f.steps[4].ofSignups, 4);
});

test('funnel: the visit step is never ranked, and nothing is picked without sign-ups', () => {
  assert.notEqual(steps({ visit: 10000, signup: 5, trade: 1, trial: 1, paid: 1 }).biggestDrop.key, 'signup');
  const none = steps({ visit: 30, signup: 0, trade: 0, trial: 0, paid: 0 });
  assert.equal(none.biggestDrop, null);
  assert.equal(steps({}).steps[0].n, 0);
});

test('funnel: the fixes use no dark patterns', () => {
  for (const t of Object.values(FIXES)) assert.doesNotMatch(t, /countdown|only \d+ left|hurry|limited time/i);
});

test('funnel: from the database, the members who signed up in the period', async () => {
  const { run } = await import('../src/core/db.js');
  const { funnelReport } = await import('../src/admin/funnel.js');
  const T = Date.now() + 1e6, before_ = await funnelReport(30, T);
  const mk = async (email, plan, status, trialUsed) => Number((await run("INSERT INTO users (email, pass_hash, plan, plan_status, trial_used, created_at) VALUES (?, 'x', ?, ?, ?, ?)", email, plan, status, trialUsed, Date.now())).lastInsertRowid);
  const a = await mk('fun-a@example.test', 'free', null, 0), b = await mk('fun-b@example.test', 'pro', 'trialing', 1), c = await mk('fun-c@example.test', 'pro', 'active', 1);
  const dId = await mk('fun-d@example.test', 'free', null, 1); // tried and went back to free
  await run('UPDATE users SET referred_by = ? WHERE id = ?', a, dId); // came through a's invite link
  for (const id of [a, b]) await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'SPY', 'buy', 1, 500, 'test', ?)", id, Date.now());
  await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'alpaca', 'SPY', 'buy', 1, 500, 'test', ?)", c, Date.now());
  const f = await funnelReport(30, T), d = k => f.steps.find(s => s.key === k).n - before_.steps.find(s => s.key === k).n;
  assert.equal(d('signup'), 4);
  assert.equal(d('trade'), 2, 'only paper fills count');
  assert.equal(d('trial'), 3, 'trial used, or on a paid plan now');
  assert.equal(d('paid'), 1, 'still in the trial is not paying');
  assert.equal(f.referred.n - before_.referred.n, 1, 'GROW-03: sign-ups through an invite link');
});
