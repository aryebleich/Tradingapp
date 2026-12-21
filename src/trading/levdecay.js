// What holding a leveraged ETF really did (LEV-10): the fund against its multiple of the index over the same
// days, split into the part that comes from resetting every day (the path) and the rest (fees, financing and
// tracking). Then a what-if: the fund's result for a hold when the index ends flat, at its own volatility.
// Arithmetic on past prices. It never predicts and never orders; every answer carries the risk note.
import { LEVERAGED, RISK_NOTE } from './leveraged.js';

// A plain, unleveraged fund on the same index, so both sides include dividends the same way.
export const PLAIN = { 'S&P 500': 'SPY', 'Nasdaq-100': 'QQQ', 'Dow Jones Industrial Average': 'DIA', 'Russell 2000': 'IWM', 'Technology Select Sector Index': 'XLK', 'ICE Semiconductor Index': 'SOXX',
  'Financial Select Sector Index': 'XLF', 'Health Care Select Sector Index': 'XLV', 'S&P Biotechnology Select Industry Index': 'XBI', 'Energy Select Sector Index': 'XLE' };
export const FUNDS = LEVERAGED.map(([symbol, name, leverage, underlying]) => ({ symbol, name, leverage, underlying, plain: PLAIN[underlying] })).filter(f => f.plain);
const bad = (m, field) => Object.assign(new Error(m), { status: 400, ...(field ? { field } : {}) });
const r2 = x => Math.round(x * 100) / 100 + 0; // + 0 turns -0 into 0

// Days both have, from the last close on or before `from` to the last one on or before `to`.
export function align(a, b, from, to) {
  const m = new Map(b.dates.map((d, i) => [d, b.closes[i]])), rows = a.dates.map((d, i) => [d, a.closes[i], m.get(d)]).filter(r => r[1] > 0 && r[2] > 0 && r[0] <= to);
  let s = 0; for (let i = 0; i < rows.length && rows[i][0] <= from; i++) s = i;
  return rows.slice(s);
}
// rows: [date, fund close, plain fund close]. Percentages of the starting value.
export function holding(rows, L) {
  if (rows.length < 2) throw bad('Pick dates with at least one full trading day between them', 'from');
  let model = 1, worst = 0, peak = rows[0][1]; const daily = [];
  for (let i = 1; i < rows.length; i++) {
    const f = rows[i][1] / rows[i - 1][1] - 1, x = rows[i][2] / rows[i - 1][2] - 1;
    if (Math.abs(f - L * x) > 0.25) throw Object.assign(new Error(`The prices for ${rows[i][0]} do not fit together (a share split may be missing), so no result is shown.`), { status: 409 });
    model *= Math.max(0, 1 + L * x); daily.push(x);
    peak = Math.max(peak, rows[i][1]); worst = Math.min(worst, rows[i][1] / peak - 1);
  }
  const fund = rows.at(-1)[1] / rows[0][1] - 1, index = rows.at(-1)[2] / rows[0][2] - 1, simple = Math.max(-1, L * index);
  const mean = daily.reduce((a, b) => a + b, 0) / daily.length, sd = daily.length > 5 ? Math.sqrt(daily.reduce((a, b) => a + (b - mean) ** 2, 0) / (daily.length - 1)) : null;
  return { from: rows[0][0], to: rows.at(-1)[0], days: rows.length - 1, fund: r2(fund * 100), index: r2(index * 100), simple: r2(simple * 100), gap: r2((fund - simple) * 100),
    path: r2((model - 1 - simple) * 100), rest: r2((fund - (model - 1)) * 100), worstDrop: r2(worst * 100), vol: sd == null ? null : r2(sd * Math.sqrt(252) * 100) };
}
// A fund that resets daily, over `days`, when the index ends `move`% away at a yearly volatility of `vol`%.
// The standard result for daily-rebalanced funds, before fees and financing.
export function whatIf(L, vol, days, move = 0) {
  const v = vol / 100, t = days / 252;
  return r2(((1 + move / 100) ** L * Math.exp((L - L * L) / 2 * v * v * t) - 1) * 100);
}
export const HOLDS = [[1, '1 day'], [5, '1 week'], [21, '1 month'], [63, '3 months'], [126, '6 months'], [252, '1 year']];

