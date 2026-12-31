// PAY-06: members manage their own billing inside Brightolio (Plans & billing → Manage billing): the card or bank
// account, switching plan, invoices, cancel and keep. Stripe's own portal stays as a fallback link.
//
//   GET  /                 the plan, how it is paid, what is due and the invoices
//   POST /card             a form for a new card or bank account (Stripe's fields; nothing is charged)
//   POST /card/done        makes it the one that pays the plan; the webhook does the same if the tab is closed
//   POST /switch/preview   what a switch costs now, or on the next invoice
//   POST /switch           switches, only with confirm: true; if the payment is refused nothing changes
//   POST /cancel           { on: true } ends at the end of the paid period, { on: false } keeps the plan
//   POST /pay              tries a failed payment again, only with confirm: true
//   GET  /invoice/:id      the invoice as a PDF
//
// Every Stripe object is looked up through the signed-in member's own customer, so an id from the browser can never
// reach another member's billing. Card numbers never come here: only the brand, the last four digits and the expiry.
import express from 'express';
import { one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { publicUrl } from '../core/origin.js';
import { PLANS } from '../trading/fees.js';
import { ON_SALE } from './sale.js';
import { stripeGet, stripePost, idemKey, idemWindow } from './stripe-client.js';
import { planFromPrice, priceEnv, checkPlanPrice } from './stripesetup.js';
import { shape, answer, onPageReady } from './onpage.js';
import { playPlan, PRODUCTS } from './play.js';

const bad = (m, s = 400, extra) => Object.assign(new Error(m), { status: s, ...extra });
const id = x => (typeof x === 'string' ? x : x?.id) || null;
const enc = encodeURIComponent;
const PAID = Object.keys(PLANS).filter(k => k !== 'free');
const ALIVE = ['active', 'trialing', 'past_due', 'unpaid'];
const QUOTE_MS = 15 * 60e3; // a price shown in a preview is good for this long

const sub = async u => {
  if (!u.stripe_customer) return null;
  const l = await stripeGet('/subscriptions', { customer: u.stripe_customer, status: 'all', limit: '10', 'expand[]': 'data.default_payment_method' });
  return ALIVE.map(st => (l.data || []).find(s => s.status === st)).find(Boolean) || null;
};
const need = async u => { const s = await sub(u); if (!s && await playPlan(u.id)) throw bad('You pay for this plan through Google Play. Change or cancel it there.', 409); if (!s) throw bad('You have no paid plan right now.', 409); return s; };
const endOf = s => ((s.current_period_end ?? s.items?.data?.[0]?.current_period_end) || 0) * 1000 || null;
const planOf = s => planFromPrice(s.items?.data?.[0]?.price?.id, PAID) || (Object.hasOwn(PLANS, s.metadata?.plan) ? { plan: s.metadata.plan, interval: s.items?.data?.[0]?.price?.recurring?.interval === 'year' ? 'year' : 'month' } : null);

/** Pure: how a payment method is shown. Never more than the brand, the last four digits and the expiry. */
export function methodView(p) {
  if (!p || typeof p === 'string') return null;
  if (p.card) return { kind: 'card', name: p.card.brand ? p.card.brand[0].toUpperCase() + p.card.brand.slice(1) : 'Card', last4: p.card.last4, exp: `${String(p.card.exp_month).padStart(2, '0')}/${String(p.card.exp_year).slice(-2)}`, expired: Date.UTC(p.card.exp_year, p.card.exp_month, 1) <= Date.now() };
  if (p.us_bank_account) return { kind: 'bank', name: p.us_bank_account.bank_name || 'Bank account', last4: p.us_bank_account.last4 };
  return { kind: 'other', name: p.type === 'link' ? 'Link' : 'Saved payment method' };
}
const WORD = { paid: 'Paid', open: 'To pay', void: 'Void', uncollectible: 'Not paid', draft: 'Being prepared' };
/** Pure: one invoice for the list. */
export const invoiceView = i => ({
  id: i.id, number: i.number || null, at: i.created * 1000, total: i.total / 100, currency: String(i.currency || 'usd').toUpperCase(), status: WORD[i.status] || i.status, open: i.status === 'open',
  what: String(i.lines?.data?.[0]?.description || 'Brightolio plan').slice(0, 140), pdf: !!i.invoice_pdf,
});

/** The plans this member could switch to: on sale, with a price, and not the one they have. */
export const switches = cur => ON_SALE.flatMap(plan => ['month', 'year'].filter(i => PLANS[plan][i === 'year' ? 'yearly' : 'monthly'] > 0 && process.env[priceEnv(plan, i)] && !(cur?.plan === plan && cur.interval === i))
  .map(interval => ({ plan, interval, name: PLANS[plan].name, price: PLANS[plan][interval === 'year' ? 'yearly' : 'monthly'], currency: PLANS[plan].currency || 'USD' })));

export async function overview(u) {
  const g = await playPlan(u.id); // OWN-23: paid in the Android app, so it is changed at Google
  if (g) return { customer: false, onPage: onPageReady(), invoices: [], switches: [], play: { name: PLANS[PRODUCTS[g.product]?.plan]?.name || 'Plan', interval: PRODUCTS[g.product]?.interval || 'month', until: g.expires_at, renews: g.state !== 'CANCELED' } };
  if (!u.stripe_customer) return { customer: false, onPage: onPageReady(), invoices: [], switches: [] };
  const [s, c, inv] = await Promise.all([sub(u), stripeGet(`/customers/${enc(u.stripe_customer)}`, { 'expand[]': 'invoice_settings.default_payment_method' }), stripeGet('/invoices', { customer: u.stripe_customer, limit: '24' })]);
  const cur = s && planOf(s), due = (inv.data || []).find(i => i.status === 'open' && i.amount_remaining > 0);
  return {
    customer: true, onPage: onPageReady(),
    plan: s && { name: PLANS[cur?.plan]?.name || 'Plan', key: cur?.plan || null, interval: cur?.interval || 'month', status: s.status, renews: endOf(s), ending: !!s.cancel_at_period_end, paused: !!s.pause_collection },
    method: methodView(s?.default_payment_method) || methodView(c.invoice_settings?.default_payment_method),
    due: due && s?.status !== 'active' ? { amount: due.amount_remaining / 100, currency: String(due.currency).toUpperCase() } : null,
    invoices: (inv.data || []).filter(i => i.status !== 'draft').map(invoiceView),
    switches: s && !s.cancel_at_period_end && !s.pause_collection && ['active', 'trialing'].includes(s.status) ? switches(cur) : [],
  };
}

/** Writes what Stripe says about the plan, the same way the webhook does, so the page is right at once. */
async function write(u, s) {
  const cur = planOf(s); if (!cur || !['active', 'trialing', 'past_due'].includes(s.status) || s.pause_collection) return;
  const M = await import('../admin/measures.js');
  await M.trackPlans('id = ?', [u.id], () => run('UPDATE users SET plan = ?, plan_status = ?, plan_interval = ?, plan_renews = ? WHERE id = ?', cur.plan, s.status, cur.interval, endOf(s), u.id));
}

// ---------- the card or bank account ----------
export async function startCard(u, { onPage } = {}) {
  if (!u.stripe_customer) throw bad('Choose a plan first; you add your card there.', 409);
  const s = await stripePost('/checkout/sessions', shape({
    mode: 'setup', customer: u.stripe_customer, currency: 'usd', client_reference_id: String(u.id), 'metadata[kind]': 'card',
    success_url: `${publicUrl()}/app#/billing?card={CHECKOUT_SESSION_ID}`, cancel_url: `${publicUrl()}/app#/billing`,
  }, onPage), { idempotencyKey: idemKey('card', u.id, u.stripe_customer, !!onPage && onPageReady(), idemWindow()) });
  return answer(s);
}
/** After the form: the new card pays the plan from now on. Safe to run twice (the page and the webhook both do). */
export async function applyCard(session) {
  if (session?.mode !== 'setup' || session.status !== 'complete' || session.metadata?.kind !== 'card') return false;
  const u = await one('SELECT * FROM users WHERE id = ? AND stripe_customer = ?', +session.client_reference_id, id(session.customer)); if (!u) return false;
  const si = await stripeGet(`/setup_intents/${enc(id(session.setup_intent))}`), pm = id(si.payment_method);
  if (si.status !== 'succeeded' || !pm) return false; // a bank account that still has to be verified
  await stripePost(`/customers/${enc(u.stripe_customer)}`, { 'invoice_settings[default_payment_method]': pm }, { idempotencyKey: idemKey('card-default', u.id, session.id) });
  const s = await sub(u);
  if (s) await stripePost(`/subscriptions/${enc(s.id)}`, { default_payment_method: pm }, { idempotencyKey: idemKey('card-plan', u.id, s.id, session.id) });
  return u.id;
}

// ---------- switching ----------
const pick = b => {
  const t = switches(null).find(x => x.plan === b?.plan && x.interval === b?.interval); if (!t) throw bad('Pick a plan that is on sale');
  return t;
};
const canSwitch = s => {
  if (s.cancel_at_period_end) throw bad('This plan is set to end. Keep it first, then switch.', 409);
  if (s.pause_collection) throw bad('Billing is paused. Resume it first, then switch.', 409);
  if (!['active', 'trialing'].includes(s.status)) throw bad('Your last payment did not go through. Fix that first, then switch.', 409);
};
export async function preview(u, body, t = now()) {
  const to = pick(body), s = await need(u); canSwitch(s);
  const cur = planOf(s); if (cur?.plan === to.plan && cur.interval === to.interval) throw bad('You already have this plan.', 409);
  await checkPlanPrice(to.plan, to.interval);
  const at = Math.floor(t / 1000), inv = await stripeGet('/invoices/upcoming', { customer: u.stripe_customer, subscription: s.id, 'subscription_items[0][id]': s.items.data[0].id, 'subscription_items[0][price]': process.env[priceEnv(to.plan, to.interval)], subscription_proration_behavior: 'create_prorations', subscription_proration_date: String(at) });
  // Stripe charges at once when the billing period changes (monthly to yearly). Otherwise the difference goes on the next invoice.
  const today = s.status !== 'trialing' && cur?.interval !== to.interval;
  return { ...to, at, today, amount: inv.amount_due / 100, currency: String(inv.currency || to.currency).toUpperCase(), when: today ? null : (inv.next_payment_attempt || inv.period_end) * 1000 || endOf(s), trial: s.status === 'trialing' };
}
export async function doSwitch(u, body, t = now()) {
  if (body?.confirm !== true) throw bad('Confirm the switch first');
  const to = pick(body), at = +body.at, s = await need(u); canSwitch(s);
  if (!Number.isInteger(at) || at * 1000 > t + 60e3 || t - at * 1000 > QUOTE_MS) throw bad('This price is no longer current. Look at the switch again.', 409);
  const cur = planOf(s); if (cur?.plan === to.plan && cur.interval === to.interval) throw bad('You already have this plan.', 409);
  await checkPlanPrice(to.plan, to.interval);
  const price = process.env[priceEnv(to.plan, to.interval)];
  // error_if_incomplete: when the bank refuses the payment, Stripe leaves the plan exactly as it was.
  const done = await stripePost(`/subscriptions/${enc(s.id)}`, { 'items[0][id]': s.items.data[0].id, 'items[0][price]': price, proration_behavior: 'create_prorations', proration_date: String(at), payment_behavior: 'error_if_incomplete', 'metadata[plan]': to.plan }, { idempotencyKey: idemKey('switch', u.id, s.id, price, at) });
  await write(u, done); await audit(u.id, 'plan_switched', { from: cur, to: { plan: to.plan, interval: to.interval } });
  return { ok: true };
}

// ---------- cancel, keep, pay again ----------
export async function setEnding(u, on) {
  const s = await need(u);
  if (!!s.cancel_at_period_end !== on) {
    await stripePost(`/subscriptions/${enc(s.id)}`, { cancel_at_period_end: String(on) }, { idempotencyKey: idemKey('ending', u.id, s.id, on, idemWindow(10e3)) });
    await audit(u.id, on ? 'plan_cancelled' : 'plan_kept', {});
  }
  return { ending: on, until: endOf(s) };
}
export async function payAgain(u, body) {
  if (body?.confirm !== true) throw bad('Confirm the payment first');
  const open = ((await stripeGet('/invoices', { customer: u.stripe_customer || '-', status: 'open', limit: '5' })).data || []).find(i => i.amount_remaining > 0);
  if (!u.stripe_customer || !open) throw bad('Nothing is waiting to be paid.', 409);
  // The member agreed to an amount; a different one is never charged.
  if (Math.round(+body.amount * 100) !== open.amount_remaining) throw bad('The amount changed. Look at it again before you pay.', 409);
  const i = await stripePost(`/invoices/${enc(open.id)}/pay`, {}, { idempotencyKey: idemKey('pay-again', u.id, open.id, idemWindow()) });
  await audit(u.id, 'plan_payment_retried', { paid: i.status === 'paid' });
  return { paid: i.status === 'paid' };
}

const PDF_MAX = 5e6;
const fromStripe = url => { try { const h = new URL(url); return (h.protocol === 'https:' && /(^|\.)stripe\.com$/.test(h.hostname)) || (process.env.STRIPE_API_URL && h.origin === new URL(process.env.STRIPE_API_URL).origin); } catch { return false; } };
export async function invoicePdf(u, invoiceId) {
  if (!u.stripe_customer || !/^in_\w{1,80}$/.test(invoiceId)) throw bad('Invoice not found', 404);
  const i = await stripeGet(`/invoices/${enc(invoiceId)}`).catch(e => { throw e.stripeStatus === 404 ? bad('Invoice not found', 404) : e; });
  if (id(i.customer) !== u.stripe_customer || !fromStripe(i.invoice_pdf)) throw bad('Invoice not found', 404);
  const r = await fetch(i.invoice_pdf, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  const b = r?.ok ? Buffer.from(await r.arrayBuffer()) : null;
  if (!b || b.length > PDF_MAX || b.subarray(0, 5).toString() !== '%PDF-') throw bad('The invoice could not be downloaded right now. Try again in a minute.', 502);
  return { name: `brightolio-${String(i.number || i.id).replace(/[^\w-]/g, '')}.pdf`, body: b };
}

export function manageRouter() {
  const r = express.Router(); r.use(requireUser);
  const limit = n => (req, res, next) => (rateLimit(`billing-manage:${n}:${req.user.id}`, n, 60e3) ? next() : next(bad('Too many requests; try again in a minute', 429)));
  r.get('/', limit(40), async (req, res) => res.set('Cache-Control', 'no-store').json(await overview(req.user)));
  r.post('/card', limit(10), async (req, res) => res.json(await startCard(req.user, { onPage: req.body?.onPage === true })));
  r.post('/card/done', limit(10), async (req, res) => {
    const sid = String(req.body?.id || ''); if (!/^cs_\w{1,200}$/.test(sid)) throw bad('Card form not found', 404);
    const s = await stripeGet(`/checkout/sessions/${enc(sid)}`);
    if (String(s.client_reference_id) !== String(req.user.id)) throw bad('Card form not found', 404);
    const ok = await applyCard(s); if (ok) await audit(req.user.id, 'payment_method_changed', {});
    res.json({ saved: !!ok });
  });
  r.post('/switch/preview', limit(20), async (req, res) => res.json(await preview(req.user, req.body)));
  r.post('/switch', limit(5), async (req, res) => res.json(await doSwitch(req.user, req.body)));
  r.post('/cancel', limit(10), async (req, res) => { if (typeof req.body?.on !== 'boolean') throw bad('Choose cancel or keep'); res.json(await setEnding(req.user, req.body.on)); });
  r.post('/pay', limit(5), async (req, res) => res.json(await payAgain(req.user, req.body)));
  r.get('/invoice/:id', limit(20), async (req, res) => { const f = await invoicePdf(req.user, req.params.id); res.set({ 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${f.name}"` }).type('application/pdf').send(f.body); });
  return r;
}
