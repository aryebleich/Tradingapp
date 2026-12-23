// Leveraged ETF Opening Momentum Breakout (LEV-01): long only, intraday, US/Eastern exchange time.
// The pure engine shared by the backtest, the paper run and the live run, so all three take the same
// decisions: tick(state, market, config) returns the next state, the orders to place and the reasons;
// applyFill(state, fill) books what the broker (or the backtest's fill model) did. Nothing here reads a
// clock, the network or the database. Every number comes from CONFIG (cleanConfig), none from the code.
//
// The day, in exchange minutes after midnight (9:30 = 570):
//   09:15 pre-market filters and ranking (top 3 underlyings by |gap%| x pre-market volume ratio, bull
//         ETF on a gap up, bear ETF on a gap down; event days skip or halve; VIX above the limit halves)
//   09:45 the opening 15 minutes: RVOL15, direction agreement, score; the single best ETF or no trade
//   09:45-11:30 entry on a 5-minute close above the opening-range high, on 1.5x the day's average
//         5-minute volume, above VWAP; a marketable limit (never a market order), cancelled after 2 minutes;
//         one re-entry a day at most, none after 13:30
//   management: the protective stop at the broker; breakeven at +1R; a third sold at +2R; after +1R exit
//         on a 5-minute close below max(9-EMA, VWAP)
//   15:00 flatten everything and cancel every order (never overnight); 15:05 check flat, alert if not
//   breakers: -2% on the day or 2 losses in a row stop the day; a 10% drawdown halves the risk; 15%
//         switches live to paper. Leveraged and inverse ETFs are high risk and reset daily.

// Each pair: the underlying, its bull fund, its bear fund and their daily leverage (NUGT/DUST and ERX/ERY
// have been 2x since 2020).
export const UNIVERSE = [
  ['QQQ', 'TQQQ', 'SQQQ'], ['SPY', 'UPRO', 'SPXU'], ['SMH', 'SOXL', 'SOXS'], ['IWM', 'TNA', 'TZA'], ['XLK', 'TECL', 'TECS'],
  ['XLF', 'FAS', 'FAZ'], ['XBI', 'LABU', 'LABD'], ['GDX', 'NUGT', 'DUST', 2], ['XLE', 'ERX', 'ERY', 2],
].map(([u, bull, bear, lev = 3]) => ({ u, bull, bear, lev }));
// Every pair with a bull and a bear fund ("All leveraged ETFs" in the settings): the core nine, more
// indexes, sectors, bonds, countries and commodities, and the 2x single-stock funds.
export const UNIVERSE_ALL = [...UNIVERSE, ...[
  ['DIA', 'UDOW', 'SDOW'], ['TLT', 'TMF', 'TMV'], ['EEM', 'EDC', 'EDZ'], ['FXI', 'YINN', 'YANG'], ['IYR', 'DRN', 'DRV'],
  ['GDXJ', 'JNUG', 'JDST', 2], ['XOP', 'GUSH', 'DRIP', 2], ['GLD', 'UGL', 'GLL', 2], ['SLV', 'AGQ', 'ZSL', 2], ['USO', 'UCO', 'SCO', 2],
  ['TSLA', 'TSLT', 'TSLZ', 2], ['NVDA', 'NVDX', 'NVDQ', 2], ['MSTR', 'MSTU', 'MSTZ', 2],
].map(([u, bull, bear, lev = 3]) => ({ u, bull, bear, lev }))];
// Every leveraged or inverse fund the scanner's list checks: both sides of every pair, and funds without a
// pair here. lev is the daily multiple (negative for inverse funds).
export const LEV_ETFS = [
  ...UNIVERSE_ALL.flatMap(p => [{ s: p.bull, u: p.u, lev: p.lev }, { s: p.bear, u: p.u, lev: -p.lev }]),
  ...[['SPXL', 'SPY', 3], ['SPXS', 'SPY', -3], ['SSO', 'SPY', 2], ['SDS', 'SPY', -2], ['QLD', 'QQQ', 2], ['QID', 'QQQ', -2], ['SH', 'SPY', -1], ['PSQ', 'QQQ', -1],
    ['UTSL', 'XLU', 3], ['RETL', 'XRT', 3], ['DPST', 'KRE', 3], ['CURE', 'XLV', 3], ['DFEN', 'ITA', 3], ['NAIL', 'ITB', 3], ['UVXY', 'VIX futures', 1.5], ['BITX', 'Bitcoin', 2]]
    .map(([s, u, lev]) => ({ s, u, lev })),
];

// The funds' underlyings that trade as a symbol (not 'VIX futures' or 'Bitcoin'), for the scanner's
// "Underlying ETFs" view: what each one tracks, and which are single stocks rather than ETFs.
export const UNDER_NAMES = {
  QQQ: 'Nasdaq-100', SPY: 'S&P 500', SMH: 'Semiconductors', IWM: 'Russell 2000', XLK: 'Technology', XLF: 'Financials',
  XBI: 'Biotech', GDX: 'Gold miners', XLE: 'Energy', DIA: 'Dow Jones 30', TLT: '20+ year Treasuries', EEM: 'Emerging markets',
  FXI: 'China large caps', IYR: 'Real estate', GDXJ: 'Junior gold miners', XOP: 'Oil and gas producers', GLD: 'Gold',
  SLV: 'Silver', USO: 'Crude oil', XLU: 'Utilities', XRT: 'Retail', KRE: 'Regional banks', XLV: 'Health care',
  ITA: 'Aerospace and defense', ITB: 'Home builders', TSLA: 'Tesla (stock)', NVDA: 'NVIDIA (stock)', MSTR: 'MicroStrategy (stock)',
};
export const SINGLE_STOCKS = new Set(['TSLA', 'NVDA', 'MSTR']);
export const UNDERLYINGS = [...new Set(LEV_ETFS.map(x => x.u))].filter(u => /^[A-Z][A-Z.]{0,5}$/.test(u));

