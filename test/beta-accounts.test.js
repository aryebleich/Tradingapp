// BETA-01 the beta notice and its one switch; ACCT-01 the account check in Admin → Users.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { run, one } from '../src/core/db.js';
import { judge, openedWith, usedOn } from '../src/admin/accountcheck.js';
import { signupFrom } from '../src/core/signupfrom.js';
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
  assert.equal(l({}), 'idle'); assert.equal(l({ age: 1000 }), 'idle', 'a brand-new account is not called a test');
  assert.equal(l({ google: true, days: 3 }), 'real'); assert.equal(l({ brokers: 1 }), 'real');
  assert.equal(l({ email: 'load1723-4@example.com' }), 'test'); assert.equal(l({ email: 'qa-2@gmail.com' }), 'test'); assert.equal(l({ proven: true }), 'real'); assert.equal(l({ sameNetwork: 9 }), 'bot'); assert.equal(l({ from: 'script', age: 1000 }), 'bot'); assert.equal(l({ from: 'script', phone: true }), 'real');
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

test('ACCT-02: app, website or a program, recorded at sign-up and guessed for older accounts', async () => {
  const CHROME = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  assert.equal(signupFrom(CHROME), 'web'); assert.equal(signupFrom(CHROME + ' BrightolioApp/4.23'), 'app'); assert.equal(signupFrom('BrightolioAndroid/4.23'), 'app');
  for (const ua of ['', 'curl/8.5.0', 'python-requests/2.32', 'node', CHROME.replace('Chrome/', 'HeadlessChrome/')]) assert.equal(signupFrom(ua), 'script', ua);
  const join = (email, ua) => fetch(srv.base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', 'User-Agent': ua }, body: JSON.stringify({ email, password: 'Str0ngPassword1' }) });
  await join('app.person@gmail.com', 'BrightolioAndroid/4.23'); await join('web.person@gmail.com', CHROME); await join('made.by@gmail.com', 'python-requests/2.32');
  const { rows } = (await admin('/admin/users/check')).body, of = e => rows.find(r => r.email === e);
  assert.equal(of('app.person@gmail.com').made, 'Android app'); assert.equal(of('web.person@gmail.com').made, 'Website'); assert.equal(of('made.by@gmail.com').labelText, 'Bot');
  assert.doesNotMatch(JSON.stringify(rows), /Mozilla|python-requests/, 'the browser name is not sent');
  const T0 = Date.parse('2026-12-01'), o = x => openedWith({ email: 'a@b.co', joined: T0, detail: null, ...x });
  assert.equal(o({}), null); assert.equal(o({ joined: Date.parse('2026-10-01') }), 'web', 'before there was an app'); assert.equal(o({ devices: [{ ua: CHROME, created_at: T0 + 5 }] }), 'web'); assert.equal(o({ devices: [{ ua: CHROME, created_at: T0 + 9e6 }] }), null, 'a later sign-in says nothing about the sign-up');
  assert.equal(o({ events: [{ event: 'app_handoff', at: T0 + 60e3 }], detail: '{"from":"web"}' }), 'app'); assert.equal(o({ events: [{ event: 'sms_signup', at: T0 }] }), 'text');
  const both = usedOn({ joined: T0, from: 'web', events: [{ event: 'login', at: T0 + 9e6, detail: '{"via":"android"}' }] }); assert.ok(both.web && both.app);
  const viaApp = usedOn({ joined: T0, from: 'app', events: [{ event: 'app_handoff', at: T0 + 60e3 }], devices: [{ ua: CHROME, created_at: T0 + 5 }] }); assert.equal(viaApp.web, null, 'a browser sign-in made for the app');
});

test('ACCT-04: written at sign-up, app, website or both, and split by type on the Overview', async () => {
  const CHROME = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', APP = 'BrightolioAndroid/4.27';
  const call = (path, ua, { body, cookie } = {}) => fetch(srv.base + '/api' + path, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', 'User-Agent': ua, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const join = async (email, ua, cookie) => (await call('/auth/register', ua, { body: { email, password: 'Str0ngPassword1' }, cookie })).headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const row = async e => (await admin('/admin/users/check')).body.rows.find(r => r.email === e), saved = e => one('SELECT signup_from f, web_at w, app_at a FROM users WHERE email = ?', e), settle = () => new Promise(r => setTimeout(r, 60));
  const c = await join('both.ways@gmail.com', CHROME); let s = await saved('both.ways@gmail.com'); assert.deepEqual([s.f, !!s.w, s.a], ['web', true, null]); assert.equal((await row('both.ways@gmail.com')).uses, 'web');
  await call('/auth/me', APP, { cookie: c }); await settle(); assert.equal((await row('both.ways@gmail.com')).uses, 'both');
  // The app's sign-up in the phone's browser: the app, not the website, until the browser is really used later.
  const b = await join('from.app@gmail.com', CHROME, 'qp_from=app'); await call('/auth/me', CHROME, { cookie: b + '; qp_from=app' }); await settle(); assert.deepEqual([(await row('from.app@gmail.com')).made, (await row('from.app@gmail.com')).uses], ['Android app', 'app']);
  const h = await call('/auth/app-handoff', CHROME, { cookie: b + '; qp_from=app' }); assert.ok(h.headers.getSetCookie().some(x => /^qp_from=;.*Max-Age=0/.test(x)));
  await call('/auth/me', CHROME, { cookie: b }); await settle(); assert.equal((await row('from.app@gmail.com')).uses, 'both');
  // An older account is worked out once and kept, then corrected by its next visit.
  await run("UPDATE users SET signup_from = NULL, web_at = NULL, app_at = NULL WHERE email = 'both.ways@gmail.com'"); await run("UPDATE audit_log SET detail = NULL WHERE event = 'register' AND user_id = (SELECT id FROM users WHERE email = 'both.ways@gmail.com')");
  assert.equal((await row('both.ways@gmail.com')).made, 'Website'); assert.equal((await saved('both.ways@gmail.com')).f, 'web');
  assert.equal((await member('/admin/users/split')).status, 403); const d = (await admin('/admin/users/split')).body, total = d.rows[0], n = (await one('SELECT COUNT(*) n FROM users')).n;
  assert.equal(total.all, n); assert.equal(total.n.reduce((x, y) => x + y, 0), n, 'every account is in one column'); assert.equal(d.rows.slice(1).reduce((x, r) => x + r.all, 0), n, 'and one type');
  assert.doesNotMatch(JSON.stringify((await admin('/admin/users/check')).body), /likely|not sure|unsure|unknown/i);
});
