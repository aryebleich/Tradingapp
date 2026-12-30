// The Chart page (docs/PRO_SPEC.md, chart core): live candles and six other price styles, indicators the member edits, drawings
// kept on the account, 1 to 8 linked charts, templates, replay, scripts, the chart co-pilot, the order ticket and the order book.
// Its parts: chart-core.js (timeframes, looks, templates, alert conditions), chart-data.js (price history), chart-shapes.js and
// chart-store.js (drawings), chart-panels.js (the settings panels), indicators.js (the math), chartsync.js (links between charts).
import { detect, strength, CANDLES, PATTERNS } from './patterns.js';
import { analyze, oiLevelLines, OI_LINE_NOTE, PATTERN_NOTE } from './chartai.js';
import { canvasNote } from './i18n.js';
import * as T from './chart-types.js';
import * as LV from './chart-levels.js';
import { freshBadge } from './fresh.js';
import { INDICATORS, byId, computeKept, sma } from './indicators.js';
import { fontPx } from './display.js';
import * as CS from './chartsync.js';
import * as K from './chart-core.js';
import * as SH from './chart-shapes.js';
import { history, older } from './chart-data.js';
import { weak, onWeak } from './net.js'; // MB-06
import { remember } from './tabbar.js'; // MB-08: the symbol goes along to the other tabs
import { Drawings } from './chart-store.js';
import { onSync, sayReplaced, sayChanged } from './sync.js'; // A-10
import * as P from './chart-panels.js';
import { OrderLayer } from './chart-orders.js';
import * as OK from './orderkit.js';
import { hub } from './live-prices.js';
import { lineAt, cleanLine, sameLine } from './trendline.js';
import { nyParts, isTradingDay, PRE_MIN, AFTER_END_MIN } from './market-calendar.js';
import { run as runScript, backtest as scriptBacktest, EXAMPLE as SCRIPT_EXAMPLE } from './script.js';
let H;
// Round price levels (1, 2, 2.5 or 5 × a power of ten) and their labels with just enough decimals.
function niceTicks(lo, hi, count = 6) {
  if (!(hi > lo)) return [];
  const raw = (hi - lo) / Math.max(1, count - 1), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function tickLabel(ticks) {
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1, d = step >= 1 ? (Math.max(...ticks) >= 1000 ? 0 : 2) : step >= 0.1 ? 2 : step >= 0.01 ? 2 : 4;
  return v => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function registerChart(routes, helpers) {
  H = helpers;
  routes.chart = chartPage;
}

// Bull and bear markets: above or below the 200-day average (with the 50-day agreeing), golden and
// death crosses of the 50- and 200-day averages, and the 20% rule (a 20% fall from a peak starts a
// bear market; a 20% rise from a low starts a bull market).
export function regimes(c) {
  const s50 = sma(c, 50), s200 = sma(c, 200), state = [], marks = [];
  let peak = c[0], trough = c[0], phase = null;
  for (let i = 0; i < c.length; i++) {
    state.push(s200[i] == null ? null : c[i] > s200[i] && s50[i] > s200[i] ? 'bull' : c[i] < s200[i] && s50[i] < s200[i] ? 'bear' : null);
    if (i && s200[i] != null && s200[i - 1] != null && s50[i - 1] != null) {
      if (s50[i - 1] <= s200[i - 1] && s50[i] > s200[i]) marks.push({ i, kind: 'golden', label: 'Golden cross' });
      if (s50[i - 1] >= s200[i - 1] && s50[i] < s200[i]) marks.push({ i, kind: 'death', label: 'Death cross' });
    }
    peak = Math.max(peak, c[i]); trough = Math.min(trough, c[i]);
    if (phase !== 'bear' && c[i] <= peak * 0.8) { phase = 'bear'; marks.push({ i, kind: 'bear', label: 'Bear market (-20%)' }); trough = c[i]; }
    else if (phase !== 'bull' && trough > 0 && c[i] >= trough * 1.2 && (phase === 'bear' || i > 0)) { if (phase === 'bear') marks.push({ i, kind: 'bull', label: 'Bull market (+20%)' }); phase = 'bull'; peak = c[i]; }
  }
  return { s200, state, marks, now: state.at(-1) };
}
// Size of the company (mega to micro cap) and blue chip, from the profile.
const capCache = new Map();
const profile = sym => { if (!capCache.has(sym)) capCache.set(sym, H.api('/fundamentals/profile/' + encodeURIComponent(sym)).catch(() => null)); return capCache.get(sym); };
async function capBadge(sym, el) {
  if (!el || sym.includes('/')) { if (el) el.textContent = ''; return; }
  const p = await profile(sym); if (!p || !el.isConnected) return;
  const mc = p.ratios?.marketCap, cc = p.ratios?.capClass;
  const big = v => (v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${(v / 1e6).toFixed(0)}M`);
  el.innerHTML = p.kind === 'etf' ? `<span class="pill" title="${H.esc(p.etf.about)}">ETF · ${H.esc(p.etf.index)} · ${p.etf.expenseRatio}% a year</span>`
    : cc ? `<span class="pill cap-${cc.id}" title="${H.esc(cc.about)}">${H.esc(cc.name)} · ${big(mc)}</span>${p.blueChip ? ' <span class="pill blue" title="A large, long-established company with a record of steady results">Blue chip</span>' : ''}${p.style ? ` <span class="pill">${H.esc(p.style[0].toUpperCase() + p.style.slice(1))}</span>` : ''}` : '';
}
const symType = async sym => (sym.includes('/') ? 'crypto' : (await profile(sym))?.kind === 'etf' ? 'etf' : 'stock');

// ---------- settings (remembered on this device) ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const DEF = { tf: '1Day', layout: 1, symbols: ['SPY', 'QQQ', 'AAPL', 'BTC/USD', 'MSFT', 'NVDA', 'IWM', 'TLT'] };
const START = () => [K.cleanStudy({ id: 'sma', params: { length: 20 } }), K.cleanStudy({ id: 'sma', params: { length: 50 } }), K.cleanStudy({ id: 'rsi' })];
const svg = d => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TOOLBAR = [['none', '<path d="M5 3l10 7-4.5 1L8 16z"/>', 'Pointer: move the chart, pick a drawing'], ['trend', '<path d="M4 15L16 5"/><circle cx="4" cy="15" r="1.6"/><circle cx="16" cy="5" r="1.6"/>'], ['ray', '<path d="M4 14L18 5"/><circle cx="4" cy="14" r="1.6"/><circle cx="11" cy="9.5" r="1.6"/>'], ['ext', '<path d="M2 16L18 4"/><circle cx="7" cy="12.2" r="1.6"/><circle cx="13" cy="7.8" r="1.6"/>'], ['hline', '<path d="M2 10h16"/>'], ['vline', '<path d="M10 2v16"/>'], ['channel', '<path d="M3 12L14 4M6 17L17 9"/>'], ['rect', '<rect x="3.5" y="5.5" width="13" height="9"/>'], ['fib', '<path d="M3 4h14M3 8h14M3 11h14M3 16h14"/>'], ['fibx', '<path d="M3 15L8 7l3 4M12 3h5M12 7h5M12 11h5"/>'], ['arrow', '<path d="M4 16L15 5M8.5 5H15v6.5"/>'], ['text', '<path d="M5 5h10M10 5v11"/>'], ['vpr', '<path d="M4 3v14M4 5h5M4 8h9M4 11h12M4 14h6"/>'], ['trade', '<path d="M10 3v14M13.5 6.5C12.500 5 7 4.600 7 7.500s6.500 1.800 6.500 5S7.500 15 6.500 13.500"/>', 'Click to trade: sets the limit price'], ['alert', '<path d="M5.500 14h9l-1.200-1.800V9a3.300 3.300 0 0 0-6.600 0v3.200zM8.800 16.500h2.400"/>', 'Price alert: click a price (or right-click or long-press with any tool)'], ['erase', '<path d="M8 15.500l-4-4 6.500-7 5 4.800-5.800 6.200zM8 15.500h8.500"/>', 'Erase drawing']];
const GRID = { 1: '<rect x="3" y="4" width="14" height="12"/>', 2: '<path d="M3 4h14v12H3zM10 4v12"/>', 3: '<path d="M3 4h14v12H3zM10 4v12M10 10h7"/>', 4: '<path d="M3 4h14v12H3zM10 4v12M3 10h14"/>', 6: '<path d="M3 4h14v12H3zM7.700 4v12M12.300 4v12M3 10h14"/>', 8: '<path d="M3 4h14v12H3zM6.500 4v12M10 4v12M13.500 4v12M3 10h14"/>' };

async function chartPage(view, q) {
  const saved0 = load('qp_chart', null), cfg = { ...DEF, ...(saved0 || {}) }, signedIn = !!H.me();
  cfg.look = K.cleanLook(cfg.look); cfg.ov = K.cleanOverlays(cfg.ov || cfg.ind);
  // Before PRO-04 the averages, bands, RSI and MACD were fixed check boxes; they become indicators that can be edited.
  cfg.studies = saved0 ? K.cleanStudies([...(cfg.ov && saved0.ov ? [] : K.fromOldInd({ sma20: true, sma50: true, rsi: true, ...saved0.ind })), ...(saved0.studies || [])]) : START();
  cfg.own = K.cleanOwn(cfg.own); cfg.cmp = K.cleanCmp(cfg.cmp); cfg.link = CS.links(cfg); cfg.tf = K.tfOk(cfg.tf) ? cfg.tf : '1Day'; cfg.tfs = Array.isArray(cfg.tfs) ? cfg.tfs.map(t => (K.tfOk(t) ? t : cfg.tf)) : [];
  cfg.symbols = DEF.symbols.map((s, i) => (CS.symOk(cfg.symbols?.[i]) ? cfg.symbols[i] : s)); 
  // MB-02: with a finger, points snap to the candles unless the member turned the magnet off.
  cfg.magSet = cfg.magSet === true; cfg.magnet = cfg.magSet || !COARSE.matches ? cfg.magnet === true : true;
  const lib = { v: K.cleanCharts(signedIn ? (await H.api('/prefs/charts').catch(() => null))?.value : load('qp_charts', null)) };
  const useTemplate = t => { cfg.look = K.cleanLook(t.look); cfg.ov = K.cleanOverlays(t.ind); cfg.studies = K.cleanStudies(t.studies); cfg.own = K.cleanOwn(t.own); if (t.tf) { cfg.tf = t.tf; cfg.tfs = cfg.tfs.map(() => t.tf); } };
  // A-10: the settings used last on any device, unless this device keeps its own (Settings, The same on all your devices).
  let fromOther = null; const ownOnly = () => { try { return localStorage.getItem('qp_chart_own') === '1'; } catch { return false; } }, takeLast = l => { cfg.look = K.cleanLook(l.look); cfg.ov = K.cleanOverlays(l.ind); cfg.studies = K.cleanStudies(l.studies); cfg.own = K.cleanOwn(l.own); cfg.lastAt = l.at; };
  if (signedIn && !ownOnly() && lib.v.last && lib.v.last.at > (saved0?.lastAt || 0)) { if (saved0) { const n = structuredClone({ look: cfg.look, ov: cfg.ov, studies: cfg.studies, own: cfg.own }); takeLast(lib.v.last); if (JSON.stringify([n.look, n.ov, n.studies]) !== JSON.stringify([cfg.look, cfg.ov, cfg.studies])) fromOther = n; } else takeLast(lib.v.last); }
  else if (!saved0) { const t = lib.v.tpl.find(x => x.id === lib.v.def.all); if (t) useTemplate(t); }
  // A symbol that is already in one of the charts opens that chart; the others stay as they are.
  let active = 0; if (q.get('symbol') && CS.symOk(q.get('symbol').toUpperCase())) { const s = q.get('symbol').toUpperCase(), k = K.LAYOUTS.includes(cfg.layout) ? cfg.symbols.slice(0, cfg.layout).indexOf(s) : -1; if (k >= 0) active = k; else CS.setSymbol(cfg, 0, s); }
  if (K.tfOk(q.get('tf'))) cfg.tf = q.get('tf');
  // Search → an indicator (#/chart?add=rsi): it is added to the chart, once.
  if (byId(q.get('add')) && !cfg.studies.some(x => x.id === q.get('add')) && cfg.studies.length < K.MAX_STUDIES) cfg.studies.push(K.cleanStudy({ id: q.get('add') }));
  if (q.get('layout')) cfg.layout = +q.get('layout');
  // Charts per layout: 1 on Starter, 8 on the paid plan (src/billing/sale.js).
  const me = H.me(), maxLayout = (me?.role === 'admin' && !me?.previewPlan) || H.paid() ? 8 : 1;
  if (!K.LAYOUTS.includes(cfg.layout)) cfg.layout = 1; cfg.layout = Math.min(cfg.layout, maxLayout); if (active >= cfg.layout) active = 0;
  const popout = q.get('popout') === '1';
  document.body.classList.toggle('popout', popout);
  H.onLeave(() => document.body.classList.remove('popout'));
  const accts = await H.accounts(false, true);
  const IND = { regime: 'Bull / bear', vol: 'Volume', pat: 'Candle patterns', ai: 'Support and resistance', shape: 'Chart patterns', vp: 'Volume by price', oil: 'Options levels (walls, max pain, gamma flip)', ord: 'My orders, buys and sells', ev: 'Earnings and dividends' };
  const quick = ['5Min', '15Min', '1Hour', '1Day', '1Week'], opt = l => l.map(t => `<option value="${t}">${K.tfInfo(t).label}</option>`).join('');
  view.innerHTML = `<div id="chartRoot"><div class="charttop">
      ${popout ? '' : '<h1 style="margin:0">Chart</h1>'}
      <div class="cbar"><div class="seg" id="tf">${quick.map(t => `<button type="button" data-tf="${t}">${K.tfInfo(t).label}</button>`).join('')}</div>
      <select id="tfMore" aria-label="More timeframes" title="More timeframes"><option value="">More</option>${opt(K.TF_MAIN.filter(t => !quick.includes(t)))}${opt((cfg.ownTf || []).filter(K.tfOk))}<option value="own">Your own…</option></select>
      <select id="ctype" aria-label="Chart type" title="Chart type">${Object.entries(K.TYPES).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select>
      <button type="button" class="ghost small" id="indBtn" title="Add any of ${INDICATORS.length} indicators">ƒ Indicators (${INDICATORS.length})</button>
      <button type="button" class="ghost small" id="setBtn" title="Colors, scale, grid, sessions and more">Chart settings</button>
      <button type="button" class="ghost small" id="savBtn" title="Templates and saved layouts">Saved</button>
      <div class="seg" id="lay" role="group" aria-label="Charts on the page">${K.LAYOUTS.map(n => `<button type="button" data-l="${n}" class="${n === cfg.layout ? 'on' : ''}" aria-pressed="${n === cfg.layout}" ${n > maxLayout ? 'data-locked="1" title="More charts per layout come with the paid plan"' : `title="${n} chart${n > 1 ? 's' : ''}"`} aria-label="${n} chart${n > 1 ? 's' : ''}">${svg(GRID[n])}</button>`).join('')}</div>
      ${cfg.layout > 1 ? `<div class="seg" id="links" role="group" aria-label="Link the charts">${[['symbol', '🔗 Symbol', 'One symbol in every chart of the same color'], ['tf', 'Timeframe', 'One timeframe for every chart of the same color (off: each chart its own; the buttons set the active chart)'], ['crosshair', 'Crosshair', 'Show the time under the pointer in every chart of the same color'], ['range', 'Dates', 'Move and zoom the charts of the same color together']].map(([k, t, tt]) => `<button type="button" data-link="${k}" title="${tt}" aria-pressed="${cfg.link[k]}" class="${cfg.link[k] ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}
      <button type="button" class="ghost small" id="cmpBtn" title="Lay other symbols, or earlier years, over the chart">⇄ Compare</button>
      <select id="dates" style="width:auto;max-width:130px" aria-label="Dates on screen" title="Dates on screen"><option value="">Dates</option>${Object.entries(K.SPANS_BACK).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}<option value="at">Go to a date…</option></select>
      <button type="button" class="ghost small" id="rpBtn" title="Replay the price history bar by bar">⏵ Replay</button>
      <button type="button" class="ghost small" id="scBtn" title="Write your own indicator, strategy or alert">{ } Script</button>
      <button type="button" class="ghost small" id="fullBtn" title="Full screen (turn a phone sideways)" aria-pressed="false">⛶ Full screen</button>
      <button type="button" class="ghost small" data-wladd="*" title="Add this symbol to a watchlist (Shift+W)">☆ Watchlist</button>
      ${popout ? '' : '<button type="button" class="ghost small" id="pop" title="Open in a new window (drag it to another monitor)">⧉ Pop out</button>'}</div>
    </div>
    <div class="ctools" role="toolbar" aria-label="Drawing tools"><div class="seg" id="tools">${TOOLBAR.map(([k, d, t = SH.TOOLS[k]?.[0]]) => `<button type="button" data-tool="${k}" title="${t}" aria-label="${t}" class="${k === 'none' ? 'on' : ''}">${svg(d)}</button>`).join('')}</div>
      <div class="seg cundo"><button type="button" id="undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled>${svg('<path d="M7 5L3 9l4 4M3 9h8a5 5 0 0 1 0 8H8"/>')}</button><button type="button" id="redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled>${svg('<path d="M13 5l4 4-4 4M17 9H9a5 5 0 0 0 0 8h3"/>')}</button><button type="button" id="magnet" aria-pressed="${cfg.magnet}" class="${cfg.magnet ? 'on' : ''}" title="Magnet: drawings snap to the open, high, low or close" aria-label="Magnet">${svg('<path d="M5 4v6a5 5 0 0 0 10 0V4M5 7h3M12 7h3M8 4v6a2 2 0 0 0 4 0V4M5 4h3M12 4h3"/>')}</button></div></div>
    <div class="replaybar" id="rpBar" hidden><b>Replay</b> <input type="range" id="rpPos" min="20" max="100" value="60" aria-label="Start point"> <button type="button" class="small ghost" id="rpBack" title="One bar back">⏮</button><button type="button" class="small" id="rpPlay">⏵ Play</button><button type="button" class="small ghost" id="rpStep" title="One bar forward">⏭</button>
      <select id="rpSpeed" aria-label="Speed"><option value="1000">1×</option><option value="500">2×</option><option value="200" selected>5×</option><option value="100">10×</option></select><span class="mu small-print" id="rpAt"></span><button type="button" class="small ghost" id="rpExit">Exit replay</button></div>
    <div class="chips studies" id="studies"></div>
    <div class="chips inds">${Object.entries(IND).map(([k, t]) => `<label class="chk"${k === 'oil' ? ` title="${H.esc(OI_LINE_NOTE)}"` : ''}><input type="checkbox" data-ind="${k}" ${cfg.ov[k] ? 'checked' : ''}>${t}</label>`).join('')}</div>
    <div class="cpager" id="pager" ${cfg.layout > 1 ? '' : 'hidden'}><button type="button" class="ghost small" id="pgPrev" aria-label="Previous chart">‹</button><b id="pgAt" data-no-tr></b><button type="button" class="ghost small" id="pgNext" aria-label="Next chart">›</button></div>
    <div class="cbody"><div class="chartgrid l${cfg.layout}" id="grid"></div><aside class="card cset" id="cset" role="dialog" aria-labelledby="csetH" hidden></aside></div>
    <form class="copilot" id="cpForm"><span class="cp-ic" aria-hidden="true">✦</span><input id="cpQ" maxlength="500" autocomplete="off" placeholder="Ask about this chart, like &quot;where did volume spike?&quot;" aria-label="Ask the chart co-pilot"><button>Ask</button><button type="button" class="ghost small" id="cpClear" hidden>Clear</button></form>
    <div class="copilot-out mu" id="cpOut" hidden></div></div>
    <div class="card scriptcard" id="scCard" hidden><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Brightolio Script <span class="mu small-print">Pine-style syntax</span></h2><select id="scSaved" aria-label="Saved scripts"><option value="">Saved scripts…</option></select></div>
      <textarea id="scSrc" spellcheck="false" rows="14" data-no-tr></textarea>
      <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><button type="button" id="scRun">Run on the chart</button><input id="scName" placeholder="Name" style="max-width:180px"><label class="chk"><input type="checkbox" id="scAlert"> Alert me after each close when an alertcondition() is true</label><button type="button" class="ghost" id="scSave">Save</button><button type="button" class="ghost small" id="scEx">Example</button><button type="button" class="ghost small" id="scClear">Remove from chart</button></div>
      <div class="err" id="scErr"></div><div id="scOut"></div>
      <details class="mu small-print"><summary>What you can write</summary><p>indicator("Name", overlay=false) or strategy("Name") · len = input(14, "Length") · ta.sma / ema / wma / rma / rsi / macd / bb / stoch / atr / tr / stdev / highest / lowest / change / roc / mom / sum / crossover / crossunder / cci / mfi / obv / vwap / adx / dmi / supertrend / psar · plotshape(cond, "Name") marks bars · ind("keltner", "Upper", length=20) for any of the ${INDICATORS.length} indicators · open high low close volume hl2 hlc3 ohlc4 bar_index · close[1] = the bar before · a ? b : c · and or not · plot(series, "Title", color=color.blue) · hline(70) · strategy.entry("Long", strategy.long, when=cond) · strategy.close("Long", when=cond) · alertcondition(cond, "Message"). Backtests enter and exit at the next bar's open, all money in, no fees. Brightolio Script is its own language with a familiar style; it is not TradingView's Pine Script.</p></details></div>
    <div class="chartside" id="side"></div>`;
  let tool = 'none', gone = false;
  const panels = [], root = H.$('#chartRoot', view), phone = matchMedia('(max-width: 640px), (max-height: 520px) and (pointer: coarse)'), esc = H.esc;
  const save = () => { const { tf, tfs, link, layout, symbols, ov, studies, own, cmp, cmpPct, look, groups, magnet, magSet, ownTf } = cfg; keep('qp_chart', { tf, tfs, link, layout, symbols, ov, studies, own, cmp, cmpPct, look, groups, magnet, magSet, ownTf, lastAt: cfg.lastAt }); follow2(); };
  const setKey = () => JSON.stringify([cfg.look, cfg.ov, cfg.studies, cfg.own]); let sentKey = setKey(), lastT = 0;
  const putCharts = async () => { const r = await H.api('/prefs/charts', { method: 'PUT', body: { value: lib.v } }); lib.v = K.cleanCharts(r.value); return r; };
  /** A change of the look or the indicators goes to the account a moment later, so the next device opens with it. */
  function follow2() { if (!signedIn || popout || ownOnly() || setKey() === sentKey) return; clearTimeout(lastT); lastT = setTimeout(sendLast, 1500); }
  async function sendLast() { clearTimeout(lastT); lastT = 0; sentKey = setKey(); cfg.lastAt = Date.now(); lib.v.last = { at: cfg.lastAt, look: cfg.look, ind: cfg.ov, studies: cfg.studies, own: cfg.own }; try { await putCharts(); } catch { sentKey = ''; } }
  const redraw = () => panels.forEach(p => p.draw());
  // ---------- drawings, one store per symbol and timeframe ----------
  const stores = new Map();
  const storeOf = (sym, tf) => {
    const k = `${sym}|${tf}`; if (stores.has(k)) return stores.get(k);
    const s = new Drawings({ api: H.api, on: signedIn, sym, tf, note: m => panels.forEach(p => p.store === s && p.syncNote(m)), changed: (me, from) => {
      panels.forEach(p => p.store === me && p.draw()); undoState();
      if (!from) for (const o of stores.values()) if (o !== me && o.sym === me.sym) { const next = [...me.list.filter(d => !d.only), ...o.list.filter(d => d.only)]; if (JSON.stringify(next) !== JSON.stringify(o.list)) { o.base = [...me.list.filter(d => !d.only), ...o.base.filter(d => d.only)]; o.set(next, { from: true }); } }
    } });
    stores.set(k, s); s.load(); return s;
  };
  const undoState = () => { const s = panels[active]?.store?.steps; const u = H.$('#undo', view); if (!u) return; u.disabled = !s?.canUndo; H.$('#redo', view).disabled = !s?.canRedo; };
  const setTool = t => { tool = t; H.$$('[data-tool]', view).forEach(x => { x.classList.toggle('on', x.dataset.tool === t); x.setAttribute('aria-pressed', String(x.dataset.tool === t)); }); panels.forEach(p => { p.temp = null; if (t !== 'none') p.pick(null); p.cursor(); p.draw(); }); };
  const grid = H.$('#grid', view), sees = typeof IntersectionObserver === 'function' ? new IntersectionObserver(l => { for (const e of l) { const p = panels.find(x => x.el === e.target); if (p) { p.seen = e.isIntersecting; if (p.seen && p.want) p.load(); follow(); } } }, { rootMargin: '200px' }) : null;
  const mine = new Map(); // C-10: the member's own indicators, by id
  const page = { cfg, save, mine, tool: () => tool, focus: i => setActive(i), storeOf, done: () => { if (tool !== 'none') setTool('none'); undoState(); }, magnet: () => cfg.magnet, style: load('qp_drawstyle', {}), root, panels,
    active: () => active, press: id => H.$('#' + id, view).click(), stop: () => setTool('none') };
  for (let i = 0; i < cfg.layout; i++) {
    const el = document.createElement('div'); el.className = 'card cpanel';
    el.innerHTML = `<div class="chead">${cfg.layout > 1 ? `<button type="button" class="cgroup" data-g></button>` : ''}<input class="csym" value="${esc(cfg.symbols[i])}" aria-label="Symbol" autocapitalize="characters" autocomplete="off" spellcheck="false" data-no-tr><span class="ptf mu small-print" data-no-tr></span><span class="ohlc mu" data-no-tr></span><span class="capbadge"></span><span class="regbadge"></span></div><div class="cwrap"><canvas tabindex="0"></canvas><div class="cdraw" role="toolbar" aria-label="Selected drawing" hidden></div></div><div class="calert" role="group" aria-label="Price alert" hidden></div><details class="clv" hidden><summary></summary><ul></ul></details><div class="cstate small-print" role="status"></div><div class="cnote mu small-print"></div>`;
    grid.append(el);
    const p = new Panel(el, i, page);
    panels.push(p);
    H.$('.csym', el).onchange = e => setSym(i, e.target.value.trim().toUpperCase() || 'SPY', true);
    p.syncNote = msg => { const n = H.$('.cnote', el); if (!n) return; n.querySelector('.syncerr')?.remove(); if (msg) n.insertAdjacentHTML('beforeend', ` <span class="syncerr err">Drawings are saved on this device, but not yet on your account: ${esc(msg)}</span>`); };
    const gb = H.$('[data-g]', el); if (gb) { const show = () => { const g = CS.groupOf(cfg, i); gb.className = `cgroup g${g}`; gb.title = `Link color: ${CS.GROUP_NAMES[g]}. Charts of the same color follow each other.`; gb.setAttribute('aria-label', gb.title); }; show(); gb.onclick = () => { const again = CS.setGroup(cfg, i, (CS.groupOf(cfg, i) + 1) % 5); save(); show(); H.$('.csym', el).value = cfg.symbols[i]; if (again) p.load(); tfButtons(); }; }
    // Phones show one chart at a time: a swipe on its header goes to the next.
    swipe(H.$('.chead', el));
  }
  function swipe(hd) { let sx = null; hd.addEventListener('pointerdown', e => { sx = e.target.matches('input') ? null : e.clientX; }); hd.addEventListener('pointerup', e => { if (sx != null && phone.matches && Math.abs(e.clientX - sx) > 40) go(e.clientX < sx ? 1 : -1); sx = null; }); hd.addEventListener('pointercancel', () => { sx = null; }); }
  swipe(H.$('#pager', view));
  const setActive = i => { if (active === i) return; panels[active].pick(null); active = i; panels.forEach((p, j) => p.el.classList.toggle('active', j === i)); tfButtons(); side(); undoState(); pager(); remember(cfg.symbols[i]); };
  const pager = () => { const e = H.$('#pgAt', view); if (e) e.textContent = `${panels[active].sym} · ${active + 1} of ${cfg.layout}`; };
  const go = d => { setActive((active + d + cfg.layout) % cfg.layout); if (panels[active].want) panels[active].load(); panels[active].draw(); };
  H.$('#pgPrev', view).onclick = () => go(-1); H.$('#pgNext', view).onclick = () => go(1);
  // CHART-01: the panes' links. A symbol typed in one pane goes to all when the symbol is linked (and
  // to pop-out windows with the symbol linked); the timeframe buttons set all panes or the active one.
  const tfButtons = () => { const t = CS.paneTf(cfg, active); H.$$('[data-tf]', view).forEach(x => x.classList.toggle('on', x.dataset.tf === t)); const m = H.$('#tfMore', view); if (![...m.options].some(o => o.value === t)) { if (quick.includes(t)) m.value = ''; else { m.options[m.options.length - 1].insertAdjacentHTML('beforebegin', opt([t])); m.value = t; } } else m.value = t; m.classList.toggle('on', !!m.value); const own = new Set(panels.map(p => p.tf)).size > 1; panels.forEach(p => { const e = H.$('.ptf', p.el); if (e) e.textContent = cfg.layout > 1 && (own || !cfg.link.tf) ? K.tfInfo(p.tf).label : ''; }); };
  const setTf = t => { const on = CS.setTf(cfg, active, t); save(); on.forEach(j => panels[j] && panels[j].load({ keep: true })); tfButtons(); };
  const bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('brightolio-chart') : null;
  H.onLeave(() => bc?.close());
  const setSym = (i, sym, share) => {
    if (!CS.symOk(sym)) { H.$('.csym', panels[i].el).value = cfg.symbols[i]; return; }
    const changed = CS.setSymbol(cfg, i, sym); save();
    changed.forEach(j => { const p = panels[j]; if (!p) return; H.$('.csym', p.el).value = sym; p.load(); });
    if (changed.includes(active)) { side(); remember(sym); } follow(); pager(); autoTemplate(sym);
    if (share && cfg.link.symbol) bc?.postMessage({ type: 'symbol', sym });
  };
  // CH-01: a default template for stocks, ETFs or crypto is put on when the symbol becomes one.
  let lastType = null; const autoTemplate = async sym => { const D = lib.v.def; if (!D.stock && !D.etf && !D.crypto) return; const t = await symType(sym); if (gone || t === lastType || panels[active].sym !== sym) return; const first = lastType === null; lastType = t; const tp = lib.v.tpl.find(x => x.id === D[t]); if (tp && (!first || !saved0)) { useTemplate(tp); applied(); } };
  if (bc) bc.onmessage = e => { if (e.data?.type === 'symbol' && cfg.link.symbol && typeof e.data.sym === 'string') setSym(active, e.data.sym.toUpperCase(), false); };
  H.$$('[data-link]', view).forEach(b => (b.onclick = () => {
    const k = b.dataset.link, reload = CS.toggleLink(cfg, k, active); save();
    b.classList.toggle('on', cfg.link[k]); b.setAttribute('aria-pressed', String(cfg.link[k]));
    if (k === 'symbol') reload.forEach(j => { const p = panels[j]; if (p) { H.$('.csym', p.el).value = cfg.symbols[j]; p.load(); } });
    if (k === 'tf') { reload.forEach(j => panels[j]?.load({ keep: true })); tfButtons(); }
    if (k === 'range' && cfg.link.range) panels[active].onRange();
    if (k === 'crosshair' && !cfg.link.crosshair) panels.forEach(p => { p.ext = null; p.draw(); });
  }));
  let crossRaf = 0, crossT = null, crossFrom = -1;
  panels.forEach(p => {
    p.onCross = t => { if (!cfg.link.crosshair || cfg.layout < 2) return; crossT = t; crossFrom = p.i; if (!crossRaf) crossRaf = requestAnimationFrame(() => { crossRaf = 0; const mates = CS.peers(cfg, crossFrom); panels.forEach(o => { if (o.i !== crossFrom && mates.includes(o.i)) { o.ext = crossT; o.draw(); } }); }); };
    p.onRange = () => { if (!cfg.link.range || cfg.layout < 2) return; const r = p.range(); if (r) CS.peers(cfg, p.i).forEach(j => j !== p.i && panels[j]?.showRange(r)); };
  });
  tfButtons(); pager();
  // The chart co-pilot: the question about the active chart becomes drawings and a short answer.
  const cpOut = H.$('#cpOut', view), cpClear = H.$('#cpClear', view);
  H.$('#cpForm', view).onsubmit = async e => {
    e.preventDefault();
    const q = H.$('#cpQ', view).value.trim(), p = panels[active]; if (!q || !p) return;
    const btn = e.target.querySelector('button'); btn.disabled = true; cpOut.hidden = false; cpOut.textContent = 'Reading the chart...';
    try {
      const r = await H.api('/chartai/ask', { body: { symbol: p.sym, prompt: q } });
      p.copilot = r; p.draw(); cpClear.hidden = false;
      cpOut.innerHTML = `<b>${H.esc(r.symbol)}:</b> ${H.esc(r.answer)} <span class="small-print">(${r.left} question${r.left === 1 ? '' : 's'} left today)</span>`;
    } catch (err) { cpOut.innerHTML = `<span class="err">${H.esc(err.message)}</span>${err.upgrade ? ' <a href="#/funding">See plans</a>' : ''}`; }
    btn.disabled = false;
  };
  cpClear.onclick = () => { panels.forEach(p => { p.copilot = null; p.draw(); }); cpOut.hidden = true; cpClear.hidden = true; };
  panels[active].el.classList.add('active'); remember(cfg.symbols[active]);
  // ---------- live prices: one shared stream for the tab; each symbol's bars move once, whatever the number of charts ----------
  let liveOn = null, liveAt = 0; const lastPx = new Map();
  const live = hub.subscribe([], u => {
    if (!(u.price > 0)) return; const t = Date.parse(u.time) || Date.now(); liveAt = Date.now(); lastPx.set(u.symbol, u.price); const did = new Set();
    for (const p of panels) { if (p.sym !== u.symbol || !p.entry || p.entry.synthetic || !p.entry.ohlc) continue; const e = p.entry; let how = did.has(e) ? e.how : (did.add(e), e.how = K.putPrice(e.bars, u.price, t, e.info, u.symbol)); if (how) p.tick(how); }
  }, on => { const was = liveOn; liveOn = on; panels.forEach(p => p.state(on ? '' : was === true || p.wasLive ? 'drop' : '', liveAt)); if (on) panels.forEach(p => { p.wasLive = true; }); });
  const follow = () => live.set(panels.filter(p => p.seen !== false && (!phone.matches || p.i === active)).map(p => p.sym)); H.onLeave(() => live.stop());
  // Once a minute the newest bars are read again (volume, corrections), only for charts on screen while their market trades.
  const again = setInterval(() => { if (document.hidden || gone) return; for (const p of panels) if (p.seen !== false && p.bars.length && !p.full && (p.sym.includes('/') || marketAwake())) { p.refresh(); p.cmpAgain(); } }, 60e3); H.onLeave(() => clearInterval(again));
  // MB-06: nothing is loaded in the background; back on screen after a minute or more, the charts catch up at once.
  let away = 0; const onBack = () => { if (document.hidden) { away = Date.now(); return; } if (away && Date.now() - away > 60e3) for (const p of panels) if (p.seen !== false && p.bars.length && !p.full) p.refresh(); away = 0; };
  document.addEventListener('visibilitychange', onBack); H.onLeave(() => document.removeEventListener('visibilitychange', onBack)); H.onLeave(onWeak(() => panels.forEach(p => p.status())));
  // P-04: the chart being used first, then the others when the page is idle or they come into view.
  panels.forEach(p => { p.want = true; sees?.observe(p.el); }); panels[active].load(); H.onLeave(() => sees?.disconnect());
  const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 300)); if (!phone.matches || !sees) panels.filter(p => p.i !== active).forEach((p, k) => idle(() => setTimeout(() => !gone && p.want && p.load(), k * 120)));
  follow(); if (saved0) symType(panels[0].sym).then(t => { lastType ??= t; }); else autoTemplate(panels[0].sym);

  H.$$('[data-tf]', view).forEach(b => (b.onclick = () => setTf(b.dataset.tf)));
  H.$('#tfMore', view).onchange = e => {
    const v = e.target.value; if (!v) return tfButtons(); if (v !== 'own') return setTf(v);
    P.ask({ title: 'Your own timeframe', label: 'Length of one bar', hint: 'Minutes from 1 to 59 (3m, 45m) or hours from 1 to 23 (2h, 6h).', ok: 'Use it' }, H).then(t => { try { if (t == null) return tfButtons(); const tf = K.parseTf(t); if (!K.TF_MAIN.includes(tf)) cfg.ownTf = [...new Set([tf, ...(cfg.ownTf || [])])].slice(0, 6); setTf(tf); } catch (er) { tfButtons(); panels[active].say(er.message); } });
  };
  // CH-10: any dates, as far back as the prices go.
  H.$('#dates', view).onchange = async e => {
    const v = e.target.value, p = panels[active]; e.target.value = ''; if (!v || !p.bars.length) return; if (p.full) return p.say('Leave the replay first.');
    if (v !== 'at') return p.goTo(K.spanStart(v), null);
    const t = await P.ask({ title: 'Go to a date', label: 'Date', hint: 'Such as 2020-03-16.', ok: 'Go', type: 'date' }, H), d = Date.parse(t || ''); if (t == null) return; if (!(d > 0) || d > Date.now()) return p.say('Pick a date in the past.'); p.goTo(d, 'at');
  };
  H.$('#ctype', view).value = cfg.look.type; H.$('#ctype', view).onchange = e => { cfg.look.type = e.target.value; applied(false); panel.refresh(); };
  H.$$('[data-tool]', view).forEach(b => (b.onclick = () => setTool(b.dataset.tool)));
  H.$('#undo', view).onclick = () => { panels[active].pick(null); panels[active].store?.undo(); undoState(); }; H.$('#redo', view).onclick = () => { panels[active].pick(null); panels[active].store?.redo(); undoState(); };
  H.$('#magnet', view).onclick = e => { cfg.magnet = !cfg.magnet; cfg.magSet = true; save(); panels[active].tbar = null; panels[active].draw(); e.currentTarget.classList.toggle('on', cfg.magnet); e.currentTarget.setAttribute('aria-pressed', String(cfg.magnet)); };
  const onKey = e => { if (e.target.closest?.('input, textarea, select, dialog, [contenteditable]')) return; if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); H.$(e.shiftKey ? '#redo' : '#undo', view).click(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); H.$('#redo', view).click(); } else if (e.key === 'Escape') { if (tool !== 'none') setTool('none'); else if (!H.$('#cset', view).hidden) panel.close(); else if (root.classList.contains('cfull')) full(false); } };
  addEventListener('keydown', onKey); H.onLeave(() => { gone = true; if (lastT) sendLast(); removeEventListener('keydown', onKey); stores.forEach(s => s.stop()); });
  const retry = () => stores.forEach(s => { if (s.dirty && s.fails < 99) s.send(); }); addEventListener('online', retry); H.onLeave(() => removeEventListener('online', retry));
  // A-10: what another screen of this member changed shows here too: drawings, alerts, saved layouts and the last settings.
  const useLast = (l, d) => { const was = structuredClone({ look: cfg.look, ind: cfg.ov, studies: cfg.studies, own: cfg.own, at: cfg.lastAt || 0 }), had = setKey(); takeLast(l); sentKey = setKey(); if (sentKey === had) return save(); applied(); sayChanged(d, 'Chart settings', () => { takeLast({ ...was, at: Date.now() }); applied(); }); };
  if (signedIn) H.onLeave(onSync(['drawings', 'alerts', 'prefs:charts'], async d => {
    if (gone) return; if (d.topic === 'alerts') return panels.forEach(p => p.bars.length && p.loadAlerts()); if (d.topic === 'drawings') return stores.forEach(s => { if ((!d.about || d.about === s.sym) && !s.dirty) s.load(); });
    const r = await H.api('/prefs/charts').catch(() => null); if (!r || gone || lastT) return; lib.v = K.cleanCharts(r.value); const l = lib.v.last; if (l && !ownOnly() && !popout && l.at > (cfg.lastAt || 0) && !panels.some(p => p.full)) useLast(l, d);
  }));
  if (fromOther) setTimeout(() => { if (!gone) sayChanged({ device: 'another device' }, 'Chart settings', () => { takeLast({ look: fromOther.look, ind: fromOther.ov, studies: fromOther.studies, own: fromOther.own, at: Date.now() }); applied(); }); }, 800);
  H.$$('[data-l]', view).forEach(b => (b.onclick = () => { if (b.dataset.locked) { location.hash = '#/funding'; return; } cfg.layout = +b.dataset.l; save(); H.render(); }));
  H.$$('[data-ind]', view).forEach(c => (c.onchange = () => { cfg.ov[c.dataset.ind] = c.checked; save(); redraw(); panels.forEach(p => p.listAuto()); panel.refresh(); if (c.dataset.ind === 'ev') panels.forEach(p => p.loadDates()); }));

  // ---------- full screen (a phone turns sideways) ----------
  let turning = false, byTurn = false;
  const full = async (on, turned = false) => {
    turning = true; byTurn = on && turned;
    if (on && turned) { /* turned by hand: the chart fills the window; the browser allows its own full screen only after a tap */ }
    else if (on) { try { await root.requestFullscreen(); await screen.orientation?.lock?.('landscape').catch(() => {}); } catch { /* an iPhone has no full screen for pages: the chart fills the window instead */ } }
    else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    root.classList.toggle('cfull', on); document.body.classList.toggle('haschartfull', on); H.$('#fullBtn', view).setAttribute('aria-pressed', String(on)); H.$('#fullBtn', view).textContent = on ? '⛶ Leave full screen' : '⛶ Full screen'; setTimeout(() => { turning = false; onTurn(true); }, 60);
  };
  // MB-01: a phone turned sideways shows the chart alone, and turned back it shows the page again.
  const side90 = matchMedia('(orientation: landscape) and (max-height: 520px) and (pointer: coarse)'), sideways = () => (screen.orientation?.type || '').startsWith('landscape') || Math.abs(globalThis.orientation || 0) === 90;
  // again: right after a change, for a phone that was turned back meanwhile. It never opens the full screen the member just left.
  const onTurn = again => { if (turning || gone || document.querySelector('dialog[open]')) return; const is = root.classList.contains('cfull'); if (again !== true && side90.matches && sideways() && !is) full(true, true); else if (!side90.matches && is && byTurn) full(false); else redraw(); };
  side90.addEventListener('change', onTurn); H.onLeave(() => side90.removeEventListener('change', onTurn));
  H.$('#fullBtn', view).onclick = () => full(!root.classList.contains('cfull'));
  const onFull = () => { if (!document.fullscreenElement && root.classList.contains('cfull')) full(false); }; document.addEventListener('fullscreenchange', onFull); H.onLeave(() => { document.removeEventListener('fullscreenchange', onFull); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); document.body.classList.remove('haschartfull'); });

  // ---------- indicators, looks, templates: the panel beside the chart ----------
  const studiesEl = H.$('#studies', view), scCard = H.$('#scCard', view), src = H.$('#scSrc', view), scOut = H.$('#scOut', view), scErr = H.$('#scErr', view); let saved = [], savedId = null;
  const drawStudies = () => {
    studiesEl.innerHTML = cfg.studies.map((st, k) => { const d = byId(st.id), nums = Object.entries(st.params).filter(([n]) => ['length', 'fast', 'slow', 'signal', 'k', 'd', 'mult'].includes(n)).map(x => x[1]).join(', ');
      return `<span class="chip study${st.hide ? ' off' : ''}"><i class="sw" style="background:${P.colorOf(st, k, 0)}" aria-hidden="true"></i><b>${H.esc(d.name.replace(/^.*\(([A-Z]{2,5})\)$/, '$1'))}</b>${nums ? ` <span class="mu">${H.esc(nums)}</span>` : ''}${st.tf ? ` <span class="mu">${K.tfInfo(st.tf).label}</span>` : ''} <button type="button" class="small ghost" data-eye="${k}" aria-pressed="${!st.hide}" aria-label="${st.hide ? 'Show' : 'Hide'} ${H.esc(d.name)}" title="${st.hide ? 'Show' : 'Hide'}">${st.hide ? '◌' : '◉'}</button><button type="button" class="small ghost" data-edit="${k}" aria-label="Settings of ${H.esc(d.name)}" title="Settings and alerts">⚙</button><button type="button" class="small ghost" data-rm="${k}" aria-label="Remove ${H.esc(d.name)}" title="Remove">×</button></span>`; }).join('') + cfg.own.map(id => { const x = mine.get(id); return x ? `<span class="chip study"><b>${H.esc(x.name)}</b> <span class="mu">yours</span> <button type="button" class="small ghost" data-oed="${id}" aria-label="Change ${H.esc(x.name)}" title="Change">⚙</button><button type="button" class="small ghost" data-orm="${id}" aria-label="Take ${H.esc(x.name)} off the chart" title="Take off the chart">×</button></span>` : ''; }).join('') + cfg.cmp.map((c, i) => { const n = K.cmpName(c, 'This symbol'); return `<span class="chip study"><i class="sw" style="background:${P.CMP_COLORS[i]}" aria-hidden="true"></i><b data-no-tr>${H.esc(n)}</b> <button type="button" class="small ghost" data-crm="${i}" aria-label="Stop comparing with ${H.esc(n)}" title="Remove">×</button></span>`; }).join('');
    H.$$('[data-crm]', studiesEl).forEach(b => (b.onclick = () => { panel.cmpSet(cfg.cmp.filter((_, i) => i !== +b.dataset.crm)); }));
    H.$$('[data-orm]', studiesEl).forEach(b => (b.onclick = () => { cfg.own = cfg.own.filter(i => i !== +b.dataset.orm); applied(false); })); H.$$('[data-oed]', studiesEl).forEach(b => (b.onclick = () => ownEdit(mine.get(+b.dataset.oed))));
    H.$$('[data-rm]', studiesEl).forEach(b => (b.onclick = () => { cfg.studies.splice(+b.dataset.rm, 1); panel.close('study'); applied(false); }));
    H.$$('[data-eye]', studiesEl).forEach(b => (b.onclick = () => { const s = cfg.studies[+b.dataset.eye]; if (s.hide) delete s.hide; else s.hide = true; applied(false); }));
    H.$$('[data-edit]', studiesEl).forEach(b => (b.onclick = () => panel.study(cfg.studies[+b.dataset.edit])));
  };
  /** After any change of look, indicators or template. sync: the toolbar's own controls too. */
  const applied = (sync = true) => { save(); drawStudies(); panels.forEach(p => p.restyle()); if (sync) { H.$('#ctype', view).value = cfg.look.type; H.$$('[data-ind]', view).forEach(c => (c.checked = cfg.ov[c.dataset.ind])); tfButtons(); panels.forEach(p => p.loadedTf && p.loadedTf !== p.tf && p.load({ keep: true })); } };
  const panel = P.settings({ H, el: H.$('#cset', view), cfg, lib, applied, active: () => panels[active], setTool, useTemplate, render: () => H.render(), save, saveLib: async () => { if (!signedIn) return keep('qp_charts', lib.v); sayReplaced((await putCharts()).replaced, 'your chart layouts', async () => { lib.v = K.cleanCharts((await H.api('/prefs/charts')).value); }); }, maxLayout, reload: () => { panels.forEach(p => { p.loadAlerts(); }); } });
  drawStudies();
  // ---------- C-10, CH-08: the member's own indicators, made without code or as a script ----------
  const loadMine = async () => { if (!signedIn) return; const l = await H.api('/scripts').catch(() => null); if (!l || gone) return; saved = l; mine.clear(); l.forEach(x => mine.set(x.id, x)); drawStudies(); redraw(); };
  /** Draws a script on the active chart without keeping it. null takes it away. */
  const tryIt = source => { const p = panels[active]; if (source == null) { panels.forEach(x => { x.script = null; x.draw(); }); return null; } if (!p.bars.length) throw new Error('The chart has no prices yet.'); const r = runScript(source, p.bars); panels.forEach(x => { if (x !== p && x.script) { x.script = null; x.draw(); } }); p.script = { r, bt: null, src: source, len: p.barKey() }; p.draw(); return { r, bars: p.bars.length, when: i => tlabel(p.bars[i].t, p.tf, true) }; };
  const build = (item = {}) => { if (!signedIn) { location.hash = '#/login'; return; } scCard.hidden = true; panel.build(item, { sym: panels[active].sym, preview: tryIt, done: () => tryIt(null), asScript: (text, name) => openScript({ source: text, name }), save: async x => { const { id } = await H.api('/scripts', { body: { ...x, symbol: panels[active].sym } }); if (!cfg.own.includes(id) && cfg.own.length < K.MAX_OWN) cfg.own.push(id); await loadMine(); panel.close('build'); applied(false); panels[active].say(cfg.own.includes(id) ? `Saved “${x.name}”.` : `Saved “${x.name}”. The chart already has ${K.MAX_OWN} of your indicators; take one off to show it.`); } }); };
  const openScript = x => { panel.close('build'); if (root.classList.contains('cfull')) full(false); scCard.hidden = false; savedId = x.id || null; src.value = x.source; H.$('#scName', view).value = x.name || ''; H.$('#scAlert', view).checked = !!x.alert; loadSaved(); runIt(); scCard.scrollIntoView({ block: 'nearest' }); src.focus({ preventScroll: true }); };
  const ownEdit = x => (x.spec ? build(x) : openScript(x));
  /** A shared indicator: shown to read and to try; saving makes the member's own copy. */
  async function sharedOne(code) {
    if (!code) return; let x; try { x = await H.api('/scripts/shared/' + encodeURIComponent(code)); } catch (e) { return panels[active].say(e.message); } if (gone) return;
    const d = document.createElement('dialog'); d.className = 'secure'; d.setAttribute('aria-labelledby', 'shH');
    d.innerHTML = `<form method="dialog"><h2 id="shH">Shared indicator</h2><p><b data-no-tr>${H.esc(x.name)}</b></p><p class="mu">Made by another person, not checked by Brightolio. It can only draw on your chart: it can't see your account or place an order. What it marked in the past is not a forecast.</p><details><summary>What it does</summary><pre class="small-print" data-no-tr style="white-space:pre-wrap;max-height:40vh;overflow:auto">${H.esc(x.source)}</pre></details><div class="err" role="alert"></div><div class="row"><button type="button" data-try>Try it on the chart</button>${signedIn ? '<button type="button" class="ghost" data-copy>Save my own copy</button>' : ''}<button value="no" class="ghost">Close</button></div></form>`;
    document.body.append(d); d.onclose = () => { d.remove(); if (!gone) globalThis.history.replaceState(globalThis.history.state, '', '#/chart'); }; H.onLeave(() => d.remove()); d.showModal(); const err = H.$('.err', d);
    H.$('[data-try]', d).onclick = async () => { try { for (let i = 0; i < 40 && !panels[active].bars.length; i++) await new Promise(r => setTimeout(r, 200)); tryIt(x.source); d.close(); panels[active].say(`Trying “${x.name}”. It goes away when you leave this page.`); } catch (e) { err.textContent = e.message; } };
    const c = H.$('[data-copy]', d); if (c) c.onclick = async () => { c.disabled = true; try { const r = await H.api('/scripts', { body: { name: x.name, symbol: panels[active].sym, source: x.source, spec: x.spec } }); if (cfg.own.length < K.MAX_OWN) cfg.own.push(r.id); await loadMine(); applied(false); d.close(); panels[active].say(`Saved your copy of “${x.name}”.`); } catch (e) { err.textContent = e.message; c.disabled = false; } };
  }
  const shareLink = code => `${location.origin}${location.pathname}#/chart?script=${code}`;
  H.$('#cmpBtn', view).onclick = () => panel.compare(); H.$('#setBtn', view).onclick = () => panel.look(); H.$('#savBtn', view).onclick = () => panel.saved();
  H.$('#indBtn', view).onclick = () => P.library({ H, cfg, root, fav: () => lib.v.fav || [], setFav: list => { lib.v.fav = list; return signedIn ? putCharts() : keep('qp_charts', lib.v); }, remove: id => { cfg.studies = cfg.studies.filter(s => s.id !== id); panel.close('study'); applied(false); },
    own: signedIn ? { list: () => [...mine.values()], on: id => cfg.own.includes(id), toggle: id => { if (cfg.own.includes(id)) cfg.own = cfg.own.filter(i => i !== id); else if (cfg.own.length >= K.MAX_OWN) return `Up to ${K.MAX_OWN} of your own at a time. Remove one first.`; else cfg.own.push(id); applied(false); return ''; }, edit: x => ownEdit(x), build: () => build(), link: shareLink, share: async (x, on) => { const r = await H.api(`/scripts/${x.id}/share`, { method: 'POST', body: { on } }); x.share = r.code; return r.code; }, del: async x => { await H.api('/scripts/' + x.id, { method: 'DELETE' }); cfg.own = cfg.own.filter(i => i !== x.id); await loadMine(); applied(false); } } : null,
    add: id => { if (cfg.studies.length >= K.MAX_STUDIES) return `Up to ${K.MAX_STUDIES} indicators at a time. Remove one first.`; cfg.studies.push(K.cleanStudy({ id })); applied(false); return ''; } });
  // Replay: the active chart is cut back to a point in its history, then plays forward bar by bar.
  const rpBar = H.$('#rpBar', view); let rpTimer = null;
  const rpPanel = () => panels[active];
  const rpShow = () => { const p = rpPanel(); H.$('#rpAt', view).textContent = p?.full && p.bars?.length ? `${tlabel(p.real.at(-1).t, p.tf, true)} · ${p.real.length} of ${p.full.length}` : ''; };
  const rpStop = () => { clearInterval(rpTimer); rpTimer = null; H.$('#rpPlay', view).textContent = '⏵ Play'; };
  H.$('#rpBtn', view).onclick = () => { rpBar.hidden = false; rpPanel().replay(+H.$('#rpPos', view).value / 100); rpShow(); };
  H.$('#rpPos', view).oninput = e => { rpStop(); rpPanel().replay(+e.target.value / 100); rpShow(); };
  H.$('#rpStep', view).onclick = () => { rpStop(); rpPanel().stepReplay(1); rpShow(); };
  H.$('#rpBack', view).onclick = () => { rpStop(); rpPanel().stepReplay(-1); rpShow(); };
  H.$('#rpPlay', view).onclick = () => { if (rpTimer) return rpStop(); if (!rpPanel().full) rpPanel().replay(+H.$('#rpPos', view).value / 100); H.$('#rpPlay', view).textContent = '⏸ Pause'; rpTimer = setInterval(() => { if (!rpPanel().stepReplay(1)) rpStop(); rpShow(); }, +H.$('#rpSpeed', view).value); };
  H.$('#rpSpeed', view).onchange = () => { if (rpTimer) { rpStop(); H.$('#rpPlay', view).click(); } };
  H.$('#rpExit', view).onclick = () => { rpStop(); panels.forEach(p => p.endReplay()); rpBar.hidden = true; };
  H.onLeave(() => clearInterval(rpTimer));
  // Script: runs on the active chart's bars; plots and buy/sell points are drawn on it.
  src.value = load('qp_script', SCRIPT_EXAMPLE);
  loadMine(); sharedOne(q.get('script'));
  const loadSaved = async () => { await loadMine(); H.$('#scSaved', view).innerHTML = '<option value="">Saved scripts…</option>' + saved.map(x => `<option value="${x.id}">${H.esc(x.name)} · ${H.esc(x.symbol)}${x.alert ? ' · alert' : ''}</option>`).join(''); };
  H.$('#scBtn', view).onclick = () => { if (root.classList.contains('cfull')) full(false); scCard.hidden = !scCard.hidden; if (!scCard.hidden) { loadSaved(); src.focus(); } };
  const runIt = () => {
    scErr.textContent = ''; keep('qp_script', src.value);
    const p = panels[active]; if (!p.bars.length) { scErr.textContent = 'The chart has no prices yet'; return; }
    try {
      const r = runScript(src.value, p.bars), bt = r.entries.length && !p.brick ? scriptBacktest(r, p.bars) : null; // bricks are not prices anyone traded at: no backtest on them
      p.script = { r, bt, src: src.value, len: p.barKey() }; p.draw();
      scOut.innerHTML = `<p class="mu">${H.esc(r.title)} on ${H.esc(p.sym)}: ${r.plots.length} line${r.plots.length === 1 ? '' : 's'}${r.alerts.length ? `, ${r.alerts.length} alert${r.alerts.length === 1 ? '' : 's'}` : ''}${r.inputs.length ? ' · inputs: ' + r.inputs.map(x => `${H.esc(x.title)} ${x.value}`).join(', ') : ''}</p>` + (bt ? `<div class="stats">${[['Return', bt.totalReturn + '%', bt.totalReturn >= 0 ? 'pos' : 'neg'], ['Buy and hold', bt.buyHold + '%'], ['Trades', bt.trades.length], ['Win rate', bt.winRate == null ? '-' : bt.winRate + '%'], ['Profit factor', bt.profitFactor ?? (bt.trades.length ? '∞' : '-')], ['Largest drop', bt.maxDrawdown + '%', 'neg']].map(([k, v, c]) => `<div class="stat"><span>${k}</span><b class="${c || ''}">${v}</b></div>`).join('')}</div>
        <div class="tablewrap"><table class="slim"><tr><th>Side</th><th>In</th><th class="num">Price</th><th>Out</th><th class="num">Price</th><th class="num">Result</th></tr>${bt.trades.slice(-30).reverse().map(t => `<tr><td>${t.dir}</td><td>${tlabel(t.entryT, p.tf, true)}</td><td class="num">${fmt(t.entry)}</td><td>${tlabel(t.exitT, p.tf, true)}</td><td class="num">${fmt(t.exit)}</td><td class="num ${t.ret >= 0 ? 'pos' : 'neg'}">${t.ret}%</td></tr>`).join('') || '<tr><td colspan="6" class="mu">No trades in this period</td></tr>'}</table></div><p class="mu small-print">Past results on these prices, not a promise of future results.</p>` : '');
    } catch (e) { scErr.textContent = e.message; }
  };
  H.$('#scRun', view).onclick = runIt;
  src.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runIt(); } };
  H.$('#scEx', view).onclick = () => { src.value = SCRIPT_EXAMPLE; runIt(); };
  H.$('#scClear', view).onclick = () => { panels[active].script = null; panels[active].draw(); scOut.innerHTML = ''; };
  H.$('#scSaved', view).onchange = e => { const x = saved.find(y => String(y.id) === e.target.value); if (!x) return; savedId = x.id; src.value = x.source; H.$('#scName', view).value = x.name; H.$('#scAlert', view).checked = x.alert; };
  H.$('#scSave', view).onclick = async () => { scErr.textContent = ''; try { const r = await H.api('/scripts', { body: { id: savedId, name: H.$('#scName', view).value, symbol: panels[active].sym, source: src.value, alert: H.$('#scAlert', view).checked } }); savedId = r.id; await loadSaved(); if (cfg.own.includes(r.id)) redraw(); scOut.insertAdjacentHTML('afterbegin', '<p class="ok">Saved</p>'); } catch (e) { scErr.textContent = e.message; } };
  if (H.$('#pop', view)) H.$('#pop', view).onclick = () => window.open(`${location.pathname}#/chart?symbol=${encodeURIComponent(cfg.symbols[active])}&layout=${cfg.layout}&popout=1`, '_blank', 'width=1200,height=760');
  const ro = new ResizeObserver(redraw); ro.observe(grid); H.onLeave(() => ro.disconnect());

  // Order ticket + order-book ladder for the active chart.
  let timer = null; H.onLeave(() => clearInterval(timer));
  const sideEl = H.$('#side', view);
  const ownList = () => { const el = H.$('#chOwn', sideEl), o = panels[active]?.orders; if (!el || !o) return; el.innerHTML = o.listHtml(); o.wireList(el, m => panels[active].say(m)); };
  function side(price) {
    const sym = cfg.symbols[active] || 'SPY', crypto = sym.includes('/'), alp = accts.find(a => a.id === 'alpaca' && a.connected);
    sideEl.innerHTML = `<div class="card"><h2>Trade ${H.esc(sym)}</h2><form id="tk">
      <div class="seg"><button type="button" class="buy on" data-side="buy">Buy</button><button type="button" class="sell" data-side="sell">Sell</button></div>
      <label>Account<select name="account">${H.accountOptions(accts, alp ? 'alpaca' : 'paper')}<option value="smart">Smart route (best of my brokerages)</option></select></label>
      <div class="row"><label>Quantity<input name="qty" type="number" step="any" min="0" value="1"></label><label class="lim">Limit price<input name="limit" type="number" step="any" value="${price ? price.toFixed(price < 10 ? 4 : 2) : ''}" placeholder="market"></label></div>
      ${OK.priceChips()}${OK.sizeHtml()}<div class="tklook" aria-live="polite"></div>
      <button>Review order</button><div class="err"></div>
      <p class="mu small-print">Pick the $ tool and click the chart, or click a price in the ladder, to set a limit price. Without one the order fills at the market price. You review the order before it is sent, unless one-tap orders are on. <button type="button" class="link" data-oset>Order settings</button></p></form></div>
      <div id="chOwn"></div>
      <div class="card"><h2>${crypto ? 'Order book' : 'Top of book'}</h2><div id="dom" class="dom mu">Loading...</div></div>`;
    const tk = H.$('#tk', sideEl); let sideV = 'buy';
    H.$$('[data-side]', tk).forEach(b => (b.onclick = () => { sideV = b.dataset.side; H.$$('[data-side]', tk).forEach(x => x.classList.toggle('on', x === b)); look(); }));
    ownList(); H.$('[data-oset]', tk).onclick = () => OK.settings(H.api);
    // The desk's bid and ask, the size from risk and the second look (E-01, E-02, X-02), as in every other ticket.
    let desk = null, acct = null, dt = null; const setLim = v => { tk.limit.value = v; look(); };
    const lookNow = () => (desk ? OK.lookOf({ symbol: sym, side: sideV, type: +tk.limit.value > 0 ? 'limit' : 'market', limit_price: tk.limit.value }, desk, { account: tk.account.value }) : []);
    const size = OK.wireSize(tk, () => ({ side: sideV, entry: +tk.limit.value || desk?.price, equity: +acct?.equity || 0, power: +(acct?.buyingPower ?? acct?.cash) || 0, guard: desk?.guard, held: 0, step: crypto ? 0.0001 : 1, unit: crypto ? 'coin' : 'share' }), n => { tk.qty.value = n; look(); });
    const look = () => { if (!tk.isConnected) return; OK.drawPriceChips(H.$('.okpx', tk), desk, setLim); OK.drawLook(H.$('.tklook', tk), lookNow(), { type: +tk.limit.value > 0 ? 'limit' : 'market', desk, onLimit: setLim }); size(); };
    const readDesk = () => { const a = tk.account.value; if (a === 'smart' || !H.me()) return; H.api(`/desk/quote/${encodeURIComponent(sym)}?account=${encodeURIComponent(a)}&side=${sideV}&type=${+tk.limit.value > 0 ? 'limit' : 'market'}&qty=${+tk.qty.value || ''}`).then(d => { desk = d; look(); }).catch(() => {}); H.api(`/account?account=${encodeURIComponent(a)}&light=1`).then(x => { acct = x; size(); }).catch(() => {}); };
    tk.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(look, 150); }); tk.account.onchange = () => { desk = null; readDesk(); }; readDesk();
    H.act(H.$('button:not([type])', tk), async () => {
      const f = H.form(tk), lim = +f.limit || 0, a = accts.find(x => x.id === f.account);
      if (!(+f.qty > 0)) throw new Error('Enter a quantity');
      if (lim && f.account === 'smart') throw new Error('Smart route sends market orders only. Clear the limit price, or pick one account.');
      const mode = f.account === 'smart' ? 'The brokerage with the best price for this order' : a?.live ? 'Live: real money' : f.account === 'paper' ? 'Paper: practice money' : 'Test money at your brokerage';
      const seen = f.account === 'smart' ? [] : lookNow();
      if (!(await H.reviewOrder({ account: f.account, title: 'Review order', rows: [['Order', `${sideV.toUpperCase()} ${f.qty} ${sym} · ${lim ? 'Limit ' + H.money(lim) : 'Market'} · ${crypto ? 'GTC' : 'Day'}`], ['Mode', mode]], look: seen, risk: f.account === 'smart' ? null : { symbol: sym, side: sideV, qty: +f.qty, price: lim || undefined }, tap: f.account !== 'smart' }))) return;
      const tif = crypto ? 'gtc' : 'day';
      if (f.account === 'alpaca') {
        const r = await H.api('/alpaca/orders', { body: { symbol: sym, side: sideV, qty: f.qty, type: lim ? 'limit' : 'market', limit_price: lim || undefined, time_in_force: tif, ...OK.ticked(seen) } });
        return `Order ${r.status}`;
      }
      const r = await H.api('/orders', { body: { account: f.account, symbol: sym, side: sideV, qty: f.qty, ...(lim ? { type: 'limit', limit_price: lim, time_in_force: tif, ...OK.ticked(seen) } : {}) } });
      return `${r.side || sideV} ${r.symbol || sym}: ${r.status}${r.price ? ' @ ' + H.money(r.price) : ''}${r.routedTo ? ' via ' + r.routedTo : ''}${r.notes ? ' · ' + r.notes.join(' ') : ''}`;
    });
    clearInterval(timer);
    const dom = async () => {
      const el = H.$('#dom', sideEl); if (!el || document.hidden) return;
      try {
        const d = await H.api('/alpaca/data/orderbook?symbol=' + encodeURIComponent(sym));
        if (d.depth) {
          const asks = d.asks.slice(0, 12).reverse(), bids = d.bids.slice(0, 12), max = Math.max(...[...asks, ...bids].map(x => x.size), 1e-9);
          const row = (x, k) => `<div class="lv ${k}" data-p="${x.price}"><i style="width:${(x.size / max * 100).toFixed(0)}%"></i><span>${x.price}</span><span>${(+x.size).toFixed(4)}</span></div>`;
          el.innerHTML = asks.map(x => row(x, 'ask')).join('') + `<div class="spread">${asks.length && bids.length ? 'spread ' + (asks.at(-1).price - bids[0].price).toFixed(2) : ''}</div>` + bids.map(x => row(x, 'bid')).join('');
        } else if (d.quote) {
          el.innerHTML = `<div class="lv ask" data-p="${d.quote.ap}"><span>Ask</span><span>${d.quote.ap}</span><span>${d.quote.as ?? ""}</span></div><div class="lv bid" data-p="${d.quote.bp}"><span>Bid</span><span>${d.quote.bp}</span><span>${d.quote.bs ?? ""}</span></div><p class="small-print">Full depth (Level II) for stocks needs a paid data feed; crypto shows the full book.</p>`;
        } else el.textContent = 'No quote right now.';
        H.$$('[data-p]', el).forEach(x => (x.onclick = () => (H.$('[name=limit]', sideEl).value = x.dataset.p)));
      } catch (e) { el.textContent = /market-data|key|401|403|503/i.test(e.message) ? 'Live quotes aren\'t available right now.' : e.message; clearInterval(timer); }
    };
    dom(); timer = setInterval(dom, 3000);
  }
  // E-19: the member's own orders beside the ticket; every chart reads them again after an order, and every 20 seconds while one waits.
  panels.forEach(p => (p.orders.onLoad = () => { if (p.i === active) ownList(); }));
  const rereadOrders = () => panels.forEach(p => { if (p.cv.isConnected) p.orders.load(true); }), tick = setInterval(() => { if (!document.hidden) panels.forEach(p => p.orders.d?.orders.length && !p.orders.drag && p.orders.load()); }, 20000);
  document.addEventListener('qp:orders', rereadOrders); H.onLeave(() => { document.removeEventListener('qp:orders', rereadOrders); clearInterval(tick); });
  // From a fill in the history (E-17): the chart opens on its bar.
  const fillAt = +q.get('at'); if (fillAt > 0) { const p = panels[active]; let n = 0; const t = setInterval(() => { if (++n > 40 || !p.cv.isConnected) return clearInterval(t); if (!p.bars.length) return; clearInterval(t); if (fillAt < p.bars[0].t) return p.say('This trade is older than the bars on screen. Pick a longer timeframe to see it.'); const i = p.indexAt(p.slotOfT(fillAt)), b = p.bars; p.showRange({ from: b[Math.max(0, i - 50)].t, to: b[Math.min(b.length - 1, i + 25)].t }); p.mouse = null; p.kb = i; p.draw(); }, 250); }
  panels.forEach(p => (p.onPrice = price => { setActive(p.i); side(price); H.$('[name=qty]', sideEl)?.focus({ preventScroll: true }); }));
  // ALERT-03: set or remove a price alert from the chart. The scheduler and the live stream send it.
  panels.forEach(p => (p.onAlert = (price, near, { moveTo = null, line = null } = {}) => {
    setActive(p.i);
    const box = H.$('.calert', p.el), sym = p.sym, last = p.real.at(-1)?.c;
    const close = () => { box.hidden = true; box.innerHTML = ''; };
    box.hidden = false;
    if (!H.me()) { box.innerHTML = '<span>Sign in to set price alerts.</span> <button type="button" class="ghost" data-x>Close</button>'; H.$('[data-x]', box).onclick = close; return; }
    const fail = e => { H.$('.err', box)?.remove(); box.insertAdjacentHTML('beforeend', ` <span class="err" role="alert">${H.esc(e.message)}</span>`); };
    const wire = (sel, fn) => { const b = H.$(sel, box); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { fail(e); b.disabled = false; } }; };
    const done = text => { box.innerHTML = `<span role="status">${text}</span> <button type="button" class="ghost" data-x>Close</button>`; H.$('[data-x]', box).onclick = close; p.loadAlerts(); };
    // ALERT-04: an alert on a drawn trend line.
    if (line) {
      const on = p.trends.find(a => sameLine(a.line, line)); let v = null, why = '';
      try { cleanLine(line, sym); v = lineAt(line, Date.now(), sym); } catch (e) { why = e.message; }
      const op = v == null || last == null ? 'above' : last < v ? 'above' : 'below';
      box.innerHTML = on ? `<span>You have an alert when ${H.esc(sym)} crosses ${on.op} this line${v == null ? '' : ` (${fmt(v)} now)`}.</span> <button type="button" data-del>Delete alert</button> <button type="button" class="ghost" data-x>Close</button>`
        : why ? `<span>${H.esc(why)}</span> <button type="button" class="ghost" data-px>Price alert instead</button> <button type="button" class="ghost" data-x>Close</button>`
        : `<span>Alert me when ${H.esc(sym)} crosses ${op} this trend line. The line is at ${fmt(v)} now and keeps moving at the same slope.</span> <button type="button" data-set>Set alert</button> <button type="button" class="ghost" data-px>Price alert at ${fmt(price)}</button> <button type="button" class="ghost" data-x>Cancel</button> <span class="mu small-print">Deleting the drawing does not delete the alert.</span>`;
      H.$('[data-x]', box).onclick = close;
      wire('[data-px]', async () => p.onAlert(price, null));
      wire('[data-del]', async () => { await H.api(`/alerts/${on.id}`, { method: 'DELETE' }); close(); p.loadAlerts(); });
      wire('[data-set]', async () => { await H.api('/alerts', { method: 'POST', body: { symbol: sym, kind: 'trend', op, line } }); done(`Alert set: ${H.esc(sym)} crosses ${op} your trend line. It comes to your <a href="#/inbox">inbox</a>, then turns off.`); });
      return;
    }
    if (near) {
      box.innerHTML = `<label>Your alert: ${H.esc(sym)} ${near.op} ${fmt(near.price)}. Move it to $<input type="number" step="any" min="0" inputmode="decimal" value="${moveTo ?? near.price}" aria-label="New alert price"></label> <button type="button" data-move>Move alert</button> <button type="button" class="ghost" data-del>Delete alert</button> <button type="button" class="ghost" data-x>Cancel</button>`;
      H.$('[data-x]', box).onclick = () => { close(); p.loadAlerts(); };
      wire('[data-move]', async () => { const v = +H.$('input', box).value, r = await H.api(`/alerts/${near.id}`, { method: 'PUT', body: { price: v, op: CS.alertOp(v, last ?? v) } }); done(`Alert moved: ${H.esc(sym)} ${r.op} ${fmt(r.price)}.`); });
      wire('[data-del]', async () => { await H.api(`/alerts/${near.id}`, { method: 'DELETE' }); close(); p.loadAlerts(); });
      return;
    }
    const opText = v => (last == null ? 'reaches' : CS.alertOp(v, last) === 'above' ? 'rises to' : 'falls to');
    box.innerHTML = `<label>Alert me when ${H.esc(sym)} <span data-op>${opText(price)}</span> $<input type="number" step="any" min="0" inputmode="decimal" value="${price}" aria-label="Alert price"></label> <button type="button" data-set>Set alert</button> <button type="button" class="ghost" data-x>Cancel</button> <span class="mu small-print">One alert, to your inbox; it then turns off. More kinds in <a href="#/schedule">Alerts</a>.</span>`;
    const inp = H.$('input', box);
    inp.oninput = () => (H.$('[data-op]', box).textContent = opText(+inp.value));
    H.$('[data-x]', box).onclick = close;
    H.$('[data-set]', box).onclick = async () => {
      const v = +inp.value;
      try {
        await H.api('/alerts', { method: 'POST', body: { symbol: sym, kind: 'price', op: CS.alertOp(v, last ?? v), price: v } });
        box.innerHTML = `<span>Alert set: ${H.esc(sym)} ${CS.alertOp(v, last ?? v)} ${fmt(v)}. It comes to your <a href="#/inbox">inbox</a>.</span> <button type="button" class="ghost" data-x>Close</button>`;
        H.$('[data-x]', box).onclick = close; p.loadAlerts();
      } catch (e) { H.$('.err', box)?.remove(); box.insertAdjacentHTML('beforeend', ` <span class="err">${H.esc(e.message)}</span>`); }
    };
    inp.focus();
  }));
  side(); undoState();
}

