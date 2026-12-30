// PAY-05: paying inside Brightolio. Stripe's own payment form opens in the page (embedded Checkout), so card
// numbers, bank details and the bank's 3D Secure step stay in Stripe's frames and never reach this server.
//
// It needs one public key next to the secret one: STRIPE_PUBLISHABLE_KEY (pk_live_ or pk_test_, the same mode as
// STRIPE_SECRET_KEY). Without it, or with the wrong mode, checkout opens Stripe's page as before, so nobody is stuck.
// The live-payments switch still decides (stripe-client.js): a live secret key is refused while it is off.
//
// Reference: https://docs.stripe.com/checkout/embedded/quickstart and https://docs.stripe.com/security/guide (CSP).
import { keyMode, stripeVersion } from './stripe-client.js';

/** The public key for the page, or null. Only a real publishable key is ever given out, never another value. */
export function publishable() {
  const k = String(process.env.STRIPE_PUBLISHABLE_KEY || '').trim(), m = /^pk_(live|test)_\w+$/.exec(k);
  return m && m[1] === keyMode() ? k : null;
}
export const onPageReady = () => !!publishable();
// Stripe renamed the value in its 2026-03-25 version; the pinned version decides which one it understands.
const mode = () => (stripeVersion().slice(0, 10) >= '2026-03-25' ? 'embedded_page' : 'embedded');

/** The parameters of a Checkout session, for the page (`onPage`) or for Stripe's own page. */
export function shape(params, onPage) {
  if (!onPage || !onPageReady()) return params;
  const { success_url, cancel_url, ...rest } = params;
  // if_required: a card stays on the page; only a bank that must open its own site leaves, and comes back here.
  return { ...rest, ui_mode: mode(), redirect_on_completion: 'if_required', return_url: success_url };
}
/** What the browser gets: the form to show in the page, or the address of Stripe's page. */
export const answer = s => (s.client_secret && onPageReady() ? { embed: { id: s.id, secret: s.client_secret, key: publishable() } } : { url: s.url });

// What the browser may load for the form, only on the pages that show it.
const ALLOW = {
  'script-src': 'https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com',
  'frame-src': 'https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://link.com https://*.link.com',
  'connect-src': 'https://api.stripe.com https://checkout.stripe.com https://link.com https://*.link.com',
  'img-src': 'https://*.stripe.com https://*.link.com',
};
export const withStripe = csp => csp.replace(/(script-src|frame-src|connect-src|img-src) 'self'/g, (m, k) => `${m} ${ALLOW[k]}`);
export const showsForm = path => /^\/(app|pay)(\/|$)/.test(path);