// Every parameter, with the defaults of the strategy document. Times are exchange minutes after midnight.
export const CONFIG = {
  mode: 'paper', // 'paper' or 'live' (live also needs liveConfirmed and the site's Admin gate); the backtest is its own tool
  liveConfirmed: false,
  enabled: false,
  account: 'paper',
  universe: UNIVERSE,
  universeSet: 'core', // 'core' = the nine pairs above; 'all' = every pair in UNIVERSE_ALL
  rankBy: 'gap', // 'gap' = |gap%| x pre-market volume ratio; 'volume' = the highest pre-market dollar volume
  t: { premarket: 555, select: 585, entryStart: 585, entryEnd: 690, noNewAfter: 810, flatten: 900, verifyFlat: 905, open: 570 },
  topN: 3, avgDays: 20, rvolMin: 1.5, barVolMult: 1.5,
  limitSlipPct: 0.1, cancelAfterMin: 2, maxReentries: 1,
  stopNearPct: 3, riskPct: 1, cashCapPct: 100, margin: false,
  beAtR: 1, scaleAtR: 2, scaleFrac: 1 / 3, emaLen: 9,
  dailyLossPct: 2, maxConsecLosses: 2, ddHalvePct: 10, ddDisablePct: 15,
  vixHalf: 30, vixUnknown: 'half', // when the VIX cannot be read: 'half' (default) or 'full'
  events: [], // [{ date: 'YYYY-MM-DD', type: 'FOMC' | 'CPI' | 'NFP' }]
  eventRule: { FOMC: 'skip', CPI: 'half', NFP: 'half' },
  commissionPerShare: 0, commissionMin: 0, slipPct: 0.05, // backtest costs, per side
  // 'risk' (default): trade only on a breakout, sized by riskPct. 'daily': every trading day put allocPct% of
  // yesterday's ending equity into the day's one fund, so gains and losses compound day to day.
  allocMode: 'risk', allocPct: 100,
};
export const EVENT_TYPES = ['FOMC', 'CPI', 'NFP'];
export const NOTE = 'A rules-based intraday strategy on leveraged and inverse ETFs. These funds are high risk, aim for a multiple of a single day\'s move and reset daily; positions are closed by 3:00 pm and never held overnight. A backtest is hypothetical and does not promise future results. Most opening breakouts fail; the stop limits the loss, not the gap past it. Not investment advice.';

const num = (v, lo, hi, d) => { const x = +v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const minOf = (v, d) => { if (typeof v === 'number') return num(v, 0, 1439, d); const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return m ? num(+m[1] * 60 + +m[2], 0, 1439, d) : d; };
const sym = s => (/^[A-Z][A-Z0-9.]{0,9}$/.test(String(s || '').trim().toUpperCase()) ? String(s).trim().toUpperCase() : null);
export const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// The member's settings, checked: unknown keys dropped, numbers clamped, times in order.
export function cleanConfig(c = {}) {
  const d = CONFIG, t = c.t || {};
  const out = {
    mode: c.mode === 'live' ? 'live' : 'paper', liveConfirmed: c.liveConfirmed === true, enabled: c.enabled === true,
    account: typeof c.account === 'string' && /^[a-z0-9_-]{1,40}$/i.test(c.account) ? c.account : 'paper',
    universeSet: c.universeSet === 'all' ? 'all' : 'core', rankBy: c.rankBy === 'volume' ? 'volume' : 'gap',
    universe: (c.universeSet === 'all' ? UNIVERSE_ALL : Array.isArray(c.universe) && !(c.universe.length === UNIVERSE_ALL.length && c.universe.every((x, i) => x?.bull === UNIVERSE_ALL[i].bull)) ? c.universe : d.universe).map(x => ({ u: sym(x?.u), bull: sym(x?.bull), bear: sym(x?.bear), lev: [1, 1.5, 2, 3].includes(+x?.lev) ? +x.lev : (UNIVERSE_ALL.find(p => p.bull === sym(x?.bull))?.lev || 3) })).filter(x => x.u && x.bull && x.bear).slice(0, 40),
    t: Object.fromEntries(Object.entries(d.t).map(([k, v]) => [k, minOf(t[k], v)])),
    topN: Math.round(num(c.topN, 1, 10, d.topN)), avgDays: Math.round(num(c.avgDays, 5, 60, d.avgDays)),
    rvolMin: num(c.rvolMin, 0, 20, d.rvolMin), barVolMult: num(c.barVolMult, 0, 20, d.barVolMult),
    limitSlipPct: num(c.limitSlipPct, 0, 2, d.limitSlipPct), cancelAfterMin: Math.round(num(c.cancelAfterMin, 1, 30, d.cancelAfterMin)), maxReentries: Math.round(num(c.maxReentries, 0, 3, d.maxReentries)),
    stopNearPct: num(c.stopNearPct, 0, 20, d.stopNearPct), riskPct: num(c.riskPct, 0.05, 5, d.riskPct), cashCapPct: num(c.cashCapPct, 1, 100, d.cashCapPct), margin: c.margin === true,
    beAtR: num(c.beAtR, 0.25, 5, d.beAtR), scaleAtR: num(c.scaleAtR, 0.5, 10, d.scaleAtR), scaleFrac: num(c.scaleFrac, 0, 0.9, d.scaleFrac), emaLen: Math.round(num(c.emaLen, 2, 50, d.emaLen)),
    dailyLossPct: num(c.dailyLossPct, 0.1, 20, d.dailyLossPct), maxConsecLosses: Math.round(num(c.maxConsecLosses, 1, 10, d.maxConsecLosses)),
    ddHalvePct: num(c.ddHalvePct, 1, 50, d.ddHalvePct), ddDisablePct: num(c.ddDisablePct, 1, 80, d.ddDisablePct),
    vixHalf: num(c.vixHalf, 5, 100, d.vixHalf), vixUnknown: c.vixUnknown === 'full' ? 'full' : 'half',
    events: (Array.isArray(c.events) ? c.events : []).filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e?.date) && EVENT_TYPES.includes(e?.type)).map(e => ({ date: e.date, type: e.type })).slice(0, 500),
    eventRule: Object.fromEntries(EVENT_TYPES.map(k => [k, ['skip', 'half', 'full'].includes(c.eventRule?.[k]) ? c.eventRule[k] : d.eventRule[k]])),
    commissionPerShare: num(c.commissionPerShare, 0, 1, d.commissionPerShare), commissionMin: num(c.commissionMin, 0, 50, d.commissionMin), slipPct: num(c.slipPct, 0, 2, d.slipPct),
    allocMode: c.allocMode === 'daily' ? 'daily' : 'risk', allocPct: num(c.allocPct, 1, 100, d.allocPct),
  };
  if (!out.universe.length) out.universe = d.universe;
  const T = out.t; T.select = Math.max(T.select, T.open + 1); T.entryStart = Math.max(T.entryStart, T.select); T.entryEnd = Math.max(T.entryEnd, T.entryStart);
  T.noNewAfter = Math.max(T.noNewAfter, T.entryEnd); T.flatten = Math.max(T.flatten, T.noNewAfter); T.verifyFlat = Math.max(T.verifyFlat, T.flatten + 1);
  if (out.ddDisablePct < out.ddHalvePct) out.ddDisablePct = out.ddHalvePct;
  return out;
}

