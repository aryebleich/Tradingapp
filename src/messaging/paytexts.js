// PAY-04: payments by text and picture message, through the Vonage number.
//   owner     a picture text when a member pays or a payment fails, to each admin's own verified phone
//   members   UPGRADE gets a one-time link to the Pro checkout; payment updates (a bank payment started, a receipt, a
//             payment that failed) go only to members who asked for them on Plans & billing or on the link's page
// Two switches in Admin, both off to begin with. STOP, the verified phone and the daily limits always apply. Each
// payment is told once, however often Stripe sends its event. No name, email or card detail is in a text or picture.
import crypto from 'node:crypto';
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { rateLimit, requireUser } from '../core/auth.js';
import { sha256 } from '../core/crypto.js';
import { publicUrl } from '../core/origin.js';
import { siteGet, siteSet } from '../admin/site.js';
import { PLANS, isPaid } from '../trading/fees.js';
import { ON_SALE } from '../billing/sale.js';
import { pendingOf } from '../billing/bankpay.js';
import { mayBuy, startCheckout, trialFor, priceOf } from '../billing/checkout.js';
import { cardPng } from './png-chart.js';

const KEY = 'payTexts', LINK_MS = 30 * 60e3, BILLING = () => `${publicUrl()}/app#/funding`;
export const ownerOn = () => siteGet(KEY, null)?.owner === true;
export const membersOn = () => siteGet(KEY, null)?.members === true;
const usd = (cents, cur = 'usd') => (String(cur || 'usd').toLowerCase() === 'usd' ? '$' : '') + (Math.round(+cents || 0) / 100).toFixed(2) + (String(cur || 'usd').toLowerCase() === 'usd' ? '' : ' ' + String(cur).toUpperCase());
const planName = p => (Object.hasOwn(PLANS, p || '') ? PLANS[p].name : 'Pro');

// ---------- UPGRADE: a one-time link ----------
/** The answer to UPGRADE. The link opens only this member's checkout, once, for 30 minutes; a newer one replaces it. */
export async function upgradeReply(user) {
  if (isPaid(user) && user.plan !== 'free') return `You already have ${planName(user.plan)}. See or change it: ${BILLING()}`;
  try { mayBuy(user); } catch (e) { return e.portal ? `Your plan needs a payment update: ${BILLING()}` : e.message; }
  const plan = ON_SALE[0], price = priceOf(plan);
  const { stripeEnabled } = await import('./notify.js');
  if (!membersOn() || !stripeEnabled() || !(price > 0) || !/^https:/.test(publicUrl())) return `See the plans and upgrade in the app: ${BILLING()}`;
  const token = crypto.randomBytes(24).toString('base64url');
  await run('DELETE FROM pay_links WHERE user_id = ? OR exp < ?', user.id, now());
  await run('INSERT INTO pay_links (hash, user_id, exp) VALUES (?,?,?)', sha256(token), user.id, now() + LINK_MS);
  const days = trialFor(user);
  return `Brightolio ${planName(plan)} is $${price.toFixed(2)} a month${days ? ` after a free ${days}-day trial` : ''}. Cancel any time. Pay by card or another way shown at checkout: ${publicUrl()}/pay/${token}\nWorks once, for 30 minutes. Don't share it.`;
}
const linkOf = t => (/^[\w-]{32}$/.test(t || '') ? one('SELECT * FROM pay_links WHERE hash = ? AND exp > ? AND used = 0', sha256(t), now()) : null);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function sheet(res, title, body, status = 200) {
  res.status(status).set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' }).type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} - Brightolio</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}main{box-sizing:border-box;width:min(420px,100%);padding:24px}h1{font-size:24px;margin:0 0 8px}label{display:flex;gap:10px;margin:16px 0}input{width:20px;height:20px;flex:none}button{width:100%;min-height:48px;border:0;border-radius:10px;background:#1d4ed8;color:#fff;font:600 16px system-ui}small{opacity:.75}</style></head><body><main>${body}</main></body></html>`);
}
const GONE = res => sheet(res, 'Link expired', `<h1>This link has expired</h1><p>It works once, for 30 minutes. Text UPGRADE again for a new one, or <a href="${esc(BILLING())}">open Plans &amp; billing</a>.</p>`, 410);
// Opening the link changes nothing (phones open links by themselves to show a preview); the button uses it up.
export async function payPage(req, res) {
  if (!rateLimit('pay:' + req.ip, 60, 3600e3)) return res.status(429).end();
  const l = await linkOf(req.params.token), u = l && await one('SELECT * FROM users WHERE id = ?', l.user_id); if (!u || !membersOn()) return GONE(res);
  const plan = ON_SALE[0], days = trialFor(u), price = `$${priceOf(plan).toFixed(2)}`;
  sheet(res, 'Upgrade', `<h1>Brightolio ${esc(planName(plan))}</h1><p>${days ? `Free for ${days} days, then <b>${price} a month</b>` : `<b>${price} a month</b>`}. Cancel any time in Plans &amp; billing.</p><form method="post"><label><input type="checkbox" name="texts" value="1"${u.pay_texts ? ' checked' : ''}><span>Text me about my payments (started, receipt, or a problem). Msg &amp; data rates may apply. Reply STOP to stop.</span></label><button>Continue to secure checkout</button></form><p><small>Stripe handles the payment. This adds the plan to the Brightolio account of the phone that got the text, so don't share the link.</small></p>`);
}
export async function payStart(req, res) {
  if (!rateLimit('pay:' + req.ip, 60, 3600e3)) return res.status(429).end();
  const l = await linkOf(req.params.token); if (!l || !membersOn()) return GONE(res);
  if (!(await run('UPDATE pay_links SET used = 1 WHERE hash = ? AND used = 0', l.hash)).changes) return GONE(res);
  const u = await one('SELECT * FROM users WHERE id = ?', l.user_id);
  try {
    const pay = await startCheckout(u, { plan: ON_SALE[0], interval: 'month', ip: req.ip, via: 'text', onPage: true });
    await setTexts(u.id, req.body?.texts === '1');
    // PAY-05: the form in this page. The page itself holds only Stripe's one-time secret for this member's own form.
    if (pay.embed) return sheet(res, 'Pay', `<h1>Brightolio ${esc(planName(ON_SALE[0]))}</h1><div id="pay" data-id="${esc(pay.embed.id)}" data-secret="${esc(pay.embed.secret)}" data-key="${esc(pay.embed.key)}"><p>Loading the secure form…</p></div><p><small>Stripe handles the payment. Brightolio never sees your card or bank details.</small></p><script type="module" src="/paylink.js"></script>`);
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).redirect(303, pay.url);
  } catch (e) {
    await run('UPDATE pay_links SET used = 0 WHERE hash = ?', l.hash); console.warn('pay link', e.name, e.status || '');
    sheet(res, 'Try again', `<h1>Checkout did not open</h1><p>${esc(e.status === 409 ? e.message : 'Please try the link again in a minute.')}</p><p><a href="${esc(BILLING())}">Open Plans &amp; billing</a></p>`, e.status === 409 ? 409 : 503);
  }
}

