// SEC-31: a link or a code proves only the address it was sent to, so a new sign-up can't confirm somebody else's
// address (an owner's one would have given admin access). Plus the quantum-safe key exchange and full-length tags.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
process.env.ADMIN_EMAIL = 'boss.person@gmail.com';
process.env.ENCRYPTION_KEY = 'test-only-key-0123456789-0123456789-abc';
const { serve } = await import('./client.js');
const { one } = await import('../src/core/db.js');
const { encrypt, decrypt } = await import('../src/core/crypto.js');
const { siteSet } = await import('../src/admin/site.js');
const { sendCode } = await import('../src/core/email-confirm.js');
const { connects, GROUP } = await import('../scripts/pq-check.mjs');
const mails = [], ENV = process.env.NODE_ENV, NEW = 'Str0ngPassword2';
const box = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; mails.push(JSON.parse(b)); r.writeHead(200, { 'Content-Type': 'application/json' }).end('{"id":"1"}'); }).listen(0); await new Promise(r => box.once('listening', r));
Object.assign(process.env, { RESEND_API_KEY: 're_test', RESEND_API_URL: `http://127.0.0.1:${box.address().port}`, EMAIL_FROM: 'Brightolio <hi@example.com>' });
const srv = await serve(); await siteSet('email_confirm', true); process.env.NODE_ENV = 'production';
after(() => { process.env.NODE_ENV = ENV; srv.close(); box.close(); });
const user = email => one('SELECT * FROM users WHERE email = ?', email), last = (to, re) => mails.findLast(m => m.to[0] === to && re.test(m.subject));
const linkFor = async (c, email) => { assert.equal((await c('/auth/forgot', { email })).status, 200); return JSON.stringify(last(email, /Reset/)).match(/token=([\w-]+)/)[1]; };

test('a reset link sent to the first address is dead once a new sign-up changes its address', async () => {
  const c = srv.client(), mine = 'ap-one@example.com', his = 'bossperson+one@gmail.com'; await c.signup(mine); const token = await linkFor(c, mine);
  assert.equal((await c('/auth/confirm-email/email', { email: his })).status, 200);
  assert.equal((await c('/auth/reset', { token, password: NEW })).status, 400);
  assert.equal((await user(his)).email_verified, 0); assert.equal((await c('/auth/me')).body.user.role, 'user'); assert.equal((await c('/admin/summary')).status, 403);
});
test('the same when the link is saved a moment after the change', async () => {
  const c = srv.client(), mine = 'ap-two@example.com', his = 'bossperson+two@gmail.com'; await c.signup(mine); const token = await linkFor(c, mine);
  const { run } = await import('../src/core/db.js'); await run('UPDATE users SET email = ? WHERE email = ?', his, mine); // the link's row was kept
  assert.equal((await c('/auth/reset', { token, password: NEW })).status, 400); assert.equal((await user(his)).email_verified, 0);
});
test('a code sent to the first address never confirms the second one', async () => {
  const c = srv.client(), mine = 'ap-three@example.com', his = 'bossperson+three@gmail.com', u = await c.signup(mine);
  assert.equal((await c('/auth/confirm-email/email', { email: his })).status, 200); await sendCode({ id: u.id, email: mine }); // a "send again" that was still on its way
  assert.equal((await c('/auth/confirm-email', { code: last(mine, /code/).subject.match(/\d{6}/)[0] })).status, 400);
  assert.equal((await user(his)).email_verified, 0); assert.equal((await c('/admin/summary')).status, 403);
});
test('the real owner still gets in by an emailed link or code, and a link works once', async () => {
  const c = srv.client(), a = 'bossperson+link@gmail.com'; await c.signup(a); const token = await linkFor(c, a);
  const both = await Promise.all([c('/auth/reset', { token, password: NEW }), c('/auth/reset', { token, password: NEW })]); assert.deepEqual(both.map(r => r.status).sort(), [200, 400]);
  assert.equal((await c('/auth/login', { email: a, password: NEW })).status, 200); assert.equal((await c('/auth/me')).body.user.role, 'admin');
  const d = srv.client(), b = 'bossperson+code@gmail.com'; await d.signup(b); assert.equal((await d('/auth/confirm-email', { code: last(b, /code/).subject.match(/\d{6}/)[0] })).status, 200);
  assert.equal((await d('/auth/me')).body.user.role, 'admin');
});
test('saved secrets are refused with a shortened tag', () => {
  const [iv, tag, data] = encrypt({ a: 1 }).split('.'); assert.deepEqual(decrypt([iv, tag, data].join('.')), { a: 1 });
  assert.throws(() => decrypt([iv, Buffer.from(tag, 'base64').subarray(0, 4).toString('base64'), data].join('.')));
});
test('this Node.js offers the quantum-safe key exchange by itself, so the app\'s own calls to brokers use it where they can', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-')), key = path.join(dir, 'k.pem'), crt = path.join(dir, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', crt, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  const listen = async ecdhCurve => { const s = tls.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt), ecdhCurve, minVersion: 'TLSv1.3' }, x => x.on('error', () => {})); s.on('tlsClientError', () => {}); await new Promise(r => s.listen(0, r)); return s; };
  const pq = await listen(GROUP), old = await listen('X25519'), o = { ca: fs.readFileSync(crt) };
  try {
    assert.equal((await connects('localhost', pq.address().port, o)).ok, true);
    assert.equal((await connects('localhost', old.address().port, { ...o, ecdhCurve: GROUP })).ok, false, 'the check notices a site without it');
  } finally { pq.close(); old.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
