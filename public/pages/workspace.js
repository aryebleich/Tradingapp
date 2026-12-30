// WS-01: the Workspace (#/workspace): boards of charts and panels the member drags, resizes, links and keeps. The layout
// rules and chart math are in ws-core.js, the drawing in ws-charts.js. Saved to the account (GET/PUT /api/prefs/boards).
import * as W from '../ws-core.js';
import { draw as drawChart, rowsOf, zoomable, px, picture, MINE } from '../ws-charts.js';
import { read as myTrades } from '../chart-orders.js';
import * as M from '../ws-panels.js';
const { PICTURES } = M;
import { INDICATORS, GROUPS, byId } from '../indicators.js';
import { PRESETS, presetSpec, colName, show as showFig } from '../scan-core.js';
import { ladderCard, wireLadder } from './ladder.js';
import { freshBadge } from '../fresh.js';
import { toast } from '../fx.js';
import { onSync, savedAt, savedText, sayReplaced, sayChanged } from '../sync.js'; // A-10
import { windows, applyEdits, content } from '../ws-windows.js'; // U-08
let H;
export function registerWorkspace(routes, helpers) { H = helpers; routes.workspace = workspace; }
const ROW = 40, GAP = 12, LINKS = ['No link', 'Blue', 'Orange', 'Green', 'Purple'], REFRESH = 60e3, LIVE = new Set(['chart', 'watch', 'heat', 'movers', 'positions', 'orders', 'posmap', 'alloc', 'posbars', 'equity', 'scan', 'saved']), CANVAS = new Set(['chart', 'equity']);
const ic = d => `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { fold: ic('<path d="m5 12 5-5 5 5"/>'), out: ic('<path d="M11 4h5v5M16 4l-7 7M14 12v4H4V6h4"/>'), grip: '<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="7" cy="5" r="1.5"/><circle cx="13" cy="5" r="1.5"/><circle cx="7" cy="10" r="1.5"/><circle cx="13" cy="10" r="1.5"/><circle cx="7" cy="15" r="1.5"/><circle cx="13" cy="15" r="1.5"/></svg>', set: ic('<path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/>'), big: ic('<path d="M12 3h5v5M17 3l-6 6M8 17H3v-5M3 17l6-6"/>'), del: ic('<path d="M5 5l10 10M15 5L5 15"/>'), add: ic('<path d="M10 4v12M4 10h12"/>'), undo: ic('<path d="M7 5 3 9l4 4M3 9h9a5 5 0 0 1 0 10" transform="translate(0 -2)"/>'), lock: ic('<rect x="4" y="9" width="12" height="8" rx="2"/><path d="M7 9V6a3 3 0 0 1 6 0v3"/>'), full: ic('<path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/>'), all: ic('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>') };
const thumb = l => { const h = Math.max(1, W.bottom(l)); return `<svg class="ws-th" viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">${l.map(p => `<rect x="${p.x * 10 + 1}" y="${(p.y / h * 64 + 1).toFixed(1)}" width="${p.w * 10 - 2}" height="${Math.max(2, p.h / h * 64 - 2).toFixed(1)}" rx="2"/>`).join('')}</svg>`; };
const narrow = () => matchMedia('(max-width: 899px)').matches;

// ---------- prices, shared by every panel ----------
const kept = new Map();
async function load(sym, tf, long) {
  const days = long ? 3650 : W.TFS[tf][1], start = new Date(Date.now() - days * 864e5).toISOString(), daily = ['1Day', '1Week', '1Month'].includes(tf);
  try {
    const d = await H.api(`/alpaca/data/bars?symbols=${encodeURIComponent(sym)}&timeframe=${tf}&start=${start}&limit=5000`), r = d[sym] || Object.values(d)[0];
    if (r?.length) return { bars: r.map(x => ({ t: daily ? Math.floor(Date.parse(x.t) / 864e5) * 864e5 : Date.parse(x.t), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0 })), ohlc: true };
  } catch { /* the closes below */ }
  if (!daily) throw new Error('Prices for this timeframe aren\'t available right now. Try 1D.');
  const p = (await H.api(`/code/prices?symbols=${encodeURIComponent(sym)}&start=${start.slice(0, 10)}`))[sym]; if (!p?.close?.length) throw new Error(`No prices for ${sym}`);
  const b = p.close.map((c, i) => { const o = p.close[i - 1] ?? c; return { t: Date.parse(p.dates[i]), o, h: Math.max(c, o), l: Math.min(c, o), c, v: 0 }; });
  return { bars: tf === '1Day' ? b : W.group(b, tf), ohlc: false, sample: p.source === 'synthetic' };
}
function bars(sym, tf, long) {
  const k = `${sym}|${tf}|${long ? 1 : 0}`, x = kept.get(k); if (x && Date.now() - x.at < REFRESH - 5e3) return x.p;
  if (kept.size > 80) kept.clear(); const p = load(sym, tf, long); kept.set(k, { at: Date.now(), p }); p.catch(() => kept.delete(k)); return p;
}

