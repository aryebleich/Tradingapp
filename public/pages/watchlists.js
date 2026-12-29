// Watchlists (A-08, MB-09; docs/PRO_SPEC.md): any number of lists in folders, the member's own columns and sorting, color flags,
// notes, dragging into order, and a swipe on a phone. Lists kept on Brightolio work with every account
// (src/market/watchlists.js); with an Alpaca account connected, the lists saved there show beside them.
import * as W from '../watch-core.js';
import * as FX from '../fx.js';
import { quickBtn } from '../orderkit.js';
import * as LP from '../live-prices.js';
import * as DP from '../display.js';
import { freshBadge } from '../fresh.js';
import { onSync, savedAt, savedText, offline, sayReplaced, sayChanged } from '../sync.js';
let H;
export function registerWatchlists(routes, helpers) { H = helpers; routes.watchlists = watchlists; }
const A = (path, opts) => H.api('/alpaca' + path, opts), enc = encodeURIComponent;
const fmt = x => (x == null || !isFinite(x) ? '-' : (+x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(x) < 1 ? 4 : 2 }));
const GRIP = '<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="7" cy="5" r="1.5"/><circle cx="13" cy="5" r="1.5"/><circle cx="7" cy="10" r="1.5"/><circle cx="13" cy="10" r="1.5"/><circle cx="7" cy="15" r="1.5"/><circle cx="13" cy="15" r="1.5"/></svg>';
const SK = '<span class="fx-sk"></span>', FOLD = 'qp_wl_folds';
const folded = () => { try { return JSON.parse(localStorage.getItem(FOLD)) || []; } catch { return []; } };
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** A dialog; html is its content, wire(d) sets it up. Closes on [data-x]. */
function box(html, wire) {
  const d = document.createElement('dialog'); d.className = 'wl-dlg'; d.innerHTML = html; const from = document.activeElement; d.setAttribute('aria-labelledby', 'wlDh');
  d.addEventListener('click', e => { if (e.target.closest('[data-x]')) d.close(); }); d.onclose = () => { d.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); }; document.body.append(d); wire?.(d); d.showModal(); return d;
}
const END = (ok = '') => `<div class="row wl-end"><button type="button" class="small ghost" data-x>Close</button>${ok}</div>`;

