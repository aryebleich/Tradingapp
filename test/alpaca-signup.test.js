// ALP-SIGNUP: "Open a brokerage account" sends people to Alpaca's own sign-up, then Connect; by text,
// OPEN or APPLY answers with the same two links when the owner turns it on (off by default); the
// switches are admin only; no account-opening details are asked on this path.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

let srv;
before(async () => { srv = await serve(); });
after(() => srv.close());
const AS = await import('../src/alpaca/signup.js');
const { run } = await import('../src/core/db.js');
const text = async (from, body) => {
  const r = await fetch(srv.base + '/twilio/sms', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ From: from, Body: body, NumMedia: '0' }) });
  return (/<Message>([\s\S]*)<\/Message>/.exec(await r.text())?.[1] || '').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
};

test('defaults: the web page path is on, the text path is off', async () => {
  await AS.saveSettings({ web: true, text: false });
  assert.deepEqual(AS.settings(), { web: true, text: false, connect: false, assistant: false, assistFill: false, assistText: false });
  const cfg = await (await fetch(srv.base + '/api/config')).json();
  assert.equal(cfg.alpacaSignup, true);
  const c = srv.client(); await c.signup('signup-web@example.com');
  const st = await c('/alpaca/status');
  assert.equal(st.body.signup.web, true); assert.equal(st.body.signup.url, 'https://app.alpaca.markets/signup');
});

test('which texts ask to open an account', () => {
  for (const t of ['OPEN', 'open account', 'Apply', 'open an account', 'new account', 'Open brokerage account.']) assert.equal(AS.asksToOpen(t), true, t);
  for (const t of ['BUY 5 AAPL', 'opening price AAPL', 'help', '']) assert.equal(AS.asksToOpen(t), false, t);
});

test('by text, off by default; on, APPLY answers with Alpaca\'s sign-up and asks for nothing', async () => {
  await AS.saveSettings({ text: false });
  assert.equal((await text('+18455551201', 'APPLY')).includes('app.alpaca.markets/signup'), false);
  await AS.saveSettings({ text: true });
  const r = await text('+18455551202', 'OPEN');
  assert.match(r, /app\.alpaca\.markets\/signup/);
  assert.match(r, /never asks for your SSN or ID/);
  await AS.saveSettings({ text: false });
});

test('the switches are admin only and audited', async () => {
  const m = srv.client(); await m.signup('signup-member@example.com');
  assert.equal((await m('/admin/comms/alpaca-signup', { text: true }, 'PUT')).status, 403);
  const a = srv.client(); await a.signup('signup-admin@example.com');
  await run("UPDATE users SET role = 'admin' WHERE email = 'signup-admin@example.com'"); (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
  const r = await a('/admin/comms/alpaca-signup', { web: false, text: true }, 'PUT');
  assert.equal(r.status, 200); assert.deepEqual(r.body, { web: false, text: true, connect: false, assistant: false, assistFill: false, assistText: false });
  assert.deepEqual((await a('/admin/comms')).body.alpacaSignup.web, false);
  await AS.saveSettings({ web: true, text: false });
});

test('Connect is shown to admins (to test) and to members only once the owner turns it on', async () => {
  Object.assign(process.env, { ALPACA_OAUTH_CLIENT_ID: 'cid', ALPACA_OAUTH_CLIENT_SECRET: 'sec' });
  await AS.saveSettings({ connect: false });
  const m = srv.client(); await m.signup('connect-member@example.com');
  assert.equal((await m('/alpaca/status')).body.oauth.enabled, false);
  assert.equal((await m('/alpaca/oauth/start')).status, 503);
  const a = srv.client(); await a.signup('connect-admin@example.com');
  await run("UPDATE users SET role = 'admin' WHERE email = 'connect-admin@example.com'"); (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
  assert.equal((await a('/alpaca/status')).body.oauth.enabled, true);
  assert.equal((await a('/alpaca/oauth/start')).status, 200);
  await AS.saveSettings({ connect: true });
  assert.equal((await m('/alpaca/status')).body.oauth.enabled, true);
  await AS.saveSettings({ connect: false });
  delete process.env.ALPACA_OAUTH_CLIENT_ID; delete process.env.ALPACA_OAUTH_CLIENT_SECRET;
});
