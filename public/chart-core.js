// PRO-04 (docs/PRO_SPEC.md: C-01, C-02, C-06 to C-08, C-11 to C-14, CH-01, CH-04, CH-07): the chart's rules without a
// screen: timeframes, looks, templates and saved layouts, indicator settings, sessions and gaps, and the conditions an
// indicator alert can watch. Used by the Chart page, by the server (src/core/settings.js, src/market/ind-alerts.js) and tests.
import { CHART_PATTERNS } from './chartai.js';
import { PATTERNS } from './patterns.js';
import { byId, cleanParams, compute } from './indicators.js';
import { nyParts, isTradingDay, sessionOf, PRE_MIN, AFTER_END_MIN } from './market-calendar.js';

const SESS = new Map(), sess = day => { let s = SESS.get(day); if (s === undefined) { if (SESS.size > 9000) SESS.clear(); SESS.set(day, s = sessionOf(day)); } return s; };
const DAY = 864e5, HEX = /^#[0-9a-f]{6}$/i, uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
export { uid };

// ---------- timeframes (C-08) ----------
export const TF_MAIN = ['1Min', '5Min', '15Min', '30Min', '1Hour', '4Hour', '1Day', '1Week', '1Month'];
/** A timeframe such as 3Min or 2Hour: its length, short label and how many days are loaded first. null when it isn't one. */
export function tfInfo(tf) {
  const m = /^(\d{1,2})(Min|Hour|Day|Week|Month)$/.exec(String(tf || '')); if (!m) return null;
  const n = +m[1], u = m[2]; if (n < 1 || (u === 'Min' && n > 59) || (u === 'Hour' && n > 23) || (!['Min', 'Hour'].includes(u) && n !== 1)) return null;
  const min = u === 'Min' ? n : u === 'Hour' ? n * 60 : u === 'Day' ? 1440 : u === 'Week' ? 10080 : 43200, intraday = min < 1440;
  return { tf: `${n}${u}`, n, unit: u, min, ms: min * 60e3, intraday, label: u === 'Min' ? `${n}m` : u === 'Hour' ? `${n}h` : `1${u[0]}`, days: u === 'Day' ? 730 : u === 'Week' ? 3650 : u === 'Month' ? 7300 : Math.min(730, Math.max(5, Math.round(n * (u === 'Min' ? 1.6 : 60)))) };
}
export const tfOk = tf => !!tfInfo(tf);
/** What a person types: 3m, 45 min, 2h, 90m, D, 1W, 1M. Throws a plain sentence when it can't be used. */
export function parseTf(text) {
  if (/^\s*\d+\s*(s|secs?|seconds?|t|ticks?)\s*$/i.test(String(text || ''))) throw new Error('Seconds and tick charts need every single trade, which our price data does not include yet. The shortest bar is 1m.'); // CH-09
  const m = /^\s*(\d{0,4})\s*(minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|months?|mo|M)\s*$/i.exec(String(text || '')); if (!m) throw new Error('Type a number and a letter, such as 3m, 45m or 2h.');
  const n = +(m[1] || 1), u = m[2] === 'M' || /^mo/i.test(m[2]) ? 'Month' : { m: 'Min', h: 'Hour', d: 'Day', w: 'Week' }[m[2][0].toLowerCase()];
  const tf = u === 'Min' && n > 59 && n % 60 === 0 ? `${n / 60}Hour` : `${n}${u}`;
  if (!tfOk(tf)) throw new Error(u === 'Min' ? 'Minutes go from 1 to 59; for longer bars use hours, such as 2h.' : u === 'Hour' ? 'Hours go from 1 to 23.' : 'Days, weeks and months come one at a time: D, W or M.');
  return tf;
}

