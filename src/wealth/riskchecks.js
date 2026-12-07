// AITOOLS-03 (registry A-08, docs/research/ai-tools.md rank 3): daily risk checks in plain words, on
// #/riskview. Rules decide every check; each one reports "ok" or "look" with its numbers, so the member
// sees what was checked as well as what was found. The daily alert is off until the member turns it on.
//   position     one holding over the member's own limit (20% of the account unless they set another)
//   together     holdings that have moved together (daily returns, 90 days, correlation 0.8 or more)
//   earnings     an option whose underlying reports earnings before the option expires
//   margin       how far prices could fall before a margin call, when the account borrows
import { parseOcc } from '../alpaca/data.js';

const r1 = x => Math.round(x * 10) / 10;
export const DEFAULTS = { limitPct: 20, alert: false };
export const MAINTENANCE = 0.25; // FINRA's minimum; many brokers ask for 30% or more
export const NOTE = 'Rule checks on your own account, from past prices and the earnings calendar. They point at risks to look at; they are not advice and do not predict prices.';

export function cleanSettings(b = {}, prev = DEFAULTS) {
  const lim = +b.limitPct;
  return { limitPct: Number.isFinite(lim) && lim >= 5 && lim <= 100 ? Math.round(lim) : prev.limitPct, alert: b.alert === undefined ? !!prev.alert : b.alert === true || b.alert === 'on' || b.alert === 'true' };
}

export function corr(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0); if (n < 20) return null;
  const x = a.slice(-n), y = b.slice(-n), mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : null;
}

// rows: [{ symbol, value }] (stock and fund holdings); equity: the account's value.
export function positionCheck(rows, equity, limitPct = DEFAULTS.limitPct) {
  const over = rows.filter(r => equity > 0 && r.value / equity * 100 > limitPct).map(r => ({ symbol: r.symbol, pct: r1(r.value / equity * 100) }));
  return { key: 'position', title: 'One holding over your limit', status: over.length ? 'look' : 'ok', items: over,
    text: over.length ? `${over.map(o => `${o.symbol} is ${o.pct}%`).join(', ')} of the account, over your limit of ${limitPct}%.` : `No holding is over your limit of ${limitPct}% of the account.` };
}

// series: { SYMBOL: daily returns }; holdings under 5% of the account are left out (too small to matter here).
export function togetherCheck(rows, series, equity, { min = 0.8, days = 90 } = {}) {
  const big = rows.filter(r => equity > 0 && r.value / equity >= 0.05 && series[r.symbol]?.length), pairs = [];
  for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
    const c = corr(series[big[i].symbol].slice(-days), series[big[j].symbol].slice(-days));
    if (c != null && c >= min) pairs.push({ a: big[i].symbol, b: big[j].symbol, corr: Math.round(c * 100) / 100, pct: r1((big[i].value + big[j].value) / equity * 100) });
  }
  pairs.sort((x, y) => y.corr - x.corr);
  return { key: 'together', title: 'Holdings that move together', status: pairs.length ? 'look' : 'ok', items: pairs.slice(0, 5),
    text: pairs.length ? `${pairs.slice(0, 3).map(p => `${p.a} and ${p.b} (${p.corr}, together ${p.pct}% of the account)`).join('; ')} have moved almost in step over the last ${days} trading days, so they may fall together too.`
      : big.length >= 2 ? `None of your larger holdings moved closely together over the last ${days} trading days.` : 'Fewer than two holdings of 5% or more, so nothing to compare.' };
}

// options: position symbols in OCC form; earnings: [{ symbol, date }]; today: 'YYYY-MM-DD'.
export function earningsCheck(optionSymbols, earnings, today) {
  const hits = [];
  for (const s of optionSymbols) {
    const o = parseOcc(s); if (!o) continue;
    const e = earnings.filter(x => x.symbol === o.root && x.date >= today && x.date <= o.expiration).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (e) hits.push({ symbol: s, underlying: o.root, expiration: o.expiration, earnings: e.date });
  }
  return { key: 'earnings', title: 'Earnings before an option expires', status: hits.length ? 'look' : 'ok', items: hits,
    text: hits.length ? `${hits.map(h => `${h.underlying} reports on ${h.earnings}, before your option expires on ${h.expiration}`).join('; ')}. Option prices often drop sharply after earnings as the expected move is used up.`
      : optionSymbols.length ? 'None of your options has earnings before it expires.' : 'No options held.' };
}

// The margin cushion for a long account that borrows (cash below zero).
export function marginCheck({ cash, longValue }, maintenance = MAINTENANCE) {
  const loan = Math.max(0, -(+cash || 0));
  if (!loan || !(longValue > 0)) return { key: 'margin', title: 'Distance to a margin call', status: 'ok', items: [], text: 'The account is not borrowing, so there is no margin call to watch.' };
  const fall = 1 - loan / ((1 - maintenance) * longValue), pct = r1(Math.max(0, fall) * 100);
  return { key: 'margin', title: 'Distance to a margin call', status: pct < 25 ? 'look' : 'ok', items: [{ loan: Math.round(loan), fallPct: pct }],
    text: `You borrow about $${Math.round(loan).toLocaleString('en-US')}. If your holdings fell about ${pct}% together, equity would reach the ${Math.round(maintenance * 100)}% minimum and the broker could sell to cover. Many brokers ask for more than the minimum.` };
}

export function runChecks({ rows, equity, cash, series = {}, optionSymbols = [], earnings = [], today, settings = DEFAULTS }) {
  const stocks = rows.filter(r => !parseOcc(r.symbol));
  return [
    positionCheck(stocks, equity, settings.limitPct),
    togetherCheck(stocks, series, equity),
    earningsCheck(optionSymbols, earnings, today),
    marginCheck({ cash, longValue: rows.reduce((a, r) => a + Math.max(0, r.value), 0) }),
  ];
}
