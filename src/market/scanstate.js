// The numbers behind the whole-market scanner (PRO-07). A year of daily bars per stock is read once a night and boiled down to
// a small state: running averages, highs and lows, and the last steps of RSI, MACD and ATR. figures() adds one more day to it,
// today's so far or the last full one, and gives the same numbers as working through all the bars (test/marketscan.test.js
// compares them with the chart's own indicators). So thousands of stocks are scanned without holding their history. Pure.
import { ema, atr, change } from '../../public/indicators.js';

const r = (x, d = 2) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));
const sum = a => a.reduce((s, x) => s + x, 0), max = a => Math.max(...a), min = a => Math.min(...a), pct = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
const step = (e, v, n) => e + (v - e) / n;

/** bars: full days, oldest first: { d, o, h, l, c, v }. A source with closes only gives o = h = l = c and v = null. */
export function stateOf(bars) {
  const b = bars.slice(-260), n = b.length; if (n < 21) return null;
  const c = b.map(x => x.c), H = b.map(x => x.h), L = b.map(x => x.l), v = b.map(x => x.v), ago = k => (n >= k ? r(c[n - k], 6) : null), last = (a, k) => a.slice(-k);
  const hi = k => (n >= k ? r(max(last(H, k)), 6) : null), lo = k => (n >= k ? r(min(last(L, k)), 6) : null), S = (k, need = k) => (n >= need ? r(sum(last(c, k)), 6) : null);
  const d = change(c), rma = f => ema(d.map(x => (x == null ? 0 : f(x))), 1, 1 / 14).at(-1), e12 = ema(c, 12), e26 = ema(c, 26), line = e12.map((x, i) => (x == null || e26[i] == null ? null : x - e26[i]));
  const ret = last(c, 20).map((x, i, a) => (i ? Math.log(x / a[i - 1]) : 0)).slice(1); let streak = 0;
  for (let i = n - 1; i > 0; i--) { const s = Math.sign(c[i] - c[i - 1]); if (!s || (streak && s !== Math.sign(streak))) break; streak += s; }
  return {
    d: b[n - 1].d, n, c: c[n - 1], c5: ago(5), c21: ago(21), c63: ago(63), c126: ago(126), c251: ago(251), s19: S(19), s49: S(49), s199: S(199),
    h10: hi(10), h13: hi(13), h20: hi(20), h50: hi(50), h100: hi(100), hy: n >= 120 ? r(max(last(H, 251)), 6) : null, l13: lo(13), l20: lo(20), l50: lo(50), ly: n >= 120 ? r(min(last(L, 251)), 6) : null,
    v20: last(v, 20).every(x => x != null && Number.isFinite(x)) ? Math.round(sum(last(v, 20)) / 20) : null, up: r(rma(x => Math.max(x, 0)), 8), dn: r(rma(x => Math.max(-x, 0)), 8),
    e12: r(e12.at(-1), 8), e26: r(e26.at(-1), 8), sg: n >= 35 ? r(ema(line, 9).at(-1), 8) : null, atr: r(atr(b, 14).at(-1), 8), r1: r(sum(ret), 8), r2: r(sum(ret.map(x => x * x)), 10), st: streak,
  };
}
/** One more day on top of a state. x: { o, h, l, c, v }; share: how much of a usual day's volume is normally in by now (1 = the full day). pre: no regular trade yet. */
export function figures(S, x, { share = 1, pre = false } = {}) {
  if (!S || !(x?.c > 0) || !(S.c > 0)) return null;
  const p = x.c, h = Math.max(x.h, p), l = Math.min(x.l, p), dc = p - S.c, up = step(S.up, Math.max(dc, 0), 14), dn = step(S.dn, Math.max(-dc, 0), 14), avg = (s, n) => (s == null ? null : (s + p) / n), a20 = avg(S.s19, 20), a50 = avg(S.s49, 50), a200 = avg(S.s199, 200);
  const h14 = S.h13 == null ? null : Math.max(S.h13, h), l14 = S.l13 == null ? null : Math.min(S.l13, l), k = h14 > l14 ? (p - l14) / (h14 - l14) * 100 : null, e12 = S.e12 + (p - S.e12) * 2 / 13, e26 = S.e26 + (p - S.e26) * 2 / 27, mac = e12 - e26, sg = S.sg == null ? null : S.sg + (mac - S.sg) * 0.2;
  const tr = Math.max(h - l, Math.abs(h - S.c), Math.abs(l - S.c)), rt = Math.log(p / S.c), n1 = S.r1 + rt, n2 = S.r2 + rt * rt, hy = S.hy == null ? null : Math.max(S.hy, h), ly = S.ly == null ? null : Math.min(S.ly, l);
  const open = pre ? p : x.o, gu = open - S.c, given = gu > 0 ? open - l : h - open, s = Math.sign(dc), vol = x.v == null || !Number.isFinite(x.v) ? null : x.v;
  return {
    price: r(p, p < 1 ? 4 : 2), change: r(pct(p, S.c)), changeUsd: r(dc, p < 1 ? 4 : 2), gap: r(pct(open, S.c)), gapUsd: r(gu, p < 1 ? 4 : 2), gapFilled: pre || Math.abs(gu / S.c) < 0.001 ? null : r(Math.min(100, Math.max(0, given / Math.abs(gu) * 100)), 0), range: pre ? null : r(pct(h, l)),
    change1w: r(pct(p, S.c5)), change1m: r(pct(p, S.c21)), change3m: r(pct(p, S.c63)), change6m: r(pct(p, S.c126)), change1y: r(pct(p, S.c251)),
    volume: pre ? null : vol, avgVol: S.v20, relVol: !pre && vol != null && S.v20 > 0 && share > 0 ? r(vol / (S.v20 * share)) : null, dollars: S.v20 == null ? null : r(S.v20 * p / 1e6, 3),
    offHigh: r(pct(p, hy)), offLow: r(pct(p, ly)), newHigh: S.n < 251 || pre ? null : +(h > S.hy), newLow: S.n < 251 || pre ? null : +(l < S.ly), high10: r(pct(p, S.h10)), high20: r(pct(p, S.h20)), high50: r(pct(p, S.h50)), high100: r(pct(p, S.h100)), low20: r(pct(p, S.l20)), low50: r(pct(p, S.l50)), width20: r(pct(S.h20, S.l20)),
    rsi: S.n < 30 ? null : r(dn === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / dn)), stoch: r(k), willr: k == null ? null : r(k - 100), sma20: r(pct(p, a20)), sma50: r(pct(p, a50)), sma200: r(pct(p, a200)), trend: a200 == null ? null : r(pct(a50, a200)),
    macd: sg == null ? null : r((mac - sg) / p * 100, 3), atrPct: r(step(S.atr, tr, 14) / p * 100), hv20: r(Math.sqrt(Math.max(0, (n2 - n1 * n1 / 20) / 19)) * Math.sqrt(252) * 100, 1), streak: !s ? 0 : Math.sign(S.st) === s ? S.st + s : s,
  };
}

