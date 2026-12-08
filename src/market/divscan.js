// Dividend scanner (FEAT-01, registry S-13): every US-listed stock and fund that paid a cash dividend
// in the last year, with its yield, how often it pays, growth against the year before, the payout
// ratio and a quick safety score, plus the next ex-dividend date. Built once a day from:
//   - Alpaca corporate actions (all cash dividends, market-wide, paged), for the payments;
//   - Alpaca snapshots, for the price;
//   - SEC: the listed-company file (names, exchange-listed only) and the XBRL frames (EPS, net income,
//     shares) for every filer at once, so no per-company request is needed.
// The full five-part safety score of one company stays on its stock page (src/market/stock.js).
// Labelled not advice; a very high yield is flagged as a warning sign, never as a bargain.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, requireAdmin, rateLimit } from '../core/auth.js';
import { isPaid } from '../trading/fees.js';
import * as D from '../alpaca/data.js';

const r2 = (x, d = 2) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const iso = t => new Date(t).toISOString().slice(0, 10);
const DAY = 864e5;
export const NOTE = 'Built from the last two years of cash dividends and the latest annual reports. Companies can raise, cut or stop a dividend at any time; a very high yield is often a warning sign. Not investment advice.';
export const FREE_ROWS = 25;

// How often a symbol pays, from the number of regular payments in the last 12 months.
export const frequency = n => (n >= 11 ? 'monthly' : n >= 3 && n <= 5 ? 'quarterly' : n === 2 ? 'semiannual' : n === 1 ? 'annual' : n > 5 ? 'irregular' : null);

// Payments per symbol: the last 12 months and the 12 before (regular dividends only; special ones
// are counted separately), and the next announced one.
export function summarize(divs, today = iso(Date.now())) {
  const t = Date.parse(today), y1 = iso(t - 365 * DAY), y2 = iso(t - 730 * DAY), by = new Map(), seen = new Set();
  for (const d of divs || []) {
    const sym = String(d.symbol || '').toUpperCase(), rate = +d.rate, ex = d.ex_date;
    if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(sym) || !(rate > 0) || !ex || d.foreign) continue;
    const key = `${sym}|${ex}|${rate}|${d.special ? 1 : 0}`; if (seen.has(key)) continue; seen.add(key); // windows can overlap
    const s = by.get(sym) || { symbol: sym, dps: 0, dpsPrev: 0, payments: 0, prevPayments: 0, special: 0, lastEx: null, next: null };
    if (ex > today) { if (!s.next || ex < s.next.ex_date) s.next = { ex_date: ex, payable_date: d.payable_date || null, rate }; }
    else if (d.special) { if (ex > y1) s.special += rate; }
    else if (ex > y1) { s.dps += rate; s.payments++; if (!s.lastEx || ex > s.lastEx) s.lastEx = ex; }
    else if (ex > y2) { s.dpsPrev += rate; s.prevPayments++; }
    by.set(sym, s);
  }
  return [...by.values()].filter(s => s.dps > 0).map(s => ({ ...s, dps: r2(s.dps, 4), dpsPrev: r2(s.dpsPrev, 4), special: r2(s.special, 4),
    freq: frequency(s.payments), growth: s.dpsPrev > 0 ? r2((s.dps / s.dpsPrev - 1) * 100, 1) : null }));
}

// A quick safety score (0-100) from what is known for every company at once. Each part is shown.
export function quickSafety({ payout, growth, bothYears, netIncome }) {
  const parts = [
    ['Payout ratio', payout == null ? 12 : payout < 0 ? 0 : payout <= 60 ? 35 : payout <= 80 ? 22 : payout <= 100 ? 10 : 0,
      payout == null ? 'Not reported' : payout < 0 ? 'Lost money per share' : `${payout}% of earnings`],
    ['Growth', growth == null ? 10 : growth >= 5 ? 25 : growth >= -1 ? 20 : 0, growth == null ? 'No dividend a year earlier' : growth >= -1 ? `${growth >= 0 ? '+' : ''}${growth}% against the year before` : `Cut ${Math.abs(growth)}% against the year before`],
    ['Paid both years', bothYears ? 20 : 5, bothYears ? 'Paid in each of the last two years' : 'Not paid in both of the last two years'],
    ['Profitable', netIncome == null ? 8 : netIncome > 0 ? 20 : 0, netIncome == null ? 'Not reported' : netIncome > 0 ? 'Made money last year' : 'Lost money last year'],
  ];
  const score = parts.reduce((a, p) => a + p[1], 0), unknown = [payout, growth, netIncome].filter(x => x == null).length;
  // With two of the three figures missing the score says little: no warning colour, no verdict.
  return { score, label: unknown >= 2 ? 'Not enough data' : score >= 70 ? 'Looks well covered' : score >= 45 ? 'Watch it' : 'At risk of a cut', parts: parts.map(([name, points, detail]) => ({ name, points, detail })) };
}