// ---------- building blocks ----------
// The day's filter: a listed event skips the day or halves the size; the VIX above its limit halves it.
export function dayFilter(day, cfg, vix) {
  const reasons = []; let mult = 1;
  for (const e of cfg.events.filter(x => x.date === day)) {
    const rule = cfg.eventRule[e.type];
    if (rule === 'skip') return { skip: true, mult: 0, reasons: [`${e.type} day: no trading`] };
    if (rule === 'half') { mult = Math.min(mult, 0.5); reasons.push(`${e.type} day: half size`); }
  }
  if (vix == null || !Number.isFinite(+vix)) { if (cfg.vixUnknown === 'half') { mult = Math.min(mult, 0.5); reasons.push('VIX not available: half size'); } }
  else if (+vix > cfg.vixHalf) { mult = Math.min(mult, 0.5); reasons.push(`VIX ${(+vix).toFixed(1)} above ${cfg.vixHalf}: half size`); }
  return { skip: false, mult, reasons };
}

// 09:15: rows [{ u, prevClose, last, vol, avgVol }] -> the top N by |gap%| x pre-market volume ratio (or,
// with rankBy 'volume', by the highest pre-market dollar volume), each
// with the ETF to buy (bull on a gap up, bear on a gap down). Missing data leaves the underlying out, with why.
export function rankPremarket(rows, cfg) {
  const out = [], skipped = [];
  for (const x of rows || []) {
    const pair = cfg.universe.find(p => p.u === x.u); if (!pair) continue;
    if (!(x.prevClose > 0) || !(x.last > 0)) { skipped.push({ u: x.u, why: 'no prior close or pre-market price' }); continue; }
    const gapPct = (x.last - x.prevClose) / x.prevClose * 100;
    if (gapPct === 0) { skipped.push({ u: x.u, why: 'no gap' }); continue; }
    const volRatio = x.avgVol > 0 ? (x.vol || 0) / x.avgVol : 0;
    const dollarVol = (x.vol || 0) * x.last;
    out.push({ u: x.u, etf: gapPct > 0 ? pair.bull : pair.bear, side: gapPct > 0 ? 'bull' : 'bear', lev: pair.lev || 3, gapPct: +gapPct.toFixed(3), volRatio: +volRatio.toFixed(3), dollarVol: Math.round(dollarVol),
      rank: cfg.rankBy === 'volume' ? Math.round(dollarVol) : +(Math.abs(gapPct) * volRatio).toFixed(4) });
  }
  out.sort((a, b) => b.rank - a.rank || Math.abs(b.gapPct) - Math.abs(a.gapPct));
  return { top: out.slice(0, cfg.topN).filter(x => x.rank > 0), all: out, skipped };
}

// 09:45: the candidates with their opening 15 minutes { o, h, l, c, v, vwap, avgV } -> RVOL15, agreement,
// score; the single best ETF, or null and the reason.
export function selectEtf(cands, open15, cfg) {
  const scored = cands.map(c => {
    const b = open15?.[c.etf];
    if (!b || !(b.v >= 0) || !(b.avgV > 0)) return { ...c, rvol15: null, agree: 0, score: 0, why: 'no opening data' };
    const rvol15 = b.v / b.avgV, vw = b.vwap > 0 ? b.vwap : (b.h + b.l + b.c) / 3;
    const agree = b.c > vw && b.c > b.o ? 1 : 0;
    const score = rvol15 < cfg.rvolMin ? 0 : rvol15 * Math.abs(c.gapPct) * agree;
    return { ...c, rvol15: +rvol15.toFixed(3), agree, score: +score.toFixed(4), why: rvol15 < cfg.rvolMin ? `RVOL15 ${rvol15.toFixed(2)} below ${cfg.rvolMin}` : !agree ? 'price not above VWAP with a green opening bar' : '' };
  }).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || !(best.score > 0)) return { pick: null, scored, why: cands.length ? 'No candidate passed the opening check: ' + scored.map(s => `${s.etf} (${s.why || 'score 0'})`).join(', ') : 'No pre-market candidates' };
  return { pick: best, scored, why: '' };
}

// 1-minute bars [{ m, o, h, l, c, v }] (m = exchange minute of the bar's start) -> 5-minute bars from the open.
export function fiveMin(bars, open = 570, upTo = Infinity) {
  const out = new Map();
  for (const b of bars) {
    if (b.m < open || b.m >= upTo) continue;
    const s = open + Math.floor((b.m - open) / 5) * 5, x = out.get(s);
    if (!x) out.set(s, { m: s, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, n: 1 });
    else { x.h = Math.max(x.h, b.h); x.l = Math.min(x.l, b.l); x.c = b.c; x.v += b.v; x.n++; }
  }
  return [...out.values()].filter(x => x.m + 5 <= upTo).sort((a, b) => a.m - b.m);
}
// The session VWAP up to (not including) minute upTo.
export function vwapAt(bars, open = 570, upTo = Infinity) {
  let pv = 0, v = 0;
  for (const b of bars) if (b.m >= open && b.m < upTo) { pv += (b.vw > 0 ? b.vw : (b.h + b.l + b.c) / 3) * b.v; v += b.v; }
  return v > 0 ? pv / v : null;
}
export function ema(values, n) { const k = 2 / (n + 1); let e = null; for (const x of values) e = e == null ? x : x * k + e * (1 - k); return e; }

