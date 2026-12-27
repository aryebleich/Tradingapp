// PAY-04: payments by text and picture. Vonage and Stripe are local stand-ins; nothing real is sent.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { all, one, run } from '../src/core/db.js';

const sent = [], stripeReqs = []; let refuse = null;
const fake = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c; const say = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.url.startsWith('/v1/messages')) { const m = JSON.parse(b), r = refuse?.(m); if (r) return say(r, {}); sent.push(m); return say(202, { message_uuid: 'uuid-' + sent.length }); }
  stripeReqs.push({ m: req.method, path: req.url, q: new URLSearchParams(b) });
  if (req.url.startsWith('/v1/checkout/sessions')) return stripeReqs.fail ? say(500, {}) : say(200, { id: 'cs_t', url: 'https://checkout.stripe.example/pay' });
  if (req.url.startsWith('/v1/subscriptions/')) return say(200, { status: 'active' });
  say(404, { error: {} });
}).listen(0); await new Promise(r => fake.once('listening', r));
const url = `http://127.0.0.1:${fake.address().port}`, SECRET = 'whsec_pt';
Object.assign(process.env, { PUBLIC_URL: 'https://pay.example', STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_API_URL: url, STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_pro_m', VONAGE_API_URL: url, VONAGE_API_KEY: 'abcd1234', VONAGE_API_SECRET: 'TESTsecretTEST16', VONAGE_FROM_NUMBER: '+18455550199' });
await (await import('./prices-fixture.js')).seedPrices();
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(), member = srv.client(); await admin.signup('pt-owner@example.com'); await member.signup('pt-member@example.com');
const PT = await import('../src/messaging/paytexts.js'), { memberReply } = await import('../src/messaging/member-text.js'), L = await import('../src/messaging/textline.js');
const get = e => one('SELECT * FROM users WHERE email = ?', e), M = (await get('pt-member@example.com')).id, A = (await get('pt-owner@example.com')).id;
await run("UPDATE users SET phone = '+18455550100', phone_verified = 1 WHERE id = ?", A); await run("UPDATE users SET phone = '+18455550101', phone_verified = 1 WHERE id = ?", M);
let n = 0; const mk = (type, object) => ({ id: 'evt_pt' + ++n, type, created: 1000 + n, livemode: false, data: { object } });
const hook = async e => {
  sent.length = 0; const body = JSON.stringify(e), t = Math.floor(Date.now() / 1000);
  assert.equal((await fetch(srv.base + '/webhooks/stripe', { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}` }, body })).status, 200);
  await PT.idle(); return sent.map(m => ({ to: m.to, pic: m.message_type === 'image', words: m.image?.caption || m.text }));
};
const session = (k, more = {}) => ({ id: 'cs_' + k, customer: 'cus_m', client_reference_id: String(M), subscription: 'sub_' + k, invoice: 'in_' + k, amount_total: 900, currency: 'usd', payment_status: 'unpaid', metadata: { kind: 'subscription', plan: 'pro', interval: 'month' }, ...more });
const page = (path, method = 'GET', body) => fetch(srv.base + path, { method, redirect: 'manual', headers: body !== undefined ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}, body });
const upgrade = async () => memberReply(await get('pt-member@example.com'), 'upgrade'), pathOf = t => new URL(t.match(/https:\/\/\S+\/pay\/\S+/)[0]).pathname;
const SW = b => admin('/admin/paytexts', b, 'PUT');

test('off to begin with: no texts, no link, nothing for members to see; only an admin has the switch', async () => {
  assert.deepEqual(await hook(mk('checkout.session.completed', session('off', { metadata: { kind: 'credits', credits: '100' } }))), []);
  assert.match(await upgrade(), /in the app: https:\/\/pay\.example\/app#\/funding$/); assert.equal((await member('/billing/texts')).body.show, false); assert.equal((await member('/billing/texts', { on: true }, 'PUT')).status, 409);
  assert.equal((await member('/admin/paytexts')).status, 403); assert.equal((await member('/admin/paytexts', { members: true }, 'PUT')).status, 403); assert.equal((await SW({ owner: 'yes' })).status, 400);
  const c = (await admin('/admin/paytexts')).body; assert.equal(c.on, false); assert.match(c.todo, /campaign must cover/);
});
test('UPGRADE: a link for this member, used once, by the button and not by a preview; it costs no credit', async () => {
  await SW({ members: true }); await run('DELETE FROM credit_state WHERE user_id = ?', M); const spent = (await all("SELECT id FROM credit_ledger WHERE user_id = ? AND delta < 0", M)).length;
  const first = await upgrade(), text = await upgrade(); assert.match(text, /\$\d+\.\d\d a month after a free \d+-day trial\. Cancel any time/); assert.equal((await all("SELECT id FROM credit_ledger WHERE user_id = ? AND delta < 0", M)).length, spent);
  assert.equal((await page(pathOf(first))).status, 410, 'a newer link replaces the older one');
  const p = pathOf(text), token = p.split('/').pop(); assert.ok(!(await one('SELECT hash FROM pay_links')).hash.includes(token), 'only a hash is kept');
  for (let i = 0; i < 2; i++) { const r = await page(p); assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /no-store/); const h = await r.text(); assert.match(h, /a month/); assert.doesNotMatch(h, /pt-member|845|checked/); }
  assert.equal(stripeReqs.length, 0);
  stripeReqs.fail = true; assert.equal((await page(p, 'POST', '')).status, 503); stripeReqs.fail = false; stripeReqs.length = 0;
  const go = await page(p, 'POST', 'texts=1'); assert.equal(go.status, 303); assert.equal(go.headers.get('location'), 'https://checkout.stripe.example/pay');
  assert.equal(stripeReqs.filter(r => r.path === '/v1/checkout/sessions').at(-1).q.get('client_reference_id'), String(M)); assert.equal((await member('/billing/texts')).body.on, true);
  assert.equal((await page(p, 'POST', '')).status, 410); assert.equal((await page(p)).status, 410); assert.equal((await page('/pay/' + 'a'.repeat(32))).status, 410);
  const q = pathOf(await upgrade()); await run('UPDATE pay_links SET exp = 1'); assert.equal((await page(q)).status, 410, 'expired');
});
test('a bank payment by text and picture: started, then a receipt, once each; the owner hears of the payment', async () => {
  await SW({ owner: true });
  let t = await hook(mk('checkout.session.completed', session('a'))); assert.equal(t.length, 1); assert.deepEqual([t[0].to, t[0].pic], ['18455550101', true]); assert.match(t[0].words, /Test payment, no real money.*bank payment of \$9\.00 for Pro has started.*Reply STOP/s);
  assert.match(await upgrade(), /on its way/);
  t = await hook(mk('invoice.paid', { id: 'in_a', customer: 'cus_m', amount_paid: 900, currency: 'usd', lines: { data: [{ period: { end: 4102444800 } }] } }));
  assert.deepEqual(t.map(x => x.to).sort(), ['18455550100', '18455550101']); assert.match(t.find(x => x.to.endsWith('101')).words, /We received \$9\.00 for Pro/);
  const own = t.find(x => x.to.endsWith('100')).words; assert.match(own, new RegExp(`Member ${M} paid \\$9\\.00 for Pro`)); assert.doesNotMatch(own, /pt-member|example\.com|5550101/);
  assert.deepEqual(await hook(mk('checkout.session.async_payment_succeeded', session('a', { payment_status: 'paid' }))), [], 'the same payment is not told twice');
  assert.match(await upgrade(), /already have Pro/);
});
test('a failed renewal: the member gets the link, the owner an alert, once per invoice', async () => {
  const f = { id: 'in_r', customer: 'cus_m', amount_due: 900, currency: 'usd', billing_reason: 'subscription_cycle' };
  const t = await hook(mk('invoice.payment_failed', f)); assert.equal(t.filter(x => x.pic).length, 2); assert.match(t.find(x => x.pic && x.to.endsWith('101')).words, /didn't go through\. Check your card or bank account: https:\/\/pay\.example\/app#\/funding/);
  assert.equal((await hook(mk('invoice.payment_failed', f))).filter(x => x.pic).length, 0);
});
test('credit packs, STOP, members who did not ask, a phone without pictures, and the daily limit', async () => {
  const buy = (k, st) => mk('checkout.session.completed', { ...session(k), metadata: { kind: 'credits', credits: '500' }, invoice: null, payment_status: st }); await SW({ owner: false });
  assert.match((await hook(buy('c1', 'paid')))[0].words, /500 credits/);
  refuse = m => m.channel === 'mms' && 422; assert.deepEqual((await hook(buy('c2', 'paid'))).map(x => x.pic), [false]); refuse = null;
  await L.setOptOut('+18455550101', true); assert.deepEqual(await hook(buy('c3', 'paid')), []); await L.setOptOut('+18455550101', false);
  await member('/billing/texts', { on: false }, 'PUT'); assert.deepEqual(await hook(buy('c4', 'paid')), []); assert.equal((await member('/billing/texts', { on: true }, 'PUT')).body.on, true);
  await run('UPDATE vonage_sent SET n = 6 WHERE user_id = ?', M); assert.deepEqual(await hook(buy('c5', 'paid')), []);
});
