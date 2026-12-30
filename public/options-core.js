// The options math (PRO-08), one copy for the page and the server: prices and Greeks, profit and loss of any set of
// legs on any date, chances, strategies with their settings, and what a chain says (put/call ratio, max pain, smile).
// No network, no page. Volatility (iv) is a fraction here: 0.32 = 32%.
// A leg: { kind: 'call'|'put'|'stock', side: 'buy'|'sell', qty, strike, expiration, premium (a share), iv, symbol, bid, ask }.
export const RATE = 0.04, DAY = 864e5;
const r2 = x => Math.round(x * 100) / 100, sum = (l, f) => l.reduce((a, x) => a + f(x), 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const npdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
export const expiryAt = exp => Date.parse(exp + 'T20:00:00Z');
export const daysTo = (exp, t = Date.now()) => Math.max(0, (expiryAt(exp) - t) / DAY);

// Black-Scholes with every Greek. theta is per calendar day, vega per 1 point of volatility, rho per 1 point of interest.
export function greeks(S, K, T, iv, type) {
  if (!(S > 0 && K > 0)) return null;
  const call = type === 'call';
  if (T <= 0 || !(iv > 0)) { const itm = call ? S > K : S < K; return { price: Math.max(0, call ? S - K : K - S), delta: itm ? (call ? 1 : -1) : 0, gamma: 0, theta: 0, vega: 0, rho: 0, probItm: itm ? 1 : 0 }; }
  const sq = Math.sqrt(T), d1 = (Math.log(S / K) + (RATE + iv * iv / 2) * T) / (iv * sq), d2 = d1 - iv * sq, disc = Math.exp(-RATE * T);
  const price = call ? S * ncdf(d1) - K * disc * ncdf(d2) : K * disc * ncdf(-d2) - S * ncdf(-d1);
  const theta = (-(S * npdf(d1) * iv) / (2 * sq) - (call ? 1 : -1) * RATE * K * disc * ncdf(call ? d2 : -d2)) / 365;
  return { price, delta: call ? ncdf(d1) : ncdf(d1) - 1, gamma: npdf(d1) / (S * iv * sq), theta, vega: S * npdf(d1) * sq / 100, rho: (call ? 1 : -1) * K * T * disc * ncdf(call ? d2 : -d2) / 100, probItm: call ? ncdf(d2) : ncdf(-d2) };
}
export const value = (S, K, T, iv, type) => (S <= 0 ? (type === 'call' ? 0 : K * Math.exp(-RATE * Math.max(0, T))) : greeks(S, K, T, iv, type).price);

// ---------- chances (O-06): a model that assumes roughly normal price moves with the given volatility ----------
/** Chance the price ends above a level. */
export const probAbove = (S, X, T, iv) => (X <= 0 ? 1 : T <= 0 || !(iv > 0) ? (S > X ? 1 : 0) : ncdf((Math.log(S / X) + (RATE - iv * iv / 2) * T) / (iv * Math.sqrt(T))));
/** Chance the price touches a level at any time before the date. */
export function probTouch(S, X, T, iv) {
  if (X === S) return 1; if (T <= 0 || !(iv > 0) || !(X > 0)) return 0;
  const b = Math.log(X / S), m = RATE - iv * iv / 2, s = iv * Math.sqrt(T), u = b > 0 ? 1 : -1;
  return clamp(ncdf(u * (m * T - b) / s) + Math.exp(2 * m * b / (iv * iv)) * ncdf(u * (-b - m * T) / s), 0, 1);
}
/** One standard deviation of price by the date: about two times in three the price ends inside it. */
export const expectedMove = (S, iv, days) => (iv > 0 && days >= 0 ? S * iv * Math.sqrt(days / 365) : null);

// ---------- a set of legs ----------
export const sign = l => (l.side === 'sell' ? -1 : 1), shares = l => l.qty * (l.kind === 'stock' ? 1 : 100), isOpt = l => l.kind !== 'stock';
export const expirations = legs => [...new Set(legs.filter(isOpt).map(l => l.expiration))].filter(Boolean).sort();
/** The date the graph ends on: the first expiration. Later legs still have value then, which comes from the model. */
export const endOf = legs => { const e = expirations(legs)[0]; return e ? expiryAt(e) : null; };
export const legValue = (l, S, t, shift = 0) => (l.kind === 'stock' ? S : value(S, l.strike, (expiryAt(l.expiration) - t) / DAY / 365, Math.max(0.01, (l.iv || 0.3) + shift), l.kind));
export const contractsOf = legs => sum(legs.filter(isOpt), l => l.qty);
/** Fees to open, and to close again before the end. */
const feesOf = (legs, fee, t) => (fee > 0 ? fee * contractsOf(legs) * (t < (endOf(legs) ?? 0) ? 2 : 1) : 0);
/** Profit or loss in dollars at a price and time. shift = change of volatility as a fraction, for what is still alive. */
export const pnlAt = (legs, S, t, { shift = 0, fee = 0 } = {}) => sum(legs, l => sign(l) * shares(l) * (legValue(l, S, t, shift) - (l.premium || 0))) - feesOf(legs, fee, t);
/** Dollars received (+) or paid (-) to open. */
export const netCredit = legs => -sum(legs, l => sign(l) * shares(l) * (l.premium || 0));

/** Sold calls and puts that nothing in the position covers. */
export function uncovered(legs) {
  const out = { calls: 0, puts: 0 };
  for (const kind of ['call', 'put']) {
    let free = Math.max(0, sum(legs.filter(l => l.kind === 'stock'), l => sign(l) * l.qty) * (kind === 'call' ? 1 : -1)) / 100;
    const long = legs.filter(l => l.kind === kind && l.side !== 'sell').map(l => ({ e: l.expiration, n: l.qty }));
    // The shortest-lived sold leg first; it takes the shortest bought leg that lives at least as long.
    for (const l of legs.filter(x => x.kind === kind && x.side === 'sell').sort((a, b) => a.expiration.localeCompare(b.expiration))) {
      let n = l.qty; const s = Math.min(n, Math.floor(free)); n -= s; free -= s;
      for (const b of long.filter(x => x.e >= l.expiration).sort((a, c) => a.e.localeCompare(c.e))) { const k = Math.min(n, b.n); n -= k; b.n -= k; if (!n) break; }
      out[kind + 's'] += n;
    }
  }
  return out;
}

const levelsOf = (legs, S) => { const ks = legs.filter(isOpt).map(l => l.strike).filter(k => k > 0), top = Math.max(S, ...ks) * 3; return { ks: [...new Set(ks)].sort((a, b) => a - b), top }; };
/** Everything about a position at the end date: cost, the most it can make and lose, breakevens and the chance of profit. */
export function read(legs, S, { t = Date.now(), fee = 0, shift = 0 } = {}) {
  const end = endOf(legs) ?? t, { ks, top } = levelsOf(legs, S), f = x => pnlAt(legs, x, end, { fee, shift }), one = expirations(legs).length < 2;
  // Straight lines between strikes when everything ends together; otherwise a fine grid.
  const xs = [0, ...ks, S, top]; if (!one) for (let i = 1; i < 400; i++) xs.push(top * i / 400);
  xs.sort((a, b) => a - b); const ys = xs.map(f);
  const up = sum(legs.filter(l => l.kind !== 'put'), l => sign(l) * shares(l)), bare = uncovered(legs);
  const be = [];
  for (let i = 1; i < xs.length; i++) if (ys[i - 1] < 0 !== ys[i] < 0 && Math.abs(ys[i] - ys[i - 1]) > 1e-9) { let a = xs[i - 1], b = xs[i], ya = ys[i - 1]; for (let k = 0; k < 50; k++) { const m = (a + b) / 2, y = f(m); if (y < 0 === ya < 0) { a = m; ya = y; } else b = m; } be.push(r2((a + b) / 2)); }
  // Past the highest price looked at, the line rises or falls for good.
  if (up && ys.at(-1) < 0 !== up < 0) { const x = r2(top - ys.at(-1) / up); if (x > top) be.push(x); }
  const open = up < 0 || (!one && bare.calls > 0);
  return {
    net: r2(netCredit(legs)), maxProfit: up > 0 ? 'unlimited' : r2(Math.max(...ys)), maxLoss: open ? 'unlimited' : r2(Math.min(...ys)), breakevens: [...new Set(be)], uncovered: bare,
    probProfit: r2(chanceOf(legs, S, { t, fee, shift, be }) * 100), days: Math.max(0, (end - t) / DAY), end, modeled: !one,
  };
}
/** The volatility the chances use: that of the legs, weighted by how much each one moves with it. */
export function ivOf(legs, S, t = Date.now()) { let w = 0, v = 0; for (const l of legs.filter(isOpt)) { const g = greeks(S, l.strike, daysTo(l.expiration, t) / 365, l.iv || 0.3, l.kind), x = Math.max(1e-6, (g?.vega || 0)) * l.qty; w += x; v += x * (l.iv || 0.3); } return w ? v / w : 0.3; }
/** Chance the position makes money at the end date. */
export function chanceOf(legs, S, { t = Date.now(), fee = 0, shift = 0, be } = {}) {
  const end = endOf(legs); if (end == null) return 0; const T = (end - t) / DAY / 365, iv = Math.max(0.01, ivOf(legs, S, t) + shift), f = x => pnlAt(legs, x, end, { fee, shift });
  const cut = [0, ...(be || read(legs, S, { t, fee, shift }).breakevens), Infinity]; let p = 0;
  for (let i = 1; i < cut.length; i++) { const a = cut[i - 1], b = cut[i], m = b === Infinity ? Math.max(a * 1.5, S * 1.5) : (a + b) / 2; if (f(m) > 0) p += probAbove(S, a, T, iv) - (b === Infinity ? 0 : probAbove(S, b, T, iv)); }
  return clamp(p, 0, 1);
}
/** Greeks of the whole position, in dollars where a person thinks in dollars. */
export function totals(legs, S, t = Date.now(), shift = 0) {
  const o = { delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0 };
  for (const l of legs) { const n = sign(l) * shares(l); if (l.kind === 'stock') { o.delta += n; continue; } const g = greeks(S, l.strike, (expiryAt(l.expiration) - t) / DAY / 365, Math.max(0.01, (l.iv || 0.3) + shift), l.kind); for (const k in o) o[k] += n * g[k]; }
  return o;
}
const usd = v => '$' + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0 });
/** One line of meaning for each Greek (O-03). */
export function greekWords(g) {
  const way = (v, a, b) => (v >= 0 ? a : b), small = v => Math.abs(v) < 0.005;
  return {
    delta: small(g.delta) ? 'Hardly moves with a small change in the stock' : `${way(g.delta, 'Gains', 'Loses')} about ${usd(g.delta)} if the stock rises $1, like ${way(g.delta, 'owning', 'being short')} ${Math.abs(r2(g.delta)).toLocaleString('en-US')} shares`,
    gamma: small(g.gamma) ? 'Delta stays about the same' : `Delta ${way(g.gamma, 'rises', 'falls')} by about ${Math.abs(r2(g.gamma)).toLocaleString('en-US')} for each $1 the stock rises`,
    theta: small(g.theta) ? 'Time passing changes little' : `${way(g.theta, 'Gains', 'Loses')} about ${usd(g.theta)} a day from time decay`,
    vega: small(g.vega) ? 'Volatility changes little' : `${way(g.vega, 'Gains', 'Loses')} about ${usd(g.vega)} if implied volatility rises 1 point`,
    rho: small(g.rho) ? 'Interest rates change little' : `${way(g.rho, 'Gains', 'Loses')} about ${usd(g.rho)} if interest rates rise 1 point`,
  };
}
/** The lines of the risk graph: today (or the chosen day), a middle date and the end. */
export function curve(legs, S, { t = Date.now(), at = t, shift = 0, fee = 0, lo, hi, n = 121 } = {}) {
  const end = endOf(legs) ?? t, xs = Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1)); for (const l of legs) if (l.strike > lo && l.strike < hi) xs.push(l.strike); xs.sort((a, b) => a - b);
  const line = (when, s) => xs.map(x => pnlAt(legs, x, when, { shift: s, fee })), when = Math.min(at, end);
  return { xs, day: line(when, shift), mid: line((when + end) / 2, shift), end: line(end, shift), midAt: (when + end) / 2, endAt: end };
}
/** Prices worth showing: every strike and breakeven, and the expected move, with room at both sides. */
export function rangeOf(legs, S, { be = [], move = 0 } = {}) { const p = [S, ...legs.filter(isOpt).map(l => l.strike), ...be.filter(b => b < S * 1.6 && b > S * 0.4), S + move * 1.6, S - move * 1.6], a = Math.min(...p), b = Math.max(...p), pad = Math.max((b - a) * 0.12, S * 0.04); return { lo: Math.max(0.01, a - pad), hi: b + pad }; }
/** Profit and loss by price (rows) and date (columns). */
export function grid(legs, S, { t = Date.now(), fee = 0, shift = 0, lo, hi, rows = 11, cols = 5 } = {}) {
  const end = endOf(legs) ?? t, when = [...new Set(Array.from({ length: cols }, (_, i) => Math.round(t + (end - t) * i / (cols - 1))))], ps = Array.from({ length: rows }, (_, i) => hi - (hi - lo) * i / (rows - 1)).concat(S).sort((a, b) => b - a);
  return { when, rows: ps.map(p => ({ p, now: p === S, v: when.map(w => pnlAt(legs, p, w, { fee, shift })) })) };
}

