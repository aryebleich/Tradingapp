// Which plans are sold (owner, 2026-12-22): one paid plan for now, Pro, with everything the higher plans had.
// Elite and Ultimate are hidden, not deleted: a member who is on one keeps its name, price and features, and
// setting ONE_PLAN to false brings the four-plan ladder back.
export const ONE_PLAN = true;
export const PAID_PLANS = ['pro', 'elite', 'ultimate'];
export const ON_SALE = ONE_PLAN ? ['pro'] : PAID_PLANS;
// The row of a limits table a plan reads: with one plan, every paid plan has the top limits.
export const tierOf = plan => (ONE_PLAN && PAID_PLANS.includes(plan) ? 'ultimate' : plan);
// The lowest plan on sale that has what the "Elite" and "Ultimate" checks ask for (for messages).
export const ELITE_NAME = ONE_PLAN ? 'Pro' : 'Elite', ULTIMATE_NAME = ONE_PLAN ? 'Pro' : 'Ultimate';