// Since when each open leveraged position is held: the first buy after the last time it was at zero.
export function openedAt(fills) {
  const m = new Map();
  for (const f of [...fills].sort((a, b) => a.at - b.at || a.id - b.id)) {
    const k = f.account + '|' + f.symbol, p = m.get(k) || { account: f.account, symbol: f.symbol, qty: 0, at: null };
    const q = +(p.qty + (f.side === 'sell' ? -f.qty : f.qty)).toFixed(6);
    if (q <= 1e-6) m.delete(k); else m.set(k, { ...p, qty: q, at: p.at ?? f.at });
  }
  return [...m.values()];
}

const iso = t => new Date(t).toISOString().slice(0, 10);
export async function decay(userId, { symbol, from, to }, t = Date.now()) {
  const fund = FUNDS.find(f => f.symbol === String(symbol || '').trim().toUpperCase());
  if (!fund) throw bad('Pick one of the listed leveraged funds', 'symbol');
  const day = /^\d{4}-\d{2}-\d{2}$/, today = iso(t), end = to || today, start = from || iso(t - 182 * 864e5), oldest = iso(t - 5 * 365 * 864e5);
  if (!day.test(start) || isNaN(Date.parse(start))) throw bad('Pick the day you bought', 'from');
  if (!day.test(end) || isNaN(Date.parse(end))) throw bad('Pick the day you sold, or leave it empty for today', 'to');
  if (start >= end) throw bad('The first day must be before the last day', 'from');
  if (start < oldest) throw bad('Pick a first day in the last 5 years', 'from');
  const { getBars } = await import('./brokers.js'), since = `${+oldest.slice(0, 4) - 1}-01-02`; // one start date, so the price cache is shared
  const [a, b] = await Promise.all([getBars(fund.symbol, since, userId), getBars(fund.plain, since, userId)]);
  const sample = a.source === 'synthetic' || b.source === 'synthetic';
  // Sample prices (development only) know nothing of each other: the fund's are built from the index's.
  if (sample) { let p = 100; a.dates = b.dates; a.closes = b.closes.map((c, i) => (p = i ? p * Math.max(0.01, 1 + fund.leverage * (c / b.closes[i - 1] - 1) - 0.00004) : p)); }
  const rows = align(a, b, start, end > today ? today : end);
  if (rows.length < 2) throw Object.assign(new Error(`There are no daily prices for ${fund.symbol} in those dates yet.`), { status: 409 });
  const h = holding(rows, fund.leverage), all = holding(align(a, b, iso(Date.parse(b.dates.at(-1)) - 365 * 864e5), end), fund.leverage);
  const vol = h.days >= 20 && h.vol ? h.vol : all.vol;
  return { ...fund, ...h, volUsed: vol, holds: HOLDS.map(([d, name]) => ({ days: d, name, flat: whatIf(fund.leverage, vol, d, 0) })),
    points: thin(rows).map(r => ({ d: r[0], fund: r2((r[1] / rows[0][1] - 1) * 100), simple: r2(Math.max(-1, fund.leverage * (r[2] / rows[0][2] - 1)) * 100) })),
    source: sample ? 'Sample prices (no market data here)' : `Daily closing prices, dividends included (${a.source})`, riskNote: RISK_NOTE };
}
const thin = rows => { const k = Math.ceil(rows.length / 200); return rows.filter((_, i) => i % k === 0 || i === rows.length - 1); };

// The member's own leveraged positions with how long they have been held.
export async function mine(userId, t = Date.now()) {
  const { all } = await import('../core/db.js'), syms = FUNDS.map(f => f.symbol);
  const fills = await all(`SELECT id, account, symbol, side, qty, at FROM fills WHERE user_id = ? AND symbol IN (${syms.map(() => '?').join(',')}) ORDER BY at, id`, userId, ...syms);
  return openedAt(fills).map(p => ({ account: p.account, symbol: p.symbol, qty: p.qty, since: iso(p.at), days: Math.floor((t - p.at) / 864e5) }));
}
