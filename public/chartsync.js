// CHART-01 (registry T-04, T-05): what the chart panes share and how drawings are kept.
//  - Links between the panes of a 2- or 4-chart layout: the symbol (one symbol in every pane), the
//    timeframe (one for all, or each pane its own) and the crosshair (the time under the pointer
//    is marked in every pane, at the bar that holds it, whatever the pane's timeframe).
//  - Drawings saved to the account, per symbol and timeframe, so they follow the user to another
//    device. cleanDrawings is the one check of their shape, used by the page and by the server
//    (src/market/chartdrawings.js).
// No DOM here: the page (public/chart.js) and the tests use the same functions.

import { tfOk } from './chart-core.js';
import { cleanLevels, isFib } from './chart-shapes.js';
export { tfOk };
export const SHAPES = ['trend', 'hline', 'rect', 'fib', 'ray', 'ext', 'vline', 'channel', 'arrow', 'text', 'fibx', 'vpr'];
const ONE = new Set(['hline', 'vline', 'text']), THREE = new Set(['channel', 'fibx']);
export const MAX_DRAWINGS = 200; // per symbol and timeframe
export const LINK_DEFAULT = { symbol: false, tf: true, crosshair: true, range: false };

export const symOk = s => typeof s === 'string' && /^[A-Z0-9][A-Z0-9.\-/]{0,14}$/.test(s);