// ---------- payment updates ----------
export const setTexts = async (userId, on) => { const r = await run('UPDATE users SET pay_texts = ? WHERE id = ? AND COALESCE(pay_texts, 0) != ?', on ? 1 : 0, userId, on ? 1 : 0); if (r.changes) await audit(userId, 'payment_texts', on ? 'on' : 'off'); };
/** What one Stripe event says about a payment, or null. The key names the payment, so its texts go out once. */
export async function readEvent(ev) {
  const o = ev.data?.object || {}, t = ev.type, kind = o.metadata?.kind, late = t === 'checkout.session.async_payment_succeeded';
  if (/^checkout\.session\./.test(t) && ['subscription', 'credits'].includes(kind)) {
    const userId = +o.client_reference_id, id = (kind === 'subscription' && (o.invoice?.id || o.invoice)) || o.id;
    const base = { userId, id, what: kind === 'credits' ? `${(+o.metadata.credits || 0).toLocaleString('en-US')} credits` : planName(o.metadata.plan), amount: usd(o.amount_total, o.currency), first: true };
    if (!userId || !(o.amount_total > 0)) return null;
    if (t === 'checkout.session.async_payment_failed') return { ...base, state: 'failed' };
    if (t === 'checkout.session.completed' || late) return { ...base, state: o.payment_status === 'unpaid' ? 'started' : 'paid' };
    return null;
  }
  if (t !== 'invoice.paid' && t !== 'invoice.payment_failed') return null;
  const u = o.customer && await one('SELECT id, plan, pending_plan FROM users WHERE stripe_customer = ?', o.customer), p = pendingOf(u); if (!u) return null;
  const base = { userId: u.id, id: o.id, what: planName(u.plan !== 'free' ? u.plan : p?.plan), first: o.billing_reason !== 'subscription_cycle' };
  if (t === 'invoice.paid') return o.amount_paid > 0 ? { ...base, state: 'paid', amount: usd(o.amount_paid, o.currency) } : null;
  // A card refused while the member is still on Stripe's page is not news; a plan that was on, or a bank payment, is.
  return u.plan !== 'free' || p?.invoice === o.id ? { ...base, first: p?.invoice === o.id, state: 'failed', amount: usd(o.amount_due, o.currency) } : null;
}
const PIC = { started: ['Bank payment started', 'amber'], paid: ['Paid', 'green'], failed: ['Payment problem', 'red'] };
const words = x => ({
  started: `Your bank payment of ${x.amount} for ${x.what} has started. It can take up to 4 business days, and we'll text you when it clears.`,
  paid: `We received ${x.amount} for ${x.what}. Thank you! Receipts and invoices: ${BILLING()}`,
  failed: `Your payment of ${x.amount} for ${x.what} didn't go through. ${x.first ? 'Try again' : 'Check your card or bank account'}: ${BILLING()}`,
}[x.state]);
const busy = new Set();
export const idle = () => Promise.all([...busy]);
/** Called after a Stripe event was applied (server.js). Never throws, and never holds up the answer to Stripe. */
export function payNotice(ev) {
  if (!ownerOn() && !membersOn()) return;
  const p = tell(ev).catch(e => console.warn(JSON.stringify({ src: 'paytexts', event: 'failed', reason: e.vonage || e.status || e.name }))).finally(() => busy.delete(p)); busy.add(p);
}
async function tell(ev) {
  const x = await readEvent(ev); if (!x) return;
  if (!(await run('INSERT OR IGNORE INTO pay_text_log (id, user_id, at) VALUES (?,?,?)', `${x.state}:${x.id}`, x.userId, now())).changes) return;
  const V = await import('./vonage.js'); if (!V.ready()) return;
  const u = await one('SELECT id, role, pay_texts FROM users WHERE id = ?', x.userId); if (!u) return;
  const test = ev.livemode ? '' : 'Test payment, no real money. ', day = new Date(now()).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });
  const png = cardPng({ title: PIC[x.state][0], tone: PIC[x.state][1], big: x.amount, lines: [`Brightolio ${x.what}`, day, ...(test ? ['Test payment'] : [])] });
  const send = (id, body, o) => V.payText(id, `Brightolio: ${test}${body}`, png, o).catch(e => console.warn(JSON.stringify({ src: 'paytexts', event: 'send_failed', reason: e.vonage || e.status || e.name, userId: id })));
  if (membersOn() && u.pay_texts) await send(u.id, words(x) + ' Reply STOP to opt out.', { member: true });
  if (ownerOn() && x.state !== 'started') for (const a of await all("SELECT id FROM users WHERE role = 'admin' AND phone_verified = 1")) {
    await send(a.id, x.state === 'paid' ? `Member ${u.id} paid ${x.amount} for ${x.what}.` : `Member ${u.id}'s payment of ${x.amount} for ${x.what} failed. ${x.first ? 'The plan or credits were not added.' : 'Stripe has marked it unpaid.'}`, {});
  }
}

