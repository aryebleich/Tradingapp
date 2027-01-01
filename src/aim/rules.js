// AIM-01: the AI Portfolio Manager's rules. Everything here is pure (no database, no network), so each limit can be
// tested on its own. The numbers in LIMITS are fixed: a member's settings choose inside them and can never widen them.
// The same checks hold for simulated money and for real money (AIM-02), which adds its own: the limit of the account
// (context.live, src/aim/live.js).
import { INVERSE } from '../wealth/invest.js';
import { LEVERAGED } from '../trading/leveraged.js';
import { OPEN_MIN } from '../market/market-calendar.js';

export const LIMITS = Object.freeze({
  minCap: 2e9, minDollarVolume: 20e6, minPrice: 5,                            // 12, 13, 14
  etfMin: 60, stockMax: 35, cashMin: 5, oneStock: 5, oneEtf: 40, sector: 25,  // 21 to 26
  names: 20, cluster: 0.8, drift: 5, oneClass: 50, adr: 10,                   // 27, 28, 30, 52, 56
  score: 75, discount: 15, rewardRisk: 2, stages: 3, earningsDays: 2, chase: 10, // 83, 62, 85, 87, 89, 90
  riskPct: 1, ordersPerDay: 5, edgeMinutes: 15, reviewFall: 15,               // 92, 112, 108, 105
  dayLoss: 3, halve: 10, halt: 15, staleMinutes: 20, washDays: 31,            // 116 to 118, 32, 106
});
export const SECTORS = ['Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Energy', 'Financials', 'Health Care', 'Industrials', 'Information Technology', 'Materials', 'Real Estate', 'Utilities'];
// The broad funds it may use, by job, cheapest first. Nothing else counts as a broad, diversified ETF (21, 71).
export const CORE = Object.freeze({
  us: ['VTI', 'SCHB'], world: ['VXUS'], bonds: ['BND', 'AGG'], bills: ['SGOV'],
});
export const CORE_INFO = { VTI: ['Vanguard Total Stock Market ETF', 'The whole US stock market', 0.03], SCHB: ['Schwab US Broad Market ETF', 'The whole US stock market', 0.03], VXUS: ['Vanguard Total International Stock ETF', 'Stocks outside the US', 0.05], BND: ['Vanguard Total Bond Market ETF', 'US investment-grade bonds', 0.03], AGG: ['iShares Core US Aggregate Bond ETF', 'US investment-grade bonds', 0.03], SGOV: ['iShares 0-3 Month Treasury Bond ETF', 'Treasury bills', 0.09] };
const CORE_SET = new Set(Object.values(CORE).flat());
export const isCore = s => CORE_SET.has(s);
const NEVER = new Set([...INVERSE, ...LEVERAGED].map(x => x[0]));
export const COST = 0.0005; // assumed cost of each simulated trade: half the spread and slippage, 0.05% (99)

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const r2 = (x, d = 2) => (x == null || !Number.isFinite(+x) ? null : +(+x).toFixed(d));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- the member's settings: the [brackets] of the prompt ----------
export const RISKS = { low: 'Low', medium: 'Medium', high: 'High' };
export const DEFAULTS = Object.freeze({ amount: 10000, years: 10, risk: 'medium', excludeSymbols: [], excludeSectors: [], stocks: true, mode: 'paper', daily: false, weekly: true });
export function cleanSettings(v = {}, old = DEFAULTS) {
  const o = { ...DEFAULTS, ...old }, live = o.mode === 'live', has = k => v[k] !== undefined;
  const amount = has('amount') ? +v.amount : o.amount; if (!Number.isFinite(amount) || amount < (live ? 0 : 1000) || amount > (live ? Infinity : 1e6)) throw bad('Choose a starting amount from $1,000 to $1,000,000.');
  const years = has('years') ? +v.years : o.years; if (!Number.isInteger(years) || years < 1 || years > 40) throw bad('Choose a time frame from 1 to 40 years.');
  const risk = has('risk') ? v.risk : o.risk; if (!Object.hasOwn(RISKS, risk)) throw bad('Choose low, medium or high risk.');
  if (has('mode') && v.mode !== o.mode) throw bad('Simulated and real money are two separate portfolios. This one can\'t be switched.');
  const list = x => (Array.isArray(x) ? x : String(x || '').split(/[\s,;]+/)).map(s => String(s).trim().toUpperCase()).filter(Boolean);
  const excludeSymbols = has('excludeSymbols') ? [...new Set(list(v.excludeSymbols))] : o.excludeSymbols;
  if (excludeSymbols.length > 100 || excludeSymbols.some(s => !/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s))) throw bad('Write the symbols to leave out like this: XOM, TSLA (100 at most).');
  const excludeSectors = has('excludeSectors') ? [...new Set((Array.isArray(v.excludeSectors) ? v.excludeSectors : [v.excludeSectors]).filter(Boolean).map(String))] : o.excludeSectors;
  if (excludeSectors.some(s => !SECTORS.includes(s))) throw bad('Choose sectors from the list.');
  const flag = k => (has(k) ? v[k] === true : o[k] === true);
  return { amount: r2(amount), years, risk, excludeSymbols, excludeSectors, stocks: flag('stocks'), mode: live ? 'live' : 'paper', ...(live ? { pct: o.pct } : {}), daily: flag('daily'), weekly: flag('weekly') };
}

