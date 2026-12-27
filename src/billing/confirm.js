// PAY-01: turns the plan on when the member comes back from Stripe, without waiting for the webhook.
// The webhook (server.js, /webhooks/stripe) stays the main path: it also handles renewals, failed payments,
// cancellations and the billing history. This only asks Stripe about the member's own last checkout and
// writes the same plan the webhook would, so whichever comes first wins and the other changes nothing.
import { one, run } from '../core/db.js';
import { PLANS } from '../trading/fees.js';
import { stripeGet } from './stripe-client.js';
import { planFromPrice } from './stripesetup.js';
import { isUnpaid, startPending, pendingOf } from './bankpay.js';
import { trackPlans } from '../admin/measures.js';

// Kept on the server at checkout, so the browser never says which payment is whose.
export const rememberCheckout = (userId, sessionId) => run('UPDATE users SET checkout_session = ? WHERE id = ?', sessionId || null, userId);

const PAID = ['active', 'trialing'];
export async function confirmCheckout(userId) {
  const u = await one('SELECT id, plan, plan_status, checkout_session FROM users WHERE id = ?', userId);
  if (u.plan !== 'free' && PAID.includes(u.plan_status)) return { on: true, plan: u.plan };
  if (!u.checkout_session) return { on: false };
  const s = await stripeGet(`/checkout/sessions/${encodeURIComponent(u.checkout_session)}`, { 'expand[]': 'subscription' });
  const sub = s.subscription;
  if (s.status !== 'complete' || String(s.client_reference_id) !== String(u.id) || s.metadata?.kind !== 'subscription' || !sub?.status) return { on: false };
  if (isUnpaid(s)) { // PAY-03: paid from a bank, and the money has not arrived
    if (!['canceled', 'unpaid', 'incomplete_expired'].includes(sub.status)) await startPending(s, Object.hasOwn(PLANS, s.metadata.plan) ? s.metadata.plan : 'free');
    return { on: false, pending: !pendingOf(await one('SELECT pending_plan FROM users WHERE id = ?', userId))?.failed };
  }
  // A subscription that has ended or is paused is not switched back on from an old checkout.
  if (!PAID.includes(sub.status) || sub.pause_collection) return { on: false };
  const item = sub.items?.data?.[0], byPrice = planFromPrice(item?.price?.id, Object.keys(PLANS).filter(k => k !== 'free'));
  const plan = byPrice?.plan || (Object.hasOwn(PLANS, s.metadata.plan) ? s.metadata.plan : null);
  if (!plan || plan === 'free') return { on: false };
  const end = sub.current_period_end ?? item?.current_period_end;
  await trackPlans('id = ?', [u.id], () => run('UPDATE users SET plan = ?, plan_status = ?, plan_interval = ?, stripe_customer = ?, plan_renews = ?, trial_used = 1, pending_plan = NULL WHERE id = ?',
    plan, sub.status, byPrice?.interval || (s.metadata.interval === 'year' ? 'year' : 'month'), s.customer, end ? end * 1000 : null, u.id));
  return { on: true, plan };
}
