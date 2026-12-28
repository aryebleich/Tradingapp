// The order desk: shared by the quick ticket on the dashboard and the full Trade page.
//  - a plain-English guide to each order type, with a small picture of where it fills;
//  - what the account holds of the symbol, and "Sell all";
//  - costs: commission, SEC and FINRA fees on sales, half the spread and expected slippage;
//  - ways to bet on a fall without a margin account (inverse funds, puts);
//  - the desk strip: price, its data source and response time, bid/ask, spread, session clock.
import { marketStatus, overnightHtml } from '../market-calendar.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (x, d = 2) => (x == null || isNaN(x) ? '-' : (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));

export const ORDER_TYPES = {
  market: { name: 'Market', short: 'Fills right away at the best price available now.',
    when: 'You want in or out now and the stock trades a lot (tight spread).', risk: 'The price is not guaranteed: in a fast market or a thinly traded stock you can pay more (or get less) than the last price.' },
  limit: { name: 'Limit', short: 'Fills only at your price or better.',
    when: 'You care more about the price than about filling right away.', risk: 'It may never fill if the price does not reach your limit.' },
  stop: { name: 'Stop (stop loss)', short: 'Waits until the price reaches your stop, then becomes a market order.',
    when: 'To limit a loss (sell stop below the price) or to buy a breakout (buy stop above).', risk: 'Once triggered it fills at the market, which can be well past your stop after a gap.' },
  stop_limit: { name: 'Stop limit', short: 'Waits for your stop price, then becomes a limit order at your limit price.',
    when: 'You want the trigger of a stop but no worse than a set price.', risk: 'If the price jumps past your limit, it may not fill at all and you stay in the position.' },
  trailing_stop: { name: 'Trailing stop', short: 'A stop that follows the price up (for a sell) by a set % or $ and never moves back.',
    when: 'To lock in gains while letting a winner run.', risk: 'Fills at the market when hit, like a stop.' },
};