/** The view after a timeframe change: the same dates when they make 30 to 1,000 bars, otherwise the same right edge. */
export function keepRange(bars, range, n0 = 140) {
  const len = bars.length; if (!len) return { end: 0, n: n0 };
  const at = t => { let lo = 0, hi = len; while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].t <= t) lo = m + 1; else hi = m; } return lo; };
  if (!range) return { end: len, n: Math.min(len, n0) };
  const end = range.live ? len : Math.max(Math.min(len, 20), at(range.to)), k = end - at(range.from - 1);
  return { end, n: k >= 30 && k <= 1000 ? k : Math.min(len, n0) };
}

// ---------- sessions, gaps and the open bar (C-01, C-02) ----------
// New York's day and minute, quickly: the clock's offset is looked up once per day (it changes on a Sunday, when stocks don't trade).
const OFF = new Map();
export function ny(t) { const d = Math.floor(t / DAY); let o = OFF.get(d); if (o === undefined) { o = nyParts(d * DAY + DAY / 2).minutes - 720; if (OFF.size > 9000) OFF.clear(); OFF.set(d, o); } const x = t + o * 60e3, day = Math.floor(x / DAY); return { day: new Date(day * DAY).toISOString().slice(0, 10), minutes: Math.floor((x - day * DAY) / 60e3) }; }
/** 'pre', 'post' or '' (regular hours, daily bars and crypto). A bar that reaches into regular hours counts as regular. */
export function session(t, info, sym) {
  if (!info?.intraday || sym.includes('/')) return '';
  const p = ny(t), s = sess(p.day); if (!s) return 'post';
  return p.minutes >= s.close ? 'post' : p.minutes + info.min <= s.open ? 'pre' : '';
}
export const regularOnly = (bars, info, sym) => (!info?.intraday || sym.includes('/') ? bars : bars.filter(b => !session(b.t, info, sym)));
/** The place of each bar on the time axis: 0, 1, 2 with gaps hidden; by the clock with gaps shown. */
export function slots(bars, info, gaps) {
  if (!gaps || !info || info.unit === 'Month' || bars.length < 2) return null;
  const out = new Array(bars.length); let last = -1;
  for (let i = 0; i < bars.length; i++) { last = Math.max(last + 1, Math.round((bars[i].t - bars[0].t) / info.ms)); out[i] = last; }
  return out;
}
/** Whether the last bar is still being made: its time isn't over, or its day, week or month isn't. */
export function forming(bar, info, sym, now = Date.now()) {
  if (!bar || !info) return false;
  if (info.intraday) return now < bar.t + info.ms;
  const crypto = sym.includes('/'), T = t => new Date(t).toISOString().slice(0, 10), n = nyParts(now), d = T(bar.t), today = crypto ? T(now) : n.day;
  if (info.unit === 'Day') return d === today && (crypto || (isTradingDay(today) && n.minutes < sessionOf(today).close));
  if (info.unit === 'Week') return (Date.parse(today) - Date.parse(d)) / DAY < 5;
  return d.slice(0, 7) === today.slice(0, 7);
}
/** A live price put into the bars: the last bar moves, or a new one starts. Returns 'new', 'last' or '' (not for this chart). */
export function putPrice(bars, price, t, info, sym, { ext = true } = {}) {
  const z = bars.at(-1); if (!z || !(price > 0) || !info || t < z.t) return '';
  if (Math.abs(price / z.c - 1) > 0.5) return ''; // a bad print
  const crypto = sym.includes('/'), p = crypto ? null : nyParts(t);
  if (info.intraday) {
    if (!crypto && (!isTradingDay(p.day) || p.minutes < PRE_MIN || p.minutes >= AFTER_END_MIN || (!ext && session(t, { ...info, min: 0 }, sym)))) return '';
    if (t < z.t + info.ms) { z.h = Math.max(z.h, price); z.l = Math.min(z.l, price); z.c = price; return 'last'; }
    const start = z.t + Math.floor((t - z.t) / info.ms) * info.ms; bars.push({ t: start, o: price, h: price, l: price, c: price, v: 0 }); return 'new';
  }
  if (!crypto && (!isTradingDay(p.day) || p.minutes < sessionOf(p.day).open || p.minutes >= sessionOf(p.day).close)) return '';
  if (info.unit !== 'Day' || forming(z, info, sym, t)) { if (!forming(z, info, sym, t)) return ''; z.h = Math.max(z.h, price); z.l = Math.min(z.l, price); z.c = price; return 'last'; }
  const day = Date.parse(crypto ? new Date(t).toISOString().slice(0, 10) : p.day); bars.push({ t: day + z.t % DAY, o: price, h: price, l: price, c: price, v: 0 }); return 'new';
}
/** Regular hours, a chart that normally prints every bar, and nothing for ten minutes: worth saying. Never called a halt. */
export function quietMarket(bars, info, sym, now = Date.now()) {
  if (!info?.intraday || info.min > 5 || sym.includes('/') || bars.length < 40) return null;
  const p = nyParts(now), s = sessionOf(p.day); if (!s || p.minutes < s.open + 15 || p.minutes >= s.close) return null;
  const z = bars.at(-1), quiet = Math.floor((now - z.t - info.ms) / 60e3); if (quiet < 10) return null;
  const recent = bars.filter(b => !session(b.t, info, sym)).slice(-30), busy = recent.length === 30 && recent.every(b => b.v > 0);
  return busy ? quiet : null;
}