const ROOMS = 4; // P-06: the last boards stay built, so switching only swaps panels
let scanMeta = null;
async function workspace(view, q) {
  const esc = H.esc, $ = s => H.$(s, view), indOk = id => !!byId(id), [saved, old, lists, accts, myPanels] = await Promise.all([H.api('/prefs/boards'), H.api('/prefs/workspace').catch(() => ({})), H.api('/watchlists').catch(() => []), H.accounts().catch(() => []), H.api('/scanners/panels').then(r => r.panels || [], () => [])]);
  let st = W.cleanBoards(saved.value, indOk);
  if (!saved.value) { const o = W.fromOld(old.value); st.boards = [W.fromTemplate('everyday'), ...(o ? [o] : [])]; st.on = (o || st.boards[0]).id; }
  if (!st.boards.length) { st.boards = [W.fromTemplate('everyday')]; st.on = st.boards[0].id; }
  // U-08: a window that shows one panel of a board, linked to the board's own window.
  const pop = q?.get('pop') || null; if (pop) { const b = st.boards.find(x => x.id === q.get('board')); if (b) st.on = b.id; document.body.classList.add('popout', 'ws-pop'); H.onLeave(() => document.body.classList.remove('popout', 'ws-pop')); }
  const board = () => st.boards.find(b => b.id === st.on) || st.boards[0], panel = id => board().panels.find(p => p.id === id), rooms = new Map(); // board id -> its panels and charts, kept while another board is open
  let els = new Map(), charts = new Map();
  let undo = [], timer = 0, big = null, drag = null, gone = false;
  view.innerHTML = `<div class="pagehead"><h1>Workspace</h1></div>
    <div class="ws-bar"><div class="ws-strip" id="wsTabs" role="group" aria-label="Boards"></div><button type="button" class="ws-b" id="wsNew" aria-label="New board" title="New board">${ICON.add}</button><button type="button" class="ws-b" id="wsAll" title="All boards">${ICON.all}<span id="wsN"></span></button><span class="mu small-print" id="wsSaved" role="status"></span><div class="ws-act"><button type="button" class="ws-b" id="wsUndo" aria-label="Undo" disabled title="Undo">${ICON.undo}<span>Undo</span></button><button type="button" class="ws-b" id="wsWin" hidden></button><button type="button" class="ws-b" id="wsLock">${ICON.lock}<span></span></button><button type="button" class="ws-b" id="wsFull" aria-label="Full screen">${ICON.full}<span>Full screen</span></button><button type="button" id="wsAdd" aria-expanded="false" aria-controls="wsPal">${ICON.add}<span>Add panel</span></button></div></div>
    <section class="card ws-pal" id="wsPal" hidden aria-label="Add a panel"></section><div class="ws-board" id="ws"></div><p class="mu small-print" id="wsHelp"></p><div class="sr-only" aria-live="polite" id="wsSay"></div>`;
  const ws = $('#ws'), say = t => { $('#wsSay').textContent = t; };

  // ---------- keeping ----------
  // Saved a moment after a change, one request at a time. Without a connection the change waits here and goes out when it is back.
  let dirty = false, busy = false, later = null; const tell = t => { const e = $('#wsSaved'); if (e) e.textContent = t; };
  const send = async () => {
    clearTimeout(timer); timer = 0; if (pop) return; dirty = true; if (busy) return; busy = true; tell('Saving');
    try { while (dirty) { dirty = false; const r = await H.api('/prefs/boards', { method: 'PUT', body: { value: st } }); if (!gone) sayReplaced(r.replaced, 'your boards', async () => { mark(); renew((await H.api('/prefs/boards')).value); }); } tell('Saved'); } catch (e) { dirty = true; tell(`Not saved: ${e.message}`); }
    busy = false;
  };
  const save = () => { WIN.changed(); clearTimeout(timer); timer = setTimeout(send, 600); };
  /** Before a change: what Undo goes back to. */
  const mark = () => { undo.push(JSON.stringify(st)); if (undo.length > 30) undo.shift(); $('#wsUndo').disabled = false; };
  /** The panel objects stay the ones the charts and notes hold. */
  const setPanels = l => { const was = board().panels; board().panels = l.map(z => { const o = was.find(k => k.id === z.id); return o ? Object.assign(o, z) : z; }); };
  /** Boards from another screen. This one stays on its own board, and what did not change keeps its panels and charts. */
  function renew(v) {
    const n = W.cleanBoards(v, indOk), cur = board(); if (!n.boards.length) return false;
    if (pop) { const b = n.boards.find(x => x.id === cur.id), z = b?.panels.find(x => x.id === pop), o = panel(pop); if (b) n.on = b.id; st = n; if (z && o && content(z) === content(o)) b.panels[b.panels.indexOf(z)] = o; else build(); WIN.learn(); return true; }
    n.boards = n.boards.map(b => { const o = st.boards.find(x => x.id === b.id); return o && JSON.stringify(o) === JSON.stringify(b) ? o : b; }); if (n.boards.some(b => b.id === cur.id)) n.on = cur.id; st = n;
    for (const [id, r] of [...rooms]) if (!st.boards.includes(r.board)) { drop(r); rooms.delete(id); }
    if (st.boards.includes(cur)) { place(); bar(); return false; } build(true); WIN.changed(); return true;
  }

  // ---------- windows ----------
  const WIN = windows({
    pop, panels: () => board().panels, boardId: () => board().id, exists: (b, p) => !!st.boards.find(x => x.id === b)?.panels.some(x => x.id === p),
    onEdit(id, l) { const b = st.boards.find(x => x.id === id); if (!b || gone) return; const old = JSON.stringify(st), hit = applyEdits(b, l, z => W.cleanPanel(z, indOk)); if (!hit.length) return; if (!pop) { undo.push(old); if (undo.length > 30) undo.shift(); } if (b === board()) hit.forEach(remake); else if (rooms.has(id)) { drop(rooms.get(id)); rooms.delete(id); } if (pop) { if (hit.some(p => p.id === pop)) document.title = `${title(panel(pop))} | Brightolio`; } else { bar(); clearTimeout(timer); timer = setTimeout(send, 600); } },
    onState(ids) { if (gone) return; for (const p of board().panels) if (ids.includes(p.id)) remake(p); },
    // No board is open to keep this window's change: it is put on the saved boards from here.
    async alone(id, l) { try { const n = W.cleanBoards((await H.api('/prefs/boards')).value, indOk); if (applyEdits(n.boards.find(x => x.id === id), l, z => W.cleanPanel(z, indOk)).length) await H.api('/prefs/boards', { method: 'PUT', body: { value: n } }); } catch (e) { toast({ kind: 'reject', title: 'Not saved', body: e.message }); } },
  });

  // ---------- placing ----------
  const cell = () => (ws.clientWidth + GAP) / W.COLS;
  function place(list = board().panels, live = null) {
    if (big && !list.some(p => p.id === big)) big = null; ws.classList.toggle('one', narrow()); ws.classList.toggle('locked', st.lock); ws.classList.toggle('hasbig', !!big); if (pop) return;
    if (narrow()) { let i = 0; for (const p of W.phoneOrder(list)) { const e = els.get(p.id); if (!e) continue; e.style.cssText = `order:${i++};height:${p.f ? 48 : Math.max(p.t === 'risk' ? 160 : 260, p.h * ROW - GAP)}px`; } ws.style.height = ''; }
    else { const c = cell(); for (const p of list) { const e = els.get(p.id); if (e && p.id !== live) e.style.cssText = `left:${p.x * c}px;top:${p.y * ROW}px;width:${p.w * c - GAP}px;height:${p.f ? 44 : p.h * ROW - GAP}px`; } ws.style.height = Math.max(240, W.bottom(list) * ROW) + 'px'; }
    for (const [id, e] of els) { const on = id === big; if (on === e.classList.contains('big')) continue; e.classList.toggle('big', on); if (!e.showPopover) continue; if (on) { e.popover = 'manual'; e.showPopover(); } else e.removeAttribute('popover'); } // on top of everything, wherever the board sits
  }
  const redraw = () => charts.forEach(c => c.draw());

  // ---------- one panel ----------
  const opts = (o, on) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${k === on ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const kindOpts = on => W.KIND_GROUPS.map(g => `<optgroup label="${esc(g)}">${opts(Object.fromEntries(Object.entries(W.KINDS).filter(([, k]) => k.group === g).map(([k, v]) => [k, v.name])), on)}</optgroup>`).join('');
  const scanOf = p => PRESETS[p.q] || PRESETS.unusual, savedOf = p => myPanels.find(x => x.id === p.sp) || (p.sp ? null : myPanels[0]), linkable = p => W.TYPES[p.t].sym || W.TYPES[p.t].list || p.t === 'scan' || p.t === 'saved';
  const title = p => (p.t === 'saved' ? savedOf(p)?.name || W.TYPES.saved.name : p.t === 'scan' ? `Scanner, ${scanOf(p).name}` : p.t === 'chart' ? `${W.KINDS[p.k].name}, ${p.s}` : W.TYPES[p.t].name + (p.s ? `, ${p.s}` : ''));
  function head(p) {
    const T = W.TYPES[p.t];
    return `<div class="wp-h"><button type="button" class="wp-grip" data-grip aria-label="Move ${esc(title(p))}. Arrow keys move it, Shift and arrow keys resize it.">${ICON.grip}</button>${T.sym ? `<input class="wsym" value="${esc(p.s)}" aria-label="Symbol" maxlength="16" autocomplete="off" spellcheck="false" data-no-tr>` : T.list ? '' : p.t === 'saved' && myPanels.length ? '' : p.t === 'scan' ? `<select class="wp-q" aria-label="Scan">${opts(Object.fromEntries(Object.entries(PRESETS).map(([k, x]) => [k, x.name])), p.q)}</select>` : `<b class="wp-t">${esc(T.name)}</b>`}
      ${p.t === 'chart' ? `<select class="wp-k" aria-label="Chart type">${kindOpts(p.k)}</select>${W.KINDS[p.k].day ? '' : `<select class="wp-tf" aria-label="Timeframe">${opts(Object.fromEntries(Object.entries(W.TFS).map(([k, v]) => [k, v[0]])), p.tf)}</select>`}` : T.sym ? `<b class="wp-t wide">${esc(T.name)}</b>` : ''}
      ${T.list ? `<select class="wp-l" aria-label="${esc(T.name)}: list">${opts(Object.fromEntries(lists.map(l => [l.id, l.name])), p.l)}</select>` : ''}
      ${p.t === 'saved' && myPanels.length ? `<select class="wp-sp" aria-label="Your panel" data-no-tr>${savedOf(p) ? '' : '<option value="">Choose</option>'}${opts(Object.fromEntries(myPanels.map(x => [x.id, x.name])), savedOf(p)?.id)}</select>` : ''}
      ${p.t === 'posbars' ? `<select class="wp-m" aria-label="Gain and loss">${opts({ open: 'Since bought', day: 'Today' }, p.m)}</select>` : ''}
      <span class="wp-b">${linkable(p) ? `<button type="button" class="wp-link g${p.g}" data-link title="Linked panels change symbol together" aria-label="Link color: ${LINKS[p.g]}"></button>` : ''}<button type="button" data-set aria-label="Settings of ${esc(title(p))}" aria-expanded="false">${ICON.set}</button><button type="button" data-fold aria-expanded="${!p.f}" aria-label="${p.f ? 'Open' : 'Fold'} ${esc(title(p))}">${ICON.fold}</button>${WIN.can ? `<button type="button" data-out aria-label="Open ${esc(title(p))} in its own window" title="In its own window">${ICON.out}</button>` : ''}<button type="button" data-big aria-label="Make it big or small again">${ICON.big}</button><button type="button" data-del aria-label="Remove ${esc(title(p))}">${ICON.del}</button></span></div>`;
  }
  const shell = p => `${head(p)}<div class="wp-set" hidden></div><div class="wp-body"></div>${['e', 's', 'se', 'w', 'sw'].map(d => `<i class="wp-r r-${d}" data-r="${d}" aria-hidden="true"></i>`).join('')}`;
  function make(p) {
    const e = document.createElement('section'); e.className = 'card wpanel'; e.dataset.id = p.id; e.setAttribute('aria-label', title(p)); e.classList.toggle('fold', !!p.f); e.innerHTML = shell(p); els.set(p.id, e); ws.append(e); return e;
  }
  const remake = p => { const e = els.get(p.id); if (!e) return; charts.get(p.id)?.stop(); charts.delete(p.id); e.classList.toggle('fold', !!p.f); e.setAttribute('aria-label', title(p)); e.innerHTML = shell(p); fill(p); };
  const drop = r => { r.charts.forEach(c => c.stop()); r.els.forEach(e => e.remove()); };
  /** Draws the open board new. keepRooms: the other boards kept in memory are still right. */
  function build(keepRooms) {
    if (!keepRooms) { rooms.forEach(drop); rooms.clear(); } rooms.delete(board().id);
    charts.forEach(c => c.stop()); charts.clear(); els.clear(); ws.innerHTML = ''; big = null;
    if (pop) { const p = panel(pop); if (!p) { ws.innerHTML = '<p class="ws-empty mu">This panel is no longer on the board. You can close this window.</p>'; return; } delete p.f; make(p); fill(p); document.title = `${title(p)} | Brightolio`; return; }
    if (!board().panels.length) ws.innerHTML = '<p class="ws-empty mu">This board is empty. Press "Add panel".</p>';
    for (const p of board().panels) make(p); place(); for (const p of board().panels) fill(p); bar();
  }
  /** P-06: another board. The panels and charts of the one before stay in memory; only the panels are swapped, then the prices are read again. */
  function swap(id) {
    const cur = board(); if (els.size) { for (const [k, c] of charts) if (c.live) { c.stop(); charts.delete(k); const b = els.get(k)?.querySelector('.wp-body'); if (b) delete b.dataset.done; } els.forEach(e => e.remove()); rooms.set(cur.id, { board: cur, els, charts }); }
    big = null; st.on = id; const r = rooms.get(id); rooms.delete(id); while (rooms.size >= ROOMS) { const [k, x] = rooms.entries().next().value; drop(x); rooms.delete(k); }
    if (!r || r.board !== board()) { els = new Map(); charts = new Map(); build(true); WIN.learn(); return; }
    els = r.els; charts = r.charts; ws.innerHTML = ''; ws.append(...els.values()); place(); redraw(); bar(); WIN.learn(); for (const p of board().panels) if (p.t !== 'notes' && p.t !== 'ticket') fill(p, true);
  }
  /** The open board's tab stays in view, also when the row gets narrower. */
  function seeTab() { const strip = $('#wsTabs'), on = H.$('.on', strip); if (on && (on.offsetLeft < strip.scrollLeft || on.offsetLeft + on.offsetWidth > strip.scrollLeft + strip.clientWidth)) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2; }
  function bar() {
    $('#wsTabs').innerHTML = st.boards.map(b => `<button type="button" data-b="${b.id}" draggable="true" class="${b.id === board().id ? 'on' : ''}" aria-pressed="${b.id === board().id}" data-no-tr>${esc(b.name)}</button>`).join('');
    seeTab();
    $('#wsN').textContent = st.boards.length; $('#wsAll').setAttribute('aria-label', `All boards: ${st.boards.length}. Open, rename, copy, order or delete.`);
    H.$('span', $('#wsLock')).textContent = st.lock ? 'Unlock' : 'Lock'; $('#wsLock').setAttribute('aria-label', st.lock ? 'Unlock the board' : 'Lock the board'); $('#wsLock').setAttribute('aria-pressed', String(st.lock)); $('#wsAdd').disabled = st.lock; $('#wsUndo').disabled = !undo.length;
    $('#wsHelp').textContent = st.lock ? 'The board is locked: panels stay where they are.' : narrow() ? 'Drag the dots to change the order. Pull the bottom edge to change the height.' : 'Drag the dots to move a panel and any edge to resize it. On a chart, scroll to zoom and drag to go back in time. Drag a symbol from a list onto a chart to open it there.';
  }

  // ---------- symbols and links ----------
  function setSym(p, s) {
    s = String(s || '').trim().toUpperCase(); const inp = els.get(p.id)?.querySelector('.wsym'); if (!W.symOk(s)) { if (inp) inp.value = p.s; return; }
    mark(); const all = p.g ? board().panels.filter(q => q.g === p.g && q.s) : [p]; for (const q of all) { if (q.s === s) { const e = els.get(q.id)?.querySelector('.wsym'); if (e) e.value = s; continue; } q.s = s; remake(q); } save(); bar();
  }
  /** A symbol tapped in a list: linked panels show it; without a link the first chart does. */
  const pick = (p, s) => { const to = p.g ? board().panels.find(q => q.g === p.g && q.s) : board().panels.find(q => q.t === 'chart'); if (to) setSym(to, s); else location.hash = '#/chart?symbol=' + encodeURIComponent(s); };
  const bodyOf = p => els.get(p.id)?.querySelector('.wp-body'), alive = (p, b) => !gone && b?.isConnected && panel(p.id) === p;

  // ---------- what panels show ----------
  async function fill(p, again) {
    const b = bodyOf(p); if (!b || p.f) return;
    if (WIN.out(p.id)) { charts.get(p.id)?.stop(); charts.delete(p.id); delete b.dataset.done; if (!b.querySelector('[data-back]')) b.innerHTML = '<div class="wp-away"><p>This panel is open in its own window.</p><button type="button" class="small" data-back>Bring it back</button></div>'; return; }
    again = again && b.dataset.done === '1'; if (!again && !CANVAS.has(p.t) && p.t !== 'notes') b.innerHTML = '<p class="mu">Loading</p>';
    try { await SHOW[p.t](p, b, again); if (alive(p, b)) b.dataset.done = '1'; } catch (e) { if (alive(p, b) && !(again && b.children.length)) b.innerHTML = `<p class="mu">${esc(e.message)}</p>`; }
  }
  // R-04: a list says where its prices come from and how fresh they are.
  let from = ''; const quotes = async p => {
    const path = `/watchlists/${encodeURIComponent(lists.some(l => l.id === p.l) ? p.l : 'main')}/prices`, l = await H.api(path), old = savedAt(path), one = l.find(y => y.price != null); from = old ? `<p class="wp-from mu">Prices saved ${esc(savedText(old))}</p>` : one ? `<p class="wp-from">${freshBadge(one.freshness, one.source || '')}</p>` : '';
    return l.map(x => ({ s: x.symbol, v: x.price, c: x.price == null ? null : x.changePct }));
  };
  // the account, asked for once however many panels show it
  let acct = null; const mine = () => H.state.account || 'paper', account = () => { const id = mine(); if (acct && acct.id === id && Date.now() - acct.at < 20e3) return acct.p; const p = H.api('/account?account=' + encodeURIComponent(id)); const own = acct = { id, at: Date.now(), p }; p.then(v => { own.got = v?.positions || []; }, () => { acct = null; }); return p; };
  const where = a => `<p class="wp-from mu">${esc(accts.find(x => x.id === mine())?.label || accts.find(x => x.id === mine())?.name || (mine() === 'paper' ? 'Paper account' : 'Your account'))}${/sample/i.test(a.priceInfo?.label || '') ? '. Sample prices, not real.' : ''}</p>`;
  const none = '<p class="mu">No positions in this account. They show here after you buy something.</p>';
  /** A panel that is drawn again when its size changes. */
  const sized = (p, b, paint) => { charts.get(p.id)?.stop(); const ro = new ResizeObserver(() => { if (b.isConnected) paint(); }); charts.set(p.id, { draw: paint, point() {}, stop: () => ro.disconnect() }); ro.observe(b); paint(); };
  const row = (a, b, c = '') => `<li><span>${a}</span><span class="num">${b}</span>${c}</li>`;
  const SHOW = {
    chart: chartPanel, equity: chartPanel,
    async posmap(p, b) {
      const a = await account(); if (!alive(p, b)) return; const l = (a.positions || []).map(M.holding).filter(x => x.value > 0); if (!l.length) { charts.get(p.id)?.stop(); charts.delete(p.id); b.innerHTML = none; return; }
      const t = M.today(l); b.innerHTML = `<div class="wm-top"><b>${H.money(l.reduce((s, x) => s + x.value, 0))}</b>${t ? `<span class="${H.cls(t.day)}">${t.day > 0 ? '+' : ''}${H.money(t.day)}${t.pct == null ? '' : ` (${H.pct(t.pct, 2)})`} today</span>` : '<span class="mu">Today\'s moves are not available right now, so the tiles have no color.</span>'}${M.mapKey()}</div><div class="wm" role="group" aria-label="Your positions by market value"></div>${where(a)}`;
      const m = H.$('.wm', b); let was = ''; sized(p, b, () => { const w = m.clientWidth, h = m.clientHeight; if (w > 20 && h > 20 && was !== `${w}|${h}`) { was = `${w}|${h}`; const f = m.contains(document.activeElement) ? document.activeElement.dataset.pick : null; m.innerHTML = M.mapHtml(l, w, h); if (f) H.$$('[data-pick]', m).find(x => x.dataset.pick === f)?.focus(); } });
    },
    async alloc(p, b) { const a = await account(); if (!alive(p, b)) return; const s = M.shares((a.positions || []).map(M.holding), Number(a.cash) || 0); b.innerHTML = s.length ? M.ringHtml(s) + where(a) : none; },
    async posbars(p, b) {
      const a = await account(); if (!alive(p, b)) return; const r = M.gainRows((a.positions || []).map(M.holding), p.m);
      b.innerHTML = !r.length ? none : (r.some(x => x.v != null) ? M.barsHtml(r) : `<p class="mu">${p.m === 'day' ? 'Today\'s moves are' : 'Gains are'} not available right now.</p>`) + where(a);
    },
    async movers(p, b) { const r = M.moveRows(await quotes(p)); if (!alive(p, b)) return; b.innerHTML = r.length ? M.barsHtml(r) + from : '<p class="mu">No price changes for this list right now. <a href="#/watchlists">Edit the list</a></p>'; },
    async watch(p, b) {
      const q = await quotes(p); if (!alive(p, b)) return;
      b.innerHTML = q.length ? `<ul class="wp-list">${q.map(x => `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.s)}" data-no-tr>${esc(x.s)}</button><span class="num">${px(x.v)}</span><span class="num ${H.cls(x.c)}">${x.c == null ? '-' : H.pct(x.c, 2)}</span></li>`).join('')}</ul>${from}<a href="#/watchlists?id=${encodeURIComponent(p.l)}">Edit the list</a>` : '<p class="mu">This list is empty. <a href="#/watchlists">Add symbols</a></p>';
    },
    async heat(p, b) {
      const q = (await quotes(p)).sort((x, y) => (y.c ?? -99) - (x.c ?? -99)); if (!alive(p, b)) return;
      b.innerHTML = q.length ? `<div class="wp-heat">${q.map(x => `<button type="button" draggable="true" data-pick="${esc(x.s)}" class="${x.c == null ? '' : x.c >= 0 ? 'u' : 'd'}" style="--t:${x.c == null ? 0 : Math.round(12 + Math.min(1, Math.abs(x.c) / 4) * 48)}%"><b data-no-tr>${esc(x.s)}</b><span>${x.c == null ? '-' : H.pct(x.c, 2)}</span></button>`).join('')}</div>${from}` : '<p class="mu">This list is empty.</p>';
    },
    // The ready-made scans of the Scanner page, with its own figures and times.
    async scan(p, b) {
      scanMeta ||= await H.api('/scanners/market/meta'); const P = scanOf(p), spec = presetSpec(PRESETS[p.q] ? p.q : 'unusual', {}, scanMeta.liquid); if (!scanMeta.ready) { spec.list = 'mega'; scanMeta = null; }
      const d = await H.api('/scanners/market/run', { body: { spec } }); if (!alive(p, b)) return; const f = P.sort[0], k = f === 'change' ? 'price' : f, rows = (d.rows || []).slice(0, 40);
      const src = d.source === 'sample' ? `${freshBadge('synthetic')} Sample prices, not real.` : `${freshBadge(d.live ? (scanMeta?.fast ? 'realtime' : 'delayed') : 'close')} ${d.at ? new Date(d.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}`;
      b.innerHTML = `${P.risk ? `<p class="wp-from"><b>Extra risk.</b> ${esc(P.risk)}</p>` : ''}${rows.length ? `<ul class="wp-list"><li class="wp-lh"><span>Symbol</span><span class="num">${esc(colName(k))}</span><span class="num">Today</span></li>${rows.map(x => `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.s)}" title="${esc(x.name || '')}" data-no-tr>${esc(x.s)}</button><span class="num">${x[k] == null ? '-' : esc(showFig(k, x[k]))}</span><span class="num ${H.cls(x.change)}">${x.change == null ? '-' : H.pct(x.change, 2)}</span></li>`).join('')}</ul>` : `<p class="mu">${esc(d.message || 'Nothing matches right now.')}</p>`}${rows.length || d.source === 'sample' ? `<p class="wp-from">${src}</p>` : ''}<a href="#/scanner">Open the Scanner</a>`;
    },
    // WS-02: a panel the member made on the Scanner page, with its own rule.
    async saved(p, b) {
      const s = savedOf(p); if (!s) { b.innerHTML = `<p class="mu">${myPanels.length ? 'That panel is no longer there. Choose another one above.' : 'You have no panels yet. On the Scanner page, describe the stocks you look for in one sentence and save it.'}</p><a href="#/scanner">Open the Scanner</a>`; return; }
      const d = await H.api(`/scanners/panels/${s.id}/list`), r = d.result, k = d.spec.sort; if (!alive(p, b)) return; const { figure, HEAD } = await import('../panels.js'), col = k === 'change' ? 'price' : k;
      b.innerHTML = `<p class="wp-from">${esc((d.rule || []).join(', '))}</p>${r.risk ? `<p class="wp-from"><b>Extra risk.</b> ${esc(r.risk)}</p>` : ''}${r.rows.length ? `<ul class="wp-list"><li class="wp-lh"><span>Symbol</span><span class="num">${esc(HEAD[col])}</span><span class="num">Today</span></li>${r.rows.map(x => `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.symbol)}" data-no-tr>${esc(x.symbol)}</button><span class="num">${esc(figure(col, x.at[col], H.money))}</span><span class="num ${H.cls(x.at.change)}">${x.at.change == null ? '-' : H.pct(x.at.change, 2)}</span></li>`).join('')}</ul>` : '<p class="mu">Nothing matches right now.</p>'}<p class="wp-from">${/synthetic|sample/.test(r.source || '') ? `${freshBadge('synthetic')} Sample prices, not real. ` : ''}${r.instead ? esc(r.instead) + ' ' : ''}Read ${new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${r.source ? ', ' + esc(r.source) : ''}</p><a href="#/scanner">Open the Scanner</a>`;
    },
    // A press fills the ticket of the same symbol on this board. It sends nothing.
    async ladder(p, b, again) {
      if (again) return; b.innerHTML = ladderCard(p.s); const card = b.firstElementChild; card.removeAttribute('id'); card.classList.remove('card'); H.$('h2', card).remove();
      const stop = wireLadder(card, { api: H.api, symbol: p.s, account: mine(), crypto: p.s.includes('/'), ticket: () => { const t = board().panels.find(x => x.t === 'ticket' && x.s === p.s && !WIN.out(x.id)); if (t?.f) fold(t); return t && els.get(t.id)?.querySelector('form.wt'); } }); charts.set(p.id, { live: true, draw() {}, point() {}, stop });
    },
    async positions(p, b) {
      const a = await account(); if (!alive(p, b)) return;
      b.innerHTML = `${a.positions?.length ? `<ul class="wp-list">${a.positions.map(x => { const g = x.pnl ?? null; return `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.symbol)}" data-no-tr>${esc(x.symbol)}</button><span class="num">${H.money(x.value)}</span><span class="num ${H.cls(g)}">${g == null ? '' : H.money(g)}</span></li>`; }).join('')}</ul>` : '<p class="mu">No positions in this account.</p>'}<a href="#/positions">All positions</a>`;
    },
    async orders(p, b) {
      const l = await H.api('/orders?account=' + encodeURIComponent(H.state.account || 'paper')); if (!alive(p, b)) return; const o = (Array.isArray(l) ? l : l.orders || []).slice(0, 30);
      b.innerHTML = `${o.length ? `<ul class="wp-list">${o.map(x => row(`<b data-no-tr>${esc(x.symbol)}</b> ${esc(x.side || '')}`, esc(x.qty != null ? String(+(+x.qty).toFixed(4)) : x.notional ? H.money(x.notional) : ''), `<span class="mu">${esc(x.status || '')}</span>`)).join('')}</ul>` : '<p class="mu">No orders in this account.</p>'}<a href="#/orders">All orders</a>`;
    },
    async news(p, b, again) {
      const { newsList } = await import('./newsfeed.js'); if (!alive(p, b)) return; if (again && b.nf?.s === p.s) return b.nf.load(true); b.nf?.stop(); b.innerHTML = ''; // new items arrive by themselves
      b.nf = Object.assign(newsList(H, b, () => ({ scope: 'sym', symbols: p.s, kinds: ['news', 'filing'] })), { s: p.s }); H.onLeave(b.nf.stop); await b.nf.load();
    },
    async risk(p, b) {
      const r = await H.api('/risk'); if (!alive(p, b)) return;
      b.innerHTML = `<p>${r.settings.kill ? '<span class="pill warn">Kill switch on</span>' : '<span class="pill ok">Trading on</span>'} ${r.ordersToday} buys today</p><a href="#/risk">Risk controls</a>`;
    },
    async notes(p, b, again) {
      if (again) return; b.innerHTML = '<textarea aria-label="Notes" maxlength="4000" placeholder="Your notes for this board"></textarea>'; const t = b.firstChild; t.value = p.n || ''; t.oninput = () => { p.n = t.value; save(); };
    },
    // Every order is reviewed before it is sent (one-tap orders, when on, only on practice money).
    async ticket(p, b, again) {
      if (again) return; const now = H.state.account || 'paper';
      b.innerHTML = `<form class="wt"><div class="seg" role="group" aria-label="Side"><button type="button" data-s="buy" class="on" aria-pressed="true">Buy</button><button type="button" data-s="sell" aria-pressed="false">Sell</button></div><label>Order type<select name="type"><option value="market">Market</option><option value="limit">Limit</option></select></label><label data-for="market">Amount in dollars<input name="notional" type="number" min="1" step="any" inputmode="decimal"></label><div class="wt-2" data-for="limit" hidden><label>Shares<input name="qty" type="number" min="0" step="any" inputmode="decimal"></label><label>Limit price<input name="limit_price" type="number" min="0" step="any" inputmode="decimal"></label></div><label>Account<select name="account">${H.accountOptions(accts, now)}<option value="smart">Smart route</option></select></label><button>Review order</button><div class="err" role="alert"></div><div data-card></div></form>`;
      const f = b.firstChild; let side = 'buy'; f.onsubmit = e => e.preventDefault(); f.type.onchange = () => { const lim = f.type.value === 'limit'; H.$('[data-for=market]', f).hidden = lim; H.$('[data-for=limit]', f).hidden = !lim; f.account.querySelector('[value=smart]').disabled = lim; if (lim && f.account.value === 'smart') f.account.value = now; }; H.preBuyCard(H.$('[data-card]', f), p.s, { compact: true });
      H.$$('[data-s]', f).forEach(x => (x.onclick = () => { side = x.dataset.s; H.$$('[data-s]', f).forEach(y => { y.classList.toggle('on', y === x); y.setAttribute('aria-pressed', String(y === x)); }); }));
      H.act(f.querySelector('button:not([type])'), async () => {
        const v = H.form(f), lim = v.type === 'limit'; if (lim ? !(+v.qty > 0 && +v.limit_price > 0) : !(+v.notional > 0)) throw new Error(lim ? 'Enter the shares and the limit price.' : 'Enter an amount in dollars.'); const what = lim ? { qty: +v.qty } : { notional: +v.notional };
        if (!(await H.reviewOrder({ account: v.account, title: `${side === 'buy' ? 'Buy' : 'Sell'} ${p.s}`, rows: lim ? [['Shares', String(+v.qty)], ['Order type', 'Limit'], ['Limit price', H.money(+v.limit_price)], ['Up to', H.money(v.qty * v.limit_price)]] : [['Amount', H.money(+v.notional)], ['Order type', 'Market']], tap: v.account !== 'smart', risk: v.account === 'smart' ? null : { symbol: p.s, side, ...what, ...(lim ? { price: +v.limit_price } : {}) }, note: lim ? 'A limit order fills at your price or better, or not at all. It is good for today.' : v.account === 'smart' ? 'Smart route picks one of your accounts. It can be a real-money account.' : 'A market order fills at the next price, which can differ from the last one.' }))) return '';
        const r = await H.api('/orders', { body: { symbol: p.s, side, account: v.account, ...(lim ? { type: 'limit', qty: v.qty, limit_price: v.limit_price, time_in_force: p.s.includes('/') ? 'gtc' : 'day' } : { notional: v.notional }) } }); acct = null; for (const q of board().panels) if (['positions', 'orders', 'posmap', 'alloc', 'posbars', 'equity'].includes(q.t)) fill(q, true);
        return `${r.status}${r.routedTo ? ' at ' + r.routedTo : ''}${r.notes?.length ? '. ' + r.notes.join(' ') : ''}`;
      }, f.querySelector('.err'));
    },
  };
  let cross = 0;
  async function chartPanel(p, b, again) {
    const own1 = p.t === 'equity', kind = own1 ? 'baseline' : p.k, K = W.KINDS[kind], tf = own1 || K.day ? '1Day' : p.tf; let c = charts.get(p.id);
    if (!c) {
      b.innerHTML = '<div class="wp-read" aria-live="off" data-no-tr></div><canvas tabindex="0" role="img"></canvas><div class="wp-note mu"></div>';
      const cv = H.$('canvas', b), read = H.$('.wp-read', b), v = { n: tf === '1Min' || tf === '5Min' ? 120 : 130, end: null }, own = { mouse: null, ext: null, rows: null, d: null, raf: 0, my: null };
      const paint = () => { own.raf = 0; if (!own.d || !cv.isConnected) return; const r = drawChart(cv, own.d, v, { kind: p.t === 'equity' ? 'baseline' : p.k, ind: p.i || [], log: p.log, vol: p.vol, rows: own.rows, mouse: own.mouse, ext: own.ext, my: own.my }); if (!r) return; if (r.p) read.innerHTML = `<b>${p.t === 'equity' ? '$' : ''}${esc(r.p)}</b> ${r.chg == null ? '' : `<span class="${H.cls(r.chg)}">${H.pct(r.chg, 2)}</span>`} ${esc(r.more || '')}`; else read.textContent = r.text; read.title = r.text; if (own.mouse && p.g && r.t !== cross) { cross = r.t; charts.forEach((o, id) => { const q = panel(id); if (o !== c && q?.g === p.g) o.point(r.t); }); } };
      const ro = new ResizeObserver(() => c.draw()); ro.observe(cv);
      c = { own, v, cv, draw: () => { own.raf ||= requestAnimationFrame(paint); }, point: t => { own.ext = t; c.draw(); }, stop: () => { ro.disconnect(); cancelAnimationFrame(own.raf); } }; charts.set(p.id, c);
      const len = () => own.rows?.length || 0, zoom = (k, at = 1) => { if (!zoomable(p.k) || !len()) return; const end = v.end ?? len(), n = Math.min(v.n, end), m = Math.max(8, Math.min(len(), Math.round(n * k))); v.end = Math.min(len(), Math.max(m, Math.round(end + (m - n) * (1 - at)))); v.n = m; if (v.end >= len()) v.end = null; c.draw(); }, shift = d => { if (!zoomable(p.k)) return; const end = v.end ?? len(), e = Math.max(Math.min(v.n, len()), Math.min(len(), end + d)); v.end = e >= len() ? null : e; c.draw(); };
      c.zoom = zoom;
      cv.addEventListener('wheel', e => { if (!zoomable(p.k)) return; e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) shift(Math.sign(e.deltaX) * Math.max(1, Math.round(v.n / 30))); else zoom(e.deltaY > 0 ? 1.15 : 0.87, Math.min(1, e.offsetX / Math.max(1, cv.clientWidth - 54))); }, { passive: false });
      let pan = null; const at = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      cv.onpointerdown = e => { if (e.button) return; pan = { x: e.clientX, end: v.end ?? len() }; cv.setPointerCapture(e.pointerId); }; cv.onpointerup = cv.onpointercancel = () => { pan = null; };
      cv.onpointermove = e => { own.mouse = at(e); if (pan && len()) { const w = (cv.clientWidth - 54) / Math.min(v.n, len()), d = Math.round((pan.x - e.clientX) / w), end = Math.max(Math.min(v.n, len()), Math.min(len(), pan.end + d)); if (zoomable(p.k)) v.end = end >= len() ? null : end; } c.draw(); };
      cv.onpointerleave = () => { own.mouse = null; c.draw(); if (p.g) charts.forEach(o => o.point(null)); cross = 0; }; cv.ondblclick = () => { v.n = 130; v.end = null; c.draw(); };
      cv.onkeydown = e => { const k = { ArrowLeft: () => shift(-Math.max(1, Math.round(v.n / 12))), ArrowRight: () => shift(Math.max(1, Math.round(v.n / 12))), '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25), Home: () => { v.end = Math.min(v.n, len()); c.draw(); }, End: () => { v.end = null; c.draw(); } }[e.key]; if (k) { e.preventDefault(); k(); } };
    }
    const need = K.cmp ? p.c.slice(0, p.k === 'compare' ? W.MAX_CMP : 1) : [], long = p.k === 'seasonality', note = H.$('.wp-note', b);
    let d; try { if (own1) { const a = await account(), h = (a.history || []).filter(x => Number.isFinite(+x.equity)).map(x => ({ t: Date.parse(x.day), o: +x.equity, h: +x.equity, l: +x.equity, c: +x.equity, v: 0 })); if (h.length < 2) throw new Error(h.length ? 'The value of this account is kept once a day. The line starts on the second day.' : 'This account has no history of its value yet.'); d = { sym: '', tf, bars: h, ohlc: false, others: [] }; } else { const [own, ...rest] = await Promise.all([p.s, ...need].map(s => bars(s, tf, long))); d = { sym: p.s, tf, bars: own.bars, ohlc: own.ohlc, sample: [own, ...rest].some(x => x.sample), others: rest.map((x, i) => ({ sym: need[i], bars: x.bars })) }; } } catch (e) { if (alive(p, b)) { if (!again || !c.own.d) { c.own.d = null; const g = c.cv.getContext('2d'); g.clearRect(0, 0, c.cv.width, c.cv.height); H.$('.wp-read', b).textContent = ''; note.textContent = e.message; } else note.textContent = 'Not updating right now. These are the last prices we got.'; } return; }
    if (!alive(p, b) || charts.get(p.id) !== c) return; c.own.d = d; c.own.rows = rowsOf(kind, d); c.cv.setAttribute('aria-label', `${title(p)}, last ${px(d.bars.at(-1)?.c)}`);
    // WS-02: the member's average price and working orders, for looking only. Without an answer the chart stays as it is.
    if (!own1 && MINE(kind) && p.my !== false && !d.sample) myTrades(H.api, mine() === 'smart' ? 'paper' : mine(), p.s, again).then(t => { if (!alive(p, b) || charts.get(p.id) !== c) return; c.own.my = W.linesOf(t); c.cv.setAttribute('aria-label', [`${title(p)}, last ${px(d.bars.at(-1)?.c)}`, ...c.own.my.map(l => `${l.text} at ${px(l.price)}`)].join('. ')); c.draw(); }, () => {}); else c.own.my = null;
    note.textContent = [d.sample ? 'Sample prices, not real.' : '', !d.ohlc && K.need === 'ohlc' ? 'Only closes are available, so highs and lows are missing.' : '', K.need === 'vol' && !d.bars.some(x => x.v) ? 'No volume is available for this symbol right now.' : ''].filter(Boolean).join(' '); c.draw();
  }

  // ---------- settings of one panel ----------
  function settings(p) {
    const e = els.get(p.id), box = H.$('.wp-set', e), btn = H.$('[data-set]', e), show = box.hidden; box.hidden = !show; btn.setAttribute('aria-expanded', String(show)); if (!show) { charts.get(p.id)?.draw(); return; }
    const K = W.KINDS[p.k], T = W.TYPES[p.t];
    box.innerHTML = `${T.about ? `<p class="mu">${esc(T.about)}</p>` : ''}${p.t === 'chart' ? `<p class="mu">${esc(K.about)}</p>${K.cmp ? `<label>${p.k === 'compare' ? `Compare with (up to ${W.MAX_CMP}, with commas)` : 'Second symbol'}<input name="c" value="${esc(p.c.join(', '))}" data-no-tr></label>` : ''}
      ${K.cmp || K.group === 'Study' || K.group === 'Price moves only' || p.k === 'heikin' || p.k === 'volcandles' || p.k === 'volume' ? '' : `<div class="wp-ind">${p.i.map(i => `<button type="button" class="small ghost" data-unind="${i}" aria-label="Remove ${esc(byId(i).name)}">${esc(byId(i).name)} ✕</button>`).join('')}</div>${p.i.length < W.MAX_IND ? `<label>Add an indicator<select name="ind"><option value="">Choose</option>${GROUPS.map(g => `<optgroup label="${esc(g)}">${INDICATORS.filter(x => x.group === g && !p.i.includes(x.id)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}`}
      ${K.group === 'Price' || p.k === 'profile' ? `<label class="check"><input type="checkbox" name="vol" ${p.vol === false ? '' : 'checked'}> Volume</label>` : ''}${K.group === 'Study' || K.cmp || p.k === 'volume' ? '' : `<label class="check"><input type="checkbox" name="log" ${p.log ? 'checked' : ''}> Log scale</label>`}${MINE(p.k) ? `<label class="check"><input type="checkbox" name="my" ${p.my === false ? '' : 'checked'}> My average price and open orders</label>` : ''}
      ${zoomable(p.k) ? '<div class="wp-z"><button type="button" class="small ghost" data-z="0.75">Zoom in</button><button type="button" class="small ghost" data-z="1.33">Zoom out</button></div>' : ''}<a href="#/chart?symbol=${encodeURIComponent(p.s)}">Open the full chart</a>` : ''}
      ${p.t === 'scan' ? `<p class="mu">${esc(scanOf(p).about)} ${esc(scanOf(p).note)}</p>` : ''}${linkable(p) ? `<label>Link<select name="g">${LINKS.map((t, i) => `<option value="${i}" ${i === p.g ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<button type="button" class="small ghost" data-copy ${st.lock ? 'disabled' : ''}>Copy this panel</button><button type="button" class="small ghost" data-big>Big or small</button>${WIN.can ? '<button type="button" class="small ghost" data-out>Open in its own window</button>' : ''}`;
    const change = fn => { mark(); fn(); remake(p); settings(p); save(); bar(); };
    box.onchange = ev => { const t = ev.target, v = t.value; if (t.name === 'c') change(() => { p.c = [...new Set(v.toUpperCase().split(/[\s,]+/).filter(W.symOk))].slice(0, p.k === 'compare' ? W.MAX_CMP : 1); }); if (t.name === 'ind' && v) change(() => { p.i.push(v); }); if (t.name === 'vol') change(() => { if (t.checked) delete p.vol; else p.vol = false; }); if (t.name === 'log') change(() => { if (t.checked) p.log = true; else delete p.log; }); if (t.name === 'my') change(() => { if (t.checked) delete p.my; else p.my = false; }); if (t.name === 'g') change(() => link(p, +v)); };
    box.onclick = ev => { const u = ev.target.closest('[data-unind]'), z = ev.target.closest('[data-z]'); if (u) change(() => { p.i = p.i.filter(i => i !== u.dataset.unind); }); if (z) charts.get(p.id)?.zoom(+z.dataset.z); if (ev.target.closest('[data-copy]')) add({ ...structuredClone(p), id: W.newId() }); };
  }
  function link(p, g) { p.g = g; const o = g && p.s && board().panels.find(q => q !== p && q.g === g && q.s); if (o) p.s = o.s; }
  function add(p, at) {
    if (st.lock) return null; if (board().panels.length >= W.MAX_PANELS) { say(`A board holds ${W.MAX_PANELS} panels.`); $('#wsSaved').textContent = `A board holds ${W.MAX_PANELS} panels.`; return null; }
    mark(); H.$('.ws-empty', ws)?.remove(); const l = board().panels, q = { ...p, ...(at || W.freeSpot(l, p.w, p.h)) }; delete q.o; delete q.f; delete q.u; setPanels(W.settle([...l, q], q.id)); const n = panel(q.id), e = make(n); place(); fill(n); save(); bar(); if (!at) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); say(`${title(n)} added`); return n;
  }
  function remove(p) { if (st.lock) return; mark(); charts.get(p.id)?.stop(); charts.delete(p.id); els.get(p.id).remove(); els.delete(p.id); setPanels(W.settle(board().panels.filter(q => q !== p))); if (!board().panels.length) build(); else place(); save(); bar(); say(`${title(p)} removed`); }

  function fold(p) { mark(); if (p.f) { delete p.f; p.h = p.u || W.TYPES[p.t].h; delete p.u; } else { p.f = true; p.u = p.h; p.h = W.FOLD_H; if (big === p.id) big = null; } keep(W.settle(board().panels, p.id)); remake(p); place(); save(); bar(); els.get(p.id).querySelector('[data-fold]')?.focus({ preventScroll: true }); say(`${title(p)} ${p.f ? 'folded' : 'opened'}`); }

  // ---------- drag and resize ----------
  /** mode: 'move' or an edge ('e', 's', 'se', 'w', 'sw'). Works with a mouse, a pen and a finger. Escape puts it back. */
  function start(ev, p, mode, fresh) {
    if (st.lock || drag || big || pop || (p.f && mode.includes('s'))) return; ev.preventDefault(); const e = els.get(p.id), base = board().panels, one = narrow(), r = e.getBoundingClientRect(), D = drag = { ax: ev.clientX - r.left, ay: ev.clientY - r.top, x: ev.clientX, y: ev.clientY, last: base, raf: 0 };
    const o0 = { ...p }, ph = document.createElement('div'); e.classList.add(mode === 'move' ? 'moving' : 'sizing'); document.body.classList.add('ws-busy'); if (!one) { ph.className = 'ws-ghost'; ws.append(ph); }
    const step = () => {
      D.raf = 0; const b = ws.getBoundingClientRect(), c = cell(); let q;
      if (one) {
        if (mode === 'move') { const ids = W.phoneOrder(D.last).map(z => z.id), from = ids.indexOf(p.id), own = e.offsetHeight, to = ids.findIndex((id, i) => { const z = els.get(id).getBoundingClientRect(); return i !== from && D.y > z.top && D.y < z.bottom && (i > from ? D.y > z.bottom - own : D.y < z.top + own); }); if (to >= 0) { ids.splice(to, 0, ids.splice(from, 1)[0]); D.last = D.last.map(z => ({ ...z, o: ids.indexOf(z.id) })); place(D.last); } }
        else { const h = Math.max(W.MIN_H, Math.min(W.MAX_H, Math.round((D.y - r.top + GAP) / ROW))); D.last = base.map(z => (z.id === p.id ? { ...z, h } : z)); e.style.height = Math.max(160, h * ROW - GAP) + 'px'; }
        return;
      }
      if (mode === 'move') { const L = D.x - D.ax - b.left, T = D.y - D.ay - b.top; Object.assign(e.style, { left: L + 'px', top: T + 'px' }); q = { x: Math.max(0, Math.min(W.COLS - o0.w, Math.round(L / c))), y: Math.max(0, Math.round(T / ROW)) }; }
      else {
        const X = (D.x - b.left + GAP / 2) / c, Yy = (D.y - b.top + GAP / 2) / ROW; q = {}; if (mode.includes('e')) q.w = Math.max(W.MIN_W, Math.min(W.COLS - o0.x, Math.round(X - o0.x))); if (mode.includes('s')) q.h = Math.max(W.MIN_H, Math.min(W.MAX_H, Math.round(Yy - o0.y))); if (mode.includes('w')) { q.x = Math.max(0, Math.min(o0.x + o0.w - W.MIN_W, Math.round(X))); q.w = o0.x + o0.w - q.x; }
        const w = mode.includes('e') ? Math.min(b.right - r.left, Math.max(W.MIN_W * c - GAP, D.x - r.left)) : mode.includes('w') ? Math.max(W.MIN_W * c - GAP, r.right - Math.max(b.left, D.x)) : r.width; e.style.width = w + 'px'; if (mode.includes('w')) e.style.left = r.right - b.left - w + 'px'; if (mode.includes('s')) e.style.height = Math.max(W.MIN_H * ROW - GAP, D.y - b.top - o0.y * ROW) + 'px';
      }
      D.last = W.settle(base.map(z => (z.id === p.id ? { ...z, ...q } : z)), p.id, o0); place(D.last, p.id); const z = D.last.find(k => k.id === p.id); ph.style.cssText = `left:${z.x * c}px;top:${z.y * ROW}px;width:${z.w * c - GAP}px;height:${z.h * ROW - GAP}px`;
    };
    const edge = setInterval(() => { const d = D.y > innerHeight - 50 ? 14 : D.y < 90 ? -14 : 0; if (d) { scrollBy(0, d); D.raf ||= requestAnimationFrame(step); } }, 16);
    const move = m => { D.x = m.clientX; D.y = m.clientY; D.moved ||= Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) > 4; if (D.moved) D.raf ||= requestAnimationFrame(step); };
    const end = ok => {
      if (drag !== D) return; clearInterval(edge); if (D.raf) { cancelAnimationFrame(D.raf); if (ok) step(); } drag = null; ph.remove(); e.classList.remove('moving', 'sizing'); document.body.classList.remove('ws-busy'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', key, true);
      if (ok && D.moved) { if (!fresh) mark(); keep(D.last); save(); say(`${title(p)} ${mode === 'move' ? 'moved' : 'resized'}`); } place(); redraw(); bar();
    }, up = () => end(true), stop = () => end(false), key = k => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(false); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', key, true); if (fresh) { D.moved = true; D.raf ||= requestAnimationFrame(step); }
  }
  /** Take over the places of a new layout; the panel objects stay the same ones the charts hold. */
  const keep = l => { for (const z of l) { const p = panel(z.id); if (p) { Object.assign(p, { x: z.x, y: z.y, w: z.w, h: z.h }); if (z.o != null) p.o = z.o; } } };
  ws.addEventListener('pointerdown', e => {
    const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id); if (!p || e.button) return; const r = e.target.closest('[data-r]'); if (r) return start(e, p, r.dataset.r);
    const g = e.target.closest('[data-grip]'); if (g) { g.focus({ preventScroll: true }); return start(e, p, 'move'); } if (e.pointerType === 'mouse' && e.target.closest('.wp-h') && !e.target.closest('input,select,button')) start(e, p, 'move');
  });
  ws.addEventListener('keydown', e => {
    const g = e.target.closest?.('[data-grip]'), A = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!g || !A || st.lock) return; e.preventDefault(); const p = panel(g.closest('.wpanel').dataset.id), l = board().panels; mark();
    if (narrow() && !e.shiftKey) { const ids = W.phoneOrder(l).map(z => z.id), i = ids.indexOf(p.id), to = i + (A[1] || A[0]); if (to >= 0 && to < ids.length) { ids.splice(to, 0, ids.splice(i, 1)[0]); keep(l.map(z => ({ ...z, o: ids.indexOf(z.id) }))); } }
    else { let q; if (e.shiftKey) q = { w: Math.min(W.COLS - p.x, Math.max(W.MIN_W, p.w + A[0])), h: Math.max(W.MIN_H, Math.min(W.MAX_H, p.h + A[1])) }; else { q = { x: Math.max(0, Math.min(W.COLS - p.w, p.x + A[0])), y: Math.max(0, p.y + A[1]) }; if (A[1]) { const n = A[1] > 0 ? l.filter(z => z !== p && z.y >= p.y + p.h && z.x < p.x + p.w && p.x < z.x + z.w).sort((x, z) => x.y - z.y)[0] : l.filter(z => z !== p && z.y + z.h <= p.y && z.x < p.x + p.w && p.x < z.x + z.w).sort((x, z) => z.y - x.y)[0]; if (n) q.y = A[1] > 0 ? n.y + n.h : n.y; } } keep(W.settle(l.map(z => (z === p ? { ...z, ...q } : z)), p.id, { ...p })); }
    place(); redraw(); save(); bar(); say(`${title(p)}: column ${p.x + 1}, row ${p.y + 1}, ${p.w} wide, ${p.h} high`);
  });
  // a symbol dragged from a list onto a panel
  ws.addEventListener('dragstart', e => { const s = e.target.closest?.('[data-pick]'); if (s) { e.dataTransfer.setData('text/plain', s.dataset.pick); e.dataTransfer.effectAllowed = 'copy'; ws.classList.add('dropping'); } else e.preventDefault(); });
  ws.addEventListener('dragend', () => { ws.classList.remove('dropping'); H.$$('.over', ws).forEach(x => x.classList.remove('over')); });
  ws.addEventListener('dragover', e => { const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id); H.$$('.over', ws).forEach(x => x !== s && x.classList.remove('over')); if (p?.s) { e.preventDefault(); s.classList.add('over'); } });
  ws.addEventListener('drop', e => { const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id); if (!p?.s) return; e.preventDefault(); s.classList.remove('over'); setSym(p, e.dataTransfer.getData('text/plain')); });
  ws.addEventListener('change', e => {
    const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id), c = e.target.classList; if (!p) return; if (c.contains('wsym')) return setSym(p, e.target.value);
    const f = c.contains('wp-k') ? 'k' : c.contains('wp-tf') ? 'tf' : c.contains('wp-l') ? 'l' : c.contains('wp-m') ? 'm' : c.contains('wp-q') ? 'q' : c.contains('wp-sp') ? 'sp' : null; if (!f) return; mark(); p[f] = e.target.value; const cmp = f === 'k' && W.KINDS[p.k].cmp; if (cmp && !p.c.length) p.c = [p.s === 'SPY' ? 'QQQ' : 'SPY']; remake(p); if (cmp) settings(p); save(); bar(); els.get(p.id).querySelector(f === 'k' ? '.wp-k' : f === 'tf' ? '.wp-tf' : f === 'm' ? '.wp-m' : f === 'q' ? '.wp-q' : f === 'sp' ? '.wp-sp' : '.wp-l')?.focus({ preventScroll: true });
  });
  ws.addEventListener('click', e => {
    const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id); if (!p) return; const k = e.target.closest('[data-pick]'); if (k) return pick(p, k.dataset.pick);
    if (e.target.closest('[data-del]')) return remove(p); if (e.target.closest('[data-set]')) return settings(p); if (e.target.closest('[data-fold]')) return fold(p); if (e.target.closest('[data-back]')) return WIN.back(p.id);
    if (e.target.closest('[data-out]')) { if (WIN.out(p.id)) return WIN.back(p.id); if (p.f) fold(p); if (WIN.open(p, board().id)) fill(p); else toast({ kind: 'reject', title: 'The window did not open', body: 'Your browser blocked it. Allow pop-ups for this site and press again.', ms: 8000 }); return; }
    if (e.target.closest('[data-big]')) { if (p.f) fold(p); big = big === p.id ? null : p.id; place(); return redraw(); }
    if (e.target.closest('[data-link]')) { mark(); link(p, (p.g + 1) % LINKS.length); remake(p); save(); bar(); els.get(p.id).querySelector('[data-link]').focus({ preventScroll: true }); say(`Link color: ${LINKS[p.g]}`); }
  });

  // ---------- the tray of panels, boards and buttons ----------
  const pal = $('#wsPal'), tile = (t, k, x) => `<button type="button" class="ws-tile" data-t="${t}" ${k ? `data-k="${k}"` : ''} title="${esc(x.about)}">${k ? '<canvas aria-hidden="true"></canvas>' : PICTURES[t]}<span>${esc(x.name)}</span></button>`;
  const groups = [...W.TYPE_GROUPS.map(g => [g, Object.entries(W.TYPES).filter(([, x]) => x.group === g).map(([t, x]) => [t, '', x])]), ...W.KIND_GROUPS.map(g => [g === 'Price' ? 'Price charts' : g, Object.entries(W.KINDS).filter(([, x]) => x.group === g).map(([k, x]) => ['chart', k, x])])];
  pal.innerHTML = `<div class="ws-ph"><h2>Add a panel</h2><input type="search" id="wsQ" placeholder="Find a chart or panel" aria-label="Find a chart or panel" autocomplete="off"><button type="button" class="small ghost" id="wsPx">Close</button></div>
    <div class="ws-cats" role="group" aria-label="Show">${['All', ...groups.map(g => g[0])].map((g, i) => `<button type="button" class="${i ? '' : 'on'}" aria-pressed="${!i}" data-cat="${i - 1}">${esc(g)}</button>`).join('')}</div>
    <div class="ws-pb">${groups.map(([g, l], i) => `<section data-g="${i}"><h3>${esc(g)}</h3><div class="ws-tiles">${l.map(x => tile(...x)).join('')}</div></section>`).join('')}<p class="mu" id="wsNone" hidden>Nothing has that name.</p></div><p class="mu small-print">Press one to add it${narrow() ? '' : ', or drag it to its place'}. The little charts show the shape only, not real prices.</p>`;
  let cat = -1; const sift = () => { const q = $('#wsQ').value.trim().toLowerCase(); let n = 0; H.$$('[data-g]', pal).forEach(s => { let any = 0; H.$$('.ws-tile', s).forEach(t => { const ok = (cat < 0 || +s.dataset.g === cat) && (!q || `${t.textContent} ${t.title}`.toLowerCase().includes(q)); t.hidden = !ok; any += ok; }); s.hidden = !any; n += any; }); $('#wsNone').hidden = !!n; };
  $('#wsQ').oninput = sift; H.$('.ws-cats', pal).onclick = e => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = +b.dataset.cat; H.$$('[data-cat]', pal).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); sift(); };
  const pictures = () => H.$$('.ws-tile canvas', pal).forEach(cv => { try { picture(cv, cv.parentElement.dataset.k); } catch { /* a picture is only decoration */ } });
  const showPal = on => { pal.hidden = !on; $('#wsAdd').setAttribute('aria-expanded', String(on)); if (on) requestAnimationFrame(pictures); }; $('#wsPx').onclick = () => { showPal(false); $('#wsAdd').focus(); };
  const fromTile = b => { const T = W.TYPES[b.dataset.t], k = b.dataset.k, s = board().panels.find(p => p.s)?.s || 'SPY'; return W.cleanPanel({ t: b.dataset.t, k, s, w: T.w, h: T.h, ...(k && W.KINDS[k].cmp ? { c: [s === 'SPY' ? 'QQQ' : 'SPY'] } : {}) }); };
  let dragged = false;
  pal.addEventListener('pointerdown', e => {
    const b = e.target.closest('.ws-tile'); if (!b || e.button || narrow() || e.pointerType === 'touch') return; e.preventDefault(); dragged = false; const x0 = e.clientX, y0 = e.clientY, off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', off); };
    const mv = m => { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; off(); dragged = true; const r = ws.getBoundingClientRect(), c = cell(), p0 = fromTile(b), n = add(p0, { x: Math.max(0, Math.min(W.COLS - p0.w, Math.floor((m.clientX - r.left) / c))), y: Math.max(0, Math.floor((m.clientY - r.top) / ROW)) }); if (!n) return; const el = els.get(n.id); Object.assign(el.style, { left: m.clientX - r.left - 30 + 'px', top: m.clientY - r.top - 16 + 'px' }); start(m, n, 'move', true); if (drag) { drag.ax = 30; drag.ay = 16; } };
    addEventListener('pointermove', mv); addEventListener('pointerup', off);
  });
  pal.addEventListener('click', e => { const b = e.target.closest('.ws-tile'); if (!b) return; if (dragged) { dragged = false; return; } add(fromTile(b)); });
  $('#wsAdd').onclick = () => { showPal(pal.hidden); if (!pal.hidden && !narrow()) $('#wsQ').focus({ preventScroll: true }); };
  $('#wsUndo').onclick = () => { const u = undo.pop(); if (!u) return; st = W.cleanBoards(JSON.parse(u), indOk); build(); save(); say('Undone'); };
  $('#wsLock').onclick = () => { st.lock = !st.lock; if (st.lock) showPal(false); place(); bar(); save(); };
  $('#wsFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : view.requestFullscreen?.().catch(() => {})); if (!document.fullscreenEnabled) $('#wsFull').hidden = true;
  const onFull = () => { view.classList.toggle('ws-fs', !!document.fullscreenElement); H.$('span', $('#wsFull')).textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; place(); };
  // ---------- boards: any number of them ----------
  const open = id => { if (id === st.on) return; swap(id); save(); };
  $('#wsTabs').onclick = e => { const b = e.target.closest('[data-b]'); if (b) open(b.dataset.b); };
  $('#wsNew').onclick = () => boards(true); $('#wsAll').onclick = () => boards(false);
  // drag a tab to another place in the row
  let tab = null; const tabs = $('#wsTabs'), moveBoard = (id, to) => { const i = st.boards.findIndex(b => b.id === id); if (i < 0 || to < 0 || to >= st.boards.length || to === i) return; mark(); st.boards.splice(to, 0, st.boards.splice(i, 1)[0]); bar(); save(); };
  tabs.ondragstart = e => { const b = e.target.closest('[data-b]'); if (!b) return; tab = b.dataset.b; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-board', tab); };
  tabs.ondragover = e => { const b = e.target.closest('[data-b]'); if (!tab || !b) return; e.preventDefault(); H.$$('.to', tabs).forEach(x => x.classList.remove('to')); b.classList.add('to'); };
  tabs.ondrop = e => { const b = e.target.closest('[data-b]'); if (tab && b) { e.preventDefault(); moveBoard(tab, st.boards.findIndex(x => x.id === b.dataset.b)); } }; tabs.ondragend = () => { tab = null; H.$$('.to', tabs).forEach(x => x.classList.remove('to')); };
  function boards(fresh) {
    const d = document.createElement('dialog'), full = st.boards.length >= W.MAX_BOARDS; d.className = 'ws-dlg'; d.setAttribute('aria-labelledby', 'wsBh');
    const shown = () => { const q = H.$('[name=q]', d)?.value.trim().toLowerCase() || ''; return st.boards.filter(b => !q || b.name.toLowerCase().includes(q)); };
    const list = () => { H.$('[data-list]', d).innerHTML = shown().map(b => { const i = st.boards.indexOf(b); return `<li class="${b === board() ? 'on' : ''}"><button type="button" class="ws-go" data-go="${b.id}" ${b === board() ? 'aria-current="true"' : ''}><b data-no-tr>${esc(b.name)}</b><span class="mu">${b.panels.length} ${b.panels.length === 1 ? 'panel' : 'panels'}</span></button><button type="button" class="small ghost" data-mv="${b.id}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move ${esc(b.name)} earlier">↑</button><button type="button" class="small ghost" data-mv="${b.id}" data-d="1" ${i < st.boards.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(b.name)} later">↓</button></li>`; }).join('') || '<li class="mu">No board has that name.</li>'; };
    d.innerHTML = fresh ? `<h2 id="wsBh">New board</h2>${full ? `<p class="mu">This account already has ${W.MAX_BOARDS} boards. Delete one you no longer use first.</p>` : `<div class="ws-tpl">${Object.entries(W.TEMPLATES).map(([k, t]) => `<button type="button" class="ghost" data-tpl="${k}">${thumb(t[2])}<b>${esc(t[0])}</b><span class="mu">${esc(t[1])}</span></button>`).join('')}</div>`}<div class="row ws-dend"><button type="button" class="small ghost" data-x>Close</button></div>`
      : `<h2 id="wsBh">Your boards (${st.boards.length})</h2>${st.boards.length > 6 ? '<label class="ws-find">Find a board<input name="q" type="search" autocomplete="off"></label>' : ''}<ul class="ws-list" data-list></ul>
      <h3>This board</h3><form method="dialog" data-ren><label>Name<input name="name" maxlength="40" value="${esc(board().name)}" required></label><button class="small">Rename</button></form>
      <div class="row ws-dend">${full ? '' : '<button type="button" class="small ghost" data-dup>Copy this board</button>'}${board().panels.length ? '<button type="button" class="small ghost" data-share>Share by link</button>' : ''}${st.boards.length > 1 ? '<button type="button" class="small danger" data-rm>Delete this board</button>' : ''}<button type="button" class="small ghost" data-x>Close</button></div><div data-link-out role="status"></div>`;
    const go = fn => { mark(); fn(); d.close(); build(); save(); }, put = b => { st.boards.splice(st.boards.indexOf(board()) + 1, 0, b); st.on = b.id; }, free = n => { let k = n, i = 2; while (st.boards.some(b => b.name === k)) k = `${n} ${i++}`; return k.slice(0, 40); };
    d.onclick = e => {
      const t = e.target.closest('[data-tpl]'), g = e.target.closest('[data-go]'), m = e.target.closest('[data-mv]'), r = e.target.closest('[data-rm]'), cur = board();
      if (t) go(() => put(W.fromTemplate(t.dataset.tpl, free(W.TEMPLATES[t.dataset.tpl][0])))); if (e.target.closest('[data-dup]')) go(() => put({ ...structuredClone(cur), id: W.newId(), name: free(`${cur.name} copy`) }));
      if (g) { d.close(); open(g.dataset.go); } if (m) { const id = m.dataset.mv, dir = m.dataset.d; moveBoard(id, st.boards.findIndex(b => b.id === id) + +dir); list(); H.$(`[data-mv="${id}"][data-d="${dir}"]`, d)?.focus(); } if (e.target.closest('[data-x]')) d.close();
      if (e.target.closest('[data-share]')) { const url = `${location.origin}/app#/workspace?board=${W.shareCode(cur)}`; H.$('[data-link-out]', d).innerHTML = '<label>The link<input readonly data-no-tr></label><p class="mu small-print">Whoever opens it gets a copy of the panels, their places, chart settings and symbols. Your notes, lists, accounts, positions and orders are not in it. Later changes to your board don\'t reach the link.</p>'; const i = H.$('[data-link-out] input', d); i.value = url; i.select(); navigator.clipboard?.writeText(url).then(() => say('Link copied'), () => {}); i.scrollIntoView({ block: 'nearest' }); }
      if (r) { if (!r.dataset.sure) { r.dataset.sure = 1; r.textContent = 'Press again to delete'; return; } go(() => { const i = st.boards.indexOf(cur); st.boards.splice(i, 1); st.on = st.boards[Math.max(0, i - 1)].id; }); }
    };
    if (!fresh) { list(); H.$('[name=q]', d)?.addEventListener('input', list); H.$('[data-ren]', d).onsubmit = e => { e.preventDefault(); const n = H.form(e.target).name.trim(); if (n) go(() => { board().name = n.slice(0, 40); }); }; }
    d.onclose = () => d.remove(); (document.fullscreenElement || document.body).append(d); d.showModal(); H.$('.on', d)?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- life ----------
  // Another screen changed the boards: shown at once, unless a panel is being dragged or a change of this screen is still on its way.
  let typed = 0; ws.addEventListener('input', () => { typed = Date.now(); });
  const fresh = async d => {
    if (gone) return; if (drag || timer || busy || dirty || document.querySelector('dialog[open]') || Date.now() - typed < 4000) { later = d; return; } later = null;
    const r = await H.api('/prefs/boards').catch(() => null); if (!r?.value || gone || timer || busy) return; const before = JSON.stringify(st); if (renew(r.value) && !pop) { undo.push(before); if (undo.length > 30) undo.shift(); bar(); if (d.at !== 0) sayChanged(d, 'Workspace', () => $('#wsUndo').click()); }
  };
  H.onLeave(onSync('prefs:boards', fresh)); const wait = setInterval(() => { if (later) fresh(later); }, 1500), back = () => { if (dirty) send(); }; addEventListener('online', back); H.onLeave(() => { clearInterval(wait); removeEventListener('online', back); });
  // The account chosen in the main window counts in its panel windows too.
  if (pop) { const chosen = e => { if (e.key !== 'qp_account' || !e.newValue || e.newValue === H.state.account) return; H.state.account = e.newValue; acct = null; build(); }; addEventListener('storage', chosen); H.onLeave(() => removeEventListener('storage', chosen)); }
  const winBtn = $('#wsWin'), lostBtn = () => { const l = WIN.lost(); winBtn.hidden = !l.length; winBtn.innerHTML = l.length ? `${ICON.out}<span>Reopen ${l.length} ${l.length === 1 ? 'window' : 'windows'}</span>` : ''; }; if (WIN.can) setTimeout(() => !gone && lostBtn(), 900);
  winBtn.onclick = () => { for (const x of WIN.lost()) { const b = st.boards.find(k => k.id === x.b), p = b?.panels.find(k => k.id === x.p); if (p && !WIN.open(p, b.id)) { toast({ kind: 'reject', title: 'Not every window opened', body: 'Allow pop-ups for this site to open several at once, or press again for the next one.', ms: 8000 }); break; } if (b === board()) fill(p); } lostBtn(); };
  let was = narrow(); const ro = new ResizeObserver(() => { if (drag) return; if (was !== narrow()) { was = narrow(); bar(); } place(); }); ro.observe(ws); const strip = new ResizeObserver(seeTab); strip.observe($('#wsTabs'));
  const theme = new MutationObserver(() => { redraw(); if (!pal.hidden) pictures(); }); theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const esc27 = e => { if (e.key === 'Escape' && big && !drag) { big = null; place(); redraw(); } }; addEventListener('keydown', esc27); document.addEventListener('fullscreenchange', onFull);
  const tick = setInterval(() => { if (document.hidden || drag) return; board().panels.forEach((p, i) => { if (LIVE.has(p.t)) setTimeout(() => panel(p.id) === p && !gone && fill(p, true), i * 150); }); }, REFRESH);
  H.onLeave(() => { gone = true; clearInterval(tick); ro.disconnect(); strip.disconnect(); theme.disconnect(); removeEventListener('keydown', esc27); document.removeEventListener('fullscreenchange', onFull); charts.forEach(c => c.stop()); rooms.forEach(drop); document.body.classList.remove('ws-busy'); if (timer) send(); WIN.stop(); });
  // POS-08: a closed position leaves the account's panels at once, not at the next minute.
  const MONEY = new Set(['positions', 'orders', 'posmap', 'alloc', 'posbars', 'equity']);
  H.watchPositions?.(ws, [mine()], { shown: () => (acct?.got || []).map(p => ({ symbol: p.symbol })), onGone: () => {}, onChange: () => { acct = null; if (!drag) for (const p of board().panels) if (MONEY.has(p.t)) fill(p, true); } });
  // WS-02: a shared board is shown first and added only when the member says so.
  const got = pop ? null : q?.get('board'); if (got && !W.fromShare(got, indOk)) toast({ kind: 'reject', title: 'This link is not complete', body: 'Ask for the board\'s link again.' });
  function offer(b) {
    const d = document.createElement('dialog'); d.className = 'ws-dlg'; d.setAttribute('aria-labelledby', 'wsGh');
    d.innerHTML = `<h2 id="wsGh">Add a shared board?</h2><div class="ws-got">${thumb(b.panels)}<div><b data-no-tr>${esc(b.name)}</b><p class="mu">${b.panels.length} ${b.panels.length === 1 ? 'panel' : 'panels'}: ${esc([...new Set(b.panels.map(title))].slice(0, 6).join('; '))}${new Set(b.panels.map(title)).size > 6 ? ' and more' : ''}</p></div></div><p class="mu">It becomes a board of your own next to yours. Account panels show your account, not the sender's.</p><div class="row ws-dend"><button type="button" class="small ghost" data-x>No, thanks</button><button type="button" class="small" data-ok>Add the board</button></div>`;
    const plain = () => { if (!gone) history.replaceState(null, '', '#/workspace'); };
    d.onclick = e => { if (e.target.closest('[data-ok]')) { d.close(); if (st.boards.length >= W.MAX_BOARDS) return; mark(); let n = b.name, i = 2; while (st.boards.some(x => x.name === n)) n = `${b.name.slice(0, 36)} ${i++}`; b.name = n; st.boards.splice(st.boards.indexOf(board()) + 1, 0, b); st.on = b.id; build(); save(); say('Board added'); } else if (e.target.closest('[data-x]')) d.close(); };
    d.onclose = () => { plain(); d.remove(); }; H.onLeave(() => d.remove()); document.body.append(d); d.showModal();
  }
  build(); { const b = got && W.fromShare(got, indOk); if (b) offer(b); } if (savedAt('/prefs/boards')) tell(`No connection. Boards as saved ${savedText(savedAt('/prefs/boards'))}`);
}