const point = x => (x && Number.isFinite(+x.t) && +x.t > 0 && Number.isFinite(+x.p) ? { t: Math.round(+x.t), p: +x.p } : null);
// Only the known shapes with real points; anything else in the list is dropped, never stored.
export function cleanDrawings(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const d of list) {
    if (out.length >= MAX_DRAWINGS) break;
    if (!SHAPES.includes(d?.type)) continue;
    const a = point(d.a); if (!a) continue;
    const txt = d.type === 'text' ? String(d.txt || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120) : '', b = ONE.has(d.type) ? null : point(d.b), c = THREE.has(d.type) ? point(d.c) : null, lv = isFib(d.type) && d.lv ? cleanLevels(d.lv) : null;
    if ((!ONE.has(d.type) && !b) || (THREE.has(d.type) && !c) || (d.type === 'text' && !txt)) continue;
    // C-18, CH-02, CH-03: an id (so two devices can merge), color, width, dashes, lock, and "only on the timeframe it was drawn on".
    out.push({ ...(/^[a-z0-9]{6,12}$/.test(d.id || '') ? { id: d.id } : {}), type: d.type, a, ...(b ? { b } : {}), ...(c ? { c } : {}), ...(txt ? { txt } : {}), ...(lv ? { lv } : {}), ...(/^#[0-9a-f]{6}$/i.test(d.col || '') ? { col: d.col.toLowerCase() } : {}), ...([1, 2, 3, 4].includes(d.w) ? { w: d.w } : {}), ...(d.dash === true ? { dash: true } : {}), ...(d.lock === true ? { lock: true } : {}), ...(d.only === true ? { only: true } : {}) });
  }
  return out;
}

// The links, with the defaults for anything missing.
export const links = cfg => ({ ...LINK_DEFAULT, ...(cfg?.link || {}) });
// CH-06: the color group of a pane: 1 to 4, or 0 for a chart that follows nothing. Links work inside a group, so blue
// charts can follow one symbol and orange ones another. Everything starts in group 1.
export const GROUP_NAMES = ['Not linked', 'Blue', 'Orange', 'Green', 'Purple'];
export const groupOf = (cfg, i) => ([0, 1, 2, 3, 4].includes(cfg?.groups?.[i]) ? cfg.groups[i] : 1);
export const peers = (cfg, i) => { const g = groupOf(cfg, i), out = []; for (let j = 0; j < (cfg.layout || 1); j++) if (j === i || (g && groupOf(cfg, j) === g)) out.push(j); return out; };
const shared = (cfg, i) => links(cfg).tf && groupOf(cfg, i) === 1;
// The timeframe of pane i: the shared one when linked, else the pane's own.
export function paneTf(cfg, i) {
  if (shared(cfg, i)) return cfg.tf;
  const own = cfg.tfs?.[i];
  return tfOk(own) ? own : cfg.tf;
}
// Set the timeframe from the toolbar: every pane when linked, else only the active one.
export function setTf(cfg, active, tf) {
  if (!tfOk(tf)) return [];
  const n = cfg.layout || 1;
  const on = links(cfg).tf ? peers(cfg, active) : [active];
  if (shared(cfg, active)) { cfg.tf = tf; return on; }
  cfg.tfs = Array.from({ length: Math.max(n, cfg.tfs?.length || 0) }, (_, j) => (on.includes(j) ? tf : paneTf(cfg, j)));
  return on;
}
// Set a pane's symbol: every pane shown when the symbol is linked. Returns the panes to reload.
export function setSymbol(cfg, i, sym) {
  if (!symOk(sym)) return [];
  const n = cfg.layout || 1;
  if (!links(cfg).symbol) { cfg.symbols[i] = sym; return [i]; }
  const changed = [];
  for (const j of peers(cfg, i)) if (j < n && (cfg.symbols[j] !== sym || j === i)) { cfg.symbols[j] = sym; changed.push(j); }
  return changed;
}
/** Put a pane in another group: it takes that group's symbol and timeframe where those are linked. Returns true when it must load again. */
export function setGroup(cfg, i, g) {
  const n = cfg.layout || 1, was = `${cfg.symbols[i]}|${paneTf(cfg, i)}`, tf = paneTf(cfg, i); cfg.groups = Array.from({ length: Math.max(n, cfg.groups?.length || 0) }, (_, j) => (j === i ? ([0, 1, 2, 3, 4].includes(g) ? g : 1) : groupOf(cfg, j)));
  const j = peers(cfg, i).find(x => x !== i); cfg.tfs = Array.from({ length: Math.max(n, cfg.tfs?.length || 0) }, (_, x) => (x === i ? (j != null && links(cfg).tf ? paneTf(cfg, j) : tf) : cfg.tfs?.[x] || cfg.tf));
  if (j != null && links(cfg).symbol) cfg.symbols[i] = cfg.symbols[j]; return was !== `${cfg.symbols[i]}|${paneTf(cfg, i)}`;
}
// Turning a link on makes the panes agree with the active one at once.
export function toggleLink(cfg, key, active) {
  const l = links(cfg); l[key] = !l[key]; cfg.link = l;
  const n = cfg.layout || 1;
  if (key === 'symbol' && l.symbol) return setSymbol(cfg, active, cfg.symbols[active] || 'SPY');
  if (key === 'tf') {
    if (l.tf) { const t = tfOk(cfg.tfs?.[active]) ? cfg.tfs[active] : cfg.tf; return setTf(cfg, active, t); }
    cfg.tfs = Array.from({ length: n }, (_, j) => (groupOf(cfg, j) === 1 ? cfg.tf : tfOk(cfg.tfs?.[j]) ? cfg.tfs[j] : cfg.tf)); return [];
  }
  return [];
}

// The bar that holds time t: the last one that starts at or before it. -1 when t is before the
// first bar or more than one bar's length after the last (the pane doesn't cover that time).
export function barAt(bars, t) {
  if (!bars?.length || !Number.isFinite(t) || t < bars[0].t) return -1;
  const n = bars.length, last = bars[n - 1];
  if (t >= last.t) { const span = n > 1 ? last.t - bars[n - 2].t : 0; return t - last.t <= span ? n - 1 : -1; }
  let lo = 0, hi = n - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bars[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

// What a pane shows when it opens: the account's drawings when there are any; when the account has
// none yet but this device has some (drawn before drawings were saved to the account), those, and
// they are sent up once.
export function pickDrawings(server, local) {
  const s = cleanDrawings(server), l = cleanDrawings(local);
  if (s.length) return { drawings: s, upload: false };
  return { drawings: l, upload: l.length > 0 };
}

// ALERT-03: price alerts drawn on the chart and set from it.
// The side of an alert set at a price: above the last price waits for a rise, below for a fall.
export const alertOp = (price, last) => (+price >= +last ? 'above' : 'below');
// The member's active price alerts for one symbol, as lines to draw.
export function chartAlerts(list, sym) {
  return (Array.isArray(list) ? list : [])
    .filter(a => a && a.symbol === sym && (a.kind || 'price') === 'price' && +a.active === 1 && Number.isFinite(+a.price) && +a.price > 0)
    .map(a => ({ id: a.id, op: a.op === 'below' ? 'below' : 'above', price: +a.price }));
}
// Alerts on a drawn trend line (ALERT-04).
export function trendAlerts(list, sym) {
  return (Array.isArray(list) ? list : []).filter(a => a && a.symbol === sym && a.kind === 'trend' && +a.active === 1).flatMap(a => { try { const line = JSON.parse(a.line); return line?.a && line?.b ? [{ id: a.id, op: a.op === 'below' ? 'below' : 'above', line }] : []; } catch { return []; } });
}
// The alert line within px pixels of a point, if any (Y turns a price into a pixel row).
export const nearAlert = (alerts, y, Y, px = 8) => (alerts || []).find(a => Math.abs(Y(a.price) - y) <= px) || null;
// A clicked price, rounded to cents (4 significant digits under $1).
export const alertPrice = p => (+p >= 1 ? Math.round(+p * 100) / 100 : +(+p).toPrecision(4));