// ---------- what to look out for ----------
export const spreadPct = c => (c?.bid > 0 && c?.ask >= c.bid ? (c.ask - c.bid) / ((c.ask + c.bid) / 2) * 100 : null);
export const midOf = c => (c.bid > 0 && c.ask > 0 ? (c.bid + c.ask) / 2 : c.last || c.ask || c.bid || 0);
export function warnings(legs, S, { t = Date.now() } = {}) {
  const out = [], bare = uncovered(legs), sold = legs.filter(l => isOpt(l) && l.side === 'sell');
  if (bare.calls) out.push({ id: 'naked', level: 'warn', title: 'Unlimited risk', text: `${bare.calls} sold call${bare.calls > 1 ? 's have' : ' has'} no shares or bought call behind ${bare.calls > 1 ? 'them' : 'it'}. The loss has no limit if the price rises. Your brokerage must approve you for this and ask for margin.` });
  if (bare.puts) out.push({ id: 'putcash', level: '', title: 'You may have to buy the shares', text: `Each sold put can make you buy 100 shares at its strike: ${usd(sum(sold.filter(l => l.kind === 'put'), l => l.strike * 100 * l.qty))} in all. Keep that cash ready, or your brokerage needs margin approval.` });
  const deep = sold.filter(l => (l.kind === 'call' ? S > l.strike : S < l.strike));
  if (deep.length) out.push({ id: 'assign', level: '', title: 'Early assignment is possible', text: `${deep.map(l => `The sold ${l.strike} ${l.kind}`).join(' and ')} ${deep.length > 1 ? 'are' : 'is'} in the money. The buyer can use it any day before expiration, most often a call just before a dividend.` });
  const wide = legs.filter(l => isOpt(l) && spreadPct(l) > 10 && l.ask - l.bid > 0.1);
  if (wide.length) out.push({ id: 'wide', level: 'warn', title: 'Wide spreads', text: `The bid and ask are more than 10% apart on ${wide.map(l => `the ${l.strike} ${l.kind}`).join(', ')}. Use a limit price near the middle; getting out again can cost as much.` });
  if (legs.some(l => isOpt(l) && l.symbol && !(l.bid > 0))) out.push({ id: 'nobid', level: '', title: 'No buyers right now', text: 'At least one contract has no bid, so it may be hard to sell again.' });
  const ex = expirations(legs); if (ex.length > 1) out.push({ id: 'two', level: '', title: 'Two expirations', text: `The graph ends on ${ex[0]}, the first expiration. What the later contracts are worth then is an estimate that depends on volatility: try the volatility slider.${sold.some(l => l.expiration === ex[0]) ? ' Close or roll the sold contract before it expires.' : ''}` });
  if (legs.some(l => isOpt(l) && daysTo(l.expiration, t) < 2)) out.push({ id: 'soon', level: 'warn', title: 'Expires very soon', text: 'Prices swing the most in the last two days, and contracts in the money are usually exercised automatically.' });
  return out;
}

