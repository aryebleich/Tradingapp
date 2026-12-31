// X-08: how each order filled: the price expected when it was sent, the price it got, the difference in cents and basis
// points, and how long the broker took to answer and to fill. Read from the execution log (execution.js), a month at a
// time, with sums by broker, order type and time of day. What the log doesn't hold is left empty, never estimated.
import { all, one } from '../core/db.js';
import { nyTime, nyAt } from '../core/time.js';
import { sessionOf } from '../../public/market-calendar.js';

const DAY = 864e5, OLD = 60e3, WIDE = 0.05, ROWS = 20000;
const OPTION = /^[A-Z]{1,6}\d{6}[CP]\d{8}$/;
export const TYPE_NAMES = { market: 'Market', limit: 'Limit', stop: 'Stop', stop_limit: 'Stop limit', trailing_stop: 'Trailing stop', walk: 'Walking limit' };
/** The order's type: written in the log since X-08; older practice orders carry it in their source ("paper-limit"). */
export const typeOf = s => { const t = s?.type || (/^paper-(.+)$/.exec(s?.source || '') || [])[1]; return TYPE_NAMES[t] ? t : null; };
/** The price the member could expect when it was sent: the other side of the quote; a limit when that is better for them; a stop's own price. */
export function expectedPrice(s) {
  const type = typeOf(s), q = s?.quote || {}, buy = s?.side !== 'sell', lim = +s?.limitPrice || 0;
  if (/stop/.test(type || '') && !/^paper-/.test(s.source || '')) return +s.stopPrice > 0 && type === 'stop' ? { price: +s.stopPrice, from: 'its stop price' } : { why: 'its price was not fixed when it was sent' };
  const age = (q.capturedAt || s?.at) - Date.parse(q.quoteTime || ''), side = buy ? q.ask : q.bid, both = q.bid > 0 && q.ask >= q.bid;
  const usable = side > 0 && !(age > OLD) && !(both && (q.ask - q.bid) / ((q.ask + q.bid) / 2) > WIDE);
  if (lim > 0) return usable && (buy ? side < lim : side > lim) ? { price: side, from: buy ? 'the ask' : 'the bid' } : { price: lim, from: 'its limit' };
  if (usable) return { price: side, from: buy ? 'the ask' : 'the bid' };
  if (q.last > 0 && !(q.bid > 0) && !(q.ask > 0)) return { price: q.last, from: 'the last price' };
  return { why: 'no usable price was recorded when it was sent' };
}
export const HOURS = ['Before the open', 'First half hour', 'Morning', 'Midday to 3:30', 'Last half hour', 'After the close', 'Crypto and closed days'];
export function hourOf(symbol, at) {
  const n = nyTime(at), s = sessionOf(n.day); if (String(symbol).includes('/') || !s) return HOURS[6];
  const m = n.minutes; return HOURS[m < s.open ? 0 : m < s.open + 30 ? 1 : m >= s.close ? 5 : m >= s.close - 30 ? 4 : m < 720 ? 2 : 3];
}
/** One filled order. slip is positive when the fill was worse than expected. */
export function measure(sent, ack, fill) {
  const x = sent ? expectedPrice(sent) : { why: 'it was not sent from Brightolio' }, buy = fill.side !== 'sell', each = OPTION.test(fill.symbol || '') ? 100 : 1;
  const qty = +fill.qty || (sent?.notional > 0 ? sent.notional / fill.price : 0), gap = x.price ? (buy ? fill.price - x.price : x.price - fill.price) : null;
  const ms = t => (sent && t >= sent.at ? t - sent.at : null);
  return { symbol: fill.symbol, side: fill.side, venue: fill.venue, type: typeOf(sent), at: sent?.at || fill.at, hour: hourOf(fill.symbol, fill.at), qty, price: +fill.price, expected: x.price ?? null, from: x.from || null, why: x.why || null,
    cents: gap == null ? null : +(gap * 100).toFixed(2), bps: gap == null ? null : +(gap / x.price * 1e4).toFixed(2), cost: gap == null ? null : gap * qty * each, value: x.price ? x.price * qty * each : 0, ackMs: ms(ack?.at), fillMs: ms(fill.at) };
}
const mid = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return Math.round(s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2); };
function sum(l) {
  const m = l.filter(x => x.cost != null), v = m.reduce((t, x) => t + x.value, 0), c = m.reduce((t, x) => t + x.cost, 0);
  return { orders: l.length, measured: m.length, cost: +c.toFixed(2), bps: v ? +(c / v * 1e4).toFixed(2) : null, better: m.filter(x => x.cost < -1e-9).length, worse: m.filter(x => x.cost > 1e-9).length, ackMs: mid(l.map(x => x.ackMs).filter(x => x != null)), fillMs: mid(l.map(x => x.fillMs).filter(x => x != null)) };
}
const group = (l, key, order) => { const by = new Map(); for (const x of l) { const k = key(x); if (!by.has(k)) by.set(k, []); by.get(k).push(x); } const out = [...by].map(([name, r]) => ({ name, ...sum(r) })); return order ? out.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)) : out.sort((a, b) => b.orders - a.orders); };
const next = m => { const [y, k] = m.split('-').map(Number); return k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, '0')}`; };

/** One New York month. practice: the simulated fills, never mixed with brokerage ones. */
export async function quality(userId, { month, practice = false, names = {} } = {}, t = Date.now()) {
  const now = nyTime(t).day.slice(0, 7), first = await one('SELECT MIN(at) at FROM exec_audit WHERE user_id = ?', userId), months = [];
  for (let m = first?.at ? nyTime(first.at).day.slice(0, 7) : now; m <= now; m = next(m)) months.unshift(m);
  const pick = months.includes(month) ? month : now, from = nyAt(pick + '-01', 0), to = nyAt(next(pick) + '-01', 0);
  // An order can fill weeks after it was sent, and a fill can reach the log some days late.
  const rows = await all("SELECT data FROM exec_audit WHERE user_id = ? AND kind IN ('order', 'fill') AND at >= ? AND at < ? ORDER BY id DESC LIMIT ?", userId, from - 95 * DAY, to + 10 * DAY, ROWS);
  const sent = new Map(), ack = new Map(), fills = new Map();
  for (const r of rows) {
    const d = JSON.parse(r.data); if (!d.orderRef) continue;
    if (d.event === 'sent') sent.set(d.orderRef, d);
    else if (d.event === 'accepted' || (d.event === 'filled' && !d.filledAt)) ack.set(d.orderRef, d);
    if (d.event === 'filled' && d.price > 0 && !fills.has(d.orderRef)) fills.set(d.orderRef, d);
  }
  const list = [...fills].filter(([, f]) => f.at >= from && f.at < to && (f.venue === 'paper') === !!practice).map(([ref, f]) => measure(sent.get(ref), ack.get(ref), f)).sort((a, b) => b.at - a.at);
  const named = v => (v === 'paper' ? 'Practice account' : names[v] || v || 'Unknown');
  return { month: pick, months: months.slice(0, 24), practice: !!practice, total: sum(list), partial: rows.length === ROWS,
    byBroker: group(list, x => named(x.venue)), byType: group(list, x => TYPE_NAMES[x.type] || 'Not recorded'), byHour: group(list, x => x.hour, HOURS),
    orders: list.slice(0, 50).map(x => ({ ...x, venue: named(x.venue), type: TYPE_NAMES[x.type] || null, cost: x.cost == null ? null : +x.cost.toFixed(2), value: undefined })) };
}
