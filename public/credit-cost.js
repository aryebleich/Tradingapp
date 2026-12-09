// Credit costs shown before an AI action runs (PRICE-02, docs/research/pricing-ladder-review.md):
// the button or form says what it costs and what the member has left, from the owner's settings in
// Admin → Money & fees → Credits (GET /api/credits). Read once per page load.
let costs = null;
export function creditCosts(api) {
  if (!costs) costs = api('/credits').then(d => ({ costs: d?.costs || {}, total: d?.balance?.total ?? null }), () => { costs = null; return { costs: {}, total: null }; });
  return costs;
}
export const forget = () => { costs = null; }; // after a credit is spent, the next read is fresh
export function costText(n, total = null) {
  if (!(n > 0)) return '';
  return `Costs ${n} credit${n === 1 ? '' : 's'}${total != null ? ` · you have ${Number(total).toLocaleString('en-US')}` : ''}`;
}
// Fills el (a small note next to the button) with the cost of kind; empty when it is free.
export async function showCost(el, api, kind) {
  if (!el) return '';
  const c = await creditCosts(api);
  const t = costText(+c.costs[kind] || 0, c.total);
  if (el.isConnected) { el.textContent = t; el.hidden = !t; }
  return t;
}
