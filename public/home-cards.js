// MB-07, MB-09 (docs/PRO_SPEC.md): the member's own Home: choose the cards, order them, fold them, and keep several layouts for
// different times of the day. Without a layout of their own Home stays exactly as it comes. home-core.js has the rules.
import * as C from './home-core.js';
import * as M from './ws-panels.js';
import { freshBadge } from './fresh.js';
import { move } from './watch-core.js';
import { toast } from './fx.js';
import { onSync, sayReplaced, sayChanged, savedAt, savedText } from './sync.js';
const FIND = { kpis: '.dash-kpis', chart: '.dash-chart', positions: '.dash-positions', orders: '.dash-orders', ticket: '#ticket', myday: '[data-slot=myday]', why: '[data-slot=pnlwhy]', side: '[data-card=side]', steps: '#onboard', boxes: '#acctBoxes', paper: '.dash-paper', watch: '[data-card=watch]', movers: '[data-card=movers]', news: '[data-card=news]' };
const LINK = { watch: ['#/watchlists', 'Open'], movers: ['#/watchlists', 'Open'], news: ['#/news', 'All news'] };
const CHEV = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5-5 5 5"/></svg>';
const TUNE = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" aria-hidden="true"><path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/></svg>';
let H, st = null;

/** Puts the layout on the page that was just drawn. Called before the slow cards load, so nothing jumps afterwards. */
export function setup(view, value, helpers) {
  H = helpers; st = C.cleanHome(value); const dash = H.$('.dash', view); if (!dash) return;
  const row = H.$('.dash-title', view), b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small hc-edit'; b.innerHTML = `${TUNE}<span>Customize</span>`; b.setAttribute('aria-label', 'Choose and order the cards on Home'); b.onclick = () => editor(view); row?.append(b);
  const bar = document.createElement('div'); bar.className = 'chips hc-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Home layouts'); bar.onclick = e => { const t = e.target.closest('[data-l]'); if (t && t.dataset.l !== st.on) { st.on = t.dataset.l; apply(view); save(view); } }; row?.after(bar);
  view.addEventListener('click', e => { const f = e.target.closest('[data-hfold]'); if (f) fold(view, f.dataset.hfold); });
  apply(view);
  // Cards that fill in later get their arrow when they arrive.
  const ob = new MutationObserver(() => { const l = C.current(st); for (const c of ['why', 'myday', 'steps', 'side', 'boxes']) { const e = el(view, c); if (e?.querySelector('h2') && !e.querySelector('[data-hfold]')) header(e, c, !!l?.fold.includes(c)); } }); ob.observe(dash, { childList: true, subtree: true }); H.onLeave(() => ob.disconnect());
  H.onLeave(onSync('prefs:home', async d => { const r = await H.api('/prefs/home').catch(() => null); if (!r || !dash.isConnected || document.querySelector('dialog.hc-dlg')) return; const was = st; st = C.cleanHome(r.value); if (JSON.stringify(was) === JSON.stringify(st)) return; apply(view); sayChanged(d, 'Home layout', () => { st = was; apply(view); save(view); }); }));
}
const el = (view, c) => H.$(FIND[c], view);
function apply(view) {
  const l = C.current(st), dash = H.$('.dash', view); if (!dash) return; dash.classList.toggle('hc', !!l); const show = l ? C.shown(l) : C.ALL.filter(c => !C.EXTRA.includes(c)), at = new Map((l?.order || C.ALL).map((c, i) => [c, i + 1]));
  for (const c of C.EXTRA) { const e = el(view, c); if (show.includes(c) && !e) extra(view, c); else if (!show.includes(c)) e?.remove(); }
  for (const c of C.ALL) { const e = el(view, c); if (!e) continue; e.style.order = l ? at.get(c) : ''; e.classList.toggle('hc-off', !!l && !show.includes(c)); header(e, c, !!l?.fold.includes(c)); }
  // On a wide screen the two columns stand where the first of their cards stands.
  const main = H.$('.dash-main', dash); if (main) { const inside = show.filter(c => { const e = el(view, c); return e && main.contains(e); }); main.style.order = l && inside.length ? at.get(inside[0]) : ''; main.classList.toggle('hc-off', !!l && !inside.length); for (const col of H.$$('.dash-col', main)) col.classList.toggle('hc-empty', !!l && ![...col.children].some(x => !x.classList.contains('hc-off'))); }
  const bar = H.$('.hc-bar', view); if (bar) { bar.hidden = st.layouts.length < 2; bar.innerHTML = st.layouts.map(x => `<button type="button" data-l="${x.id}" class="${x.id === st.on ? 'on' : ''}" aria-pressed="${x.id === st.on}" data-no-tr>${H.esc(x.name)}</button>`).join(''); }
  dispatchEvent(new Event('qp:homeresize'));
}
/** The small arrow that folds a card, next to its title. */
function header(e, c, shut) {
  const h = e.querySelector('h2'); if (!h || e.closest('details') && c === 'steps') return; e.classList.toggle('hc-shut', shut); let b = e.querySelector('[data-hfold]');
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'hc-fold'; b.dataset.hfold = c; b.innerHTML = CHEV; h.append(b); h.classList.add('hc-h'); } b.setAttribute('aria-expanded', String(!shut)); b.setAttribute('aria-label', `${shut ? 'Open' : 'Fold'} ${C.CARDS[c]}`);
}
function mine() { let l = C.current(st); if (!l) { l = C.fromTemplate('standard'); st.layouts.push(l); st.on = l.id; } return l; }
function fold(view, c) { const l = mine(); l.fold = l.fold.includes(c) ? l.fold.filter(x => x !== c) : [...l.fold, c]; apply(view); H.$(`[data-hfold="${c}"]`, view)?.focus({ preventScroll: true }); save(view); }
let line = Promise.resolve();
function save(view) { const v = structuredClone(st); line = line.catch(() => {}).then(() => H.api('/prefs/home', { method: 'PUT', body: { value: v } })).then(r => sayReplaced(r.replaced, 'Home', async () => { st = C.cleanHome((await H.api('/prefs/home')).value); if (view.isConnected) apply(view); })).catch(e => toast({ kind: 'reject', title: 'Home layout not saved', body: e.message })); }