// ---------- the plan: how much goes where ----------
// Percent of the portfolio. The risk level sets the part in shares, the time frame takes it down when the money is
// needed sooner. Always inside LIMITS: broad ETFs 60% or more, stocks 35% or less, cash 5% or more.
export function plan(s) {
  const base = { low: { shares: 45, stocks: 10, cash: 8 }, medium: { shares: 70, stocks: 20, cash: 6 }, high: { shares: 92, stocks: 30, cash: 5 } }[s.risk];
  const near = clamp((s.years - 1) / 9, 0, 1); // 1 year: almost none of the risk; 10 years or more: all of it
  const shares = Math.round(base.shares * (0.25 + 0.75 * near)), stocks = s.stocks === false || s.years < 3 ? 0 : Math.round(Math.min(base.stocks * near, LIMITS.stockMax));
  const cash = Math.max(LIMITS.cashMin, base.cash), funds = Math.max(0, shares - stocks), safe = 100 - cash - stocks - funds;
  const world = Math.round(funds * 0.3), us = funds - world, bonds = Math.min(LIMITS.oneEtf - 2, Math.round(safe * (s.years < 4 ? 0.4 : 0.8)));
  // No fund may pass 40%. Shares that do not fit go to the other share fund, then to bonds; bonds and bills that do not fit stay in cash.
  const top = LIMITS.oneEtf - 2, t = { us, world, bonds, bills: safe - bonds };
  if (t.us > top) { t.world += t.us - top; t.us = top; }
  if (t.world > top) { t.bonds += t.world - top; t.world = top; }
  if (t.bonds > top) { t.bills += t.bonds - top; t.bonds = top; }
  let over = 0; if (t.bills > top) { over = t.bills - top; t.bills = top; } const more = Math.min(over, top - t.bonds); t.bonds += more; over -= more;
  return { etfs: t, etfTotal: t.us + t.world + t.bonds + t.bills, stocks, cash: cash + over, riskPct: { low: 0.5, medium: 0.75, high: 1 }[s.risk] };
}
// The fund for each job: the cheapest allowed one; an excluded fund gives its place to the next (19, 71).
export function coreFunds(s, adv = {}) {
  const out = {};
  for (const [job, list] of Object.entries(CORE)) out[job] = list.find(x => !s.excludeSymbols.includes(x) && !(adv[x] < LIMITS.minDollarVolume)) || null;
  return out;
}

// ---------- the market clock (107, 108) ----------
export const tradingNow = m => m.open === true && m.minutes >= OPEN_MIN + LIMITS.edgeMinutes && m.minutes < m.closeMin - LIMITS.edgeMinutes;

