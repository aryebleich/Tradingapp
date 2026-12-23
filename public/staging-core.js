// Order lists (STAGE-01): the shape of a staged order and what a whole list does to an account.
// Shared by the server (src/trading/staging.js) and the tickets (public/pages/staging.js).
export const MAX_STAGED = 20;
// The price fields each type uses. A ticket can still hold a price typed for another type; it is never kept.
const TYPES = { market: [], limit: ['limit_price'], stop: ['stop_price'], stop_limit: ['limit_price', 'stop_price'], trailing_stop: ['trail_percent', 'trail_price'] };
const bad = m => Object.assign(new Error(m), { status: 400 });
const num = v => (v === undefined || v === null || v === '' || !Number.isFinite(+v) ? null : +v);
const yes = v => v === true || v === 'true';

// Either ticket's fields become one order that placeOrder takes. Only known fields are kept.
export function cleanStaged(b = {}) {
  const symbol = String(b.symbol || '').trim().toUpperCase(), type = b.type || 'market', cls = b.order_class || 'simple';
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(symbol)) throw bad('The list takes stocks and funds: check the symbol');
  if (!TYPES[type]) throw bad('Pick an order type');
  if (!['simple', 'bracket'].includes(cls)) throw bad('The list takes simple and bracket orders');
  const o = { symbol, side: b.side === 'sell' ? 'sell' : 'buy', type }, qty = num(b.qty), notional = num(b.notional);
  if (qty > 0) o.qty = qty; else if (notional > 0) o.notional = notional; else throw bad('Enter shares or dollars');
  for (const k of TYPES[type]) if (num(b[k]) > 0) o[k] = num(b[k]);
  if (['limit', 'stop_limit'].includes(type) && !o.limit_price) throw bad('Enter the limit price');
  if (['stop', 'stop_limit'].includes(type) && !o.stop_price) throw bad('Enter the stop price');
  o.time_in_force = ['gtc', 'opg', 'cls'].includes(b.time_in_force) ? b.time_in_force : 'day';
  if (yes(b.extended_hours)) o.extended_hours = true;
  if (o.side === 'sell' && (yes(b.allow_short) || yes(b.allowShort))) o.allowShort = true;
  if (cls === 'bracket') {
    const limit = num(b.stop_loss?.limit_price ?? b.stop_loss_limit_price);
    Object.assign(o, { order_class: 'bracket', take_profit: { limit_price: num(b.take_profit?.limit_price ?? b.take_profit_price) }, stop_loss: { stop_price: num(b.stop_loss?.stop_price ?? b.stop_loss_price), ...(limit ? { limit_price: limit } : {}) } });
  }
  return o;
}
const n2 = x => (+x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(x) < 1 ? 4 : 2 });
const usd = x => (x < 0 ? '-$' : '$') + n2(Math.abs(x));
export function lineOf(o) {
  const parts = [`${o.side === 'sell' ? (o.allowShort ? 'Sell short' : 'Sell') : 'Buy'} ${o.qty ? `${o.qty} ${o.symbol}` : `${usd(o.notional)} of ${o.symbol}`}`];
  if (o.type === 'market') parts.push('market');
  if (o.stop_price) parts.push(`stop ${usd(o.stop_price)}`);
  if (o.limit_price) parts.push(`limit ${usd(o.limit_price)}`);
  if (o.trail_percent) parts.push(`trail ${o.trail_percent}%`); else if (o.trail_price) parts.push(`trail ${usd(o.trail_price)}`);
  if (o.order_class === 'bracket') parts.push(`target ${usd(o.take_profit.limit_price)}, stop ${usd(o.stop_loss.stop_price)}`);
  if (o.time_in_force === 'gtc') parts.push('until cancelled');
  if (o.extended_hours) parts.push('extended hours');
  return parts.join(' · ');
}
// Sells go first, so their money can pay for the buys; otherwise the member's own order.
export const sendOrderOf = list => [...list].sort((a, b) => (a.order.side === 'sell' ? 0 : 1) - (b.order.side === 'sell' ? 0 : 1) || a.id - b.id);

