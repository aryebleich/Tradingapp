// One way to start a plan checkout, for the Plans & billing page and the UPGRADE link by text (PAY-04).
import { audit } from '../core/db.js';
import { publicUrl } from '../core/origin.js';
import { PLANS, TRIAL_DAYS } from '../trading/fees.js';
import { ON_SALE } from './sale.js';
import { trialDaysFor } from './revenue.js';
import { pendingView } from './bankpay.js';
import { answer } from './onpage.js';
import { playPlan } from './play.js';

const fail = (m, status, extra) => Object.assign(new Error(m), { ...(status ? { status } : {}), ...extra });
export const trialFor = u => (u.trial_used ? 0 : trialDaysFor(u, TRIAL_DAYS));
export const priceOf = (plan, interval = 'month') => PLANS[plan]?.[interval === 'year' ? 'yearly' : 'monthly'] || 0;
/** Throws, in the member's words, when this member should not start a new checkout. */
export function mayBuy(u) {
  // A member who already pays changes plan in the billing portal (one subscription, prorated). A second
  // checkout would start a second subscription next to the first, and both would be charged.
  if (u.plan !== 'free' && u.stripe_customer && ['active', 'trialing', 'past_due'].includes(u.plan_status)) throw fail('You already have a plan. Change it in Manage billing, so you are never charged twice.', 409, { portal: true });
  if (pendingView(u)?.state === 'processing') throw fail("Your bank payment is on its way. Your plan turns on when it clears; please don't pay again.", 409);
}
/** { embed } for the form in the page (onPage, PAY-05), or { url } for Stripe's own page. */
export async function startCheckout(u, { plan, interval, ip, via, onPage } = {}) {
  if (!ON_SALE.includes(plan)) throw fail('Pick a paid plan');
  if (await playPlan(u.id)) throw fail('You already pay for your plan through Google Play. Change or cancel it there first, so you are never charged twice.', 409);
  mayBuy(u);
  const N = await import('../messaging/notify.js');
  if (!N.stripeEnabled()) throw fail('Payments are not configured (STRIPE_SECRET_KEY)');
  const every = interval === 'year' ? 'year' : 'month';
  await (await import('./stripesetup.js')).checkPlanPrice(plan, every);
  const s = await N.checkoutSubscription({ plan, interval: every, trialDays: trialFor(u), email: u.email, customer: u.stripe_customer || undefined, userId: u.id, baseUrl: publicUrl(), onPage });
  await (await import('./confirm.js')).rememberCheckout(u.id, s.id);
  await audit(u.id, 'checkout_started', { plan, interval: every, ...(via ? { via } : {}) }, ip);
  return answer(s);
}
