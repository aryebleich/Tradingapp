// Order rules shared by the server and the browser (PRO-05): one name for each state of an order, price steps,
// trailing stops, position size from risk, and what deserves a second look before an order is sent. No I/O.
export const usd = (x, d) => (x == null || !Number.isFinite(+x) ? '-' : (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: d ?? (Math.abs(x) < 1 && x ? 4 : 2) }));
const pos = v => (Number.isFinite(+v) && +v > 0 ? +v : null);
export const TYPE_NAMES = { market: 'Market', limit: 'Limit', stop: 'Stop', stop_limit: 'Stop limit', trailing_stop: 'Trailing stop' };

// ---------- states (E-16, X-06) ----------
// key: [label, final, tone]. Tone is the pill: '' waiting, ok done, bad refused, off ended without a fill.
export const STATES = {
  sent: ['Sent', false, ''], accepted: ['Accepted', false, ''], working: ['Working', false, ''], triggered: ['Triggered', false, ''], held: ['Waits for the entry', false, ''],
  partial: ['Partly filled', false, 'part'], changing: ['Change pending', false, 'part'], cancelling: ['Cancel pending', false, 'part'],
  modified: ['Changed', false, ''], filled: ['Filled', true, 'ok'], cancelled: ['Cancelled', true, 'off'], expired: ['Expired', true, 'off'], replaced: ['Replaced', true, 'off'], rejected: ['Rejected', true, 'bad'],
};
export function stateKey(raw, filled = 0) {
  const s = String(raw || '').toLowerCase().replace(/[\s-]+/g, '_');
  if (/pending_cancel/.test(s)) return 'cancelling';
  if (/pending_replace/.test(s)) return 'changing';
  if (/partial|partly/.test(s)) return /cancel/.test(s) ? 'cancelled' : 'partial';
  if (/reject|refused|fail/.test(s)) return 'rejected';
  if (/^replaced/.test(s)) return 'replaced';
  if (/cancel/.test(s)) return 'cancelled';
  if (/expire|done_for_day/.test(s)) return 'expired';
  if (/^(filled|executed|complete)/.test(s)) return 'filled';
  if (/^held/.test(s)) return 'held';
  if (/pending_new|^sent|^queued|received|submitted/.test(s)) return 'sent';
  if (/^accepted|^new$|^calculated/.test(s)) return +filled > 0 ? 'partial' : 'accepted';
  return +filled > 0 ? 'partial' : 'working';
}
export const stateName = k => STATES[k]?.[0] || String(k || '-');
export const isFinal = k => !!STATES[k]?.[1];
// An Alpaca order as one shape: state, how much filled, and the times the brokerage recorded.
export function fromAlpaca(o) {
  const qty = pos(o.qty), filled = +o.filled_qty || 0, key = stateKey(o.status, filled), T = [], add = (state, at, note = '') => at && T.push({ state, at: Date.parse(at), note });
  add('sent', o.submitted_at || o.created_at);
  if (filled > 0 && filled < (qty || Infinity)) add('partial', o.filled_at || o.updated_at, `${filled} of ${qty ?? '?'} filled${o.filled_avg_price ? ` at ${usd(+o.filled_avg_price)}` : ''}`);
  if (key === 'filled') add('filled', o.filled_at, `${filled || ''} at ${usd(+o.filled_avg_price)}`.trim());
  add('replaced', o.replaced_at); add('cancelled', o.canceled_at); add('expired', o.expired_at); add('rejected', o.failed_at, o.reject_reason || '');
  if (!isFinal(key) && !['sent', 'partial'].includes(key)) add(key, o.updated_at);
  return { id: String(o.id), symbol: o.symbol || '', side: o.side || '', type: o.type || '', state: key, label: stateName(key), final: isFinal(key), qty, filled, remaining: qty ? +Math.max(0, qty - filled).toFixed(9) : null, avgPrice: pos(o.filled_avg_price), reason: o.reject_reason || null, timeline: T.sort((a, b) => a.at - b.at) };
}