// ---------- strategies (O-08 to O-17) ----------
const near = (list, k) => list.reduce((a, c) => (!a || Math.abs(c.strike - k) < Math.abs(a.strike - k) ? c : a), null);
const deltaOf = c => c.delta ?? c.greeks?.delta ?? null;
export const byDelta = (list, d) => list.filter(c => deltaOf(c) != null && midOf(c) > 0).reduce((a, c) => (!a || Math.abs(Math.abs(deltaOf(c)) - d) < Math.abs(Math.abs(deltaOf(a)) - d) ? c : a), null);
/** The n-th strike above (n > 0) or below a strike; the last one there is when there are fewer. */
export const step = (list, k, n) => { const s = list.filter(c => (n > 0 ? c.strike > k : c.strike < k)).sort((a, b) => (n > 0 ? a.strike - b.strike : b.strike - a.strike)); return s[Math.min(Math.abs(n), s.length) - 1] || null; };
/** The strike about `w` dollars away, always a different one. */
const away = (list, k, w) => near(list.filter(c => (w > 0 ? c.strike > k : c.strike < k)), k + w);
export const legOf = (c, side, qty = 1) => (c ? { kind: c.type, side, qty, strike: c.strike, expiration: c.expiration, premium: r2(midOf(c)), iv: c.iv || 0.3, symbol: c.symbol, bid: c.bid ?? null, ask: c.ask ?? null, delta: deltaOf(c) } : null);
const buy = (c, n) => legOf(c, 'buy', n), sell = (c, n) => legOf(c, 'sell', n), stock = x => ({ kind: 'stock', side: 'buy', qty: 100, premium: x.S, symbol: x.u });
// Settings: d = the sold (or bought) leg's delta, w = width in dollars (0 = two strikes), k = a strike (0 = nearest the price), d2 = the second leg's delta.
const D = (v, l = 'Delta of the sold contract') => ({ k: 'd', l, v, min: 0.05, max: 0.7, step: 0.05 }), W = (l = 'Width in dollars') => ({ k: 'w', l, v: 0, min: 0, max: 500, step: 0.5, hint: '0 = two strikes' }), K = (l = 'Middle strike') => ({ k: 'k', l, v: 0, min: 0, max: 1e5, step: 0.5, hint: '0 = nearest the price' });
const wing = (list, k, w, dir, n = 2) => (w > 0 ? away(list, k, w * dir) : step(list, k, n * dir));
const at = (x, list) => near(list, x.p.k > 0 ? x.p.k : x.S);
export const GROUPS = { rise: 'Price rises', fall: 'Price falls', income: 'Income', range: 'Stays in a range', move: 'Big move', time: 'Time and volatility' };
export const STRATEGIES = {
  long_call: { name: 'Long call', g: 'rise', desc: 'Buy a call. Profits if the price rises above the strike plus the premium; the most you lose is the premium.', set: [D(0.5, 'Delta')], f: x => [buy(byDelta(x.C, x.p.d) || at(x, x.C))] },
  bull_call: { name: 'Bull call spread', g: 'rise', desc: 'Buy a call, sell a higher call. Limited cost and limited gain.', set: [D(0.5, 'Delta of the bought call'), W()], f: x => { const a = byDelta(x.C, x.p.d) || near(x.C, x.S); return [buy(a), sell(wing(x.C, a.strike, x.p.w, 1, 3))]; } },
  bull_put: { name: 'Bull put credit spread', g: 'rise', desc: 'Sell a put, buy a lower put. Income if the price stays above the short strike.', set: [D(0.3), W()], f: x => { const s = byDelta(x.P, x.p.d) || step(x.P, x.S, -1); return [sell(s), buy(wing(x.P, s.strike, x.p.w, -1))]; } },
  risk_reversal: { name: 'Risk reversal', g: 'rise', desc: 'Sell a put and buy a call, often for little or no cost. Bullish; you may have to buy the shares at the put strike.', set: [D(0.25, 'Delta of both')], f: x => [sell(byDelta(x.P, x.p.d) || step(x.P, x.S, -2)), buy(byDelta(x.C, x.p.d) || step(x.C, x.S, 2))] },
  long_put: { name: 'Long put', g: 'fall', desc: 'Buy a put. Profits if the price falls below the strike minus the premium; the most you lose is the premium.', set: [D(0.5, 'Delta')], f: x => [buy(byDelta(x.P, x.p.d) || at(x, x.P))] },
  bear_put: { name: 'Bear put spread', g: 'fall', desc: 'Buy a put, sell a lower put. Profits if the price falls, limited risk.', set: [D(0.5, 'Delta of the bought put'), W()], f: x => { const a = byDelta(x.P, x.p.d) || near(x.P, x.S); return [buy(a), sell(wing(x.P, a.strike, x.p.w, -1, 3))]; } },
  bear_call: { name: 'Bear call credit spread', g: 'fall', desc: 'Sell a call, buy a higher call. Income if the price stays below the short strike.', set: [D(0.3), W()], f: x => { const s = byDelta(x.C, x.p.d) || step(x.C, x.S, 1); return [sell(s), buy(wing(x.C, s.strike, x.p.w, 1))]; } },
  protective_put: { name: 'Protective put', g: 'fall', desc: 'Own 100 shares and buy a put below the price: insurance that sets a floor under the shares.', set: [D(0.3, 'Delta of the put')], f: x => [stock(x), buy(byDelta(x.P, x.p.d) || step(x.P, x.S, -2))] },
  covered_call: { name: 'Covered call', g: 'income', desc: 'Own 100 shares, sell a call above the price. Income, gives up gains above the strike.', set: [D(0.3)], f: x => [stock(x), sell(byDelta(x.C, x.p.d) || step(x.C, x.S, 1))] },
  cash_secured_put: { name: 'Cash-secured put', g: 'income', desc: 'Sell a put below the price with cash set aside. Income, or buy the shares cheaper.', set: [D(0.3)], f: x => [sell(byDelta(x.P, x.p.d) || step(x.P, x.S, -1))] },
  collar: { name: 'Collar', g: 'income', desc: 'Own shares, buy a protective put, sell a call to pay for it.', set: [D(0.25, 'Delta of both')], f: x => [stock(x), buy(byDelta(x.P, x.p.d) || step(x.P, x.S, -2)), sell(byDelta(x.C, x.p.d) || step(x.C, x.S, 2))] },
  jade_lizard: { name: 'Jade lizard', g: 'income', desc: 'Sell a put, and sell a call spread above. No risk to the upside when the credit is larger than the call spread\'s width.', set: [D(0.25, 'Delta of the sold call'), D2(0.3, 'Delta of the sold put')], f: x => { const c = byDelta(x.C, x.p.d) || step(x.C, x.S, 2); return [sell(byDelta(x.P, x.p.d2) || step(x.P, x.S, -2)), sell(c), buy(step(x.C, c.strike, 1))]; } },
  iron_condor: { name: 'Iron condor', g: 'range', desc: 'Credit spreads on both sides. Income if the price stays in a range.', set: [D(0.2, 'Delta of the sold contracts'), W('Width of each side in dollars')], f: x => { const p = byDelta(x.P, x.p.d) || step(x.P, x.S, -3), c = byDelta(x.C, x.p.d) || step(x.C, x.S, 3); return [buy(wing(x.P, p.strike, x.p.w, -1)), sell(p), sell(c), buy(wing(x.C, c.strike, x.p.w, 1))]; } },
  iron_butterfly: { name: 'Iron butterfly', g: 'range', desc: 'Sell a call and a put at the same middle strike, buy wings above and below. Bigger credit than an iron condor, narrower profit zone.', set: [K(), W('Width of each side in dollars')], f: x => { const p = at(x, x.P), c = near(x.C, p.strike); return [buy(wing(x.P, p.strike, x.p.w, -1)), sell(p), sell(c), buy(wing(x.C, c.strike, x.p.w, 1))]; } },
  butterfly: { name: 'Call butterfly', g: 'range', desc: 'Buy 1 low, sell 2 middle, buy 1 high call. Profits if the price ends near the middle.', set: [K(), W('Width of each side in dollars')], f: x => { const m = at(x, x.C); return [buy(wing(x.C, m.strike, x.p.w, -1)), sell(m, 2), buy(wing(x.C, m.strike, x.p.w, 1))]; } },
  put_butterfly: { name: 'Put butterfly', g: 'range', desc: 'Buy 1 high, sell 2 middle, buy 1 low put. Low cost; profits if the price ends near the middle strike.', set: [K(), W('Width of each side in dollars')], f: x => { const m = at(x, x.P); return [buy(wing(x.P, m.strike, x.p.w, 1)), sell(m, 2), buy(wing(x.P, m.strike, x.p.w, -1))]; } },
  short_straddle: { name: 'Short straddle', g: 'range', desc: 'Sell a call and a put at the same strike. The largest credit in a quiet market; the risk has no limit.', risk: true, set: [K('Strike')], f: x => { const c = at(x, x.C); return [sell(c), sell(near(x.P, c.strike))]; } },
  short_strangle: { name: 'Short strangle', g: 'range', desc: 'Sell an out-of-the-money call and put. Income in a quiet market; the risk is unlimited on both sides.', risk: true, set: [D(0.2, 'Delta of both')], f: x => [sell(byDelta(x.C, x.p.d) || step(x.C, x.S, 3)), sell(byDelta(x.P, x.p.d) || step(x.P, x.S, -3))] },
  straddle: { name: 'Long straddle', g: 'move', desc: 'Buy a call and a put at the same strike. Profits from a big move either way.', set: [K('Strike')], f: x => { const c = at(x, x.C); return [buy(c), buy(near(x.P, c.strike))]; } },
  strangle: { name: 'Long strangle', g: 'move', desc: 'Buy an out-of-the-money call and put. Cheaper bet on a big move.', set: [D(0.25, 'Delta of both')], f: x => [buy(byDelta(x.C, x.p.d) || step(x.C, x.S, 2)), buy(byDelta(x.P, x.p.d) || step(x.P, x.S, -2))] },
  ratio_call: { name: 'Call ratio spread', g: 'move', desc: 'Buy 1 call, sell 2 higher calls. Cheap or a credit; profits up to the short strike, risk above it is unlimited.', risk: true, set: [D(0.3)], f: x => { const a = near(x.C, x.S), b = byDelta(x.C.filter(c => c.strike > a.strike), x.p.d) || step(x.C, a.strike, 2); return [buy(a), sell(b, 2)]; } },
  calendar_call: { name: 'Call calendar', g: 'time', two: true, desc: 'Sell a call, buy the same strike in a later month. Profits when the price stays near the strike and volatility holds or rises.', set: [K('Strike')], f: x => { const n = at(x, x.C); return [sell(n), buy(same(x.C2, n))]; } },
  calendar_put: { name: 'Put calendar', g: 'time', two: true, desc: 'Sell a put, buy the same strike in a later month. The same idea as a call calendar, often used just below the price.', set: [K('Strike')], f: x => { const n = at(x, x.P); return [sell(n), buy(same(x.P2, n))]; } },
  diagonal_call: { name: 'Call diagonal', g: 'time', two: true, desc: 'Buy a longer call in the money, sell a nearer call above the price again and again. Works like a covered call with less money.', set: [D(0.3), D2(0.7, 'Delta of the bought call')], f: x => { const s = byDelta(x.C, x.p.d) || step(x.C, x.S, 1); return [buy(byDelta(x.C2.filter(c => c.strike < s.strike), x.p.d2) || step(x.C2, s.strike, -2)), sell(s)]; } },
  diagonal_put: { name: 'Put diagonal', g: 'time', two: true, desc: 'Buy a longer put in the money, sell a nearer put below the price. For a slow fall.', set: [D(0.3), D2(0.7, 'Delta of the bought put')], f: x => { const s = byDelta(x.P, x.p.d) || step(x.P, x.S, -1); return [buy(byDelta(x.P2.filter(c => c.strike > s.strike), x.p.d2) || step(x.P2, s.strike, 2)), sell(s)]; } },
};
function D2(v, l) { return { k: 'd2', l, v, min: 0.05, max: 0.9, step: 0.05 }; }
const same = (list, c) => list.find(x => x.strike === c.strike) || null;
export const ROLL_GUIDE = ['Sell the nearer contract with 30 to 45 days left.', 'When it has lost about half of its value, or 7 to 10 days are left, buy it back.', 'Sell a new one in the next month, at the same or a further strike, for a credit.', 'If the price runs past the sold strike, move it out in time and further away only while that still brings in a credit; otherwise close both.', 'Keep the bought contract at least two months out, because it loses time value faster near its end.'];
/** Builds a strategy. near/far = the contracts of the first and (for two-date strategies) the later expiration. */
export function build(id, { S, u, near: a, far: b = [], p = {} }) {
  const s = STRATEGIES[id]; if (!s) throw Object.assign(new Error('Unknown strategy'), { status: 400 });
  const of = (l, k) => l.filter(c => c.type === k), v = Object.fromEntries(s.set.map(k => [k.k, p[k.k] == null || p[k.k] === '' || !Number.isFinite(+p[k.k]) ? k.v : clamp(+p[k.k], k.min, k.max)]));
  const x = { S, u, p: v, C: of(a, 'call'), P: of(a, 'put'), C2: of(b, 'call'), P2: of(b, 'put') };
  const none = () => Object.assign(new Error(s.two ? 'These two expirations do not have the strikes this strategy needs. Try another date.' : 'This expiration does not have the strikes this strategy needs. Try another date.'), { status: 404 });
  if (!x.C.length || !x.P.length || (s.two && (!x.C2.length || !x.P2.length))) throw none();
  let legs; try { legs = s.f(x); } catch { throw none(); }
  if (legs.some(l => !l) || new Set(legs.map(l => l.symbol + l.kind)).size !== legs.length) throw none();
  return legs;
}