// The opening range of the selected ETF: high and low of 9:30 to the selection time.
export function openingRange(bars, cfg) {
  const r = bars.filter(b => b.m >= cfg.t.open && b.m < cfg.t.select);
  return r.length ? { h: Math.max(...r.map(b => b.h)), l: Math.min(...r.map(b => b.l)) } : null;
}
// The entry signal on a completed 5-minute bar: close above the OR high, volume at least barVolMult times
// the average 5-minute volume so far today (the earlier bars), close above VWAP.
export function entrySignal(b5, prior5, or, vwap, cfg) {
  const avg = prior5.length ? prior5.reduce((t, x) => t + x.v, 0) / prior5.length : 0;
  const checks = { aboveOr: b5.c > or.h, volume: avg > 0 && b5.v >= cfg.barVolMult * avg, aboveVwap: vwap != null && b5.c > vwap };
  return { ok: checks.aboveOr && checks.volume && checks.aboveVwap, checks, avgVol: avg };
}
// The stop: the OR midpoint, or the OR low when that is within stopNearPct of the entry.
export function stopFor(entry, or, cfg) {
  const mid = (or.h + or.l) / 2, low = or.l;
  const stop = (entry - low) / entry * 100 <= cfg.stopNearPct ? low : mid;
  return stop < entry ? stop : null;
}
// Shares: equity x risk% x multipliers / (entry - stop), capped by cash (or buying power with margin).
export function sharesFor({ equity, cash, buyingPower }, entry, stop, cfg, mult = 1) {
  if (!(entry > stop) || !(equity > 0)) return 0;
  const byRisk = Math.floor(equity * cfg.riskPct / 100 * mult / (entry - stop));
  const room = (cfg.margin ? (buyingPower ?? cash * 2) : cash) * cfg.cashCapPct / 100;
  return Math.max(0, Math.min(byRisk, Math.floor(Math.max(0, room) / entry)));
}
// ---------- daily allocation (allocMode 'daily') ----------
// Shares: allocPct% of yesterday's ending equity (the day's start), times the day's size rules, capped by cash.
export function allocShares({ startEquity, equity, cash, buyingPower }, entry, cfg, mult = 1) {
  const base = startEquity > 0 ? startEquity : equity;
  if (!(entry > 0) || !(base > 0)) return 0;
  const room = (cfg.margin ? (buyingPower ?? cash * 2) : cash) * cfg.cashCapPct / 100;
  return Math.max(0, Math.floor(Math.min(base * cfg.allocPct / 100 * mult, Math.max(0, room)) / entry));
}
// The stop: the usual one; else the range low when below the price; else stopNearPct (at least 1%) under it.
export function dailyStop(entry, or, cfg) {
  const s = or ? stopFor(entry, or, cfg) : null;
  if (s != null) return s;
  return or && or.l < entry ? or.l : entry * (1 - Math.max(1, cfg.stopNearPct) / 100);
}
// A fund is always picked: the best score; else the strongest RVOL15 x gap; else the top of the 9:15 ranking.
export function dailyPick(sel, cands) {
  if (sel.pick) return { pick: sel.pick, why: '' };
  const k = x => (x.rvol15 ?? 0) * Math.abs(x.gapPct || 0);
  const by = [...(sel.scored || [])].sort((a, b) => k(b) - k(a))[0] || cands?.[0];
  return by ? { pick: { ...by, score: by.score || 0 }, why: `No fund passed the opening check; the daily allocation takes ${by.etf}, the strongest move` } : { pick: null, why: sel.why };
}
// Compounding: each day's return on the money it started with, chained day after day.
// days: [{ day, startEq, pnl }] (a day without a trade counts as 0%).
export function compound(days, startEquity = 100000) {
  const rows = (days || []).filter(d => d.startEq > 0).map(d => ({ day: d.day, r: (d.pnl || 0) / d.startEq }));
  const n = rows.length;
  if (!n) return null;
  let g = 1, sum = 0, best = rows[0], worst = rows[0];
  const months = {}, pct = v => +(v * 100).toFixed(3);
  for (const x of rows) {
    g *= 1 + x.r; sum += x.r;
    if (x.r > best.r) best = x;
    if (x.r < worst.r) worst = x;
    months[x.day.slice(0, 7)] = (months[x.day.slice(0, 7)] ?? 1) * (1 + x.r);
  }
  return { days: n, tradedDays: rows.filter(x => x.r !== 0).length, totalPct: pct(g - 1), simplePct: pct(sum), compoundingPct: pct(g - 1 - sum),
    avgDailyPct: pct(sum / n), geoDailyPct: pct(g > 0 ? Math.pow(g, 1 / n) - 1 : -1), annualPct: n >= 120 && g > 0 ? pct(Math.pow(g, 252 / n) - 1) : null,
    best: { day: best.day, pct: pct(best.r) }, worst: { day: worst.day, pct: pct(worst.r) }, startEquity, endEquity: +(startEquity * g).toFixed(2),
    months: Object.entries(months).map(([month, v]) => ({ month, pct: pct(v - 1) })) };
}

// The risk multiplier from the drawdown since the account's peak, and whether live must stop.
export function drawdownRule(equity, peak, cfg) {
  const dd = peak > 0 ? (1 - equity / peak) * 100 : 0;
  return { ddPct: +Math.max(0, dd).toFixed(2), mult: dd >= cfg.ddHalvePct ? 0.5 : 1, disableLive: dd >= cfg.ddDisablePct };
}