// ---------- prices ----------
// US stocks quote in cents from $1 up and in hundredths of a cent below it (SEC rule 612). Coins have no such step.
export const tickOf = (price, symbol = '') => (String(symbol).includes('/') ? null : +price >= 1 ? 0.01 : 0.0001);
export function toTick(price, symbol = '', dir = 0) {
  const t = tickOf(price, symbol); if (!(+price > 0)) return null; if (!t) return +(+price).toPrecision(8);
  const n = +price / t, r = dir < 0 ? Math.floor(n + 1e-7) : dir > 0 ? Math.ceil(n - 1e-7) : Math.round(n); return +(r * t).toFixed(t === 0.01 ? 2 : 4);
}
export const offTick = (price, symbol = '') => pos(price) != null && tickOf(price, symbol) != null && Math.abs(toTick(price, symbol) - price) > 1e-9;
// The trigger of a trailing stop from the best price since it was placed (highest for a sell, lowest for a buy).
export function trailStop({ side, water, pct, amount }, symbol = '') {
  if (!pos(water) || (!pos(pct) && !pos(amount))) return null;
  const d = pos(amount) || water * pct / 100, s = side === 'buy' ? water + d : water - d;
  return s > 0 ? toTick(s, symbol, side === 'buy' ? 1 : -1) : null;
}
export const nextWater = (side, water, px) => (!pos(water) ? px : side === 'buy' ? Math.min(water, px) : Math.max(water, px));

// ---------- size from risk (X-02) ----------
// The shares that lose `risk` dollars (or `riskPct` of the account) at the stop, never more than the money or the
// member's own limits allow. Returns { qty, byRisk, perShare, riskUsd, cappedBy, value } or { error }.
export function sizeByRisk({ side = 'buy', entry, stop, risk, riskPct, equity, power, maxOrderUsd = 0, maxPositionPct = 0, held = 0, mult = 1, step = 1 }) {
  if (!pos(entry)) return { error: 'There is no price to size from yet.' };
  if (!pos(stop)) return { error: 'Enter the stop price.' };
  if (side === 'sell' ? stop <= entry : stop >= entry) return { error: `The stop belongs ${side === 'sell' ? 'above' : 'below'} the entry price (${usd(entry)}).` };
  const riskUsd = pos(risk) || (pos(riskPct) && equity > 0 ? equity * riskPct / 100 : null);
  if (!riskUsd) return { error: 'Enter how much you are ready to lose.' };
  const perShare = Math.abs(entry - stop) * mult, down = x => Math.max(0, Math.floor(x / step + 1e-9) * step), each = entry * mult;
  const byRisk = down(riskUsd / perShare), caps = [['your risk', byRisk]];
  if (power != null && Number.isFinite(+power)) caps.push(['your buying power', down(Math.max(0, +power) / each)]);
  if (maxOrderUsd > 0) caps.push([`your ${usd(maxOrderUsd)} limit per order`, down(maxOrderUsd / each)]);
  if (maxPositionPct > 0 && equity > 0) caps.push([`your ${maxPositionPct}% limit per position`, down(Math.max(0, equity * maxPositionPct / 100 - Math.abs(held) * each) / each)]);
  const [cappedBy, q] = caps.reduce((a, b) => (b[1] < a[1] ? b : a)), qty = +q.toFixed(9);
  return { qty, byRisk, perShare, riskUsd, cappedBy: cappedBy === 'your risk' ? null : cappedBy, value: qty * each, loss: qty * perShare };
}