// ---------- the look (C-01, C-02, C-06, CH-04) ----------
export const TYPES = { candles: ['Candles', 'Open, high, low and close of each bar.'], hollow: ['Hollow candles', 'Hollow when the bar closed above its open. The color compares with the close before.'], volume: ['Candles by volume', 'The more shares a bar traded, the stronger its color.'], bars: ['Bars (OHLC)', 'A line from low to high with ticks for open and close.'], line: ['Line', 'One price of each bar, joined.'], area: ['Area', 'A line with the space below filled.'], baseline: ['Baseline', 'Above or below a price you choose.'],
  heikin: ['Heikin-Ashi', 'Averaged candles that smooth a trend. The crosshair shows the averaged and the real prices; orders and alerts always use real prices.'], renko: ['Renko', 'A brick each time the price moves by one brick size. Time is left out: a quiet week may add nothing.'], pnf: ['Point and figure', 'Columns of X while the price rises and O while it falls. A number or letter is the first box of a month (1 = January, C = December).'], range: ['Range bars', 'Every bar has the same height from low to high, so a busy hour makes many and a quiet week few. Worked out from the bars of the timeframe: a shorter one is closer to the real path.'] };
export const SOURCES = { close: 'Close', open: 'Open', high: 'High', low: 'Low', hl2: 'Middle (H+L)/2', hlc3: 'Typical (H+L+C)/3', ohlc4: 'Average (O+H+L+C)/4' };
export const LOOK = { type: 'candles', src: 'close', base: null, scale: 'lin', ext: true, gaps: false, up: null, down: null, wickUp: null, wickDown: null, edgeUp: null, edgeDown: null, line: null, bg: null, gridColor: null, grid: 'normal', cross: 'dash', font: 0, water: false, left: true, boxBy: 'atr', boxPts: null, boxPct: 1, boxAtr: 14, boxFrom: 'close', rev: 3, sig: false, vpKind: 'view', vpRows: 40, vpArea: 70 };
const PICK = { type: Object.keys(TYPES), src: Object.keys(SOURCES), scale: ['lin', 'log', 'pct'], grid: ['off', 'normal', 'strong'], cross: ['dash', 'dots', 'solid', 'off'], boxBy: ['atr', 'pts', 'pct'], boxFrom: ['close', 'hl'], vpKind: ['view', 'day'] }, COLOR = ['up', 'down', 'wickUp', 'wickDown', 'edgeUp', 'edgeDown', 'line', 'bg', 'gridColor'];
export function cleanLook(v) {
  const o = { ...LOOK }; if (!v || typeof v !== 'object') return o;
  for (const k in PICK) if (PICK[k].includes(v[k])) o[k] = v[k];
  for (const k of COLOR) if (HEX.test(v[k] || '')) o[k] = v[k].toLowerCase();
  for (const k of ['ext', 'gaps', 'water', 'left', 'sig']) if (typeof v[k] === 'boolean') o[k] = v[k];
  const num = (k, lo, hi, whole) => { const n = +v[k]; if (v[k] != null && v[k] !== '' && Number.isFinite(n) && n >= lo && n <= hi) o[k] = whole ? Math.round(n) : n; }; num('boxPts', 1e-6, 1e6); num('boxPct', 0.01, 50); num('boxAtr', 2, 100, true); num('rev', 1, 10, true); num('vpRows', 10, 120, true); num('vpArea', 40, 95, true);
  if (Number.isFinite(+v.base) && +v.base > 0) o.base = +v.base; if (Number.isFinite(+v.font)) o.font = Math.max(-1, Math.min(4, Math.round(+v.font)));
  return o;
}

