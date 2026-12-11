// INVEST-01 (registry P-18): an estimate of what a mix of funds could return, labelled an estimate and never
// a promise. It runs only with the Admin switch "Return estimates" on (Admin → Security → Legal gates,
// LEGAL_REVIEW.md L-INV1, off by default): a projection is an "investment analysis tool" under FINRA Rule
// 2214, which asks for the method, the assumptions and their limits to be shown with every result. Here:
//   • Each fund counts as one asset class: US and world stocks, bonds, short-term bonds or cash (Treasury
//     bills). A symbol the table doesn't know counts as stocks, and the answer says so.
//   • Each class has a long-run yearly return and spread from history (ASSUMPTIONS, with their source).
//   • 2,000 paths of monthly returns (a fixed seed, so the same question gives the same answer) give the
//     10th, 50th and 90th percentile of the end value, the chance of ending below what was put in, and a
//     bad year (1 in 20).
// Past returns don't predict future returns; today's bond yields and stock prices matter and aren't used.
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';
import { legalGate } from '../core/legal-gates.js';

export const SOURCE = 'Damodaran, "Historical Returns on Stocks, Bonds and Bills: 1928-2024", NYU Stern (rounded)';
// mean: the arithmetic yearly return; sd: its standard deviation (both %).
export const ASSUMPTIONS = {
  stocks: { name: 'Stocks', mean: 11.8, sd: 19.5, from: 'S&P 500 with dividends, 1928-2024' },
  bonds: { name: 'Bonds', mean: 4.9, sd: 7.8, from: '10-year US Treasury bonds, 1928-2024' },
  shortBonds: { name: 'Short-term bonds', mean: 4.1, sd: 4.5, from: 'An assumption between bills and 10-year bonds; no separate series' },
  cash: { name: 'Cash and Treasury bills', mean: 3.3, sd: 3.0, from: '3-month Treasury bills, 1928-2024' },
};
export const INFLATION = 3.0; // % a year, about the 1928-2024 average (same source)
// Stocks and bonds have moved together sometimes and apart other times; a small positive figure is used.
const CORR = { 'stocks|bonds': 0.1, 'stocks|shortBonds': 0.05, 'bonds|shortBonds': 0.7, 'bonds|cash': 0.2, 'shortBonds|cash': 0.5, 'stocks|cash': 0 };
const corr = (a, b) => (a === b ? 1 : CORR[`${a}|${b}`] ?? CORR[`${b}|${a}`] ?? 0);

const BONDS = ['BND', 'AGG', 'BNDX', 'FXNAX', 'VBTLX', 'SCHZ', 'IUSB', 'TLT', 'IEF', 'GOVT', 'VGIT', 'VGLT', 'LQD', 'VCIT', 'MUB', 'TIP', 'SCHP'];
const SHORT = ['VGSH', 'BSV', 'SHY', 'SCHO', 'VCSH', 'SPTS', 'ISTB', 'VTIP', 'STIP'];
const CASH = ['SGOV', 'BIL', 'SHV', 'USFR', 'TFLO', 'CASH', 'USD'];
export function classOf(symbol) {
  const s = String(symbol).toUpperCase();
  return BONDS.includes(s) ? 'bonds' : SHORT.includes(s) ? 'shortBonds' : CASH.includes(s) ? 'cash' : 'stocks';
}
const KNOWN = new Set([...BONDS, ...SHORT, ...CASH, 'VTI', 'VXUS', 'VOO', 'IVV', 'SPY', 'SPLG', 'SCHB', 'VT', 'QQQM', 'QQQ', 'SCHD', 'VIG', 'VNQ', 'FXAIX', 'SWPPX', 'VFIAX', 'FSKAX', 'VTSAX', 'FTIHX', 'VTIAX', 'ITOT', 'IXUS', 'ACWI']);

const bad = m => Object.assign(new Error(m), { status: 400 });
const num = (v, lo, hi, what) => { const x = Number(v); if (!Number.isFinite(x) || x < lo || x > hi) throw bad(`${what} must be between ${lo} and ${hi}`); return x; };

// { VTI: 60, BND: 40 } (percentages, or dollar values such as an account's holdings) → class weights that
// add to 1, plus the symbols counted as stocks without being in the table.
export function classMix(mix) {
  if (!mix || typeof mix !== 'object' || Array.isArray(mix)) throw bad('Give the mix as fund symbols and percentages');
  const entries = Object.entries(mix);
  if (!entries.length || entries.length > 200) throw bad('Give 1 to 200 holdings');
  const w = {}, guessed = []; let total = 0;
  for (const [sym, pct] of entries) {
    if (!/^[A-Za-z][A-Za-z0-9.]{0,9}$/.test(sym)) throw bad(`"${String(sym).slice(0, 12)}" is not a fund symbol`);
    const p = num(pct, 0, 1e12, `The share of ${sym.toUpperCase()}`);
    if (!p) continue;
    const c = classOf(sym); w[c] = (w[c] || 0) + p; total += p;
    if (!KNOWN.has(sym.toUpperCase())) guessed.push(sym.toUpperCase());
  }
  if (total <= 0) throw bad('The shares add up to 0');
  for (const k of Object.keys(w)) w[k] /= total;
  return { weights: w, guessed };
}

