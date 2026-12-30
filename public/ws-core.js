// WS-01: the Workspace without a screen: the layout (a 12-column board where panels push each other out of the way and
// float up), the ready-made boards, and the bars behind the chart types that don't use time (Renko, Kagi, line break,
// point and figure). Used by public/pages/workspace.js, by the server to check a saved board (src/core/settings.js), and tests.
export const COLS = 12, MAX_PANELS = 24, MAX_BOARDS = 1000 /* no limit a member meets; it only keeps one request a sane size */, MIN_W = 3, MIN_H = 3, MAX_H = 24, FOLD_H = 2 /* rows of a folded panel */, MAX_IND = 5, MAX_CMP = 5;
export const TFS = { '1Min': ['1m', 2], '5Min': ['5m', 6], '15Min': ['15m', 15], '30Min': ['30m', 30], '1Hour': ['1h', 45], '4Hour': ['4h', 180], '1Day': ['1D', 730], '1Week': ['1W', 3650], '1Month': ['1M', 7300] };
// need: 'ohlc' = wrong without real highs and lows; 'vol' = needs volume; cmp = takes other symbols; day = always daily bars.
export const KINDS = {
  candles: { name: 'Candles', group: 'Price', about: 'Open, high, low and close of each bar.', need: 'ohlc' }, hollow: { name: 'Hollow candles', group: 'Price', about: 'Hollow when the bar closed above its open; the color compares with the close before.', need: 'ohlc' },
  heikin: { name: 'Heikin-Ashi', group: 'Price', about: 'Averaged candles that smooth a trend. The prices drawn are averages, not trades.', need: 'ohlc' }, volcandles: { name: 'Volume candles', group: 'Price', about: 'Candles drawn wider when more shares traded.', need: 'vol' },
  bars: { name: 'Bars (OHLC)', group: 'Price', about: 'A line from low to high with ticks for open and close.', need: 'ohlc' }, hilo: { name: 'High-low range', group: 'Price', about: 'Only the range of each bar.', need: 'ohlc' },
  line: { name: 'Line', group: 'Price', about: 'The closes.' }, dots: { name: 'Line with dots', group: 'Price', about: 'The closes, each one marked.' }, step: { name: 'Step line', group: 'Price', about: 'The closes as steps.' },
  area: { name: 'Area', group: 'Price', about: 'The closes with the space below filled.' }, hlcarea: { name: 'High-low-close area', group: 'Price', about: 'The close inside the band between highs and lows.', need: 'ohlc' },
  baseline: { name: 'Baseline', group: 'Price', about: 'Above or below the first close on screen.' }, columns: { name: 'Columns', group: 'Price', about: 'The closes as columns.' },
  renko: { name: 'Renko', group: 'Price moves only', about: 'A new brick each time the close moves one brick (the average true range). Time is left out.' }, linebreak: { name: 'Three-line break', group: 'Price moves only', about: 'A new line on a new extreme; a turn needs a break of the last three lines.' },
  kagi: { name: 'Kagi', group: 'Price moves only', about: 'One line that turns after a move of one average true range, thick above the last high.' }, pnf: { name: 'Point and figure', group: 'Price moves only', about: 'X for rising boxes, O for falling ones; a turn needs three boxes.' },
  ribbon: { name: 'Trend ribbon', group: 'Trend', about: 'The closes with six moving averages (8 to 89 bars). They fan out in a trend and tangle without one.' }, channel: { name: 'Trend channel', group: 'Trend', about: 'The straight line that fits the bars on screen best, with a band of two standard deviations around it. It describes the past and moves as you zoom.' },
  volume: { name: 'Volume', group: 'Volume', about: 'The shares traded in each bar, green when the price rose, with the average of 20 bars.', need: 'vol' },
  profile: { name: 'Volume profile', group: 'Volume', about: 'Candles with the volume traded at each price. The busiest price and the zone with 70% of the volume are marked. Each bar\'s volume is spread evenly over its range.', need: 'vol' },
  compare: { name: 'Compare in percent', group: 'Compare', about: 'Several symbols from the same starting point.', cmp: true }, ratio: { name: 'Ratio of two symbols', group: 'Compare', about: 'The first price divided by the second.', cmp: true },
  scatter: { name: 'Move together (scatter)', group: 'Compare', about: 'Each dot is one bar: the change of both symbols, with the line that fits best and their correlation.', cmp: true },
  lead: { name: 'Who is ahead', group: 'Compare', about: 'How many percentage points the first symbol is ahead of the second since the left edge of the chart.', cmp: true }, rollcorr: { name: 'Correlation over time', group: 'Compare', about: 'How closely the two moved together over the last 30 bars: 1 is in step, 0 is unrelated, -1 is opposite.', cmp: true },
  changes: { name: 'Change of each bar', group: 'Study', about: 'How much each close differs from the one before, in percent.' }, periods: { name: 'Returns by period', group: 'Study', about: 'The change over the last week, month, 3 and 6 months, this year and the last year. Dividends are not added.', day: true },
  weekday: { name: 'Days of the week', group: 'Study', about: 'The average change on each day of the week over about two years. Small differences are usually chance.', day: true },
  drawdown: { name: 'Fall from the high', group: 'Study', about: 'How far each close was below the highest close before it.' }, volatility: { name: 'Volatility', group: 'Study', about: 'How much the closes moved over 20 bars, as a yearly rate.' },
  histogram: { name: 'Spread of returns', group: 'Study', about: 'How often each size of move happened on the bars on screen.' }, seasonality: { name: 'Seasons (month by month)', group: 'Study', about: 'The change in every month of the last years. The past does not repeat on schedule.', day: true },
  calendar: { name: 'Daily calendar', group: 'Study', about: 'Each trading day of the last year, colored by its change.', day: true },
};
export const KIND_GROUPS = [...new Set(Object.values(KINDS).map(k => k.group))];
export const TYPES = {
  chart: { name: 'Chart', w: 6, h: 9, sym: true },
  posmap: { name: 'Map of my positions', group: 'My account', w: 6, h: 9, about: 'Each tile is a position. Its size is the market value and its color is today\'s move of the price.' }, alloc: { name: 'What I hold', group: 'My account', w: 4, h: 7, about: 'The share of each position and of cash.' },
  posbars: { name: 'Gain and loss by position', group: 'My account', w: 4, h: 7, about: 'Bars left and right of zero, since you bought or today.' }, equity: { name: 'Account value', group: 'My account', w: 6, h: 7, about: 'The value of the account at the end of each day. Deposits and withdrawals move it too.' },
  positions: { name: 'Positions', group: 'My account', w: 4, h: 6, about: 'Each position with its value and gain.' }, orders: { name: 'Orders', group: 'My account', w: 4, h: 6, about: 'The latest orders.' }, risk: { name: 'Risk status', group: 'My account', w: 3, h: 4, about: 'Whether trading is on, and buys today.' },
  watch: { name: 'Watchlist', group: 'Market and tools', w: 3, h: 9, list: true, about: 'A list with prices. Drag a symbol onto a chart.' }, heat: { name: 'Heatmap of a list', group: 'Market and tools', w: 4, h: 7, list: true, about: 'Every symbol of a list, colored by today\'s move.' }, movers: { name: 'Biggest moves of a list', group: 'Market and tools', w: 4, h: 7, list: true, about: 'The largest moves today, up and down.' }, news: { name: 'Headlines', group: 'Market and tools', w: 4, h: 7, sym: true, about: 'News about one symbol.' },
  scan: { name: 'Scanner', group: 'Market and tools', w: 4, h: 8, about: 'A ready-made scan of the whole market, read again every minute. Drag a symbol onto a chart.' },
  saved: { name: 'My scanner panel', group: 'Market and tools', w: 4, h: 8, about: 'One of the panels you made from a sentence on the Scanner page, read again every minute. Drag a symbol onto a chart.' },
  ticket: { name: 'Order ticket', group: 'Market and tools', w: 3, h: 9, sym: true, about: 'Buy or sell. You review every order first.' }, ladder: { name: 'Price ladder', group: 'Market and tools', w: 3, h: 10, sym: true, about: 'The prices around the last one with the bid and ask. A press fills the order ticket of the same symbol on this board; it sends nothing.' }, notes: { name: 'Notes', group: 'Market and tools', w: 3, h: 6, about: 'Your notes for this board.' },
};
export const TYPE_GROUPS = ['My account', 'Market and tools'];

