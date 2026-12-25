// PAY-03: plans and credit packs paid from a bank (ACH). Stripe is a local stand-in; nothing real is used.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { all, one, run } from '../src/core/db.js';
import { failFirst } from '../src/billing/bankpay.js';
import { handleExtra } from '../src/billing/stripe-events.js';

const db = { subs: {}, invoices: {}, cs: null }, reqs = [];
const stripe = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    const [, , kind, id] = new URL(req.url, 'http://x').pathname.split('/'); reqs.push({ m: req.method, path: req.url, q: new URLSearchParams(b) });
    const o = kind === 'checkout' ? (req.method === 'POST' ? { id: 'cs_new', url: 'https://pay.example/x' } : db.cs) : kind === 'subscriptions' ? db.subs[id] : kind === 'invoices' ? db.invoices[id] : null;
    if (o && req.method === 'DELETE') o.status = 'canceled';
    res.writeHead(o ? 200 : 404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o || { error: { message: 'none' } }));
  });
}).listen(0); await new Promise(r => stripe.once('listening', r));
const SECRET = 'whsec_bank';
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_API_URL: `http://127.0.0.1:${stripe.address().port}`, STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_pro_m' });
await (await import('./prices-fixture.js')).seedPrices();
const srv = await serve(); after(() => { srv.close(); stripe.close(); });
await srv.client().signup('bank-owner@example.com');
let n = 0, clock = 1000;
const hook = async (type, object) => {
  const body = JSON.stringify({ id: 'evt_b' + ++n, type, created: ++clock, livemode: false, data: { object } }), t = Math.floor(Date.now() / 1000);
  const r = await fetch(srv.base + '/webhooks/stripe', { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}` }, body });
  assert.equal(r.status, 200, type);
};
// A member who finished Checkout with a bank account: the money has not arrived.
const buy = async (k, { started = true } = {}) => {
  const c = srv.client(); await c.signup(`bank-${k}@example.com`); const { id } = await one('SELECT id FROM users WHERE email = ?', `bank-${k}@example.com`);
  const s = { id: 'cs_' + k, customer: 'cus_' + k, client_reference_id: String(id), subscription: 'sub_' + k, invoice: 'in_' + k, amount_total: 900, payment_status: 'unpaid', metadata: { kind: 'subscription', plan: 'pro', interval: 'month' } };
  const sub = db.subs['sub_' + k] = { id: 'sub_' + k, customer: 'cus_' + k, status: 'active', latest_invoice: 'in_' + k, metadata: { plan: 'pro' }, items: { data: [{ price: { id: 'price_pro_m' }, current_period_end: 4102444800 }] } };
  db.invoices['in_' + k] = { id: 'in_' + k, status: 'open' };
  if (started) await hook('checkout.session.completed', s);
  return { c, id, s, sub, inv: { id: 'in_' + k, customer: 'cus_' + k, amount_paid: 900, lines: { data: [{ period: { end: 4102444800 } }] } }, me: async () => (await c('/auth/me')).body.user };
};
const ledger = ref => all('SELECT * FROM ledger WHERE ref = ?', ref);

test('Pro waits for the money, even when Stripe already calls the subscription active, and then turns on once', async () => {
  for (const [k, order] of [['a', ['invoice', 'session']], ['b', ['session', 'invoice']]]) {
    const x = await buy(k);
    await hook('customer.subscription.created', x.sub); await hook('customer.subscription.updated', x.sub);
    let me = await x.me(); assert.equal(me.plan, 'free'); assert.equal(me.pendingPlan.state, 'processing'); assert.equal((await ledger('in_' + k)).length, 0);
    const again = await x.c('/billing/checkout', { plan: 'pro' }); assert.equal(again.status, 409); assert.match(again.body.error, /don't pay again/);
    for (const o of order) await (o === 'invoice' ? hook('invoice.paid', x.inv) : hook('checkout.session.async_payment_succeeded', { ...x.s, payment_status: 'paid' }));
    me = await x.me(); assert.equal(me.plan, 'pro'); assert.equal(me.planStatus, 'active'); assert.equal(me.pendingPlan, null); assert.equal(me.planRenews, 4102444800000);
    assert.equal((await ledger('in_' + k)).length, 1, 'one line in the billing history');
    await hook('checkout.session.completed', x.s); assert.equal((await x.me()).pendingPlan, null, 'a late event does not reopen it');
  }
});
test('the subscription event arriving before Checkout\'s own gives nothing either', async () => {
  const x = await buy('early', { started: false }); await run("UPDATE users SET stripe_customer = 'cus_early' WHERE id = ?", x.id);
  await hook('customer.subscription.created', x.sub); assert.equal((await x.me()).plan, 'free');
  db.invoices.in_early.status = 'paid'; await hook('customer.subscription.updated', x.sub); assert.equal((await x.me()).plan, 'pro');
});
test('a refused bank payment: no plan, the subscription is cancelled, the member is told once and can try again', async () => {
  const x = await buy('f'), mail = [], deps = { emailUser: async (to, subject, text) => mail.push({ to, subject, text }) };
  assert.equal(await handleExtra({ type: 'invoice.payment_failed', data: { object: { id: 'in_f', customer: 'cus_f' } } }, deps), 'failed');
  assert.equal(await failFirst(x.id, 'sub_f', deps), 'ignored'); await hook('checkout.session.async_payment_failed', x.s); await hook('customer.subscription.deleted', x.sub);
  assert.equal(mail.length, 1); assert.match(mail[0].text, /was not turned on/); assert.doesNotMatch(mail[0].text, /charge your card/);
  assert.equal(reqs.filter(r => r.m === 'DELETE' && r.path.endsWith('/subscriptions/sub_f')).length, 1);
  const me = await x.me(); assert.equal(me.plan, 'free'); assert.equal(me.pendingPlan.state, 'failed'); assert.equal((await x.c('/billing/checkout', { plan: 'pro' })).status, 200);
  await hook('checkout.session.completed', { ...x.s, id: 'cs_f2', subscription: 'sub_f2', invoice: 'in_f2', payment_status: 'paid' }); assert.equal((await x.me()).plan, 'pro'); assert.equal((await x.me()).pendingPlan, null, 'then a card works at once');
});
test('cancelled while the money was moving: no plan that nobody would ever end', async () => {
  const x = await buy('c'); x.sub.status = 'canceled'; await hook('customer.subscription.deleted', x.sub); assert.equal((await x.me()).pendingPlan, null);
  await hook('checkout.session.async_payment_succeeded', { ...x.s, payment_status: 'paid' }); assert.equal((await x.me()).plan, 'free'); assert.equal((await ledger('in_c')).length, 1);
});
test('back from Stripe: a bank payment says it is on its way, and turns on when paid', async () => {
  const x = await buy('r', { started: false }); await run("UPDATE users SET checkout_session = 'cs_r' WHERE id = ?", x.id);
  db.cs = { ...x.s, status: 'complete', subscription: x.sub }; assert.deepEqual((await x.c('/billing/confirm', {})).body, { on: false, pending: true }); assert.equal((await x.me()).plan, 'free');
  db.cs.payment_status = 'paid'; assert.equal((await x.c('/billing/confirm', {})).body.on, true); assert.equal((await x.me()).pendingPlan, null);
});
test('credit packs: added once when the bank payment succeeds, never when it fails', async () => {
  const x = await buy('k', { started: false }), s = { id: 'cs_cred', client_reference_id: String(x.id), payment_status: 'unpaid', metadata: { kind: 'credits', credits: '500' } }, got = () => ledgerCredits(x.id);
  await hook('checkout.session.completed', s); assert.equal(await got(), 0);
  await hook('checkout.session.async_payment_succeeded', { ...s, payment_status: 'paid' }); await hook('checkout.session.async_payment_succeeded', { ...s, payment_status: 'paid' }); assert.equal(await got(), 500);
  await hook('checkout.session.async_payment_failed', { ...s, id: 'cs_cred2' }); assert.equal(await got(), 500); assert.ok(await one("SELECT id FROM audit_log WHERE user_id = ? AND event = 'credits_payment_failed'", x.id));
});
test('a failed renewal fits cards and banks; Checkout names no payment method, so Stripe\'s own switch decides', async () => {
  const x = await buy('w'); await hook('invoice.paid', x.inv); const mail = [];
  await handleExtra({ type: 'invoice.payment_failed', data: { object: { id: 'in_w2', customer: 'cus_w', next_payment_attempt: 1 } } }, { emailUser: async (to, subject, text) => mail.push(subject + ' ' + text) });
  assert.match(mail[0], /card or bank account/); assert.match(mail[0], /again automatically/); assert.equal((await x.me()).planStatus, 'past_due');
  const N = await import('../src/messaging/notify.js'); reqs.length = 0;
  await N.checkoutSubscription({ plan: 'pro', email: 'x@example.com', userId: 1, baseUrl: 'https://x.example' }); await N.checkoutCredits({ pack: { id: 'p', credits: 500, price: 5 }, email: 'x@example.com', userId: 1, baseUrl: 'https://x.example' });
  assert.equal(reqs.length, 2); for (const r of reqs) assert.ok(![...r.q.keys()].some(k => /payment_method/.test(k)));
});
async function ledgerCredits(id) { return (await all('SELECT * FROM credit_ledger WHERE user_id = ?', id)).filter(r => r.kind === 'purchase').reduce((s, r) => s + (r.amount ?? r.credits ?? r.delta), 0); }
