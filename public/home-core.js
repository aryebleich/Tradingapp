// MB-07 (docs/PRO_SPEC.md): the cards of Home: which ones show, in which order, which are folded, kept as named layouts
// ("Morning scan", "Day trading"). Saved to the account (GET/PUT /api/prefs/home). Checks only, used by the page
// (public/home-cards.js), the server (src/core/settings.js) and the tests.
export const CARDS = {
  kpis: 'Account numbers', chart: 'Value over time', positions: 'Positions', orders: 'Recent orders', ticket: 'Order ticket', watch: 'My watchlist', movers: 'Biggest moves of my watchlist', news: 'Headlines',
  myday: 'My day', why: 'Why my portfolio moved', side: 'Balances and margin', steps: 'Get started', boxes: 'My accounts', paper: 'Paper account',
};
export const ALL = Object.keys(CARDS), EXTRA = ['watch', 'movers', 'news']; // the extra ones show only when a member adds them, so Home never changes by itself
export const MAX_LAYOUTS = 20;
export const TEMPLATES = {
  standard: ['Standard', 'Home as it comes.', ALL, EXTRA],
  morning: ['Morning scan', 'What moved and why, before you trade.', ['kpis', 'movers', 'watch', 'news', 'positions', 'why', 'chart'], null],
  day: ['Day trading', 'The ticket first, then what you hold and your orders.', ['ticket', 'positions', 'orders', 'kpis', 'watch', 'movers'], null],
  quiet: ['Long term', 'The value over time and what you hold.', ['kpis', 'chart', 'positions', 'boxes'], null],
};
const idOk = v => (/^[a-z0-9]{1,12}$/.test(String(v ?? '')) ? String(v) : null), known = l => [...new Set((Array.isArray(l) ? l : []).map(String).filter(c => Object.hasOwn(CARDS, c)))];
export const newId = () => Math.random().toString(36).slice(2, 9).padEnd(4, '0');
export function cleanLayout(x) {
  const order = known(x?.order), hide = known(x?.hide); // a card that came later is added at its usual place, hidden when it is an extra one
  for (const c of ALL) if (!order.includes(c)) { const before = ALL.slice(0, ALL.indexOf(c)).reverse().find(b => order.includes(b)); order.splice(before ? order.indexOf(before) + 1 : 0, 0, c); if (EXTRA.includes(c) && !hide.includes(c)) hide.push(c); }
  return { id: idOk(x?.id) || newId(), name: String(x?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Layout', order, hide, fold: known(x?.fold) };
}
export function cleanHome(v) {
  const seen = new Set(), layouts = (Array.isArray(v?.layouts) ? v.layouts : []).slice(0, MAX_LAYOUTS).map(cleanLayout); for (const l of layouts) { while (seen.has(l.id)) l.id = newId(); seen.add(l.id); }
  return { v: 1, on: layouts.some(l => l.id === v?.on) ? v.on : layouts[0]?.id || null, layouts };
}
export function fromTemplate(k, name) {
  const [t, , order, hide] = TEMPLATES[Object.hasOwn(TEMPLATES, k) ? k : 'standard'], rest = ALL.filter(c => !order.includes(c));
  return cleanLayout({ id: newId(), name: name || t, order: [...order, ...rest], hide: hide || rest });
}
export const shown = l => l.order.filter(c => !l.hide.includes(c));
/** The layout in use, or null when the member never made one: then Home stays exactly as it comes. */
export const current = h => h?.layouts?.find(l => l.id === h.on) || null;