// ---------- a second look (E-01 to E-05, X-07) ----------
export const PROTECT = { bandPct: 10, bandMode: 'confirm', spreadPct: 1, haltPause: true };
// How far a limit is through the market, in percent: the side that gives money away. null when it is not.
export function throughMarket({ side, limit }, ref) {
  if (!pos(limit) || !pos(ref)) return null;
  const p = (side === 'sell' ? ref - limit : limit - ref) / ref * 100; return p > 0 ? p : null;
}
export const spreadOf = (bid, ask) => (pos(bid) && pos(ask) && ask > bid ? (ask - bid) / ((ask + bid) / 2) * 100 : null);
// o: { symbol, side, type, limit, stop, trailPct, trailAmt, extended }. d: { price, bid, ask, open, halted, paper, guard }.
// Each: { key, level: 'stop' (a tick is asked) | 'look' | 'info', text }.
export function warningsOf(o, d) {
  const out = [], add = (key, level, text) => out.push({ key, level, text }), g = { ...PROTECT, ...(d.guard || {}) }, buy = o.side !== 'sell', px = pos(d.price), crypto = String(o.symbol || '').includes('/');
  const spread = spreadOf(d.bid, d.ask), type = o.type || 'market', takes = type === 'market';
  if (d.halted) add('halt', 'stop', `Trading in ${o.symbol} is halted${d.halted.reason ? ` (${d.halted.reason})` : ''}. An order sent now waits, and can fill far from this price when trading starts again.`);
  if (takes && !crypto && d.open === false) add('closed', 'look', d.paper ? 'The market is closed. The practice account fills this now at the last price; at a real brokerage it waits for the next open and can fill at a different price. A limit order sets the worst price you accept.' : 'The market is closed. This order waits for the next open and fills at the price then, which can be far from the last one. A limit order sets the worst price you accept.');
  if (spread != null && g.spreadPct > 0 && spread >= g.spreadPct && d.open !== false) add('spread', takes ? 'stop' : 'look', `The spread is wide: ${usd(d.bid)} to ${usd(d.ask)} (${spread.toFixed(spread < 10 ? 2 : 0)}%).${takes ? ' A market order pays all of it. A limit order between the two usually costs less.' : ''}`);
  const far = type === 'limit' ? throughMarket(o, px) : null;
  if (far != null && g.bandPct > 0 && far >= g.bandPct) add('band', 'stop', `Your limit is ${far.toFixed(1)}% ${buy ? 'above' : 'below'} the last price (${usd(px)}). It ${buy ? 'can buy at up to' : 'can sell for as little as'} ${usd(o.limit)}. Check for a typing slip.`);
  else if (far != null && far > 0.05 && d.open !== false) add('marketable', 'info', `This limit is already ${buy ? 'at or above the ask' : 'at or below the bid'}, so it can fill right away.`);
  if (type === 'stop' || type === 'stop_limit') {
    const s = pos(o.stop), l = pos(o.limit);
    if (s && px && (buy ? s <= px : s >= px)) add('stopside', 'stop', `A ${buy ? 'buy' : 'sell'} stop belongs ${buy ? 'above' : 'below'} the last price (${usd(px)}). At ${usd(s)} it triggers right away.`);
    if (type === 'stop_limit' && s && l && (buy ? l < s : l > s)) add('limitside', 'look', `With the limit ${buy ? 'below' : 'above'} the stop, the order starts at ${usd(s)} but only fills if the price comes back to ${usd(l)}. Most people set the limit ${buy ? 'a little above' : 'a little below'} the stop.`);
    if (type === 'stop' && s) add('gap', 'info', `If the price jumps past ${usd(s)} (overnight news, for example), this fills at the next price, which can be well ${buy ? 'above' : 'below'} your stop.`);
    if (type === 'stop_limit' && s && l && !(buy ? l < s : l > s)) add('nofill', 'info', `If the price jumps past ${usd(l)}, this order does not fill and you ${buy ? 'stay out' : 'keep the shares'}.`);
  }
  if (type === 'trailing_stop' && px) {
    const at = trailStop({ side: o.side, water: px, pct: o.trailPct, amount: o.trailAmt }, o.symbol);
    if (at) add('trail', 'info', `The trigger starts at ${usd(at)} and moves ${buy ? 'down as the price falls' : 'up as the price rises'}, never back. A gap can fill past it.`);
    if (pos(o.trailPct) && o.trailPct < 0.5) add('tight', 'look', 'A trail under 0.5% is inside the normal wiggle of most stocks and may trigger within minutes.');
  }
  for (const [n, v] of [['limit', o.limit], ['stop', o.stop]]) if (offTick(v, o.symbol)) add('tick', 'look', `Prices ${v >= 1 ? 'from $1 up move in whole cents' : 'under $1 move in steps of $0.0001'}: the ${n} becomes ${usd(toTick(v, o.symbol))}.`);
  return out;
}
// What is written on an order's line and row: "Sell stop · 10 @ $95.00".
export function orderText(o) {
  const t = TYPE_NAMES[o.type] || o.type || 'Order', trail = o.trailPct ? `${+o.trailPct}%` : o.trailPrice ? usd(o.trailPrice) : '';
  const px = [o.limitPrice && (o.type === 'stop_limit' ? `limit ${usd(o.limitPrice)}` : usd(o.limitPrice)), o.stopPrice && (o.type === 'stop_limit' ? `stop ${usd(o.stopPrice)}` : usd(o.stopPrice)), trail && `trail ${trail}`].filter(Boolean);
  return `${o.side === 'sell' ? 'Sell' : 'Buy'} ${t.toLowerCase()} · ${o.qty ?? ''}${px.length ? ' @ ' + px.join(', ') : ''}`;
}