// ---------- shares you own, cash you keep (O-09, O-10) ----------
/** Calls to sell on shares: the return a year when they stay and when they are called away. cost = what you paid a share. */
export function coveredCalls(contracts, S, { cost, t = Date.now() } = {}) {
  return contracts.filter(c => c.type === 'call' && c.strike >= S * 0.98 && midOf(c) > 0).map(c => { const m = midOf(c), d = Math.max(1, daysTo(c.expiration, t)), y = 365 / d; return { c, premium: m, delta: deltaOf(c), days: d, kept: m / S * y * 100, called: (m + c.strike - S) / S * y * 100, once: (m + c.strike - S) / S * 100, room: (c.strike / S - 1) * 100, even: S - m, gain: cost > 0 ? (c.strike + m - cost) * 100 : null }; }).sort((a, b) => a.c.strike - b.c.strike);
}
/** Puts to sell with the cash kept ready: what you would pay for the shares, and the yearly yield on that cash. */
export function securedPuts(contracts, S, { t = Date.now() } = {}) {
  return contracts.filter(c => c.type === 'put' && c.strike <= S * 1.02 && midOf(c) > 0).map(c => { const m = midOf(c), d = Math.max(1, daysTo(c.expiration, t)); return { c, premium: m, delta: deltaOf(c), days: d, cash: c.strike * 100, price: c.strike - m, below: (1 - (c.strike - m) / S) * 100, yield: m / c.strike * 365 / d * 100 }; }).sort((a, b) => b.c.strike - a.c.strike);
}

