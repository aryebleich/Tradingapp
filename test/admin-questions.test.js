// SEC-27: security questions in front of Admin.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { run, one } from '../src/core/db.js';
import { isBig, passQuestions } from '../src/admin/adminquestions.js';

const srv = await serve(); after(() => srv.close());
const admin = srv.client(); await admin.signup('q-owner@example.com');
const member = srv.client(); await member.signup('q-member@example.com');
const id = (await one("SELECT id FROM users WHERE email = 'q-owner@example.com'")).id;
const P = '/admin/secret-questions', A = { school: 'Oak Hill', street: 'Main St.', job: 'Corner Bakery' };
const RIGHT = { first: A.school, street: A.street, worked: A.job }, right = q => Object.entries(RIGHT).find(([k]) => (k === 'first' ? /school/ : new RegExp(k)).test(q.question))[1];
const google = on => { process.env.GOOGLE_CLIENT_ID = on ? 'x' : ''; process.env.GOOGLE_CLIENT_SECRET = on ? 'y' : ''; };
const rewind = ms => run('UPDATE admin_confirms SET at = at - ? WHERE user_id = ?', ms, id);

test('off to begin with, admins only, and it can only be set with a way back in', async () => {
  assert.equal((await admin('/admin/sections')).status, 200, 'nothing asks before answers are saved');
  assert.equal((await member(P)).status, 403); assert.equal((await srv.client()(P)).status, 401);
  assert.match((await admin(P)).body.blocked, /Google/); assert.equal((await admin(P, { answers: A }, 'PUT')).status, 400);
  google(true); await run('UPDATE users SET google_sub = ? WHERE id = ?', 'g-q', id);
  assert.equal((await admin(P, { answers: { ...A, job: '' } }, 'PUT')).status, 400);
  assert.equal((await admin(P, { answers: { ...A, job: 'main st' } }, 'PUT')).status, 400, 'same answer twice');
  assert.equal((await admin(P, { answers: A }, 'PUT')).body.set, true);
  assert.doesNotMatch((await one('SELECT items FROM admin_questions')).items, /oak ?hill|main ?st|bakery/i, 'only hashes');
});

test('a new sign-in answers once; big changes ask again after 10 minutes, small ones do not', async () => {
  const dev = srv.client(); await dev('/auth/login', { email: 'q-owner@example.com', password: 'Str0ngPassword' });
  const r = await dev('/admin/sections'); assert.equal(r.status, 403); const q = r.body.adminQuestion; assert.ok(q.question);
  assert.equal((await dev('/admin/users/check')).body.adminQuestion.question, q.question, 'asking again never offers another question');
  assert.equal((await dev(P)).status, 200, 'the form can say it is on');
  assert.equal((await dev(P, null, 'DELETE')).status, 403); assert.equal((await dev(P, { answers: A }, 'PUT')).status, 403, 'a stolen session cannot replace the answers');
  for (const p of ['/ADMIN/sections', '/admin/sections/', '/Admin/Secret-Questions/answer/../../sections']) assert.notEqual((await dev(p)).status, 200, p);
  assert.equal((await dev(P + '/answer', { answer: 'nope' })).status, 400);
  assert.equal((await dev(P + '/answer', { answer: '  ' + right(q).toUpperCase() + '!' })).status, 200);
  assert.equal((await dev('/admin/sections')).status, 200); assert.notEqual((await dev('/admin/users/999999', { plan: 'free' })).status, 403);
  await rewind(11 * 60e3);
  assert.equal((await dev('/admin/sections')).status, 200); assert.equal((await dev('/admin/sections', { beta: true }, 'PUT')).status, 200, 'everyday switch');
  const big = await dev('/admin/users/999999', { plan: 'free' }); assert.equal(big.status, 403); assert.match(big.body.adminQuestion.title, /change/);
  assert.equal((await dev('/auth/me')).status, 200, 'the rest of the app never asks');
});

test('five wrong answers stop answers for 15 minutes, and Google still lets the owner in', async () => {
  const dev = srv.client(); await dev('/auth/login', { email: 'q-owner@example.com', password: 'Str0ngPassword' });
  const q = (await dev('/admin/sections')).body.adminQuestion;
  const all = await Promise.all(Array.from({ length: 9 }, () => dev(P + '/answer', { answer: 'wrong' }))); assert.equal(all.filter(r => r.status === 400).length, 5); assert.equal(all.filter(r => r.status === 429).length, 4);
  assert.equal((await dev(P + '/answer', { answer: right(q) })).status, 429);
  const s = await one('SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY rowid DESC LIMIT 1', id);
  await passQuestions({ user: { id }, sessionHash: s.token_hash }, 'google');
  assert.equal((await dev('/admin/sections')).status, 200); assert.equal((await dev(P, { answers: { ...A, school: 'New School' } }, 'PUT')).status, 200, 'new answers after Google');
});

test('never locked out: without Google on the site the questions are not asked, and they can be switched off', async () => {
  const dev = srv.client(); await dev('/auth/login', { email: 'q-owner@example.com', password: 'Str0ngPassword' });
  assert.equal((await dev('/admin/sections')).status, 403);
  google(false); assert.equal((await dev('/admin/sections')).status, 200); google(true);
  assert.equal((await dev('/admin/client-errors')).status, 200, 'the Android app reads this');
  const s = await one('SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY rowid DESC LIMIT 1', id); await passQuestions({ user: { id }, sessionHash: s.token_hash }, 'google');
  assert.equal((await dev(P, null, 'DELETE')).body.set, false); assert.equal((await srv.client()(P)).status, 401);
  assert.equal((await admin('/admin/sections')).status, 200); google(false);
});

test('what counts as a big change', () => {
  for (const p of ['/admin/keys/X', '/ADMIN/keys/X/', '/admin/users/3', '/admin/prices/stripe-live', '/admin/security/legal-gates/a', '/admin/site/admins', '/admin/site/env', '/admin/site/upgrades', '/admin/server/restore', P]) assert.ok(isBig('PUT', p), p);
  for (const [m, p] of [['GET', '/admin/keys'], ['PUT', '/admin/sections'], ['POST', '/admin/keys/X/test'], ['PUT', '/admin/seo'], ['POST', '/orders'], ['PUT', '/addons']]) assert.ok(!isBig(m, p), p);
});
