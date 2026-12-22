// XRAY-02 on Portfolio & risk: the pure math behind three cards.
//   exposure      what the holdings act like: a 3x fund counts three times, an inverse fund and a short count against
//   correlations  which holdings move together (daily returns lined up by date)
//   benchmarks    today's mix, the S&P 500, and 60% stocks with 40% bonds, over the same days
import { LEVERAGED } from '../trading/leveraged.js';
import { LEV_ETFS } from '../../public/levorb-core.js';
import { isLeveraged } from '../rotation/blueprints.js';

const r2 = x => (x == null || !Number.isFinite(+x) ? null : Math.round(+x * 100) / 100);
const PLAIN = { SPY: 'S&P 500', VOO: 'S&P 500', IVV: 'S&P 500', QQQ: 'Nasdaq-100', QQQM: 'Nasdaq-100', IWM: 'Russell 2000', DIA: 'Dow Jones Industrial Average', SOXX: 'ICE Semiconductor Index', XLK: 'Technology Select Sector Index', XLF: 'Financial Select Sector Index', XLV: 'Health Care Select Sector Index', XLE: 'Energy Select Sector Index', XBI: 'S&P Biotechnology Select Industry Index', TLT: 'Long US Treasury bonds', GLD: 'Gold', SLV: 'Silver', USO: 'Oil', 'BTC/USD': 'Bitcoin', IBIT: 'Bitcoin', FBTC: 'Bitcoin', GBTC: 'Bitcoin' };
const TIMES = new Map(LEV_ETFS.map(x => [x.s, { times: x.lev, tracks: PLAIN[x.u] || x.u }]));
for (const [s, , times, tracks] of LEVERAGED) TIMES.set(s, { times, tracks });
// How many times its market a symbol moves in one day; known: false when it is a leveraged fund without a listed multiple.
export function multipleOf(symbol) {
  const s = String(symbol || '').toUpperCase(), x = TIMES.get(s);
  return x ? { ...x, known: true } : { times: 1, tracks: PLAIN[s] || s, known: !isLeveraged(s) };
}

// rows: [{ symbol, value }], a short has a negative value. equity: what the account is worth after any loan.
export function exposure(rows, equity) {
  const by = new Map(), funds = [], unknown = [];
  let long = 0, short = 0, money = 0;
  for (const r of rows) {
    const m = multipleOf(r.symbol), acts = r.value * m.times;
    if (!m.known) unknown.push(r.symbol);
    if (acts >= 0) long += acts; else short -= acts;
    money += Math.abs(r.value);
    if (m.times !== 1) funds.push({ symbol: r.symbol, times: m.times, tracks: m.tracks, value: r2(r.value), acts: r2(acts) });
    const g = by.get(m.tracks) || { name: m.tracks, symbols: [], value: 0, acts: 0 };
    g.symbols.push(r.symbol); g.value += r.value; g.acts += acts; by.set(m.tracks, g);
  }
  const ok = equity > 0, pct = v => (ok ? r2(v / equity * 100) : null);
  return { long: r2(long), short: r2(short), net: r2(long - short), gross: r2(long + short), money: r2(money), netPct: pct(long - short), grossPct: pct(long + short), funds: funds.sort((a, b) => Math.abs(b.acts) - Math.abs(a.acts)), unknown,
    groups: [...by.values()].map(g => ({ ...g, value: r2(g.value), acts: r2(g.acts), pct: pct(g.acts) })).sort((a, b) => Math.abs(b.acts) - Math.abs(a.acts)) };
}

// Closes on the given dates (ascending): a day without its own price keeps the last one, so crypto's weekends
// don't push its days out of step with the stock market's. Starts at the first date with a price.
export function onDates(bars, dates) {
  const out = []; let j = 0, last = null;
  for (const d of dates) { while (j < bars.dates.length && bars.dates[j] <= d) last = bars.closes[j++]; if (last != null) out.push(last); }
  return out;
}
export const returns = closes => closes.slice(1).map((x, i) => (closes[i] > 0 ? x / closes[i] - 1 : 0));

// Correlation of two return series that end on the same day, or null (under 60 shared days, or one that never moves).
export function corrOf(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0); if (n < 60) return null;
  const x = a.slice(-n), y = b.slice(-n), mx = x.reduce((p, v) => p + v, 0) / n, my = y.reduce((p, v) => p + v, 0) / n;
  let xy = 0, xx = 0, yy = 0; for (let i = 0; i < n; i++) { const p = x[i] - mx, q = y[i] - my; xy += p * q; xx += p * p; yy += q * q; }
  return xx > 1e-14 && yy > 1e-14 ? r2(xy / Math.sqrt(xx * yy)) : null;
}
// The largest holdings against each other. skipped: holdings without enough price history.
export function correlations(rows, series, max = 10) {
  const all = [...rows].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).map(r => r.symbol), has = all.filter(s => (series[s]?.length || 0) >= 60), symbols = has.slice(0, max);
  if (symbols.length < 2) return null;
  const matrix = symbols.map((a, i) => symbols.map((b, j) => (i === j ? null : corrOf(series[a], series[b])))), pairs = [];
  symbols.forEach((a, i) => symbols.forEach((b, j) => { if (j > i && matrix[i][j] != null) pairs.push({ a, b, corr: matrix[i][j] }); }));
  if (!pairs.length) return null;
  pairs.sort((x, y) => y.corr - x.corr);
  return { symbols, matrix, average: r2(pairs.reduce((t, p) => t + p.corr, 0) / pairs.length), closest: pairs[0], loosest: pairs.at(-1), left: has.length - symbols.length, skipped: all.filter(s => !has.includes(s)) };
}

export const mix6040 = (stocks, bonds) => { const n = Math.min(stocks.length, bonds.length); return Array.from({ length: n }, (_, i) => 0.6 * stocks[stocks.length - n + i] + 0.4 * bonds[bonds.length - n + i]); };
export function summarize(rs) {
  if (!rs?.length) return null;
  let v = 1, peak = 1, worst = 0; for (const r of rs) { v *= 1 + r; peak = Math.max(peak, v); worst = Math.min(worst, v / peak - 1); }
  const m = rs.reduce((a, x) => a + x, 0) / rs.length, sd = Math.sqrt(rs.reduce((a, x) => a + (x - m) ** 2, 0) / rs.length);
  return { returnPct: r2((v - 1) * 100), maxDrawdownPct: r2(worst * 100), volatilityPct: r2(sd * Math.sqrt(252) * 100) };
}
// Every line over the same last days, so a holding with a short history doesn't get a different period.
export function benchmarks(mine, stocks, bonds) {
  const n = Math.min(mine.length, stocks.length, bonds?.length || Infinity); if (n < 60) return null;
  const row = (name, rs) => ({ name, ...summarize(rs.slice(-n)) });
  return { days: n, rows: [row("Today's holdings", mine), row('S&P 500 (SPY)', stocks), ...(bonds ? [row('60% stocks, 40% bonds', mix6040(stocks, bonds))] : [])] };
}
