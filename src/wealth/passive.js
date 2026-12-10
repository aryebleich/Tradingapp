// Passive vs active, live (HOME-02C, on #/wealth → "Passive vs active"). The member's own paper trading
// since a start date, against one index fund bought with the same money on the same day and held.
//  • Active: the paper account's recorded daily value (equity_history), less an ESTIMATE of trading
//    costs the paper simulator does not charge: each fill's value × the cost in basis points (the bid/ask
//    spread and price impact a real order pays; commissions are $0). The member can change the estimate.
//  • Passive: the starting value × the fund's close today ÷ its close on the start day, less the fund's
//    yearly expense ratio for the time held. One purchase, so no trading cost. Dividends are included
//    because the closes are adjusted for them (adjustment=all).
// Past results, paper money: neither side is a forecast or a recommendation.
import { all } from '../core/db.js';
import { getBars } from '../trading/brokers.js';

// Expense ratios as the issuers publish them (yearly, in percent); the fund's own page is the authority.
export const FUNDS = {
  VOO: { name: 'Vanguard S&P 500 ETF', expensePct: 0.03 },
  SPY: { name: 'SPDR S&P 500 ETF Trust', expensePct: 0.0945 },
  VTI: { name: 'Vanguard Total Stock Market ETF', expensePct: 0.03 },
  QQQ: { name: 'Invesco QQQ Trust (Nasdaq-100)', expensePct: 0.2 },
};
export const DEFAULT_COST_BPS = 5;
export const NOTE = 'Paper money and past results, not a forecast. Trading costs on the active side are an estimate (the paper account fills without a spread). The fund side uses dividend-adjusted closes, less its expense ratio. Taxes are not included: in a taxable account, frequent selling usually adds tax that a held fund defers.';
const r2 = x => Math.round(x * 100) / 100;

// Pure. hist: [{ day, equity }] oldest first; fund: { dates, closes } (dividend-adjusted); fills: [{ at (ms), qty, price }].
export function passiveVsActive({ hist, fund, fills = [], expensePct = 0.03, costBps = DEFAULT_COST_BPS }) {
  const h = (hist || []).filter(x => x && x.equity > 0).sort((a, b) => a.day.localeCompare(b.day));
  const px = new Map((fund?.dates || []).map((d, i) => [d, +fund.closes[i]]));
  // The start: the first recorded day that has a fund close (a weekend or holiday moves it to the next).
  const start = h.find(x => px.get(x.day) > 0);
  if (!start || h.length < 2) return { enough: false, days: h.length };
  const rows = h.filter(x => x.day >= start.day && px.get(x.day) > 0);
  const startMs = Date.parse(start.day + 'T21:00:00Z'), p0 = px.get(start.day), v0 = start.equity;
  const fl = (fills || []).filter(f => f.at >= Date.parse(start.day + 'T00:00:00Z')).map(f => ({ day: new Date(f.at).toISOString().slice(0, 10), value: Math.abs(+f.qty * +f.price) || 0 }));
  let cum = 0, fi = 0; fl.sort((a, b) => a.day.localeCompare(b.day));
  const curve = rows.map(x => {
    while (fi < fl.length && fl[fi].day <= x.day) cum += fl[fi++].value;
    const years = (Date.parse(x.day + 'T21:00:00Z') - startMs) / (365.25 * 864e5);
    const passive = v0 * px.get(x.day) / p0 * (1 - expensePct / 100) ** years;
    return { day: x.day, active: r2(x.equity - cum * costBps / 1e4), activeBeforeCosts: r2(x.equity), passive: r2(passive), traded: r2(cum) };
  });
  const last = curve[curve.length - 1], pct = v => r2((v / v0 - 1) * 100);
  return {
    enough: true, start: start.day, end: last.day, days: curve.length, startValue: r2(v0),
    active: { value: last.active, returnPct: pct(last.active), beforeCosts: last.activeBeforeCosts, costs: r2(last.activeBeforeCosts - last.active), trades: fl.length, traded: last.traded, turnover: r2(last.traded / v0) },
    passive: { value: last.passive, returnPct: pct(last.passive), expense: r2(v0 * px.get(last.day) / p0 - last.passive) },
    differencePct: r2(pct(last.active) - pct(last.passive)), costBps, expensePct,
    curve: curve.length > 400 ? curve.filter((_, i) => i % Math.ceil(curve.length / 400) === 0 || i === curve.length - 1) : curve,
  };
}

// The member's paper account against `fund` (one of FUNDS).
export async function passiveReport(userId, { fund = 'VOO', costBps = DEFAULT_COST_BPS } = {}) {
  const f = FUNDS[String(fund).toUpperCase()] ? String(fund).toUpperCase() : 'VOO';
  const bps = Math.max(0, Math.min(100, Number.isFinite(+costBps) ? +costBps : DEFAULT_COST_BPS));
  const hist = await all("SELECT day, equity FROM equity_history WHERE user_id = ? AND account = 'paper' ORDER BY day", userId);
  const base = { fund: f, fundName: FUNDS[f].name, expensePct: FUNDS[f].expensePct, costBps: bps, funds: Object.entries(FUNDS).map(([k, v]) => ({ symbol: k, ...v })), note: NOTE };
  if (hist.length < 2) return { ...base, enough: false, days: hist.length };
  // getBars needs a start at least 400 days back; the closes from the first recorded day are used.
  const far = new Date(Date.now() - 410 * 864e5).toISOString().slice(0, 10);
  const bars = await getBars(f, hist[0].day < far ? hist[0].day : far, userId);
  const fills = await all("SELECT qty, price, at FROM fills WHERE user_id = ? AND account = 'paper' AND at >= ? ORDER BY at", userId, Date.parse(hist[0].day + 'T00:00:00Z'));
  return { ...base, ...passiveVsActive({ hist, fund: bars, fills, expensePct: FUNDS[f].expensePct, costBps: bps }) };
}
