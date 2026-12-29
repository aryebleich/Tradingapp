// WS-01: the Workspace (#/workspace): boards of charts and panels the member drags, resizes, links and keeps. The layout
// rules and chart math are in ws-core.js, the drawing in ws-charts.js. Saved to the account (GET/PUT /api/prefs/boards).
import * as W from '../ws-core.js';
import { draw as drawChart, rowsOf, zoomable, px } from '../ws-charts.js';
import { INDICATORS, GROUPS, byId } from '../indicators.js';
let H;
export function registerWorkspace(routes, helpers) { H = helpers; routes.workspace = workspace; }
const ROW = 40, GAP = 12, LINKS = ['No link', 'Blue', 'Orange', 'Green', 'Purple'], REFRESH = 60e3;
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

async function workspace(view) {
  const esc = H.esc, $ = s => H.$(s, view), indOk = id => !!byId(id), [saved, old, lists, accts] = await Promise.all([H.api('/prefs/boards'), H.api('/prefs/workspace').catch(() => ({})), H.api('/watchlists').catch(() => []), H.accounts()]);
  let st = W.cleanBoards(saved.value, indOk);
  if (!saved.value) { const o = W.fromOld(old.value); st.boards = [W.fromTemplate('everyday'), ...(o ? [o] : [])]; st.on = (o || st.boards[0]).id; }
  if (!st.boards.length) { st.boards = [W.fromTemplate('everyday')]; st.on = st.boards[0].id; }
  const board = () => st.boards.find(b => b.id === st.on) || st.boards[0], panel = id => board().panels.find(p => p.id === id), els = new Map(), charts = new Map();
  let undo = [], timer = 0, big = null, drag = null, gone = false;
  view.innerHTML = `<div class="pagehead"><h1>Workspace</h1></div>
    <div class="ws-tabs"><div class="chips" id="wsTabs" role="group" aria-label="Boards"></div><span class="mu small-print" id="wsSaved" role="status"></span><div class="ws-act"><button type="button" id="wsAdd" aria-expanded="false" aria-controls="wsPal">Add panel</button><button type="button" class="ghost" id="wsUndo" disabled>Undo</button><button type="button" class="ghost" id="wsLock"></button><button type="button" class="ghost" id="wsFull">Full screen</button></div></div>
    <section class="card ws-pal" id="wsPal" hidden aria-label="Add a panel"></section><div class="ws-board" id="ws"></div><p class="mu small-print" id="wsHelp"></p><div class="sr-only" aria-live="polite" id="wsSay"></div>`;
  const ws = $('#ws'), say = t => { $('#wsSay').textContent = t; };

  // ---------- keeping ----------
  const send = () => { clearTimeout(timer); timer = 0; $('#wsSaved').textContent = 'Saving'; H.api('/prefs/boards', { method: 'PUT', body: { value: st } }).then(() => { $('#wsSaved').textContent = 'Saved'; }).catch(e => { $('#wsSaved').textContent = `Not saved: ${e.message}`; }); };
  const save = () => { clearTimeout(timer); timer = setTimeout(send, 600); };
  /** Before a change: what Undo goes back to. */
  const mark = () => { undo.push(JSON.stringify(st)); if (undo.length > 30) undo.shift(); $('#wsUndo').disabled = false; };
  const setPanels = l => { board().panels = l; };

  // ---------- placing ----------
  const cell = () => (ws.clientWidth + GAP) / W.COLS;
  function place(list = board().panels, live = null) {
    if (big && !list.some(p => p.id === big)) big = null; ws.classList.toggle('one', narrow()); ws.classList.toggle('locked', st.lock); ws.classList.toggle('hasbig', !!big);
    if (narrow()) { let i = 0; for (const p of W.phoneOrder(list)) { const e = els.get(p.id); if (!e) continue; e.style.cssText = `order:${i++};height:${Math.max(p.t === 'risk' ? 160 : 260, p.h * ROW - GAP)}px`; } ws.style.height = ''; }
    else { const c = cell(); for (const p of list) { const e = els.get(p.id); if (e && p.id !== live) e.style.cssText = `left:${p.x * c}px;top:${p.y * ROW}px;width:${p.w * c - GAP}px;height:${p.h * ROW - GAP}px`; } ws.style.height = Math.max(240, W.bottom(list) * ROW) + 'px'; }
    for (const [id, e] of els) { const on = id === big; if (on === e.classList.contains('big')) continue; e.classList.toggle('big', on); if (!e.showPopover) continue; if (on) { e.popover = 'manual'; e.showPopover(); } else e.removeAttribute('popover'); } // on top of everything, wherever the board sits
  }
  const redraw = () => charts.forEach(c => c.draw());

  // ---------- one panel ----------
  const opts = (o, on) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${k === on ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const kindOpts = on => W.KIND_GROUPS.map(g => `<optgroup label="${esc(g)}">${opts(Object.fromEntries(Object.entries(W.KINDS).filter(([, k]) => k.group === g).map(([k, v]) => [k, v.name])), on)}</optgroup>`).join('');
  const title = p => (p.t === 'chart' ? `${W.KINDS[p.k].name}, ${p.s}` : W.TYPES[p.t].name + (p.s ? `, ${p.s}` : ''));
  function head(p) {
    const T = W.TYPES[p.t];
    return `<div class="wp-h"><button type="button" class="wp-grip" data-grip aria-label="Move ${esc(title(p))}. Arrow keys move it, Shift and arrow keys resize it."><span aria-hidden="true">⠿</span></button>${T.sym ? `<input class="wsym" value="${esc(p.s)}" aria-label="Symbol" maxlength="16" autocomplete="off" spellcheck="false" data-no-tr>` : T.list ? '' : `<b class="wp-t">${esc(T.name)}</b>`}
      ${p.t === 'chart' ? `<select class="wp-k" aria-label="Chart type">${kindOpts(p.k)}</select>${W.KINDS[p.k].day ? '' : `<select class="wp-tf" aria-label="Timeframe">${opts(Object.fromEntries(Object.entries(W.TFS).map(([k, v]) => [k, v[0]])), p.tf)}</select>`}` : T.sym ? `<b class="wp-t wide">${esc(T.name)}</b>` : ''}
      ${T.list ? `<select class="wp-l" aria-label="${esc(T.name)}: list">${opts(Object.fromEntries(lists.map(l => [l.id, l.name])), p.l)}</select>` : ''}
      <span class="wp-b">${T.sym || T.list ? `<button type="button" class="wp-link g${p.g}" data-link title="Linked panels change symbol together" aria-label="Link color: ${LINKS[p.g]}"></button>` : ''}<button type="button" data-set aria-label="Settings of ${esc(title(p))}" aria-expanded="false">⋯</button><button type="button" data-big aria-label="Make it big or small again">⤢</button><button type="button" data-del aria-label="Remove ${esc(title(p))}">✕</button></span></div>`;
  }
  const shell = p => `${head(p)}<div class="wp-set" hidden></div><div class="wp-body"></div>${['e', 's', 'se', 'w', 'sw'].map(d => `<i class="wp-r r-${d}" data-r="${d}" aria-hidden="true"></i>`).join('')}`;
  function make(p) {
    const e = document.createElement('section'); e.className = 'card wpanel'; e.dataset.id = p.id; e.setAttribute('aria-label', title(p)); e.innerHTML = shell(p); els.set(p.id, e); ws.append(e); return e;
  }
  const remake = p => { const e = els.get(p.id); charts.get(p.id)?.stop(); charts.delete(p.id); e.setAttribute('aria-label', title(p)); e.innerHTML = shell(p); fill(p); };
  function build() {
    charts.forEach(c => c.stop()); charts.clear(); els.clear(); ws.innerHTML = ''; big = null;
    if (!board().panels.length) ws.innerHTML = '<p class="ws-empty mu">This board is empty. Press "Add panel".</p>';
    for (const p of board().panels) make(p); place(); for (const p of board().panels) fill(p); bar();
  }
  function bar() {
    $('#wsTabs').innerHTML = st.boards.map(b => `<button type="button" data-b="${b.id}" class="${b.id === board().id ? 'on' : ''}" aria-pressed="${b.id === board().id}" data-no-tr>${esc(b.name)}</button>`).join('') + `<button type="button" class="ghost" data-more aria-label="Boards: new, rename, copy or delete">+</button>`;
    $('#wsLock').textContent = st.lock ? 'Unlock' : 'Lock'; $('#wsLock').setAttribute('aria-pressed', String(st.lock)); $('#wsAdd').disabled = st.lock; $('#wsUndo').disabled = !undo.length;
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
    const b = bodyOf(p); if (!b) return; if (!again && p.t !== 'chart' && p.t !== 'notes') b.innerHTML = '<p class="mu">Loading</p>';
    try { await SHOW[p.t](p, b, again); } catch (e) { if (alive(p, b) && !(again && b.children.length)) b.innerHTML = `<p class="mu">${esc(e.message)}</p>`; }
  }
  const quotes = async p => (await H.api(`/watchlists/${encodeURIComponent(lists.some(l => l.id === p.l) ? p.l : 'main')}/prices`)).map(x => ({ s: x.symbol, v: x.price, c: x.price == null ? null : x.changePct }));
  const row = (a, b, c = '') => `<li><span>${a}</span><span class="num">${b}</span>${c}</li>`;
  const SHOW = {
    chart: chartPanel,
    async watch(p, b) {
      const q = await quotes(p); if (!alive(p, b)) return;
      b.innerHTML = q.length ? `<ul class="wp-list">${q.map(x => `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.s)}" data-no-tr>${esc(x.s)}</button><span class="num">${px(x.v)}</span><span class="num ${H.cls(x.c)}">${x.c == null ? '-' : H.pct(x.c, 2)}</span></li>`).join('')}</ul><a href="#/watchlists?id=${encodeURIComponent(p.l)}">Edit the list</a>` : '<p class="mu">This list is empty. <a href="#/watchlists">Add symbols</a></p>';
    },
    async heat(p, b) {
      const q = (await quotes(p)).sort((x, y) => (y.c ?? -99) - (x.c ?? -99)); if (!alive(p, b)) return;
      b.innerHTML = q.length ? `<div class="wp-heat">${q.map(x => `<button type="button" draggable="true" data-pick="${esc(x.s)}" class="${x.c == null ? '' : x.c >= 0 ? 'u' : 'd'}" style="--t:${x.c == null ? 0 : Math.round(12 + Math.min(1, Math.abs(x.c) / 4) * 48)}%"><b data-no-tr>${esc(x.s)}</b><span>${x.c == null ? '-' : H.pct(x.c, 2)}</span></button>`).join('')}</div>` : '<p class="mu">This list is empty.</p>';
    },
    async positions(p, b) {
      const a = await H.api('/account?account=' + encodeURIComponent(H.state.account || 'paper')); if (!alive(p, b)) return;
      b.innerHTML = `${a.positions?.length ? `<ul class="wp-list">${a.positions.map(x => { const g = x.pnl ?? null; return `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.symbol)}" data-no-tr>${esc(x.symbol)}</button><span class="num">${H.money(x.value)}</span><span class="num ${H.cls(g)}">${g == null ? '' : H.money(g)}</span></li>`; }).join('')}</ul>` : '<p class="mu">No positions in this account.</p>'}<a href="#/positions">All positions</a>`;
    },
    async orders(p, b) {
      const l = await H.api('/orders?account=' + encodeURIComponent(H.state.account || 'paper')); if (!alive(p, b)) return; const o = (Array.isArray(l) ? l : l.orders || []).slice(0, 30);
      b.innerHTML = `${o.length ? `<ul class="wp-list">${o.map(x => row(`<b data-no-tr>${esc(x.symbol)}</b> ${esc(x.side || '')}`, esc(x.qty != null ? String(+(+x.qty).toFixed(4)) : x.notional ? H.money(x.notional) : ''), `<span class="mu">${esc(x.status || '')}</span>`)).join('')}</ul>` : '<p class="mu">No orders in this account.</p>'}<a href="#/orders">All orders</a>`;
    },
    async news(p, b) {
      const n = await H.api('/news/sentiment?symbols=' + encodeURIComponent(p.s)); if (!alive(p, b)) return;
      b.innerHTML = `<ul class="news">${n.items.slice(0, 15).map(i => `<li><a href="${esc(H.safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.headline)}</a></li>`).join('') || '<li class="mu">No headlines</li>'}</ul>`;
    },
    async risk(p, b) {
      const r = await H.api('/risk'); if (!alive(p, b)) return;
      b.innerHTML = `<p>${r.settings.kill ? '<span class="pill warn">Kill switch on</span>' : '<span class="pill ok">Trading on</span>'} ${r.ordersToday} buys today</p><a href="#/risk">Risk controls</a>`;
    },
    async notes(p, b, again) {
      if (again) return; b.innerHTML = '<textarea aria-label="Notes" maxlength="4000" placeholder="Your notes for this board"></textarea>'; const t = b.firstChild; t.value = p.n || ''; t.oninput = () => { p.n = t.value; save(); };
    },
    // Every order is reviewed and confirmed before it is sent.
    async ticket(p, b, again) {
      if (again) return; const now = H.state.account || 'paper';
      b.innerHTML = `<form class="wt"><div class="seg" role="group" aria-label="Side"><button type="button" data-s="buy" class="on" aria-pressed="true">Buy</button><button type="button" data-s="sell" aria-pressed="false">Sell</button></div><label>Amount in dollars<input name="notional" type="number" min="1" step="any" inputmode="decimal" required></label><label>Account<select name="account">${H.accountOptions(accts, now)}<option value="smart">Smart route</option></select></label><button>Review order</button><div class="err" role="alert"></div><div data-card></div></form>`;
      const f = b.firstChild; let side = 'buy'; f.onsubmit = e => e.preventDefault(); H.preBuyCard(H.$('[data-card]', f), p.s, { compact: true });
      H.$$('[data-s]', f).forEach(x => (x.onclick = () => { side = x.dataset.s; H.$$('[data-s]', f).forEach(y => { y.classList.toggle('on', y === x); y.setAttribute('aria-pressed', String(y === x)); }); }));
      H.act(f.querySelector('button:not([type])'), async () => {
        const v = H.form(f); if (!(+v.notional > 0)) throw new Error('Enter an amount in dollars.');
        if (!(await H.reviewOrder({ account: v.account, title: `${side === 'buy' ? 'Buy' : 'Sell'} ${p.s}`, rows: [['Amount', H.money(+v.notional)], ['Order type', 'Market']], note: v.account === 'smart' ? 'Smart route picks one of your accounts. It can be a real-money account.' : 'A market order fills at the next price, which can differ from the last one.' }))) return '';
        const r = await H.api('/orders', { body: { symbol: p.s, side, notional: v.notional, account: v.account } }); for (const q of board().panels) if (q.t === 'positions' || q.t === 'orders') fill(q, true);
        return `${r.status}${r.routedTo ? ' at ' + r.routedTo : ''}${r.notes?.length ? '. ' + r.notes.join(' ') : ''}`;
      }, f.querySelector('.err'));
    },
  };
  let cross = 0;
  async function chartPanel(p, b, again) {
    const K = W.KINDS[p.k], tf = K.day ? '1Day' : p.tf; let c = charts.get(p.id);
    if (!c) {
      b.innerHTML = '<div class="wp-read" aria-live="off" data-no-tr></div><canvas tabindex="0" role="img"></canvas><div class="wp-note mu"></div>';
      const cv = H.$('canvas', b), read = H.$('.wp-read', b), v = { n: tf === '1Min' || tf === '5Min' ? 120 : 130, end: null }, own = { mouse: null, ext: null, rows: null, d: null, raf: 0 };
      const paint = () => { own.raf = 0; if (!own.d || !cv.isConnected) return; const r = drawChart(cv, own.d, v, { kind: p.k, ind: p.i, log: p.log, vol: p.vol, rows: own.rows, mouse: own.mouse, ext: own.ext }); if (!r) return; read.textContent = r.text; read.title = r.text; if (own.mouse && p.g && r.t !== cross) { cross = r.t; charts.forEach((o, id) => { const q = panel(id); if (o !== c && q?.g === p.g) o.point(r.t); }); } };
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
    let d; try { const [own, ...rest] = await Promise.all([p.s, ...need].map(s => bars(s, tf, long))); d = { sym: p.s, tf, bars: own.bars, ohlc: own.ohlc, sample: [own, ...rest].some(x => x.sample), others: rest.map((x, i) => ({ sym: need[i], bars: x.bars })) }; } catch (e) { if (alive(p, b)) { if (!again || !c.own.d) { c.own.d = null; const g = c.cv.getContext('2d'); g.clearRect(0, 0, c.cv.width, c.cv.height); H.$('.wp-read', b).textContent = ''; note.textContent = e.message; } else note.textContent = 'Not updating right now. These are the last prices we got.'; } return; }
    if (!alive(p, b) || charts.get(p.id) !== c) return; c.own.d = d; c.own.rows = rowsOf(p.k, d); c.cv.setAttribute('aria-label', `${title(p)}, last ${px(d.bars.at(-1)?.c)}`);
    note.textContent = [d.sample ? 'Sample prices, not real.' : '', !d.ohlc && K.need === 'ohlc' ? 'Only closes are available, so highs and lows are missing.' : '', K.need === 'vol' && !d.bars.some(x => x.v) ? 'No volume is available for this symbol right now.' : ''].filter(Boolean).join(' '); c.draw();
  }

  // ---------- settings of one panel ----------
  function settings(p) {
    const e = els.get(p.id), box = H.$('.wp-set', e), btn = H.$('[data-set]', e), show = box.hidden; box.hidden = !show; btn.setAttribute('aria-expanded', String(show)); if (!show) { charts.get(p.id)?.draw(); return; }
    const K = W.KINDS[p.k], T = W.TYPES[p.t];
    box.innerHTML = `${p.t === 'chart' ? `<p class="mu">${esc(K.about)}</p>${K.cmp ? `<label>${p.k === 'compare' ? `Compare with (up to ${W.MAX_CMP}, with commas)` : 'Second symbol'}<input name="c" value="${esc(p.c.join(', '))}" data-no-tr></label>` : ''}
      ${K.cmp || K.group === 'Study' || K.group === 'Price moves only' || p.k === 'heikin' || p.k === 'volcandles' ? '' : `<div class="wp-ind">${p.i.map(i => `<button type="button" class="small ghost" data-unind="${i}" aria-label="Remove ${esc(byId(i).name)}">${esc(byId(i).name)} ✕</button>`).join('')}</div>${p.i.length < W.MAX_IND ? `<label>Add an indicator<select name="ind"><option value="">Choose</option>${GROUPS.map(g => `<optgroup label="${esc(g)}">${INDICATORS.filter(x => x.group === g && !p.i.includes(x.id)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}`}
      ${K.group === 'Price' || p.k === 'profile' ? `<label class="check"><input type="checkbox" name="vol" ${p.vol === false ? '' : 'checked'}> Volume</label>` : ''}${K.group === 'Study' || K.cmp ? '' : `<label class="check"><input type="checkbox" name="log" ${p.log ? 'checked' : ''}> Log scale</label>`}
      ${zoomable(p.k) ? '<div class="wp-z"><button type="button" class="small ghost" data-z="0.75">Zoom in</button><button type="button" class="small ghost" data-z="1.33">Zoom out</button></div>' : ''}<a href="#/chart?symbol=${encodeURIComponent(p.s)}">Open the full chart</a>` : ''}
      ${T.sym || T.list ? `<label>Link<select name="g">${LINKS.map((t, i) => `<option value="${i}" ${i === p.g ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<button type="button" class="small ghost" data-copy ${st.lock ? 'disabled' : ''}>Copy this panel</button><button type="button" class="small ghost" data-big>Big or small</button>`;
    const change = fn => { mark(); fn(); remake(p); settings(p); save(); bar(); };
    box.onchange = ev => { const t = ev.target, v = t.value; if (t.name === 'c') change(() => { p.c = [...new Set(v.toUpperCase().split(/[\s,]+/).filter(W.symOk))].slice(0, p.k === 'compare' ? W.MAX_CMP : 1); }); if (t.name === 'ind' && v) change(() => { p.i.push(v); }); if (t.name === 'vol') change(() => { if (t.checked) delete p.vol; else p.vol = false; }); if (t.name === 'log') change(() => { if (t.checked) p.log = true; else delete p.log; }); if (t.name === 'g') change(() => link(p, +v)); };
    box.onclick = ev => { const u = ev.target.closest('[data-unind]'), z = ev.target.closest('[data-z]'); if (u) change(() => { p.i = p.i.filter(i => i !== u.dataset.unind); }); if (z) charts.get(p.id)?.zoom(+z.dataset.z); if (ev.target.closest('[data-copy]')) add({ ...structuredClone(p), id: W.newId() }); };
  }
  function link(p, g) { p.g = g; const o = g && p.s && board().panels.find(q => q !== p && q.g === g && q.s); if (o) p.s = o.s; }
  function add(p, at) {
    if (st.lock) return null; if (board().panels.length >= W.MAX_PANELS) { say(`A board holds ${W.MAX_PANELS} panels.`); $('#wsSaved').textContent = `A board holds ${W.MAX_PANELS} panels.`; return null; }
    mark(); H.$('.ws-empty', ws)?.remove(); const l = board().panels, q = { ...p, ...(at || W.freeSpot(l, p.w, p.h)) }; delete q.o; setPanels(W.settle([...l, q], q.id)); const n = panel(q.id), e = make(n); place(); fill(n); save(); bar(); if (!at) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); say(`${title(n)} added`); return n;
  }
  function remove(p) { if (st.lock) return; mark(); charts.get(p.id)?.stop(); charts.delete(p.id); els.get(p.id).remove(); els.delete(p.id); setPanels(W.settle(board().panels.filter(q => q !== p))); if (!board().panels.length) build(); else place(); save(); bar(); say(`${title(p)} removed`); }

  // ---------- drag and resize ----------
  /** mode: 'move' or an edge ('e', 's', 'se', 'w', 'sw'). Works with a mouse, a pen and a finger. Escape puts it back. */
  function start(ev, p, mode, fresh) {
    if (st.lock || drag || big) return; ev.preventDefault(); const e = els.get(p.id), base = board().panels, one = narrow(), r = e.getBoundingClientRect(), D = drag = { ax: ev.clientX - r.left, ay: ev.clientY - r.top, x: ev.clientX, y: ev.clientY, last: base, raf: 0 };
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
    const f = c.contains('wp-k') ? 'k' : c.contains('wp-tf') ? 'tf' : c.contains('wp-l') ? 'l' : null; if (!f) return; mark(); p[f] = e.target.value; const cmp = f === 'k' && W.KINDS[p.k].cmp; if (cmp && !p.c.length) p.c = [p.s === 'SPY' ? 'QQQ' : 'SPY']; remake(p); if (cmp) settings(p); save(); bar(); els.get(p.id).querySelector(f === 'k' ? '.wp-k' : f === 'tf' ? '.wp-tf' : '.wp-l')?.focus({ preventScroll: true });
  });
  ws.addEventListener('click', e => {
    const s = e.target.closest('.wpanel'), p = s && panel(s.dataset.id); if (!p) return; const k = e.target.closest('[data-pick]'); if (k) return pick(p, k.dataset.pick);
    if (e.target.closest('[data-del]')) return remove(p); if (e.target.closest('[data-set]')) return settings(p); if (e.target.closest('[data-big]')) { big = big === p.id ? null : p.id; place(); return redraw(); }
    if (e.target.closest('[data-link]')) { mark(); link(p, (p.g + 1) % LINKS.length); remake(p); save(); bar(); els.get(p.id).querySelector('[data-link]').focus({ preventScroll: true }); say(`Link color: ${LINKS[p.g]}`); }
  });

  // ---------- the tray of panels, boards and buttons ----------
  const pal = $('#wsPal'), tile = (t, k, name) => `<button type="button" class="small ws-tile" data-t="${t}" ${k ? `data-k="${k}" title="${esc(W.KINDS[k].about)}"` : ''}>${esc(name)}</button>`;
  pal.innerHTML = `<p class="mu">Press one to add it${narrow() ? '' : ', or drag it to its place'}.</p><div class="ws-prow"><b class="mu small-print">Panels</b><div class="ws-tiles">${Object.entries(W.TYPES).filter(([t]) => t !== 'chart').map(([t, x]) => tile(t, '', x.name)).join('')}</div></div>${W.KIND_GROUPS.map(g => `<div class="ws-prow"><b class="mu small-print">${esc(g === 'Price' ? 'Price charts' : g)}</b><div class="ws-tiles">${Object.entries(W.KINDS).filter(([, k]) => k.group === g).map(([k, x]) => tile('chart', k, x.name)).join('')}</div></div>`).join('')}`;
  const fromTile = b => { const T = W.TYPES[b.dataset.t], k = b.dataset.k, s = board().panels.find(p => p.s)?.s || 'SPY'; return W.cleanPanel({ t: b.dataset.t, k, s, w: T.w, h: T.h, ...(k && W.KINDS[k].cmp ? { c: [s === 'SPY' ? 'QQQ' : 'SPY'] } : {}) }); };
  let dragged = false;
  pal.addEventListener('pointerdown', e => {
    const b = e.target.closest('.ws-tile'); if (!b || e.button || narrow() || e.pointerType === 'touch') return; e.preventDefault(); dragged = false; const x0 = e.clientX, y0 = e.clientY, off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', off); };
    const mv = m => { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; off(); dragged = true; const r = ws.getBoundingClientRect(), c = cell(), p0 = fromTile(b), n = add(p0, { x: Math.max(0, Math.min(W.COLS - p0.w, Math.floor((m.clientX - r.left) / c))), y: Math.max(0, Math.floor((m.clientY - r.top) / ROW)) }); if (!n) return; const el = els.get(n.id); Object.assign(el.style, { left: m.clientX - r.left - 30 + 'px', top: m.clientY - r.top - 16 + 'px' }); start(m, n, 'move', true); if (drag) { drag.ax = 30; drag.ay = 16; } };
    addEventListener('pointermove', mv); addEventListener('pointerup', off);
  });
  pal.addEventListener('click', e => { const b = e.target.closest('.ws-tile'); if (!b) return; if (dragged) { dragged = false; return; } add(fromTile(b)); });
  $('#wsAdd').onclick = () => { pal.hidden = !pal.hidden; $('#wsAdd').setAttribute('aria-expanded', String(!pal.hidden)); };
  $('#wsUndo').onclick = () => { const u = undo.pop(); if (!u) return; st = W.cleanBoards(JSON.parse(u), indOk); build(); save(); say('Undone'); };
  $('#wsLock').onclick = () => { st.lock = !st.lock; if (st.lock) { pal.hidden = true; $('#wsAdd').setAttribute('aria-expanded', 'false'); } place(); bar(); save(); };
  $('#wsFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : view.requestFullscreen?.().catch(() => {})); if (!document.fullscreenEnabled) $('#wsFull').hidden = true;
  const onFull = () => { view.classList.toggle('ws-fs', !!document.fullscreenElement); $('#wsFull').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; place(); };
  $('#wsTabs').onclick = e => { const b = e.target.closest('[data-b]'); if (b) { if (b.dataset.b === st.on) return; st.on = b.dataset.b; build(); return save(); } if (e.target.closest('[data-more]')) boards(); };
  function boards() {
    const d = document.createElement('dialog'), cur = board(), full = st.boards.length >= W.MAX_BOARDS; d.className = 'ws-dlg'; d.setAttribute('aria-labelledby', 'wsBh');
    d.innerHTML = `<h2 id="wsBh">Boards</h2><form method="dialog" data-ren><label>Name of this board<input name="name" maxlength="40" value="${esc(cur.name)}" required></label><button class="small">Rename</button></form>
      <h3>New board</h3>${full ? `<p class="mu">You have ${W.MAX_BOARDS} boards, the most you can keep.</p>` : `<div class="ws-tpl">${Object.entries(W.TEMPLATES).map(([k, t]) => `<button type="button" class="ghost" data-tpl="${k}"><b>${esc(t[0])}</b><span class="mu">${esc(t[1])}</span></button>`).join('')}</div>`}
      <div class="row ws-dend">${full ? '' : '<button type="button" class="small ghost" data-dup>Copy this board</button>'}${st.boards.length > 1 ? '<button type="button" class="small danger" data-rm>Delete this board</button>' : ''}<button type="button" class="small ghost" data-x>Close</button></div>`;
    const go = fn => { mark(); fn(); d.close(); build(); save(); };
    d.onclick = e => { const t = e.target.closest('[data-tpl]'); if (t) go(() => { const b = W.fromTemplate(t.dataset.tpl); st.boards.push(b); st.on = b.id; }); if (e.target.closest('[data-dup]')) go(() => { const b = { ...structuredClone(cur), id: W.newId(), name: `${cur.name} copy`.slice(0, 40) }; st.boards.push(b); st.on = b.id; }); if (e.target.closest('[data-x]')) d.close();
      const r = e.target.closest('[data-rm]'); if (r) { if (!r.dataset.sure) { r.dataset.sure = 1; r.textContent = 'Press again to delete'; return; } go(() => { st.boards = st.boards.filter(b => b !== cur); st.on = st.boards[0].id; }); } };
    H.$('[data-ren]', d).onsubmit = e => { e.preventDefault(); const n = H.form(e.target).name.trim(); if (n) go(() => { cur.name = n.slice(0, 40); }); }; d.onclose = () => d.remove(); (document.fullscreenElement || document.body).append(d); d.showModal();
  }

  // ---------- life ----------
  let was = narrow(); const ro = new ResizeObserver(() => { if (drag) return; if (was !== narrow()) { was = narrow(); bar(); } place(); }); ro.observe(ws);
  const esc27 = e => { if (e.key === 'Escape' && big && !drag) { big = null; place(); redraw(); } }; addEventListener('keydown', esc27); document.addEventListener('fullscreenchange', onFull);
  const tick = setInterval(() => { if (document.hidden || drag) return; board().panels.forEach((p, i) => { if (['chart', 'watch', 'heat', 'positions', 'orders'].includes(p.t)) setTimeout(() => panel(p.id) === p && !gone && fill(p, true), i * 150); }); }, REFRESH);
  H.onLeave(() => { gone = true; clearInterval(tick); ro.disconnect(); removeEventListener('keydown', esc27); document.removeEventListener('fullscreenchange', onFull); charts.forEach(c => c.stop()); document.body.classList.remove('ws-busy'); if (timer) send(); });
  build();
}
