// OWN-23: plans bought in the Android app through Google Play (docs/PLAY_BILLING.md). The website keeps Stripe.
//   GET  /api/billing/play/config   what the app may sell: off unless Admin → Security → Legal gates → "Google Play payments"
//   POST /api/billing/play/verify   asks Google about a purchase, turns the plan on and acknowledges it
//   POST /webhooks/google-play      Google's real-time notifications (Pub/Sub push, src/billing/playpush.js): a signed hint to look now
// The app never says what was bought: the product, the state, the end date and whose purchase it is all come from Google. A
// purchase that is not acknowledged within three days is refunded by Google, so one we refuse costs the member nothing.
// Renewals and endings are read from Google by a job (runPlay). A notification only makes that reading happen at once; nothing
// written in it changes a plan. The free trial is for new customers: a member whose trial is used (on the website or here) gets none.
import crypto from 'node:crypto';
import express from 'express';
import { all, one, run, audit, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt, sha256 } from '../core/crypto.js';
import { secret } from '../core/keystore.js';
import { serviceAccount, signInBody, GOOGLE_TOKEN, PLAY_SCOPE } from '../core/google-key.js';
import { legalGate } from '../core/legal-gates.js';
import { PLANS, TRIAL_DAYS } from '../trading/fees.js';
import { trackPlans } from '../admin/measures.js';
import { ON_SALE } from './sale.js';
import { amountOf } from './prices.js';

export const PACKAGE = 'com.brightolio.app', KEY = 'PLAY_SERVICE_ACCOUNT_KEY';
const HOUR = 3600e3, DAY = 24 * HOUR;
const API = () => process.env.PLAY_API_URL || 'https://androidpublisher.googleapis.com', TOKEN_URL = () => process.env.PLAY_TOKEN_URL || GOOGLE_TOKEN;
const bad = (m, status = 400) => Object.assign(new Error(m), { status }), enc = encodeURIComponent;

/** The Play product ids (pro_month, pro_year), their base plan in Play Console and what each one is. Prices are Google's; one without a price in Admin → Prices is not offered. */
export const PRODUCTS = Object.fromEntries(ON_SALE.flatMap(plan => ['month', 'year'].map(interval => [`${plan}_${interval}`, { plan, interval, basePlan: interval + 'ly' }])));
const offered = () => Object.entries(PRODUCTS).filter(([, p]) => amountOf(`plan:${p.plan}:${p.interval}`) > 0).map(([id, p]) => ({ id, ...p, name: PLANS[p.plan].name }));