// ---------- the day, one tick at a time ----------
// state: what happened today (persisted by the runner, so a restart never enters twice).
export const newDay = day => ({ day, phase: 'wait', log: [], cands: null, sel: null, or: null, mult: 1, pending: null, pos: null, entries: 0, trades: [], consecLosses: 0, halted: null, last5: null, flat: false, verified: false });
const say = (S, m, kind, msg, data) => { S.log.push({ m, kind, msg, ...(data ? { data } : {}) }); };

// market: { day, m (the current exchange minute; bars before it are complete), pre, open15, bars (the
// selected ETF's 1-minute bars today), acct { equity, cash, buyingPower, startEquity, peakEquity }, vix }.
// Returns { state, actions } where actions are orders for the runner: buy (marketable limit), cancel,
// stop (place or replace the protective stop), sell (limit or market), flatten, halt, alert, verifyFlat.
export function tick(state, mk, cfgIn) {
  const cfg = cfgIn.t ? cfgIn : cleanConfig(cfgIn), T = cfg.t, S = structuredClone(state), A = [], m = mk.m;
  const act = a => A.push(a);
  // 15:00: flatten and cancel everything. Hard rule.
  if (m >= T.flatten) {
    if (!S.flat) {
      S.flat = true;
      if (S.pos || S.pending) { act({ type: 'flatten', symbol: S.pos?.symbol || S.pending?.symbol, qty: S.pos?.qty || 0, reason: `${hhmm(T.flatten)}: flat for the day` }); say(S, m, 'flatten', `${hhmm(T.flatten)}: cancelling every order and closing ${S.pos ? `${S.pos.qty} ${S.pos.symbol}` : 'nothing (an order was open)'}`); }
      else say(S, m, 'flatten', `${hhmm(T.flatten)}: flat (nothing open)`);
      S.pending = null; S.phase = 'done';
    }
    if (m >= T.verifyFlat && !S.verified) { S.verified = true; act({ type: 'verifyFlat', symbols: [...new Set([S.sel?.etf, ...S.trades.map(t => t.symbol)].filter(Boolean))] }); }
    return { state: S, actions: A };
  }
  const ac = mk.acct || {};
  // Circuit breakers: the day's loss (realized + open) and losses in a row stop the day.
  if (!S.halted && ac.startEquity > 0 && ac.equity > 0 && (ac.equity - ac.startEquity) / ac.startEquity * 100 <= -cfg.dailyLossPct) {
    S.halted = `Down ${((1 - ac.equity / ac.startEquity) * 100).toFixed(2)}% today (limit ${cfg.dailyLossPct}%)`;
    say(S, m, 'breaker', S.halted + ': flatten and stop for the day');
    act({ type: 'halt', reason: S.halted }); if (S.pos || S.pending) act({ type: 'flatten', symbol: S.pos?.symbol || S.pending?.symbol, qty: S.pos?.qty || 0, reason: S.halted });
    act({ type: 'alert', msg: `Circuit breaker: ${S.halted}. Flat and stopped for the day.` });
    S.pending = null; S.phase = 'done'; return { state: S, actions: A };
  }
  // 09:15: the pre-market filters and ranking.
  if (S.phase === 'wait' && m >= T.premarket) {
    const f = dayFilter(mk.day, cfg, mk.vix);
    f.reasons.forEach(r => say(S, m, 'filter', r));
    if (f.skip && cfg.allocMode === 'daily') { f.mult = 0.5; say(S, m, 'filter', 'Daily allocation: invests anyway, at half size'); }
    else if (f.skip) { S.phase = 'done'; say(S, m, 'notrade', f.reasons[0]); return { state: S, actions: A }; }
    if (!mk.pre?.length) { say(S, m, 'wait', 'Waiting for pre-market data'); return { state: S, actions: A }; }
    const r = rankPremarket(mk.pre, cfg);
    if (cfg.allocMode === 'daily' && !r.top.length && r.all.length) r.top = r.all.slice(0, cfg.topN); // a fund every day
    S.mult = f.mult; S.cands = r.top; S.phase = 'ranked';
    say(S, m, 'premarket', r.top.length ? `Candidates: ${r.top.map(x => `${x.u} gap ${x.gapPct > 0 ? '+' : ''}${x.gapPct.toFixed(2)}% x vol ${x.volRatio.toFixed(2)} -> ${x.etf}`).join('; ')}` : 'No underlying gapped with pre-market volume', { all: r.all, skipped: r.skipped });
    if (!r.top.length) { S.phase = 'done'; say(S, m, 'notrade', 'No pre-market candidates'); return { state: S, actions: A }; }
  }
  // 09:45: the opening check and the one ETF to trade.
  if (S.phase === 'ranked' && m >= T.select) {
    if (!mk.open15) { say(S, m, 'wait', 'Waiting for the opening 15 minutes'); return { state: S, actions: A }; }
    const s = selectEtf(S.cands, mk.open15, cfg);
    if (cfg.allocMode === 'daily' && !s.pick) { const d = dailyPick(s, S.cands); if (d.pick) { s.pick = d.pick; say(S, m, 'select', d.why); } }
    S.scored = s.scored.map(x => ({ etf: x.etf, u: x.u, gapPct: x.gapPct, rvol15: x.rvol15, agree: x.agree, score: x.score, why: x.why }));
    if (!s.pick) { S.phase = 'done'; say(S, m, 'notrade', s.why); return { state: S, actions: A }; }
    S.sel = { etf: s.pick.etf, u: s.pick.u, gapPct: s.pick.gapPct, rvol15: s.pick.rvol15, score: s.pick.score }; S.phase = 'selected';
    say(S, m, 'select', `Selected ${s.pick.etf} (score ${s.pick.score.toFixed(2)}, RVOL15 ${s.pick.rvol15 == null ? '-' : s.pick.rvol15.toFixed(2)}, gap ${s.pick.gapPct.toFixed(2)}%)`);
  }
  if (!S.sel || S.phase === 'done') return { state: S, actions: A };
  const bars = (mk.bars || []).filter(b => b.m < m);
  if (!S.or) { S.or = openingRange(bars, cfg); if (!S.or) { say(S, m, 'wait', `No opening bars for ${S.sel.etf} yet`); return { state: S, actions: A }; } say(S, m, 'or', `Opening range ${S.or.l.toFixed(2)} to ${S.or.h.toFixed(2)}`); }
  const last1 = bars[bars.length - 1];
  // An entry order not filled in time is cancelled.
  if (S.pending && m - S.pending.at >= cfg.cancelAfterMin) { act({ type: 'cancel', symbol: S.pending.symbol, ref: S.pending.ref, reason: `not filled in ${cfg.cancelAfterMin} minutes` }); say(S, m, 'cancel', `Entry order for ${S.pending.symbol} not filled in ${cfg.cancelAfterMin} minutes: cancelled`); S.pending = null; }
  // The open position: breakeven, the scale-out, the trailing exit.
  if (S.pos && last1) {
    const P = S.pos, R = P.entry - P.initStop, px = last1.c;
    if (!P.be && px >= P.entry + cfg.beAtR * R) { P.be = true; P.beAt = m; P.stop = Math.max(P.stop, P.entry); act({ type: 'stop', symbol: P.symbol, qty: P.qty, stopPrice: +P.stop.toFixed(2), reason: `+${cfg.beAtR}R: stop to breakeven` }); say(S, m, 'manage', `+${cfg.beAtR}R reached: stop moved to breakeven ${P.stop.toFixed(2)}`); }
    if (!P.scaled && cfg.scaleFrac > 0 && px >= P.entry + cfg.scaleAtR * R) {
      const q = Math.floor(P.qty * cfg.scaleFrac);
      P.scaled = true;
      if (q > 0) { act({ type: 'sell', symbol: P.symbol, qty: q, limit: +(px * (1 - cfg.limitSlipPct / 100)).toFixed(2), kind: 'scale', reason: `+${cfg.scaleAtR}R: sell ${q}` }); act({ type: 'stop', symbol: P.symbol, qty: P.qty - q, stopPrice: +P.stop.toFixed(2), reason: 'stop resized after the scale-out' }); say(S, m, 'manage', `+${cfg.scaleAtR}R reached: selling ${q} of ${P.qty}, trailing the rest`); }
    }
    const b5s = fiveMin(bars, T.open, m), b5 = b5s[b5s.length - 1];
    // The trailing exit judges only 5-minute bars that close after +1R was reached.
    if (P.be && b5 && b5.m !== P.last5 && b5.m + 5 > (P.beAt ?? 0)) {
      P.last5 = b5.m;
      const e9 = ema(b5s.map(x => x.c), cfg.emaLen), vw = vwapAt(bars, T.open, m), line = Math.max(e9 ?? -Infinity, vw ?? -Infinity);
      if (b5.c < line) { act({ type: 'sell', symbol: P.symbol, qty: P.qty, limit: +(b5.c * (1 - cfg.limitSlipPct / 100)).toFixed(2), kind: 'trail', reason: `5-min close ${b5.c.toFixed(2)} below max(EMA ${(e9 ?? 0).toFixed(2)}, VWAP ${(vw ?? 0).toFixed(2)})` }); say(S, m, 'manage', `Trailing exit: 5-minute close ${b5.c.toFixed(2)} below ${line.toFixed(2)}`); }
    }
    return { state: S, actions: A };
  }
  // A new entry: in the window, under the re-entry limit, no losses-in-a-row stop, nothing pending.
  if (S.halted || S.pending || S.pos) return { state: S, actions: A };
  // Daily allocation: one buy a day of the picked fund at the price after the opening range (tried again
  // until entryEnd when an order goes unfilled), then the same stop, management and 15:00 flatten.
  if (cfg.allocMode === 'daily') {
    if (S.entries > 0 || m < T.entryStart || m > T.entryEnd || !last1) return { state: S, actions: A };
    const entry = last1.c, stop = dailyStop(entry, S.or, cfg), dd = drawdownRule(ac.equity, ac.peakEquity, cfg), mult = S.mult * dd.mult;
    const qty = allocShares(ac, entry, cfg, mult), base = ac.startEquity > 0 ? ac.startEquity : ac.equity;
    if (!(qty > 0)) { if (!S.zeroSaid) { S.zeroSaid = true; say(S, m, 'skip', 'Daily allocation: the size comes to 0 shares'); } return { state: S, actions: A }; }
    S.tries = (S.tries || 0) + 1;
    const limit = +(entry * (1 + cfg.limitSlipPct / 100)).toFixed(2), ref = `${mk.day}-${S.sel.etf}-d${S.tries}`;
    S.pending = { symbol: S.sel.etf, qty, limit, stop, at: m, ref, signal: entry };
    act({ type: 'buy', symbol: S.sel.etf, qty, limit, stop: +stop.toFixed(2), ref, reason: `Daily allocation: ${cfg.allocPct}% of $${(base || 0).toFixed(0)} into ${S.sel.etf}` });
    say(S, m, 'entry', `Daily allocation: buy ${qty} ${S.sel.etf} limit ${limit} (${cfg.allocPct}% of yesterday's $${(base || 0).toFixed(0)}${mult < 1 ? `, size x${mult}` : ''}, stop ${stop.toFixed(2)})`, { ddPct: dd.ddPct });
    return { state: S, actions: A };
  }
  const limitTime = S.entries === 0 ? T.entryEnd : T.noNewAfter;
  if (m < T.entryStart || m > limitTime || S.entries > cfg.maxReentries) return { state: S, actions: A };
  const b5s = fiveMin(bars, T.open, m), b5 = b5s[b5s.length - 1];
  if (!b5 || b5.m + 5 <= T.entryStart || b5.m === S.last5) return { state: S, actions: A };
  S.last5 = b5.m;
  const sig = entrySignal(b5, b5s.slice(0, -1), S.or, vwapAt(bars, T.open, b5.m + 5), cfg);
  if (!sig.ok) return { state: S, actions: A };
  const entry = b5.c, stop = stopFor(entry, S.or, cfg);
  if (stop == null) { say(S, m, 'skip', `Signal at ${entry.toFixed(2)} but no valid stop below it`); return { state: S, actions: A }; }
  const dd = drawdownRule(ac.equity, ac.peakEquity, cfg), mult = S.mult * dd.mult;
  const qty = sharesFor(ac, entry, stop, cfg, mult);
  if (!(qty > 0)) { say(S, m, 'skip', 'Signal, but the size comes to 0 shares'); return { state: S, actions: A }; }
  const limit = +(entry * (1 + cfg.limitSlipPct / 100)).toFixed(2), ref = `${mk.day}-${S.sel.etf}-${S.entries + 1}`;
  S.pending = { symbol: S.sel.etf, qty, limit, stop, at: m, ref, signal: entry };
  act({ type: 'buy', symbol: S.sel.etf, qty, limit, stop: +stop.toFixed(2), ref, reason: `5-min close ${entry.toFixed(2)} above OR high ${S.or.h.toFixed(2)}, volume ${(b5.v / sig.avgVol).toFixed(1)}x, above VWAP` });
  say(S, m, 'entry', `Buy ${qty} ${S.sel.etf} limit ${limit} (signal ${entry.toFixed(2)}, stop ${stop.toFixed(2)}, size x${mult})`, { checks: sig.checks, ddPct: dd.ddPct });
  return { state: S, actions: A };
}

