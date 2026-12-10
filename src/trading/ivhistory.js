// IV rank and percentile (OPT-01, registry O-04). The options desk records one number a day per underlying:
// its 30-day at-the-money implied volatility (the expiration closest to 30 days, the strike closest to the
// price, the call's and the put's IV averaged). It is recorded when someone opens the chain, and a daily job
// near the close refreshes every symbol looked at in the last 60 days, so the history keeps growing.
//  • IV rank: where today's IV sits between the lowest and highest of the last year (0 to 100).
//  • IV percentile: the share of the last year's days with a lower IV than today.
// Both need history: with fewer than MIN_DAYS days they are not shown, and the desk says how many days it has.
// Realized volatility over 30 trading days (from daily closes) is shown from the first day, to compare.
import { all, run } from '../core/db.js';
import * as D from '../alpaca/data.js';
import { nyTime } from '../core/time.js';

export const MIN_DAYS = 20, YEAR = 252;
export const IV_NOTE = 'IV rank and percentile compare today\'s 30-day at-the-money implied volatility with the days Brightolio recorded for this symbol (up to a year). They describe how options are priced, not where the stock will go.';
const r1 = x => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);
const dte = (exp, t) => (Date.parse(exp + 'T20:00:00Z') - t) / 864e5;

// Pure: the 30-day ATM IV (in percent) from chain contracts { expiration, strike, type, iv } and the price.
export function iv30(contracts, spot, t = Date.now()) {
  const list = (contracts || []).filter(c => c && c.iv > 0 && c.strike > 0);
  if (!list.length || !(spot > 0)) return null;
  const exps = [...new Set(list.map(c => c.expiration))].filter(e => dte(e, t) >= 7);
  if (!exps.length) return null;
  const exp = exps.sort((a, b) => Math.abs(dte(a, t) - 30) - Math.abs(dte(b, t) - 30))[0];
  const at = list.filter(c => c.expiration === exp);
  const k = [...new Set(at.map(c => c.strike))].sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot))[0];
  const ivs = at.filter(c => c.strike === k).map(c => +c.iv);
  // The chain gives IV as a fraction (0.32) or in percent (32): the desk stores percent.
  const v = ivs.reduce((s, x) => s + x, 0) / ivs.length;
  return { iv: r1(v < 5 ? v * 100 : v), expiration: exp, strike: k };
}

// Pure: rank and percentile of `current` against the history [{ day, iv }] (the last YEAR days).
export function ivStats(history, current) {
  const h = (history || []).filter(x => x && x.iv > 0).sort((a, b) => a.day.localeCompare(b.day)).slice(-YEAR);
  const days = h.length;
  if (!(current > 0)) return { days, enough: false, rank: null, percentile: null, high: null, low: null };
  const vals = h.map(x => x.iv), high = days ? Math.max(...vals, current) : null, low = days ? Math.min(...vals, current) : null;
  const enough = days >= MIN_DAYS;
  return { days, enough, high: r1(high), low: r1(low),
    rank: enough ? r1(high > low ? (current - low) / (high - low) * 100 : 50) : null,
    percentile: enough ? r1(vals.filter(v => v < current).length / days * 100) : null };
}

// Pure: annualized realized volatility (percent) of the last `n` daily returns from closes (oldest first).
export function realizedVol(closes, n = 30) {
  const c = (closes || []).filter(x => x > 0);
  if (c.length < n + 1) return null;
  const r = []; for (let i = c.length - n; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
  const m = r.reduce((s, x) => s + x, 0) / r.length;
  return r1(Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252) * 100);
}

export async function record(symbol, iv, day) {
  if (!(iv > 0)) return;
  await run('INSERT INTO iv_history (symbol, day, iv) VALUES (?, ?, ?) ON CONFLICT(symbol, day) DO UPDATE SET iv = excluded.iv', symbol, day, iv);
}
export const history = symbol => all('SELECT day, iv FROM iv_history WHERE symbol = ? ORDER BY day DESC LIMIT ?', symbol, YEAR + 10);

// Realized volatility is cached for an hour per symbol (the chain reloads every 20 seconds).
const hvCache = new Map();
async function hv(symbol) {
  const c = hvCache.get(symbol);
  if (c && Date.now() - c.at < 3600e3) return c.v;
  const start = new Date(Date.now() - 80 * 864e5).toISOString().slice(0, 10);
  const v = await D.bars(symbol, { timeframe: '1Day', start, limit: 80 }).then(b => realizedVol((b[symbol] || []).map(x => x.c)), () => null);
  hvCache.set(symbol, { v, at: Date.now() }); if (hvCache.size > 500) hvCache.delete(hvCache.keys().next().value);
  return v;
}

// For the desk: record today's value (at most every 10 minutes per symbol) and return the numbers to show.
const lastRec = new Map();
export async function deskIv(symbol, contracts, spot, t = Date.now()) {
  const cur = iv30(contracts, spot, t);
  if (cur && (lastRec.get(symbol) || 0) < t - 600e3) { lastRec.set(symbol, t); await record(symbol, cur.iv, nyTime(t).day).catch(() => {}); }
  const [h, rv] = await Promise.all([history(symbol).catch(() => []), hv(symbol)]);
  return { iv30: cur?.iv ?? null, expiration: cur?.expiration ?? null, ...ivStats(h, cur?.iv), minDays: MIN_DAYS, realized30: rv, ivToRealized: cur?.iv && rv ? Math.round(cur.iv / rv * 100) / 100 : null, note: IV_NOTE };
}

// The daily job (after 3:45 PM New York on trading days): every symbol seen in the last 60 days, at most 150.
export async function recordDaily(t = Date.now()) {
  if (!D.dataEnabled()) return 0;
  const since = nyTime(t - 60 * 864e5).day, day = nyTime(t).day;
  const syms = (await all('SELECT DISTINCT symbol FROM iv_history WHERE day >= ? LIMIT 150', since)).map(r => r.symbol);
  let n = 0;
  for (const s of syms) {
    try {
      const [c, snap] = await Promise.all([D.optionChain(s, {}), D.snapshots([s]).catch(() => ({}))]);
      const v = iv30(c.contracts, snap[s]?.price, t);
      if (v) { await record(s, v.iv, day); n++; }
    } catch {}
  }
  return n;
}