async function watchlists(view, q) {
  const esc = H.esc, $ = s => H.$(s, view);
  const [own, alp] = await Promise.all([H.api('/watchlists'), A('/status').then(s => (s.active ? A('/watchlists') : [])).catch(() => [])]);
  const lists = [...own, ...(alp || [])], id = lists.some(w => w.id === q.get('id')) ? q.get('id') : lists[0].id;
  const mine = own.some(w => w.id === id), base = (mine ? '/watchlists/' : '/alpaca/watchlists/') + enc(id), fixed = id === 'main';
  let w = mine ? own.find(x => x.id === id) : { ...await H.api(base), cols: W.DEFAULT_COLS, sort: null, flags: {}, notes: {} }, gone = false; H.onLeave(() => { gone = true; });
  const off = savedAt('/watchlists'), folders = [...new Set(own.map(x => x.folder).filter(Boolean))], open = folded();
  const go = x => { if (x !== id) location.hash = '#/watchlists?id=' + enc(x); };
  const chip = x => `<button type="button" data-id="${esc(x.id)}" class="${x.id === id ? 'on' : ''}" aria-pressed="${x.id === id}" ${x.own && x.id !== 'main' ? 'draggable="true"' : ''} data-no-tr>${esc(x.name)}${x.own ? '' : ' · Alpaca'}</button>`;
  const groups = W.byFolder(own), loose = groups.filter(([f]) => !f).flatMap(([, l]) => l);
  view.innerHTML = `<div class="row wl-top"><h1>Watchlists</h1><form id="nw" class="row"><input name="name" placeholder="New watchlist name" aria-label="New watchlist name" maxlength="64" required><button class="small">Create</button></form></div>
    <div class="err" id="nwErr"></div>${off ? `<p class="banner" role="status">No connection. These are the lists and prices saved on ${esc(savedText(off))}. Changes need a connection.</p>` : ''}
    ${lists.length > 12 ? '<label class="wl-find">Find a list<input type="search" id="wlQ" autocomplete="off"></label>' : ''}
    <div class="wl-lists" id="wlLists"><div class="chips" data-f="">${[...loose, ...(alp || [])].map(chip).join('')}</div>
      ${groups.filter(([f]) => f).map(([f, l]) => { const shut = open.includes(f) && !l.some(x => x.id === id); return `<div class="wl-fold"><button type="button" class="wl-fname" data-fold="${esc(f)}" aria-expanded="${!shut}"><i aria-hidden="true"></i><span data-no-tr>${esc(f)}</span><span class="mu">${l.length}</span></button><div class="chips" data-f="${esc(f)}" ${shut ? 'hidden' : ''}>${l.map(chip).join('')}</div></div>`; }).join('')}</div>
    <div id="wl"></div>`;
  $('#nw').onsubmit = async e => { e.preventDefault(); try { const n = await H.api('/watchlists', { body: { ...H.form(e.target), folder: w.folder || '' } }); go(n.id); } catch (err) { $('#nwErr').textContent = err.message; } };
  const strip = $('#wlLists');
  strip.onclick = e => { const b = e.target.closest('[data-id]'), f = e.target.closest('[data-fold]'); if (b) go(b.dataset.id); if (f) { const c = f.nextElementSibling, l = folded().filter(x => x !== f.dataset.fold); c.hidden = !c.hidden; f.setAttribute('aria-expanded', String(!c.hidden)); try { localStorage.setItem(FOLD, JSON.stringify(c.hidden ? [...l, f.dataset.fold] : l)); } catch { /* a private window */ } } };
  if ($('#wlQ')) $('#wlQ').oninput = e => { const t = e.target.value.trim().toLowerCase(); H.$$('[data-id]', strip).forEach(b => { b.hidden = !!t && !b.textContent.toLowerCase().includes(t); }); H.$$('.chips', strip).forEach(c => { if (t) c.hidden = false; }); };
  // Every change goes through here: one after the other, and what another screen had is named.
  let queue = Promise.resolve(); const err = t => { const e = $('#wlErr'); if (e) e.textContent = t || ''; };
  const change = (path, opts) => { const p = queue.catch(() => {}).then(() => H.api(path, opts)); queue = p; return p.then(r => { err(''); if (r?.replaced) sayReplaced(r.replaced, 'your watchlists', () => H.render()); return r; }); };
  const patch = b => change(base, { method: 'PATCH', body: b }).then(r => { w = r; return r; }).catch(e => { err(e.message); throw e; });
  // A list dragged onto another one goes to its place; onto a folder's row, into that folder.
  let tab = null; strip.ondragstart = e => { const b = e.target.closest('[data-id]'); if (b) { tab = b.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-list', tab); } }; strip.ondragend = () => { tab = null; H.$$('.to', strip).forEach(x => x.classList.remove('to')); };
  strip.ondragover = e => { const t = e.target.closest('[data-id],[data-fold],.chips'); if (!tab || !t) return; e.preventDefault(); H.$$('.to', strip).forEach(x => x !== t && x.classList.remove('to')); t.classList.add('to'); };
  strip.ondrop = async e => {
    const t = e.target.closest('[data-id]'), f = e.target.closest('[data-fold]')?.dataset.fold ?? e.target.closest('.chips')?.dataset.f; if (!tab || f === undefined && !t) return; e.preventDefault(); const from = tab, cur = own.find(x => x.id === from);
    try { if (cur && f !== undefined && f !== (cur.folder || '')) await change('/watchlists/' + enc(from), { method: 'PATCH', body: { folder: f } }); const ids = own.filter(x => x.id !== 'main').map(x => x.id); if (t && t.dataset.id !== from && ids.includes(t.dataset.id)) await change('/watchlists/order', { method: 'PUT', body: { ids: W.move(ids, ids.indexOf(from), ids.indexOf(t.dataset.id)) } }); H.render(); } catch (x) { $('#nwErr').textContent = x.message; }
  };

  // ---------- the list ----------
  const el = $('#wl'), syms = () => (w.assets || []).map(a => a.symbol), q0 = new Map(), fig = { rows: {}, earn: null, earnOff: false, at: null }, prev = {}, lock = !!off;
  const val = (s, k) => { const p = q0.get(s); return k === 'px' ? p?.price : k === 'chg' ? (p?.price == null ? null : p.changePct) : k === 'flag' ? w.flags[s] || null : k === 'note' ? w.notes[s] || null : k === 'earn' ? fig.earn?.[s]?.date : fig.rows[s]?.[k]; };
  const cols = () => (mine ? w.cols : W.DEFAULT_COLS), order = () => W.sorted(syms(), w.sort, val);
  const text = (s, c) => {
    if (c === 'px') return SK; if (c === 'chg') return SK; if (c === 'spark') return '<span class="fx-sk wide"></span>'; if (c === 'src') return SK;
    if (c === 'note') return w.notes[s] ? `<span class="wl-note" data-no-tr>${esc(w.notes[s])}</span>` : '<span class="mu">-</span>';
    if (c === 'earn') { if (!fig.at) return SK; const e = fig.earn?.[s]; return e ? `${esc(day(e.date))}${e.when ? ` <span class="mu">${esc(e.when)}</span>` : ''}` : '-'; }
    const v = fig.rows[s]?.[c]; return !fig.at ? SK : `<span class="${c === 'gap' || c === 'gapUsd' || c === 'changeUsd' || /^change/.test(c) ? H.cls(v) : ''}">${esc(W.colText(c, v))}</span>`;
  };
  const right = c => !['spark', 'src', 'note', 'earn'].includes(c);
  const flag = s => `<button type="button" class="wl-flag f${w.flags[s] || 0}" data-flag="${esc(s)}" aria-label="${esc(s)}: ${W.FLAGS[w.flags[s] || 0]}. Next color" title="${W.FLAGS[w.flags[s] || 0]}" ${lock ? 'disabled' : ''}>${w.flags[s] ? `<span>${W.FLAGS[w.flags[s]][0]}</span>` : ''}</button>`;
  const row = s => `<tr data-s="${esc(s)}">${mine ? `<td class="wl-g"><button type="button" class="wl-grip" data-grip="${esc(s)}" aria-label="Move ${esc(s)}. Use the up and down arrow keys." ${lock ? 'disabled' : ''}>${GRIP}</button></td>` : ''}<td class="wl-s">${mine ? flag(s) : ''}<a href="#/trade?symbol=${enc(s)}"><b data-no-tr>${esc(s)}</b></a>${w.notes[s] && !cols().includes('note') ? `<button type="button" class="wl-n" data-note="${esc(s)}" title="${esc(w.notes[s])}" aria-label="Note on ${esc(s)}: ${esc(w.notes[s])}"><span data-no-tr>${esc(w.notes[s])}</span></button>` : ''}</td>
    ${cols().map(c => `<td data-c="${c}" class="${right(c) ? 'num' : ''}${c === 'spark' ? ' fx-sparkcell' : ''}" data-label="${esc(W.colName(c))}">${text(s, c)}</td>`).join('')}
    <td class="wl-a"><a class="btnlink" href="#/chart?symbol=${enc(s)}">Chart</a>${quickBtn(s, 'Trade')}${mine ? `<button type="button" class="small ghost" data-more="${esc(s)}" aria-label="More for ${esc(s)}">More</button>` : ''}<button type="button" class="small ghost" data-rm="${esc(s)}" aria-label="Remove ${esc(s)}" ${lock ? 'disabled' : ''}>Remove</button></td></tr>`;
  const th = (k, t, num) => { const on = w.sort?.k === k; return `<th class="${num ? 'num' : ''}" ${on ? `aria-sort="${w.sort.dir === 'up' ? 'ascending' : 'descending'}"` : ''} title="${esc(W.colAbout(k) || t)}">${mine && k !== 'spark' && k !== 'src' ? `<button type="button" class="sortbtn${on ? ' on' : ''}" data-sort="${k}">${esc(t)}<span aria-hidden="true">${on ? (w.sort.dir === 'up' ? '▲' : '▼') : ''}</span></button>` : esc(t)}</th>`; };
  const SWN = { r: 'swR', l: 'swL' }, sw = () => { const g = DP.get(); return { r: g.swR, l: g.swL }; };
  function draw() {
    const l = order(), c = cols(), typed = $('#add input'), keep = typed?.value || '', had = typed && document.activeElement === typed;
    el.innerHTML = `<div class="card wl-card"><div class="row wl-head"><h2 data-no-tr>${esc(w.name)}</h2>${fixed ? '<span class="mu small-print">Also on Market overview</span>' : ''}<div class="row wl-tools">${mine ? `<button type="button" class="small ghost" id="wlCols">Columns</button><label class="wl-sort"><span class="sr-only">Sort</span><select id="wlSort" aria-label="Sort"><option value="">My own order</option>${['symbol', 'flag', ...c.filter(x => x !== 'spark' && x !== 'src')].map(k => ['down', 'up'].map(d => `<option value="${k}|${d}" ${w.sort?.k === k && w.sort.dir === d ? 'selected' : ''}>${esc(k === 'symbol' ? 'Symbol' : k === 'flag' ? 'Color flag' : W.colName(k))}, ${k === 'symbol' || k === 'note' ? (d === 'up' ? 'A to Z' : 'Z to A') : d === 'up' ? 'low to high' : 'high to low'}</option>`).join('')).join('')}</select></label>` : ''}${fixed || !mine ? '' : `<button type="button" class="small ghost" id="wlSet">Folder</button>`}${fixed ? '' : '<button class="small ghost" id="ren">Rename</button><button class="small danger" id="del">Delete</button>'}</div></div>
      <form id="add" class="row"><input name="symbol" placeholder="${mine ? 'Add symbols (AAPL, MSFT, BTC/USD)' : 'Add symbol (AAPL, BTC/USD)'}" aria-label="Add a symbol" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="small">Add</button></form><div class="err" id="wlErr" role="status"></div>
      ${l.length ? `<div class="tablewrap"><table class="wltable nostack"><thead><tr>${mine ? '<th class="wl-g"><span class="sr-only">Order</span></th>' : ''}${th('symbol', 'Symbol')}${c.map(x => th(x, W.colName(x), right(x))).join('')}<th><span class="sr-only">Actions</span></th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div><p class="mu small-print" id="wlAt"></p>
        ${mine ? `<p class="mu small-print wl-hint">Swipe a row right to ${esc(W.SWIPES[sw().r].toLowerCase())}, left to ${esc(W.SWIPES[sw().l].toLowerCase())}. <button type="button" class="ghost small" id="wlSw">Change this</button></p>` : ''}`
        : '<div class="empty"><b>This list is empty.</b> <span class="mu">Add a symbol above, or find one with a</span> <a href="#/scanner">scanner →</a></div>'}<div class="sr-only" aria-live="polite" id="wlSay"></div></div>`;
    if (keep) $('#add input').value = keep; if (had) $('#add input').focus({ preventScroll: true }); wire(); paint();
  }
  const tr = s => H.$(`tr[data-s="${CSS.escape(s)}"]`, el), cell = (s, c) => { const r = tr(s); return r && H.$(`[data-c="${c}"]`, r); }, say = t => { const x = $('#wlSay'); if (x) x.textContent = t; };
  const putChange = (s, pct) => { const c = cell(s, 'chg'); if (c) { c.textContent = pct == null ? '-' : H.pct(pct, 2); c.className = 'num ' + H.cls(pct); } };
  // Every price carries its source and how fresh it is; without one the row says so instead of showing a number.
  function paint() {
    const old = savedAt(base + '/prices');
    for (const [s, p] of q0) {
      if (!tr(s)) continue; const px = cell(s, 'px'); if (px) { px.textContent = p.price == null ? '-' : fmt(p.price); px.title = p.price == null ? '' : [p.source, old ? 'Saved ' + savedText(old) : p.freshness?.label].filter(Boolean).join(', '); } putChange(s, p.price == null ? null : p.changePct);
      const src = cell(s, 'src'); if (src) src.innerHTML = p.error || p.price == null ? `<span class="mu small-print">${esc(p.error || 'No price yet')}</span>` : old ? `<span class="mu small-print">Saved ${esc(savedText(old))}</span>` : freshBadge(p.freshness, p.source || '');
      const sp = cell(s, 'spark'); if (sp && p.closes) sp.innerHTML = FX.sparkline(p.closes, { label: `${s}, last 30 days` }) || '<span class="mu">-</span>';
    }
    const at = $('#wlAt'), px = [...q0.values()].filter(p => p.price != null); if (at) at.textContent = [q0.size && !cols().includes('src') && px.length ? (old ? `Prices saved ${savedText(old)}.` : `Prices: ${[...new Set(px.map(p => `${p.source || 'unknown source'} (${p.freshness?.label || 'time unknown'})`))].join(', ')}, read at ${new Date(Math.max(...px.map(p => p.at || Date.now()))).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`) : '', fig.sample ? 'The other columns use sample prices, not real ones.' : '', fig.at && cols().some(W.isFigure) && fig.day ? `Other columns: trading day ${day(fig.day)}.` : '', cols().includes('earn') && fig.earnOff ? 'Earnings dates are not available right now.' : ''].filter(Boolean).join(' ');
  }
  const settle = () => { for (const x of H.$$('td .fx-sk', el)) if (!(x.closest('[data-c]')?.dataset.c in fig.wait)) x.replaceWith('-'); };
  fig.wait = {};
  async function prices() {
    const l = syms(); if (!l.length) return;
    if (mine) for (const p of await H.api(base + '/prices')) q0.set(p.symbol, p);
    else {
      for (const p of await H.api('/market/overview/quotes?symbols=' + enc(l.slice(0, 30).join(',')))) q0.set(p.symbol, p); if (gone) return; paint();
      const b = await A(`/data/bars?symbols=${enc(l.join(','))}&timeframe=1Day&start=${new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10)}`).catch(() => ({})); for (const s of l) q0.set(s, { ...(q0.get(s) || { symbol: s }), closes: (b[s] || []).slice(-30).map(x => x.c) });
    }
    for (const [s, p] of q0) prev[s] = p.prevClose;
  }
  async function figures() {
    const n = W.needs(cols()); if (!mine || !syms().length || (!n.figures.length && !n.earn)) return; fig.wait = Object.fromEntries([...n.figures, ...(n.earn ? ['earn'] : [])].map(c => [c, 1]));
    try { Object.assign(fig, await H.api(`${base}/figures?cols=${enc([...n.figures, ...(n.earn ? ['earn'] : [])].join(','))}`)); fig.at ||= Date.now(); } catch (e) { fig.at = Date.now(); err(offline() ? '' : e.message); } fig.wait = {};
  }
  let sub = null; const stopLive = () => { sub?.stop(); sub = null; }; H.onLeave(stopLive);
  function follow() {
    stopLive(); if (off || !syms().length) return; sub = LP.hub.subscribe(syms().slice(0, LP.MAX), u => { if (u.price == null) return; const c = cell(u.symbol, 'px'), p = q0.get(u.symbol); if (p) p.price = u.price; if (c) { const was = +c.textContent.replace(/,/g, ''); c.textContent = fmt(u.price); FX.flash(c, u.price, was); } if (prev[u.symbol]) { const v = (u.price / prev[u.symbol] - 1) * 100; if (p) p.changePct = v; putChange(u.symbol, v); } }, () => {});
    H.onLeave(LP.followVisible(H.$$('tr[data-s]', el), r => r.dataset.s, sub));
  }
  async function fill() { await Promise.all([prices().catch(e => err(e.message)).then(() => { if (!gone) { paint(); settle(); } }), figures().then(() => { if (!gone && fig.at) for (const s of syms()) for (const c of cols()) if (W.isFigure(c) || c === 'earn') { const x = cell(s, c); if (x) x.innerHTML = text(s, c); } })]); if (gone) return; if (w.sort) draw(); else paint(); settle(); follow(); }

  // ---------- changes ----------
  const put = l => { w = { ...w, assets: l.map(symbol => ({ symbol })) }; };
  const moveTo = (s, to) => { const l = syms(), n = W.move(l, l.indexOf(s), to); if (n.join() === l.join()) return; const was = l; put(n); draw(); H.$(`[data-grip="${CSS.escape(s)}"]`, el)?.focus(); say(`${s} is number ${to + 1} of ${n.length}`); patch({ order: n, ...(w.sort ? { sort: null } : {}) }).catch(() => { put(was); draw(); }); };
  /** Dragging needs the member's own order; a sorted list takes its present order first. */
  const own1 = () => { if (w.sort) { put(order()); w.sort = null; draw(); say('Now in your own order'); } };
  const flagNext = (s, n = ((w.flags[s] || 0) + 1) % W.FLAGS.length) => { w.flags = { ...w.flags }; if (n) w.flags[s] = n; else delete w.flags[s]; const b = H.$(`[data-flag="${CSS.escape(s)}"]`, el), f = document.activeElement === b; if (b) { b.outerHTML = flag(s); if (f) H.$(`[data-flag="${CSS.escape(s)}"]`, el).focus(); } say(`${s}: ${W.FLAGS[n]}`); patch({ flags: { [s]: n } }).catch(() => {}); };
  const drop = async s => {
    const at = syms().indexOf(s), keep = { symbol: s, at, flag: w.flags[s], note: w.notes[s] }; await change(`${base}/assets/${enc(s)}`, { method: 'DELETE' }); q0.delete(s); if (mine) put(syms().filter(x => x !== s)); else return H.render(); draw(); follow(); say(`${s} removed`);
    FX.toast({ title: `${s} removed from ${w.name}`, ms: 8000, act: ['Undo', async () => { w = await change(base + '/assets', { body: keep }); if (gone) return; draw(); fill(); }] });
  };
  function note(s) {
    box(`<h2 id="wlDh">Note on <span data-no-tr>${esc(s)}</span></h2><textarea name="t" maxlength="${W.MAX_NOTE}" rows="4" aria-label="Note" placeholder="Why it is on your list, what you wait for">${esc(w.notes[s] || '')}</textarea>${END('<button type="button" class="small" data-ok>Save</button>')}`, d => { d.querySelector('[data-ok]').onclick = async () => { const t = d.querySelector('textarea').value; d.close(); try { await patch({ notes: { [s]: t } }); draw(); follow(); } catch { /* shown on the card */ } }; });
  }
  function alertBox(s) {
    const last = q0.get(s)?.price;
    box(`<h2 id="wlDh">Alert on <span data-no-tr>${esc(s)}</span></h2><p class="mu">${last == null ? 'No price right now.' : `Last price ${fmt(last)}.`} You get a notice when the price reaches your level. It places no order.</p><form><label>Price<input name="price" type="number" min="0" step="any" inputmode="decimal" required value="${last == null ? '' : +(last * 1.05).toFixed(last >= 1 ? 2 : 4)}"></label><div class="wl-q">${[-5, -2, 2, 5].map(p => `<button type="button" class="small ghost" data-p="${p}" ${last == null ? 'disabled' : ''}>${p > 0 ? '+' : ''}${p}%</button>`).join('')}</div><p class="mu" data-say></p><div class="err" role="status"></div><div class="row wl-end"><button type="button" class="small ghost" data-x>Close</button><button class="small">Set alert</button></div></form>`, d => {
      const f = d.querySelector('form'), i = f.price, tell = () => { d.querySelector('[data-say]').textContent = +i.value > 0 && last != null ? `Tells you when ${s} ${+i.value >= last ? 'rises to' : 'falls to'} ${fmt(+i.value)}.` : ''; }; tell(); i.oninput = tell;
      d.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { i.value = +(last * (1 + b.dataset.p / 100)).toFixed(last >= 1 ? 2 : 4); tell(); }; });
      f.onsubmit = async e => { e.preventDefault(); try { await H.api('/alerts', { body: { symbol: s, kind: 'price', op: last == null || +i.value >= last ? 'above' : 'below', price: +i.value } }); d.close(); FX.toast({ title: `Alert set on ${s}`, body: `At ${fmt(+i.value)}`, href: '#/schedule' }); } catch (x) { d.querySelector('.err').textContent = x.message; } };
    });
  }
  function more(s) {
    const l = syms(), i = l.indexOf(s), dis = lock ? 'disabled' : '';
    box(`<h2 id="wlDh" data-no-tr>${esc(s)}</h2><div class="wl-flags" role="group" aria-label="Color flag">${W.FLAGS.map((t, n) => `<button type="button" class="small ghost" data-set="${n}" aria-pressed="${(w.flags[s] || 0) === n}" ${dis}><i class="wl-dot f${n}" aria-hidden="true"></i>${t}</button>`).join('')}</div>
      <div class="wl-menu"><button type="button" class="ghost" data-do="note" ${dis}>${w.notes[s] ? 'Edit the note' : 'Write a note'}</button><button type="button" class="ghost" data-do="alert" ${dis}>Set a price alert</button><button type="button" class="ghost" data-wladd="${esc(s)}">Add to another list</button><button type="button" class="ghost" data-do="top" ${i && !lock ? '' : 'disabled'}>Move to the top</button><button type="button" class="ghost" data-do="end" ${i < l.length - 1 && !lock ? '' : 'disabled'}>Move to the end</button><button type="button" class="ghost" data-profile="${esc(s)}">About this symbol</button><button type="button" class="ghost" data-do="rm" ${dis}>Remove from this list</button></div>${END()}`, d => {
      d.onclick = e => { const n = e.target.closest('[data-set]'), k = e.target.closest('[data-do]')?.dataset.do; if (e.target.closest('[data-wladd],[data-profile]')) return d.close(); if (n) { d.close(); return flagNext(s, +n.dataset.set); } if (!k) return; d.close(); if (k === 'note') note(s); if (k === 'alert') alertBox(s); if (k === 'rm') drop(s).catch(x => err(x.message)); if (k === 'top' || k === 'end') { own1(); moveTo(s, k === 'top' ? 0 : l.length - 1); } };
    });
  }
  function columns() {
    let pick = [...cols()];
    const d = box(`<h2 id="wlDh">Columns of this list</h2><p class="mu">Up to ${W.MAX_COLS}. The arrows change their order.</p><ol class="wl-pick" data-on></ol><label>Find a column<input type="search" name="q" autocomplete="off"></label><div class="wl-all" data-all></div><label class="chk"><input type="checkbox" name="all"> Use these columns in all my lists</label><div class="err" role="status"></div><div class="row wl-end"><button type="button" class="small ghost" data-def>Usual columns</button><button type="button" class="small ghost" data-x>Close</button><button type="button" class="small" data-ok>Save</button></div>`);
    const show = () => {
      d.querySelector('[data-on]').innerHTML = pick.map((c, i) => `<li><span>${esc(W.colName(c))}</span><button type="button" class="small ghost" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move ${esc(W.colName(c))} earlier">↑</button><button type="button" class="small ghost" data-dn="${i}" ${i < pick.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(W.colName(c))} later">↓</button><button type="button" class="small ghost" data-un="${i}" ${pick.length > 1 ? '' : 'disabled'} aria-label="Remove ${esc(W.colName(c))}">✕</button></li>`).join('');
      const t = d.querySelector('[name=q]').value.trim().toLowerCase(); d.querySelector('[data-all]').innerHTML = W.COL_GROUPS.map(([g, l]) => { const x = l.filter(c => !pick.includes(c) && (!t || `${W.colName(c)} ${W.colAbout(c)}`.toLowerCase().includes(t))); return x.length ? `<h3>${esc(g)}</h3><div class="chips">${x.map(c => `<button type="button" data-add="${c}" title="${esc(W.colAbout(c))}" ${pick.length >= W.MAX_COLS ? 'disabled' : ''}>+ ${esc(W.colName(c))}</button>`).join('')}</div>` : ''; }).join('') || '<p class="mu">No column has that name.</p>';
    };
    show(); d.querySelector('[name=q]').oninput = show;
    d.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const D = b.dataset, i = +(D.up ?? D.dn ?? D.un); if (D.add) pick.push(D.add); if (D.up) pick = W.move(pick, i, i - 1); if (D.dn) pick = W.move(pick, i, i + 1); if (D.un) pick.splice(i, 1); if ('def' in D) pick = [...W.DEFAULT_COLS];
      if ('ok' in D) { b.disabled = true; try { const all = d.querySelector('[name=all]').checked; await patch({ cols: pick, ...(w.sort && W.colOk(w.sort.k) && !pick.includes(w.sort.k) ? { sort: null } : {}) }); if (all) for (const x of own) if (x.id !== id) await change('/watchlists/' + enc(x.id), { method: 'PATCH', body: { cols: pick } }); d.close(); fig.at = null; draw(); fill(); } catch (x) { b.disabled = false; d.querySelector('.err').textContent = x.message; } return; }
      if (D.add || D.up || D.dn || D.un || 'def' in D) { show(); (D.up ? d.querySelector(`[data-up="${i - 1}"]`) : D.dn ? d.querySelector(`[data-dn="${i + 1}"]`) : null)?.focus(); }
    });
  }
  function folder() {
    box(`<h2 id="wlDh">Folder and place of <span data-no-tr>${esc(w.name)}</span></h2><form><label>Folder<input name="folder" list="wlFs" maxlength="40" value="${esc(w.folder || '')}" placeholder="No folder" autocomplete="off"></label><datalist id="wlFs">${folders.map(f => `<option value="${esc(f)}">`).join('')}</datalist><p class="mu">Type a new name to make a folder. Leave it empty for none.</p>
      ${w.folder ? `<label class="chk"><input type="checkbox" name="ren"> Rename the folder for all its lists instead</label>` : ''}<div class="row"><button type="button" class="small ghost" data-mv="-1">Move this list earlier</button><button type="button" class="small ghost" data-mv="1">Move it later</button></div><div class="err" role="status"></div><div class="row wl-end"><button type="button" class="small ghost" data-x>Close</button><button class="small">Save</button></div></form>`, d => {
      const f = d.querySelector('form'), bad = x => { d.querySelector('.err').textContent = x.message; };
      f.onsubmit = async e => { e.preventDefault(); const to = f.folder.value; try { if (f.ren?.checked) await change('/watchlists/folder', { method: 'PUT', body: { from: w.folder, to } }); else await patch({ folder: to }); d.close(); H.render(); } catch (x) { bad(x); } };
      d.querySelectorAll('[data-mv]').forEach(b => { b.onclick = async () => { const ids = own.filter(x => x.id !== 'main').map(x => x.id), i = ids.indexOf(id), to = i + +b.dataset.mv; if (to < 0 || to >= ids.length) return bad({ message: 'It is already at that end.' }); try { await change('/watchlists/order', { method: 'PUT', body: { ids: W.move(ids, i, to) } }); d.close(); H.render(); } catch (x) { bad(x); } }; });
    });
  }
  function swipes() {
    const s = sw(), sel = (k, t, on) => `<label>${t}<select name="${k}">${Object.entries(W.SWIPES).map(([v, n]) => `<option value="${v}" ${v === on ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    box(`<h2 id="wlDh">Swiping a row</h2>${sel('r', 'To the right', s.r)}${sel('l', 'To the left', s.l)}<p class="mu">Also in Settings, under Display.</p>${END('<button type="button" class="small" data-ok>Save</button>')}`, d => { d.querySelector('[data-ok]').onclick = () => { DP.set({ [SWN.r]: d.querySelector('[name=r]').value, [SWN.l]: d.querySelector('[name=l]').value }); H.api('/prefs/display', { method: 'PUT', body: { value: DP.get() } }).catch(() => {}); d.close(); draw(); follow(); }; });
  }
  const ACT = { trade: s => { location.hash = '#/trade?symbol=' + enc(s); }, chart: s => { location.hash = '#/chart?symbol=' + enc(s); }, alert: alertBox, flag: s => flagNext(s) };

  function wire() {
    $('#add').onsubmit = async e => { e.preventDefault(); const l = H.form(e.target).symbol.split(/[\s,;]+/).filter(Boolean); try { const r = await change(base + '/assets', { body: mine ? { symbols: l } : { symbol: l[0] } }); if (!mine) return H.render(); w = r; $('#add input').value = ''; draw(); H.$('#add input', el).focus(); fill(); } catch (x) { err(x.message); } };
    if ($('#ren')) $('#ren').onclick = () => box(`<form><h2 id="wlDh">Rename watchlist</h2><label>Name<input name="name" value="${esc(w.name)}" maxlength="64" required></label><div class="err" role="status"></div><div class="row wl-end"><button type="button" class="small ghost" data-x>Close</button><button class="small">Save</button></div></form>`, d => { d.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await change(base, { body: { name: e.target.name.value }, method: 'PUT' }); d.close(); H.render(); } catch (x) { d.querySelector('.err').textContent = x.message; } }; });
    if ($('#del')) $('#del').onclick = () => box(`<h2 id="wlDh">Delete watchlist?</h2><p>Delete <b data-no-tr>${esc(w.name)}</b>${syms().length ? ` with its ${syms().length} symbols` : ''}?</p><div class="err" role="status"></div><div class="row wl-end"><button type="button" class="small ghost" value="no" data-x>Close</button><button type="button" class="small danger" value="yes" data-ok>Delete</button></div>`, d => {
      d.querySelector('[data-ok]').onclick = async () => { const keep = { name: w.name, symbols: syms(), folder: w.folder, cols: w.cols, sort: w.sort, flags: w.flags, notes: w.notes }; try { await change(base, { method: 'DELETE' }); d.close(); location.hash = '#/watchlists'; if (mine) FX.toast({ title: `${keep.name} deleted`, ms: 10000, act: ['Undo', async () => { const n = await H.api('/watchlists', { body: keep }); go(n.id); }] }); } catch (x) { d.querySelector('.err').textContent = x.message; } };
    });
    H.$$('[data-rm]', el).forEach(b => { b.onclick = () => { b.disabled = true; drop(b.dataset.rm).catch(x => { b.disabled = false; err(x.message); }); }; });
    if (!mine) return;
    $('#wlCols').onclick = columns; if ($('#wlSet')) $('#wlSet').onclick = folder; if ($('#wlSw')) $('#wlSw').onclick = swipes;
    $('#wlSort').onchange = e => { const [k, dir] = e.target.value.split('|'); w.sort = k ? { k, dir } : null; draw(); follow(); $('#wlSort').focus(); patch({ sort: w.sort }).catch(() => {}); };
    H.$$('[data-sort]', el).forEach(b => { b.onclick = () => { const k = b.dataset.sort, s = w.sort; w.sort = s?.k !== k ? { k, dir: k === 'symbol' ? 'up' : 'down' } : (s.dir === 'down') === (k !== 'symbol') ? { k, dir: k === 'symbol' ? 'down' : 'up' } : null; draw(); follow(); H.$(`[data-sort="${k}"]`, el)?.focus(); patch({ sort: w.sort }).catch(() => {}); }; });
    const body = H.$('tbody', el); if (!body || lock) return;
    body.onclick = e => { const f = e.target.closest('[data-flag]'), n = e.target.closest('[data-note]'), m = e.target.closest('[data-more]'); if (f) flagNext(f.dataset.flag); if (n) note(n.dataset.note); if (m) more(m.dataset.more); };
    body.onkeydown = e => { const g = e.target.closest('[data-grip]'), d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!g || !d) return; e.preventDefault(); const s = g.dataset.grip; own1(); moveTo(s, syms().indexOf(s) + d); };
    // Dragging a row by its dots, with a mouse, a pen or a finger. Escape puts it back.
    body.onpointerdown = e => {
      const g = e.target.closest('[data-grip]'); if (!g || e.button) return; e.preventDefault(); const s = g.dataset.grip; own1(); const T = H.$('tbody', el), r = tr(s), y0 = e.clientY, was = syms(); let y = y0, moved = false; r.classList.add('drag'); document.body.classList.add('ws-busy');
      const step = () => { const rows = [...T.children], i = rows.indexOf(r), b = r.getBoundingClientRect(), up = rows[i - 1]?.getBoundingClientRect(), dn = rows[i + 1]?.getBoundingClientRect(); if (up && y < up.top + up.height / 2) { r.previousElementSibling.before(r); moved = true; } else if (dn && y > dn.bottom - dn.height / 2) { r.nextElementSibling.after(r); moved = true; } if (y < 90) scrollBy(0, -12); else if (y > innerHeight - 70) scrollBy(0, 12); return b; };
      const mv = m => { y = m.clientY; step(); }, tick = setInterval(() => { if (y < 90 || y > innerHeight - 70) step(); }, 30), end = ok => { clearInterval(tick); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); removeEventListener('keydown', key, true); r.classList.remove('drag'); document.body.classList.remove('ws-busy'); const l = [...T.children].map(x => x.dataset.s); if (!ok || !moved) { if (moved) draw(); return; } put(l); say(`${s} is number ${l.indexOf(s) + 1} of ${l.length}`); patch({ order: l, sort: null }).catch(() => { put(was); draw(); }); };
      const up = () => end(true), no = () => end(false), key = k => { if (k.key === 'Escape') { k.preventDefault(); end(false); } }; addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no); addEventListener('keydown', key, true);
    };
    // MB-09: a swipe on a row. The page itself never moves sideways, and scrolling up or down is left alone.
    const S = sw(); if (S.r === 'off' && S.l === 'off') return; body.dataset.swipe = '1'; let t0 = null;
    body.addEventListener('touchstart', e => { const r = e.target.closest('tr'); t0 = r && e.touches.length === 1 && !e.target.closest('[data-grip]') ? { r, x0: e.touches[0].clientX, y0: e.touches[0].clientY, p: null } : null; }, { passive: true });
    body.addEventListener('touchmove', e => {
      if (!t0) return; const t = e.touches[0], p = W.pull({ ...t0, x1: t.clientX, y1: t.clientY }, innerWidth); if (!t0.p && !p) { if (Math.abs(t.clientY - t0.y0) > 12) t0 = null; return; } if (!p || S[p.side] === 'off') { t0.r.style.transform = ''; delete t0.r.dataset.sw; t0.p = null; return; }
      if (e.cancelable) e.preventDefault(); t0.p = p; t0.r.style.transform = `translateX(${Math.max(-150, Math.min(150, p.dx))}px)`; t0.r.dataset.sw = p.side + (p.on ? ' on' : ''); t0.r.style.setProperty('--sw', `"${W.SWIPES[S[p.side]]}"`);
    }, { passive: false });
    const done = ok => { if (!t0) return; const { r, p } = t0; t0 = null; r.style.transform = ''; delete r.dataset.sw; if (ok && p?.on) ACT[S[p.side]]?.(r.dataset.s); }; body.addEventListener('touchend', () => done(true)); body.addEventListener('touchcancel', () => done(false));
  }
  draw(); fill();
  // Another screen of this member changed a list, or a symbol was added from the quick window.
  const reread = async d => { if (gone || document.querySelector('dialog[open], .wltable tr.drag')) { again = d; return; } again = null; const l = await H.api('/watchlists').catch(() => null); if (!l || gone) return; const n = l.find(x => x.id === id), names = x => JSON.stringify(x.map(y => [y.id, y.name, y.folder])); if (mine && (!n || names(l) !== names(own))) return H.render(); if (n && JSON.stringify(n) !== JSON.stringify(w)) { const same = JSON.stringify([n.assets, n.cols]) === JSON.stringify([w.assets, w.cols]); w = n; draw(); follow(); if (!same) fill(); if (d.device !== undefined) sayChanged(d, 'Watchlist'); } };
  let again = null; const later = setInterval(() => { if (again) reread(again); }, 2000), local = () => reread({}); H.onLeave(() => clearInterval(later));
  if (mine) { H.onLeave(onSync('watchlists', reread)); document.addEventListener('bo:watch', local); H.onLeave(() => document.removeEventListener('bo:watch', local)); }
}