// ---------- CH-10: comparing with other symbols, or with the same symbol in earlier years ----------
export const MAX_CMP = 4, MAX_YEARS = 20;
/** [{ sym, y }]: sym null = the chart's own symbol; y = years earlier (0 = the same dates). */
export function cleanCmp(l) {
  const out = []; for (const x of Array.isArray(l) ? l : []) { const sym = typeof x?.sym === 'string' && symOk(x.sym) ? x.sym : null, y = Number.isInteger(x?.y) && x.y > 0 && x.y <= MAX_YEARS ? x.y : 0; if ((sym || y) && !(x?.sym && !sym) && !out.some(o => o.sym === sym && o.y === y)) out.push({ sym, y }); }
  return out.slice(0, MAX_CMP);
}
export const cmpName = (c, own) => `${c.sym || own}${c.y ? `, ${c.y} year${c.y === 1 ? '' : 's'} earlier` : ''}`;
export const yearsBack = (t, y) => { if (!y) return t; const d = new Date(t); d.setUTCFullYear(d.getUTCFullYear() - y); return d.getTime(); };
/** The other one's close for each bar: the last at or before that time (y years earlier), never a later one; null where it has none. */
export function alignTo(bars, other, y = 0, gap = 12 * DAY) {
  const out = new Array(bars.length).fill(null); let j = -1;
  for (let i = 0; i < bars.length; i++) { const t = yearsBack(bars[i].t, y); while (j + 1 < other.length && other[j + 1].t <= t) j++; if (j >= 0 && t - other[j].t < gap) out[i] = other[j].c; }
  return out;
}
/** Where a range of dates starts. null = from the first price there is. */
export const SPANS_BACK = { '5D': 'Last 5 days', '1M': 'Last month', '3M': 'Last 3 months', '6M': 'Last 6 months', YTD: 'This year', '1Y': 'Last year', '5Y': 'Last 5 years', '10Y': 'Last 10 years', ALL: 'Everything there is' };
export function spanStart(k, now = Date.now()) { const d = new Date(now), m = /^(\d+)([DMY])$/.exec(k); if (k === 'YTD') return Date.UTC(d.getUTCFullYear(), 0, 1); if (!m) return null; if (m[2] === 'D') return now - (+m[1] + 2) * DAY; if (m[2] === 'Y') return yearsBack(now, +m[1]); d.setUTCMonth(d.getUTCMonth() - +m[1]); return d.getTime(); }

