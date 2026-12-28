// EMAIL-01: the emailed code at sign-up: off by default, only new password accounts, enforced on the server.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';
import { one, run, now } from '../src/core/db.js';
import { placeOrder } from '../src/trading/brokers.js';

const mails = []; let refuse = false;
const box = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; if (refuse) return res.writeHead(403).end('no'); mails.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"id":"1"}'); }).listen(0); await new Promise(r => box.once('listening', r));
const srv = await serve(); after(() => { srv.close(); box.close(); });
const owner = srv.client(), old = srv.client(), sw = on => owner('/admin/email-confirm', { on }, 'PUT');
await owner.signup('ec-owner@example.com'); await old.signup('ec-old@example.com');
const codeOf = to => mails.findLast(m => m.to[0] === to)?.subject.match(/\d{6}/)?.[0], wrong = c => String((+c + 1) % 1000000).padStart(6, '0');
const buy = c => c('/orders', { symbol: 'AAPL', side: 'buy', qty: 1 }), enter = (c, code) => c('/auth/confirm-email', { code });

test('the switch needs a working sender, tests it first, and is the owner\'s only', async () => {
  assert.match((await sw(true)).body.error, /RESEND_API_KEY/); Object.assign(process.env, { RESEND_API_KEY: 're_test', RESEND_API_URL: `http://127.0.0.1:${box.address().port}` });
  assert.match((await sw(true)).body.error, /EMAIL_FROM/); process.env.EMAIL_FROM = 'Brightolio <hi@example.com>';
  refuse = true; assert.match((await sw(true)).body.error, /Not turned on/); refuse = false; assert.equal((await owner('/admin/email-confirm')).body.on, false);
  assert.equal((await old('/admin/email-confirm', { on: true }, 'PUT')).status, 403);
  const c = srv.client(); assert.equal((await c.signup('ec-before@example.com')).confirmEmail, undefined); assert.equal((await buy(c)).status, 200);
  assert.equal((await sw(true)).body.on, true); assert.equal((await buy(old)).status, 200, 'members from before are not asked'); assert.equal((await buy(c)).status, 200);
});
test('a new member can look but not act until the code is entered', async () => {
  const c = srv.client(), to = 'ec-new@example.com', u = await c.signup(to); assert.equal(u.confirmEmail, true); assert.equal((await c('/account')).status, 200);
  for (const [p, b] of [['/orders', { symbol: 'AAPL', side: 'buy', qty: 1 }], ['/snaptrade/start', { broker: 'WEBULL' }], ['/tokens', { name: 'x' }], ['/alpaca/broker/transfers', { amount: 5 }], ['/aibots', {}], ['/Orders/', { symbol: 'AAPL', side: 'buy', qty: 1 }]]) { const r = await c(p, b); assert.equal(r.status, 403, p); assert.equal(r.body.confirmEmail, true, p); }
  assert.equal((await c('/alpaca/oauth/start')).status, 403); await assert.rejects(placeOrder(u.id, 'paper', { symbol: 'AAPL', side: 'buy', qty: 1 }, 'sms'), /Confirm your email/);
  const code = codeOf(to); assert.match((await enter(c, wrong(code))).body.error, /not right/); assert.equal((await enter(old, code)).status, 409, 'a code works only in its own account');
  assert.equal((await enter(c, ` ${code.slice(0, 3)} ${code.slice(3)} `)).status, 200); const me = (await c('/auth/me')).body.user; assert.ok(!me.confirmEmail); assert.equal(me.emailVerified, true); assert.equal((await buy(c)).status, 200); assert.deepEqual((await enter(c, code)).body.done, true);
});
test('guesses are limited, even sent together; a new code replaces the old; codes expire', async () => {
  const c = srv.client(), to = 'ec-guess@example.com', u = await c.signup(to), code = codeOf(to);
  const rs = await Promise.all(Array.from({ length: 10 }, () => enter(c, wrong(code)))); assert.equal(rs.filter(r => r.status === 400).length, 6); assert.equal(rs.filter(r => r.status === 410).length, 4); assert.equal((await enter(c, code)).status, 410, 'the right code is spent too');
  await c('/auth/confirm-email/resend', {}); const next = codeOf(to); await run('UPDATE email_codes SET expires = ? WHERE user_id = ?', now() - 1, u.id); assert.equal((await enter(c, next)).status, 410);
  for (let i = 0; i < 4; i++) assert.equal((await c('/auth/confirm-email/resend', {})).status, 200); assert.equal((await c('/auth/confirm-email/resend', {})).status, 429); assert.equal((await enter(c, codeOf(to))).status, 200);
});
test('a mistyped address can be corrected; the first address\'s code is dead', async () => {
  const c = srv.client(), a = 'ec-typo@example.con', b = 'ec-typo@example.com'; await c.signup(a); const first = codeOf(a);
  assert.equal((await c('/auth/confirm-email/email', { email: 'ec-old@example.com' })).status, 409); assert.equal((await c('/auth/confirm-email/email', { email: b })).status, 200);
  if (first !== codeOf(b)) assert.equal((await enter(c, first)).status, 400); assert.equal((await enter(c, codeOf(b))).status, 200); assert.equal((await c('/auth/me')).body.user.email, b);
  assert.equal((await c('/auth/confirm-email/email', { email: 'x@example.com' })).status, 409, 'not after confirming');
});
test('Google counts as confirmed; an email outage or the switch off never locks anyone out', async () => {
  const g = srv.client(), u = await g.signup('ec-google@example.com'); await run("UPDATE users SET google_sub = 'g-ec' WHERE id = ?", u.id); assert.equal((await buy(g)).status, 200);
  refuse = true; const c = srv.client(); assert.equal((await c.signup('ec-down@example.com')).confirmEmail, true); assert.equal((await c('/auth/confirm-email/resend', {})).status, 502); refuse = false;
  assert.equal((await c('/auth/confirm-email/resend', {})).status, 200); const k = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY; assert.equal((await buy(c)).status, 200); process.env.RESEND_API_KEY = k; assert.equal((await buy(c)).status, 403);
  await sw(false); assert.equal((await buy(c)).status, 200); assert.ok(!(await c('/auth/me')).body.user.confirmEmail); assert.equal((await one("SELECT COUNT(*) n FROM email_codes WHERE code_hash GLOB '[0-9]*' AND length(code_hash) = 6")).n, 0, 'only hashes are stored');
});