// What the broker (or the backtest) did. fill: { kind: 'entry' | 'stop' | 'scale' | 'trail' | 'flatten' | 'exit', qty, price, m, fee }.
export function applyFill(state, f, cfgIn) {
  const cfg = cfgIn?.t ? cfgIn : cleanConfig(cfgIn || {}), S = structuredClone(state);
  if (f.kind === 'entry') {
    const p = S.pending || {}; const qty = f.qty;
    if (S.pos) { S.pos.qty += qty; S.pos.entry = (S.pos.entry * (S.pos.qty - qty) + f.price * qty) / S.pos.qty; return S; } // a partial fill adds up
    S.pos = { symbol: p.symbol || f.symbol, qty, entry: f.price, initStop: p.stop, stop: p.stop, be: false, scaled: false, last5: null, at: f.m, realized: 0, fees: f.fee || 0, sold: 0 };
    if (f.done !== false) S.pending = null;
    S.entries++; say(S, f.m, 'filled', `Bought ${qty} ${S.pos.symbol} at ${f.price.toFixed(2)}; protective stop ${S.pos.stop.toFixed(2)} at the broker`);
    return S;
  }
  const P = S.pos; if (!P) return S;
  const q = Math.min(f.qty, P.qty);
  P.realized += (f.price - P.entry) * q; P.fees += f.fee || 0; P.sold += q; P.qty -= q; P.exitValue = (P.exitValue || 0) + f.price * q;
  say(S, f.m, 'exit', `Sold ${q} ${P.symbol} at ${f.price.toFixed(2)} (${f.kind})`);
  if (P.qty > 0) return S;
  const risk = (P.entry - P.initStop) * P.sold, pnl = P.realized - P.fees, R = risk > 0 ? pnl / risk : 0;
  const t = { day: S.day, symbol: P.symbol, entry: +P.entry.toFixed(4), stop: +P.initStop.toFixed(4), exit: +(P.exitValue / P.sold).toFixed(4), shares: P.sold, reason: f.kind, R: +R.toFixed(3), pnl: +pnl.toFixed(2), rvol15: S.sel?.rvol15 ?? null, score: S.sel?.score ?? null, entryAt: P.at, exitAt: f.m };
  S.trades.push(t); S.pos = null;
  S.consecLosses = pnl < 0 ? S.consecLosses + 1 : 0;
  if (S.consecLosses >= cfg.maxConsecLosses && !S.halted) { S.halted = `${S.consecLosses} losing trades in a row`; say(S, f.m, 'breaker', S.halted + ': no more trades today'); }
  return S;
}