const CAPS = [['mega', 200e9], ['large', 10e9], ['mid', 2e9], ['small', 300e6], ['micro', 0]];
const capOf = mc => (mc > 0 ? CAPS.find(([, min]) => mc >= min)[0] : null);

// One row per paying symbol. listed: { TICKER: { name } } (exchange-listed companies); ciks:
// { TICKER: { cik } }; f: the SEC frames ({ eps, ni, sh } by CIK); prices: { TICKER: price }.
export function buildRows(summary, { listed = {}, ciks = {}, f = null, prices = {} } = {}) {
  const rows = [];
  for (const s of summary) {
    const price = +prices[s.symbol] || null;
    if (!price || price < 1) continue; // no price, or a penny stock: left out
    const co = listed[s.symbol], cik = ciks[s.symbol]?.cik, isStock = !!co && cik != null;
    const eps = isStock && f ? f.eps?.[cik] ?? null : null, ni = isStock && f ? f.ni?.[cik] ?? null : null, sh = isStock && f ? f.sh?.[cik] ?? null : null;
    const payout = eps == null ? null : eps > 0 ? r2(s.dps / eps * 100, 0) : -1;
    const yieldPct = r2(s.dps / price * 100, 2), mc = sh && price ? sh * price : null;
    const safety = isStock ? quickSafety({ payout, growth: s.growth, bothYears: s.prevPayments > 0, netIncome: ni }) : null;
    rows.push({ symbol: s.symbol, name: co?.name || null, kind: isStock ? 'stock' : 'fund', price: r2(price), dps: s.dps, dpsPrev: s.dpsPrev, yieldPct, growth: s.growth,
      payments: s.payments, freq: s.freq, special: s.special || null, payout: payout === -1 ? null : payout, profitable: ni == null ? null : ni > 0 ? 1 : 0,
      marketCap: mc ? Math.round(mc) : null, cap: capOf(mc), safety: safety?.score ?? null, safetyLabel: safety?.label || null, parts: safety?.parts || null,
      warn: yieldPct > 10 ? 1 : 0, lastEx: s.lastEx, nextEx: s.next?.ex_date || null, nextPay: s.next?.payable_date || null, nextRate: s.next?.rate || null });
  }
  return rows;
}

// ---------- the daily build ----------
let building = null;
export const isBuilding = () => !!building;
async function prices(symbols) {
  const out = {};
  for (let i = 0; i < symbols.length; i += 200) {
    const snaps = await D.snapshots(symbols.slice(i, i + 200)).catch(() => ({}));
    for (const [s, v] of Object.entries(snaps || {})) if (v?.price ?? v?.latestTrade?.p ?? v?.dailyBar?.c) out[s] = v.price ?? v.latestTrade?.p ?? v.dailyBar?.c;
  }
  return out;
}
export function refresh(t = Date.now()) {
  if (building) return building;
  building = (async () => {
    if (!D.dataEnabled()) return { ok: false, reason: 'Market data (Alpaca) is not set up on this server.' };
    const F = await import('./fundamentals.js');
    // Two years back and four months ahead, in quarter-sized windows so each stays a few pages.
    const divs = [];
    for (let s = t - 730 * DAY; s < t + 120 * DAY; s += 92 * DAY) divs.push(...await D.allCashDividends({ start: iso(s), end: iso(Math.min(s + 91 * DAY, t + 120 * DAY)) }));
    const summary = summarize(divs, iso(t));
    const [listed, ciks, f, px] = await Promise.all([F.listedCompanies().catch(() => ({})), F.tickerCiks().catch(() => ({})), F.frames().catch(() => null), prices(summary.map(s => s.symbol))]);
    const rows = buildRows(summary, { listed, ciks, f, prices: px }), at = now();
    for (const x of rows) {
      await run(`INSERT INTO div_scan (symbol, name, kind, price, dps, dps_prev, yield, growth, payments, freq, special, payout, profitable, market_cap, cap, safety, safety_label, parts, warn, last_ex, next_ex, next_pay, next_rate, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET name = excluded.name, kind = excluded.kind, price = excluded.price, dps = excluded.dps, dps_prev = excluded.dps_prev,
        yield = excluded.yield, growth = excluded.growth, payments = excluded.payments, freq = excluded.freq, special = excluded.special, payout = excluded.payout, profitable = excluded.profitable,
        market_cap = excluded.market_cap, cap = excluded.cap, safety = excluded.safety, safety_label = excluded.safety_label, parts = excluded.parts, warn = excluded.warn, last_ex = excluded.last_ex,
        next_ex = excluded.next_ex, next_pay = excluded.next_pay, next_rate = excluded.next_rate, updated_at = excluded.updated_at`,
      x.symbol, x.name, x.kind, x.price, x.dps, x.dpsPrev, x.yieldPct, x.growth, x.payments, x.freq, x.special, x.payout, x.profitable, x.marketCap, x.cap, x.safety, x.safetyLabel, x.parts ? JSON.stringify(x.parts) : null, x.warn, x.lastEx, x.nextEx, x.nextPay, x.nextRate, at);
    }
    // Symbols that stopped paying (or lost their price) leave the list.
    if (rows.length) await run('DELETE FROM div_scan WHERE updated_at < ?', at);
    return { ok: true, count: rows.length, at };
  })().finally(() => { building = null; });
  return building;
}
export const runDivScan = t => refresh(t);

