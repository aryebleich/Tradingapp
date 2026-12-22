// KEYS-GOOGLE: an admin linked to Google opens Admin → Keys with a fresh Google sign-in to the same Google
// account (prompt=login, max_age=0) instead of a password; a Google-only admin must use it; another
// Google account, an old sign-in or another session is refused; with 2FA the code is still asked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';

let fake, srv, idClaims = {};
const jwt = c => ['e30', Buffer.from(JSON.stringify(c)).toString('base64url'), 'sig'].join('.');
before(async () => {
  fake = http.createServer((req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ id_token: jwt(idClaims) })); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'gcid', GOOGLE_CLIENT_SECRET: 'gsec', GOOGLE_TOKEN_URL: `http://127.0.0.1:${fake.address().port}/token` });
  srv = await serve();
});
after(() => { fake.close(); srv.close(); });
const { run } = await import('../src/core/db.js');
const { AUTH_CACHE } = await import('../src/core/auth.js');

async function admin(email, { googleOnly = true, sub = 'g-' + email } = {}) {
  const c = srv.client(); await c.signup(email);
  await run("UPDATE users SET role = 'admin', google_sub = ?, password_set = ? WHERE email = ?", sub, googleOnly ? 0 : 1, email);
  AUTH_CACHE?.clear?.();
  return c;
}
// Runs /auth/google/reauth then the callback with the claims Google would send back.
async function reauth(c, claims) {
  const r = await fetch(srv.base + '/auth/google/reauth?to=%23%2Fadmin-keys', { redirect: 'manual', headers: { cookie: c.cookie() } });
  const loc = new URL(r.headers.get('location'));
  assert.equal(loc.searchParams.get('prompt'), 'login'); assert.equal(loc.searchParams.get('max_age'), '0');
  const state = loc.searchParams.get('state'), gcookie = r.headers.getSetCookie().find(x => x.startsWith('qp_gstate=')).split(';')[0];
  idClaims = { iss: 'https://accounts.google.com', aud: 'gcid', exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, nonce: loc.searchParams.get('nonce'), auth_time: Math.floor(Date.now() / 1000), ...claims };
  const cb = await fetch(`${srv.base}/auth/google/callback?state=${encodeURIComponent(state)}&code=x`, { redirect: 'manual', headers: { cookie: `${c.cookie()}; ${gcookie}` } });
  return decodeURIComponent(cb.headers.get('location'));
}

test('a Google-only admin cannot open Keys with no proof, and opens it with a fresh Google sign-in', async () => {
  const c = await admin('gk1@example.com');
  assert.equal((await c('/admin/keys')).status, 403);
  const u = await c('/admin/server/unlock', { confirm: true });
  assert.equal(u.status, 403); assert.match(u.body.error, /Google/);
  const loc = await reauth(c, { sub: 'g-gk1@example.com', email: 'gk1@example.com' });
  assert.equal(loc, '/app#/admin-keys?unlock=ok');
  assert.equal((await c('/admin/keys')).status, 200);
});

test('another Google account or an old Google sign-in does not open it', async () => {
  const c = await admin('gk2@example.com');
  assert.match(await reauth(c, { sub: 'someone-else', email: 'x@example.com' }), /not the one linked/);
  assert.match(await reauth(c, { sub: 'g-gk2@example.com', email: 'gk2@example.com', auth_time: Math.floor(Date.now() / 1000) - 3600 }), /did not ask you to sign in again/);
  assert.equal((await c('/admin/keys')).status, 403);
});

test('an admin with a password can still use it, or Google; members cannot start a re-confirm', async () => {
  const c = await admin('gk3@example.com', { googleOnly: false });
  assert.equal((await c('/admin/server/unlock', { password: 'Str0ngPassword' })).status, 200);
  const m = srv.client(); await m.signup('gk-member@example.com');
  const r = await fetch(srv.base + '/auth/google/reauth', { redirect: 'manual', headers: { cookie: m.cookie() } });
  assert.equal(r.headers.get('location'), '/app#/dashboard');
});

test('with 2FA on, Google is followed by the authenticator code', async () => {
  const c = await admin('gk4@example.com');
  await run("UPDATE users SET totp_enabled = 1, totp_secret = 'x' WHERE email = 'gk4@example.com'"); AUTH_CACHE?.clear?.();
  assert.equal(await reauth(c, { sub: 'g-gk4@example.com', email: 'gk4@example.com' }), '/app#/admin-keys?unlock=code');
  const locked = await c('/admin/keys');
  assert.equal(locked.status, 403); assert.equal(locked.body.googleOk, true);
  assert.equal((await c('/admin/server/unlock', { google: true, code: '000000' })).status, 403);
});