// ---------- layout ----------
export const hit = (a, b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const byPlace = (a, b) => a.y - b.y || a.x - b.x;
/** The board after `movedId` was put somewhere: the others make room, then everything floats up.
 * from: where it was before, so a panel that stood beside it can swap sides. New objects. */
export function settle(list, movedId = null, from = null) {
  const L = list.map(p => { const w = clampN(p.w, MIN_W, COLS, 6), h = p.f ? FOLD_H : clampN(p.h, MIN_H, MAX_H, 6); return { ...p, w, h, x: clampN(p.x, 0, COLS - w, 0), y: clampN(p.y, 0, 5000, 0) }; });
  const moved = L.find(p => p.id === movedId), placed = moved ? [moved] : [];
  for (const p of L.filter(q => q !== moved).sort(byPlace)) { 
    // It stood beside the moved panel: it takes the other side when there is room.
    if (moved && from && hit(p, moved) && p.y < from.y + from.h && from.y < p.y + p.h) { const x = [moved.x + moved.w, moved.x - p.w].find(x => x >= 0 && x + p.w <= COLS && !L.some(q => q !== p && hit({ ...p, x }, q))); if (x != null) p.x = x; }
    // Dragged past a panel: it goes above when it fits there, so two panels swap places.
    if (moved && hit(p, moved) && moved.y >= p.h && !placed.some(q => q !== moved && hit({ ...p, y: moved.y - p.h }, q))) p.y = moved.y - p.h;
    let c; while ((c = placed.find(q => hit(p, q)))) p.y = c.y + c.h; placed.push(p); }
  const done = []; for (const p of [...L].sort(byPlace)) { while (p.y > 0 && !done.some(q => hit({ ...p, y: p.y - 1 }, q))) p.y--; done.push(p); }
  return L;
}
export const bottom = list => list.reduce((m, p) => Math.max(m, p.y + p.h), 0);
/** The first free place for a panel of this size, reading left to right from the top. */
export function freeSpot(list, w, h) { for (let y = 0; y <= bottom(list); y++) for (let x = 0; x <= COLS - w; x++) if (!list.some(q => hit({ x, y, w, h }, q))) return { x, y }; return { x: 0, y: bottom(list) }; }
/** One column (phones): the member's own order when they set one, otherwise as on the board. */
export const phoneOrder = list => [...list].sort((a, b) => (a.o ?? 1e6) - (b.o ?? 1e6) || byPlace(a, b));

// ---------- checking a saved board ----------
const clampN = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v == null || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n)); };
export const symOk = s => /^[A-Z0-9][A-Z0-9.\-]{0,11}(\/[A-Z]{3,4})?$/.test(s);
const sym = (v, d) => { const s = String(v ?? '').trim().toUpperCase(); return symOk(s) ? s : d; };
const idOk = v => (/^[a-z0-9]{1,12}$/.test(String(v ?? '')) ? String(v) : null);
export const newId = () => Math.random().toString(36).slice(2, 9).padEnd(4, '0');
export function cleanPanel(p, indOk = () => true) {
  if (!p || !Object.hasOwn(TYPES, String(p.t))) return null;
  const T = TYPES[p.t], w = clampN(p.w, MIN_W, COLS, T.w), o = { id: idOk(p.id) || newId(), t: p.t, x: clampN(p.x, 0, COLS - w, 0), y: clampN(p.y, 0, 500, 0), w, h: p.f === true ? FOLD_H : clampN(p.h, MIN_H, MAX_H, T.h), g: clampN(p.g, 0, 4, 0) };
  if (p.o != null) o.o = clampN(p.o, 0, 99, 0);
  if (p.f === true) { o.f = true; o.u = clampN(p.u, MIN_H, MAX_H, T.h); } // folded to its title; u = its height when open
  if (p.t === 'scan') o.q = /^[a-z0-9]{1,20}$/i.test(String(p.q ?? '')) ? String(p.q) : 'unusual';
  if (p.t === 'saved') o.sp = /^[0-9a-f]{8}$/.test(String(p.sp ?? '')) ? String(p.sp) : '';
  if (T.sym) o.s = sym(p.s, 'SPY');
  if (T.list) o.l = String(p.l ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'main';
  if (p.t === 'posbars') o.m = p.m === 'day' ? 'day' : 'open';
  if (p.t === 'notes') o.n = String(p.n ?? '').slice(0, 4000);
  if (p.t === 'chart') {
    o.k = Object.hasOwn(KINDS, String(p.k)) ? p.k : 'candles'; o.tf = Object.hasOwn(TFS, String(p.tf)) ? p.tf : '1Day';
    o.c = [...new Set((Array.isArray(p.c) ? p.c : []).map(s => sym(s, null)).filter(Boolean))].slice(0, MAX_CMP); o.i = [...new Set((Array.isArray(p.i) ? p.i : []).map(String).filter(i => /^[a-z0-9]{1,20}$/i.test(i) && indOk(i)))].slice(0, MAX_IND);
    if (p.log === true) o.log = true; if (p.vol === false) o.vol = false; if (p.my === false) o.my = false;
  }
  return o;
}
export function cleanBoards(v, indOk) {
  const boards = (Array.isArray(v?.boards) ? v.boards : []).slice(0, MAX_BOARDS).map(b => {
    const seen = new Set(), panels = (Array.isArray(b?.panels) ? b.panels : []).slice(0, MAX_PANELS).map(p => cleanPanel(p, indOk)).filter(Boolean); for (const p of panels) { while (seen.has(p.id)) p.id = newId(); seen.add(p.id); }
    return { id: idOk(b?.id) || newId(), name: String(b?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Board', panels: settle(panels) };
  });
  let left = 400e3; for (const b of boards) for (const p of b.panels) if (p.n) { p.n = p.n.slice(0, left); left -= p.n.length; } // notes of all boards together
  return { v: 2, on: boards.some(b => b.id === v?.on) ? v.on : boards[0]?.id || null, lock: v?.lock === true, boards };
}

// ---------- WS-02: a board as a link ----------
// Only what a stranger may see travels: the kind of each panel, its place, its chart settings and its symbol. Notes, the member's
// own lists and panels, and the account never do. The link holds the board itself, so nothing is stored for it on the server.
const SHARED = ['t', 'x', 'y', 'w', 'h', 'g', 'o', 's', 'k', 'tf', 'c', 'i', 'log', 'vol', 'm', 'q'];
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function shareCode(b) {
  return b64(JSON.stringify({ n: b.name, p: b.panels.map(p => Object.fromEntries(SHARED.filter(k => p[k] !== undefined && !(Array.isArray(p[k]) && !p[k].length) && !(k === 'g' && !p[k])).map(k => [k, k === 'h' && p.f ? p.u : p[k]]))) }));
}
/** The board in a link, checked like any saved board and with new ids, or null. */
export function fromShare(code, indOk) {
  if (!/^[\w-]{8,12000}$/.test(String(code ?? ''))) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    const own = p => Object.fromEntries(SHARED.filter(k => p && Object.hasOwn(p, k)).map(k => [k, p[k]])), b = cleanBoards({ boards: [{ name: d.n, panels: (Array.isArray(d.p) ? d.p : []).map(own) }] }, indOk).boards[0]; return b?.panels.length ? b : null;
  } catch { return null; }
}

// ---------- WS-02: the member's own lines on a chart ----------
/** d: the answer of GET /api/orders/chart → { price, text, kind: 'avg' | 'buy' | 'sell' }, for showing only. */
export function linesOf(d) {
  const n = v => (+(+v).toFixed(4)).toLocaleString('en-US', { maximumFractionDigits: 4 }), out = [], p = d?.position; if (p?.avgPrice > 0) out.push({ price: p.avgPrice, kind: 'avg', text: `${p.qty < 0 ? 'Sold short' : 'Average'}, ${n(Math.abs(p.qty))}` });
  for (const o of d?.orders || []) for (const [name, price] of [['stop', o.stopPrice], ['limit', o.limitPrice]]) if (price > 0) out.push({ price, kind: o.side === 'sell' ? 'sell' : 'buy', text: `${o.side === 'sell' ? 'Sell' : 'Buy'}${o.qty ? ' ' + n(o.qty) : ''}, ${o.role === 'target' ? 'target' : name}${o.waiting ? ' (waits for the entry)' : ''}` });
  return out;
}

// ---------- ready-made boards ----------
const P = (t, x, y, w, h, more = {}) => ({ t, x, y, w, h, ...more });
export const TEMPLATES = {
  everyday: ['Everyday', 'One big chart, your list, a ticket and what you hold.', [P('chart', 0, 0, 9, 10, { g: 1, i: ['sma'] }), P('watch', 9, 0, 3, 10, { g: 1 }), P('ticket', 0, 10, 3, 9, { g: 1 }), P('positions', 3, 10, 5, 9), P('news', 8, 10, 4, 9, { g: 1 })]],
  portfolio: ['My positions', 'A map of what you hold, the shares, gains and losses, and the account value.', [P('posmap', 0, 0, 8, 10), P('alloc', 8, 0, 4, 10), P('equity', 0, 10, 7, 8), P('posbars', 7, 10, 5, 8, { m: 'day' })]],
  day: ['Day trading', 'The same stock on 1, 5 and 15 minutes and by day, with a ticket and orders.', [P('chart', 0, 0, 6, 9, { g: 1, tf: '5Min', i: ['vwap'] }), P('chart', 6, 0, 6, 9, { g: 1, tf: '1Min' }), P('chart', 0, 9, 5, 9, { g: 1, tf: '15Min', k: 'heikin' }), P('chart', 5, 9, 4, 9, { g: 1, k: 'profile' }), P('ticket', 9, 9, 3, 9, { g: 1 }), P('watch', 0, 18, 4, 7, { g: 1 }), P('orders', 4, 18, 5, 7), P('risk', 9, 18, 3, 4)]],
  charts: ['Six charts', 'Six symbols side by side.', ['SPY', 'QQQ', 'DIA', 'IWM', 'GLD', 'BTC/USD'].map((s, i) => P('chart', i % 3 * 4, Math.floor(i / 3) * 8, 4, 8, { s }))],
  compare: ['Compare', 'Two symbols: together in percent, their ratio, and how closely they move.', [P('chart', 0, 0, 12, 9, { k: 'compare', c: ['QQQ', 'GLD'] }), P('chart', 0, 9, 4, 8, { k: 'ratio', s: 'QQQ', c: ['SPY'] }), P('chart', 4, 9, 4, 8, { k: 'scatter', s: 'QQQ', c: ['SPY'] }), P('chart', 8, 9, 4, 8, { k: 'drawdown' })]],
  study: ['Study one stock', 'Trend, falls, seasons and the spread of returns of one symbol.', [P('chart', 0, 0, 8, 9, { g: 1, tf: '1Week', k: 'area' }), P('chart', 8, 0, 4, 9, { g: 1, k: 'histogram' }), P('chart', 0, 9, 6, 8, { g: 1, k: 'seasonality' }), P('chart', 6, 9, 6, 8, { g: 1, k: 'calendar' }), P('chart', 0, 17, 6, 7, { g: 1, k: 'drawdown' }), P('chart', 6, 17, 6, 7, { g: 1, k: 'volatility' })]],
  scan: ['Morning scan', 'What moves today, a chart, the price ladder and a ticket.', [P('scan', 0, 0, 4, 9, { g: 1, q: 'gap' }), P('chart', 4, 0, 8, 9, { g: 1, tf: '5Min', i: ['vwap'] }), P('scan', 0, 9, 4, 9, { g: 1, q: 'unusual' }), P('ladder', 4, 9, 4, 10, { g: 1 }), P('ticket', 8, 9, 4, 10, { g: 1 })]],
  empty: ['Empty', 'Start with nothing and add your own panels.', []],
};
export const fromTemplate = (id, name) => { const T = TEMPLATES[Object.hasOwn(TEMPLATES, id) ? id : 'everyday']; return { id: newId(), name: name || T[0], panels: T[2].map(p => cleanPanel({ ...p, id: newId() })) }; };
/** The earlier Workspace (a list of wide or narrow panels) as a board, so nobody loses theirs. */
export function fromOld(list) {
  const old = { chart: 'chart', watch: 'watch', ticket: 'ticket', positions: 'positions', news: 'news', risk: 'risk' }, out = [];
  for (const p of Array.isArray(list) ? list : []) { const t = old[p?.w]; if (!t) continue; const w = p.size === 2 ? 8 : 4, h = TYPES[t].h; out.push({ ...cleanPanel({ t, s: p.sym, k: 'line', w, h }), ...freeSpot(out, w, h), w }); }
  return out.length ? { id: newId(), name: 'My workspace', panels: settle(out) } : null;
}

// ---------- bars ----------
export function heikin(b) { const out = []; for (const x of b) { const c = (x.o + x.h + x.l + x.c) / 4, p = out.at(-1), o = p ? (p.o + p.c) / 2 : (x.o + x.c) / 2; out.push({ t: x.t, o, c, h: Math.max(x.h, o, c), l: Math.min(x.l, o, c), v: x.v }); } return out; }
/** A round box size near the average true range of the last bars. */
export function boxSize(b, n = 14) {
  const L = b.slice(-Math.max(n * 4, 60)), tr = L.map((x, i) => (i ? Math.max(x.h - x.l, Math.abs(x.h - L[i - 1].c), Math.abs(x.l - L[i - 1].c)) : x.h - x.l)), a = tr.reduce((s, x) => s + x, 0) / (tr.length || 1) || (b.at(-1)?.c || 1) * 0.01;
  const p = 10 ** Math.floor(Math.log10(a)), m = a / p; return +((m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p).toPrecision(2);
}
export function renko(b, box = boxSize(b)) {
  if (!b.length || !(box > 0)) return []; const out = []; let top = Math.round(b[0].c / box) * box, bot = top;
  for (const x of b) { let g = 0;
    while (x.c >= top + box && g++ < 500) { out.push({ t: x.t, o: top, c: top + box, l: top, h: top + box, up: true }); bot = top; top += box; }
    while (x.c <= bot - box && g++ < 500) { out.push({ t: x.t, o: bot, c: bot - box, l: bot - box, h: bot, up: false }); top = bot; bot -= box; } }
  return out;
}
export function lineBreak(b, n = 3) {
  const out = []; let prev = b[0]?.c;
  for (const x of b.slice(1)) { const last = out.slice(-n), c = x.c; if (!last.length) { if (c !== prev) out.push({ t: x.t, o: prev, c, up: c > prev }); continue; }
    const hi = Math.max(...last.map(k => Math.max(k.o, k.c))), lo = Math.min(...last.map(k => Math.min(k.o, k.c))), z = last.at(-1);
    if (z.up ? c > z.c : c > hi) out.push({ t: x.t, o: z.up ? z.c : z.o, c, up: true }); else if (z.up ? c < lo : c < z.c) out.push({ t: x.t, o: z.up ? z.o : z.c, c, up: false }); }
  return out.map(k => ({ ...k, h: Math.max(k.o, k.c), l: Math.min(k.o, k.c) }));
}
/** Kagi: the turning points, with whether each stretch is thick (above the last high) at its end. */
export function kagi(b, rev = boxSize(b)) {
  if (b.length < 2) return []; const pts = [{ t: b[0].t, p: b[0].c }]; let dir = 0, end = b[0].c, t = b[0].t;
  for (const x of b.slice(1)) { const c = x.c; if (!dir) { if (Math.abs(c - end) >= rev) { dir = c > end ? 1 : -1; end = c; t = x.t; } continue; }
    if ((c - end) * dir > 0) { end = c; t = x.t; } else if ((end - c) * dir >= rev) { pts.push({ t, p: end }); dir = -dir; end = c; t = x.t; } }
  pts.push({ t, p: end });
  let thick = pts[1].p > pts[0].p; const out = [];
  for (let i = 1; i < pts.length; i++) { const from = pts[i - 1].p, to = pts[i].p, before = pts[i - 2]?.p; let at = null; const was = thick; if (before != null) { if (to > from && to > before && !thick) { thick = true; at = before; } if (to < from && to < before && thick) { thick = false; at = before; } } out.push({ t: pts[i].t, from, to, was, thick, at }); }
  return out;
}
export function pnf(b, box = boxSize(b), rev = 3) {
  if (!b.length || !(box > 0)) return []; const cols = [], f = v => Math.floor(v / box + 1e-9), c = v => Math.ceil(v / box - 1e-9); let cur = null; const start = f(b[0].c);
  for (const x of b) { const h = f(x.c), l = c(x.c);
    if (!cur) { if (h > start) cur = { up: true, lo: start + 1, hi: h, t: x.t }; else if (l < start) cur = { up: false, lo: l, hi: start - 1, t: x.t }; if (cur) cols.push(cur); continue; }
    if (cur.up) { if (h > cur.hi) cur.hi = h; else if (l <= cur.hi - rev) cols.push(cur = { up: false, hi: cur.hi - 1, lo: l, t: x.t }); } else if (l < cur.lo) cur.lo = l; else if (h >= cur.lo + rev) cols.push(cur = { up: true, lo: cur.lo + 1, hi: h, t: x.t }); }
  return cols.map(k => ({ ...k, box }));
}
/** Volume at each price: every bar's volume spread evenly over its range; poc = busiest row, from..to = 70% of it. */
export function volumeProfile(b, rows = 40) {
  const lo = Math.min(...b.map(x => x.l)), hi = Math.max(...b.map(x => x.h)), step = (hi - lo) / rows; if (!(step > 0)) return null; const v = Array(rows).fill(0);
  for (const x of b) { const a = Math.min(rows - 1, Math.floor((x.l - lo) / step)), z = Math.min(rows - 1, Math.floor((x.h - lo) / step)); for (let i = a; i <= z; i++) v[i] += (x.v || 0) / (z - a + 1); }
  const total = v.reduce((s, x) => s + x, 0); if (!(total > 0)) return null; const poc = v.indexOf(Math.max(...v)); let from = poc, to = poc, got = v[poc];
  while (got < total * 0.7 && (from > 0 || to < rows - 1)) { const dn = from > 0 ? v[from - 1] : -1, up = to < rows - 1 ? v[to + 1] : -1; if (up >= dn) got += v[++to]; else got += v[--from]; }
  return { lo, step, v, max: v[poc], poc, from, to };
}
// ---------- closes ----------
export const drawdown = c => { let m = -Infinity; return c.map(x => { m = Math.max(m, x); return (x / m - 1) * 100; }); };
export const returns = c => c.slice(1).map((x, i) => (x / c[i] - 1) * 100);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
export const PER_YEAR = { '1Min': 252 * 390, '5Min': 252 * 78, '15Min': 252 * 26, '30Min': 252 * 13, '1Hour': 252 * 6.5, '4Hour': 252 * 1.625, '1Day': 252, '1Week': 52, '1Month': 12 };
export function volatility(c, per = 252, n = 20) { const r = c.map((x, i) => (i ? Math.log(x / c[i - 1]) : null)); return c.map((_, i) => { if (i < n) return null; const w = r.slice(i - n + 1, i + 1), m = mean(w); return Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1) * per) * 100; }); }
export const ema = (c, n) => { const k = 2 / (n + 1); let e = null; return c.map((x, i) => { e = e == null ? x : x * k + e * (1 - k); return i >= n - 1 ? e : null; }); };
export const RIBBON = [8, 13, 21, 34, 55, 89];
/** The best straight line through the closes and the spread around it: { mid: [...], sd, slope in % of the middle price a bar }. */
export function channel(c) { const F = fit(c.map((_, i) => i), c); if (!F && c.length < 3) return null; const mid = c.map((_, i) => (F ? F.alpha + F.beta * i : c[0])), sd = Math.sqrt(mean(c.map((x, i) => (x - mid[i]) ** 2))); return { mid, sd, slope: F ? F.beta / mean(c) * 100 : 0 }; }
export const rolling = (v, n) => { let s = 0; return v.map((x, i) => { s += x; if (i >= n) s -= v[i - n]; return i >= n - 1 ? s / n : null; }); };
/** Correlation of the changes of two series over the last n bars, per bar. */
export function rollCorr(x, y, n = 30) { const a = returns(x), b = returns(y); return x.map((_, i) => (i < n ? null : fit(b.slice(i - n, i), a.slice(i - n, i))?.r ?? null)); }
/** Change since the last close on or before each date; null when the history doesn't go back that far. */
export function periods(b) {
  const L = b.at(-1); if (!L) return []; const d = new Date(L.t), back = m => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - m, 1)), last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); return x.setUTCDate(Math.min(d.getUTCDate(), last)); };
  return [['1 week', L.t - 7 * 864e5], ['1 month', back(1)], ['3 months', back(3)], ['6 months', back(6)], ['This year', Date.UTC(d.getUTCFullYear(), 0, 1) - 1], ['1 year', back(12)]].map(([name, t]) => { const x = b.findLast(k => k.t <= t); return { name, v: x ? (L.c / x.c - 1) * 100 : null }; });
}
/** Average change on each weekday: [{ name, v, n, up }]. Bars more than four days apart are left out. */
export function weekdays(b) {
  const k = Array.from({ length: 7 }, () => []); for (let i = 1; i < b.length; i++) if (b[i].t - b[i - 1].t <= 4 * 864e5) k[new Date(b[i].t).getUTCDay()].push((b[i].c / b[i - 1].c - 1) * 100);
  return [1, 2, 3, 4, 5, 6, 0].filter(i => k[i].length).map(i => ({ name: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i], v: mean(k[i]), n: k[i].length, up: k[i].filter(x => x > 0).length / k[i].length * 100 }));
}
/** Bars of two symbols at the same times. */
export function align(a, b) { const m = new Map(b.map(x => [x.t, x])); return a.filter(x => m.has(x.t)).map(x => [x, m.get(x.t)]); }
export function fit(xs, ys) { const n = xs.length; if (n < 3) return null; const mx = mean(xs), my = mean(ys); let xy = 0, xx = 0, yy = 0; for (let i = 0; i < n; i++) { xy += (xs[i] - mx) * (ys[i] - my); xx += (xs[i] - mx) ** 2; yy += (ys[i] - my) ** 2; } if (!xx || !yy) return null; return { beta: xy / xx, alpha: my - xy / xx * mx, r: xy / Math.sqrt(xx * yy) }; }
export function histogram(r, bins = 25) { if (!r.length) return null; const s = [...r].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))], m = Math.max(Math.abs(q(0.005)), Math.abs(q(0.995)), 0.01), step = 2 * m / bins, v = Array(bins).fill(0); for (const x of r) v[Math.max(0, Math.min(bins - 1, Math.floor((x + m) / step)))]++; return { m, step, v, avg: mean(r), up: r.filter(x => x > 0).length / r.length * 100, worst: s[0], best: s.at(-1) }; }
/** Change per calendar month: { years: [{ y, m: [12 values or null] }], avg }. The month still running is left out of the averages. */
export function months(b, now = Date.now()) {
  const last = new Map(); for (const x of b) { const d = new Date(x.t); last.set(d.getUTCFullYear() * 12 + d.getUTCMonth(), x.c); } const keys = [...last.keys()].sort((a, z) => a - z), rows = new Map(), d = new Date(now), cur = d.getUTCFullYear() * 12 + d.getUTCMonth(), sums = Array.from({ length: 12 }, () => []);
  for (const k of keys) { if (!last.has(k - 1)) continue; const y = Math.floor(k / 12), v = (last.get(k) / last.get(k - 1) - 1) * 100; if (!rows.has(y)) rows.set(y, Array(12).fill(null)); rows.get(y)[k % 12] = v; if (k !== cur) sums[k % 12].push(v); }
  return { years: [...rows].map(([y, m]) => ({ y, m })).sort((a, z) => z.y - a.y), avg: sums.map(s => (s.length ? mean(s) : null)) };
}
/** Weekly or monthly bars out of daily ones. */
export function group(b, tf) { const key = t => { const d = new Date(t); return tf === '1Month' ? d.getUTCFullYear() * 12 + d.getUTCMonth() : Math.floor((t / 864e5 + 3) / 7); }, out = []; let k = null; for (const x of b) { const z = key(x.t); if (z !== k) { k = z; out.push({ ...x }); } else { const o = out.at(-1); o.h = Math.max(o.h, x.h); o.l = Math.min(o.l, x.l); o.c = x.c; o.v += x.v || 0; } } return out; }
export function ticks(lo, hi, count = 5) { if (!(hi > lo)) return []; const raw = (hi - lo) / Math.max(1, count), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p, s = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p, out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + s * 1e-6; v += s) out.push(+v.toFixed(10)); return out; }
