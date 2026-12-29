// LINK-01: the next step for the same symbol. A thin row under the title of the chart, trade, options and analyzer
// pages ("KO: Chart, Trade, Options, Strategy builder, Analyze"), and the tools inside Charts and Options as short
// links under their menu entry while that section is open. No new menu entries: everything here is a link to a page
// that exists, and a section switched off in Admin has no link.
const enc = encodeURIComponent;
const SYM = /^[A-Z0-9][A-Z0-9.\-]{0,14}(\/[A-Z0-9]{2,6})?$/;
/** Pure: a symbol that can go in a link, or ''. An option contract gives its stock. */
export function cleanSym(v) {
  const s = String(v || '').trim().toUpperCase(), o = /^([A-Z]{1,6})\d{6}[CP]\d{8}$/.exec(s);
  return o ? o[1] : SYM.test(s) ? s : '';
}
// [page, label, address, only for stocks and funds]
const STEPS = [
  ['chart', 'Chart', s => `chart?symbol=${enc(s)}`],
  ['trade', 'Trade', s => `trade?symbol=${enc(s)}`],
  ['options', 'Option chain', s => `options?underlying=${enc(s)}&tab=chain`, true],
  ['optionslab', 'Strategy builder', s => `optionslab?symbol=${enc(s)}`, true],
  ['analyze', 'Analyze', s => `analyze?symbol=${enc(s)}`, true],
];
const ON = { chart: 'chart', trade: 'trade', options: 'options', optionschain: 'options', optionslab: 'optionslab', analyze: 'analyze' };
export const hasSteps = page => Object.hasOwn(ON, page);
/** Pure: the links for a symbol on a page: [address, label]. The page itself is left out, and so is what is switched off. */
export function steps(page, sym, off = () => false) {
  const s = cleanSym(sym); if (!s || !hasSteps(page)) return [];
  const crypto = s.includes('/');
  return [...STEPS.filter(([k, , , stock]) => k !== ON[page] && !(stock && crypto)).map(([, t, to]) => [to(s), t]), ['orders', 'Orders'], ['positions', 'Positions']].filter(([href]) => !off(href));
}
// What the page shows right now: the chart can change its symbol without changing the address.
const current = (view, page, q) => {
  if (page === 'chart') { const i = view.querySelector('.cpanel.active .csym') || view.querySelector('.csym'); if (i?.value) return i.value; }
  if (page === 'optionslab') { const i = view.querySelector('#und'); if (i?.value) return i.value; }
  let last = ''; try { last = localStorage.getItem('qp_symbol') || ''; } catch { /* a private window */ }
  return q.get('symbol') || q.get('underlying') || (page === 'trade' ? last || 'AAPL' : page.startsWith('options') ? 'SPY' : '');
};
/** Draws the row under the page's title and tabs. It reads the symbol again when it is touched or focused. */
export function addSteps(view, page, q, { esc, off }) {
  if (!hasSteps(page) || document.body.classList.contains('popout')) return;
  view.querySelector('.symsteps')?.remove();
  const nav = document.createElement('nav'); nav.className = 'symsteps';
  let was = null;
  const draw = () => {
    const s = cleanSym(current(view, page, q)); if (s === was) return; was = s;
    const list = steps(page, s, off); nav.hidden = !list.length; nav.setAttribute('aria-label', `More for ${s}`);
    nav.innerHTML = `<b data-no-tr>${esc(s)}</b>${list.map(([href, t]) => `<a href="#/${esc(href)}">${esc(t)}</a>`).join('')}`;
  };
  draw(); if (was === '' && page === 'analyze') return;
  view.addEventListener('change', () => setTimeout(draw)); view.addEventListener('click', () => setTimeout(draw)); // another chart or another symbol
  const tabs = view.querySelector('.hubtabs'), h1 = view.querySelector('h1'), top = tabs || (h1 && [...view.children].find(c => c === h1 || c.contains(h1)));
  // The chart's title sits inside its tool bar, so the row goes above it.
  if (!top) view.prepend(nav); else if (top.id === 'chartRoot') top.before(nav); else top.after(nav);
}

/** The chart of a position or an order; an option contract opens the chart of its stock. */
export const chartLink = s => { const c = cleanSym(s); return c ? `<a class="btnlink" href="#/chart?symbol=${enc(c)}" aria-label="Chart of ${c}">Chart</a>` : ''; };

// ---------- the tools of the open section, under its menu entry ----------
const TOOLS = {
  chart: [['chart', 'Chart'], ['chart/marketreplay', 'Market replay'], ['workspace', 'Several charts'], ['scanner', 'Scanners']],
  options: [['options?tab=chain', 'Option chain'], ['options?tab=analysis', 'Analysis'], ['options?tab=mine', 'My options'], ['options/optionslab', 'Strategy builder'], ['options/optionslab?tab=scan', 'Income scanner'], ['options/optionslab?tab=bots', 'Income bots']],
};
// These keep the symbol of the page that is open, so a tap on Strategy builder stays on KO.
const KEEPS = { chart: 'symbol', options: 'underlying', 'options/optionslab': 'symbol' };
/** Pure: the short links for a menu entry, and which one is open. route: "options/optionslab"; tab: its tab, if any. */
export function tools(entry, route, tab, off = () => false, sym = '') {
  const list = (TOOLS[entry] || []).filter(([href]) => !off(href)); if (list.length < 2) return [];
  const here = list.map(([href]) => { const [r, qs] = href.split('?'), t = new URLSearchParams(qs || '').get('tab'); return r === route && (t || null) === (tab || null); });
  // Without a tab in the address, the section's first tool of that page is the open one.
  const at = here.indexOf(true) >= 0 ? here.indexOf(true) : list.findIndex(([href]) => href.split('?')[0] === route);
  const s = cleanSym(sym), keep = href => { const [r, qs] = href.split('?'); if (!s || !KEEPS[r] || (r.startsWith('options') && s.includes('/'))) return href; const p = new URLSearchParams(qs || ''); p.set(KEEPS[r], s); return `${r}?${p}`; };
  return list.map(([href, t], i) => ({ href: keep(href), t, on: i === at }));
}
export function drawTools(nav, entry, route, q, { esc, off }) {
  const list = tools(entry, route, q.get('tab'), off, q.get('symbol') || q.get('underlying')), old = nav.querySelector('.navtools'), key = JSON.stringify(list);
  if (old?.dataset.key === key) return;
  old?.remove(); if (!list.length) return;
  const a = nav.querySelector(`.navcore a[data-e="${entry}"]`); if (!a) return;
  const d = document.createElement('div'); d.className = 'navtools'; d.dataset.key = key; d.setAttribute('role', 'group'); d.setAttribute('aria-label', `${a.textContent.trim()} tools`);
  d.innerHTML = list.map(x => `<a href="#/${esc(x.href)}" data-tool${x.on ? ' aria-current="page"' : ''}>${esc(x.t)}</a>`).join('');
  a.after(d);
}
