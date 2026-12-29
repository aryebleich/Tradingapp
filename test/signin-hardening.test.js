// SEC-28: a text proves a phone and never an email, 2FA can't be switched off by setting it up again, wrong passwords
// can't keep the owner out, and proving an address removes what a stranger left on the account.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
process.env.ADMIN_EMAIL = 'boss.person@gmail.com';
process.env.ENCRYPTION_KEY = 'test-only-key-0123456789-0123456789-abc';
const { serve } = await import('./client.js');
const { one, run, now } = await import('../src/core/db.js');
const { sha256, totp } = await import('../src/core/crypto.js');
const N = await import('../src/messaging/notify.js');
const ENV = process.env.NODE_ENV, H = { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' };
const user = email => one('SELECT * FROM users WHERE email = ?', email);
const jwt = c => ['e30', Buffer.from(JSON.stringify(c)).toString('base64url'), 'sig'].join('.');
let fake, srv;
before(async () => {
  fake = http.createServer((q, r) => r.end('{}')); await new Promise(r => fake.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 's', GOOGLE_TOKENINFO_URL: `http://127.0.0.1:${fake.address().port}/` });
  srv = await serve(); process.env.NODE_ENV = 'production';
});
after(() => { process.env.NODE_ENV = ENV; fake.close(); srv.close(); });
async function google(email, sub) {
  const { nonce } = await (await fetch(srv.base + '/api/auth/google-app/nonce')).json();
  const idToken = jwt({ iss: 'https://accounts.google.com', aud: 'cid', exp: Math.floor(now() / 1000) + 600, sub, email, email_verified: true, nonce });
  const r = await fetch(srv.base + '/api/auth/google-app', { method: 'POST', headers: H, body: JSON.stringify({ idToken, nonce }) });
  return { status: r.status, body: await r.json() };
}
const role = async token => (await (await fetch(srv.base + '/api/auth/me', { headers: { cookie: 'qp_sid=' + token } })).json()).user?.role;

test('a texted reset code changes the password but never proves the email, so it gives no admin access', async () => {
  const c = srv.client(), email = 'bossperson+x@gmail.com', phone = '+18455550123'; await c.signup(email);
  const code = () => run('UPDATE users SET phone = ?, phone_verified = 1, reset_hash = ?, reset_expires = ? WHERE email = ?', phone, sha256('sms:123456'), now() + 6e5, email);
  await code();
  assert.equal((await c('/auth/reset', { token: 'sms:123456', password: 'Str0ngPassword2' })).status, 400, 'a code is not a link');
  assert.equal((await c('/auth/reset', { phone, code: '123456', password: 'Str0ngPassword2' })).status, 200);
  assert.equal((await user(email)).email_verified, 0);
  assert.equal((await c('/auth/login', { email, password: 'Str0ngPassword2' })).status, 200);
  assert.equal((await c('/auth/me')).body.user.role, 'user'); assert.equal((await c('/admin/summary')).status, 403);
  await code(); for (let i = 0; i < 4; i++) await c('/auth/reset', { phone, code: '000000', password: 'Str0ngPassword2' });
  assert.equal((await c('/auth/reset', { phone, code: '123456', password: 'Str0ngPassword2' })).status, 429, 'five tries a phone');
});

test('an emailed reset link still proves the address and gives the owner admin', async () => {
  const c = srv.client(), email = 'bossperson+mail@gmail.com'; await c.signup(email);
  await run('UPDATE users SET reset_hash = ?, reset_expires = ?, reset_to = email WHERE email = ?', sha256('link-token'), now() + 6e5, email);
  assert.equal((await c('/auth/reset', { token: 'link-token', password: 'Str0ngPassword2' })).status, 200);
  await c('/auth/login', { email, password: 'Str0ngPassword2' }); assert.equal((await c('/auth/me')).body.user.role, 'admin');
});

test('setting up two-factor again does not switch it off', async () => {
  const c = srv.client(); await c.signup('tf@example.com');
  const { secret } = (await c('/auth/totp/setup', {})).body; assert.equal((await c('/auth/totp/enable', { code: totp(secret) })).status, 200);
  assert.equal((await c('/auth/totp/setup', {})).status, 409);
  const u = await user('tf@example.com'); assert.equal(u.totp_enabled, 1); assert.equal(u.totp_secret, secret);
  assert.equal((await c('/auth/totp/disable', { password: 'wrong' })).status, 401);
  assert.equal((await c('/auth/totp/disable', { password: 'Str0ngPassword' })).status, 200); assert.equal((await c('/auth/totp/setup', {})).status, 200);
});