// ---------- statistics ----------
export function stats(trades, startEquity = 100000) {
  const n = trades.length, wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl <= 0);
  const gw = wins.reduce((a, t) => a + t.pnl, 0), gl = -losses.reduce((a, t) => a + t.pnl, 0);
  let eq = startEquity, peak = startEquity, maxDd = 0; const curve = [];
  for (const t of trades) { eq += t.pnl; peak = Math.max(peak, eq); maxDd = Math.max(maxDd, (1 - eq / peak) * 100); curve.push({ day: t.day, equity: +eq.toFixed(2) }); }
  const avg = a => (a.length ? a.reduce((x, t) => x + t.R, 0) / a.length : 0);
  return { trades: n, winRate: n ? +(wins.length / n * 100).toFixed(1) : 0, avgWinR: +avg(wins).toFixed(3), avgLossR: +avg(losses).toFixed(3), expectancyR: n ? +(trades.reduce((a, t) => a + t.R, 0) / n).toFixed(3) : 0,
    profitFactor: gl > 0 ? +(gw / gl).toFixed(2) : (gw > 0 ? null : 0), maxDrawdownPct: +maxDd.toFixed(2), pnl: +(eq - startEquity).toFixed(2), endEquity: +eq.toFixed(2), curve };
}
const groupBy = (trades, key) => { const g = {}; for (const t of trades) (g[key(t)] ||= []).push(t); return Object.entries(g).map(([k, ts]) => { const s = stats(ts); return { key: k, trades: s.trades, winRate: s.winRate, expectancyR: s.expectancyR, pnl: s.pnl }; }).sort((a, b) => a.key.localeCompare(b.key)); };

