// Market regime and volatility analytics (REGIME-01). From daily bars it works out, for the market,
// the main sectors and any symbol:
//   - the trend: price against its 50- and 200-day averages and the 50-day slope;
//   - the volatility phase: compression (the 20-day Bollinger width in its lowest fifth of the past
//     year, often before a big move, direction unknown), expansion (in its top fifth and rising), or
//     normal, with the 20-day realized volatility and where it ranks in its own year;
//   - the regime (for example "Calm uptrend", "Volatile downtrend") and when it last changed;
//   - support and resistance: price levels the stock turned at again and again in the past year
//     (swing highs and lows, grouped within 1.5%), with how many times each held;
//   - for the market: breadth (sectors above their 50-day average) and a plain risk-on / risk-off read.
// Analytics from past prices only: they describe the market, they do not predict it.
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';
import { shared } from '../core/shared-cache.js';
import { loadBars } from './scanner.js';
import { evidence } from '../ai/ai-evidence.js';

export const NOTE = 'Built from past daily prices. A regime describes how the market has been behaving; it does not predict the next move. Not investment advice.';
export const MARKET = ['SPY', 'QQQ', 'IWM', 'TLT', 'GLD'];
export const SECTORS = { XLK: 'Technology', XLF: 'Financials', XLV: 'Health care', XLY: 'Consumer discretionary', XLP: 'Consumer staples', XLE: 'Energy', XLI: 'Industrials', XLU: 'Utilities', XLB: 'Materials', XLRE: 'Real estate', XLC: 'Communication' };

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
// Share of the values at or below x (0-100).
export const pctRank = (arr, x) => (arr.length ? Math.round(arr.filter(v => v <= x).length / arr.length * 100) : null);
const smaAt = (c, n, i) => (i + 1 < n ? null : mean(c.slice(i + 1 - n, i + 1)));
const bbWidthAt = (c, i, n = 20) => { if (i + 1 < n) return null; const w = c.slice(i + 1 - n, i + 1), m = mean(w); return m ? (4 * sd(w)) / m * 100 : null; };
const rvAt = (c, i, n = 20) => { if (i < n) return null; const r = []; for (let k = i - n + 1; k <= i; k++) r.push(Math.log(c[k] / c[k - 1])); return sd(r) * Math.sqrt(252) * 100; };