// ---------- indicators on the chart (C-11 to C-14, CH-07) ----------
export const MAX_STUDIES = 12, OVERLAYS = { regime: true, vol: true, pat: true, ai: false, oil: false, ord: true, ev: true, shape: false, vp: false };
export function cleanStudy(s) {
  const d = byId(s?.id); if (!d) return null;
  const o = { k: /^[a-z0-9]{6,12}$/.test(s.k || '') ? s.k : uid(), id: d.id, params: cleanParams(d.id, s.params) }, c = Array.isArray(s.c) ? s.c.slice(0, 8).map(x => (HEX.test(x || '') ? x.toLowerCase() : null)) : [];
  if (c.some(Boolean)) o.c = c; if ([1, 2, 3, 4].includes(+s.w)) o.w = +s.w; if (s.hide === true) o.hide = true; if (tfOk(s.tf)) o.tf = s.tf;
  if (typeof s.on === 'string') { const on = Object.keys(SPANS).filter(x => s.on.includes(x)).join(''); if (on && on.length < 4) o.on = on; } return o;
}
/** C-09: the kinds of bars an indicator is shown on; every kind unless the member picks some. */
export const SPANS = { m: 'Minutes', h: 'Hours', d: 'Days', w: 'Weeks and months' };
export const shown = (st, tf) => { if (st.hide) return false; if (!st.on) return true; const n = tfInfo(tf)?.min || 1440; return st.on.includes(n < 60 ? 'm' : n < 1440 ? 'h' : n === 1440 ? 'd' : 'w'); };
const LINES = new Map(), TINY = Array.from({ length: 3 }, (_, i) => ({ t: i * DAY, o: 1, h: 2, l: 1, c: 1, v: 1 }));
/** The names of an indicator's lines, in order. */
export function lineNames(id, params) { const k = id + JSON.stringify(params || {}); if (!LINES.has(k)) { if (LINES.size > 500) LINES.clear(); let n = []; try { n = compute(id, TINY, params).lines.map(l => l.name); } catch { /* one line, without a name */ } LINES.set(k, n); } return LINES.get(k); }
export const cleanStudies = l => (Array.isArray(l) ? l : []).slice(0, MAX_STUDIES).map(cleanStudy).filter(Boolean);
/** The averages, bands, RSI and MACD that used to be fixed check boxes become indicators the member can edit. */
export function fromOldInd(ind = {}) {
  const S = [['sma20', 'sma', { length: 20 }], ['sma50', 'sma', { length: 50 }], ['ema20', 'ema', { length: 20 }], ['bb', 'bb', {}], ['rsi', 'rsi', {}], ['macd', 'macd', {}]];
  return S.filter(([k]) => ind[k]).map(([, id, params]) => cleanStudy({ id, params }));
}
export const cleanOverlays = v => Object.fromEntries(Object.keys(OVERLAYS).map(k => [k, typeof v?.[k] === 'boolean' ? v[k] : k === 'shape' && v?.ai === true ? true : OVERLAYS[k]])); // `shape` was a part of `ai`
/** Values of a longer timeframe placed on shorter bars: each bar gets the last FINISHED longer bar, so nothing repaints. */
export function onLower(bars, high, values) {
  const out = new Array(bars.length).fill(null); let j = -1;
  for (let i = 0; i < bars.length; i++) { while (j + 1 < high.length && high[j + 1].t <= bars[i].t) j++; if (j > 0) out[i] = values[j - 1] ?? null; }
  return out;
}

