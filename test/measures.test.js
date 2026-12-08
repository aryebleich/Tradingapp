// MEAS-01: the growth plan's four numbers in Admin → Analytics → Business (src/admin/measures.js).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const M = await import('../src/admin/measures.js');
const { run, one } = await import('../src/core/db.js');
let srv;
before(async () => { srv = await serve(); });

test('the math: percentages with one decimal, nothing divided by zero, churn from the paying count at the start', () => {
  assert.deepEqual(M.conversion({ signups: 40, converted: 3 }), { signups: 40, converted: 3, pct: 7.5 });
  assert.equal(M.conversion({ signups: 0, converted: 0 }).pct, null);
  assert.deepEqual(M.attach({ paying: 12, bought: 4 }), { paying: 12, bought: 4, pct: 33.3 });
  // 20 paying now; 5 started paying and 3 left in the period: 18 at the start, 3 of 18 = 16.7%.
  assert.deepEqual(M.churn({ payingNow: 20, newPaid: 5, cancelled: 3 }), { start: 18, cancelled: 3, pct: 16.7 });
  assert.deepEqual(M.churn({ payingNow: 0, newPaid: 0, cancelled: 2 }), { start: 2, cancelled: 2, pct: 100 }, 'everyone left');
  assert.equal(M.churn({ payingNow: 0, newPaid: 0, cancelled: 0 }).pct, null);
  assert.deepEqual(M.surprise({ tickets: 2, paying: 40 }), { tickets: 2, paying: 40, per100: 5 });
});

test('surprise-charge messages: the words members use, not every billing question', () => {
  for (const t of ['I was charged twice', 'Why was I billed $39.99?', 'please refund me', 'I didn\'t expect a charge', 'cancelled but still charged', 'unauthorized payment? no: unauthorised charge']) assert.ok(M.isSurprise({ body: t }), t);
  for (const t of ['How do I backtest a strategy?', 'What does Pro include?', 'My order did not fill']) assert.ok(!M.isSurprise({ subject: 'Help', body: t }), t);
});

test('from the database: conversion, attach, churn (paid changes only) and surprise messages for the period', async () => {
  const T = Date.now(), old = T - 60 * 864e5;
  const mk = async (email, plan, status, at) => Number((await run("INSERT INTO users (email, pass_hash, plan, plan_status, created_at) VALUES (?, 'x', ?, ?, ?)", email, plan, status, at)).lastInsertRowid);
  await run('DELETE FROM plan_changes'); await run('DELETE FROM messages'); await run('DELETE FROM credit_ledger');
  const base = await M.measures(30, T);
  const a = await mk('m-a@example.com', 'pro', 'active', T - 864e5), b = await mk('m-b@example.com', 'free', null, T - 864e5);
  const c = await mk('m-c@example.com', 'elite', 'active', old), d = await mk('m-d@example.com', 'free', 'canceled', old);
  await run("INSERT INTO credit_ledger (user_id, delta, kind, memo, at) VALUES (?, 500, 'purchase', 'pack', ?), (?, -5, 'ai_chat', 'use', ?)", c, T - 1000, a, T - 1000);
  await run("INSERT INTO plan_changes (user_id, from_plan, to_plan, source, at) VALUES (?, 'free', 'pro', 'stripe', ?), (?, 'pro', 'free', 'stripe', ?), (?, 'free', 'pro', 'admin', ?)", a, T - 500, d, T - 400, b, T - 300);
  await run("INSERT INTO messages (user_id, email, subject, body, at) VALUES (?, 'm-d@example.com', 'Billing', 'I was charged after I cancelled', ?), (?, 'm-b@example.com', 'Q', 'How do scanners work?', ?)", d, T - 100, b, T - 100);
  const m = await M.measures(30, T);
  assert.equal(m.conversion.signups - base.conversion.signups, 2); assert.equal(m.conversion.converted - base.conversion.converted, 1, 'a pays; b does not');
  assert.equal(m.attach.bought, 1, 'only a purchase counts, not spending'); assert.equal(m.attach.anyBought, 1);
  assert.equal(m.churn.cancelled, 1, 'the admin grant is not a sale or a cancellation');
  assert.deepEqual([m.surprise.tickets, m.surprise.messages], [1, 2]);
  assert.ok(m.planHistoryFrom);
});

test('Admin only', async () => {
  const c = srv.client(); const u = await c.signup('meas-admin@example.com');
  assert.equal((await c('/admin/measures?days=30')).status, 403);
  await run("UPDATE users SET role = 'admin' WHERE id = ?", u.id);
  const r = await c('/admin/measures?days=90'); assert.equal(r.status, 200); assert.equal(r.body.days, 90);
  assert.ok((await one('SELECT COUNT(*) n FROM users')).n > 0);
});