// ---------- the day's volume, minute by minute ----------
/** The usual share of a full day's volume traded by each quarter of an hour from the open, from { SYM: [15-minute bars { d, m, v }] }. */
export function volumeCurve(bySymbol, slots = 26) {
  const acc = Array(slots).fill(0); let days = 0;
  for (const list of Object.values(bySymbol || {})) {
    const by = new Map(); for (const b of list) { const i = Math.floor((b.m - 570) / 15); if (i < 0 || i >= slots) continue; if (!by.has(b.d)) by.set(b.d, Array(slots).fill(0)); by.get(b.d)[i] += b.v || 0; }
    for (const day of by.values()) { const all = sum(day); if (!(all > 0) || day.filter(Boolean).length < slots * 0.8) continue; let s = 0; days++; day.forEach((v, i) => { s += v; acc[i] += s / all; }); } // short days are left out
  }
  return days >= 20 ? acc.map(x => r(x / days, 4)) : null;
}
// Used until the first night's measurement: heavy at the open and the close, quiet at midday.
export const TYPICAL = [0.09, 0.14, 0.18, 0.22, 0.255, 0.29, 0.32, 0.35, 0.38, 0.405, 0.43, 0.455, 0.48, 0.505, 0.53, 0.555, 0.58, 0.605, 0.635, 0.665, 0.695, 0.73, 0.765, 0.805, 0.86, 1];
/** The share at a minute of the New York day. close: 960, or 780 on a short day, which is squeezed into the same shape. */
export function shareAt(curve, minute, close = 960) {
  const c = curve?.length ? curve : TYPICAL, at = (minute - 570) / (close - 570) * c.length; if (at >= c.length) return 1; if (at <= 0) return 0;
  const i = Math.floor(at), from = i ? c[i - 1] : 0; return Math.max(0.01, from + (c[i] - from) * (at - i));
}