test('wrong passwords from a stranger do not keep the owner out', async () => {
  const email = 'boss.person@gmail.com', g = await google(email, 'g-boss'); assert.equal(await role(g.body.token), 'admin');
  const c = srv.client(), id = (await user(email)).id; await c.signup('locked@example.com');
  await run('UPDATE users SET locked_until = ? WHERE id = ? OR email = ?', now() + 9e5, id, 'locked@example.com');
  const again = await google(email, 'g-boss'); assert.equal(again.status, 200); assert.equal(await role(again.body.token), 'admin', 'Google ignores the pause');
  assert.equal((await c('/auth/login', { email: 'locked@example.com', password: 'Str0ngPassword' })).status, 200, 'an address used before');
  await run("UPDATE audit_log SET ip = '203.0.113.9' WHERE user_id = (SELECT id FROM users WHERE email = 'locked@example.com')");
  await run("UPDATE users SET locked_until = ? WHERE email = 'locked@example.com'", now() + 9e5);
  assert.equal((await c('/auth/login', { email: 'locked@example.com', password: 'Str0ngPassword' })).status, 423, 'a new address waits');
});

const plant = async email => {
  const { id } = await user(email);
  await run("INSERT INTO passkeys (user_id, cred_id, public_key, created_at) VALUES (?, ?, 'k', 1)", id, 'cred-' + id);
  await run("INSERT INTO api_tokens (user_id, token_hash, name, created_at) VALUES (?, ?, 'x', 1)", id, 'tok-' + id);
  await run('UPDATE users SET phone = ?, phone_verified = 1, totp_enabled = 1, totp_secret = ? WHERE id = ?', '+1845555' + String(id).padStart(4, '0'), 'ABC', id);
  return id;
};
const left = async id => ({ keys: (await one('SELECT COUNT(*) n FROM passkeys WHERE user_id = ?', id)).n, tokens: (await one('SELECT COUNT(*) n FROM api_tokens WHERE user_id = ?', id)).n, sessions: (await one('SELECT COUNT(*) n FROM sessions WHERE user_id = ? AND mfa_pending = 0', id)).n });

test('Google proving an address removes a stranger\'s passkey, token, phone and 2FA; the owner gets admin', async () => {
  const email = 'bossperson+pre@gmail.com', thief = srv.client(); await thief.signup(email); const id = await plant(email);
  const g = await google(email, 'g-pre'); assert.equal(await role(g.body.token), 'admin');
  assert.deepEqual(await left(id), { keys: 0, tokens: 0, sessions: 1 }); const u = await user(email);
  assert.equal(u.phone, null); assert.equal(u.totp_enabled, 0); assert.equal((await thief('/auth/me')).body.user, null);
});

test('an account that is already admin keeps its passkey, phone and 2FA', async () => {
  const email = 'bossperson+own@gmail.com', c = srv.client(); await c.signup(email); const id = await plant(email);
  await run("UPDATE users SET role = 'admin' WHERE id = ?", id);
  assert.equal((await google(email, 'g-own')).body.mfaRequired, true);
  const l = await left(id); assert.equal(l.keys, 1); assert.equal(l.tokens, 1); const u = await user(email);
  assert.equal(u.role, 'admin'); assert.equal(u.totp_enabled, 1); assert.ok(u.phone);
});

test('codes never reach the live log, and security.txt says where to report', async () => {
  const log = console.log, out = []; console.log = (...a) => out.push(a.join(' '));
  try { await N.sendSms('+18455550199', 'code: 654321'); await N.sendEmail('a@example.com', 'Hi', 'token=secret1'); } finally { console.log = log; }
  assert.doesNotMatch(out.join('\n'), /654321|8455550199|secret1|a@example/); assert.equal(out.length, 2);
  const r = await fetch(srv.base + '/.well-known/security.txt'), t = await r.text(); assert.equal(r.status, 200); assert.match(t, /^Contact: https?:/m); assert.match(t, /^Expires: 20/m);
});