// ---------- what a chain says (O-02, O-04, O-05) ----------
export function putCall(contracts) {
  const n = (k, f) => sum(contracts.filter(c => c.type === k), c => +c[f] || 0), one = f => { const c = n('call', f), p = n('put', f); return { calls: c, puts: p, ratio: c > 0 ? r2(p / c) : null }; };
  return { volume: one('volume'), oi: one('openInterest') };
}
/** Volatility by strike: puts below the price and calls above it, which trade the most. */
export const smile = (contracts, S) => contracts.filter(c => c.iv > 0 && c.type === (c.strike < S ? 'put' : 'call') && Math.abs(c.strike / S - 1) <= 0.3).map(c => ({ k: c.strike, iv: c.iv })).sort((a, b) => a.k - b.k);
/** Yearly volatility of the last n daily moves, for each day. closes: oldest first. */
export function realized(closes, n) {
  const r = closes.map((c, i) => (i && c > 0 && closes[i - 1] > 0 ? Math.log(c / closes[i - 1]) : null));
  return closes.map((_, i) => { if (i < n) return null; const w = r.slice(i - n + 1, i + 1); if (w.some(x => x == null)) return null; const m = sum(w, x => x) / n; return Math.sqrt(sum(w, x => (x - m) ** 2) / (n - 1) * 252); });
}
/** Are options priced above or below how the stock has been moving? */
export function richCheap(iv, hv) { if (!(iv > 0) || !(hv > 0)) return null; const x = iv / hv; return { x: r2(x), word: x >= 1.25 ? 'rich' : x <= 0.9 ? 'cheap' : 'in line', text: x >= 1.25 ? 'Options cost more than the recent moves would suggest. A coming report or event is a common reason.' : x <= 0.9 ? 'Options cost less than the recent moves would suggest.' : 'Options are priced about in line with the recent moves.' }; }
/** weekly, monthly (the third Friday) or yearly-out contracts. */
export function expiryKind(date, t = Date.now()) { const d = new Date(date + 'T12:00:00Z'), m = d.getUTCDate() >= 15 && d.getUTCDate() <= 21 && (d.getUTCDay() === 5 || (d.getUTCDay() === 4 && d.getUTCDate() < 21)); return m ? (daysTo(date, t) > 270 ? 'leaps' : 'monthly') : 'weekly'; }

