// PAY-05 and PAY-06: paying and managing billing inside Brightolio. Stripe is a local stand-in; nothing real is used.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import { methodView, invoiceView } from '../src/billing/manage.js';
import { withStripe, showsForm, publishable } from '../src/billing/onpage.js';

const reqs = [], db = { cs: {}, subs: {}, inv: {}, refuse: false };
const PDF = '%PDF-1.4 test';
const stripe = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    const u = new URL(req.url, 'http://x'), q = Object.fromEntries(new URLSearchParams(b)), [, , kind, a, act] = u.pathname.split('/'), g = Object.fromEntries(u.searchParams);
    reqs.push({ m: req.method, path: u.pathname, q, g, key: req.headers['idempotency-key'] });
    const say = (o, s = 200) => { res.writeHead(o ? s : 404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o || { error: { message: 'none' } })); };
    if (u.pathname === '/pdf') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end(PDF); }
    if (kind === 'checkout' && req.method === 'POST') { const id = 'cs_' + reqs.length; db.cs[id] = { id, mode: q.mode, status: 'open', client_reference_id: q.client_reference_id, customer: q.customer, metadata: { kind: q['metadata[kind]'] }, setup_intent: 'seti_1' }; return say(q.ui_mode ? { id, client_secret: id + '_secret' } : { id, url: 'https://pay.example/x' }); }
    if (kind === 'checkout') return say(db.cs[u.pathname.split('/')[4]]);
    if (kind === 'setup_intents') return say({ id: a, status: 'succeeded', payment_method: 'pm_new' });
    if (kind === 'customers') return say({ id: a, invoice_settings: { default_payment_method: null } });
    if (kind === 'prices') return say({ id: a, unit_amount: a === 'price_y' ? 14900 : 1499, currency: 'usd' });
    if (kind === 'subscriptions' && !a) return say({ data: Object.values(db.subs).filter(s => s.customer === g.customer) });
    if (kind === 'subscriptions') { const s = db.subs[a]; if (db.refuse) return say({ error: { type: 'card_error', code: 'card_declined', message: 'raw words' } }, 402); if (q.cancel_at_period_end) s.cancel_at_period_end = q.cancel_at_period_end === 'true'; if (q['items[0][price]']) s.items.data[0].price = { id: q['items[0][price]'], recurring: { interval: 'year' } }; return say(s); }
    if (kind === 'invoices' && a === 'upcoming') return say({ amount_due: 13401, currency: 'usd', period_end: 4102444800 });
    if (kind === 'invoices' && act === 'pay') { db.inv[a].status = 'paid'; return say(db.inv[a]); }
    if (kind === 'invoices' && a) return say(db.inv[a]);
    if (kind === 'invoices') return say({ data: Object.values(db.inv).filter(i => i.customer === g.customer && (!g.status || i.status === g.status)) });
    say(null);
  });
}).listen(0); await new Promise(r => stripe.once('listening', r));
const origin = `http://127.0.0.1:${stripe.address().port}`, SECRET = 'whsec_manage';
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_API_URL: origin, STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_m', STRIPE_PRICE_PRO_YEARLY: 'price_y', STRIPE_PUBLISHABLE_KEY: 'pk_test_abc' });
await (await import('./prices-fixture.js')).seedPrices();
const srv = await serve(); after(() => { srv.close(); stripe.close(); });
await srv.client().signup('mb-owner@example.com');
const made = {}, member = (k, plan) => (made[k] ||= make(k, plan));
const make = async (k, plan = 'pro') => {
  const c = srv.client(); await c.signup(`mb-${k}@example.com`); const { id } = await one('SELECT id FROM users WHERE email = ?', `mb-${k}@example.com`), cus = 'cus_' + k;
  if (plan) {
    await run("UPDATE users SET plan = 'pro', plan_status = 'active', plan_interval = 'month', stripe_customer = ? WHERE id = ?", cus, id);
    db.subs['sub_' + k] = { id: 'sub_' + k, customer: cus, status: 'active', cancel_at_period_end: false, current_period_end: 4102444800, metadata: { plan: 'pro' }, items: { data: [{ id: 'si_' + k, price: { id: 'price_m', recurring: { interval: 'month' } } }] }, default_payment_method: { type: 'card', card: { brand: 'visa', last4: '4242', exp_month: 4, exp_year: 2099 } } };
    db.inv['in_' + k] = { id: 'in_' + k, customer: cus, number: 'B-1', created: 1700000000, total: 1499, amount_remaining: 0, currency: 'usd', status: 'paid', invoice_pdf: origin + '/pdf', lines: { data: [{ description: 'Pro' }] } };
  }
  return { c, id, cus, sub: db.subs['sub_' + k], inv: db.inv['in_' + k] };
};
const last = f => reqs.filter(f).at(-1);