const marketAwake = (t = Date.now()) => { const p = nyParts(t); return isTradingDay(p.day) && p.minutes >= PRE_MIN && p.minutes < AFTER_END_MIN; };
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), DAYISH = ['1Day', '1Week', '1Month'];
const COARSE = matchMedia('(pointer: coarse)'), LOUPE = 52, ZOOM = 2.2;
const DASH = { dash: [3, 3], dots: [1, 3], solid: [] };

class Panel {
  constructor(el, i, page) {
    Object.assign(this, { el, i, page, cfg: page.cfg, tool: page.tool, bars: [], real: [], ha: null, brick: null, view: { end: 0, n: 120 }, drag: null, temp: null, mouse: null, alerts: [], trends: [], moving: null, sel: null, gen: 0, htf: new Map(), touches: new Map(), yr: null });
    this.cv = H.$('canvas', el);
    const cv = this.cv;
    cv.addEventListener('wheel', e => { if (!this.bars.length) return; e.preventDefault(); const G = this.geom(), m = this.pt(e); if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return this.pan((e.deltaX || e.deltaY) / G.bw); if (m.x > G.w - G.axis) return this.zoomY(e.deltaY > 0 ? 1.1 : 0.9, G); this.zoom(e.deltaY > 0 ? 1.15 : 0.87, m.x, G); }, { passive: false });
    cv.addEventListener('pointerdown', e => this.down(e));
    cv.addEventListener('pointermove', e => this.move(e));
    cv.addEventListener('pointerup', e => this.up(e));
    cv.addEventListener('pointercancel', e => { clearTimeout(this.lp); this.touches.delete(e.pointerId); this.pinch = this.moving = this.drag = this.edit = this.axisDrag = this.aim = this.look = null; if (!this.temp?.follow) this.temp = null; this.cross = false; this.cursor(); this.draw(); });
    cv.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType !== 'touch' && !this.touches.size) this.alertAt(e); });
    cv.addEventListener('dblclick', e => { const G = this.geom(); if (this.pt(e).x > G.w - G.axis) { this.yr = null; this.draw(); } });
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; clearTimeout(this.lp); this.mouse = null; this.draw(); this.onCross?.(null); });
    // While a finger holds the crosshair or a drawing, the page must not scroll away under it.
    cv.addEventListener('touchmove', e => { if (this.cross || this.edit || this.temp || this.aim || this.pinch || this.orders.drag || this.moving?.drag || this.page.root.classList.contains('cfull')) e.preventDefault(); }, { passive: false });
    cv.addEventListener('keydown', e => this.key(e));
    cv.addEventListener('blur', () => { if (this.kb != null) { this.kb = null; this.mouse = null; this.draw(); } });
    this.cursor();
  }
  get orders() { return (this.ords ||= new OrderLayer(this, H)); }
  get sym() { return this.cfg.symbols[this.i] || 'SPY'; }
  get tf() { return CS.paneTf(this.cfg, this.i); }
  get info() { return K.tfInfo(this.tf); }
  get drawings() { return this.store?.list || []; }
  // ---------- the time axis: a bar's place, and back ----------
  slot(i) { return this.sl ? this.sl[i] : i; }
  /** The number of places taken by the bars. */
  get total() { return this.bars.length ? this.slot(this.bars.length - 1) + 1 : 0; }
  indexAt(s) { if (!this.sl) return Math.max(0, Math.min(this.bars.length - 1, Math.round(s))); let lo = 0, hi = this.bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.sl[m] <= s + 0.5) lo = m; else hi = m - 1; } return lo; }
  avg() { const b = this.bars, n = Math.min(b.length - 1, 300); return n > 0 ? (b.at(-1).t - b[b.length - 1 - n].t) / (this.slot(b.length - 1) - this.slot(b.length - 1 - n)) : this.info.ms; }
  /** The place of a moment: the bar that holds it, or the next one when it falls between bars; beyond the ends by the average bar. */
  slotOfT(t) {
    const b = this.bars, z = b.at(-1); if (t < b[0].t) return this.slot(0) - (b[0].t - t) / this.avg(); if (t >= z.t + this.info.ms) return this.slot(b.length - 1) + (t - z.t) / this.avg();
    let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m].t <= t) lo = m; else hi = m - 1; } return this.slot(lo < b.length - 1 && t >= b[lo].t + this.info.ms ? lo + 1 : lo);
  }
  tOfSlot(s) { const last = this.slot(this.bars.length - 1); return s > last + 0.5 ? this.bars.at(-1).t + Math.round(s - last) * this.avg() : this.bars[this.indexAt(s)].t; }
  get live() { return this.view.end >= this.total; }
  margin() { return this.full ? 0 : Math.max(1, Math.round(this.view.n * 0.04)); }
  /** Puts new or changed bars under the chart without moving what is on screen. */
  take(e, { reset = false, range = null } = {}) {
    this.entry = e; const raw = e.bars, b = this.cfg.look.ext ? raw : K.regularOnly(raw, this.info, this.sym);
    if (this.full && !reset) { this.full = b; return; }
    const was = this.bars, live = this.live, end = this.view.end, at = was.length && !live ? this.tOfSlot(end - 1) : null, off = at == null ? 0 : end - 1 - this.slotOfT(at);
    const kind = !!this.brick, seen = was.length ? this.range() : null;
    this.full = null; this.ohlc = e.ohlc; this.lay(b); if (was.length && kind !== !!this.brick) { reset = true; range ||= seen; } // bars and bricks are counted differently: the same dates, fitted again
    if (!this.bars.length) { this.lastTotal = 0; this.draw(); return; }
    if (reset || !was.length) { const n0 = Math.max(this.phone() ? 60 : 0, this.cfg.layout > 1 ? 90 : 140), v = K.keepRange(this.bars, range, Math.min(n0, Math.max(20, Math.floor(this.cv.clientWidth / 4) || n0))), s0 = this.slot(Math.max(0, v.end - v.n)) || 0, s1 = (this.slot(Math.max(0, v.end - 1)) || 0) + 1; this.view = { end: s1, n: Math.max(10, s1 - s0) }; if (v.end >= this.bars.length) this.view.end += this.margin(); }
    else this.view.end = at == null ? this.total + (end - this.lastTotal || this.margin()) : this.slotOfT(at) + 1 + off;
    if (this.brick && this.view.n > this.total * 1.15) { this.view.n = Math.max(20, this.total); this.view.end = this.total + this.margin(); } // few columns fill the chart
    this.lastTotal = this.total; this.draw();
  }
  /** The real bars, and what is drawn from them (chart-types.js). `bars` is what the time axis counts: the bars, or the bricks. */
  lay(b) {
    const L = this.cfg.look; if (b !== this.real) this.auto = this.mk = null; this.real = b; this.vps = null; this.brick = T.BRICKS.has(L.type) && b.length ? T.shape(L.type, b, L) : null; this.bars = this.brick ? this.brick.rows : b;
    this.ha = L.type === 'heikin' && this.ohlc ? T.heikin(b) : null; this.sl = this.brick ? null : K.slots(b, this.info, L.gaps); this.ses = null;
  }
  /** C-10: the member's own indicators that are on the chart, and the script being tried. Each runs again only when its text or the last bar changes. */
  scripts() {
    const z = this.bars.at(-1), key = z ? `${this.barKey()}:${this.bars[0].t}:${z.t}:${z.c}` : '', kept = (this.ownRuns ||= new Map());
    const own = z ? this.cfg.own.map(id => { const x = this.page.mine.get(id); if (!x) return null; let e = kept.get(id); if (!e || e.key !== key || e.src !== x.source) { let r = null; try { r = runScript(x.source, this.bars); } catch { /* a script that does not fit these bars is left out */ } kept.set(id, e = { key, src: x.source, r }); } return e.r && { r: e.r, name: x.name }; }).filter(Boolean) : [];
    return this.script ? [...own, this.script] : own;
  }
  /** Changes when the bars a script was run on are not the ones on screen anymore. */
  barKey() { return `${this.brick ? this.cfg.look.type : ''}:${this.bars.length}`; }
  phone() { return (this.cv.clientWidth || 999) < 520; }
  tick(how) {
    if (this.full) return; const e = this.entry;
    if (how === 'new' || this.brick || this.ha) { const live = this.live, m = this.view.end - this.total; this.lay(e.bars !== this.real ? K.regularOnly(e.bars, this.info, this.sym) : this.real); if (live) this.view.end = this.total + Math.max(1, m); this.lastTotal = this.total; }
    this.tickAt = Date.now(); this.status(); this.draw();
  }
  // ---------- moving and zooming ----------
  bound() { const v = this.view, T = this.total; v.n = Math.max(10, Math.min(Math.max(20, T + 20), v.n)); v.end = Math.max(Math.min(10, T), Math.min(T + v.n * 0.5, v.end)); if (v.end - v.n < 15) this.back(); }
  pan(d) { this.view.end += d; this.bound(); this.draw(); this.onRange?.(); }
  zoom(f, x, G = this.geom()) { const v = this.view, n = Math.max(10, Math.min(Math.max(20, this.total + 20), v.n * f)), s = G.S(x), k = (v.end - s) / v.n; if (this.live && k < 0.35) v.end -= (v.n - n) * (this.view.end - this.total) / v.n; else v.end = s + n * k; v.n = n; this.bound(); this.draw(); this.onRange?.(); }
  zoomY(f, G = this.geom()) { const m = (G.lo + G.hi) / 2, h = (G.hi - G.lo) / 2 * f; this.yr = [m - h, m + h]; this.draw(); }
  /** The dates on screen, for the next timeframe and for linked charts. */
  range() { if (!this.bars.length) return null; const v = this.view; return { from: this.tOfSlot(Math.max(0, v.end - v.n)), to: this.live ? this.bars.at(-1).t : this.tOfSlot(v.end - 1), live: this.live }; }
  showRange(r) { if (!this.bars.length || this.full) return; const a = this.slotOfT(r.from), z = r.live ? this.total : this.slotOfT(r.to) + 1; this.view = { n: Math.max(10, z - a), end: z }; if (r.live) this.view.end += this.margin(); this.bound(); this.draw(); }
  /** CH-10: shows the dates from t (null = the first price there is) to now, or around t; older prices are loaded first. */
  async goTo(t, how) {
    if (!this.entry?.bars.length || this.busy) return; const e = this.entry, id = this.gen, first = () => e.bars[0].t, crypto = this.sym.includes('/'), share = this.info.intraday && !crypto ? 0.48 : this.info.min === 1440 && !crypto ? 0.69 : 1;
    let from = t ?? Date.UTC(1990, 0, 1); if (e.ohlc && from < first() && !e.done) {
      const room = 20000 - e.bars.length, need = (first() - from) / this.info.ms * share; if (need > room && this.info.intraday) { this.say(`That is too far back for ${this.info.label} bars. Pick a longer timeframe, such as 1D.`); return; }
      this.busy = true; this.say('Loading older prices…'); let n = 1; try { while (n && from < first() && !e.done && e.bars.length < 20000) n = await older(H.api, e, from); } finally { this.busy = false; } if (id !== this.gen || !this.cv.isConnected) return; this.sameEntry(p => p.take(p.entry)); this.say('');
    }
    const start = this.bars[0]?.t; if (start == null) return; if (t != null && from < start - 6 * 864e5) this.say(`Prices here start on ${new Date(start).toISOString().slice(0, 10)}. Nothing older is available.`); else if (t == null) this.say(`Every price there is, from ${new Date(start).toISOString().slice(0, 10)}.`);
    from = Math.max(from, start); this.yr = null; if (how === 'at') { const i = this.indexAt(this.slotOfT(from)), n = Math.round(this.view.n / 2), z = this.bars; this.showRange({ from: z[Math.max(0, i - n)].t, to: z[Math.min(z.length - 1, i + n)].t }); this.kb = i; this.draw(); } else this.showRange({ from, live: true }); this.onRange?.();
  }
  // ---------- CH-10: other symbols, or earlier years, over the price: each starts level with it at the first bar on screen ----------
  cmpEntry(sym) { const k = `${sym}|${this.tf}`, m = (this.cmpE ||= new Map()); if (!m.has(k)) { const x = { e: null, bad: false }; m.set(k, x); history(H.api, sym, this.tf, { onKept: e => { x.e = e; this.draw(); } }).then(e => { x.e = e; x.bad = !e.bars.length; this.draw(); }).catch(() => { x.bad = true; this.draw(); }); } return m.get(k); }
  cmpAgain() { if (this.full) return; for (const c of this.cfg.cmp) if (c.sym && c.sym !== this.sym) history(H.api, c.sym, this.tf).then(() => this.draw()).catch(() => {}); }
  compares(from, to) {
    if (!this.cfg.cmp.length || this.brick) return []; const b = this.bars, out = [];
    this.cfg.cmp.forEach((c, k) => {
      const sym = c.sym || this.sym; if ((sym === this.sym && !c.y) || (c.y && this.info.intraday)) return; const x = this.cmpEntry(sym), e = x.e; if (!e?.bars.length) { if (x.bad) out.push({ k, name: K.cmpName(c, this.sym), bad: true }); return; }
      const want = K.yearsBack(b[from].t, c.y); if (want < e.bars[0].t - 6 * 864e5 && !e.done && !x.busy && !x.stop && e.ohlc) { x.busy = true; older(H.api, e, want - 30 * 864e5).then(n => { x.busy = false; x.stop = !n; if (n && e === this.entry && this.cv.isConnected) this.sameEntry(p => p.take(p.entry)); this.draw(); }); }
      const key = `${sym}:${c.y}:${e.bars.length}:${e.bars[0].t}:${e.bars.at(-1).c}:${b.length}:${b[0].t}`; if (x[c.y]?.key !== key) x[c.y] = { key, v: K.alignTo(b, e.bars, c.y, this.info.min > 1440 ? 45 * 864e5 : 12 * 864e5) };
      const v = x[c.y].v; let i0 = from; while (i0 < to && v[i0] == null) i0++; if (i0 >= to) { out.push({ k, name: K.cmpName(c, this.sym), bad: !x.busy }); return; } const m = b[i0].c / v[i0]; out.push({ k, name: K.cmpName(c, this.sym), i0, at: i => (v[i] == null ? null : v[i] * m), pct: i => (v[i] == null ? null : (v[i] / v[i0] - 1) * 100) });
    }); return out;
  }
  back() { if (this.full || this.busy || !this.entry?.ohlc || this.entry.done) return; this.busy = true; older(H.api, this.entry).then(n => { this.busy = false; if (n && this.cv.isConnected) this.sameEntry(p => p.take(p.entry)); }); }
  sameEntry(f) { (this.page.panels || [this]).forEach(p => p.entry === this.entry && f(p)); }
  replay(frac) {
    if (!this.real?.length && !this.full?.length) return; // nothing loaded yet: no replay (QA-03: it threw on an empty chart)
    if (!this.full) this.full = this.real;
    // At least 20 bars, but never more than there are (a short history ran view.end past the data; QA-03).
    const k = Math.min(this.full.length, Math.max(20, Math.round(this.full.length * frac)));
    this.lay(this.full.slice(0, k)); this.view = { end: this.total, n: Math.min(this.total, this.view.n || 120) }; this.draw();
  }
  stepReplay(d) {
    if (!this.full) return false;
    const k = Math.min(this.full.length, Math.max(20, this.real.length + d));
    if (k === this.real.length) return false;
    const atEnd = this.live;
    this.lay(this.full.slice(0, k)); if (atEnd) this.view.end = this.total; this.draw();
    return k < this.full.length;
  }
  endReplay() { if (this.full) { const b = this.full; this.full = null; this.lay(b); this.view = { end: this.total, n: Math.min(this.total, this.view.n || 120) }; this.view.end += this.margin(); this.lastTotal = this.total; this.draw(); } }
  // ---------- indicators ----------
  /** The indicators to draw, each { st, k, r }. A longer timeframe is worked out on its own bars and laid on these. */
  studies() {
    return this.cfg.studies.map((st, k) => {
      if (!K.shown(st, this.tf)) return null; const h = st.tf && K.tfInfo(st.tf).min > this.info.min ? st.tf : null;
      try {
        if (!h) return { st, k, r: computeKept(st.id, this.bars, st.params) };
        const e = this.htf.get(h); if (!e) { this.loadHtf(h); return null; } if (!e.bars?.length) return null;
        const key = `${e.bars.length}:${e.at}:${this.bars.length}:${this.bars.at(-1).t}:${this.bars[0].t}:${JSON.stringify(st.params)}`, c = (this.hc ||= new Map()).get(st.k); if (c?.key === key) return c.v;
        const r = computeKept(st.id, e.bars, st.params), v = { st, k, r: { def: r.def, params: r.params, levels: r.levels, lines: r.lines.map(l => ({ ...l, name: `${l.name} (${K.tfInfo(h).label})`, values: K.onLower(this.bars, e.bars, l.values) })) } }; this.hc.set(st.k, { key, v }); return v;
      } catch { return null; }
    }).filter(Boolean);
  }
  loadHtf(tf) { const id = this.gen; this.htf.set(tf, { bars: null }); history(H.api, this.sym, tf).then(e => { if (id === this.gen) { this.htf.set(tf, e); this.draw(); } }).catch(() => {}); }
  // Support/resistance, trendlines and patterns of the bars shown, worked out here (no request).
  autoLayer() {
    const b = this.real, key = b.length + ':' + (b.at(-1)?.t || 0);
    if (this.auto?.key === key) return this.auto.layer;
    const a = { ...analyze(b, { from: Math.max(0, b.length - 260) }), zones: LV.levels(b) }, T = i => b[Math.max(0, Math.min(b.length - 1, i))].t;
    const layer = { zones: a.zones.map(z => ({ ...z, from: T(z.from) })), trendlines: a.trendlines.map(l => ({ ...l, a: { t: T(l.a.i), p: l.a.p }, b: { t: T(l.b.i), p: l.b.p } })), patterns: a.patterns.map(p => ({ ...p, points: p.points.map(q => ({ t: T(q.i), p: q.p })), from: T(p.from), to: T(p.to) })) };
    this.auto = { key, layer }; return layer;
  }
  /** Candle patterns and the bull or bear trend: worked out again when a bar is added, not with every price. */
  /** What was found on this chart, as a list with buttons: for keyboards, screen readers and small screens. */
  listAuto() {
    const box = H.$('.clv', this.el), ov = this.cfg.ov, off = this.autoOff(); if (!box) return; const on = (ov.ai || ov.shape || ov.pat) && this.real.length > 30;
    if (!on) { box.hidden = true; box.dataset.k = ''; return; }
    const A = ov.ai || ov.shape ? this.autoLayer() : null, z = ov.ai ? A.zones : [], pats = ov.shape ? [...A.patterns].sort((a, b) => b.to - a.to).filter((p, i, l) => l.findIndex(q => q.name === p.name) === i).slice(0, 8) : [], b = this.real, recent = ov.pat ? this.marks().pats.filter(p => p.i >= b.length - 5 && p.bias !== 'neutral').reverse().slice(0, 5) : [], n = z.length + pats.length + recent.length, me = H.me();
    const key = JSON.stringify([this.sym, this.tf, off, !!me, z.map(x => [x.lo, x.score]), pats.map(p => [p.key, p.to]), recent.map(p => [p.name, b[p.i].t])]); if (box.dataset.k === key) return; box.dataset.k = key; box.hidden = false;
    const day = t => tlabel(t, this.tf, true), btn = (a, i, t, l) => `<button type="button" class="ghost small" data-${a}="${i}" aria-label="${H.esc(l)}">${t}</button>`, can = this.info.min >= K.ALERT_MIN;
    H.$('summary', box).textContent = `Found on this chart: ${n || 'nothing right now'}`;
    H.$('ul', box).innerHTML = z.map((x, i) => `<li><span>${H.esc(LV.levelText(x, fmt))}</span><span class="row">${btn('ln', i, 'Draw a line', `Draw a line at ${fmt(x.p)}`)}${btn('la', i, 'Alert', `Alert at ${fmt(x.p)}`)}</span></li>`).join('')
      + pats.map((p, i) => `<li><span>${H.esc(p.name)}, ${day(p.from)} to ${day(p.to)}. Fits the shape ${p.fit}%</span>${can ? btn('pa', i, 'Alert next time', `Alert me when a ${p.name} shows again`) : ''}</li>`).join('')
      + recent.map((p, i) => `<li><span>${PATTERNS[p.name]}, ${day(b[p.i].t)}. Strength ${strength(b, p)} of 100</span>${can ? btn('ca', i, 'Alert next time', `Alert me when a ${PATTERNS[p.name]} shows again`) : ''}</li>`).join('')
      + `<li class="mu small-print">${PATTERN_NOTE}. Levels and shapes are worked out from past prices and can fail. ${ov.ai || ov.shape ? `<button type="button" class="lnk" data-off>${off ? 'Show them on this chart' : 'Hide them on this chart'}</button>` : ''}</li>`;
    const on1 = (a, f) => H.$$(`[data-${a}]`, box).forEach(x => (x.onclick = () => f(+x.dataset[a], x)));
    on1('ln', i => this.add({ type: 'hline', a: { t: b.at(-1).t, p: z[i].p } })); on1('la', i => this.onAlert?.(CS.alertPrice(z[i].p), null, {}));
    const again = async (cond, x) => { if (!H.me()) return this.say('Sign in to set alerts.'); x.disabled = true; try { await H.api('/alerts', { method: 'POST', body: { symbol: this.sym, kind: 'ind', cond: { tf: this.tf, ...cond } } }); x.textContent = 'Alert set'; } catch (e) { x.disabled = false; this.say(e.message); } };
    on1('pa', (i, x) => again({ pat: pats[i].key, ...(pats[i].timeframe ? { tf: '1Week' } : {}) }, x)); on1('ca', (i, x) => again({ candle: recent[i].name }, x));
    const o = H.$('[data-off]', box); if (o) o.onclick = () => { const l = new Set(this.cfg.autoOff || []); l.has(this.i) ? l.delete(this.i) : l.add(this.i); this.cfg.autoOff = [...l]; this.page.save(); this.listAuto(); this.draw(); };
  }
  autoOff() { return (this.cfg.autoOff || []).includes(this.i); }
  /** The level or shape under the pointer, in words. */
  autoAt(m, G) {
    if (!m || m.y > G.priceH || this.autoOff()) return ''; const ov = this.cfg.ov, b = this.bars, x = t => G.X(idx(b, t)), A = ov.ai || ov.shape ? this.autoLayer() : null;
    if (ov.ai) { const z = A.zones.find(z => m.x >= x(z.from) && m.y >= G.Y(z.hi) - 4 && m.y <= G.Y(z.lo) + 4); if (z) return LV.levelText(z, fmt); }
    if (ov.shape) { const p = A.patterns.find(p => p.points.some((q, i) => { const r = p.points[i + 1]; if (!r) return false; const x1 = x(q.t), x2 = x(r.t); return m.x >= x1 && m.x <= x2 && x2 > x1 && Math.abs(G.Y(q.p + (r.p - q.p) * (m.x - x1) / (x2 - x1)) - m.y) < 8; })); if (p) return `${p.name}. Fits the shape ${p.fit}%. ${PATTERN_NOTE}`; }
    return '';
  }
  // ---------- C-19: volume by price ----------
  profile(from, to) { const L = this.cfg.look, b = this.bars, k = `${b.length}:${b.at(-1).t}:${b.at(-1).v}:${from}:${to}:${L.vpRows}:${L.vpArea}`, m = (this.vps ||= new Map()); if (!m.has(k)) { if (m.size > 80) m.clear(); m.set(k, LV.profile(b, { rows: L.vpRows, area: L.vpArea, from, to })); } return m.get(k); }
  volumeAt(g, G, C, { upC, dnC, muted }, right) {
    const L = this.cfg.look, b = this.bars, out = [];
    const put = (from, to, x0, w, dir, names) => {
      const V = to - from > 1 ? this.profile(from, to) : null; if (!V) return; const h = Math.abs(G.Y(V.lo) - G.Y(V.lo + V.step)), X = d => (dir > 0 ? x0 + d : x0 - d);
      for (let k = 0; k < V.rows; k++) { const y = G.Y(V.lo + (k + 1) * V.step), len = V.v[k] / V.max * w, u = V.up[k] / V.max * w, inn = k >= V.from && k <= V.to; if (len < 0.5) continue; for (const [a, z, c] of [[0, u, upC], [u, len, dnC]]) { g.globalAlpha = inn ? 0.42 : 0.18; g.fillStyle = c; g.fillRect(Math.min(X(a), X(z)), y + 0.5, z - a, Math.max(1, h - 1)); } }
      const x1 = names ? G.axisL : Math.min(X(0), X(w)), x2 = names ? right : Math.max(X(0), X(w)), ln = (p, dash, t) => { const y = G.Y(p); g.globalAlpha = 0.9; g.strokeStyle = C('--ac'); g.lineWidth = dash ? 1 : 1.6; g.setLineDash(dash ? [4, 4] : []); g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); g.setLineDash([]); if (names) { g.fillStyle = C('--ac'); g.textAlign = 'left'; g.fillText(t, G.axisL + 6, y - 4); } };
      ln(V.price(V.poc), false, `Busiest price ${fmt(V.price(V.poc))}`); if (names || w > 40) { ln(V.lo + (V.to + 1) * V.step, true, `Value area high ${fmt(V.lo + (V.to + 1) * V.step)}`); ln(V.lo + V.from * V.step, true, `Value area low ${fmt(V.lo + V.from * V.step)}`); }
      g.globalAlpha = 1; if (names != null) for (const [l, full] of [[[...V.high].sort((p, q) => V.v[q] - V.v[p]).slice(0, 4), true], [[...V.low].sort((p, q) => V.v[p] - V.v[q]).slice(0, 4), false]]) for (const k of l) { const y = G.Y(V.price(k)); g.beginPath(); g.arc(X(3), y, 2.5, 0, 7); g.lineWidth = 1.2; g.strokeStyle = g.fillStyle = C('--tx'); full ? g.fill() : g.stroke(); }
      out.push({ V, x1: Math.min(X(0), X(w)), x2: Math.max(X(0), X(w)) });
    };
    if (this.cfg.ov.vp && this.ohlc) {
      if (L.vpKind === 'day') { const key = this.info.intraday ? t => nyParts(t).day : t => new Date(t).toISOString().slice(0, this.tf === '1Day' ? 7 : 4); let s = G.from; while (s > 0 && key(b[s - 1].t) === key(b[G.from].t)) s--; for (let i = s + 1; i <= G.to; i++) if (i === G.to || key(b[i].t) !== key(b[s].t)) { const x = Math.max(G.axisL, G.X(s) - G.bw / 2); put(s, i, x, Math.max(6, (G.X(i - 1) + G.bw / 2 - x) * 0.75), 1, null); s = i; } }
      else put(G.from, G.to, right, Math.min(220, (right - G.axisL) * 0.28), -1, true);
    }
    for (const d of this.drawings) if (d.type === 'vpr' && this.ohlc) { const e = this.edit?.cur?.id === d.id ? this.edit.cur : d, t1 = Math.min(e.a.t, e.b.t), t2 = Math.max(e.a.t, e.b.t); if (t2 < b[0].t) continue; const i = idx(b, t1), j = Math.min(b.length, idx(b, t2) + 1), x = G.X(i); if (j > i + 1) put(i, j, x, (G.X(j - 1) - x) * 0.7, 1, false); }
    g.lineWidth = 1; this.vols = out; return out;
  }
  volAt(m, G) { for (const o of this.vols || []) if (m && m.x >= o.x1 && m.x <= o.x2 && m.y < G.priceH) { const p = G.P(m.y), V = o.V; if (p < V.lo || p > V.hi) continue; const k = V.row(p), t = V.high.includes(k) ? ', a busy price' : V.low.includes(k) ? ', a thin price' : ''; return `${fmt(V.lo + k * V.step)} to ${fmt(V.lo + (k + 1) * V.step)}: about ${compact(V.v[k])} traded, ${(V.v[k] / V.total * 100).toFixed(1)}% of the volume${k === V.poc ? ', the busiest price' : t}`; } return ''; }
  marks() { const b = this.real, key = `${b.length}:${b[0].t}:${b.at(-1).t}`; if (this.mk?.key !== key) this.mk = { key, pats: this.ohlc ? detect(b, Math.max(0, b.length - 400)) : [], reg: regimes(b.map(x => x.c)) }; return this.mk; }
  sessions() { return (this.ses ||= this.info.intraday && !this.brick ? this.bars.map(b => K.session(b.t, this.info, this.sym)) : []); }
  oiLines() {
    const sym = this.sym;
    if (!sym || /[/-]/.test(sym) || !H.me()) return [];
    if (this.oil?.sym === sym) return this.oil.lines;
    this.oil = { sym, lines: [] };
    H.api('/optdesk/levels/' + encodeURIComponent(sym)).then(d => { if (this.oil?.sym !== sym) return; this.oil.lines = oiLevelLines(d); this.oil.exp = d.expiration; this.draw(); }).catch(() => {});
    return [];
  }
  cursor() { const t = this.tool(); this.cv.style.cursor = t === 'none' ? 'grab' : t === 'erase' ? 'not-allowed' : t === 'text' ? 'text' : 'crosshair'; this.cv.style.touchAction = t === 'none' && !this.sel ? 'pan-y' : 'none'; }
  // ---------- loading (CH-05: kept prices first, then what is new) ----------
  async load({ keep: kr = false } = {}) {
    this.want = false; const note = H.$('.cnote', this.el), sym = this.sym, tf = this.tf, info = this.info, id = ++this.gen, r = kr ? this.range() : null, mine = () => id === this.gen && this.cv.isConnected;
    if (this.copilot && this.copilot.symbol !== sym) this.copilot = null; // a new symbol starts without the last one's co-pilot drawings
    Object.assign(this, { bars: [], full: null, sl: null, script: null, entry: null, loadedTf: tf, yr: null, cmpE: null, mouse: null, kb: null, temp: null, tickAt: 0, failed: '', mk: null, ses: null }); this.htf.clear(); this.pick(null);
    note.textContent = 'Loading...'; this.store = this.page.storeOf(sym, tf); this.label(); this.draw(); let shown = false;
    const show = e => { if (!mine() || !e.bars.length) return; this.take(e, { reset: !shown, range: r }); shown = true; this.about(e); };
    try {
      const since = r && (Date.now() - r.from) / info.ms < 20000 ? r.from - info.ms * 60 : null, e = await history(H.api, sym, tf, { onKept: show, since });
      if (!mine()) return; show(e);
    } catch (e) {
      if (!mine()) return; this.failed = e.message;
      if (!shown) { note.innerHTML = `${H.esc(e.message)} <button type="button" class="ghost small" data-again>Try again</button>`; H.$('[data-again]', note).onclick = () => this.load({ keep: kr }); }
      else this.status();
    }
    this.loadAlerts(); this.orders.load(); this.loadDates(); this.draw();
  }
  // M-04, M-05: the days the company reported and went ex-dividend, as small letters at the bottom of daily and weekly bars.
  async loadDates() {
    const sym = this.sym, daily = this.tf === '1Day' || this.tf === '1Week'; if (!daily || !H.me() || sym.includes('/') || !this.cfg.ov.ev) return; if (this.dates?.symbol === sym) return;
    try { const d = await H.api('/events/marks/' + encodeURIComponent(sym)); if (sym === this.sym) { this.dates = d; this.evKey = ''; this.draw(); } } catch { /* the chart works without them */ }
  }
  /** Bar index → [{ k: 'E' | 'D', t: text }]. */
  dayMarks() {
    const b = this.bars, d = this.dates; if (!d || d.symbol !== this.sym || !b.length) return null; const key = `${b.length}:${b[0].t}:${b.at(-1).t}`; if (this.evKey === key) return this.evMap; const m = new Map(), days = b.map(x => (typeof x.t === 'number' ? new Date(x.t < 1e12 ? x.t * 1000 : x.t).toISOString() : String(x.t)).slice(0, 10));
    const at = day => { if (day < days[0]) return -1; let lo = 0, hi = days.length; while (lo < hi) { const c = (lo + hi) >> 1; if (days[c] < day) lo = c + 1; else hi = c; } const i = this.tf === '1Week' ? (days[lo] === day ? lo : lo - 1) : lo; return i < days.length && (this.tf === '1Week' ? Date.parse(day) - Date.parse(days[i]) < 7 * 864e5 : Date.parse(days[i]) - Date.parse(day) < 5 * 864e5) ? i : -1; };
    const put = (i, x) => { if (i >= 0) m.has(i) ? m.get(i).push(x) : m.set(i, [x]); }; d.earnings.forEach(x => put(at(x), { k: 'E', t: 'reported earnings' })); d.dividends.forEach(x => put(at(x.ex), { k: 'D', t: `ex-dividend $${x.rate}` })); this.evKey = key; return (this.evMap = m);
  }
  label() { this.cv.setAttribute('aria-label', `Price chart of ${this.sym}, ${this.info.label} bars. Left and right arrows read bar by bar, plus and minus zoom, Shift with an arrow moves the chart, A sets an alert.`); }
  about(d) {
    const note = H.$('.cnote', this.el), rb = H.$('.regbadge', this.el), daily = this.tf === '1Day' || this.tf === '1Week', rn = daily ? this.marks().reg.now : null;
    if (rb) { rb.className = `regbadge ${rn || ''}`; rb.textContent = daily ? (rn === 'bull' ? '▲ Bull trend' : rn === 'bear' ? '▼ Bear trend' : 'Mixed trend') : ''; rb.title = 'Bull: price and the 50-day average above the 200-day average. Bear: both below.'; }
    capBadge(this.sym, H.$('.capbadge', this.el));
    const fr = d.synthetic ? freshBadge('synthetic') : freshBadge(['1Day', '1Week', '1Month'].includes(this.tf) || !d.ohlc ? 'close' : 'delayed', d.source || ''), err = note.querySelector('.syncerr')?.outerHTML || '';
    note.innerHTML = fr + ' ' + H.esc(!d.ohlc ? (d.synthetic ? 'Simulated daily prices: connect a market-data source for real candles and volume.' : 'Daily closes only: connect a market-data source for full candles and volume.') : `${matchMedia('(pointer: coarse)').matches ? 'Pinch to zoom, drag to pan, hold for the crosshair.' : 'Scroll to zoom, drag to pan, drag the price scale to stretch it.'}${this.sym.includes('/') ? '' : ' Past prices are adjusted for splits and dividends.'}`) + err;
    this.status();
  }
  /** Lost connection, saved prices, a closed market or a chart that went quiet: said in one line, never guessed. */
  state(kind, at) { this.lost = kind === 'drop' ? at || this.tickAt || this.entry?.at : 0; this.status(); }
  say(text) { this.said = text; this.status(); setTimeout(() => { if (this.said === text) { this.said = ''; this.status(); } }, 6000); }
  status() {
    const el = H.$('.cstate', this.el), e = this.entry; if (!el) return; let text = this.said || '', again = false;
    if (!text && e?.bars.length && e.ohlc) {
      const z = e.bars.at(-1), q = K.quietMarket(e.bars, this.info, this.sym);
      if (this.failed) { text = `These are saved prices, up to ${tlabel(z.t, this.tf, true)}. New ones didn't load: ${this.failed}`; again = true; }
      else if (this.lost && marketAwake()) text = `Reconnecting. Last update ${clock(this.lost)}.`;
      else if (!this.sym.includes('/') && !marketAwake()) text = `Market closed. Last bar ${tlabel(z.t, this.tf, true)}.`;
      else if (q) text = `No trades for ${q} minutes. Trading may be halted, or the price source is behind.`;
      else if (this.tickAt > Date.now() - 6e4) text = weak() ? 'Weak connection: prices update every 2 seconds.' : 'Prices are updating.';
    }
    if (el.dataset.t === text) return; el.dataset.t = text; el.textContent = text; if (again) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small'; b.textContent = 'Try again'; b.onclick = () => this.refresh(); el.append(' ', b); }
  }
  async refresh() { const id = this.gen; try { const e = await history(H.api, this.sym, this.tf); if (id !== this.gen) return; this.failed = ''; this.take(e); for (const tf of this.htf.keys()) history(H.api, this.sym, tf).then(x => { if (id === this.gen) this.htf.set(tf, x); }).catch(() => {}); } catch (e) { this.failed = e.message; } this.status(); }
  /** The look or the indicators changed. */
  restyle() { if (this.entry && !this.full) this.take(this.entry); else if (this.full) { const live = this.live; this.lay(this.real); if (live) this.view.end = this.total; this.bound(); } this.draw(); }
  // ALERT-03: the member's active price alerts for this symbol, drawn as dashed lines.
  async loadAlerts() {
    if (!H.me()) { this.alerts = []; this.trends = []; return; }
    const sym = this.sym;
    try { const l = await H.api('/alerts'); if (sym === this.sym) { this.alerts = CS.chartAlerts(l, sym); this.trends = CS.trendAlerts(l, sym); this.moving = null; this.draw(); } } catch { /* the chart works without them */ }
  }
  // A right-click, a long-press or the alert tool: offer an alert at that price, or the alert under it.
  alertAt(e, m = this.pt(e)) {
    if (!this.bars.length || Date.now() - (this.lastAlert || 0) < 800) return;
    const G = this.geom(); if (m.y > G.priceH) return;
    this.lastAlert = Date.now(); this.drag = null; this.cursor();
    const near = CS.nearAlert(this.alerts, m.y, G.Y), p = G.P(m.y), d = near ? null : SH.under(this.drawings, m.x, m.y, this.scale(G))?.d, a = d && SH.alertOf(d, p), line = near ? null : a?.line || this.trends.find(x => this.onRay(x, m, G))?.line;
    this.onAlert?.(CS.alertPrice(a?.price ?? p), near, line ? { line: { a: line.a, b: line.b } } : {});
  }
  // Layout: price pane on top, one pane below for each indicator with its own scale.
  geom() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, L = this.cfg.look, subs = this.cfg.studies.filter(x => K.shown(x, this.tf) && byId(x.id)?.pane === 'sub').slice(0, 6).length + this.scripts().filter(x => !x.r.overlay && x.r.plots.length).length, sub = subs ? Math.min(90, h * (subs > 2 ? 0.52 : 0.4) / subs) : 0;
    // Price scale on both sides (left one dropped on narrow screens to keep room for the candles).
    const axis = 58 + Math.max(0, L.font) * 4, axisL = L.left && w >= 520 ? axis : 0, top = 6, priceH = h - subs * sub - 22;
    const V = this.view, s0 = V.end - V.n, bw = (w - axis - axisL) / Math.max(V.n, 1);
    let from = this.indexAt(Math.floor(s0)), to = this.indexAt(Math.ceil(V.end)) + 1; from = Math.max(0, from); to = Math.max(from + 1, Math.min(this.bars.length, to));
    const base = (this.bars[from]?.c || 1), F = L.scale === 'log' ? Math.log : v => v, U = L.scale === 'log' ? Math.exp : v => v;
    let lo = Infinity, hi = -Infinity; for (let i = from; i < to; i++) { const b = this.ha?.[i] || this.bars[i]; if (b.l < lo) lo = b.l; if (b.h > hi) hi = b.h; }
    if (this.brick) { const q = this.brick.L; lo = Math.max(1e-9, q.at(q.of(lo) - 1)); hi = q.at(q.of(hi) + 1); }
    const cmp = this.compares(from, to); for (const c of cmp) if (!c.bad) for (let i = c.i0; i < to; i++) { const v = c.at(i); if (v == null) continue; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (L.type === 'baseline' && L.base && L.base > lo * 0.5 && L.base < hi * 2) { lo = Math.min(lo, L.base); hi = Math.max(hi, L.base); }
    if (!(hi > lo)) { hi = (hi || 1) * 1.01; lo = (lo || 1) * 0.99; }
    lo = F(lo); hi = F(hi); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad; if (this.yr) [lo, hi] = this.yr;
    const pct = v => (v / base - 1) * 100, un = v => base * (1 + v / 100), count = Math.max(4, Math.min(10, Math.round((priceH - top) / 38)));
    let ticks = L.scale === 'pct' ? niceTicks(pct(U(lo)), pct(U(hi)), count) : niceTicks(U(lo), U(hi), count); const lab = L.scale === 'pct' ? v => `${v > 0 ? '+' : ''}${+v.toFixed(2)}%` : tickLabel(ticks);
    if (L.scale === 'log' && U(hi) / U(lo) > 4) { ticks = []; for (let e = Math.floor(Math.log10(U(lo))); e <= Math.log10(U(hi)); e++) for (const m of U(hi) / U(lo) > 100 ? [1, 3] : [1, 1.5, 2, 3, 5, 7]) { const v = m * 10 ** e; if (v >= U(lo) && v <= U(hi)) ticks.push(v); } }
    return { cmp, w, h, axis, axisL, top, priceH, sub, from, to, n: to - from, bw, lo, hi, base, ticks: ticks.map(v => ({ p: L.scale === 'pct' ? un(v) : v, s: L.scale === 'log' ? fmt(v) : lab(v) })), Xs: s => axisL + (s - s0 + 0.5) * bw, X: i => axisL + (this.slot(i) - s0 + 0.5) * bw, Y: p => top + (1 - (F(Math.max(p, 1e-9)) - lo) / (hi - lo)) * (priceH - top), P: y => U(lo + (1 - (y - top) / (priceH - top)) * (hi - lo)), S: x => (x - axisL) / bw + s0 - 0.5, I: x => this.indexAt((x - axisL) / bw + s0 - 0.5) };
  }
  /** The scale the drawings use (chart-shapes.js). */
  scale(G) { const b = this.bars; return { x: t => G.Xs(this.slotOfT(t)), y: G.Y, t: x => this.tOfSlot(G.S(x)), p: G.P, left: G.axisL, right: G.w - G.axis, top: 0, bottom: G.priceH, first: b[0]?.t, last: b.at(-1)?.t, at: (l, t) => lineAt(l, t, this.sym) }; }
  // P-02: however many times a wheel, a drag or a price asks, the chart is drawn once per screen refresh, and only while it is on screen.
  draw() { this.raf ||= requestAnimationFrame(() => { this.raf = 0; if (this.cv.isConnected) this.paint(); }); }
  paint() {
    const cv = this.cv, dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight, L = this.cfg.look;
    if (!w || !h) return;
    // The canvas is resized only when its size changed; each color is looked up once per drawing, not once per candle.
    const W = Math.floor(w * dpr), Hh = Math.floor(h * dpr), g = cv.getContext('2d');
    if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; } else g.reset ? g.reset() : (cv.width = W);
    g.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement), seen = {}, C = k => (seen[k] ??= css.getPropertyValue(k).trim());
    if (L.bg) { g.fillStyle = L.bg; g.fillRect(0, 0, w, h); }
    if (!this.bars.length) { g.fillStyle = C('--mu'); canvasNote(g, this.brick ? 'The price has not moved one full box yet. Choose a smaller one in the chart settings.' : this.failed && !this.want ? 'No prices to show.' : 'Loading chart...'); return; }
    // A script follows the bars (replay): it is run again when their number changes.
    if (this.script && this.script.len !== this.barKey()) { try { const r = runScript(this.script.src, this.bars); this.script = { ...this.script, r, bt: r.entries.length && !this.brick ? scriptBacktest(r, this.bars) : null, len: this.barKey() }; } catch { this.script = null; } }
    const G = this.geom(), b = this.bars, R = this.real, ind = this.cfg.ov, daily = this.tf === '1Day' || this.tf === '1Week', F = (n = 11) => { g.font = `${fontPx(n + L.font)}px Inter, system-ui, sans-serif`; }, muted = L.bg ? inkOn(L.bg) : C('--mu'), right = G.w - G.axis;
    const upC = L.up || C('--gr'), dnC = L.down || C('--rd'), ses = this.sessions(), tint = C('--mu'); F();
    // hours before and after the session, in a lighter shade
    if (ses.length) { g.fillStyle = tint; g.globalAlpha = 0.07; shade(g, G, i => ses[i]); g.globalAlpha = 1; }
    // grid + price axis: round price levels that follow the prices on screen, labelled on both sides
    g.strokeStyle = L.gridColor || C('--bd'); g.fillStyle = muted; g.lineWidth = 1;
    const zy = Math.max(G.top + 9, Math.min(G.priceH - 9, G.Y(R.at(-1).c)));
    for (const { p, s } of G.ticks) {
      const y = G.Y(p); if (y < G.top || y > G.priceH) continue;
      if (L.grid !== 'off') { g.globalAlpha = L.grid === 'strong' ? 1 : 0.5; g.beginPath(); g.moveTo(G.axisL, y); g.lineTo(right, y); g.stroke(); g.globalAlpha = 1; }
      if (Math.abs(y - zy) < 15) continue; // the last price's tag sits here
      g.textAlign = 'left'; g.fillText(s, right + 6, y + 4);
      if (G.axisL) { g.textAlign = 'right'; g.fillText(s, G.axisL - 6, y + 4); }
    }
    // time axis
    g.textAlign = 'center';
    const step = Math.max(1, Math.ceil(90 * (1 + Math.max(0, L.font) * 0.08) / G.bw)); let lx = -1e9, ld = '';
    for (let i = G.from; i < G.to; i++) { if (this.slot(i) % step && step > 1) continue; const x = G.X(i); if (x < G.axisL + 20 || x > right - 16 || x - lx < 70) continue; lx = x; const tx = tlabel(b[i].t, this.tf, this.info.intraday), day = this.info.intraday ? tx.slice(0, 5) : ''; g.fillText(!day ? tx : day !== ld ? day : tx.slice(6), x, G.h - 6); ld = day; if (L.grid === 'strong') { g.beginPath(); g.moveTo(x, G.top); g.lineTo(x, G.h - 20); g.stroke(); } }
    if (L.water) { g.fillStyle = muted; g.globalAlpha = 0.1; g.font = `700 ${Math.min(64, w / 8)}px Inter, system-ui, sans-serif`; g.fillText(`${this.sym} · ${this.info.label}`, (G.axisL + right) / 2, G.priceH / 2 + 20); g.globalAlpha = 1; F(); }
    g.save(); g.beginPath(); g.rect(G.axisL, G.top, right - G.axisL, G.priceH - G.top); g.clip();
    // volume
    let vmax = 1; for (let i = G.from; i < G.to; i++) if (b[i].v > vmax) vmax = b[i].v;
    if (ind.vol && this.ohlc) {
      const vh = (G.priceH - G.top) * 0.18; g.globalAlpha = 0.22;
      for (let i = G.from; i < G.to; i++) { g.fillStyle = b[i].c >= b[i].o ? upC : dnC; const hh = b[i].v / vmax * vh; g.fillRect(G.X(i) - G.bw * 0.35, G.priceH - hh, G.bw * 0.7, hh); }
      g.globalAlpha = 1;
    }
    // Bull and bear: shaded background, the 200-day average, crosses and 20% turns.
    if (ind.regime && daily && !this.brick) {
      const R = this.marks().reg;
      g.fillStyle = 'rgba(34,197,94,.07)'; shade(g, G, i => R.state[i] === 'bull'); g.fillStyle = 'rgba(239,68,68,.08)'; shade(g, G, i => R.state[i] === 'bear');
      line(g, G, R.s200, '#64748b', 1.6); F(10.5); g.textAlign = 'center';
      for (const m of R.marks) {
        if (m.i < G.from || m.i >= G.to) continue;
        const X = G.X(m.i), up = m.kind === 'golden' || m.kind === 'bull', y = up ? G.Y(b[m.i].l) + 22 : G.Y(b[m.i].h) - 16;
        g.fillStyle = up ? '#16a34a' : '#dc2626'; g.beginPath(); g.arc(X, y, 4, 0, 7); g.fill();
        g.fillText(m.label, X, up ? y + 14 : y - 7);
      }
      F();
    }
    this.price(g, G, C, { upC, dnC, ses, vmax });
    const ST = this.studies();
    for (const { st, k, r } of ST) if (r.def.pane === 'price') {
      const col = j => P.colorOf(st, k, j), wd = st.w || 1.3;
      if (r.zones) { g.fillStyle = col(0); g.globalAlpha = 0.13; shade(g, G, i => r.zones[i]); g.globalAlpha = 1; }
      if (r.def.fill && r.lines.length >= 2) { const a = r.lines[0].values, z = r.lines.at(-1).values; g.fillStyle = col(0); g.globalAlpha = 0.07; g.beginPath(); let on = false; for (let i = G.from; i < G.to; i++) if (a[i] != null) { on ? g.lineTo(G.X(i), G.Y(a[i])) : g.moveTo(G.X(i), G.Y(a[i])); on = true; } for (let i = G.to - 1; i >= G.from; i--) if (z[i] != null) g.lineTo(G.X(i), G.Y(z[i])); g.fill(); g.globalAlpha = 1; }
      r.lines.forEach((l, j) => {
        if (r.def.dots) { g.fillStyle = col(j); for (let i = G.from; i < G.to; i++) if (l.values[i] != null) { g.beginPath(); g.arc(G.X(i), G.Y(l.values[i]), 1.8, 0, 7); g.fill(); } return; }
        g.globalAlpha = r.lines.length > 2 && j === 1 && r.def.fill ? 0.6 : 1; line(g, G, l.values, col(j), wd); g.globalAlpha = 1;
      });
    }
    // An RSI divergence is also drawn between the two prices.
    for (const { st, k, r } of ST) for (const m of r.marks || []) if (m.div && m.i >= G.from && m.j < G.to) { g.strokeStyle = m.up ? C('--gr') : C('--rd'); g.lineWidth = 1.6; g.beginPath(); g.moveTo(G.X(m.j), G.Y(m.up ? b[m.j].l : b[m.j].h)); g.lineTo(G.X(m.i), G.Y(m.up ? b[m.i].l : b[m.i].h)); g.stroke(); }
    // pattern markers
    if (ind.pat && !this.brick) {
      const done = new Set();
      for (const p of this.marks().pats) {
        if (p.i < G.from || p.i >= G.to || done.has(p.i) || p.bias === 'neutral') continue; done.add(p.i);
        const X = G.X(p.i), bull = p.bias === 'bull', y = bull ? G.Y(b[p.i].l) + 10 : G.Y(b[p.i].h) - 10;
        g.fillStyle = bull ? C('--gr') : C('--rd'); g.beginPath(); g.moveTo(X, y + (bull ? -5 : 5)); g.lineTo(X - 4, y + (bull ? 3 : -3)); g.lineTo(X + 4, y + (bull ? 3 : -3)); g.fill();
      }
    }
    // the days of earnings reports (E) and ex-dividends (D)
    const EV = ind.ev && daily ? this.dayMarks() : null;
    if (EV) { g.font = '700 9px Inter, system-ui, sans-serif'; g.textAlign = 'center'; for (const [i, l] of EV) if (i >= G.from && i < G.to) l.slice(0, 2).forEach((x, j) => { const X = G.X(i), Y = G.priceH - 9 - j * 17; g.fillStyle = C('--card'); g.strokeStyle = x.k === 'E' ? C('--ac') : C('--mu'); g.lineWidth = 1.4; g.beginPath(); g.arc(X, Y, 7, 0, 7); g.fill(); g.stroke(); g.fillStyle = C('--tx'); g.fillText(x.k, X, Y + 3.2); }); F(); }
    // automatic structure (support/resistance zones, trendlines, chart patterns) and co-pilot answers
    this.vols = null; if (ind.vp || this.drawings.some(d => d.type === 'vpr')) this.volumeAt(g, G, C, { upC, dnC, muted }, right);
    if ((ind.ai || ind.shape) && !this.autoOff()) { const A = this.autoLayer(); drawAi(g, G, b, { zones: ind.ai ? A.zones : [], trendlines: ind.ai ? A.trendlines : [], patterns: ind.shape ? A.patterns : [] }, C); }
    this.listAuto();
    if (this.copilot) drawAi(g, G, b, this.copilot, C);
    // open-interest levels from the options desk (O-08C), fetched once per symbol when the toggle is on
    if (ind.oil) drawOiLines(g, G, this.oiLines(), C);
    // script lines on the price, and its backtest's buys and sells
    for (const c of G.cmp) if (!c.bad) { // a dash of its own beside the color, and its name where it ends
      g.save(); g.strokeStyle = P.CMP_COLORS[c.k]; g.lineWidth = 1.8; g.setLineDash([[], [7, 3], [2, 3], [10, 3, 2, 3]][c.k]); g.beginPath(); let on = false, last = null; for (let i = c.i0; i < G.to; i++) { const v = c.at(i); if (v == null) continue; on ? g.lineTo(G.X(i), G.Y(v)) : g.moveTo(G.X(i), G.Y(v)); on = true; last = i; } g.stroke(); g.restore();
      if (last != null) { F(); const t = `${c.name} ${c.pct(last) >= 0 ? '+' : ''}${c.pct(last).toFixed(1)}%`, tw = g.measureText(t).width + 8, y = Math.max(16, Math.min(G.priceH - 6, G.Y(c.at(last)) - 5 - c.k * 2)), x = Math.max(G.axisL + 2, Math.min(G.X(last), right) - tw); g.fillStyle = L.bg || C('--card'); g.globalAlpha = 0.85; g.fillRect(x, y - 11, tw, 15); g.globalAlpha = 1; g.fillStyle = C('--tx'); g.textAlign = 'left'; g.fillText(t, x + 4, y); }
    }
    for (const { r } of this.scripts()) {
      if (r.overlay) r.plots.forEach((pl, k) => line(g, G, pl.values, pl.color || ['#7c3aed', '#0891b2', '#ea580c', '#16a34a'][k % 4], 1.6));
      for (const m of r.shapes) for (let i = G.from; i < G.to; i++) if (m.when[i]) { const X = G.X(i), y = Math.min(G.priceH - 8, G.Y(b[i].l) + 16); g.fillStyle = m.color || C('--ac'); g.beginPath(); g.moveTo(X, y - 5); g.lineTo(X + 5, y); g.lineTo(X, y + 5); g.lineTo(X - 5, y); g.fill(); }
    }
    if (this.script?.bt) for (const t of this.script.bt.trades) for (const [tt, kind] of [[t.entryT, 'in'], [t.exitT, 'out']]) {
      const i = idx(b, tt); if (i < G.from || i >= G.to) continue;
      const X = G.X(i), up = (kind === 'in') === (t.dir === 'long'), y = up ? G.Y(b[i].l) + 14 : G.Y(b[i].h) - 14;
      g.fillStyle = up ? '#16a34a' : '#dc2626'; g.beginPath(); g.moveTo(X, y + (up ? -7 : 7)); g.lineTo(X - 5, y + (up ? 3 : -3)); g.lineTo(X + 5, y + (up ? 3 : -3)); g.fill();
    }
    // drawings
    const S = this.scale(G), o = { color: C('--ac'), fmt, card: C('--card'), font: 11 + L.font, grip: COARSE.matches ? 9 : 5 }, ed = this.edit?.cur; F();
    for (const d of this.drawings) SH.drawShape(g, S, ed?.id === d.id ? ed : d, { ...o, sel: d.id === this.sel });
    if (this.temp) SH.drawShape(g, S, this.temp, { ...o, sel: true });
    if (ind.ord) this.orders.draw(g, G, C, right);
    for (const a of this.alerts) drawAlert(g, G, this.moving?.id === a.id ? { ...a, op: 'move to', price: this.moving.price } : a);
    for (const a of this.trends) drawTrendAlert(g, G, a, b, this.sym);
    g.restore();
    // last price tag
    const z = R.at(-1), ly = Math.max(G.top + 9, Math.min(G.priceH - 9, G.Y(z.c)));
    const tag = (y, text, bg, ink) => { g.fillStyle = bg; g.fillRect(right + 1, y - 9, G.axis - 2, 18); if (G.axisL) g.fillRect(1, y - 9, G.axisL - 2, 18); g.fillStyle = ink; g.textAlign = 'left'; g.fillText(text, right + 6, y + 4); if (G.axisL) { g.textAlign = 'right'; g.fillText(text, G.axisL - 6, y + 4); g.textAlign = 'left'; } }, ptext = p => (L.scale === 'pct' ? `${p >= G.base ? '+' : ''}${((p / G.base - 1) * 100).toFixed(2)}%` : fmt(p));
    tag(ly, ptext(z.c), z.c >= z.o ? C('--gr') : C('--rd'), '#fff');
    // the bar being read: the pointer's, the keyboard's, or the one under the pointer of a linked chart
    let at = -1; if (this.kb != null) at = Math.max(0, Math.min(b.length - 1, this.kb)); else if (this.mouse) at = Math.max(G.from, Math.min(G.to - 1, G.I(this.mouse.x))); else if (this.ext != null) { at = CS.barAt(b, this.ext); if (at < G.from || at >= G.to) at = -1; }
    // what kind of chart this is, always on it; for averaged candles also the averages of the bar being read
    if (this.ha || this.brick) { F(); const h = this.ha?.[at < 0 ? b.length - 1 : at], t = T.typeNote(L.type, this.brick?.L, L, fmt) + (h && right - G.axisL > 480 ? `  O ${fmt(h.o)}  H ${fmt(h.h)}  L ${fmt(h.l)}  C ${fmt(h.c)}` : h ? `  C ${fmt(h.c)}` : ''); g.textAlign = 'left'; g.globalAlpha = 0.88; g.fillStyle = L.bg || C('--card'); g.fillRect(G.axisL + 4, G.top + 2, g.measureText(t).width + 10, 18); g.globalAlpha = 1; g.fillStyle = muted; g.fillText(t, G.axisL + 9, G.top + 15); }
    // the candles of the pattern being read, and the level, shape or volume row under the pointer in words
    const cp = at >= 0 && ind.pat && !this.brick ? this.marks().pats.find(p => p.i === at && p.bias !== 'neutral') || this.marks().pats.find(p => p.i === at) : null;
    if (cp) { const n = CANDLES[cp.name] || 1, l = b.slice(at - n + 1, at + 1), y1 = G.Y(Math.max(...l.map(x => x.h))) - 4, y2 = G.Y(Math.min(...l.map(x => x.l))) + 4; g.strokeStyle = cp.bias === 'bull' ? upC : cp.bias === 'bear' ? dnC : muted; g.lineWidth = 1.4; g.strokeRect(G.X(at - n + 1) - G.bw * 0.6, y1, G.bw * (n + 0.2), y2 - y1); g.lineWidth = 1; }
    const under = this.volAt(this.mouse, G) || this.autoAt(this.mouse, G) || (cp ? `${PATTERNS[cp.name]}. Strength ${strength(b, cp)} of 100. ${PATTERN_NOTE}` : ''), strip = under || (this.vols?.length && ind.vp ? `Volume by price from ${this.info.label} bars${this.info.intraday ? ', delayed' : ''}` : '');
    if (strip) { F(); const wmax = right - G.axisL - 24, rows = []; let r = ''; for (const q of strip.split(' ')) { if (r && g.measureText(`${r} ${q}`).width > wmax) { rows.push(r); r = q; } else r = r ? `${r} ${q}` : q; } rows.push(r); const hh = rows.length * 15 + 6, y = G.priceH - hh - 4; g.fillStyle = L.bg || C('--card'); g.globalAlpha = 0.93; g.fillRect(G.axisL + 6, y, Math.max(...rows.map(x => g.measureText(x).width)) + 12, hh); g.globalAlpha = 1; g.fillStyle = under ? C('--tx') : muted; g.textAlign = 'left'; rows.forEach((x, i) => g.fillText(x, G.axisL + 12, y + 14 + i * 15)); }
    // panes below the price
    let y0 = G.priceH;
    ST.filter(x => x.r.def.pane === 'sub').slice(0, 6).forEach(({ st, k, r }) => { studyPane(g, G, y0, r, C, { col: j => P.colorOf(st, k, j), w: st.w, at, muted, F }); y0 += G.sub; });
    for (const { r: R } of this.scripts()) if (!R.overlay && R.plots.length) { studyPane(g, G, y0, { def: {}, levels: R.hlines.map(h => h.price), lines: R.plots.map(pl => ({ name: pl.title, values: pl.values })) }, C, { at, muted, F }); y0 += G.sub; }
    // crosshair + readout
    const ro = H.$('.ohlc', this.el), x0 = b[at < 0 ? b.length - 1 : at];
    if (at >= 0) {
      const X = G.X(at), own = this.mouse && this.kb == null, y = own ? this.mouse.y : this.kb != null ? G.Y(x0.c) : -1;
      if (L.cross !== 'off') { g.strokeStyle = muted; g.lineWidth = 1; g.setLineDash(DASH[L.cross]); g.beginPath(); g.moveTo(X, 0); g.lineTo(X, G.h - 18); if (y > 0 && y < G.priceH) { g.moveTo(G.axisL, y); g.lineTo(right, y); } g.stroke(); g.setLineDash([]); }
      if (y > 0 && y < G.priceH) tag(y, ptext(G.P(y)), C('--tx'), C('--card'));
      const tl = this.brick ? `${tlabel(x0.t0, this.tf, true)} to ${tlabel(x0.end ?? x0.t, this.tf, true)}` : tlabel(x0.t, this.tf, true), tw = g.measureText(tl).width + 12, tx = Math.max(G.axisL + tw / 2, Math.min(right - tw / 2, X)); g.fillStyle = C('--tx'); g.fillRect(tx - tw / 2, G.h - 19, tw, 18); g.fillStyle = C('--card'); g.textAlign = 'center'; g.fillText(tl, tx, G.h - 6); g.textAlign = 'left';
      const H0 = this.ha?.[at], pat = ind.pat && !this.brick ? this.marks().pats.filter(p => p.i === at).map(p => PATTERNS[p.name]) : [], ch = at ? (x0.c / b[at - 1].c - 1) * 100 : 0;
      ro.textContent = this.brick ? `${tl}  ${L.type === 'range' ? `Range bar${x0.open ? ' still open' : ''} O ${fmt(x0.o)}  H ${fmt(x0.h)}  L ${fmt(x0.l)}  C ${fmt(x0.c)}` : L.type === 'renko' ? `Brick ${x0.up ? 'up' : 'down'} ${fmt(x0.o)} to ${fmt(x0.c)}` : `${x0.up ? 'X' : 'O'} column, ${x0.hi - x0.lo + 1} ${x0.hi === x0.lo ? 'box' : 'boxes'}, ${fmt(x0.l)} to ${fmt(x0.h)}${L.sig && x0.sig != null ? `, ${x0.up ? 'buy' : 'sell'} signal at ${fmt(this.brick.L.at(x0.sig))}` : ''}`}${x0.v ? '  V ' + compact(x0.v) : ''}  Real price now ${fmt(z.c)}${ind.ord ? this.orders.at(at) : ''}` : `${tl}  ${H0 ? 'Real ' : ''}O ${fmt(x0.o)}  H ${fmt(x0.h)}  L ${fmt(x0.l)}  C ${fmt(x0.c)}${this.ohlc ? '  V ' + compact(x0.v) : ''}  ${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%${H0 ? `  · Averaged O ${fmt(H0.o)}  H ${fmt(H0.h)}  L ${fmt(H0.l)}  C ${fmt(H0.c)}` : ''}${ses[at] ? ses[at] === 'pre' ? '  · before the open' : '  · after hours' : ''}${at === b.length - 1 && this.isOpenBar() ? '  · bar still open' : ''}${G.cmp.filter(c => !c.bad && at >= c.i0 && c.pct(at) != null).map(c => `  · ${c.name} ${c.pct(at) >= 0 ? '+' : ''}${c.pct(at).toFixed(1)}%`).join('')}${pat.length ? '  · ' + pat.join(', ') : ''}${ind.ev && this.evMap?.get(at) && this.dayMarks() ? '  · ' + this.evMap.get(at).map(x => x.t).join(', ') : ''}${ind.ord ? this.orders.at(at) : ''}`;
    } else { const ch = R.length > 1 ? (z.c / R.at(-2).c - 1) * 100 : 0; ro.textContent = `${fmt(z.c)}  ${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%${this.isOpenBar() ? '  · bar still open' : ''}`; }
    this.loupe(g, G, C, ptext); this.bar();
  }
  isOpenBar() { return !this.full && this.ohlc && K.forming(this.real.at(-1), this.info, this.sym); }
  /** The prices in the chosen style (C-02, C-06). A bar that is still open is drawn lighter, and so is one with no volume. */
  price(g, G, C, { upC, dnC, ses, vmax }) {
    if (this.brick) return this.bricks(g, G, C, { upC, dnC });
    const L = this.cfg.look, b = this.ha || this.bars, val = P.priceOf(L.src), type = this.ohlc ? L.type : ['area', 'baseline'].includes(L.type) ? L.type : 'line', open = this.isOpenBar(), right = G.w - G.axis;
    if (type === 'line' || type === 'area' || type === 'baseline') {
      const col = L.line || C('--ac'), base = type === 'baseline' ? (L.base || val(b[G.from])) : null, yB = base == null ? G.priceH : Math.max(G.top, Math.min(G.priceH, G.Y(base)));
      const path = () => { g.beginPath(); for (let i = G.from; i < G.to; i++) i > G.from ? g.lineTo(G.X(i), G.Y(val(b[i]))) : g.moveTo(G.X(i), G.Y(val(b[i]))); }, close = () => { g.lineTo(G.X(G.to - 1), yB); g.lineTo(G.X(G.from), yB); g.closePath(); g.fill(); };
      g.lineWidth = 2; g.lineJoin = 'round';
      if (type === 'baseline') {
        for (const [y1, y2, c] of [[0, yB, upC], [yB, G.priceH, dnC]]) { if (y2 <= y1) continue; g.save(); g.beginPath(); g.rect(G.axisL, y1, right - G.axisL, y2 - y1); g.clip(); g.fillStyle = g.strokeStyle = c; g.globalAlpha = 0.14; path(); close(); g.globalAlpha = 1; path(); g.stroke(); g.restore(); }
        g.strokeStyle = C('--mu'); g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(G.axisL, yB); g.lineTo(right, yB); g.stroke(); g.setLineDash([]);
      } else {
        if (type === 'area') { const gr = g.createLinearGradient(0, G.top, 0, G.priceH); gr.addColorStop(0, `color-mix(in srgb, ${col} 32%, transparent)`); gr.addColorStop(1, `color-mix(in srgb, ${col} 2%, transparent)`); g.fillStyle = gr; path(); close(); }
        g.strokeStyle = col; path(); g.stroke();
      }
      g.lineWidth = 1; g.lineJoin = 'miter'; return;
    }
    const bw = Math.max(1, G.bw * 0.66);
    for (let i = G.from; i < G.to; i++) {
      const x = b[i], hollow = type === 'hollow', up = hollow ? x.c >= (b[i - 1]?.c ?? x.o) : x.c >= x.o, col = up ? upC : dnC, X = G.X(i), last = open && i === b.length - 1;
      g.globalAlpha = (ses[i] ? 0.55 : 1) * (last ? 0.75 : 1) * (this.ohlc && !(x.v > 0) && !last ? 0.45 : 1) * (type === 'volume' ? 0.25 + 0.75 * Math.sqrt(x.v / vmax) : 1); g.lineWidth = 1;
      if (type === 'bars') { g.strokeStyle = col; g.lineWidth = Math.max(1, Math.min(3, G.bw * 0.18)); g.beginPath(); g.moveTo(X, G.Y(x.h)); g.lineTo(X, G.Y(x.l)); g.moveTo(X - bw / 2, G.Y(x.o)); g.lineTo(X, G.Y(x.o)); g.moveTo(X, G.Y(x.c)); g.lineTo(X + bw / 2, G.Y(x.c)); g.stroke(); continue; }
      const y1 = G.Y(Math.max(x.o, x.c)), y2 = G.Y(Math.min(x.o, x.c)), hh = Math.max(1, y2 - y1), edge = up ? L.edgeUp : L.edgeDown;
      g.strokeStyle = (up ? L.wickUp : L.wickDown) || col; g.beginPath(); g.moveTo(X, G.Y(x.h)); g.lineTo(X, y1); g.moveTo(X, y2); g.lineTo(X, G.Y(x.l)); g.stroke();
      if (hollow && x.c >= x.o) { g.strokeStyle = edge || col; g.lineWidth = 1.3; if (bw > 3) g.strokeRect(X - bw / 2 + 0.5, y1, bw - 1, hh); else { g.fillStyle = edge || col; g.fillRect(X - bw / 2, y1, bw, 1); g.fillRect(X - bw / 2, y2 - 1, bw, 1); } continue; }
      g.fillStyle = col; g.fillRect(X - bw / 2, y1, bw, hh); if (edge && bw > 3) { g.strokeStyle = edge; g.strokeRect(X - bw / 2 + 0.5, y1, bw - 1, hh); }
      if (last && bw > 5) { g.strokeStyle = col; g.setLineDash([2, 2]); g.strokeRect(X - bw / 2 - 1.5, y1 - 1.5, bw + 3, hh + 3); g.setLineDash([]); }
    }
    g.globalAlpha = 1; g.lineWidth = 1;
  }
  /** Renko bricks, or columns of X and O. */
  bricks(g, G, C, { upC, dnC }) {
    const L = this.cfg.look, b = this.bars, q = this.brick.L; g.save();
    if (L.type === 'range') { for (let i = G.from; i < G.to; i++) { const x = b[i], X = G.X(i), w = Math.max(1, G.bw * 0.7), y = Math.min(G.Y(x.o), G.Y(x.c)), h = Math.max(1, Math.abs(G.Y(x.o) - G.Y(x.c))); g.strokeStyle = g.fillStyle = x.up ? upC : dnC; g.lineWidth = 1; g.beginPath(); g.moveTo(X, G.Y(x.h)); g.lineTo(X, G.Y(x.l)); g.stroke(); g.globalAlpha = x.open ? 0.5 : 1; if (x.up && w > 3) { g.fillStyle = L.bg || C('--card'); g.fillRect(X - w / 2, y, w, h); g.strokeRect(X - w / 2 + 0.5, y + 0.5, w - 1, Math.max(1, h - 1)); } else g.fillRect(X - w / 2, y, w, h); g.globalAlpha = 1; } g.restore(); return; }
    if (L.type === 'renko') for (let i = G.from; i < G.to; i++) { const x = b[i], y1 = G.Y(x.h), y2 = G.Y(x.l), w = Math.max(1, G.bw * 0.92); g.fillStyle = g.strokeStyle = x.up ? upC : dnC; g.globalAlpha = x.up ? 0.35 : 0.95; g.fillRect(G.X(i) - w / 2, y1, w, Math.max(1, y2 - y1)); g.globalAlpha = 1; if (w > 3) g.strokeRect(G.X(i) - w / 2 + 0.5, y1 + 0.5, w - 1, Math.max(1, y2 - y1 - 1)); }
    else for (let i = G.from; i < G.to; i++) {
      const x = b[i], X = G.X(i), px = Math.abs(G.Y(q.at(x.lo)) - G.Y(q.at(x.lo + 1))), r = Math.min(G.bw * 0.42, px * 0.42), col = x.up ? upC : dnC; g.strokeStyle = col; g.lineWidth = Math.max(1, Math.min(2.2, r * 0.3));
      if (r < 2) { g.lineWidth = Math.max(1, G.bw * 0.5); g.beginPath(); g.moveTo(X, G.Y(q.at(x.hi)) - px / 2); g.lineTo(X, G.Y(q.at(x.lo)) + px / 2); g.stroke(); }
      else for (let k = x.lo; k <= x.hi; k++) { const y = G.Y(q.at(k)), m = x.marks.find(z => z.k === k); if (y < G.top - px || y > G.priceH + px) continue; if (m && r >= 5) { g.fillStyle = C('--tx'); g.font = `700 ${Math.min(14, r * 2)}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(T.MONTH_MARK[m.m], X, y + Math.min(14, r * 2) * 0.36); continue; } g.beginPath(); if (x.up) { g.moveTo(X - r, y - r); g.lineTo(X + r, y + r); g.moveTo(X + r, y - r); g.lineTo(X - r, y + r); } else g.arc(X, y, r, 0, 7); g.stroke(); }
      if (L.sig && x.sig != null && G.bw >= 5) { g.fillStyle = col; g.font = `700 ${fontPx(10)}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(x.up ? 'Buy' : 'Sell', X, x.up ? G.Y(q.at(x.hi)) - px / 2 - 5 : G.Y(q.at(x.lo)) + px / 2 + 13); }
    }
    g.restore(); g.lineWidth = 1;
  }
  pt(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  /** The time and price under the pointer; with the magnet on, the nearest open, high, low or close of that bar. */
  spot(m, G) {
    // A Fibonacci tool always goes to the high or low of the bar when it is near one; the magnet does it for every tool.
    const s = G.S(m.x), i = this.indexAt(s), x = this.bars[i], p = G.P(Math.max(G.top, Math.min(G.priceH, m.y))), fib = SH.isFib(this.temp?.type || this.edit?.d.type || this.tool()), q = (fib || this.page.magnet()) && s < this.total ? SH.snap(x, p, { y: G.Y }, this.finger ? 24 : 12, fib ? [x.h, x.l] : null) : p;
    return { t: q !== p && this.finger ? this.bars[i].t : this.tOfSlot(s), p: q };
  }
  // ---------- MB-02: the magnifier. While a finger places or moves a point, what is under it shows enlarged in the far corner. ----------
  loupe(g, G, C, ptext) {
    const m = this.look; if (!m) return; const cv = this.cv, k = cv.width / cv.clientWidth, r = LOUPE, half = r / ZOOM, right = G.w - G.axis, cx = m.x > (G.axisL + right) / 2 ? G.axisL + r + 6 : right - r - 6, cy = r + 6, at = this.spot(m, G), S = this.scale(G);
    const y = Math.max(G.top, Math.min(G.priceH, m.y)), px = Math.max(G.axisL, Math.min(right, m.x)); g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); g.fillStyle = this.cfg.look.bg || C('--card'); g.fillRect(cx - r, cy - r, r * 2, r * 2);
    g.drawImage(cv, (px - half) * k, (y - half) * k, half * 2 * k, half * 2 * k, cx - r, cy - r, r * 2, r * 2);
    const X = cx + (S.x(at.t) - px) * ZOOM, Y = cy + (S.y(at.p) - y) * ZOOM; g.strokeStyle = C('--ac'); g.lineWidth = 1; g.beginPath(); g.moveTo(X, cy - r); g.lineTo(X, cy + r); g.moveTo(cx - r, Y); g.lineTo(cx + r, Y); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(X, Y, 5, 0, 7); g.stroke(); g.restore();
    g.strokeStyle = C('--ac'); g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    const b = this.bars[this.indexAt(G.S(m.x))], hit = b && [['O', b.o], ['H', b.h], ['L', b.l], ['C', b.c]].find(x => x[1] === at.p), text = `${hit ? hit[0] + ' ' : ''}${ptext(at.p)}`; g.font = `${fontPx(12)}px Inter, system-ui, sans-serif`; g.textAlign = 'center';
    const w = g.measureText(text).width + 14; g.fillStyle = C('--tx'); g.fillRect(cx - w / 2, cy + r + 4, w, 20); g.fillStyle = C('--card'); g.fillText(text, cx, cy + r + 18);
  }
  /** The finger let go: the point goes where the magnifier showed it. */
  land(m) { const a = this.aim, G = this.geom(), at = this.spot(m, G); this.aim = this.look = null; if (a === 'point') this.point(at); else this.put(a, at); this.draw(); }
  put(tool, at) {
    if (tool === 'trade') { this.page.done(); this.onPrice?.(at.p); return; }
    if (tool === 'hline' || tool === 'vline') return this.add({ type: tool, a: at });
    if (tool === 'text') P.ask({ title: 'Text note', label: 'Your note', max: 120, ok: 'Add the note' }, H).then(txt => (txt ? this.add({ type: 'text', a: at, txt }) : this.page.done()));
  }
  add(d) { const st = this.page.style, n = { id: K.uid(), ...d, ...(st.col ? { col: st.col } : {}), ...(st.w ? { w: st.w } : {}), ...(SH.isFib(d.type) && SH.cleanLevels(st[d.type]) ? { lv: SH.cleanLevels(st[d.type]) } : {}) }; delete n.follow; delete n.step; if (this.drawings.length >= CS.MAX_DRAWINGS) return this.say(`Up to ${CS.MAX_DRAWINGS} drawings per symbol. Erase one first.`); this.store.set([...this.drawings, n]); this.temp = null; this.page.done(); this.pick(n.id); }
  change(id, f) { const l = this.drawings, d = l.find(x => x.id === id); if (d) this.store.set(l.map(x => (x === d ? f(d) : x))); }
  down(e) {
    this.page.focus(this.i);
    if (!this.bars.length || e.button > 0) return;
    const m = this.pt(e), G = this.geom(), tool = this.tool(), touch = e.pointerType === 'touch', px = touch ? 14 : 6; this.kb = null; this.finger = touch;
    if (touch) { this.touches.set(e.pointerId, m); if (this.touches.size === 2) { clearTimeout(this.lp); this.orders.cancel(); this.drag = this.edit = this.moving = this.aim = this.look = null; if (!this.temp?.follow) this.temp = null; const [a, b] = [...this.touches.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; return; } }
    if (m.x > G.w - G.axis && m.y < G.priceH && tool === 'none') { this.axisDrag = { y: m.y, r: [G.lo, G.hi] }; this.cv.setPointerCapture(e.pointerId); return; }
    if (m.y > G.priceH && tool !== 'none') return;
    if (touch && tool === 'none') { clearTimeout(this.lp); this.lpAt = m; this.lp = setTimeout(() => { this.drag = this.edit = null; this.cross = true; this.mouse = m; this.cv.setPointerCapture(e.pointerId); this.draw(); }, 420); }
    if (tool === 'alert') { this.alertAt(e); return; }
    // ALERT-04: grab an alert line and drag it to a new price; the box then asks before it is saved.
    if (tool === 'none') {
      const S = this.scale(G), hit = m.y < G.priceH ? SH.under(this.drawings, m.x, m.y, S, { sel: this.sel, px, grip: touch ? 24 : 0 }) : null;
      if (hit?.k) clearTimeout(this.lp); // a point held still is being moved, not asked for an alert
      if (hit) { this.pick(hit.d.id); if (!hit.d.lock) { this.edit = { d: hit.d, k: hit.k, m, cur: hit.d }; this.cv.setPointerCapture(e.pointerId); } return; }
      const own = this.cfg.ov.ord && m.y < G.priceH && !this.orders.drag && this.orders.hit(m, G, touch ? 10 : 5); // E-19: a working order's line
      if (own) { clearTimeout(this.lp); this.orders.start(own, m); this.cv.setPointerCapture(e.pointerId); this.cv.style.cursor = own.fixed ? 'pointer' : 'ns-resize'; return; }
      const grab = m.y < G.priceH && CS.nearAlert(this.alerts, m.y, G.Y, px);
      if (grab) { this.moving = { id: grab.id, alert: grab, from: m.y, price: grab.price, drag: true }; this.cv.setPointerCapture(e.pointerId); this.cv.style.cursor = 'ns-resize'; return; }
      if (this.sel) this.pick(null);
      this.drag = { x: m.x, y: m.y, end: this.view.end, yr: this.yr && [...this.yr] }; if (!touch) this.cv.setPointerCapture(e.pointerId); this.cv.style.cursor = 'grabbing'; return;
    }
    const at = this.spot(m, G);
    if (touch && (['trade', 'hline', 'vline', 'text'].includes(tool) || this.temp?.follow)) { this.cv.setPointerCapture(e.pointerId); this.aim = this.temp?.follow ? 'point' : tool; this.look = m; if (this.aim === 'point') this.temp[this.temp.step] = at; this.draw(); return; }
    if (tool === 'erase') { const h = SH.under(this.drawings, m.x, m.y, this.scale(G), { px }); if (h) { if (h.d.lock) this.say('This drawing is locked. Pick it with the pointer and unlock it first.'); else { this.store.set(this.drawings.filter(d => d !== h.d)); this.draw(); } } return; }
    if (['trade', 'hline', 'vline', 'text'].includes(tool)) { e.preventDefault(); return this.put(tool, at); }
    this.cv.setPointerCapture(e.pointerId);
    if (this.temp?.follow) { this.point(at); return; } // the next point of a drawing made by separate taps
    this.temp = { type: tool, a: at, b: at, step: 'b' }; this.placed = m; if (touch) { this.look = m; this.draw(); }
  }
  /** One more point of the drawing in progress. */
  point(at) { const t = this.temp; if (t.step === 'b') { if (t.a.t === t.b.t && Math.abs(t.a.p - at.p) < 1e-9) return; t.b = at; if (SH.TOOLS[t.type][1] < 3) return this.add(t); t.step = 'c'; t.c = at; t.follow = true; } else { t.c = at; this.add(t); } }
  move(e) {
    const m = this.pt(e), touch = e.pointerType === 'touch', G = this.bars.length ? this.geom() : null; if (!G) return;
    if (touch && this.touches.has(e.pointerId)) this.touches.set(e.pointerId, m);
    if (this.pinch && this.touches.size === 2) { const [a, b] = [...this.touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (Math.abs(d - this.pinch.d) > 2) { this.zoom(this.pinch.d / Math.max(10, d), (a.x + b.x) / 2, G); this.pinch.d = d; } return; }
    if (this.lpAt && Math.hypot(m.x - this.lpAt.x, m.y - this.lpAt.y) > 8) { clearTimeout(this.lp); this.lpAt = null; }
    if (this.axisDrag) { const f = Math.exp((m.y - this.axisDrag.y) / 160), [a, z] = this.axisDrag.r, c = (a + z) / 2; this.yr = [c - (c - a) * f, c + (z - c) * f]; this.draw(); return; }
    if (!touch || this.cross) { this.mouse = m; this.onCross?.(this.bars[G.I(m.x)]?.t ?? null); }
    if (touch && (this.aim || this.temp || this.edit?.k)) this.look = m;
    if (this.aim) { if (this.aim === 'point') this.temp[this.temp.step] = this.spot(m, G); this.draw(); return; }
    if (this.orders.drag && !this.orders.drag.wait) { this.orders.move(m, G); this.draw(); return; }
    if (this.moving?.drag) { if (Math.abs(m.y - this.moving.from) > 3) { this.moving.moved = true; this.moving.price = CS.alertPrice(G.P(Math.max(G.top, Math.min(G.priceH - 1, m.y)))); } this.draw(); return; }
    if (this.edit) { const E = this.edit; if (!E.on && Math.hypot(m.x - E.m.x, m.y - E.m.y) < 4) return; E.on = true; E.cur = E.k && E.d.type !== 'hline' && E.d.type !== 'vline' ? { ...E.d, [E.k]: this.spot(m, G) } : SH.moved(E.d, E.k, m.x - E.m.x, m.y - E.m.y, this.scale(G)); if (E.d.type === 'hline' && this.page.magnet()) E.cur.a = { t: E.cur.a.t, p: this.spot(m, G).p }; this.draw(); return; }
    if (!touch && !this.drag && !this.temp && this.tool() === 'none') { const S = this.scale(G), h = m.y < G.priceH && SH.under(this.drawings, m.x, m.y, S, { sel: this.sel }); this.cv.style.cursor = m.x > G.w - G.axis ? 'ns-resize' : h ? (h.k ? 'crosshair' : 'move') : this.cfg.ov.ord && m.y < G.priceH && this.orders.hit(m, G, 5) || CS.nearAlert(this.alerts, m.y, G.Y, 6) ? 'ns-resize' : 'grab'; }
    if (this.drag) { this.view.end = this.drag.end - (m.x - this.drag.x) / G.bw; if (this.drag.yr) { const d = (m.y - this.drag.y) / (G.priceH - G.top) * (G.hi - G.lo); this.yr = this.drag.yr.map(v => v + d); } this.bound(); this.onRange?.(); }
    else if (this.temp) this.temp[this.temp.step] = this.spot(m, G);
    this.draw();
  }
  up(e) {
    clearTimeout(this.lp); this.lpAt = null; const m = this.pt(e); this.touches.delete(e.pointerId);
    if (this.pinch) { if (!this.touches.size) this.pinch = null; return; }
    if (this.aim) return this.land(m);
    this.look = null;
    if (this.axisDrag) { this.axisDrag = null; return; }
    // The crosshair stays after a long press, with the alert offered at that price.
    if (this.cross) { this.cross = false; this.lastAlert = 0; this.alertAt(e, m); this.draw(); return; }
    if (this.orders.drag && !this.orders.drag.wait) { this.cursor(); this.orders.end(); this.draw(); return; }
    if (this.moving?.drag) { const mv = this.moving; mv.drag = false; this.cursor(); if (mv.moved) this.onAlert?.(mv.price, mv.alert, { moveTo: mv.price }); else this.moving = null; this.draw(); return; }
    if (this.edit) { const E = this.edit; this.edit = null; if (E.on) this.change(E.d.id, () => E.cur); this.draw(); return; }
    if (this.drag) { if (e.pointerType === 'touch' && Math.hypot(m.x - this.drag.x, m.y - this.drag.y) < 6) this.mouse = this.mouse ? null : m; this.drag = null; this.cursor(); this.draw(); }
    // Drawn in one drag, or by separate clicks: a click without moving waits for the next point.
    if (this.temp && !this.temp.follow) { if (Math.hypot(m.x - this.placed.x, m.y - this.placed.y) < 5) this.temp.follow = true; else this.point(this.spot(m, this.geom())); this.draw(); }
  }
  key(e) {
    if (!this.bars.length || e.ctrlKey || e.metaKey || e.altKey) return; const b = this.bars, K0 = e.key, G = this.geom(); let did = true;
    if (/^Arrow(Left|Right)$/.test(K0)) { const d = K0 === 'ArrowRight' ? 1 : -1; if (e.shiftKey) this.pan(d * Math.max(1, this.view.n / 10)); else { this.kb = Math.max(0, Math.min(b.length - 1, this.kb == null ? Math.min(G.to, b.length) - 1 : this.kb + d)); const s = this.slot(this.kb); if (s < this.view.end - this.view.n + 1) this.view.end = s + this.view.n - 1; if (s > this.view.end - 1) this.view.end = s + 1; this.bound(); this.onCross?.(b[this.kb].t); } }
    else if (K0 === '+' || K0 === '=' || K0 === '-') this.zoom(K0 === '-' ? 1.2 : 0.83, G.X(this.kb ?? G.to - 1), G);
    else if (K0 === 'Home') { this.kb = 0; this.view.end = this.view.n; this.bound(); } else if (K0 === 'End') { this.kb = b.length - 1; this.view.end = this.total + this.margin(); }
    else if (K0 === '0') { this.yr = null; } else if (K0 === 'Escape' && this.sel) this.pick(null);
    else if ((K0 === 'Delete' || K0 === 'Backspace') && this.sel) { const d = this.drawings.find(x => x.id === this.sel); if (d?.lock) this.say('This drawing is locked. Unlock it first.'); else { this.store.set(this.drawings.filter(x => x !== d)); this.pick(null); } }
    else if (K0.toLowerCase() === 'a') this.onAlert?.(CS.alertPrice(b[this.kb ?? b.length - 1].c), null); else did = false;
    if (did) { e.preventDefault(); e.stopPropagation(); H.$('.ohlc', this.el).setAttribute('aria-live', 'polite'); this.draw(); }
  }
  // ---------- the selected drawing and its small toolbar ----------
  pick(id) { if (this.sel === id) return; this.sel = id; this.edit = null; this.tbar = null; this.cursor(); this.draw(); }
  bar() {
    const el = H.$('.cdraw', this.el), d = this.sel && this.drawings.find(x => x.id === this.sel), touch = COARSE.matches; el.classList.toggle('away', !!(this.look || this.edit?.on));
    if (!d && touch && this.tool() !== 'none' && this.page.active() === this.i) return this.placing(el);
    if (!d) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; this.tbar = null; } if (this.sel) this.sel = null; return; }
    const key = JSON.stringify([d.id, d.col, d.w, d.dash, d.lock, d.only, d.lv, touch && [this.store.steps?.canUndo, this.store.steps?.canRedo]]); if (this.tbar === key) return; const had = el.contains(document.activeElement) ? document.activeElement.dataset.a : null; this.tbar = key; el.hidden = false;
    const b = (a, label, text, on) => `<button type="button" class="ghost small${on ? ' on' : ''}" data-a="${a}" title="${label}" aria-label="${label}"${on == null ? '' : ` aria-pressed="${on}"`}>${text}</button>`;
    el.innerHTML = `${touch ? this.undoHtml() : ''}<label class="cdcol" title="Color"><input type="color" data-c value="${d.col || '#2563eb'}" aria-label="Color"></label><select data-w aria-label="Width" title="Width">${SH.WIDTHS.map(w => `<option value="${w}"${(d.w || 2) === w ? ' selected' : ''}>${w} px</option>`).join('')}</select>${b('dash', 'Dashed', '┄', !!d.dash)}${b('lock', d.lock ? 'Unlock' : 'Lock', d.lock ? '🔒' : '🔓', !!d.lock)}${b('only', `Show only on ${this.info.label}. Off: on every timeframe`, `Only ${this.info.label}`, !!d.only)}${b('dup', 'Duplicate', '⧉')}${SH.alertOf(d, d.a.p) ? b('alert', 'Alert me when the price gets here', '🔔') : ''}${SH.isFib(d.type) ? b('lv', 'Levels: change them, or set an alert on one', '% Levels') : ''}${d.type === 'text' ? b('txt', 'Edit the text', '✎') : ''}${b('del', 'Delete', '🗑')}`;
    const set = f => this.change(d.id, f), flip = k => set(x => { const y = { ...x }; if (y[k]) delete y[k]; else y[k] = true; return y; }), style = o => { Object.assign(this.page.style, o); keep('qp_drawstyle', this.page.style); };
    H.$('[data-c]', el).onchange = e => { style({ col: e.target.value }); set(x => ({ ...x, col: e.target.value })); }; H.$('[data-w]', el).onchange = e => { style({ w: +e.target.value }); set(x => ({ ...x, w: +e.target.value })); };
    const act = { undo: () => this.page.press('undo'), redo: () => this.page.press('redo'), dash: () => flip('dash'), lock: () => flip('lock'), only: () => flip('only'), del: () => { if (d.lock) return this.say('This drawing is locked. Unlock it first.'); this.store.set(this.drawings.filter(x => x.id !== d.id)); this.pick(null); }, dup: () => { const G = this.geom(), n = { ...SH.moved(d, null, 24, 24, this.scale(G)), id: K.uid() }; delete n.lock; this.store.set([...this.drawings, n]); this.pick(n.id); }, lv: () => P.levels({ d, fmt, last: this.real.at(-1).c, onAlert: p => this.onAlert?.(CS.alertPrice(p), null, {}) }, H).then(r => { if (!r) return; if (r.keep) style({ [d.type]: r.lv }); set(x => { const y = { ...x, lv: r.lv }; if (!r.lv) delete y.lv; return y; }); }), alert: () => { const G = this.geom(), z = this.real.at(-1).c, a = SH.alertOf(d, this.mouse ? G.P(this.mouse.y) : z); this.onAlert?.(CS.alertPrice(a.price ?? z), null, a.line ? { line: a.line } : {}); }, txt: () => P.ask({ title: 'Text note', label: 'Your note', max: 120, value: d.txt, ok: 'Save' }, H).then(t => t && set(x => ({ ...x, txt: t }))) };
    H.$$('[data-a]', el).forEach(x => (x.onclick = act[x.dataset.a])); if (had) H.$(`[data-a="${had}"]`, el)?.focus();
  }
  undoHtml() { const s = this.store?.steps, b = (a, t, x, on) => `<button type="button" class="ghost small" data-a="${a}" aria-label="${t}" title="${t}"${on ? '' : ' disabled'}>${x}</button>`; return b('undo', 'Undo', '↶', s?.canUndo) + b('redo', 'Redo', '↷', s?.canRedo); }
  /** On a touch screen, while a drawing tool is on: what to do next, undo, the magnet and a way out, under the thumb. */
  placing(el) {
    const t = this.tool(), n = SH.TOOLS[t]?.[1], say = t === 'erase' ? 'Tap a drawing to erase it' : t === 'alert' ? 'Tap the price for your alert' : t === 'trade' ? 'Tap the price for your order' : this.temp?.step === 'c' ? (t === 'fibx' ? 'Now tap where the pullback ended' : 'Now tap the width') : this.temp?.follow ? 'Now tap the second point' : n > 1 ? 'Drag, or tap the first point' : 'Hold and slide to the place, then let go', mag = this.page.magnet();
    const key = JSON.stringify([t, say, mag, this.store?.steps?.canUndo, this.store?.steps?.canRedo]); if (this.tbar === key) return; this.tbar = key; el.hidden = false;
    el.innerHTML = `<span class="cdsay" role="status">${say}</span>${this.undoHtml()}<button type="button" class="ghost small${mag ? ' on' : ''}" data-a="magnet" aria-pressed="${mag}" title="Snap to the candles" aria-label="Snap to the candles">🧲</button><button type="button" class="ghost small" data-a="stop">Cancel</button>`;
    const act = { undo: () => this.page.press('undo'), redo: () => this.page.press('redo'), magnet: () => this.page.press('magnet'), stop: () => this.page.stop() }; H.$$('[data-a]', el).forEach(x => (x.onclick = act[x.dataset.a]));
  }
  // The dashed part of a trend-line alert, under the pointer.
  onRay(a, m, G) { const t = this.bars[G.I(m.x)]?.t, v = t >= a.line.a.t ? lineAt(a.line, t, this.sym) : null; return v != null && Math.abs(G.Y(v) - m.y) <= 8; }
}
/** Shades the bars for which on(i) is true, each run of bars as one piece (separate pieces show seams). */
function shade(g, G, on) { for (let i = G.from; i < G.to; i++) { if (!on(i)) continue; const x = G.X(i) - G.bw / 2; while (i + 1 < G.to && on(i + 1)) i++; g.fillRect(x, G.top, G.X(i) + G.bw / 2 - x, G.priceH - G.top); } }
const inkOn = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 140 ? '#334155' : '#cbd5e1'; };
// Co-pilot and automatic layers: shaded zones, dashed trendlines, pattern outlines with their name
// and neckline, option open-interest strikes and short-volume spike days. Points are by date.
function drawAi(g, G, bars, L, C) {
  if (!L || !bars.length) return;
  const X = t => G.X(idx(bars, t)), right = G.w - G.axis, tone = bias => (bias === 'bull' ? '#16a34a' : bias === 'bear' ? '#dc2626' : '#7c3aed');
  g.save(); g.font = `${fontPx(11)}px system-ui, sans-serif`;
  for (const z of L.zones || []) {
    const y1 = G.Y(z.hi), y2 = G.Y(z.lo), x = Math.max(G.axisL, X(z.from));
    g.fillStyle = z.kind === 'support' ? 'rgba(22,163,74,.10)' : 'rgba(220,38,38,.10)'; g.fillRect(x, y1, right - x, Math.max(2, y2 - y1));
    g.fillStyle = z.kind === 'support' ? '#15803d' : '#b91c1c'; g.textAlign = 'right'; g.fillText(z.score != null ? `${z.kind === 'support' ? 'Support' : 'Resistance'} ${z.score}` : `${z.kind} ×${z.touches}`, right - 4, y1 - 3);
  }
  g.setLineDash([6, 4]); g.lineWidth = 1.4;
  for (const l of L.trendlines || []) { g.strokeStyle = l.kind === 'support' ? '#15803d' : '#b91c1c'; g.beginPath(); g.moveTo(X(l.a.t), G.Y(l.a.p)); g.lineTo(X(l.b.t), G.Y(l.b.p)); g.stroke(); }
  g.setLineDash([]);
  for (const p of L.patterns || []) {
    const col = tone(p.bias); g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    p.points.forEach((q, k) => (k ? g.lineTo(X(q.t), G.Y(q.p)) : g.moveTo(X(q.t), G.Y(q.p)))); g.stroke();
    if (p.neckline) { g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(X(p.from), G.Y(p.neckline)); g.lineTo(Math.min(right, X(p.to) + 30), G.Y(p.neckline)); g.stroke(); g.setLineDash([]); }
    const top = p.points.reduce((a, q) => (q.p > a.p ? q : a), p.points[0]);
    g.fillStyle = col; g.textAlign = 'center'; g.fillText(p.name + (p.fit ? ` ${p.fit}%` : '') + (p.shortSpikes?.length ? ' · short spike' : ''), X(top.t), G.Y(top.p) - 8);
  }
  const oi = L.options; if (oi) for (const [list, col, name] of [[oi.calls || [], '#0891b2', 'Call OI'], [oi.puts || [], '#ea580c', 'Put OI']]) for (const x of list) {
    const y = G.Y(x.strike); if (y < G.top || y > G.priceH) continue; g.strokeStyle = col; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(G.axisL, y); g.lineTo(right, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = col; g.textAlign = 'left'; g.fillText(`${name} ${x.strike} (${x.oi.toLocaleString()})`, G.axisL + 4, y - 3);
  }
  for (const s of L.short?.spikes || []) { const x = X(Date.parse(s.day)); g.fillStyle = '#7c3aed'; g.fillRect(x - 2, G.Y(bars[idx(bars, Date.parse(s.day))].l) + 8, 4, 8); }
  g.restore();
}
function drawOiLines(g, G, lines, C) {
  if (!lines.length) return;
  const right = G.w - G.axis; g.save(); g.font = `${fontPx(11)}px system-ui, sans-serif`; g.lineWidth = 1.2; g.setLineDash([6, 4]);
  for (const l of lines) {
    const y = G.Y(l.price); if (y < G.top || y > G.priceH) continue;
    g.strokeStyle = l.color; g.beginPath(); g.moveTo(G.axisL, y); g.lineTo(right, y); g.stroke();
    g.fillStyle = l.color; g.textAlign = 'right'; g.fillText(`${l.label} ${fmt(l.price)}`, right - 4, y - 3);
  }
  g.setLineDash([]); g.restore();
}
const idx = (bars, t) => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].t < t) lo = m + 1; else hi = m; } return lo; };
function drawAlert(g, G, a) {
  const y = G.Y(a.price); if (y < 0 || y > G.priceH) return;
  g.save(); g.strokeStyle = '#d97706'; g.fillStyle = '#d97706'; g.lineWidth = 1.2; g.setLineDash([6, 4]);
  g.beginPath(); g.moveTo(G.axisL, y); g.lineTo(G.w - G.axis, y); g.stroke(); g.setLineDash([]);
  g.textAlign = 'right'; g.fillText(`🔔 ${a.op} ${fmt(a.price)}`, G.w - G.axis - 4, y - 4); g.restore();
}
// The line a trend alert watches, from its first point to the newest bar (public/trendline.js: the server's own math).
function drawTrendAlert(g, G, a, bars, sym) {
  g.save(); g.beginPath(); g.rect(G.axisL, 0, G.w - G.axis - G.axisL, G.priceH); g.clip(); g.strokeStyle = '#d97706'; g.fillStyle = '#d97706'; g.lineWidth = 1.4; g.setLineDash([6, 4]); g.beginPath(); let end = null;
  for (let i = Math.max(G.from, idx(bars, a.line.a.t)); i < G.to; i++) { const v = lineAt(a.line, bars[i].t, sym); if (v == null) break; const x = G.X(i), y = G.Y(v); end ? g.lineTo(x, y) : g.moveTo(x, y); end = { x, y }; }
  g.stroke(); if (end) { g.textAlign = 'right'; g.fillText(`🔔 ${a.op} line`, end.x - 2, Math.max(12, Math.min(G.priceH - 4, end.y - 6))); } g.restore();
}
function line(g, G, s, color, w = 1.3) {
  g.strokeStyle = color; g.lineWidth = w; g.beginPath(); let on = false;
  for (let i = G.from; i < G.to; i++) { const v = s[i]; if (v == null) { on = false; continue; } on ? g.lineTo(G.X(i), G.Y(v)) : g.moveTo(G.X(i), G.Y(v)); on = true; }
  g.stroke(); g.lineWidth = 1;
}
function studyPane(g, G, y0, r, C, { col = null, w = 1.3, at = -1, muted = C('--mu'), F = () => {} } = {}) {
  let lo = Infinity, hi = -Infinity; for (const l of r.lines) for (let i = G.from; i < G.to; i++) { const v = l.values[i]; if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  if (r.def.range) [lo, hi] = r.def.range; if (!(hi > lo)) { hi = (isFinite(hi) ? hi : 0) + 1; lo = (isFinite(lo) ? lo : 0) - 1; }
  if (r.lines.some(l => l.hist) && !r.def.range) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const Y = v => y0 + 6 + (1 - (v - lo) / (hi - lo)) * (G.sub - 12), GG = { ...G, Y }, PAL = [C('--ac'), '#f59e0b', '#0ea5e9', '#e11d48'], color = col || (j => PAL[j % PAL.length]), right = G.w - G.axis, fits = G.sub > 40;
  g.strokeStyle = C('--bd'); g.beginPath(); g.moveTo(0, y0); g.lineTo(G.w, y0); g.stroke(); F(10);
  g.setLineDash([3, 3]); for (const l of r.levels || []) if (l >= lo && l <= hi) { g.beginPath(); g.moveTo(G.axisL, Y(l)); g.lineTo(right, Y(l)); g.stroke(); if (fits) { g.fillStyle = muted; g.textAlign = 'left'; g.fillText(String(+(+l).toFixed(2)), right + 6, Y(l) + 4); } } g.setLineDash([]);
  g.save(); g.beginPath(); g.rect(G.axisL, y0, right - G.axisL, G.sub); g.clip();
  r.lines.forEach((l, k) => {
    // The histogram is strong while momentum grows and pale while it fades.
    if (l.hist) { const z = Y(Math.max(lo, 0)); for (let i = G.from; i < G.to; i++) { const v = l.values[i]; if (v == null) continue; const was = l.values[i - 1]; g.fillStyle = v >= 0 ? C('--gr') : C('--rd'); g.globalAlpha = l.pace && was != null ? (Math.abs(v) >= Math.abs(was) && Math.sign(v) === Math.sign(was || v) ? 0.75 : 0.32) : 0.45; g.fillRect(G.X(i) - G.bw * 0.3, Math.min(z, Y(v)), G.bw * 0.6, Math.abs(Y(v) - z)); } g.globalAlpha = 1; }
    else line(g, GG, l.values, color(k), w || 1.3);
  });
  for (const m of r.marks || []) {
    if (m.i < G.from || m.i >= G.to || m.y == null) continue; const X = G.X(m.i), y = Y(m.y); g.fillStyle = g.strokeStyle = m.up ? C('--gr') : C('--rd');
    if (m.div) { g.lineWidth = 1.6; g.beginPath(); g.moveTo(G.X(m.j), Y(m.y0)); g.lineTo(X, y); g.stroke(); g.textAlign = 'center'; if (fits) g.fillText(m.up ? 'Bull' : 'Bear', X, m.up ? y + 13 : y - 6); }
    else { const s = m.up ? 1 : -1; g.beginPath(); if (m.zero) g.arc(X, y, 2.4, 0, 7); else { g.moveTo(X, y - 5 * s); g.lineTo(X - 3.5, y + 2 * s); g.lineTo(X + 3.5, y + 2 * s); } g.fill(); }
  }
  g.restore();
  const i = at >= 0 ? at : G.to - 1; g.textAlign = 'left'; let x = G.axisL + 4;
  r.lines.forEach((l, k) => { const v = l.values[i], s = `${l.name}${v != null ? ' ' + fmt(v) : ''}`; g.fillStyle = l.hist ? muted : color(k); g.fillRect(x, y0 + 5, 7, 7); g.fillStyle = muted; g.fillText(s, x + 10, y0 + 13); x += g.measureText(s).width + 22; }); F();
}
const fmt = p => (Math.abs(p) >= 1000 ? p.toFixed(0) : Math.abs(p) >= 10 ? p.toFixed(2) : p.toFixed(4));
const compact = v => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v ? (+v).toFixed(v % 1 ? 2 : 0) : '0');
const tlabel = (t, tf, full) => { const d = new Date(t); return DAYISH.includes(tf) ? d.toISOString().slice(full ? 0 : 2, 10) : (full ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ` : '') + d.toTimeString().slice(0, 5); };