// ---------- companies ----------
// The SEC's industry code (SIC) of a company → one of the eleven sectors used everywhere else here. Approximate by nature.
const SIC = [[100, 999, 'Consumer staples'], [1000, 1099, 'Materials'], [1200, 1399, 'Energy'], [1400, 1499, 'Materials'], [1500, 1799, 'Industrials'], [2000, 2199, 'Consumer staples'], [2200, 2399, 'Consumer discretionary'], [2400, 2499, 'Materials'], [2500, 2599, 'Consumer discretionary'], [2600, 2699, 'Materials'], [2700, 2799, 'Communication'],
  [2830, 2836, 'Health care'], [2840, 2844, 'Consumer staples'], [2800, 2899, 'Materials'], [2900, 2999, 'Energy'], [3000, 3099, 'Materials'], [3100, 3199, 'Consumer discretionary'], [3200, 3399, 'Materials'], [3533, 3533, 'Energy'], [3570, 3579, 'Technology'], [3400, 3599, 'Industrials'], [3630, 3659, 'Consumer discretionary'], [3660, 3699, 'Technology'], [3600, 3629, 'Industrials'], [3711, 3716, 'Consumer discretionary'], [3751, 3751, 'Consumer discretionary'], [3700, 3799, 'Industrials'],
  [3826, 3826, 'Health care'], [3841, 3851, 'Health care'], [3800, 3899, 'Technology'], [3900, 3999, 'Consumer discretionary'], [4000, 4799, 'Industrials'], [4800, 4899, 'Communication'], [4953, 4955, 'Industrials'], [4900, 4999, 'Utilities'], [5047, 5047, 'Health care'], [5122, 5122, 'Health care'], [5140, 5159, 'Consumer staples'], [5171, 5172, 'Energy'], [5180, 5182, 'Consumer staples'], [5000, 5199, 'Industrials'], [5331, 5331, 'Consumer staples'], [5399, 5499, 'Consumer staples'], [5912, 5912, 'Consumer staples'], [5200, 5999, 'Consumer discretionary'],
  [6324, 6324, 'Health care'], [6500, 6599, 'Real estate'], [6798, 6798, 'Real estate'], [6000, 6799, 'Financials'], [7000, 7299, 'Consumer discretionary'], [7310, 7319, 'Communication'], [7370, 7379, 'Technology'], [7300, 7399, 'Industrials'], [7500, 7799, 'Consumer discretionary'], [7800, 7841, 'Communication'], [7842, 7999, 'Consumer discretionary'], [8000, 8099, 'Health care'], [8200, 8299, 'Consumer discretionary'], [8731, 8734, 'Health care'], [8100, 8799, 'Industrials']];
export const sectorOfSic = sic => { const n = +sic; return n > 0 ? SIC.find(([a, b]) => n >= a && n <= b)?.[2] || null : null; };
/** The figures that move with the price, from the yearly ones. fd: { sh, eps, rev, eq, dps, … } */
export function atPrice(fd, p) {
  if (!fd || !(p > 0)) return {}; const cap = fd.sh > 0 ? fd.sh * p : null, y = fd.dps > 0 ? r(fd.dps / p * 100) : null;
  return { marketCap: cap ? r(cap / 1e9, 4) : null, pe: fd.eps > 0 ? r(p / fd.eps, 1) : null, ps: cap && fd.rev > 0 ? r(cap / fd.rev) : null, pb: cap && fd.eq > 0 ? r(cap / fd.eq) : null, yield: y };
}
/** Yearly figures of every company from the SEC's all-company files: frames { name: { cik: value } }. */
export function yearly(f, cik) {
  const g = k => f[k]?.[cik] ?? null, either = (a, b) => { const x = g(a), y = g(b); return x == null ? y : y == null ? x : Math.max(x, y); }, rev = either('rev', 'rev2'), revP = either('revP', 'revP2'), ni = g('ni'), eq = g('eq'), op = g('op'), cfo = g('cfo'), eps = g('eps'), epsP = g('epsP'), cur = g('debtCur'), non = g('debtNon'), debt = g('debt') ?? (non == null && cur == null ? null : (non || 0) + (cur || 0));
  const out = { rev, eps, eq, sh: g('sh'), revGrowth: rev > 0 && revP > 0 ? r(pct(rev, revP), 1) : null, epsGrowth: eps != null && epsP > 0 ? r(pct(eps, epsP), 1) : null, opMargin: op != null && rev > 0 ? r(op / rev * 100, 1) : null, netMargin: ni != null && rev > 0 ? r(ni / rev * 100, 1) : null, debtEquity: debt != null && eq > 0 ? r(debt / eq) : null, fcf: cfo != null && g('capex') != null ? r((cfo - g('capex')) / 1e6, 1) : null, roe: ni != null && eq > 0 ? r(ni / eq * 100, 1) : null, float: g('float') > 0 ? r(g('float') / 1e9, 4) : null };
  // Years in a row with a higher dividend per share, newest first. A year with no figure ends the count.
  const d = f.dps || []; let y = 0; while (y + 1 < d.length && d[y]?.[cik] > 0 && d[y + 1]?.[cik] > 0 && d[y][cik] > d[y + 1][cik] * 1.001) y++;
  if (d[0]?.[cik] > 0) out.divYears = y;
  for (const k of Object.keys(out)) if (out[k] == null) delete out[k];
  return out;
}
