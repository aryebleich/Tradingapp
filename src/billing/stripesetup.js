// Finishes the Stripe setup from the secret key alone (Admin → Money & fees → Stripe):
//   prices   a product per paid plan with a monthly and a yearly price (found again by lookup key,
//            so pressing the button twice changes nothing; a new plan price moves the key over)
//   webhook  an endpoint at <site>/webhooks/stripe for the events the server handles; its signing
//            secret is saved as STRIPE_WEBHOOK_SECRET (Stripe shows it only when it is created)
//   portal   a customer billing portal (change card, switch plan, invoices, cancel) when the
//            account has none yet
// Returns the settings to save (price ids, webhook secret, portal id) and a plain report.
import { PLANS } from '../trading/fees.js';
import { ON_SALE } from './sale.js';
import { publishable } from './onpage.js';
import { stripeVersion, keyMode as clientKeyMode, DEFAULT_STRIPE_VERSION, assertKeyAllowed } from './stripe-client.js';

const API = () => (process.env.STRIPE_API_URL || 'https://api.stripe.com').replace(/\/$/, '');
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'invoice.paid', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'payment_intent.succeeded', 'payment_intent.payment_failed', 'charge.refunded', 'charge.dispute.created', 'invoice.payment_failed', 'checkout.session.expired'];
// The pinned API version is set in src/billing/stripe-client.js (STRIPE_API_VERSION overrides the default).
export const STRIPE_VERSION = stripeVersion();
export { DEFAULT_STRIPE_VERSION };
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });

// Stripe's form encoding, nested: { a: { b: [1, 2] } } → a[b][0]=1&a[b][1]=2
export function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (typeof v === 'object') form(Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [i, x])) : v, key, out);
    else out.append(key, String(v));
  }
  return out;
}
export async function stripeApi(method, path, params) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw bad('Add STRIPE_SECRET_KEY first');
  try { assertKeyAllowed(key); } catch (e) { throw bad(e.detail || e.message, 400); }
  const q = method === 'GET' && params ? '?' + form(params) : '';
  const r = await fetch(API() + '/v1' + path + q, { method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': STRIPE_VERSION }, body: method === 'GET' ? undefined : form(params || {}), signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw bad(`Stripe: ${d.error?.message || r.status}`, r.status === 401 ? 400 : 502);
  return d;
}
export const keyMode = clientKeyMode;
const lookupKey = (plan, interval) => `brightfolio_${plan}_${interval}`;
export const priceEnv = (plan, interval) => `STRIPE_PRICE_${plan.toUpperCase()}${interval === 'year' ? '_YEARLY' : ''}`;
// The plan and billing period a Stripe price belongs to (STRIPE_PRICE_<PLAN>[_YEARLY]), or null.
// A plan switched in the customer portal changes the subscription's price, not its metadata.
export function planFromPrice(priceId, plans) {
  if (!priceId) return null;
  for (const plan of plans) for (const interval of ['month', 'year']) if (process.env[priceEnv(plan, interval)] === priceId) return { plan, interval };
  return null;
}

// The Stripe prices needed: one for each price the owner entered for a plan on sale (no yearly price, no yearly id).
const onSale = () => ON_SALE.flatMap(plan => [['month', PLANS[plan].monthly], ['year', PLANS[plan].yearly]].filter(([, a]) => a > 0).map(([i]) => priceEnv(plan, i)));
async function ensurePrices() {
  const report = [], changes = {};
  const products = (await stripeApi('GET', '/products', { active: true, limit: 100 })).data || [];
  for (const plan of ON_SALE) {
    const p = PLANS[plan];
    let prod = products.find(x => x.metadata?.brightfolio_plan === plan);
    if (!prod) { prod = await stripeApi('POST', '/products', { name: `Brightolio ${p.name}`, description: p.tagline, metadata: { brightfolio_plan: plan } }); report.push(`Created the product "Brightolio ${p.name}"`); }
    else if (prod.name !== `Brightolio ${p.name}`) await stripeApi('POST', `/products/${prod.id}`, { name: `Brightolio ${p.name}` });
    for (const [interval, amount] of [['month', p.monthly], ['year', p.yearly]]) {
      // A price the owner hasn't entered in Admin → Prices yet: nothing to create.
      if (!(amount > 0)) { report.push(`${p.name} ${interval === 'year' ? 'yearly' : 'monthly'}: no price in Admin → Prices yet`); continue; }
      const cur = String(p.currency || 'USD').toLowerCase();
      const lk = lookupKey(plan, interval), cents = Math.round(amount * 100);
      const found = ((await stripeApi('GET', '/prices', { lookup_keys: [lk], active: true, limit: 1 })).data || [])[0];
      let price = found;
      if (!found || found.unit_amount !== cents || found.currency !== cur || found.product !== prod.id) {
        price = await stripeApi('POST', '/prices', { product: prod.id, currency: cur, unit_amount: cents, recurring: { interval }, lookup_key: lk, transfer_lookup_key: true, nickname: `${p.name} ${interval === 'year' ? 'yearly' : 'monthly'}`, metadata: { brightfolio_plan: plan } });
        if (found) await stripeApi('POST', `/prices/${found.id}`, { active: false });
        report.push(`${found ? 'Updated' : 'Created'} the ${p.name} ${interval === 'year' ? 'yearly' : 'monthly'} price: ${amount} ${cur.toUpperCase()}`);
      }
      if (process.env[priceEnv(plan, interval)] !== price.id) changes[priceEnv(plan, interval)] = price.id;
    }
  }
  if (!report.some(r => /^(Created|Updated)/.test(r))) report.push('Plan prices already match the site');
  return { changes, report };
}

async function ensureWebhook(siteUrl, savedId) {
  const url = `${siteUrl}/webhooks/stripe`;
  if (!/^https:\/\//.test(url)) throw bad(`Stripe can only send events to an https address; set PUBLIC_URL to your site's address (now ${siteUrl})`);
  const all = ((await stripeApi('GET', '/webhook_endpoints', { limit: 100 })).data || []).filter(w => w.url === url);
  const ours = all.find(w => w.id === savedId);
  if (ours && process.env.STRIPE_WEBHOOK_SECRET) {
    const missing = WEBHOOK_EVENTS.filter(e => !ours.enabled_events?.includes(e) && !ours.enabled_events?.includes('*'));
    if (missing.length || ours.status !== 'enabled') await stripeApi('POST', `/webhook_endpoints/${ours.id}`, { enabled_events: WEBHOOK_EVENTS, disabled: false });
    return { changes: {}, id: ours.id, report: [missing.length || ours.status !== 'enabled' ? 'Updated the webhook\'s events' : `Webhook already set up: ${url}`] };
  }
  // Stripe shows a signing secret only once, when the endpoint is made: make a fresh one, then
  // remove any older endpoints for this same address (their secrets are unknown here).
  // Pinned API version: events arrive in the shape the webhook handler reads (e.g. a subscription's
  // current_period_end, which later versions moved onto its items).
  const w = await stripeApi('POST', '/webhook_endpoints', { url, enabled_events: WEBHOOK_EVENTS, api_version: STRIPE_VERSION, description: 'Brightolio: plans, credits and deposits' });
  for (const old of all) await stripeApi('DELETE', `/webhook_endpoints/${old.id}`).catch(() => {});
  return { changes: { STRIPE_WEBHOOK_SECRET: w.secret }, id: w.id, report: [`Created the webhook ${url}${all.length ? ` (replaced ${all.length} older one${all.length > 1 ? 's' : ''} for the same address)` : ''}`] };
}

async function ensurePortal(priceIds, siteUrl) {
  const list = ((await stripeApi('GET', '/billing_portal/configurations', { active: true, limit: 10 })).data || []);
  const mine = list.find(c => c.metadata?.brightfolio === '1');
  const products = {};
  for (const [k, id] of Object.entries(priceIds)) { const plan = k.replace('STRIPE_PRICE_', '').replace('_YEARLY', '').toLowerCase(); (products[plan] ||= []).push(id); }
  const prodIds = await Promise.all(Object.entries(products).map(async ([, prices]) => ({ product: (await stripeApi('GET', `/prices/${prices[0]}`)).product, prices })));
  const body = {
    business_profile: { headline: 'Manage your Brightolio plan', privacy_policy_url: `${siteUrl}/privacy.html`, terms_of_service_url: `${siteUrl}/terms.html` },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address'] }, invoice_history: { enabled: true }, payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end', cancellation_reason: { enabled: true, options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'] } },
      subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'create_prorations', products: prodIds },
    },
    default_return_url: `${siteUrl}/app#/funding`, metadata: { brightfolio: '1' },
  };
  if (!/^https:\/\//.test(siteUrl)) { delete body.business_profile.privacy_policy_url; delete body.business_profile.terms_of_service_url; delete body.default_return_url; }
  const c = mine ? await stripeApi('POST', `/billing_portal/configurations/${mine.id}`, body) : await stripeApi('POST', '/billing_portal/configurations', body);
  return { changes: process.env.STRIPE_PORTAL_CONFIG === c.id ? {} : { STRIPE_PORTAL_CONFIG: c.id }, report: [mine ? 'Billing portal kept up to date (change card, switch plan, invoices, cancel)' : 'Created the billing portal (change card, switch plan, invoices, cancel)'] };
}

// Everything at once. siteUrl: the public https address; savedWebhookId: from an earlier run.
export async function setupStripe({ siteUrl, savedWebhookId }) {
  const acct = await stripeApi('GET', '/account');
  const prices = await ensurePrices();
  const allPrices = Object.fromEntries(ON_SALE.flatMap(plan => ['month', 'year'].map(i => [priceEnv(plan, i), prices.changes[priceEnv(plan, i)] || process.env[priceEnv(plan, i)]])).filter(([k, id]) => id && onSale().includes(k)));
  const hook = await ensureWebhook(siteUrl, savedWebhookId);
  const portal = await ensurePortal(allPrices, siteUrl);
  return {
    mode: keyMode(), account: { id: acct.id, name: acct.settings?.dashboard?.display_name || acct.business_profile?.name || null, chargesEnabled: acct.charges_enabled !== false, detailsSubmitted: acct.details_submitted !== false },
    webhookId: hook.id, changes: { ...prices.changes, ...hook.changes, ...portal.changes }, report: [...prices.report, ...hook.report, ...portal.report],
  };
}

// What is set and what is missing, for the admin card.
export async function stripeStatus({ siteUrl, lastEvent, savedWebhookId }) {
  const base = { keySet: !!process.env.STRIPE_SECRET_KEY, mode: keyMode(), siteUrl, webhookUrl: `${siteUrl}/webhooks/stripe`, webhookSecret: !!process.env.STRIPE_WEBHOOK_SECRET, events: WEBHOOK_EVENTS, lastEvent: lastEvent || null,
    prices: Object.fromEntries(onSale().map(k => [k, !!process.env[k]])), portal: !!process.env.STRIPE_PORTAL_CONFIG, onPage: !!publishable() };
  if (!base.keySet) return { ...base, ready: false };
  let account = null, webhook = null, error = null;
  try {
    const a = await stripeApi('GET', '/account');
    account = { id: a.id, name: a.settings?.dashboard?.display_name || a.business_profile?.name || null, chargesEnabled: a.charges_enabled !== false, detailsSubmitted: a.details_submitted !== false };
    if (savedWebhookId) { const w = await stripeApi('GET', `/webhook_endpoints/${savedWebhookId}`).catch(() => null); webhook = w ? { status: w.status, url: w.url, missingEvents: w.enabled_events?.includes('*') ? [] : WEBHOOK_EVENTS.filter(e => !w.enabled_events?.includes(e)) } : { missing: true }; }
    // Pointing at another address (for example an old one) means events never reach this site.
    if (webhook?.url && webhook.url !== base.webhookUrl) webhook.wrongUrl = true;
  } catch (e) { error = e.message; }
  const ready = !error && base.webhookSecret && Object.values(base.prices).length > 0 && Object.values(base.prices).every(Boolean) && !!account?.chargesEnabled && !webhook?.missing && !webhook?.wrongUrl && !webhook?.missingEvents?.length && webhook?.status !== 'disabled';
  return { ...base, account, webhook, error, ready };
}

// Checkout never charges a price other than the one shown (DECISIONS.md MP-3). The saved Stripe price
// (STRIPE_PRICE_<PLAN>[_YEARLY]) is read once every 10 minutes and compared with PLANS; after a price
// change, checkout waits until the owner runs Admin → Money & fees → Stripe → Finish setup again.
const priceSeen = new Map();
export async function checkPlanPrice(plan, interval, plans = PLANS) {
  const amount = interval === 'year' ? plans[plan]?.yearly : plans[plan]?.monthly;
  if (!(amount > 0)) throw Object.assign(new Error('This plan has no price yet. Nothing was charged.'), { status: 409, priceMismatch: true });
  const want = Math.round(amount * 100), cur = String(plans[plan]?.currency || 'USD').toLowerCase();
  const id = process.env[priceEnv(plan, interval)]; if (!id) return { ok: true, unchecked: true };
  let hit = priceSeen.get(id);
  if (!hit || Date.now() - hit.at > 600e3) {
    // Stripe unreachable: checkout itself reports that in plain words; the check runs again next time.
    let p; try { p = await stripeApi('GET', `/prices/${encodeURIComponent(id)}`); } catch { return { ok: true, unchecked: true }; }
    hit = { at: Date.now(), cents: p.unit_amount, currency: p.currency }; priceSeen.set(id, hit);
  }
  if (hit.cents !== want || hit.currency !== cur) throw Object.assign(new Error('This plan\'s price was just updated and checkout is paused until the new price is set up. Nothing was charged; please try again later.'), { status: 409, priceMismatch: true });
  return { ok: true };
}
export const _resetPriceCheck = () => priceSeen.clear();