// The whole list against the account. rows: [{ id, order, price, blocked? }] · acct: accountSummary's shape ·
// leverage(symbol). Every total is an estimate at the limit price, or at the last price for a market order.
export function combine(rows, acct, leverage = () => 1) {
  const equity = +acct.equity || 0, cash = +acct.cash || 0, after = new Map((acct.positions || []).map(p => [p.symbol, { qty: +p.qty || 0, free: +(p.qtyAvailable ?? p.qty) || 0, value: +p.value || 0 }]));
  const pct = x => (equity > 0 ? Math.round(x / equity * 1000) / 10 : null), exposure = () => [...after].reduce((t, [s, p]) => t + Math.abs(p.value) * Math.abs(leverage(s)), 0);
  const before = exposure(), out = { buys: 0, sells: 0, atStop: 0, unpriced: [], orders: [], warnings: [] }, sides = new Map(), short = new Set(); let noStop = 0;
  for (const r of sendOrderOf(rows)) {
    const o = r.order, entry = o.limit_price || o.stop_price || r.price || null, qty = o.qty || (entry ? o.notional / entry : 0), value = entry ? qty * entry : o.notional || null;
    const row = { id: r.id, text: lineOf(o), value: value == null ? null : Math.round(value * 100) / 100, blocked: r.blocked || null };
    out.orders.push(row);
    if (value == null) { out.unpriced.push(o.symbol); continue; }
    const p = after.get(o.symbol) || { qty: 0, free: 0, value: 0 }, sign = o.side === 'sell' ? -1 : 1;
    sides.set(o.symbol, (sides.get(o.symbol) || new Set()).add(o.side));
    if (sign < 0 && !o.allowShort && qty > p.free + 1e-6) row.blocked ||= p.free > 0 ? `Only ${+p.free.toFixed(6)} ${o.symbol} left to sell by then` : `There is no ${o.symbol} left to sell by then`;
    if (row.blocked) continue; // a refused order moves nothing
    if (sign < 0) { out.sells += value; if (o.allowShort && qty > Math.max(0, p.qty) + 1e-6) short.add(o.symbol); }
    else { out.buys += value; if (o.order_class === 'bracket') out.atStop += Math.max(0, entry - o.stop_loss.stop_price) * qty; else noStop++; }
    after.set(o.symbol, { qty: p.qty + sign * qty, free: p.free + sign * qty, value: p.value + sign * value });
  }
  const r2 = x => Math.round(x * 100) / 100, cashAfter = cash + out.sells - out.buys, touched = [...sides.keys()];
  Object.assign(out, { buys: r2(out.buys), sells: r2(out.sells), atStop: r2(out.atStop), cash: { before: r2(cash), after: r2(cashAfter) }, exposure: { before: pct(before), after: pct(exposure()) },
    weights: touched.map(s => ({ symbol: s, after: pct(Math.abs(after.get(s)?.value || 0)) })).filter(w => w.after > 0).sort((a, b) => b.after - a.after) });
  const W = t => out.warnings.push(t), refused = out.orders.filter(o => o.blocked).length;
  if (refused) W(`${refused} of these ${out.orders.length} orders would be refused as things stand. The others can still go.`);
  if (out.unpriced.length) W(`No price right now for ${[...new Set(out.unpriced)].join(', ')}, so the totals leave ${new Set(out.unpriced).size > 1 ? 'them' : 'it'} out.`);
  if (out.buys && cashAfter < 0 && cashAfter < cash) W(`Together the buys cost ${usd(-cashAfter)} more than the cash you will have. Later orders can be refused, or borrow on margin if it is on.`);
  else if (out.sells && out.buys > cash) W('The buys need the money from the sells. If a sell has not filled yet, a buy after it can be refused.');
  if (noStop) W(`${noStop} ${noStop === 1 ? 'buy has' : 'buys have'} no stop: the most ${noStop === 1 ? 'it' : 'each'} can lose is everything put in.`);
  for (const w of out.weights.filter(w => w.after >= 25)) W(`${w.symbol} would be ${Math.round(w.after)}% of this account.`);
  for (const [s, set] of sides) if (set.size > 1) W(`${s} is both bought and sold in this list.`);
  if (short.size) W(`${[...short].join(', ')}: a short sale has no upper limit on its loss.`);
  if (out.exposure.after > 100.5 && out.exposure.after > out.exposure.before) W(`Counting leveraged funds at their multiple, the account would behave like ${Math.round(out.exposure.after)}% invested.`);
  return out;
}