test('a plan and a credit pack open in the page when a public key is set, and Stripe\'s page opens otherwise', async () => {
  const { c } = await member('buy', null);
  const r = await c('/billing/checkout', { plan: 'pro', onPage: true });
  assert.equal(r.status, 200); assert.equal(r.body.embed.key, 'pk_test_abc'); assert.match(r.body.embed.secret, /_secret$/); assert.equal(r.body.url, undefined);
  const q = last(x => x.path === '/v1/checkout/sessions').q;
  assert.equal(q.ui_mode, 'embedded'); assert.equal(q.redirect_on_completion, 'if_required'); assert.match(q.return_url, /\/app#\/funding\?plan=1$/); assert.equal(q.success_url, undefined); assert.equal(q.cancel_url, undefined);
  const p = await c('/credits/buy', { pack: 'c500', onPage: true }); assert.ok(p.body.embed, JSON.stringify(p.body));
  assert.match((await c('/billing/checkout', { plan: 'pro' })).body.url, /^https:/, 'an old page still gets the address');
  for (const k of ['', 'pk_live_abc', 'sk_test_fake']) { process.env.STRIPE_PUBLISHABLE_KEY = k; assert.equal(publishable(), null); assert.match((await c('/billing/checkout', { plan: 'pro', onPage: true })).body.url, /^https:/, k || 'none'); }
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_abc';
});
test('only the pages with the form may load Stripe', async () => {
  const csp = async p => (await fetch(srv.base + p)).headers.get('content-security-policy');
  assert.match(await csp('/app'), /script-src 'self' https:\/\/js\.stripe\.com/); assert.match(await csp('/app'), /frame-src[^;]*hooks\.stripe\.com/);
  assert.doesNotMatch(await csp('/'), /js\.stripe\.com/); assert.ok(showsForm('/app') && !showsForm('/apple') && !showsForm('/api/x')); assert.match(withStripe("img-src 'self' data:"), /\*\.stripe\.com.* data:/);
});
test('Manage billing shows the plan, the card and the invoices, and nothing for a visitor', async () => {
  assert.equal((await srv.client()('/billing/manage')).status, 401);
  const { c } = await member('see'), b = (await c('/billing/manage')).body;
  assert.equal(b.plan.name, 'Pro'); assert.equal(b.plan.renews, 4102444800000); assert.deepEqual([b.method.name, b.method.last4, b.method.exp], ['Visa', '4242', '04/99']);
  assert.equal(b.invoices[0].total, 14.99); assert.deepEqual(b.switches.map(s => s.interval), ['year']);
  assert.doesNotMatch(JSON.stringify(b), /cus_|sub_|pm_/, 'no Stripe ids of the account in the page');
  const free = await member('free', null); assert.equal((await free.c('/billing/manage')).body.customer, false); assert.equal((await free.c('/billing/manage/cancel', { on: true })).status, 409);
});
test('a new card pays the plan, only for the member who opened the form, and only once it is finished', async () => {
  const a = await member('card'), b = await member('other');
  const f = (await a.c('/billing/manage/card', { onPage: true })).body.embed, q = last(x => x.path === '/v1/checkout/sessions').q;
  assert.equal(q.mode, 'setup'); assert.equal(q.customer, a.cus);
  assert.equal((await a.c('/billing/manage/card/done', { id: f.id })).body.saved, false, 'not finished yet');
  db.cs[f.id].status = 'complete'; const before = reqs.length;
  assert.equal((await b.c('/billing/manage/card/done', { id: f.id })).status, 404);
  assert.ok(!reqs.slice(before).some(x => x.m === 'POST'), 'nothing was written for the other member');
  assert.equal((await a.c('/billing/manage/card/done', { id: f.id })).body.saved, true);
  assert.equal(last(x => x.path === '/v1/subscriptions/sub_card' && x.m === 'POST').q.default_payment_method, 'pm_new');
  // The tab was closed: the webhook does the same.
  const n = reqs.length, body = JSON.stringify({ id: 'evt_card', type: 'checkout.session.completed', created: 1, livemode: false, data: { object: db.cs[f.id] } }), t = Math.floor(Date.now() / 1000);
  const r = await fetch(srv.base + '/webhooks/stripe', { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}` }, body });
  assert.equal(r.status, 200); assert.ok(reqs.slice(n).some(x => x.path === '/v1/customers/cus_card' && x.m === 'POST'));
  assert.equal((await one('SELECT plan FROM users WHERE id = ?', a.id)).plan, 'pro', 'saving a card changes no plan');
});
test('a switch shows its price first, needs a yes, and a refused payment changes nothing', async () => {
  const { c, id, sub } = await member('sw'), to = { plan: 'pro', interval: 'year' };
  const q = (await c('/billing/manage/switch/preview', to)).body; assert.equal(q.today, true); assert.equal(q.amount, 134.01); assert.equal(q.price, 149);
  assert.equal((await c('/billing/manage/switch', { ...to, at: q.at })).status, 400);
  assert.equal((await c('/billing/manage/switch', { ...to, at: q.at - 3600, confirm: true })).status, 409, 'an old price');
  assert.equal((await c('/billing/manage/switch/preview', { plan: 'elite', interval: 'month' })).status, 400, 'not on sale');
  db.refuse = true; const no = await c('/billing/manage/switch', { ...to, at: q.at, confirm: true }); db.refuse = false;
  assert.equal(no.status, 402); assert.doesNotMatch(no.body.error, /raw words/); assert.equal((await one('SELECT plan_interval i FROM users WHERE id = ?', id)).i, 'month');
  assert.equal(last(x => x.path === '/v1/subscriptions/sub_sw').q.payment_behavior, 'error_if_incomplete');
  assert.equal((await c('/billing/manage/switch', { ...to, at: q.at, confirm: true })).status, 200); assert.equal((await one('SELECT plan_interval i FROM users WHERE id = ?', id)).i, 'year');
  sub.cancel_at_period_end = true; assert.equal((await c('/billing/manage/switch/preview', { plan: 'pro', interval: 'month' })).status, 409);
});
test('cancel ends the plan at the end of the paid period, and keep takes it back', async () => {
  const { c, sub, id } = await member('end');
  const r = (await c('/billing/manage/cancel', { on: true })).body; assert.deepEqual(r, { ending: true, until: 4102444800000 }); assert.equal(sub.cancel_at_period_end, true);
  assert.equal((await one('SELECT plan FROM users WHERE id = ?', id)).plan, 'pro', 'the member keeps what they paid for'); assert.equal((await c('/billing/manage')).body.switches.length, 0);
  assert.equal((await c('/billing/manage/cancel', {})).status, 400);
  await c('/billing/manage/cancel', { on: false }); assert.equal(sub.cancel_at_period_end, false);
});
test('a failed payment is tried again only with a yes and for the amount shown', async () => {
  const { c, sub, inv } = await member('due'); sub.status = 'past_due'; Object.assign(inv, { status: 'open', amount_remaining: 1499 });
  assert.equal((await c('/billing/manage')).body.due.amount, 14.99);
  assert.equal((await c('/billing/manage/pay', { amount: 14.99 })).status, 400); assert.equal((await c('/billing/manage/pay', { amount: 9, confirm: true })).status, 409); assert.equal(inv.status, 'open');
  assert.equal((await c('/billing/manage/pay', { amount: 14.99, confirm: true })).body.paid, true);
  assert.equal((await c('/billing/manage/pay', { amount: 14.99, confirm: true })).status, 409, 'nothing left to pay');
});
test('an invoice downloads for its own member only, and never from another address', async () => {
  const a = await member('pdf'), b = await member('other'), get = (who, i) => who.c(`/billing/manage/invoice/${i}`);
  assert.equal((await get(a, 'in_pdf')).status, 200); assert.equal((await get(b, 'in_pdf')).status, 404); assert.equal((await get(a, 'x..y')).status, 404);
  a.inv.invoice_pdf = 'https://stripe.com.example.net/x'; assert.equal((await get(a, 'in_pdf')).status, 404);
});
test('views: a bank account, an expired card, and an invoice', () => {
  assert.deepEqual(methodView({ us_bank_account: { bank_name: 'Test Bank', last4: '6789' } }), { kind: 'bank', name: 'Test Bank', last4: '6789' });
  assert.equal(methodView({ card: { brand: 'visa', last4: '1', exp_month: 1, exp_year: 2020 } }).expired, true); assert.equal(methodView('pm_1'), null);
  assert.equal(invoiceView({ id: 'in_1', created: 1, total: 900, currency: 'usd', status: 'open' }).status, 'To pay');
});