// ---------- position size (92 to 95) ----------
// The exit price follows how much the stock moves: twice its usual three-week move, 8% to 20% below the price.
export const exitPct = dailyVol => clamp(2 * dailyVol * Math.sqrt(15), 8, 20);
export function sizeOf({ equity, price, exit, riskPct, drawdown = 0, weakMarket = false }) {
  if (!(equity > 0) || !(price > exit) || !(exit > 0)) return null;
  const risk = equity * Math.min(riskPct, LIMITS.riskPct) / 100 * (drawdown <= -LIMITS.halve ? 0.5 : 1) * (weakMarket ? 0.75 : 1);
  const shares = risk / (price - exit), cap = equity * LIMITS.oneStock / 100 / price;
  return { shares: Math.min(shares, cap), dollars: r2(Math.min(shares, cap) * price), risk: r2(Math.min(shares, cap) * (price - exit)), capped: shares > cap };
}

// ---------- the book in percent ----------
export const equityOf = b => b.cash + Object.values(b.hold).reduce((a, h) => a + h.qty * h.px, 0);
export const settledCash = (b, day) => b.cash - (b.unsettled || []).filter(x => x.day > day).reduce((a, x) => a + x.amount, 0);
// Sector shares of the whole portfolio, the funds looked through (26). `unknown` is what no source could sort; the check
// counts it toward every sector, so a gap in the data can only make the limit stricter.
export function sectorShares(values, total, info) {
  const by = {}; let unknown = 0;
  for (const [s, v] of Object.entries(values)) {
    const w = v / total * 100; if (!(w > 0)) continue;
    const f = info.funds?.[s]; if (f) { for (const [k, p] of Object.entries(f.sectors)) by[k] = (by[k] || 0) + w * p / 100; unknown += w * (f.unknown || 0) / 100; continue; }
    const sec = info.sectors?.[s]; if (sec) by[sec] = (by[sec] || 0) + w; else unknown += w;
  }
  return { by, unknown };
}
export function correlation(a = [], b = []) {
  const n = Math.min(a.length, b.length); if (n < 26) return null;
  const x = a.slice(-n), y = b.slice(-n), mx = x.reduce((p, q) => p + q, 0) / n, my = y.reduce((p, q) => p + q, 0) / n;
  let c = 0, vx = 0, vy = 0; for (let i = 0; i < n; i++) { c += (x[i] - mx) * (y[i] - my); vx += (x[i] - mx) ** 2; vy += (y[i] - my) ** 2; }
  return vx && vy ? c / Math.sqrt(vx * vy) : null;
}

