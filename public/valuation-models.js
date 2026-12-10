// Fundamentals models (FUND-01; registry F-07, F-08, F-10), shared by the server (defaults from SEC
// filings, src/market/stock.js) and the stock page (the member changes the inputs and sees it again).
//   - dcf: a discounted cash flow illustration from free cash flow, growth, a discount rate and a
//     terminal growth rate. It is a model of the member's own assumptions, not a price target.
//   - piotroski: the nine-point F-score from two fiscal years of filings.
//   - altman: the Altman Z-score (the original five ratios); made for manufacturers, not banks.
// Rows are statements().rows from src/market/stock.js, oldest first.
export const DCF_NOTE = 'An illustration of your own assumptions, not a price target or a forecast. Small changes to growth or the discount rate move the result a lot.';
export const HEALTH_NOTE = 'Scores from the company\'s annual reports (10-K). They describe the past year; they do not predict the price. Not investment advice.';
const r2 = (x, d = 2) => (x == null || !Number.isFinite(+x) ? null : +(+x).toFixed(d));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ok = x => x != null && Number.isFinite(+x);

// ---------- DCF ----------
export const DCF_LIMITS = { growth: [-20, 40], years: [3, 10], terminalGrowth: [-2, 4], discount: [4, 20] };
export function dcfDefaults(rows = []) {
  const last = rows.at(-1); if (!last) return { enough: false, reason: 'No annual reports to start from.' };
  const fcf = last.fcf, shares = last.shares;
  if (!(fcf > 0)) return { enough: false, reason: 'Free cash flow was not positive in the last fiscal year, so a cash-flow model has nothing to grow.', year: last.year };
  if (!(shares > 0)) return { enough: false, reason: 'The share count is missing from the filings.', year: last.year };
  const first = rows.find(x => x.revenue > 0), span = first ? last.year - first.year : 0;
  const cagr = first && span > 0 && last.revenue > 0 ? ((last.revenue / first.revenue) ** (1 / span) - 1) * 100 : null;
  return { enough: true, year: last.year, fcf, shares, cash: last.cash || 0, debt: last.debt || 0,
    growth: r2(cagr == null ? 5 : clamp(cagr, -5, 15), 1), growthFrom: cagr == null ? 'a 5% placeholder (no revenue history)' : `revenue growth over ${span} years, kept between -5% and 15%`,
    years: 5, terminalGrowth: 2.5, discount: 9 };
}
export function dcf({ fcf, growth = 5, years = 5, terminalGrowth = 2.5, discount = 9, cash = 0, debt = 0, shares }) {
  const L = DCF_LIMITS, bad = m => ({ ok: false, error: m });
  if (!(fcf > 0) || !(shares > 0)) return bad('Free cash flow and the share count must be above zero.');
  for (const [k, v] of Object.entries({ growth, years, terminalGrowth, discount })) if (!ok(v) || v < L[k][0] || v > L[k][1]) return bad(`${k === 'terminalGrowth' ? 'Terminal growth' : k[0].toUpperCase() + k.slice(1)} must be between ${L[k][0]} and ${L[k][1]}.`);
  if (discount - terminalGrowth < 1) return bad('The discount rate must be at least 1 point above terminal growth.');
  const g = growth / 100, r = discount / 100, tg = terminalGrowth / 100, n = Math.round(years), flows = [];
  let pv = 0, cf = fcf;
  for (let t = 1; t <= n; t++) { cf *= 1 + g; const d = cf / (1 + r) ** t; pv += d; flows.push({ year: t, fcf: Math.round(cf), pv: Math.round(d) }); }
  const terminal = cf * (1 + tg) / (r - tg), pvTerminal = terminal / (1 + r) ** n, ev = pv + pvTerminal, equity = ev + (cash || 0) - (debt || 0);
  return { ok: true, flows, pvFlows: Math.round(pv), pvTerminal: Math.round(pvTerminal), terminalShare: r2(pvTerminal / ev * 100, 0), ev: Math.round(ev), equity: Math.round(equity), perShare: r2(equity / shares) };
}