// ---------- reading ----------
const SORTS = { yield: 'yield DESC', safety: 'safety DESC NULLS LAST, yield DESC', growth: 'growth DESC NULLS LAST', payout: 'payout ASC NULLS LAST', cap: 'market_cap DESC NULLS LAST', next: 'next_ex IS NULL, next_ex ASC', symbol: 'symbol ASC' };
const FREQS = ['monthly', 'quarterly', 'semiannual', 'annual', 'irregular'];
const CAP_IDS = CAPS.map(c => c[0]);
// Filters, all optional and checked: q (symbol or name), kind, freq, cap, minYield, maxYield,
// minSafety, minGrowth, maxPayout, hideWarn, upcoming (an ex-date ahead).
export function where(q = {}) {
  const w = [], a = [], num = (k, lo, hi) => { const v = q[k]; if (v === undefined || v === '' || v === null) return null; const n = +v; return isFinite(n) && n >= lo && n <= hi ? n : null; };
  const text = String(q.q || '').trim().toUpperCase().slice(0, 40);
  if (text) { w.push('(symbol LIKE ? OR UPPER(name) LIKE ?)'); a.push(text.replace(/[%_]/g, '') + '%', '%' + text.replace(/[%_]/g, '') + '%'); }
  if (q.kind === 'stock' || q.kind === 'fund') { w.push('kind = ?'); a.push(q.kind); }
  if (FREQS.includes(q.freq)) { w.push('freq = ?'); a.push(q.freq); }
  if (CAP_IDS.includes(q.cap)) { w.push('cap = ?'); a.push(q.cap); }
  const minY = num('minYield', 0, 100), maxY = num('maxYield', 0, 100), minS = num('minSafety', 0, 100), minG = num('minGrowth', -100, 1000), maxP = num('maxPayout', 0, 1000);
  if (minY != null) { w.push('yield >= ?'); a.push(minY); }
  if (maxY != null) { w.push('yield <= ?'); a.push(maxY); }
  if (minS != null) { w.push('safety >= ?'); a.push(minS); }
  if (minG != null) { w.push('growth >= ?'); a.push(minG); }
  if (maxP != null) { w.push('payout <= ?'); a.push(maxP); }
  if (q.hideWarn === '1' || q.hideWarn === true) w.push('warn = 0');
  if (q.upcoming === '1' || q.upcoming === true) w.push('next_ex IS NOT NULL');
  return { sql: w.length ? ' WHERE ' + w.join(' AND ') : '', args: a };
}
export async function scan(q = {}, paid = false) {
  const { sql, args } = where(q), order = SORTS[q.sort] || SORTS.safety;
  const page = Math.max(0, Math.min(1000, Math.floor(+q.page || 0))), size = paid ? 100 : FREE_ROWS;
  const total = (await one('SELECT COUNT(*) n FROM div_scan' + sql, ...args)).n;
  const rows = (await all(`SELECT * FROM div_scan${sql} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, size, paid ? page * size : 0))
    .map(x => ({ ...x, parts: x.parts ? JSON.parse(x.parts) : null }));
  const meta = await one('SELECT MAX(updated_at) at, COUNT(*) n FROM div_scan');
  return { rows, total, page: paid ? page : 0, pageSize: size, limited: !paid && total > FREE_ROWS, at: meta.at || null, universe: meta.n, building: isBuilding(), dataEnabled: D.dataEnabled(), note: NOTE };
}

export const divscanRouter = (() => {
  const r = express.Router(); r.use(requireUser);
  r.get('/', async (req, res) => {
    if (!rateLimit('divscan:' + req.user.id, 60, 60e3)) return res.status(429).json({ error: 'Too many requests; try again in a minute.' });
    const out = await scan(req.query, isPaid(req.user));
    // First visit on a server that has data but no list yet: build it in the background.
    if (!out.universe && out.dataEnabled && !out.building) { refresh().catch(() => {}); out.building = true; }
    res.json(out);
  });
  r.post('/refresh', requireAdmin, async (req, res) => { const p = refresh(); res.json({ started: true, building: true }); p.catch(() => {}); });
  return r;
})();