// The mix's yearly arithmetic mean and standard deviation (as fractions).
export function mixStats(weights) {
  const ks = Object.keys(weights);
  let mean = 0, v = 0;
  for (const a of ks) mean += weights[a] * ASSUMPTIONS[a].mean / 100;
  for (const a of ks) for (const b of ks) v += weights[a] * weights[b] * corr(a, b) * (ASSUMPTIONS[a].sd / 100) * (ASSUMPTIONS[b].sd / 100);
  return { mean, sd: Math.sqrt(v) };
}

// A small seeded generator, so one question always gives one answer.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pctile = (xs, p) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(p * (xs.length - 1))))];
const r0 = x => Math.round(x), r1 = x => Math.round(x * 10) / 10;

export function estimate({ mix, amount = 10000, monthly = 0, years = 20, paths = 2000 } = {}) {
  const start = num(amount, 0, 1e9, 'The starting amount'), add = num(monthly, 0, 1e7, 'The monthly amount');
  const yrs = Math.round(num(years, 1, 50, 'Years'));
  if (start + add <= 0) throw bad('Give a starting amount or a monthly amount');
  const { weights, guessed } = classMix(mix);
  const { mean, sd } = mixStats(weights);
  // Lognormal monthly steps with the same yearly mean and spread.
  const s2 = Math.log(1 + (sd * sd) / ((1 + mean) ** 2)), mu = Math.log(1 + mean) - s2 / 2;
  const mm = mu / 12, ms = Math.sqrt(s2 / 12), months = yrs * 12, R = rng(20261211);
  const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
  const ends = new Array(paths);
  for (let i = 0; i < paths; i++) {
    let v = start;
    for (let m = 0; m < months; m++) v = v * Math.exp(mm + ms * gauss()) + add;
    ends[i] = v;
  }
  ends.sort((a, b) => a - b);
  const put = start + add * months, below = ends.filter(v => v < put).length / paths;
  const yearly = Math.exp(mu) - 1, badYear = Math.exp(mu - 1.645 * Math.sqrt(s2)) - 1;
  const real = v => v / (1 + INFLATION / 100) ** yrs;
  return {
    estimate: true,
    mix: Object.fromEntries(Object.entries(weights).map(([k, x]) => [k, r1(x * 100)])),
    guessed, years: yrs,
    note: guessed.length ? `${guessed.length} holding${guessed.length === 1 ? '' : 's'} not in the fund table ${guessed.length === 1 ? 'is' : 'are'} counted as the whole stock market. A single stock, a leveraged fund or crypto swings far more than that, so the real range is wider.` : '', amount: start, monthly: add, putIn: r0(put),
    yearly: { typical: r1(yearly * 100), average: r1(mean * 100), spread: r1(sd * 100), badYear: r1(badYear * 100) },
    end: { low: r0(pctile(ends, 0.1)), middle: r0(pctile(ends, 0.5)), high: r0(pctile(ends, 0.9)) },
    endAfterInflation: { low: r0(real(pctile(ends, 0.1))), middle: r0(real(pctile(ends, 0.5))), high: r0(real(pctile(ends, 0.9))) },
    chanceBelowPutIn: r0(below * 100),
    method: `${paths.toLocaleString('en-US')} simulated paths of monthly returns from long-run averages for each asset class; low and high are the 10th and 90th percentiles, so 1 path in 5 ends outside them.`,
    assumptions: Object.fromEntries(Object.keys(weights).map(k => [k, { ...ASSUMPTIONS[k] }])), inflation: INFLATION, source: SOURCE,
    limits: 'An estimate, not a promise or a forecast: real results can be far lower or higher, and can be a loss. It uses history only, not today\'s bond yields or stock prices; it leaves out fund costs, taxes and fees, and assumes the mix is kept (rebalanced) every month. Not personal advice.',
  };
}

export const estimateRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', (req, res) => res.json({ on: legalGate('returnEstimates'), assumptions: ASSUMPTIONS, inflation: INFLATION, source: SOURCE }));
  r.post('/', (req, res) => {
    if (!rateLimit('estimate:' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Too many estimates. Wait a minute and try again.' });
    if (!legalGate('returnEstimates')) return res.status(403).json({ error: 'Return estimates are off. The owner turns them on in Admin → Security → Legal gates.', off: true });
    try { res.json(estimate({ mix: req.body?.mix, amount: req.body?.amount, monthly: req.body?.monthly, years: req.body?.years })); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not make the estimate' }); }
  });
  return r;
})();
