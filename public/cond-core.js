// Conditional orders (E-08): the conditions, their words and their check, shared by the page and the server.
// Every condition must be true at the same check. A value that is missing never counts as true.
import { sma, ema, rsi } from './indicators.js';
export const KINDS = { price: 'A price', indicator: 'An indicator', move: "Another symbol's move today", time: 'Time of day' };
export const STUDIES = { rsi: 'RSI', sma: 'Price against its simple average', ema: 'Price against its exponential average' };
export const MAX_CONDS = 3, MAX_DAYS = 90;
const bad = m => { throw Object.assign(new Error(m), { status: 400 }); };
const SYM = /^[A-Z][A-Z0-9.]{0,9}(\/USD)?$/;
const sym = v => { const s = String(v || '').trim().toUpperCase(); return SYM.test(s) ? s : bad('Check the symbol in the condition'); };
const dir = v => (v === 'below' ? 'below' : v === 'above' ? 'above' : bad('Pick above or below'));
const num = (v, lo, hi, m) => { const n = v === '' || v == null ? NaN : +v; return Number.isFinite(n) && n >= lo && n <= hi ? n : bad(m); };
export const usd = v => '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 ? 6 : 2 });
export const clock = m => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'a.m.' : 'p.m.'}`;
/** One condition, cleaned. Throws a plain message. */
export function cleanCond(c = {}, crypto = false) {
  if (c.kind === 'price') return { kind: 'price', symbol: sym(c.symbol), dir: dir(c.dir), value: num(c.value, 1e-6, 1e7, 'Enter the price for the condition') };
  if (c.kind === 'move') return { kind: 'move', symbol: sym(c.symbol), dir: dir(c.dir), value: num(c.value, -90, 500, 'Enter the move in percent, such as 1 or -1.5') };
  if (c.kind === 'indicator') {
    const study = Object.hasOwn(STUDIES, c.study) ? c.study : bad('Pick an indicator'), n = Math.round(num(c.n, 2, 200, 'Use 2 to 200 days for the indicator'));
    return { kind: 'indicator', symbol: sym(c.symbol), study, n, dir: dir(c.dir), ...(study === 'rsi' ? { value: num(c.value, 1, 99, 'Enter an RSI level from 1 to 99') } : {}) };
  }
  if (c.kind === 'time') {
    const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(c.at || '')); if (!m) bad('Enter a time, New York time');
    const at = +m[1] * 60 + +m[2]; if (!crypto && (at < 570 || at > 955)) bad('Pick a time from 9:30 a.m. to 3:55 p.m., New York time');
    return { kind: 'time', at: `${String(+m[1]).padStart(2, '0')}:${m[2]}` };
  }
  return bad('Pick a condition');
}
export function cleanConds(list, crypto) {
  if (!Array.isArray(list) || !list.length) bad('Add a condition');
  if (list.length > MAX_CONDS) bad(`Up to ${MAX_CONDS} conditions`);
  return list.map(c => cleanCond(c, crypto));
}
const minutes = c => +c.at.slice(0, 2) * 60 + +c.at.slice(3);
/** The condition in words: "AAPL is above $210.00". */
export function condText(c) {
  if (c.kind === 'price') return `${c.symbol} is ${c.dir} ${usd(c.value)}`;
  if (c.kind === 'move') return `${c.symbol} is ${c.dir} ${c.value > 0 ? '+' : ''}${c.value}% for the day`;
  if (c.kind === 'indicator') return c.study === 'rsi' ? `RSI (${c.n} days) of ${c.symbol} is ${c.dir} ${c.value}` : `${c.symbol} is ${c.dir} its ${c.n}-day ${c.study === 'sma' ? 'simple' : 'exponential'} average`;
  return `it is ${clock(minutes(c))} or later, New York time`;
}
const side = (c, v, level) => (c.dir === 'above' ? v > level : v < level);
/** One look. x: { price, closes (daily, before today), min (New York minutes) }. Returns { met, text }. */
export function look(c, x = {}) {
  if (c.kind === 'time') return { met: x.min >= minutes(c), text: `${clock(x.min)}` };
  if (!(x.price > 0)) return { met: false, text: `${c.symbol}: no price` };
  if (c.kind === 'price') return { met: side(c, x.price, c.value), text: `${c.symbol} ${usd(x.price)}` };
  const closes = x.closes || [];
  if (c.kind === 'move') {
    const prev = closes.at(-1); if (!(prev > 0)) return { met: false, text: `${c.symbol}: no close from the day before` };
    const pct = (x.price / prev - 1) * 100; return { met: side(c, pct, c.value), text: `${c.symbol} ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` };
  }
  if (closes.length < c.n + 1) return { met: false, text: `${c.symbol}: not enough daily prices` };
  const s = [...closes, x.price], v = { rsi, sma, ema }[c.study](s, c.n).at(-1); if (!Number.isFinite(v)) return { met: false, text: `${c.symbol}: no reading` };
  return c.study === 'rsi' ? { met: side(c, v, c.value), text: `${c.symbol} RSI ${v.toFixed(1)}` } : { met: side(c, x.price, v), text: `${c.symbol} ${usd(x.price)}, average ${usd(v)}` };
}
export function orderText(o) { return `${o.side === 'sell' ? 'Sell' : 'Buy'} ${+o.qty} ${o.symbol} ${o.type === 'limit' ? `at ${usd(o.limit_price)} or better` : 'at the market price'}`; }
