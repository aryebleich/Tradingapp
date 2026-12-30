// MB-08 (docs/PRO_SPEC.md): the bar at the bottom of a phone: Workspace, Charts, Trade, Positions, Orders and Menu (NAV-01; Watchlists is a tab of Workspace). The symbol
// being looked at goes along from one to the next, and a swipe (along the bar, or across one of these pages) moves
// to the neighbor. Settings → Display brings the earlier bar (Home first) back.
export const TABS = ['workspace', 'chart', 'trade', 'positions', 'orders'];
const KEY = 'qp_symbol', $$ = (s, el = document) => [...el.querySelectorAll(s)];
/** The stock, fund or coin of what a member looks at; an option gives its stock. '' = nothing to carry. */
export function symbolOf(x) {
  const s = String(x || '').trim().toUpperCase(), o = /^([A-Z]{1,6})\d{6}[CP]\d{8}$/.exec(s);
  if (o) return o[1];
  return /^[A-Z][A-Z0-9.-]{0,11}(\/[A-Z]{3,4})?$/.test(s) ? s : '';
}
/** Which tab a page belongs to, or null (then Menu is lit). */
export function tabOf(page, entry, tabs) {
  const p = page === '' || page === 'start' ? 'dashboard' : page;
  return tabs.includes(p) ? p : tabs.includes(entry) ? entry : null;
}
/** The neighbor of a tab: d = 1 the next one, -1 the one before; null at the ends. */
export function step(tabs, at, d) { const i = tabs.indexOf(at); return i < 0 ? null : tabs[i + d] || null; }
/** 1 = to the next, -1 = to the one before, 0 = not a swipe: it must be far and level enough, quick, and not start at the edge of the screen (the phone's own "back"). */
export function swipeDir({ x0, y0, x1, y1, ms, width, bar = false }) {
  const dx = x1 - x0, dy = Math.abs(y1 - y0);
  if (!bar && (x0 < 28 || x0 > width - 28)) return 0;
  if (ms > 700 || Math.abs(dx) < (bar ? 45 : 90) || dy > Math.abs(dx) * 0.4) return 0;
  return dx < 0 ? 1 : -1;
}

const hrefOf = (r, sym) => (sym && (r === 'chart' || r === 'trade') ? `#/${r}?symbol=${encodeURIComponent(sym)}` : `#/${r}`);
const stored = () => { try { return symbolOf(localStorage.getItem(KEY)); } catch { return ''; } };
const homeFirst = () => document.documentElement.dataset.bar === 'home';
const inBar = r => (homeFirst() ? r !== 'chart' : r !== 'dashboard');
const tabs = () => $$('#tabs a[data-r]').filter(a => !a.hidden && inBar(a.dataset.r)).map(a => a.dataset.r);
let now = null, last = null;
function links() { const s = stored(); for (const a of $$('#tabs a[data-r]')) a.setAttribute('href', hrefOf(a.dataset.r, s)); }
/** The symbol being looked at now. */
export function remember(sym) {
  const s = symbolOf(sym); if (!s) return;
  try { localStorage.setItem(KEY, s); } catch { /* a private window */ }
  links();
}
/** Called on every page change. off(page) = switched off by the site. */
export function mark(page, entry, off = () => false) {
  last = [page, entry, off]; links();
  for (const a of $$('#tabs a[data-r]')) a.hidden = off(a.dataset.r);
  now = tabOf(page, entry, tabs());
  for (const a of $$('#tabs a')) {
    const on = now ? a.dataset.r === now : a.id === 'moreTab';
    a.classList.toggle('on', on);
    if (on && now) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}
/** On Watchlist, Positions and Orders the rows of the symbol being looked at stand out. */
export function point(view, page) {
  links(); const s = stored(); if (!s || !['watchlists', 'positions', 'orders'].includes(page)) return;
  for (const a of $$('a[href*="symbol="]', view)) {
    const row = a.closest('tr, li, .wl-row'), q = new URLSearchParams(a.getAttribute('href').split('?')[1]);
    if (row && symbolOf(q.get('symbol')) === s) row.classList.add('cursym');
  }
}
function go(d) { const n = step(tabs(), now, d); if (n) location.hash = hrefOf(n, stored()); return !!n; }

// Things that move sideways themselves, or hold something typed, keep the finger.
const KEEPS = 'canvas, input, select, textarea, form, dialog, video, iframe, [draggable=true], [data-swipe], [role=slider], .cwrap, .chead, .cpager, .ctools, .cset';
function keeps(el) {
  if (el.closest(KEEPS)) return true;
  for (let e = el; e && e.id !== 'view'; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  return false;
}
function listen(el, bar) {
  let s = null;
  const may = e => e.touches.length === 1 && innerWidth <= 900 && now && !document.body.classList.contains('haschartfull') && !document.querySelector('dialog[open], #nav.open') && (bar || !keeps(e.target));
  el.addEventListener('touchstart', e => { const t = e.touches[0]; s = may(e) ? { x0: t.clientX, y0: t.clientY, at: Date.now() } : null; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!s) return;
    const t = e.changedTouches[0], d = swipeDir({ ...s, x1: t.clientX, y1: t.clientY, ms: Date.now() - s.at, width: innerWidth, bar }); s = null;
    if (!d || String(getSelection?.() || '')) return;
    if (go(document.documentElement.dir === 'rtl' ? -d : d) && e.cancelable) e.preventDefault();
  });
  el.addEventListener('touchcancel', () => { s = null; });
}
export function setup() { listen(document.querySelector('#tabs'), true); listen(document.querySelector('#view'), false); links(); addEventListener('resize', () => { if (last) mark(...last); }); } // resize: also sent when the choice in Settings changes

/** Members who know the earlier bar are told once that it changed, with a way back. */
export function tell({ onBack }) {
  try {
    if (localStorage.getItem('qp_barnote2') || innerWidth > 900) return;
    const knew = !!localStorage.getItem(KEY); localStorage.setItem('qp_barnote2', '1');
    if (!knew || homeFirst()) return;
  } catch { return; }
  const el = document.createElement('div'); el.className = 'barnote'; el.setAttribute('role', 'status');
  el.innerHTML = '<p><b>The bar below has changed.</b> Workspace is now one tap away, with your watchlists as its second tab. Home, Trade and Positions are at the top of Menu.</p><div class="row"><button type="button" class="small" data-ok>Got it</button><button type="button" class="small ghost" data-back>Keep the earlier bar</button></div>';
  el.querySelector('[data-ok]').onclick = () => el.remove();
  el.querySelector('[data-back]').onclick = () => { el.remove(); onBack(); };
  document.body.append(el);
}