// ---------- the backtest: the same tick() and applyFill(), with a fill model ----------
// days: [{ day, pre, open15, vix, bars (1-minute bars of every ETF that day, keyed by symbol, from 9:30) }].
// Fills: an entry limit fills on a later bar that trades at or below it (at the open if lower), plus
// slippage; the protective stop fills at the stop (or the open below it) less slippage; sells fill at the
// next bar's open less slippage; commissions per share with a minimum.
export function backtest(days, cfgIn, { startEquity = 100000 } = {}) {
  const cfg = cleanConfig(cfgIn), T = cfg.t, slip = cfg.slipPct / 100, fee = q => (q > 0 ? Math.max(cfg.commissionMin, q * cfg.commissionPerShare) : 0);
  let equity = startEquity, peak = startEquity; const trades = [], journal = [];
  for (const d of days) {
    let S = newDay(d.day); const startEq = equity;
    const bars = sel => (sel ? d.bars?.[sel] || [] : []);
    let stopOrder = null, sells = [], pendingBuy = null;
    for (let m = T.premarket; m <= T.verifyFlat; m++) {
      const B1 = bars(S.sel?.etf), cur = B1.find(b => b.m === m - 1);
      // Fills during the minute that just ended (m - 1), in order: sells, the stop, then the entry.
      if (cur && S.pos) {
        for (const s of sells) { const px = cur.o * (1 - slip), q = Math.min(s.qty, S.pos?.qty || 0); if (q > 0) S = applyFill(S, { kind: s.kind, qty: q, price: px, m: cur.m, fee: fee(q) }, cfg); }
        sells = [];
        if (S.pos && stopOrder && cur.l <= stopOrder.stopPrice) { const px = Math.min(cur.o, stopOrder.stopPrice) * (1 - slip); S = applyFill(S, { kind: 'stop', qty: S.pos.qty, price: px, m: cur.m, fee: fee(S.pos.qty) }, cfg); stopOrder = null; }
      }
      if (cur && pendingBuy && S.pending && cur.m > pendingBuy.m && cur.l <= pendingBuy.limit) {
        const px = Math.min(cur.o, pendingBuy.limit) * (1 + slip);
        S = applyFill(S, { kind: 'entry', qty: pendingBuy.qty, price: px, m: cur.m, fee: fee(pendingBuy.qty) }, cfg);
        stopOrder = { stopPrice: S.pos.stop }; pendingBuy = null;
        if (cur.l <= stopOrder.stopPrice) { S = applyFill(S, { kind: 'stop', qty: S.pos.qty, price: Math.min(cur.c, stopOrder.stopPrice) * (1 - slip), m: cur.m, fee: fee(S.pos.qty) }, cfg); stopOrder = null; }
      }
      const open = S.pos ? (B1.filter(b => b.m < m).at(-1)?.c ?? S.pos.entry) * S.pos.qty - S.pos.entry * S.pos.qty : 0;
      const realizedToday = S.trades.reduce((a, t) => a + t.pnl, 0) + (S.pos ? S.pos.realized - S.pos.fees : 0);
      const eqNow = startEq + realizedToday + open;
      const mk = { day: d.day, m, pre: m >= T.premarket ? d.pre : null, open15: m >= T.select ? d.open15 : null, bars: B1, vix: d.vix ?? null,
        acct: { equity: eqNow, cash: eqNow - (S.pos ? S.pos.qty * S.pos.entry : 0), startEquity: startEq, peakEquity: Math.max(peak, startEq) } };
      const r = tick(S, mk, cfg); S = r.state;
      for (const a of r.actions) {
        if (a.type === 'buy') pendingBuy = { qty: a.qty, limit: a.limit, m: m - 1 };
        else if (a.type === 'cancel') pendingBuy = null;
        else if (a.type === 'stop') stopOrder = { stopPrice: a.stopPrice };
        else if (a.type === 'sell') sells.push({ qty: a.qty, kind: a.kind });
        else if (a.type === 'flatten') { pendingBuy = null; stopOrder = null; sells = [{ qty: Infinity, kind: 'flatten' }]; }
      }
      // A flatten at the flatten minute fills on that minute's bar.
      if (sells.length && S.pos && m >= T.flatten) { const fb = B1.find(b => b.m === m) || B1.filter(b => b.m < m).at(-1); if (fb) { S = applyFill(S, { kind: 'flatten', qty: S.pos.qty, price: fb.o * (1 - slip), m, fee: fee(S.pos.qty) }, cfg); sells = []; } }
      if (S.phase === 'done' && !S.pos && !S.pending && m < T.flatten) { m = T.flatten - 1; }
    }
    if (S.pos) { const lastB = bars(S.sel?.etf).at(-1); if (lastB) S = applyFill(S, { kind: 'flatten', qty: S.pos.qty, price: lastB.c * (1 - slip), m: T.flatten, fee: fee(S.pos.qty) }, cfg); }
    for (const t of S.trades) { trades.push(t); equity += t.pnl; }
    peak = Math.max(peak, equity);
    journal.push({ day: d.day, startEq: +startEq.toFixed(2), etf: S.sel?.etf || null, rvol15: S.sel?.rvol15 ?? null, score: S.sel?.score ?? null, trades: S.trades.length, pnl: +S.trades.reduce((a, t) => a + t.pnl, 0).toFixed(2), why: S.trades.length ? '' : (S.log.filter(l => l.kind === 'notrade').at(-1)?.msg || (S.sel ? 'No entry signal' : '')) });
  }
  const s = stats(trades, startEquity);
  // Equity at every day's end over the whole test (the journal below keeps only its last 400 days), thinned to about 300 points.
  let run = startEquity; const all = [[days[0]?.day || '', startEquity], ...journal.map(j => [j.day, +(run += j.pnl).toFixed(2)])], every = Math.max(1, Math.ceil(all.length / 300)), kept = all.filter((_, i) => i % every === 0 || i === all.length - 1);
  return { stats: s, daily: { dates: kept.map(x => x[0]), values: kept.map(x => x[1]) }, compound: compound(journal, startEquity), trades: trades.slice(-500), byEtf: groupBy(trades, t => t.symbol), byMonth: groupBy(trades, t => t.day.slice(0, 7)), journal: journal.slice(-400), days: days.length, config: cfg };
}
