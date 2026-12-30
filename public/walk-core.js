// A limit order that walks (E-12): it starts at the middle of the bid and the ask and moves toward the other side in
// small steps until it fills or reaches the worst price the member allows. Shared by the server and the browser. No I/O.
import { tickOf, toTick } from './order-core.js';
export const WAITS = [5, 10, 15, 30, 60, 120], MAX_STEPS = 200;
const pos = v => (Number.isFinite(+v) && +v > 0 ? +v : null), sell = s => s === 'sell';
const usable = q => pos(q?.bid) && pos(q?.ask) && +q.ask >= +q.bid;
// A step in whole price steps of the symbol (cents for a stock from $1 up).
const stepOf = (v, start, symbol) => { const t = tickOf(start, symbol); return !pos(v) ? null : t ? +(Math.round(+v / t) * t).toFixed(4) || null : +(+v).toPrecision(8); };
/** Where the order starts: the middle, rounded to the side that costs the member less. */
export const startOf = (side, q, symbol = '') => (usable(q) ? toTick((+q.bid + +q.ask) / 2, symbol, sell(side) ? 1 : -1) : null);
/** The next price, never past the worst one. */
export const nextPrice = ({ side, limit, step, worst, symbol = '' }) => (sell(side) ? Math.max(worst, toTick(limit - step, symbol) || worst) : Math.min(worst, toTick(limit + step, symbol)));
/** The price it fills at now: the ask for a buy, the bid for a sell, once the limit reaches it. Otherwise null. */
export const fillAt = ({ side, limit }, q) => (!usable(q) ? null : sell(side) ? (+q.bid >= limit - 1e-9 ? +q.bid : null) : +q.ask <= limit + 1e-9 ? +q.ask : null);
/** Ready-made steps and worst price from the spread: about ten steps to the other side, and one more spread at most. */
export function suggest(side, q, symbol = '') {
  const start = startOf(side, q, symbol); if (!start) return null; const t = tickOf(start, symbol) || start * 1e-5, half = Math.max(t, (q.ask - q.bid) / 2);
  return { step: stepOf(Math.max(t, half / 10), start, symbol), worst: toTick(sell(side) ? Math.max(t, +q.bid) : +q.ask, symbol, sell(side) ? -1 : 1), secs: 10 };
}
/** Checks the member's choices. Returns { start, step, secs, worst, steps, seconds } or throws a plain sentence. */
export function planWalk({ side, step, secs, worst, symbol = '' }, q) {
  const bad = m => { throw Object.assign(new Error(m), { status: 400 }); }, start = startOf(side, q, symbol);
  if (!start) throw Object.assign(new Error('There is no live bid and ask for this symbol right now, so there is no middle to start from. Use a limit order.'), { status: 409 });
  const t = tickOf(start, symbol), st = stepOf(step, start, symbol), w = toTick(worst, symbol);
  if (!pos(step) || !st) bad(`Enter a step${t ? ` of $${t} or more` : ''}`); if (!pos(worst) || !w) bad('Enter the worst price you accept');
  if (!WAITS.includes(+secs)) bad('Pick how long it waits between steps');
  if (sell(side) ? w > start : w < start) bad(`The worst price must be at or ${sell(side) ? 'below' : 'above'} the middle (${start})`);
  const steps = Math.ceil(Math.abs(w - start) / st - 1e-9); if (steps > MAX_STEPS) bad(`That is ${steps} steps. Use a larger step or a closer worst price (up to ${MAX_STEPS} steps).`);
  return { start, step: st, secs: +secs, worst: w, steps, seconds: steps * +secs };
}
export const lasts = s => (s < 90 ? `${s} seconds` : `about ${Math.round(s / 60)} minutes`);