// ---------- the extra cards ----------
function extra(view, c) {
  const col = H.$$('.dash-col', view).at(-1); if (!col) return; const e = document.createElement('div'); e.className = 'card'; e.dataset.card = c; e.innerHTML = `<div class="dash-ch"><h2>${C.CARDS[c]}</h2><a href="${LINK[c][0]}">${LINK[c][1]} →</a></div><div data-b><p class="mu">Loading</p></div>`; col.append(e);
  const b = e.querySelector('[data-b]'), esc = H.esc;
  const load = async () => {
    const px = (await H.api('/watchlists/main/prices')).slice(0, 30); if (!b.isConnected) return; const src = px.find(p => p.price != null), old = savedAt('/watchlists/main/prices'), from = old ? `<p class="mu small-print">Prices saved ${esc(savedText(old))}</p>` : src ? `<p class="mu small-print">${freshBadge(src.freshness, src.source || '')}</p>` : '';
    if (c === 'watch') b.innerHTML = px.length ? `<ul class="hc-list">${px.map(p => `<li><a href="#/chart?symbol=${encodeURIComponent(p.symbol)}" data-no-tr>${esc(p.symbol)}</a><span class="num">${p.price == null ? '-' : H.money(p.price)}</span><span class="num ${H.cls(p.price == null ? null : p.changePct)}">${p.price == null || p.changePct == null ? '-' : H.pct(p.changePct, 2)}</span></li>`).join('')}</ul>${from}` : '<p class="mu">Your watchlist is empty.</p>';
    if (c === 'movers') { const r = M.moveRows(px.map(p => ({ s: p.symbol, c: p.price == null ? null : p.changePct })), 8); b.innerHTML = r.length ? M.barsHtml(r) + from : '<p class="mu">No price changes right now.</p>'; b.onclick = x => { const t = x.target.closest('[data-pick]'); if (t) location.hash = '#/chart?symbol=' + encodeURIComponent(t.dataset.pick); }; }
    if (c === 'news') { const n = await H.api('/news/sentiment?symbols=' + encodeURIComponent(px.slice(0, 10).map(p => p.symbol).filter(s => !s.includes('/')).join(',') || 'SPY')); if (b.isConnected) b.innerHTML = `<ul class="news">${n.items.slice(0, 8).map(i => `<li><a href="${esc(H.safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.headline)}</a></li>`).join('') || '<li class="mu">No headlines</li>'}</ul>`; }
  };
  load().catch(x => { if (b.isConnected) b.innerHTML = `<p class="mu">${esc(x.message)}</p>`; });
}

// ---------- choosing ----------
function editor(view) {
  const esc = H.esc, d = document.createElement('dialog'), before = JSON.stringify(st), from = document.activeElement; d.className = 'hc-dlg wl-dlg'; d.setAttribute('aria-labelledby', 'hcH'); mine();
  const draw = () => {
    const l = C.current(st);
    d.innerHTML = `<h2 id="hcH">Your Home</h2><p class="mu">Choose the cards and their order. On a computer the cards keep their two columns; on a phone they follow this order exactly.</p>
      <div class="chips" role="group" aria-label="Layouts">${st.layouts.map(x => `<button type="button" data-l="${x.id}" class="${x === l ? 'on' : ''}" aria-pressed="${x === l}" data-no-tr>${esc(x.name)}</button>`).join('')}</div>
      <label>Name<input name="name" maxlength="40" value="${esc(l.name)}"></label>
      <ol class="hc-cards">${l.order.map((c, i) => `<li data-c="${c}"><label class="chk"><input type="checkbox" ${l.hide.includes(c) ? '' : 'checked'}> ${C.CARDS[c]}</label><button type="button" class="small ghost" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move ${C.CARDS[c]} up">↑</button><button type="button" class="small ghost" data-dn="${i}" ${i < l.order.length - 1 ? '' : 'disabled'} aria-label="Move ${C.CARDS[c]} down">↓</button></li>`).join('')}</ol>
      <h3>Add a layout</h3><div class="hc-new">${Object.entries(C.TEMPLATES).map(([k, t]) => `<button type="button" class="ghost" data-t="${k}" ${st.layouts.length >= C.MAX_LAYOUTS ? 'disabled' : ''}><b>${t[0]}</b><span class="mu">${t[1]}</span></button>`).join('')}</div>
      <div class="row wl-end">${st.layouts.length > 1 ? '<button type="button" class="small danger" data-rm>Delete this layout</button>' : '<button type="button" class="small ghost" data-std>Back to the usual Home</button>'}<button type="button" class="small" data-x>Done</button></div>`;
  };
  const after = () => { draw(); apply(view); };
  d.addEventListener('change', e => { const l = C.current(st), c = e.target.closest('[data-c]')?.dataset.c; if (e.target.name === 'name') { l.name = e.target.value.trim().slice(0, 40) || l.name; return after(); } if (c) { l.hide = e.target.checked ? l.hide.filter(x => x !== c) : [...l.hide, c]; apply(view); } });
  d.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const D = b.dataset, l = C.current(st), i = +(D.up ?? D.dn);
    if ('x' in D) return d.close(); if (D.l) { st.on = D.l; after(); d.querySelector(`[data-l="${D.l}"]`).focus(); }
    if (D.up || D.dn) { const to = D.up ? i - 1 : i + 1; l.order = move(l.order, i, to); after(); (d.querySelector(`[data-${D.up ? 'up' : 'dn'}="${to}"]:not(:disabled)`) || d.querySelector(`[data-${D.up ? 'dn' : 'up'}="${to}"]`))?.focus(); }
    if (D.t) { let n = C.TEMPLATES[D.t][0], k = 2; while (st.layouts.some(x => x.name === n)) n = `${C.TEMPLATES[D.t][0]} ${k++}`; const x = C.fromTemplate(D.t, n); st.layouts.push(x); st.on = x.id; after(); d.scrollTop = 0; d.querySelector('[name=name]').focus(); }
    if ('rm' in D) { if (!D.sure) { D.sure = 1; b.textContent = 'Press again to delete'; return; } st.layouts = st.layouts.filter(x => x !== l); st.on = st.layouts[0].id; after(); }
    if ('std' in D) { st.layouts = []; st.on = null; d.close(); }
  });
  d.onclose = () => { d.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); if (st.layouts.length === 1 && st.layouts[0].name === 'Standard' && JSON.stringify({ ...st.layouts[0], id: 0 }) === JSON.stringify({ ...C.fromTemplate('standard'), id: 0 })) { st.layouts = []; st.on = null; } apply(view); if (JSON.stringify(st) !== before) save(view); };
  draw(); document.body.append(d); d.showModal();
}