// ---------- the gate: every order passes here, and one that fails any line is not sent (111) ----------
// order: { symbol, side, qty, limit, kind: 'core'|'stock', stage, exit, sell }. ctx: what is true now. Returns every
// line with its rule number, so the log can show what was checked, and what stopped it.
export function checkOrder(o, c) {
  const L = LIMITS, out = [], ok = (rule, name, pass, note = '') => out.push({ rule, name, ok: pass === true, note });
  const b = c.book, px = c.prices[o.symbol], eq = equityOf(b), value = o.qty * (o.limit || 0), buy = o.side === 'buy', h = b.hold[o.symbol], f = c.facts?.[o.symbol] || {};
  const isEtf = isCore(o.symbol), S = c.settings;
  const V = c.live; // real money: what the broker said just now (src/aim/live.js)
  if (V) ok('130', 'Real money: switched on, and you accepted the risks', S.mode === 'live' && V.allowed === true, V.why || ''); else ok('130', 'Paper trading only', S.mode === 'paper' && !o.account && !c.account);
  ok('119, 120', 'Running, not stopped or halted', c.status === 'on');
  ok('107, 108', 'Regular hours, away from the open and close', c.clock === true);
  ok('109', 'A limit order with a price and an amount', o.limit > 0 && o.qty > 0 && Number.isFinite(value) && ['buy', 'sell'].includes(o.side));
  ok('32', `A price no older than ${L.staleMinutes} minutes`, px?.price > 0 && c.at - px.at <= L.staleMinutes * 60e3 && px.at - c.at < 5 * 60e3, px?.at ? new Date(px.at).toISOString() : 'no price');
  ok('109', 'The limit is close to the market', px?.price > 0 && Math.abs(o.limit / px.price - 1) <= 0.01);
  ok('112', `No more than ${L.ordersPerDay} orders a day`, c.ordersToday < L.ordersPerDay, `${c.ordersToday} so far`);
  ok('110, 113', 'No other open order for it', !c.open.some(x => x.symbol === o.symbol), '');
  ok('11, 15, 18', 'A US stock on the research list or a broad ETF, not leveraged or inverse', (isEtf || c.universe.has(o.symbol)) && !NEVER.has(o.symbol) && !/[\/ ]|\d{6}[CP]\d/.test(o.symbol));
  if (!buy) {
    ok('17', 'Sells only what it holds', h?.qty > 0 && o.qty <= h.qty + 1e-9);
    if (V) ok('17', 'Your account holds them', (V.held?.[o.symbol] || 0) >= o.qty - 1e-9);
    return { ok: out.every(x => x.ok), checks: out, value: r2(value) };
  }
  const cost = value * (1 + COST), held = Object.fromEntries(Object.entries(b.hold).map(([s, x]) => [s, x.qty * x.px])), after = { ...held, [o.symbol]: (held[o.symbol] || 0) + value };
  const waiting = c.open.filter(x => x.side === 'buy').reduce((a, x) => a + x.qty * x.limit * (1 + COST), 0), share = v => v / eq * 100, slack = 0.05;
  const stockV = Object.entries(after).filter(([s]) => !isCore(s)).reduce((a, [, v]) => a + v, 0) + c.open.filter(x => x.side === 'buy' && !isCore(x.symbol)).reduce((a, x) => a + x.qty * x.limit, 0);
  ok('16, 98', 'Paid with settled cash, nothing borrowed', cost + waiting <= settledCash(b, c.day) + 1e-6);
  if (V) {
    const all = Object.values(after).reduce((a, v) => a + v, 0) + waiting;
    ok('16, 98', 'Your account has the cash, nothing borrowed', Number.isFinite(V.cash) && cost <= V.cash + 1e-6, `$${r2(V.cash)} there`);
    ok('cap', `It manages ${V.cap}% of your account at most`, V.equity > 0 && V.room > 0 && all <= V.room + 1e-6, `${r2(all / V.equity * 100, 1)}% after`);
  }
  ok('23', `Cash stays at ${L.cashMin}% or more`, share(b.cash - cost - waiting) >= L.cashMin - slack, `${r2(share(b.cash - cost - waiting), 1)}% after`);
  ok('19', 'Not on your list to leave out', !S.excludeSymbols.includes(o.symbol) && !(f.sector && !isEtf && S.excludeSectors.includes(f.sector)));
  ok('116', `No buying after a ${L.dayLoss}% loss today`, Number.isFinite(c.dayPct) && c.dayPct > -L.dayLoss, `${r2(c.dayPct)}% today`);
  ok('118', `No buying after a ${L.halt}% fall from the high`, Number.isFinite(c.drawdown) && c.drawdown > -L.halt, `${r2(c.drawdown)}%`);
  ok('13', 'Trades more than $20 million a day', f.dollarVolume > L.minDollarVolume, f.dollarVolume ? `$${Math.round(f.dollarVolume / 1e6)} million` : 'not known');
  ok('106', 'Not sold at a loss in the last 31 days', !((b.washes || {})[o.symbol] > c.day));
  const sec = sectorShares(after, eq, c);
  if (isEtf) ok('25', `No fund above ${L.oneEtf}%`, share(after[o.symbol]) <= L.oneEtf + slack, `${r2(share(after[o.symbol]), 1)}% after`);
  const worst = Object.entries(sec.by).sort((x, y) => y[1] - x[1])[0];
  ok('26', `No sector above ${L.sector}%, funds looked through`, !worst || worst[1] + sec.unknown <= L.sector + slack, worst ? `${worst[0]} ${r2(worst[1], 1)}%${sec.unknown > 0.5 ? `, ${r2(sec.unknown, 1)}% not sorted` : ''}` : '');
  if (isEtf) return { ok: out.every(x => x.ok), checks: out, value: r2(value) };

  // ---- single stocks ----
  const P = o.research || {}, etfNow = share(Object.entries(held).filter(([s]) => isCore(s)).reduce((a, [, v]) => a + v, 0));
  ok('12', 'Worth more than $2 billion', f.marketCap > L.minCap, f.marketCap ? `$${r2(f.marketCap / 1e9, 1)} billion` : 'not known');
  ok('14', 'Not a penny stock', px?.price >= L.minPrice);
  ok('21', `At least ${L.etfMin}% is in broad ETFs`, etfNow >= L.etfMin - slack, `${r2(etfNow, 1)}%`);
  ok('22', `Single stocks at ${L.stockMax}% or less`, share(stockV) <= L.stockMax + slack, `${r2(share(stockV), 1)}% after`);
  ok('24', `No stock above ${L.oneStock}%`, share(after[o.symbol]) <= L.oneStock + slack, `${r2(share(after[o.symbol]), 1)}% after`);
  ok('27', `No more than ${L.names} stocks`, new Set([...Object.keys(held), ...c.open.filter(x => x.side === 'buy').map(x => x.symbol), o.symbol].filter(s => !isCore(s))).size <= L.names);
  const like = Object.keys(held).filter(s => s !== o.symbol && !isCore(s) && correlation(c.facts?.[s]?.weekly, f.weekly) > L.cluster);
  ok('28', 'Stocks that move together count as one', share(like.reduce((a, s) => a + held[s], after[o.symbol])) <= L.oneStock + slack, like.length ? 'with ' + like.join(', ') : 'none move with it');
  const classV = Object.entries(after).filter(([s]) => !isCore(s) && (c.facts?.[s]?.cls || P.cls) === P.cls).reduce((a, [, v]) => a + v, 0);
  ok('51, 52', 'No kind of stock above half the stock part', !!P.cls && share(classV) <= c.plan.stocks * L.oneClass / 100 + slack, P.cls || 'not known');
  ok('53 to 56', 'Common stock of a company that files yearly US reports', f.common === true && f.foreign !== true);
  ok('83, 97', `A score of ${L.score} or more today`, P.total >= L.score && P.day === c.day, `${P.total ?? '-'} of 100`);
  ok('61', 'Two or more ways to value it', (P.methods || []).length >= 2, `${(P.methods || []).length}`);
  ok('62', `${L.discount}% or more below its estimated value`, P.fair > 0 && o.limit <= P.fair * (1 - L.discount / 100), P.fair ? `$${r2(P.fair)}` : 'no estimate');
  ok('85, 99', 'Can gain twice what it can lose, after costs and tax', P.rewardRisk >= L.rewardRisk, `${r2(P.rewardRisk, 1) ?? '-'} to 1`);
  ok('44', 'Positive free cash flow', f.fcf > 0);
  ok('72', 'Public long enough: at least two quarterly reports', f.quarters >= 2);
  ok('86', 'The reason and the exits are written down', !!P.thesis && o.exit > 0 && o.exit < o.limit);
  ok('41, 50, 91', 'Explained, argued against, and no doubts left', !!P.ai && P.ai.veto !== true && P.ai.confidence !== 'low' && !!P.ai.explain && !!P.ai.against);
  ok('89', `Not within ${L.earningsDays} days of its earnings`, f.earningsIn == null ? false : f.earningsIn > (f.earningsEstimated ? 5 : L.earningsDays) || f.earningsIn < 0, f.earningsIn == null ? 'date not known' : `${f.earningsIn} days`);
  ok('73', 'Research is newer than its last report', f.fresh === true);
  ok('90', `Not up more than ${L.chase}% today`, Number.isFinite(px?.changePct) && px.changePct <= L.chase, `${r2(px?.changePct, 1)}%`);
  ok('76', 'No merger, spin-off or delisting under way', f.event == null, f.event || '');
  ok('39', 'No Fed, inflation or jobs report today', !c.bigDay, c.bigDay || '');
  const risk = (after[o.symbol] - (o.exit / o.limit) * after[o.symbol]) / eq * 100;
  ok('92, 93', `At most ${L.riskPct}% of the portfolio at risk`, risk <= Math.min(c.plan.riskPct, L.riskPct) + 0.02, `${r2(risk)}%`);
  return { ok: out.every(x => x.ok), checks: out, value: r2(value) };
}