// ---------- templates and saved layouts (CH-01, C-07) ----------
export const LAYOUTS = [1, 2, 3, 4, 6, 8], MAX_SAVED = 40, MAX_OWN = 4;
/** C-10: the member's own indicators on the chart, by the id they were saved with. */
export const cleanOwn = l => [...new Set((Array.isArray(l) ? l : []).filter(n => Number.isSafeInteger(n) && n > 0))].slice(0, MAX_OWN);
const withOwn = v => { const own = cleanOwn(v?.own); return own.length ? { own } : {}; };
const symOk = s => typeof s === 'string' && /^[A-Z0-9][A-Z0-9.\-/]{0,14}$/.test(s), name = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40), idOf = v => (/^[a-z0-9]{6,12}$/.test(v || '') ? v : uid());
export const SYM_TYPES = { all: 'Every chart', stock: 'Stocks', etf: 'ETFs', crypto: 'Crypto' };
export function cleanCharts(v) {
  const base = x => ({ id: idOf(x?.id), name: name(x?.name), look: cleanLook(x?.look), ind: cleanOverlays(x?.ind), studies: cleanStudies(x?.studies), ...withOwn(x) }), list = (l, f) => (Array.isArray(l) ? l : []).slice(0, MAX_SAVED).map(f).filter(x => x.name);
  const fav = [...new Set((Array.isArray(v?.fav) ? v.fav : []).filter(id => typeof id === 'string' && byId(id)))].slice(0, 200); // C-09: starred indicators
  const tpl = list(v?.tpl, x => ({ ...base(x), ...(tfOk(x?.tf) ? { tf: x.tf } : {}) }));
  const lay = list(v?.lay, x => { const n = LAYOUTS.includes(+x?.layout) ? +x.layout : 1, pad = (l, ok, d) => Array.from({ length: n }, (_, i) => (ok(l?.[i]) ? l[i] : d)); return { ...base(x), layout: n, tf: tfOk(x?.tf) ? x.tf : '1Day', symbols: pad(x?.symbols, symOk, 'SPY'), tfs: pad(x?.tfs, tfOk, tfOk(x?.tf) ? x.tf : '1Day'), groups: pad(x?.groups, g => [0, 1, 2, 3, 4].includes(g), 1), link: Object.fromEntries(['symbol', 'tf', 'crosshair', 'range'].map(k => [k, x?.link?.[k] === true])) }; });
  const def = {}; for (const k of Object.keys(SYM_TYPES)) if (tpl.some(t => t.id === v?.def?.[k])) def[k] = v.def[k];
  const l = v?.last, last = Number.isFinite(+l?.at) && +l.at > 0 ? { at: +l.at, look: cleanLook(l.look), ind: cleanOverlays(l.ind), studies: cleanStudies(l.studies), ...withOwn(l) } : null; // A-10: what was used last, on any device
  return { tpl, lay, def, ...(fav.length ? { fav } : {}), ...(last ? { last } : {}) };
}