// ---------- the order (E-09) ----------
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** One order for all option legs. limit = net a share: positive you pay, negative you receive. */
export function orderOf(legs, qty, limit) {
  const o = legs.filter(isOpt), n = o.map(l => l.qty).reduce(gcd), q = Math.max(1, Math.round(qty)) * n;
  if (o.length === 1) return { symbol: o[0].symbol, side: o[0].side, qty: q, type: 'limit', limit_price: Math.abs(limit).toFixed(2), time_in_force: 'day', position_intent: o[0].side + '_to_open' };
  return { order_class: 'mleg', qty: q, type: 'limit', limit_price: (limit / n).toFixed(2), legs: o.map(l => ({ symbol: l.symbol, side: l.side, ratio_qty: l.qty / n, position_intent: l.side + '_to_open' })) };
}
/** Net a share for one unit: the middle, and the price that fills at once. */
export function netPrice(legs) { const o = legs.filter(isOpt); return { mid: r2(sum(o, l => sign(l) * l.qty * (l.bid > 0 && l.ask > 0 ? (l.bid + l.ask) / 2 : l.premium))), now: r2(sum(o, l => sign(l) * l.qty * ((l.side === 'sell' ? l.bid : l.ask) ?? l.premium))) }; }
/** Position kept between pages or in a link: only known fields and sane numbers. */
export function cleanLegs(list) {
  return (Array.isArray(list) ? list : []).slice(0, 8).map(l => {
    if (!l || !['call', 'put', 'stock'].includes(l.kind)) return null; const n = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
    const o = { kind: l.kind, side: l.side === 'sell' ? 'sell' : 'buy', qty: clamp(Math.round(n(l.qty, 1)), 1, 100000), premium: Math.max(0, n(l.premium, 0)), symbol: /^[A-Z][A-Z0-9.]{0,20}$/.test(l.symbol || '') ? l.symbol : undefined };
    if (l.kind === 'stock') return o; if (!/^\d{4}-\d{2}-\d{2}$/.test(l.expiration || '') || !(+l.strike > 0)) return null;
    return { ...o, strike: +l.strike, expiration: l.expiration, iv: clamp(n(l.iv, 0.3), 0.01, 10), bid: n(l.bid, null), ask: n(l.ask, null), delta: n(l.delta, null) };
  }).filter(Boolean);
}
