// Native "Continue with Google" in the Android app: a signed nonce, Google's tokeninfo check, then the
// same account rules as the web flow (link by verified email, or a new account), and a session token.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';

let fake, base, close, accept = true;
const jwt = c => ['e30', Buffer.from(JSON.stringify(c)).toString('base64url'), 'sig'].join('.');
before(async () => {
  fake = http.createServer((req, res) => { res.statusCode = accept ? 200 : 400; res.end('{}'); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'web-cid', GOOGLE_CLIENT_SECRET: 'csecret', GOOGLE_TOKENINFO_URL: `http://127.0.0.1:${fake.address().port}/tokeninfo` });
  ({ base, close } = await serve());
});
after(() => { fake.close(); close(); });

const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' };
const post = body => fetch(base + '/api/auth/google-app', { method: 'POST', headers: H, body: JSON.stringify(body) });
const nonce = async () => (await (await fetch(base + '/api/auth/google-app/nonce')).json());

test('android: Google sign-in in the app makes a session, with a nonce this server signed', async () => {
  const n = await nonce();
  assert.equal(n.clientId, 'web-cid'); assert.ok(n.nonce);
  const claims = { iss: 'https://accounts.google.com', aud: 'web-cid', exp: Math.floor(Date.now() / 1000) + 600, sub: 'g-1', email: 'Native@Example.com', email_verified: true, nonce: n.nonce };
  const r = await post({ idToken: jwt(claims), nonce: n.nonce });
  const b = await r.json();
  assert.equal(r.status, 200, JSON.stringify(b));
  assert.equal(b.user.email, 'native@example.com'); assert.ok(b.token);
  const me = await (await fetch(base + '/api/auth/me', { headers: { cookie: 'qp_sid=' + b.token } })).json();
  assert.equal(me.user.email, 'native@example.com');
});

test('android: Google sign-in refuses a made-up nonce, another app\'s token and a token Google rejects', async () => {
  const n = await nonce();
  const good = { iss: 'https://accounts.google.com', aud: 'web-cid', exp: Math.floor(Date.now() / 1000) + 600, sub: 'g-2', email: 'two@example.com', email_verified: true, nonce: n.nonce };
  assert.equal((await post({ idToken: jwt({ ...good, nonce: 'abc.def' }), nonce: 'abc.def' })).status, 400);
  assert.equal((await post({ idToken: jwt({ ...good, aud: 'other' }), nonce: n.nonce })).status, 401);
  const other = await nonce();
  assert.equal((await post({ idToken: jwt(good), nonce: other.nonce })).status, 401, 'the token must carry the nonce sent');
  accept = false;
  assert.equal((await post({ idToken: jwt(good), nonce: n.nonce })).status, 401);
  accept = true;
});