// ---------- indicator alerts (C-11 to C-14) ----------
export const ALERT_MIN = 5; // minutes: shorter bars finish faster than alerts are checked
const NUM = v => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
function side(x) {
  if (x?.price === true) return { price: true };
  if (NUM(x?.v) != null && !x.id) return { v: NUM(x.v) };
  const d = byId(x?.id); if (!d) return null; const line = Math.max(0, Math.min(7, Math.round(+x.line || 0)));
  return { id: d.id, params: cleanParams(d.id, x.params), line };
}
/** One condition, checked: { tf, a, op: up | down, b }, { tf, a, div: bull | bear }, { tf, pat } (a chart pattern) or { tf, candle }. Throws a plain sentence. */
export function cleanCond(raw) {
  const bad = m => Object.assign(new Error(m), { status: 400 }), info = tfInfo(raw?.tf); if (!info) throw bad('Pick a timeframe for this alert.');
  if (info.min < ALERT_MIN) throw bad(`Indicator alerts need bars of ${ALERT_MIN} minutes or longer. Switch the chart to 5m or longer.`);
  if (raw.pat != null) { if (!Object.hasOwn(CHART_PATTERNS, String(raw.pat))) throw bad('Pick a chart pattern.'); return { tf: info.tf, pat: raw.pat }; }
  if (raw.candle != null) { if (!Object.hasOwn(PATTERNS, String(raw.candle))) throw bad('Pick a candlestick pattern.'); return { tf: info.tf, candle: raw.candle }; }
  const a = side(raw.a); if (!a || 'v' in a) throw bad('Pick what the alert watches.');
  if (raw.div) { if (a.id !== 'rsi' || !['bull', 'bear'].includes(raw.div)) throw bad('Divergence alerts work with RSI.'); return { tf: info.tf, a, div: raw.div }; }
  const b = side(raw.b); if (!b || (a.price && b.price)) throw bad('Pick what it is compared with.');
  if (!['up', 'down'].includes(raw.op)) throw bad('Pick crosses above or crosses below.');
  return { tf: info.tf, a, op: raw.op, b };
}
const short = s => { if (s.price) return 'the price'; if ('v' in s) return String(+(+s.v).toFixed(4)); const d = byId(s.id), n = d.name.replace(/ \(.*/, ''), abbr = /\(([A-Z0-9%]{2,6})\)/.exec(d.name)?.[1] || n, p = s.params || {}; const L = { macd: ['MACD', 'its signal line'], bb: ['the upper Bollinger Band', 'the middle Bollinger Band', 'the lower Bollinger Band'], ribbon: [1, 2, 3, 4, 5, 6].map(i => `the ${p[`l${i}`]}-bar average of the ribbon`) }[s.id]; const own = `${abbr}${p.length ? ` ${p.length}` : ''}`; return L?.[s.line] || (s.line ? `the ${lineNames(s.id, p)[s.line] || 'other'} line of ${own}` : own); };
/** The condition in plain words, for the list, the message and the chart. */
export function condText(c) {
  const on = `on ${tfInfo(c.tf)?.label || c.tf} bars`; if (c.pat || c.candle) return `${(CHART_PATTERNS[c.pat] || PATTERNS[c.candle]).toLowerCase()} pattern ${on} (a match, not a prediction)`; if (c.div) return `${c.div === 'bull' ? 'bullish' : 'bearish'} RSI divergence ${on}`;
  return `${short(c.a)} crosses ${c.op === 'up' ? 'above' : 'below'} ${short(c.b)} ${on}`;
}
/** The alerts offered for an indicator, in the order people use them. others: the averages also on the chart. */
export function alertChoices(st, others = [], tf = '1Day') {
  const d = byId(st.id); if (!d) return []; const T = st.tf || tf, me = (line = 0) => ({ id: st.id, params: st.params, line }), out = [], add = (label, c) => out.push({ label, cond: { tf: T, ...c } }), both = (l, a, b) => { add(`${l[0]} above ${l[1]}`, { a, op: 'up', b }); add(`${l[0]} below ${l[1]}`, { a, op: 'down', b }); };
  if (st.id === 'rsi') { add(`Rises above ${st.params.upper}`, { a: me(), op: 'up', b: { v: st.params.upper } }); add(`Falls below ${st.params.lower}`, { a: me(), op: 'down', b: { v: st.params.lower } }); add(`Comes back below ${st.params.upper}`, { a: me(), op: 'down', b: { v: st.params.upper } }); add(`Comes back above ${st.params.lower}`, { a: me(), op: 'up', b: { v: st.params.lower } }); add('Bullish divergence', { a: me(), div: 'bull' }); add('Bearish divergence', { a: me(), div: 'bear' }); }
  else if (st.id === 'macd') { both(['MACD crosses', 'its signal line'], me(0), me(1)); both(['MACD crosses', 'zero'], me(0), { v: 0 }); }
  else if (d.pane === 'price') {
    if (st.id === 'bb') { both(['Price closes', 'the upper band'], { price: true }, me(0)); both(['Price closes', 'the lower band'], { price: true }, me(2)); }
    else { const n = lineNames(st.id, st.params), one = n.length < 2 || st.id === 'supertrend'; (one ? [0] : n.map((_, i) => i).slice(0, 4)).forEach(i => both(['Price crosses', one ? 'this line' : `the “${n[i]}” line`], { price: true }, me(i))); }
    for (const o of others) if (o.k !== st.k && byId(o.id)?.group === 'Moving averages' && d.group === 'Moving averages') both(['This average crosses', short({ id: o.id, params: o.params, line: 0 })], me(0), { id: o.id, params: o.params, line: 0 });
  } else { for (const l of (d.levels || []).slice(0, 3)) both([`${short(me())} crosses`, String(l)], me(0), { v: l }); const n = lineNames(st.id, st.params); if (n.length > 1 && !/^(Volume|Hist)/i.test(n[1])) both([`“${n[0]}” crosses`, `“${n[1]}”`], me(0), me(1)); }
  return out;
}
