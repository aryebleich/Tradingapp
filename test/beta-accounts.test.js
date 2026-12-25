// BETA-01 the beta notice and its one switch; ACCT-01 the account check in Admin → Users.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { run, one } from '../src/core/db.js';
import { judge } from '../src/admin/accountcheck.js';
import { betaLine } from '../src/admin/beta.js';

const srv = await serve(); after(() => srv.close());
const admin = srv.client(); await admin.signup('beta-owner@gmail.com'); // the first account is the owner
const member = srv.client(); await member.signup('jane.miller@gmail.com');
const shown = async () => [(await member('/auth/me')).body.user.beta, (await srv.client()('/config')).body.beta, (await srv.client()('/public/features')).body.beta];

test('the beta notice shows everywhere until one switch removes all of it', async () => {
  for (const b of await shown()) { assert.match(b.text, /in beta/); assert.doesNotMatch(b.text, /admin|switch|server/i); }
  assert.match(betaLine(), /in beta/);
  assert.equal((await member('/admin/sections', { beta: false }, 'PUT')).status, 403);
  assert.equal((await admin('/admin/sections', { beta: 'no' }, 'PUT')).status, 400);
  const off = await admin('/admin/sections', { beta: false }, 'PUT'); assert.equal(off.body.beta.on, false); assert.equal(off.body.offCount, 0, 'no section changed');
  assert.deepEqual(await shown(), [null, null, null]); assert.equal(betaLine(), '');
  await admin('/admin/sections', { beta: true }, 'PUT'); assert.ok((await shown()).every(Boolean));
});

const F = { email: 'jane.miller@gmail.com', admin: false, paid: false, brokers: 0, phone: false, google: false, github: false, trades: 0, days: 1, age: 9e9, sameNetwork: 1 };
test('labels: what makes a sign-up look real or like a test', () => {
  const l = x => judge({ ...F, ...x }).label;
  assert.equal(l({}), 'unsure'); assert.equal(l({ age: 1000 }), 'unsure', 'a brand-new account is not called a test');
  assert.equal(l({ google: true, days: 3 }), 'real'); assert.equal(l({ brokers: 1 }), 'real');
  assert.equal(l({ email: 'load1723-4@example.com' }), 'test'); assert.equal(l({ email: 'qa-2@gmail.com' }), 'test'); assert.equal(l({ sameNetwork: 9 }), 'test');
  assert.equal(l({ email: 'test@gmail.com', phone: true }), 'real', 'a confirmed phone counts more than the name');
  assert.equal(l({ email: 'load-test@brightolio.invalid' }), 'own'); assert.equal(l({ admin: true }), 'admin');
  assert.equal(l({ email: 'p1845.ab@phone.invalid', phone: true }), 'real', 'accounts opened by phone are not tests');
  assert.equal(l({ email: 'testa.rossi@gmail.com', google: true, age: 1000 }), 'real');
});

test('the check is for admins only, reads and never changes, and flags look-alike addresses', async () => {
  assert.equal((await srv.client()('/admin/users/check')).status, 401); assert.equal((await member('/admin/users/check')).status, 403);
  await srv.client().signup('beta.owner@gmail.com');
  await run('UPDATE users SET google_sub = ? WHERE email = ?', 'g-7', 'jane.miller@gmail.com');
  const before = await one('SELECT COUNT(*) n, SUM(length(role)) r, SUM(locked_until) l FROM users');
  const { status, body: d } = await admin('/admin/users/check'); assert.equal(status, 200);
  assert.equal(d.rows.find(r => r.email === 'jane.miller@gmail.com').how, 'Email and password');
  assert.ok(d.safety.find(s => s.email === 'beta-owner@gmail.com').look.some(x => /admin list/.test(x)));
  assert.ok(d.safety.some(s => s.email === 'jane.miller@gmail.com' && s.google));
  assert.doesNotMatch(JSON.stringify(d), /pass_hash|token_hash|google_sub|127\.0\.0\.1|g-7/, 'no secrets or network addresses');
  assert.deepEqual(await one('SELECT COUNT(*) n, SUM(length(role)) r, SUM(locked_until) l FROM users'), before);
});