export function trendAt(c, i) {
  const p = c[i], s50 = smaAt(c, 50, i), s200 = smaAt(c, 200, i), s50ago = smaAt(c, 50, i - 20);
  if (s50 == null) return { trend: 'unknown', s50, s200 };
  const slope = s50ago ? (s50 / s50ago - 1) * 100 : 0;
  const up = p > s50 && (s200 == null || s50 > s200) && slope > 0.5, down = p < s50 && (s200 == null || s50 < s200) && slope < -0.5;
  return { trend: up ? 'uptrend' : down ? 'downtrend' : 'sideways', s50, s200, slope };
}
export function volPhaseAt(c, i) {
  const look = Math.min(252, i - 19), widths = [], rvs = [];
  for (let k = i - look + 1; k <= i; k++) { const w = bbWidthAt(c, k); if (w != null) widths.push(w); const v = rvAt(c, k); if (v != null) rvs.push(v); }
  const w = bbWidthAt(c, i), w5 = bbWidthAt(c, i - 5), rv = rvAt(c, i);
  if (w == null || widths.length < 60) return { phase: 'unknown', width: r2(w), widthRank: null, rv: r2(rv), rvRank: null };
  const widthRank = pctRank(widths, w), rvRank = rv != null ? pctRank(rvs, rv) : null;
  const phase = widthRank <= 20 ? 'compression' : widthRank >= 80 && w5 != null && w > w5 ? 'expansion' : 'normal';
  return { phase, width: r2(w), widthRank, rv: r2(rv), rvRank };
}
const LABELS = { uptrend: 'uptrend', downtrend: 'downtrend', sideways: 'sideways market', unknown: 'not enough history' };
export function labelOf(trend, phase, rvRank) {
  if (trend === 'unknown') return 'Not enough history';
  const mood = phase === 'compression' ? 'Quiet' : phase === 'expansion' || rvRank >= 80 ? 'Volatile' : rvRank != null && rvRank <= 35 ? 'Calm' : 'Steady';
  return `${mood} ${LABELS[trend]}`;
}
// Swing highs and lows over the past year (a close that is the highest / lowest of the k bars each
// side), grouped when within tol of each other; the levels touched most often, nearest first.
export function levels(c, { k = 5, tol = 0.015, look = 250 } = {}) {
  const start = Math.max(k, c.length - look), piv = [];
  for (let i = start; i < c.length - k; i++) {
    const w = c.slice(i - k, i + k + 1), x = c[i];
    if (x === Math.max(...w)) piv.push(x); else if (x === Math.min(...w)) piv.push(x);
  }
  const groups = [];
  for (const x of piv.sort((a, b) => a - b)) {
    const g = groups.find(g => Math.abs(x / g.price - 1) <= tol);
    if (g) { g.sum += x; g.n++; g.price = g.sum / g.n; } else groups.push({ price: x, sum: x, n: 1 });
  }
  const p = c[c.length - 1];
  const out = groups.filter(g => g.n >= 2).map(g => ({ price: r2(g.price), touches: g.n, distPct: r2((g.price / p - 1) * 100) }));
  return {
    support: out.filter(g => g.price < p).sort((a, b) => b.price - a.price).slice(0, 3),
    resistance: out.filter(g => g.price > p).sort((a, b) => a.price - b.price).slice(0, 3),
  };
}
// The whole read for one series of daily closes (oldest first).
export function regimeOf(closes, dates = []) {
  const c = (closes || []).filter(x => Number.isFinite(x) && x > 0);
  if (c.length < 60) return { enough: false, label: 'Not enough history', note: NOTE };
  const i = c.length - 1, t = trendAt(c, i), v = volPhaseAt(c, i), label = labelOf(t.trend, v.phase, v.rvRank);
  // When the regime last changed: walk back until the label differs (up to a year).
  let since = null, from = null;
  for (let k = i - 1; k >= Math.max(200, i - 252); k--) {
    const tk = trendAt(c, k), vk = volPhaseAt(c, k), lk = labelOf(tk.trend, vk.phase, vk.rvRank);
    if (lk !== label) { since = dates[k + 1] || null; from = lk; break; }
  }
  const hi = Math.max(...c.slice(-252)), dd = (c[i] / hi - 1) * 100;
  return {
    enough: true, label, trend: t.trend, phase: v.phase, price: r2(c[i]),
    sma50: r2(t.s50), sma200: r2(t.s200), slope50: r2(t.slope),
    bbWidth: v.width, bbWidthRank: v.widthRank, realizedVol: v.rv, realizedVolRank: v.rvRank,
    drawdown: r2(dd), since, from, levels: levels(c), note: NOTE,
    explain: explainOf(t.trend, v),
  };
}
function explainOf(trend, v) {
  const t = { uptrend: 'Price is above a rising 50-day average.', downtrend: 'Price is below a falling 50-day average.', sideways: 'Price is moving around a flat 50-day average.', unknown: '' }[trend];
  const p = v.phase === 'compression' ? `The price range is unusually narrow (narrower than ${100 - v.widthRank}% of the past year): quiet stretches like this often end in a bigger move, in either direction.`
    : v.phase === 'expansion' ? `The price range is wide and widening (wider than ${v.widthRank}% of the past year): moves are bigger than usual, and so is the risk.`
      : v.rvRank != null ? `Day-to-day swings are about ${v.rvRank >= 50 ? 'average to high' : 'average to low'} for the past year.` : '';
  return [t, p].filter(Boolean).join(' ');
}
// The market as a whole: the main indexes, sector breadth and a risk-on / risk-off read.
export function marketRead(rows) {
  const by = Object.fromEntries(rows.map(r => [r.symbol, r]));
  const sec = rows.filter(r => SECTORS[r.symbol] && r.enough);
  const above = sec.filter(r => r.sma50 != null && r.price > r.sma50).length;
  const breadth = sec.length ? Math.round(above / sec.length * 100) : null;
  const spy = by.SPY, risk = !spy?.enough ? 'unknown'
    : spy.trend === 'uptrend' && (breadth == null || breadth >= 55) && spy.phase !== 'expansion' ? 'risk-on'
      : spy.trend === 'downtrend' || (breadth != null && breadth < 35) || (spy.phase === 'expansion' && spy.drawdown < -8) ? 'risk-off' : 'mixed';
  const words = { 'risk-on': 'Most of the market is trending up with normal swings.', 'risk-off': 'The market is under pressure: falling trends, weak breadth or a sharp, volatile drop.', mixed: 'Signals disagree: some trends up, some down, or breadth is middling.', unknown: 'Not enough data for a read.' }[risk];
  return { risk, words, breadth, sectorsAbove: above, sectors: sec.length };
}

