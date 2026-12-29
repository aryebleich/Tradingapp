// MAIL-01: branded emails, member choices, one-click unsubscribe, delivery reports, bounces, notices, summary, news.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { one, all, run, now, audit } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import * as M from '../src/messaging/email.js';
import { emailHtml } from '../src/messaging/email-html.js';
import { sendEmail } from '../src/messaging/notify.js';

const SECRET = 'whsec_' + Buffer.from('a test signing secret 123').toString('base64');
const mails = [], heads = [], calls = []; let answers = [], restricted = false, used = null, n = 0;
const box = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c; calls.push(req.method + ' ' + req.url); const send = (s, o, h = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/webhooks')) return restricted ? send(401, { name: 'restricted_api_key' }) : req.method === 'GET' ? send(200, { data: [] }) : send(200, { id: 'wh', signing_secret: SECRET, got: b });
  if (req.url.startsWith('/suppressions')) return send(200, {});
  const a = answers.shift(); if (a) return send(a, { name: 'x' }, { 'retry-after': '0.01' }); heads.push(req.headers); const q = used == null ? {} : { 'x-resend-daily-quota': String(used) };
  if (req.url === '/emails/batch') { const l = JSON.parse(b); mails.push(...l); return send(200, { data: l.map(() => ({ id: 'e' + ++n })) }, q); }
  mails.push(JSON.parse(b)); send(200, { id: 'e' + ++n }, q);
}).listen(0); await new Promise(r => box.once('listening', r));
const srv = await serve(); after(() => { srv.close(); box.close(); });
const owner = srv.client(), ann = srv.client(), O = await owner.signup('ml-owner@example.com'), A = await ann.signup('ml-ann@example.com');
Object.assign(process.env, { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Brightolio <no-reply@brightolio.com>', RESEND_API_URL: `http://127.0.0.1:${box.address().port}`, PUBLIC_URL: 'https://app.brightolio.com' });
const wait = async f => { for (let i = 0; i < 100; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 30)); } return false; }, to = e => mails.filter(m => m.to[0] === e);
const hook = (ev, { t = Math.floor(Date.now() / 1000), secret = SECRET } = {}) => { const body = JSON.stringify(ev), id = 'msg_' + ++n, sig = crypto.createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${t}.${body}`).digest('base64'); return fetch(srv.base + '/webhooks/resend', { method: 'POST', headers: { 'Content-Type': 'application/json', 'svix-id': id, 'svix-timestamp': String(t), 'svix-signature': 'v1,wrong v1,' + sig }, body }); };

test('the branded page: escaped, one button for our own link, the code large', () => {
  const h = emailHtml({ subject: 'Hi <b>', text: 'Hello <script>\n\nChoose a new password: https://app.brightolio.com/app#/reset?token=a&b\n\nSee https://evil.example/x', code: '123456', base: 'https://app.brightolio.com' });
  assert.ok(!h.includes('<script>') && h.includes('&lt;script&gt;') && h.includes('Hi &lt;b&gt;') && h.includes('123456')); assert.match(h, /href="https:\/\/app\.brightolio\.com\/app#\/reset\?token=a&amp;b" style="display:inline-block[^>]*>Choose a new password</); assert.ok(!/display:inline-block[^>]*>[^<]*evil/.test(h));
  assert.ok(!/<img[^>]*(open|track)/i.test(h));
});
test('sending: text and page together, retried with the same key, logged without the address', async () => {
  answers = [500, 429]; await sendEmail('ml-ann@example.com', 'Brightolio: AAPL is above $300', 'AAPL is above $300', { kind: 'alerts', userId: A.id }); const m = to('ml-ann@example.com').at(-1);
  assert.ok(m.text.includes('AAPL is above') && m.html.includes('Brightolio') && m.reply_to === 'info@brightolio.com'); assert.match(m.headers['List-Unsubscribe'], /^<https:\/\/app\.brightolio\.com\/email\/off\?t=/); assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click'); assert.ok(heads.at(-1)['idempotency-key']);
  const l = await one('SELECT * FROM email_log ORDER BY at DESC, id DESC'); assert.equal(l.to_mask, 'm***@example.com'); assert.equal(l.kind, 'alerts');
  await sendEmail('ml-ann@example.com', 'Reset', 'x', { kind: 'code', userId: A.id }); assert.equal(to('ml-ann@example.com').at(-1).headers, undefined);
  answers = [403]; await assert.rejects(sendEmail('ml-ann@example.com', 'x', 'y'), /Email 403/); assert.equal((await sendEmail('p@phone.invalid', 'x', 'y')).skipped, true);
});
test('unsubscribe works without signing in, only with a signed link, and opening it changes nothing', async () => {
  const u = srv.base + '/email/off?t=' + M.offToken(A.id, 'alerts'); let r = await fetch(u); assert.equal(r.status, 200); assert.match(await r.text(), /Stop these emails/); assert.equal((await M.choices(A.id)).alerts, true);
  assert.equal((await fetch(srv.base + '/email/off?t=' + M.offToken(A.id, 'alerts').replace(String(A.id), String(O.id)), { method: 'POST' })).status, 400);
  r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }); assert.equal(r.status, 200); assert.equal((await M.choices(A.id)).alerts, false);
  assert.deepEqual(await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'alerts', userId: A.id }), { skipped: true, why: 'choice' });
  const p = (await ann('/email-choices')).body; assert.deepEqual(p.choices.map(c => c.k), ['alerts', 'reports']); assert.equal((await ann('/email-choices', { alerts: true, digest: true }, 'PUT')).body.choices[0].on, true); assert.equal((await M.choices(A.id)).digest, false); // not offered yet
  assert.equal((await srv.client()('/email-choices')).status, 401);
});
test('delivery reports: signed only, never backwards; a hard bounce stops emails except codes', async () => {
  process.env.RESEND_WEBHOOK_SECRET = SECRET; await sendEmail('ml-ann@example.com', 'x', 'y', { userId: A.id }); const id = 'e' + n, ev = (type, x = {}) => ({ type, data: { email_id: id, to: ['ml-ann@example.com'], ...x } });
  assert.equal((await hook(ev('email.delivered'), { secret: 'whsec_' + Buffer.from('some other secret 12345').toString('base64') })).status, 401); assert.equal((await hook(ev('email.delivered'), { t: 1000000000 })).status, 401);
  assert.equal((await hook(ev('email.delivered'))).status, 200); assert.equal((await one('SELECT status FROM email_log WHERE id = ?', id)).status, 'delivered'); await hook(ev('email.delivery_delayed')); assert.equal((await one('SELECT status FROM email_log WHERE id = ?', id)).status, 'delivered');
  await hook(ev('email.bounced', { bounce: { type: 'Transient', message: 'full' } })); assert.equal(await M.suppressed('ml-ann@example.com'), undefined); await hook(ev('email.bounced', { bounce: { type: 'Permanent', message: 'no such ml-ann@example.com' } })); const b = await M.suppressed('ML-Ann@example.com'); assert.equal(b.reason, 'bounced'); assert.ok(!b.note.includes('@'));
  assert.equal((await sendEmail('ml-ann@example.com', 'x', 'y', { userId: A.id })).why, 'bounced'); assert.ok((await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'code' })).id); assert.equal((await ann('/email-choices')).body.blocked, 'bounced');
  assert.equal((await ann('/email-choices/retry', {})).body.blocked, null); assert.ok(calls.some(c => c.startsWith('DELETE /suppressions/')));
});
test('sign-in and security notices stay off until the switch; a known browser is quiet', async () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', fox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/140'; assert.equal(await M.signedIn(A.id, { ip: '1.2.3.4', ua: fox }), false);
  assert.equal((await ann('/admin/email/switch', { k: 'signin', on: true }, 'PUT')).status, 403); assert.equal((await owner('/admin/email/switch', { k: 'all', on: true }, 'PUT')).body.switches.every(s => s.on), true);
  assert.equal(await M.signedIn(A.id, { ip: '1.2.3.9', ua: fox }), false); assert.equal(await M.signedIn(A.id, { ip: '1.2.3.9', ua: chrome }), true); const m = to('ml-ann@example.com').at(-1); assert.match(m.text, /Chrome on Windows/); assert.equal(m.headers, undefined);
  assert.equal(await M.signedIn(A.id, { ip: '9.9.9.9', ua: chrome }), true); assert.equal(await M.signedIn(A.id, { ip: '8.8.8.8', ua: chrome }), false); // another network, once a day
  const before = to('ml-ann@example.com').length; await audit(A.id, 'password_changed'); assert.ok(await wait(() => to('ml-ann@example.com').length > before)); assert.equal(to('ml-ann@example.com').at(-1).subject, 'Your password was changed');
});
test('receipts once per real payment; order emails follow the choice', async () => {
  const ev = { type: 'checkout.session.completed', livemode: true, data: { object: { id: 'cs_1', client_reference_id: String(A.id), metadata: { kind: 'credits', credits: '100' }, amount_total: 900, currency: 'usd', payment_status: 'paid' } } };
  assert.equal(await M.payReceipt({ ...ev, livemode: false }), false); assert.equal(await M.payReceipt(ev), true); assert.match(to('ml-ann@example.com').at(-1).subject, /^Receipt: \$9\.00/); assert.equal(await M.payReceipt(ev), false);
  await M.orderEmail(A.id, { title: 'Real-money order filled', body: 'BUY 1 AAPL at Alpaca: filled at $300.00. Not you? Open the app and lock your account.' }); assert.equal(to('ml-ann@example.com').at(-1).subject, 'Real-money order filled');
  const k = mails.length; await ann('/email-choices', { orders: false }, 'PUT'); await M.orderEmail(A.id, { title: 'x', body: 'y' }); assert.equal(mails.length, k);
});
test('the summary: only who chose it, after the close, once', async () => {
  const wed = Date.parse('2026-12-16T22:00:00Z'), gather = async (u, often) => ({ often, accounts: [{ name: 'Practice account', equity: 99000, before: 100000 }], orders: 1, coming: ['AAPL goes ex-dividend Friday ($0.26 a share)'] });
  assert.equal(await M.runDigests(wed, { gather }), 0); await ann('/email-choices', { digest: true }, 'PUT'); assert.equal(await M.runDigests(wed - 3 * 3600e3, { gather }), 0); assert.equal(await M.runDigests(Date.parse('2026-12-19T22:00:00Z'), { gather }), 0);
  assert.equal(await M.runDigests(wed, { gather }), 1); assert.equal(await M.runDigests(wed + 9e5, { gather }), 0); const m = to('ml-ann@example.com').at(-1); assert.match(m.text, /\$99,000\.00 \(down \$1,000\.00, 1\.00%\)/); assert.match(m.text, /1 order was filled today/);
  await ann('/email-choices', { often: 'weekly' }, 'PUT'); assert.equal(await M.runDigests(wed + 864e5, { gather }), 0); assert.equal(await M.runDigests(wed + 2 * 864e5, { gather }), 1);
  const real = srv.client(), R = await real.signup('ml-real@example.com'); await real('/email-choices', { digest: true }, 'PUT'); await M.runDigests(wed + 5 * 864e5); assert.match(to('ml-real@example.com').at(-1).text, /Practice account: \$100,000\.00/); assert.ok(R);
});
test('group emails: news only to confirmed members who asked, service messages to the group, each once', async () => {
  const msg = { subject: 'New this month', body: 'Calendars and a live news page are ready to try.', kind: 'news', group: 'all' }, W = (p, b, m) => owner('/admin/email/' + p, b, m); assert.equal((await W('write', msg)).status, 409);
  await siteSet('legalGates', { newsletter: { on: true } }); assert.equal((await W('write', msg)).status, 409); await W('address', { address: '1 Example Street, New York, NY 10001' }, 'PUT'); assert.equal((await W('write', msg)).status, 409); // nobody asked
  await ann('/email-choices', { news: true }, 'PUT'); assert.equal((await W('preview', msg)).body.count, 0); await run('UPDATE users SET email_verified = 1 WHERE id IN (?,?)', A.id, O.id);
  const pv = (await W('preview', msg)).body; assert.equal(pv.count, 1); assert.ok(pv.html.includes('Calendars')); assert.equal((await W('write', { ...msg, expect: 7 })).status, 409); assert.equal((await ann('/admin/email/write', { ...msg, expect: 1 })).status, 403);
  const k = mails.length; assert.equal((await W('write', { ...msg, expect: 1 })).body.list[0].status, 'sending'); assert.equal((await W('write', { ...msg, expect: 1 })).status, 409); assert.equal(await M.runNews(), 1); assert.equal(await M.runNews(), 0); assert.equal(mails.length, k + 1);
  const m = mails.at(-1); assert.deepEqual(m.to, ['ml-ann@example.com']); assert.ok(m.text.includes('1 Example Street') && m.html.includes('1 Example Street') && m.headers['List-Unsubscribe']);
  await run("INSERT INTO email_blocked (email, reason, at) VALUES ('ml-real@example.com', 'bounced', 1)"); const fix = { subject: 'Charts work again', body: 'It is fixed and you do not need to do anything.', group: 'all' }, n = (await W('preview', fix)).body.count; assert.equal(n, 2);
  const k2 = mails.length; assert.equal((await W('write', { ...fix, expect: 2 })).body.sending, 2); assert.equal(await M.runNews(undefined, { chunk: 1 }), 1); assert.equal(await M.runNews(undefined, { chunk: 1 }), 1); await M.runNews(); assert.equal(mails.length, k2 + 2); assert.equal(mails.at(-1).headers, undefined); assert.equal((await one('SELECT status FROM email_news ORDER BY id DESC')).status, 'sent');
  for (const g of ['paid', 'trial', 'free', 'recent', 'admins']) assert.equal((await W('preview', { ...fix, group: g })).status, 200, g); assert.equal((await W('preview', { ...fix, group: 'constructor' })).status, 400);
  await M.onEvent({ type: 'email.complained', data: { email_id: 'z', to: ['ml-ann@example.com'] } }); assert.equal((await M.choices(A.id)).news, false); assert.equal((await sendEmail('ml-ann@example.com', 'x', 'y', { userId: A.id })).skipped, undefined);
  assert.equal((await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'alerts', userId: A.id })).why, 'complained'); await M.unblock('ml-ann@example.com');
});
test('writing to one person, templates, the record and one member', async () => {
  const W = (p, b, m) => owner('/admin/email/' + p, b, m), msg = { to: 'ml-ann@example.com', subject: 'About your question', body: 'Hello, here is the answer you asked for.' };
  assert.equal((await W('write', msg)).body.sent, 1); assert.equal(to('ml-ann@example.com').at(-1).subject, 'About your question'); assert.equal((await one("SELECT body FROM comms WHERE direction = 'out' ORDER BY id DESC")).body, msg.body); assert.equal((await W('write', { ...msg, to: '#' + A.id })).body.sent, 1);
  assert.match((await W('write', { ...msg, to: 'ml-real@example.com' })).body.error, /came back/); assert.match((await W('write', { ...msg, body: 'On {day} we do maintenance' })).body.error, /Fill in \{day\}/); assert.match((await W('write', { ...msg, kind: 'news' })).body.error, /not asked/); assert.equal((await W('write', { ...msg, to: 'nope' })).status, 400);
  assert.equal((await W('write/test', msg)).body.to, 'ml-owner@example.com'); assert.equal((await W('templates', { name: 'Mine', subject: 'S', body: 'B' })).status, 200); const own = (await W('write')).body.templates.find(x => x.own); assert.equal(own.name, 'Mine'); await W('templates/' + own.k, null, 'DELETE'); assert.ok(!(await W('write')).body.templates.some(x => x.own));
  assert.ok((await W('log?status=delivered')).body.rows.every(r => r.status === 'delivered')); assert.ok((await W('log')).body.rows.length > 5); assert.deepEqual((await W('members?q=ml-an')).body.rows.map(r => r.id), [A.id]); assert.deepEqual((await W('members?q=%25_')).body.rows, []);
  const v = (await W('member/' + A.id)).body; assert.equal(v.email, 'ml-ann@example.com'); assert.ok(v.rows.length); const off = (await W('member/' + A.id, { k: 'alerts', on: true }, 'PUT')).body; assert.equal(off.choices.find(c => c.k === 'alerts').on, false); await ann('/email-choices', { alerts: true }, 'PUT');
  for (const p of ['write', 'log', 'members?q=ml', 'member/1']) assert.equal((await ann('/admin/email/' + p)).status, 403, p);
});
test('near the daily limit the optional emails wait and codes still go', async () => {
  used = 95; await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'code' }); assert.equal((await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'alerts', userId: A.id })).why, 'quota'); assert.ok((await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'code' })).id); used = null; await sendEmail('ml-ann@example.com', 'x', 'y', { kind: 'code' }); assert.equal(M.quotaNow(), null);
});
test('Admin: connects the reports, samples and tests, never shows a secret; an account deletion takes the traces along', async () => {
  delete process.env.RESEND_WEBHOOK_SECRET; restricted = true; const no = await owner('/admin/email/connect', {}); assert.equal(no.status, 409); assert.match(no.body.error, /only send/); restricted = false;
  const r = await owner('/admin/email/connect', {}); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.hook, true); assert.ok(!JSON.stringify(r.body).includes(SECRET) && !JSON.stringify(r.body).includes('re_test')); assert.equal((await ann('/admin/email')).status, 403);
  for (const k of r.body.samples) assert.ok((await owner('/admin/email/sample/' + k)).body.html.includes('<!doctype html>')); assert.equal((await owner('/admin/email/sample/constructor')).status, 404);
  assert.equal((await owner('/admin/email/test', { k: 'receipt' })).body.to, 'ml-owner@example.com'); assert.match(mails.at(-1).subject, /^Test: /);
  await run("INSERT INTO email_blocked (email, reason, at) VALUES ('ml-ann@example.com','complained',?)", now()); await ann('/auth/delete', { password: 'Str0ngPassword' }); assert.equal((await all('SELECT 1 FROM email_log WHERE user_id = ?', A.id)).length, 0); assert.equal(await M.suppressed('ml-ann@example.com'), undefined);
});