// ---------- Piotroski F-score ----------
export function piotroski(rows = []) {
  const a = rows.at(-1), b = rows.at(-2); if (!a || !b) return { enough: false, reason: 'Needs two fiscal years of reports.' };
  const div = (x, y) => (ok(x) && ok(y) && y !== 0 ? x / y : null), cmp = (x, y, f) => (x == null || y == null ? null : f(x, y));
  const roa = r => div(r.netIncome, r.assets), lev = r => div(r.debt ?? 0, r.assets), cr = r => div(r.currentAssets, r.currentLiabilities), gm = r => div(r.grossProfit, r.revenue), at = r => div(r.revenue, r.assets);
  const tests = [
    ['profit', 'Profitable (net income above zero)', ok(a.netIncome) ? a.netIncome > 0 : null],
    ['cash', 'Cash from operations above zero', ok(a.ocf) ? a.ocf > 0 : null],
    ['roa', 'Return on assets improved', cmp(roa(a), roa(b), (x, y) => x > y)],
    ['accruals', 'Cash from operations above net income', ok(a.ocf) && ok(a.netIncome) ? a.ocf > a.netIncome : null],
    ['leverage', 'Long-term debt to assets fell (or stayed at zero)', cmp(lev(a), lev(b), (x, y) => x < y || (x === 0 && y === 0))],
    ['liquidity', 'Current ratio improved', cmp(cr(a), cr(b), (x, y) => x > y)],
    ['shares', 'No new shares (count not up more than 1%)', cmp(a.shares, b.shares, (x, y) => x <= y * 1.01)],
    ['margin', 'Gross margin improved', cmp(gm(a), gm(b), (x, y) => x > y)],
    ['turnover', 'Asset turnover improved', cmp(at(a), at(b), (x, y) => x > y)],
  ].map(([key, label, pass]) => ({ key, label, pass }));
  const known = tests.filter(t => t.pass != null).length, score = tests.filter(t => t.pass).length;
  if (known < 6) return { enough: false, reason: 'Too many figures are missing from the filings.', tests };
  return { enough: true, year: a.year, vs: b.year, score, known, tests, band: score >= 7 ? 'strong' : score <= 3 ? 'weak' : 'middling' };
}

// ---------- Altman Z-score ----------
export function altman(row, { marketCap = null, retained = null, financial = false } = {}) {
  if (!row) return { enough: false, reason: 'No annual report.' };
  if (financial) return { enough: false, reason: 'The Z-score was built for manufacturers; it does not apply to banks, insurers and other financial companies.' };
  const ta = row.assets, missing = [];
  const need = { 'working capital': ok(row.currentAssets) && ok(row.currentLiabilities), 'retained earnings': ok(retained), 'operating income': ok(row.operatingIncome), 'market value': marketCap > 0, 'total liabilities': row.liabilities > 0, revenue: ok(row.revenue) };
  for (const [k, v] of Object.entries(need)) if (!v) missing.push(k);
  if (!(ta > 0) || missing.length) return { enough: false, reason: `Missing from the filings: ${missing.join(', ') || 'total assets'}.` };
  const parts = [
    ['Working capital / assets', 1.2, (row.currentAssets - row.currentLiabilities) / ta],
    ['Retained earnings / assets', 1.4, retained / ta],
    ['Operating income / assets', 3.3, row.operatingIncome / ta],
    ['Market value / liabilities', 0.6, marketCap / row.liabilities],
    ['Sales / assets', 1.0, row.revenue / ta],
  ].map(([label, weight, ratio]) => ({ label, weight, ratio: r2(ratio, 3), points: r2(weight * ratio, 2) }));
  const z = r2(parts.reduce((s, p) => s + p.weight * (+p.ratio), 0), 2);
  return { enough: true, year: row.year, z, parts, zone: z > 2.99 ? 'safe' : z >= 1.81 ? 'grey' : 'distress' };
}

// ---------- fair value from P/E multiples (FUND-02, registry F-07) ----------
// Earnings per share × a P/E: the stock's own average of up to five years, its sector's median, and one the member
// picks. The range is the lowest to the highest of them. An illustration, like the DCF.
export function multiplesRange({ eps, ownPE = null, sectorPE = null, myPE = null, price = null } = {}) {
  if (!(eps > 0)) return { ok: false, error: 'Earnings per share must be above zero for a P/E value.' };
  const rows = [['Its own average P/E', ownPE], ['Its sector\'s P/E', sectorPE], ['Your P/E', myPE]]
    .filter(([, m]) => m > 0 && m <= 200).map(([label, m]) => ({ label, pe: r2(+m, 1), value: r2(eps * m) }));
  if (!rows.length) return { ok: false, error: 'Enter a P/E between 0 and 200.' };
  const vals = rows.map(x => x.value), low = Math.min(...vals), high = Math.max(...vals);
  const where = price > 0 ? (price < low ? 'below' : price > high ? 'above' : 'inside') : null;
  return { ok: true, rows, low, high, where };
}