// ---------- signing in to Google ----------
/** The service account from its key file, or null. Nothing of it is ever put in an answer or a log. */
export const account = (raw = secret(KEY)) => serviceAccount(raw);
let session = null;
async function bearer() {
  const a = account(); if (!a) throw Object.assign(new Error('no Play service account'), { down: true });
  if (session?.email === a.email && session.until > now()) return session.token;
  const r = await fetch(TOKEN_URL(), { method: 'POST', signal: AbortSignal.timeout(10e3), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: signInBody(a, PLAY_SCOPE) }), d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw Object.assign(new Error(`Google refused the Play sign-in (${r.status})`), { down: true });
  session = { email: a.email, token: d.access_token, until: now() + Math.max(60, (d.expires_in || 3600) - 300) * 1000 };
  return session.token;
}
async function google(method, path, body, area = 'purchases/') {
  let r; const t = await bearer().catch(e => { throw Object.assign(e, { down: true }); });
  try { r = await fetch(`${API()}/androidpublisher/v3/applications/${PACKAGE}/${area}${path}`, { method, redirect: 'error', signal: AbortSignal.timeout(10e3), headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
  catch { throw Object.assign(new Error('Google Play did not answer'), { down: true }); }
  if (r.status === 401) session = null;
  if (!r.ok) throw Object.assign(new Error(`Google Play answered ${r.status}`), { http: r.status, down: ![400, 404, 410].includes(r.status) }); // the token is in the address, so neither is repeated
  return r.json().catch(() => ({}));
}
const read = token => google('GET', `subscriptionsv2/tokens/${enc(token)}`);

// ---------- what a purchase means ----------
/** Pure: { on, state, ended, product, plan, interval, until, acked, account, linked } from Google's answer. */
export function meaning(p, t = now()) {
  const items = (p?.lineItems || []).filter(i => Object.hasOwn(PRODUCTS, i.productId)).map(i => ({ id: i.productId, base: i.offerDetails?.basePlanId || null, trial: i.offerPhase ? !!i.offerPhase.freeTrial : !!i.offerDetails?.offerId, until: Date.parse(i.expiryTime) || 0 })).sort((a, b) => b.until - a.until), i = items[0], state = String(p?.subscriptionState || '').replace('SUBSCRIPTION_STATE_', '');
  return { on: !!i && ['ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED'].includes(state) && i.until > t, state, ended: ['EXPIRED', 'PENDING_PURCHASE_CANCELED'].includes(state) || (state === 'CANCELED' && !!i && i.until <= t),
    product: i?.id || null, base: i?.base || null, trial: !!i?.trial, ...(i ? { plan: PRODUCTS[i.id].plan, interval: PRODUCTS[i.id].interval } : { plan: null, interval: null }), until: i?.until || null, renews: state !== 'CANCELED',
    acked: p?.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', account: p?.externalAccountIdentifiers?.obfuscatedExternalAccountId || null, linked: p?.linkedPurchaseToken || null };
}
/** This member's own opaque id at Google: random, so it says nothing about them. */
export async function accountFor(userId) {
  await run('INSERT INTO play_accounts (user_id, account) VALUES (?,?) ON CONFLICT DO NOTHING', userId, crypto.randomUUID());
  return (await one('SELECT account FROM play_accounts WHERE user_id = ?', userId)).account;
}
export const playPlan = userId => one('SELECT product, expires_at, state FROM play_subs WHERE user_id = ? AND active = 1 ORDER BY expires_at DESC', userId);
/** A plan paid on the website right now. Such a member is never sold a second one. */
const paysHere = async u => !!u.stripe_customer && u.plan !== 'free' && ['active', 'trialing', 'past_due', 'paused'].includes(u.plan_status) && !await playPlan(u.id);
const available = user => !!account() && (user?.role === 'admin' || legalGate('playBilling')); // admins can try a test purchase first

async function apply(row, m, t = now()) {
  const active = m.on ? 1 : 0;
  await run('UPDATE play_subs SET product = COALESCE(?, product), state = ?, active = ?, expires_at = COALESCE(?, expires_at), ended = ?, next_at = ?, checked_at = ? WHERE hash = ?', m.product, m.state, active, m.until, m.ended ? 1 : 0, m.on ? Math.min(m.until + 5 * 60e3, t + DAY) : t + DAY, t, row.hash);
  if (m.on) await trackPlans('id = ?', [row.user_id], () => run("UPDATE users SET plan = ?, plan_status = 'active', plan_interval = ?, plan_renews = ?, trial_used = 1 WHERE id = ?", m.plan, m.interval, m.until, row.user_id), 'play');
  else if (row.active) await turnOff(row.user_id);
}
// The plan ends only when no other Play purchase of the member still pays for it.
async function turnOff(userId) { if (!await playPlan(userId)) await trackPlans('id = ?', [userId], () => run("UPDATE users SET plan = 'free', plan_status = 'canceled', plan_renews = NULL WHERE id = ?", userId), 'play'); }
async function acknowledge(row, token, product) {
  await google('POST', `subscriptions/${enc(product)}/tokens/${enc(token)}:acknowledge`, {}); await run('UPDATE play_subs SET acked = 1 WHERE hash = ?', row.hash);
}

/** knowsTrial: the app says it leaves the trial out for a product with trial 0 (?trial=1, from Android 4.48). An older app always
 *  shows Google's trial, so a member whose trial is used is sent to the website there instead of being offered a second one. */
export async function config(user, { knowsTrial = false } = {}) {
  const off = { on: false, account: '', products: [] }, u = await one('SELECT * FROM users WHERE id = ?', user.id); if (!available(user) || await paysHere(u) || (u.trial_used && !knowsTrial && user.role !== 'admin' && !await playPlan(u.id))) return off;
  const products = offered().map(p => ({ ...p, trial: u.trial_used ? 0 : TRIAL_DAYS })); return products.length ? { on: true, account: await accountFor(user.id), products } : off;
}
export async function verify(user, { productId, purchaseToken } = {}, ip) {
  if (!Object.hasOwn(PRODUCTS, String(productId))) throw bad('Unknown plan');
  if (typeof purchaseToken !== 'string' || !/^[\w.~:-]{20,2000}$/.test(purchaseToken)) throw bad('This purchase can\'t be read. Open Plans in the app again.');
  const hash = sha256(purchaseToken); let row = await one('SELECT * FROM play_subs WHERE hash = ?', hash);
  if (row && row.user_id !== user.id) throw bad('This purchase belongs to another Brightolio account.', 403);
  if (!row && !available(user)) throw bad('Google Play payments are not available right now. Google refunds this purchase by itself within a few days.', 403);
  let p; try { p = await read(purchaseToken); } catch (e) { throw e.down ? bad('Google Play did not answer. Your purchase is safe; open Plans again in a few minutes.', 503) : bad('Google Play does not know this purchase.', 400); }
  const m = meaning(p);
  if (!m.account || m.account !== await accountFor(user.id)) throw bad('This purchase belongs to another Brightolio account.', 403);
  if (!(p.lineItems || []).some(i => i.productId === productId)) throw bad('This purchase is for another plan.');
  if (m.base && m.base !== PRODUCTS[m.product].basePlan) throw bad('This purchase is for another plan.');
  if (m.state === 'PENDING') throw bad('Google Play is still waiting for the payment. Your plan turns on when it arrives.', 409);
  if (!m.on) throw bad('This purchase has ended.', 409);
  if (!row) {
    // Not acknowledged on purpose: Google then gives the money back.
    const u = await one('SELECT * FROM users WHERE id = ?', user.id);
    if (m.trial && u.trial_used && !(p.testPurchase && user.role === 'admin') && !(m.linked && await one('SELECT 1 FROM play_subs WHERE hash = ? AND user_id = ?', sha256(m.linked), user.id))) throw Object.assign(bad('You already had your free trial, so this one was not started and nothing was charged. Google ends it by itself within a few days. You can still choose the plan without a trial on the website.', 409), { trialUsed: true });
    if (await paysHere(u)) throw bad('You already pay for a plan on the website, so this purchase was not used. Google refunds it by itself within a few days.', 409);
    await run('INSERT INTO play_subs (hash, user_id, token, product, state, active, acked, expires_at, next_at, checked_at, created_at) VALUES (?,?,?,?,?,0,?,?,?,?,?) ON CONFLICT DO NOTHING', hash, user.id, encrypt(purchaseToken), m.product, m.state, m.acked ? 1 : 0, m.until, now(), now(), now());
    row = await one('SELECT * FROM play_subs WHERE hash = ?', hash); await audit(user.id, 'play_plan_started', { product: m.product, test: !!p.testPurchase }, ip);
  }
  if (m.linked) await run('UPDATE play_subs SET active = 0, ended = 1 WHERE hash = ? AND user_id = ?', sha256(m.linked), user.id); // this one replaces it
  await apply(row, m);
  if (!m.acked) await acknowledge(row, purchaseToken, m.product).catch(() => {}); // the job tries again
  return { plan: m.plan };
}
/** Reads one purchase from Google and applies it. */
async function readRow(r, t) {
  const token = tryDecrypt(r.token, 'Play purchase'), late = async ended => { await run('UPDATE play_subs SET active = 0, ended = ? WHERE hash = ?', ended, r.hash); if (r.active) await turnOff(r.user_id); };
  try {
    if (!token) throw Object.assign(new Error('unreadable'), { down: true });
    const m = meaning(await read(token), t); await apply(r, m, t); if (m.on && !m.acked) await acknowledge(r, token, m.product); else if (m.acked && !r.acked) await run('UPDATE play_subs SET acked = 1 WHERE hash = ?', r.hash); return true;
  } catch (e) { if ([404, 410].includes(e.http)) await late(1); else if (r.active && r.expires_at + 7 * DAY < t) await late(0); return false; }
}
/** A notification named this purchase: look at once. false when it is not one of ours (yet); the app or the job brings it later. */
export async function lookNow(purchaseToken, t = now()) {
  const r = await one('SELECT * FROM play_subs WHERE hash = ?', sha256(String(purchaseToken))); if (!r) return false;
  if (!await readRow(r, t)) await run('UPDATE play_subs SET next_at = MIN(next_at, ?) WHERE hash = ? AND ended = 0', t, r.hash); // Google did not answer: the job tries again
  return true;
}
/** Every 15 minutes: reads what is due from Google. A plan stays on through an outage, for at most a week past its end. */
export async function runPlay(t = now()) {
  let n = 0;
  for (const r of await all('SELECT * FROM play_subs WHERE ended = 0 AND (next_at <= ? OR (acked = 0 AND checked_at <= ?)) ORDER BY next_at LIMIT 200', t, t - 15 * 60e3)) {
    if (!(await run('UPDATE play_subs SET next_at = ?, checked_at = ? WHERE hash = ? AND next_at = ? AND checked_at = ?', t + HOUR, t, r.hash, r.next_at, r.checked_at)).changes) continue; // the other server process has it
    if (await readRow(r, t)) n++;
  }
  return n;
}
/** A deleted account stops being charged. Best effort: Google also lets the member cancel it. */
export async function stopFor(userId) {
  for (const r of await all('SELECT token, product FROM play_subs WHERE user_id = ? AND ended = 0', userId)) { const t = tryDecrypt(r.token, 'Play purchase'); if (t) await google('POST', `subscriptions/${enc(r.product)}/tokens/${enc(t)}:cancel`).catch(() => {}); }
}
/** Admin → Security → "Check Google Play": what the switch needs, each looked at now. Changes nothing and buys nothing. ok: true, false,
 *  or null for something only the owner can finish. Google's own words and the key are never repeated. */
export async function playCheck() {
  const steps = [], add = (name, ok, text) => { steps.push({ name, ok, text }); return ok; }, usd = x => '$' + x.toFixed(2), ids = Object.keys(PRODUCTS);
  const want = Object.fromEntries(ids.map(id => [id, amountOf(`plan:${PRODUCTS[id].plan}:${PRODUCTS[id].interval}`)])), none = ids.filter(id => !(want[id] > 0));
  add('Prices', !none.length, none.length ? `No price saved in Admin → Prices for ${none.join(' and ')}. A plan without a price is not sold in the app.` : ids.map(id => `${id} ${usd(want[id])}`).join(', ') + '.');
  let signedIn = false;
  if (!account()) add('Google key', false, `${KEY} is not saved in Admin → Keys, or is not a service account key file.`);
  else { session = null; try { await bearer(); signedIn = add('Google key', true, 'Google accepts the key.'); } catch { add('Google key', false, 'Google refused the key or did not answer. Make a new key file for the service account and save it again.'); } }
  if (signedIn) {
    // A made-up purchase: Google says "no such purchase" only to an account that may read purchases.
    try { await read('brightolio-check-' + crypto.randomUUID()); add('Reading purchases', false, 'Google gave an unexpected answer. Try again.'); }
    catch (e) { const ok = [400, 404, 410].includes(e.http); add('Reading purchases', ok, ok ? 'The service account may read purchases.' : [401, 403].includes(e.http) ? 'The service account may not read purchases yet. In Play Console → Users and permissions give it "View financial data" and "Manage orders and subscriptions". A new permission can take a day.' : 'Google did not answer. Try again in a few minutes.'); }
    try {
      const subs = (await google('GET', 'subscriptions', null, '')).subscriptions || [], wrong = [];
      for (const id of ids) {
        const b = subs.find(s => s.productId === id)?.basePlans?.find(x => x.basePlanId === PRODUCTS[id].basePlan); if (!b) { wrong.push(`${id} with the base plan ${PRODUCTS[id].basePlan} is missing`); continue; }
        if (b.state !== 'ACTIVE') wrong.push(`${id} is not active`);
        const p = b.regionalConfigs?.find(r => r.regionCode === 'US')?.price, at = p ? +(p.units || 0) + (p.nanos || 0) / 1e9 : null;
        if (at == null) wrong.push(`${id} has no US price`); else if (want[id] > 0 && Math.abs(at - want[id]) > 0.001) wrong.push(`${id} costs ${usd(at)} in Google Play and ${usd(want[id])} here`);
      }
      add('Products in Google Play', !wrong.length, wrong.length ? wrong.join('; ') + '.' : 'Both products are active, at the same prices as here.');
    } catch { add('Products in Google Play', false, 'The products could not be read from Google.'); }
  }
  const v = await one("SELECT v FROM site_settings WHERE k = 'playPush'"), push = v ? JSON.parse(v.v) : null;
  add('Notifications from Google', push ? true : null, push ? `The last one arrived ${new Date(push.at).toISOString().slice(0, 16).replace('T', ' ')} UTC${push.test ? ' (the test notification)' : ''}.` : 'None since this check was added. In Play Console → Monetization setup press "Send test notification", then check again.');
  const n = (await one('SELECT COUNT(*) n FROM play_subs WHERE acked = 1')).n;
  add('A purchase, start to end', n ? true : null, n ? 'A purchase was checked with Google and turned a plan on.' : 'Not tried yet. Buy a plan in the Android app with your admin account, which must also be a license tester in Play Console, so nothing is charged.');
  return { steps, ready: steps.every(s => s.ok === true) };
}
export const _reset = () => { session = null; };

export const playRouter = (() => { // mounted under /api/billing/play
  const r = express.Router(); r.use(requireUser);
  r.get('/config', async (req, res) => { if (!rateLimit('playcfg:' + req.user.id, 120, 10 * 60e3)) throw bad('Too many requests. Wait a few minutes.', 429); res.json(await config(req.user, { knowsTrial: req.query.trial === '1' })); });
  r.post('/verify', async (req, res) => { if (!rateLimit('playver:' + req.user.id, 30, HOUR)) throw bad('Too many tries. Wait a little.', 429); res.json(await verify(req.user, req.body || {}, req.ip)); });
  return r;
})();