// Sector rotation (S-16): each sector fund against SPY. Relative return over 1, 3 and 6 months (in
// percentage points), and a rotation quadrant from two numbers: the relative-strength ratio (the
// sector/SPY line against its own 50-day average, 100 = in line) and its momentum (that ratio against
// 10 days ago, 100 = flat). Leading: strong and getting stronger; weakening: strong, fading; lagging:
// weak, getting weaker; improving: weak, recovering. Sectors tend to move through these in turn, but
// not on a schedule.
export const QUADRANTS = { leading: 'Leading', weakening: 'Weakening', lagging: 'Lagging', improving: 'Improving' };
export function rotationOf(sector, spy) {
  const n = Math.min(sector?.length || 0, spy?.length || 0);
  if (n < 140) return null;
  const a = sector.slice(-n), b = spy.slice(-n), rs = a.map((x, i) => x / b[i]);
  const rel = k => r2(((a[n - 1] / a[n - 1 - k]) - (b[n - 1] / b[n - 1 - k])) * 100);
  const ratioAt = i => 100 * rs[i] / mean(rs.slice(i - 49, i + 1));
  const ratio = ratioAt(n - 1), mom = 100 * ratio / ratioAt(n - 11);
  const quadrant = ratio >= 100 ? (mom >= 100 ? 'leading' : 'weakening') : (mom >= 100 ? 'improving' : 'lagging');
  return { rel1m: rel(21), rel3m: rel(63), rel6m: rel(126), rsRatio: r2(ratio), rsMomentum: r2(mom), quadrant };
}
export async function rotation(userId) {
  const syms = ['SPY', ...Object.keys(SECTORS)], bars = await loadBars(userId, syms), real = s => bars[s] && bars[s].source !== 'synthetic' ? bars[s].closes : null;
  const spy = real('SPY');
  const rows = Object.keys(SECTORS).map(s => ({ symbol: s, name: SECTORS[s], ...(spy && real(s) ? rotationOf(real(s), spy) || { quadrant: null } : { quadrant: null }) }))
    .sort((x, y) => (y.rel3m ?? -1e9) - (x.rel3m ?? -1e9));
  return { rows, enough: rows.some(r => r.quadrant), note: NOTE };
}

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const SYM = /^[A-Z][A-Z0-9.\-]{0,9}$/;
async function readMany(userId, symbols) {
  const bars = await loadBars(userId, symbols);
  // Sample (synthetic) prices are never read as a market regime.
  return symbols.map(s => {
    const b = bars[s], name = SECTORS[s] || null;
    if (!b || b.source === 'synthetic') return { symbol: s, name, enough: false, label: 'No market data', note: NOTE };
    return { symbol: s, name, source: b.source, ...regimeOf(b.closes || [], (b.ohlc || []).map(x => String(x.t || '').slice(0, 10))) };
  });
}
export const regimeRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.use((req, res, next) => (rateLimit('regime:' + req.user.id, 60, 60e3) ? next() : res.status(429).json({ error: 'Too many requests, try again in a minute' })));
  // The market read is the same for everyone: shared, kept 30 minutes.
  r.get('/', async (req, res, next) => {
    try {
      const rows = await shared('regime:market', 30 * 60e3, 30 * 60e3, () => readMany(req.user.id, [...MARKET, ...Object.keys(SECTORS)]));
      res.json({ market: marketRead(rows), rows, note: NOTE, evidence: evidence({ data: ['Daily prices of SPY, QQQ, IWM, TLT, GLD and the 11 sector funds'] }) });
    } catch (e) { next(e); }
  });
  r.get('/rotation', async (req, res, next) => {
    try { res.json({ ...(await shared('regime:rotation', 30 * 60e3, 30 * 60e3, () => rotation(req.user.id))), evidence: evidence({ data: ['Daily prices of SPY and the 11 sector funds'] }) }); } catch (e) { next(e); }
  });
  r.get('/:symbol', async (req, res, next) => {
    try {
      const s = String(req.params.symbol || '').toUpperCase();
      if (!SYM.test(s)) throw bad('Invalid symbol');
      const [row] = await shared('regime:' + s, 30 * 60e3, 30 * 60e3, () => readMany(req.user.id, [s]));
      if (!row.enough) throw bad(row.label === 'No market data' ? `No market prices for ${s} right now` : `Not enough price history for ${s}`, 404);
      res.json({ ...row, evidence: evidence({ data: [`Daily prices of ${s}`] }) });
    } catch (e) { next(e); }
  });
  return r;
})();
