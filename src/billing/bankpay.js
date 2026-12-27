// PAY-03: paying from a bank account (ACH). The money clears days after Checkout ends, and Stripe can call the
// subscription active before that, so the first payment of a plan is held here until it is really paid:
//   Checkout ends unpaid  → startPending: noted on the member, no plan yet
//   the money arrives     → checkout.session.async_payment_succeeded or invoice.paid turns the plan on (server.js)
//   the bank refuses      → failFirst: the subscription is cancelled (so nothing is taken later) and the member told
// A renewal is not held: the member keeps the plan while it clears, and past_due stops it if it fails.
import { one, run, now, audit } from '../core/db.js';
import { stripeGet, stripeRequest } from './stripe-client.js';

const idOf = x => (typeof x === 'string' ? x : x?.id) || null;
export const isUnpaid = session => session.payment_status === 'unpaid';
export const pendingOf = u => { try { return JSON.parse(u?.pending_plan || 'null'); } catch { return null; } };
export const pendingView = u => { const p = pendingOf(u); return p ? { state: p.failed ? 'failed' : 'processing', at: p.at } : null; };
export const clearPending = userId => run('UPDATE users SET pending_plan = NULL WHERE id = ?', userId);
const alreadyPaid = async invoice => !!(invoice && await one("SELECT id FROM ledger WHERE ref = ? AND kind = 'subscription'", invoice));

/** invoice.paid already turned this plan on. */
export const settled = async (userId, session) => !pendingOf(await one('SELECT pending_plan FROM users WHERE id = ?', userId)) && await alreadyPaid(idOf(session.invoice));

/** Checkout finished, the bank payment is on its way. A late or repeated event never reopens a settled payment. */
export async function startPending(session, plan) {
  const uid = +session.client_reference_id, sub = idOf(session.subscription), invoice = idOf(session.invoice);
  const had = pendingOf(await one('SELECT pending_plan FROM users WHERE id = ?', uid));
  if ((had && had.sub === sub) || await alreadyPaid(invoice)) return;
  await run('UPDATE users SET pending_plan = ?, stripe_customer = COALESCE(?, stripe_customer) WHERE id = ?', JSON.stringify({ plan, interval: session.metadata?.interval === 'year' ? 'year' : 'month', sub, invoice, at: now() }), idOf(session.customer), uid);
  await audit(uid, 'bank_payment_started', { plan });
}
/** The plan may be turned on only while the subscription is still alive: a member can cancel while the money is moving. */
export async function stillOn(subId) {
  if (!subId) return true;
  return ['active', 'trialing', 'past_due', 'incomplete'].includes((await stripeGet(`/subscriptions/${encodeURIComponent(subId)}`)).status);
}
/** True when a customer.subscription.* event belongs to a first payment that has not cleared, so it changes no plan. */
export async function held(sub) {
  const u = await one('SELECT id, plan, plan_status, pending_plan FROM users WHERE stripe_customer = ?', sub.customer); if (!u) return false;
  const p = pendingOf(u);
  if (p && p.sub === sub.id) { if (!p.failed && ['canceled', 'unpaid', 'incomplete_expired'].includes(sub.status)) await clearPending(u.id); return true; }
  // The subscription event can arrive before Checkout's own: without a plan yet, its first invoice must be paid.
  if (u.plan !== 'free' || sub.status !== 'active' || !idOf(sub.latest_invoice)) return false;
  return (await stripeGet(`/invoices/${encodeURIComponent(idOf(sub.latest_invoice))}`)).status !== 'paid';
}
/** The first bank payment failed. Safe to call from both of Stripe's events: the member is told once. */
export async function failFirst(userId, subId, deps = {}) {
  const u = await one('SELECT id, email, pending_plan FROM users WHERE id = ?', userId), p = pendingOf(u);
  if (!p || p.failed || (subId && p.sub !== subId)) return 'ignored';
  // Without this Stripe could try the bank again later, after the member gave up or paid another way.
  if (p.sub) try { await stripeRequest('DELETE', `/subscriptions/${encodeURIComponent(p.sub)}`); } catch (e) { if (![400, 404].includes(e.stripeStatus)) throw e; }
  const took = await run('UPDATE users SET pending_plan = ? WHERE id = ? AND pending_plan = ?', JSON.stringify({ ...p, failed: now() }), u.id, u.pending_plan);
  if (!took.changes) return 'ignored';
  await audit(u.id, 'bank_payment_failed', { plan: p.plan });
  await tell(u, "Your bank payment didn't go through", "Your bank didn't complete the payment for your Brightolio plan, so the plan was not turned on and nothing more will be taken. You can try again with a card or another bank account in Plans & billing.", deps);
  return 'failed';
}
/** A credit pack paid from a bank that the bank refused: no credits were added. */
export async function failCredits(session, deps = {}) {
  const u = await one('SELECT id, email FROM users WHERE id = ?', +session.client_reference_id); if (!u) return;
  await audit(u.id, 'credits_payment_failed', { credits: +session.metadata?.credits || null });
  await tell(u, "Your bank payment didn't go through", "Your bank didn't complete the payment for your Brightolio credits, so no credits were added. You can try again with a card or another bank account in Plans & billing.", deps);
}
async function tell(u, title, text, deps) {
  await import('../messaging/webpush.js').then(W => W.pushToUser(u.id, { title, body: text, url: '/app#/funding', kind: 'account' })).catch(() => {});
  if (deps.emailUser) await deps.emailUser(u.email, title, text).catch(() => {});
}