// ---------- the member's choice and Admin ----------
export const payTextsRouter = express.Router(); // mounted at /api/billing/texts
payTextsRouter.use(requireUser);
const stateOf = async u => ({ show: membersOn(), on: !!(await one('SELECT pay_texts FROM users WHERE id = ?', u.id))?.pay_texts, phone: !!(u.phone && u.phone_verified) });
payTextsRouter.get('/', async (req, res) => res.json(await stateOf(req.user)));
payTextsRouter.put('/', async (req, res) => {
  if (typeof req.body?.on !== 'boolean') return res.status(400).json({ error: 'Say on or off' });
  if (req.body.on && (!membersOn() || !req.user.phone_verified)) return res.status(409).json({ error: 'Add and verify your phone in Settings → Phone first.' });
  await setTexts(req.user.id, req.body.on); res.json(await stateOf(req.user));
});
async function card() {
  const V = await import('./vonage.js'), { stripeEnabled } = await import('./notify.js'), o = ownerOn(), m = membersOn(), n = (await one('SELECT COUNT(*) n FROM users WHERE pay_texts = 1 AND phone_verified = 1')).n;
  return { title: 'Payment texts', on: o || m,
    pills: [[o, o ? 'To you: on' : 'To you: off'], [m, m ? 'To members: on' : 'To members: off'], [V.ready(), V.ready() ? 'Vonage ready' : 'Vonage not ready'], [stripeEnabled(), stripeEnabled() ? 'Stripe connected' : 'Stripe not connected'], ...(m ? [[n > 0, `${n} ${n === 1 ? 'member' : 'members'} asked for them`]] : [])],
    about: `To you: a picture text when a member pays or a payment fails (within your ${V.PER_DAY} texts a day). To members: texting UPGRADE gets a one-time link to the Pro checkout, and members who ask for it get a picture text when a bank payment starts, a receipt when a payment arrives, and a link when one fails. STOP always works. Texts name members by number, never by email.`,
    todo: m ? '' : 'Before you turn on texts to members: your Vonage campaign must cover payment texts to members, and the Privacy and Terms pages must list payment updates among the texts members get.',
    buttons: [{ id: 'owner', label: o ? 'Turn off texts to you' : 'Turn on texts to you', method: 'PUT', path: '/admin/paytexts', body: { owner: !o } }, { id: 'members', label: m ? 'Turn off texts to members' : 'Turn on texts to members', method: 'PUT', path: '/admin/paytexts', body: { members: !m } }] };
}
export const payTextsAdmin = express.Router(); // mounted under /api/admin (signed-in admins only)
payTextsAdmin.get('/', async (req, res) => res.json(await card()));
payTextsAdmin.put('/', async (req, res) => {
  const k = ['owner', 'members'].find(x => typeof req.body?.[x] === 'boolean'); if (!k) return res.status(400).json({ error: 'Say on or off' });
  await siteSet(KEY, { ...siteGet(KEY, null), [k]: req.body[k] }); await audit(req.user.id, 'payment_texts_switch', `${k} ${req.body[k] ? 'on' : 'off'}`, req.ip); res.json(await card());
});