// A small picture: the current price, the order's lines, and the zone where it fills.
export function orderPicture(type, side, px, limit, stop) {
  if (!(px > 0)) px = 100;
  const buy = side === 'buy', w = 260, h = 92;
  const L = +limit || (type === 'limit' || type === 'stop_limit' ? (buy ? px * 0.97 : px * 1.03) : null);
  const S = +stop || (type === 'stop' || type === 'stop_limit' ? (buy ? px * 1.03 : px * 0.97) : null);
  const vals = [px, L, S].filter(v => v > 0), hi = Math.max(...vals) * 1.01, lo = Math.min(...vals) * 0.99;
  const y = v => 8 + (hi - v) / (hi - lo || 1) * (h - 16);
  const line = (v, label, cls) => `<line x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}" class="${cls}"/><text x="${w - 4}" y="${y(v) - 3}" text-anchor="end" class="${cls}">${label} ${usd(v)}</text>`;
  let zone = '';
  if (type === 'limit' || type === 'stop_limit') zone = buy ? `<rect x="0" y="${y(L)}" width="${w}" height="${h - y(L)}" class="fillzone"/>` : `<rect x="0" y="0" width="${w}" height="${y(L)}" class="fillzone"/>`;
  return `<svg class="opic" viewBox="0 0 ${w} ${h}" role="img" aria-label="Where this order fills">${zone}${line(px, 'Now', 'now')}${L ? line(L, 'Limit', 'lim') : ''}${S ? line(S, 'Stop', 'stp') : ''}</svg>`;
}
export function guide(type, side, px, limit, stop) {
  const t = ORDER_TYPES[type] || ORDER_TYPES.market;
  const how = { market: side === 'buy' ? 'Buys at the current ask.' : 'Sells at the current bid.',
    limit: side === 'buy' ? 'Buys only at your limit or lower (shaded).' : 'Sells only at your limit or higher (shaded).',
    stop: side === 'buy' ? 'When the price rises to your stop, buys at the market.' : 'When the price falls to your stop, sells at the market.',
    stop_limit: side === 'buy' ? 'When the price rises to the stop, places a buy limit; fills in the shaded zone.' : 'When the price falls to the stop, places a sell limit; fills in the shaded zone.',
    trailing_stop: side === 'buy' ? 'Follows the price down and buys when it bounces back up by your trail.' : 'Follows the price up and sells when it drops back by your trail.' }[type] || '';
  // Stacked so it reads well in a narrow ticket: what it does, the picture, then when to use it.
  return `<div class="oguide"><div class="og-head"><span class="og-tag">${esc(t.name)}</span><span>${esc(t.short)} ${esc(how)}</span></div>
    ${type === 'trailing_stop' ? '' : `<div class="og-pic">${orderPicture(type, side, px, limit, stop)}</div>`}
    <dl class="og-facts"><div><dt>Use it when</dt><dd>${esc(t.when)}</dd></div><div><dt>Watch out</dt><dd>${esc(t.risk)}</dd></div></dl></div>`;
}
export function costBox(c, side, ownFees = false) { // ownFees: the broker sets the commission and says it in the next step (SNAP-01)
  if (!c) return '<p class="mu small-print">Enter a quantity to see what the trade costs.</p>';
  const row = (k, v, tip = '') => `<span${tip ? ` title="${esc(tip)}"` : ''}>${k}</span><span class="num">${v}</span>`;
  return `<div class="kv costs">${row('Order value', usd(c.value))}${row('Commission', ownFees ? 'Your broker\'s estimate comes next' : c.commission ? usd(c.commission) : '$0.00 (commission-free)')}
    ${side === 'sell' ? row('SEC + FINRA fees', usd(c.regulatory, 4), 'Regulatory fees on sales: SEC Section 31 and the FINRA trading activity fee') : ''}
    ${c.spread != null ? row('Spread', `${usd(c.spread, 4)} (${c.spreadBps} bps)`, 'The gap between the best bid and ask') : ''}
    ${c.halfSpread ? row('Crossing the spread', usd(c.halfSpread)) : ''}${c.slippage ? row('Expected slippage', usd(c.slippage), 'Fast markets and large orders can fill a little worse than the quote') : ''}
    ${row(ownFees ? '<b>Cost before commission</b>' : '<b>Estimated total cost</b>', `<b>${usd(c.total)}</b>`)}</div>`;
}
// The review step (UX-02 trust): the costs and fees, and the price with its source and time, shown
// before "Place order", not only in the ticket above it.
// The dollar amount box with a "$" in front and a Max button inside it (both tickets).
export function amountField(attrs = 'step="0.01" min="0"', id = '') {
  return `<span class="amtfield"><span class="amtcur" aria-hidden="true">$</span><input name="notional" type="number" inputmode="decimal" ${attrs}${id ? ` id="${id}"` : ''} placeholder="0.00"><button type="button" class="amtmax" data-max aria-label="Max: fill in your buying power (all you can sell when selling)">Max</button></span>`;
}
// The shares box with the same Max button: Max fills in the whole shares the max buys (all you hold when selling).
export function qtyField(attrs = 'min="0" step="any"', value = '') {
  return `<span class="amtfield amtqty"><input name="qty" type="number" inputmode="decimal" ${attrs} value="${esc(String(value))}" placeholder="0"><button type="button" class="amtmax" data-max aria-label="Max: the most shares your buying power buys (all you hold when selling)">Max</button></span>`;
}
// Dollars from Max turned into shares: whole shares when buying (fractions only when the order allows them),
// every share held when selling.
export function maxShares(dollars, price, { side = 'buy', hold, fractional = false } = {}) {
  if (side === 'sell') { const q = +(hold?.available ?? hold?.qty); return q > 0 ? q : 0; }
  if (!(dollars > 0) || !(price > 0)) return 0;
  const q = dollars / price;
  return fractional ? Math.floor(q * 1e4) / 1e4 : Math.floor(q);
}
// What Max fills in. Buying: the account's cash only (never margin), less 0.5% kept back for the price
// moving and fees between now and the fill. Selling: everything the account can sell, at the last price.
export const MAX_BUFFER = 0.005;
export function maxDollars({ side = 'buy', cash, buyingPower, hold, price } = {}) {
  if (side === 'sell') {
    const q = +(hold?.available ?? hold?.qty);
    if (!(q > 0) || !(price > 0)) return { value: 0, note: 'Nothing to sell in this account.' };
    const v = Math.floor(q * price * 100) / 100;
    return { value: v, note: `Max: all ${+q.toFixed(6)} shares you can sell, about ${usd(v)} at the last price.` };
  }
  // Buying: the account's buying power (the brokerage's figure; on the paper account it equals the cash).
  const bp = +(buyingPower ?? cash), c = +cash;
  if (!(bp > 0)) return { value: 0, note: 'No buying power available in this account.' };
  const v = Math.floor(bp * (1 - MAX_BUFFER) * 100) / 100;
  const margin = c >= 0 && bp > c + 0.005 ? ` This is more than your ${usd(c)} cash: above that you borrow from the brokerage on margin, which costs interest and can lose more than you put in.` : '';
  return { value: v, margin: !!margin, note: `Max: ${usd(v)} of your ${usd(bp)} buying power. 0.5% is kept back for price moves and fees.${margin}` };
}
// Wires a Max button: reads the account's buying power when tapped (always current), fills the box, explains it.
export function wireMax(root, { api, account, side, hold, price, onFill, note }) {
  const btns = [...root.querySelectorAll('[data-max], [data-frac]')]; if (!btns.length) return;
  for (const b of btns) b.onclick = async () => {
    const frac = b.dataset.frac ? +b.dataset.frac : 1;
    btns.forEach(x => (x.disabled = true));
    try {
      const a = side() === 'buy' ? await api(`/account?account=${encodeURIComponent(account())}&light=1`).catch(() => null) : null;
      const m = maxDollars({ side: side(), cash: a?.cash, buyingPower: a?.buyingPower, hold: hold(), price: price() });
      const v = frac < 1 ? Math.floor(m.value * frac * 100) / 100 : m.value;
      if (v > 0) onFill(v);
      if (note) { note.textContent = frac < 1 && v > 0 ? `${Math.round(frac * 100)}% of the max: ${usd(v)}. ${m.note}` : m.note; note.classList.toggle('warn', !!m.margin); }
    } finally { btns.forEach(x => (x.disabled = false)); }
  };
}
// Quick amounts under a dollar box: a quarter, half or three quarters of the max (wired by wireMax).
export function fracChips() {
  return `<div class="amtfracs" role="group" aria-label="Part of your buying power">${[0.25, 0.5, 0.75].map(f => `<button type="button" class="chip" data-frac="${f}">${f * 100}%</button>`).join('')}</div>`;
}
// The same tools as a compact row of links (the Home ticket).
export function toolsStrip(symbol) {
  const s = encodeURIComponent(symbol || 'SPY');
  const T = [['#/active', 'Active desk'], [`#/chart?symbol=${s}`, 'Chart'], [`#/options?symbol=${s}`, 'Options'], ['#/short', 'Short'], ['#/tradetools', 'Planning'], ['#/schedule', 'Scheduled'], ['#/signals', 'Alerts']];
  // A link that names the symbol carries its address without it (data-base), so the ticket can update it.
  return `<nav class="tkstrip" aria-label="Trade tools"><span class="mu">Trade tools</span>${T.map(([h, n]) => `<a href="${h}"${h.includes('symbol=') ? ` data-sym data-base="${h.replace(/symbol=.*$/, 'symbol=')}"` : ''}>${n}</a>`).join('')}</nav>`;
}
// The trade tools, one tap from the Trade page (the same pages as the menu's Trade tools group).
export function toolsCard(symbol) {
  const s = encodeURIComponent(symbol || 'SPY');
  const T = [['#/active', 'Active trading desk', 'Your trading day, positions and hotkeys'], [`#/chart?symbol=${s}`, `Chart ${esc(symbol || 'SPY')}`, 'Candles, indicators and drawing'],
    [`#/options?symbol=${s}`, 'Options', 'Chains, Greeks and spreads'], ['#/short', 'Short selling', 'Borrow, fees and the risks'],
    ['#/tradetools', 'Planning tools', 'Position size, risk/reward, break-even'], ['#/schedule', 'Scheduled trades', 'At a time, at the open, before the close'],
    ['#/signals', 'Alerts to trades', 'A price or signal places the order']];
  return `<div class="card tradetools-card"><h2>Trade tools</h2><div class="tooltiles">${T.map(([h, n, d]) => `<a class="tooltile" href="${h}"><b>${n}</b><span class="mu">${d}</span></a>`).join('')}</div></div>`;
}
// "Prices: <source> · <freshness> · as of <time>" under a positions table (priceInfo from GET /api/account).
export function priceLine(pi) {
  if (!pi) return '';
  return `<p class="mu small-print pos-src">Prices: ${pi.source ? `${esc(pi.source)} · ` : ''}${esc(pi.label)} · as of ${new Date(pi.at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>`;
}
export function reviewCosts(d, side) {
  if (!d?.costs) return '<p class="mu small-print rv-src">Costs could not be estimated yet. Commission and fees are shown in the ticket once there is a price.</p>';
  const at = new Date(d.at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  return `<h3 class="rv-h">Costs and fees</h3>${costBox(d.costs, side, d.brokerFees)}
    <p class="mu small-print rv-src">Price ${usd(d.price)} · ${esc(d.source || 'source unknown')} · as of ${at}. An estimate: the fill price can differ.</p>`;
}
export function holdingLine(h, symbol, side) {
  if (!h) return '';
  if (h.qty > 0) return `<p class="holdline">You own <b>${+(+h.qty).toFixed(6)}</b> ${esc(symbol)}${h.avgPrice ? ` at ${usd(h.avgPrice)} average` : ''}${h.available < h.qty ? ` · ${+(+h.available).toFixed(6)} free to sell` : ''}${side === 'sell' ? ' <button type="button" class="small ghost" id="sellAll">Sell all</button>' : ''}</p>`;
  if (h.qty < 0) return `<p class="holdline">You are short <b>${Math.abs(h.qty)}</b> ${esc(symbol)}.</p>`;
  return side === 'sell' ? `<p class="holdline">You do not own ${esc(symbol)} in this account.</p>` : '';
}
// Betting on a fall without margin: no US broker lets an account under $2,000 sell short (FINRA
// rule 4210 requires a margin account with at least $2,000 equity), so these are the alternatives.
const INVERSE = { SPY: ['SH', 'ProShares Short S&P 500 (-1x)'], VOO: ['SH', 'ProShares Short S&P 500 (-1x)'], QQQ: ['PSQ', 'ProShares Short QQQ (-1x)'], DIA: ['DOG', 'ProShares Short Dow 30 (-1x)'], IWM: ['RWM', 'ProShares Short Russell 2000 (-1x)'], XLF: ['SEF', 'ProShares Short Financials (-1x)'], TLT: ['TBF', 'ProShares Short 20+ Year Treasury (-1x)'], EEM: ['EUM', 'ProShares Short MSCI Emerging Markets (-1x)'] };
export function bearishAlternatives(symbol) {
  const inv = INVERSE[symbol];
  return `<details class="bearalt"><summary>Want to profit if ${esc(symbol)} falls? (No short selling under $2,000)</summary>
    <p class="mu">Short selling needs a margin account with at least <b>$2,000</b> (FINRA rule 4210); no US brokerage allows it in smaller or cash accounts. Ways to bet on a fall that only risk what you put in:</p>
    <ul>${inv ? `<li><b>Buy an inverse fund:</b> <a href="#/trade?symbol=${inv[0]}">${inv[0]}</a>, ${esc(inv[1])}. Rises when ${esc(symbol)} falls; best for days or weeks, it drifts over long periods.</li>` : '<li><b>Inverse funds</b> exist for the big indexes (SH for the S&amp;P 500, PSQ for the Nasdaq-100, RWM for small caps).</li>'}
      <li><b>Buy a put option</b> on ${esc(symbol)}: you can lose at most what the put cost. <a href="#/options?underlying=${encodeURIComponent(symbol)}">Open the options chain</a> (needs options approval).</li>
      <li><b>Sell what you own</b> and wait in cash.</li></ul></details>`;
}
// The strip over the ticket: price, source, response time, bid/ask, spread and the session clock.
// On Home the clock already shows the market's state, so the strip leaves it out there ({ session: false }).
export function deskStrip(d, { session = true } = {}) {
  const s = d.session, until = t => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor(m % 1440 / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`; };
  return `<div class="deskstrip">${session ? `<span class="sess ${s.open ? 'on' : ''}"><i></i>${esc((s.label || marketStatus().label))} <span class="mu">(${s.open ? `in ${until(s.nextClose)}` : `in ${until(s.nextOpen)}`})</span></span>` : ''}
    <span>Last <b class="num">${usd(d.price)}</b></span>${d.late ? `<span class="warn-t">from ${new Date(d.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: live prices are not answering</span>` : ''}${d.bid ? `<span>Bid <b class="num">${usd(d.bid)}</b> · Ask <b class="num">${usd(d.ask)}</b></span>` : ''}
    <span title="Where the price came from and how long it took">${esc(d.source)} · <b class="num">${d.latencyMs} ms</b></span>${d.orderLatency ? `<span title="Your orders: time from sending to the broker accepting it">Order ack <b class="num">${d.orderLatency.medianMs} ms</b> median</span>` : ''}</div>`;
}

// Overnight per symbol (TREND-04), shared by the quick ticket, the Trade page and the stock page.
// The broker's asset data answers for Alpaca accounts; the practice account and other brokerages
// get "check with your broker". One request per symbol and account per page load.
const OVN = new Map();
const isStock = sym => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym) && !/\d{6}[CP]\d{8}$/.test(sym);
export function overnight(api, symbol, account) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!isStock(sym)) return Promise.resolve(null);
  const brokerData = account && account !== 'paper';
  const key = (brokerData ? account : 'none') + ':' + sym;
  if (!OVN.has(key)) OVN.set(key, brokerData ? api('/alpaca/assets/' + encodeURIComponent(sym) + '/overnight?acct=' + encodeURIComponent(account)).catch(() => ({ symbol: sym, overnight: null, source: 'unknown' })) : Promise.resolve({ symbol: sym, overnight: null, source: 'unknown' }));
  return OVN.get(key);
}
// Fills el with the overnight pill once the answer is in, unless el was reused for another symbol.
export function fillOvernight(el, api, symbol, account) {
  if (!el) return;
  el.dataset.sym = symbol;
  overnight(api, symbol, account).then(v => { if (el.isConnected && el.dataset.sym === symbol) el.innerHTML = overnightHtml(v, esc); });
}
