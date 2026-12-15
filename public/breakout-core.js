// Momentum Breakout (MB-01 to MB-05): the rules, settings, fakeout filters, risk module, event-driven
// backtester, walk-forward test and success criteria. Pure: used by the server (scans, backtests, the
// paper runner) and by the page (the settings form). Long only, daily bars.
//
// Every number here is a starting point to test, not a recommendation. Most breakouts fail; the
// backtest includes costs and fills at the next bar's open, and nothing here promises a return.

export const NOTE = 'Software can apply rules the same way every time, but it cannot promise a profit. Most momentum strategies look better in a backtest than in live trading because of overfitting, slippage and fakeouts. Prove it on paper, after costs, before any real money. Not investment advice.';

// The settings form: groups of fields. type: num (min, max, step), bool, pick (options), list (symbols).
// needs: a data source this app does not have yet; shown, switched off, never faked.
export const GROUPS = [
  { id: 'universe', title: 'Universe and liquidity', fields: [
    { k: 'universe', label: 'Stocks to scan', type: 'pick', options: [['liquid', 'Liquid US large caps (about 80)'], ['watchlist', 'My symbols only']], d: 'liquid' },
    { k: 'symbols', label: 'My symbols (comma separated)', type: 'list', d: [] },
    { k: 'minPrice', label: 'Minimum price ($)', type: 'num', min: 0, max: 10000, step: 0.5, d: 5 },
    { k: 'maxPrice', label: 'Maximum price ($)', type: 'num', min: 1, max: 100000, step: 1, d: 200 },
    { k: 'minAvgVol', label: 'Minimum average daily volume (shares)', type: 'num', min: 0, max: 1e9, step: 100000, d: 1e6 },
    { k: 'minDollarVol', label: 'Minimum average daily dollar volume ($)', type: 'num', min: 0, max: 1e11, step: 1e6, d: 0 },
    { k: 'excludeEtfs', label: 'Leave out ETFs', type: 'bool', d: true },
    { k: 'marketCap', label: 'Market cap and float limits', type: 'num', needs: 'company share data', d: 0 },
    { k: 'sectorMode', label: 'Sector and industry filter', type: 'pick', options: [['off', 'Off'], ['include', 'Only these industries'], ['exclude', 'Leave out these industries']], d: 'off' },
    { k: 'sectors', label: 'Industry words (from the SEC industry, comma separated)', type: 'words', d: [], placeholder: 'software, semiconductor' },
    { k: 'earningsDays', label: 'Skip stocks with earnings within N days', type: 'num', min: 0, max: 30, step: 1, d: 0 },
  ] },
  { id: 'breakout', title: 'Breakout detection', fields: [
    { k: 'lookback', label: 'Lookback for the high (bars)', type: 'pick', options: [[5, '5'], [10, '10'], [20, '20'], [50, '50']], d: 20 },
    { k: 'level', label: 'Reference level', type: 'pick', options: [['nday', 'Highest high of the lookback'], ['prior', "Prior day's high"], ['round', 'Round number above the lookback high']], d: 'nday' },
    { k: 'trigger', label: 'Trigger', type: 'pick', options: [['close', 'A close above the level'], ['intraday', 'Any trade above the level (intraday high)']], d: 'close' },
    { k: 'bufferPct', label: 'Buffer above the level (%)', type: 'num', min: 0, max: 5, step: 0.05, d: 0.1 },
    { k: 'minStrengthPct', label: 'Minimum breakout strength (% above the level)', type: 'num', min: 0, max: 20, step: 0.1, d: 0 },
    { k: 'premarket', label: 'Pre-market or opening-range high as the level', type: 'bool', needs: 'intraday pre-market data', d: false },
  ] },
  { id: 'volume', title: 'Volume and momentum', fields: [
    { k: 'relVol', label: 'Relative volume (times the average)', type: 'num', min: 1, max: 10, step: 0.1, d: 1.5 },
    { k: 'volLookback', label: 'Volume average window (bars)', type: 'num', min: 5, max: 100, step: 1, d: 20 },
    { k: 'volBars', label: 'Bars in a row above the volume threshold', type: 'num', min: 1, max: 5, step: 1, d: 1 },
    { k: 'rsiMin', label: 'RSI(14) at least', type: 'num', min: 0, max: 100, step: 1, d: 0 },
    { k: 'rsiMax', label: 'RSI(14) at most', type: 'num', min: 0, max: 100, step: 1, d: 100 },
    { k: 'atrMinPct', label: 'ATR(14) at least (% of price)', type: 'num', min: 0, max: 50, step: 0.1, d: 0 },
    { k: 'atrMaxPct', label: 'ATR(14) at most (% of price)', type: 'num', min: 0.1, max: 100, step: 0.1, d: 100 },
    { k: 'maxGapPct', label: 'Skip a gap up of more than (%)', type: 'num', min: 0, max: 100, step: 0.5, d: 8 },
  ] },
  { id: 'entry', title: 'Confirmation and entry', fields: [
    { k: 'entry', label: 'Entry order', type: 'pick', options: [['close', 'Market near the close of the signal day (what the daily run does)'], ['open', "Market at the next bar's open (backtest only)"], ['limit', 'Limit at the trigger level (backtest only)'], ['chase', 'Limit with a maximum chase (backtest only)']], d: 'close' },
    { k: 'maxChasePct', label: 'Maximum chase above the level (%)', type: 'num', min: 0, max: 10, step: 0.1, d: 1 },
    { k: 'retest', label: 'Wait for a retest that holds the level', type: 'bool', d: false },
    { k: 'retestTolPct', label: 'Retest band (% around the level)', type: 'num', min: 0, max: 5, step: 0.1, d: 0.5 },
    { k: 'retestBars', label: 'Bars to wait for the retest', type: 'num', min: 1, max: 20, step: 1, d: 3 },
  ] },
  { id: 'exits', title: 'Exits and stops', fields: [
    { k: 'stopType', label: 'First stop', type: 'pick', options: [['atr', 'ATR multiple below the entry'], ['pct', 'Fixed % below the entry'], ['level', 'Just below the breakout level']], d: 'atr' },
    { k: 'stopAtr', label: 'Stop, ATR multiple', type: 'num', min: 0.25, max: 10, step: 0.25, d: 2 },
    { k: 'stopPct', label: 'Stop, % below the entry', type: 'num', min: 0.5, max: 50, step: 0.5, d: 5 },
    { k: 'trail', label: 'Trailing stop', type: 'pick', options: [['none', 'None'], ['atr', 'ATR multiple below the highest close'], ['pct', '% below the highest close'], ['chandelier', 'Chandelier (ATR below the highest high)']], d: 'atr' },
    { k: 'trailAtr', label: 'Trailing, ATR multiple', type: 'num', min: 0.5, max: 10, step: 0.25, d: 3 },
    { k: 'trailPct', label: 'Trailing, %', type: 'num', min: 1, max: 50, step: 0.5, d: 8 },
    { k: 'targetR', label: 'Profit target: sell on a close at or above (R multiple, 0 = none)', type: 'num', min: 0, max: 20, step: 0.5, d: 3 },
    { k: 'scaleOutR', label: 'Take part off on a close at or above (R multiple)', type: 'num', min: 0.5, max: 10, step: 0.5, d: 1 },
    { k: 'scaleOutPct', label: 'Part taken off there (%, 0 = none)', type: 'num', min: 0, max: 90, step: 5, d: 0 },
    { k: 'timeStopBars', label: 'Time stop: bars without moving half an R', type: 'num', min: 0, max: 100, step: 1, d: 10 },
    { k: 'exitBelowLevel', label: 'Exit on a close back below the level', type: 'bool', d: true },
    { k: 'exitBeforeEarnings', label: 'Sell at the close before an earnings report', type: 'bool', d: false },
    { k: 'exitVolCollapse', label: 'Exit when volume collapses while under water', type: 'bool', d: false },
    { k: 'flatEod', label: 'Flat by the end of the day', type: 'bool', needs: 'intraday bars (this version trades daily bars)', d: false },
  ] },
  { id: 'risk', title: 'Position sizing and risk', fields: [
    { k: 'riskPct', label: 'Risk per trade (% of equity)', type: 'num', min: 0.05, max: 5, step: 0.05, d: 0.5 },
    { k: 'maxPosPct', label: 'Largest position (% of equity)', type: 'num', min: 1, max: 100, step: 1, d: 10 },
    { k: 'maxAdvPct', label: 'Largest position (% of average daily volume)', type: 'num', min: 0.01, max: 25, step: 0.01, d: 1 },
    { k: 'maxPositions', label: 'Open positions at most', type: 'num', min: 1, max: 50, step: 1, d: 5 },
    { k: 'dailyLossPct', label: 'Daily loss limit, stops new trades (%)', type: 'num', min: 0.1, max: 50, step: 0.1, d: 2 },
    { k: 'weeklyDdPct', label: 'Weekly drawdown limit, stops new trades (%)', type: 'num', min: 0.5, max: 50, step: 0.5, d: 5 },
    { k: 'maxTradesDay', label: 'New trades per day at most', type: 'num', min: 1, max: 50, step: 1, d: 3 },
    { k: 'cashBufferPct', label: 'Cash kept aside (%)', type: 'num', min: 0, max: 90, step: 1, d: 5 },
    { k: 'margin', label: 'Use margin', type: 'bool', locked: 'Off: this strategy never borrows.', d: false },
  ] },
  { id: 'regime', title: 'Market regime', fields: [
    { k: 'indexFilter', label: 'Trade only when SPY is above its moving average', type: 'bool', d: true },
    { k: 'indexMa', label: 'SPY moving average (days)', type: 'num', min: 10, max: 250, step: 5, d: 50 },
    { k: 'breadthMin', label: 'Breadth: at least this % of the universe above its 50-day average', type: 'num', min: 0, max: 100, step: 5, d: 0 },
    { k: 'vixMax', label: 'Pause when the VIX is above', type: 'num', needs: 'VIX data', d: 0 },
  ] },
  { id: 'filters', title: 'Fakeout filters (each one measured on its own)', fields: [
    { k: 'fClose', label: 'Require a close above the level, not a wick', type: 'bool', d: true },
    { k: 'fSustainedVol', label: 'Sustained volume (2 bars in a row above the threshold)', type: 'bool', d: false },
    { k: 'fRelStrength', label: 'Stronger than SPY over the last 20 days', type: 'bool', d: true },
    { k: 'fOverhead', label: 'Skip when the 1-year high is just above (overhead supply)', type: 'bool', d: true },
    { k: 'overheadPct', label: 'Overhead supply: a 1-year high within (%)', type: 'num', min: 0.5, max: 20, step: 0.5, d: 3 },
    { k: 'fGap', label: 'Skip stocks that gapped up too far', type: 'bool', d: true },
    { k: 'fMarket', label: 'Market trend filter (SPY above its average)', type: 'bool', d: true },
    { k: 'fTradesDay', label: 'Cap the trades per day', type: 'bool', d: true },
  ] },
  { id: 'costs', title: 'Costs and fills', fields: [
    { k: 'commShare', label: 'Commission per share ($)', type: 'num', min: 0, max: 1, step: 0.001, d: 0 },
    { k: 'commTrade', label: 'Commission per order ($)', type: 'num', min: 0, max: 50, step: 0.5, d: 0 },
    { k: 'slipBps', label: 'Slippage (basis points, against you on every fill)', type: 'num', min: 0, max: 200, step: 1, d: 10 },
    { k: 'fill', label: 'Fills', type: 'pick', options: [['nextOpen', 'As the daily run trades: the stop is an order at the broker (at the stop, or the open after a gap); everything else at a close']], d: 'nextOpen' },
  ] },
  { id: 'testing', title: 'Testing', fields: [
    { k: 'years', label: 'History to test (years)', type: 'num', min: 1, max: 3, step: 1, d: 2 },
    { k: 'startEquity', label: 'Starting equity ($)', type: 'num', min: 1000, max: 1e8, step: 1000, d: 100000 },
    { k: 'wfTrain', label: 'Walk-forward: training window (bars)', type: 'num', min: 60, max: 500, step: 10, d: 250 },
    { k: 'wfTest', label: 'Walk-forward: test window (bars)', type: 'num', min: 20, max: 250, step: 5, d: 60 },
    { k: 'minTrades', label: 'Trades needed before a result counts', type: 'num', min: 10, max: 1000, step: 10, d: 100 },
  ] },
  { id: 'criteria', title: 'Success criteria (set before testing, locked during the paper run)', fields: [
    { k: 'cExpectancy', label: 'Expectancy after costs, out of sample, above (R)', type: 'num', min: 0, max: 5, step: 0.01, d: 0.05 },
    { k: 'cProfitFactor', label: 'Profit factor at least', type: 'num', min: 1, max: 5, step: 0.05, d: 1.3 },
    { k: 'cMaxDd', label: 'Largest drawdown at most (%)', type: 'num', min: 1, max: 80, step: 1, d: 20 },
    { k: 'cDrift', label: 'Paper results within (% of the backtest expectancy)', type: 'num', min: 5, max: 100, step: 5, d: 50 },
  ] },
  { id: 'paper', title: 'Paper trading', fields: [
    { k: 'paperOn', label: 'Run on the paper account every trading day (after 3:50 pm New York)', type: 'bool', d: false },
  ] },
];
export const FIELDS = GROUPS.flatMap(g => g.fields.map(f => ({ ...f, group: g.id })));
export const DEFAULTS = Object.freeze(Object.fromEntries(FIELDS.map(f => [f.k, f.d])));
export const FILTERS = ['fClose', 'fSustainedVol', 'fRelStrength', 'fOverhead', 'fGap', 'fMarket', 'fTradesDay'];
const SYM = /^[A-Z][A-Z0-9.]{0,9}$/;

// Clean any input into a full settings object (unknown keys dropped, numbers clamped, needs-data and
// locked fields at their safe value).
export function cleanSettings(x = {}) {
  const out = {};
  for (const f of FIELDS) {
    const v = x[f.k];
    if (f.needs || f.locked) { out[f.k] = f.d; continue; }
    if (f.type === 'num') { const n = +v; out[f.k] = Number.isFinite(n) && v !== '' && v != null ? Math.min(f.max, Math.max(f.min, n)) : f.d; }
    else if (f.type === 'bool') out[f.k] = v == null ? f.d : v === true || v === 'true' || v === 'on' || v === 1 || v === '1';
    else if (f.type === 'pick') { const o = f.options.find(([k]) => String(k) === String(v)); out[f.k] = o ? o[0] : f.d; }
    else if (f.type === 'words') out[f.k] = [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,;]+/)).map(w => String(w).toLowerCase().replace(/[^a-z0-9 &-]/g, ' ').replace(/\s+/g, ' ').trim()).filter(w => w.length >= 2 && w.length <= 40))].slice(0, 20);
    else if (f.type === 'list') out[f.k] = [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/)).map(s => String(s).trim().toUpperCase()).filter(s => SYM.test(s)))].slice(0, 200);
  }
  if (out.maxPrice < out.minPrice) out.maxPrice = out.minPrice;
  if (out.rsiMax < out.rsiMin) out.rsiMax = out.rsiMin;
  if (out.atrMaxPct < out.atrMinPct) out.atrMaxPct = out.atrMinPct;
  return out;
}

export const LIQUID = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX', 'ADBE', 'CRM', 'ORCL', 'INTC', 'CSCO', 'QCOM', 'TXN', 'MU', 'AMAT', 'LRCX',
  'JPM', 'BAC', 'WFC', 'C', 'GS', 'MS', 'SCHW', 'V', 'MA', 'PYPL', 'XOM', 'CVX', 'COP', 'SLB', 'OXY', 'UNH', 'JNJ', 'PFE', 'MRK', 'ABBV', 'LLY', 'TMO', 'ABT', 'BMY', 'GILD',
  'WMT', 'COST', 'HD', 'LOW', 'TGT', 'NKE', 'SBUX', 'MCD', 'KO', 'PEP', 'PG', 'DIS', 'CMCSA', 'T', 'VZ', 'BA', 'CAT', 'DE', 'GE', 'HON', 'UPS', 'LMT', 'RTX', 'F', 'GM',
  'UBER', 'SHOP', 'PLTR', 'SNOW', 'NOW', 'PANW', 'CRWD', 'ANET', 'MRVL', 'COIN'];
export const ETFS = new Set(['SPY', 'QQQ', 'IWM', 'DIA', 'VOO', 'VTI', 'XLK', 'XLF', 'XLE', 'XLV', 'XLY', 'XLP', 'XLI', 'XLB', 'XLU', 'XLRE', 'XLC', 'SMH', 'ARKK', 'TQQQ', 'SQQQ', 'SOXL', 'SOXS', 'UPRO', 'SPXL', 'SPXU', 'TNA', 'TZA', 'GLD', 'SLV', 'TLT', 'HYG', 'EEM', 'EFA']);
export const universeOf = s => (s.universe === 'watchlist' && s.symbols.length ? s.symbols : LIQUID).filter(x => !(s.excludeEtfs && ETFS.has(x)));

// ---------- indicators on bars [{ t, o, h, l, c, v }] (oldest first) ----------
export function prepare(bars) {
  const n = bars.length, tr = new Array(n), atr = new Array(n).fill(null), rsi = new Array(n).fill(null);
  for (let i = 0; i < n; i++) { const b = bars[i], pc = i ? bars[i - 1].c : b.c; tr[i] = Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc)); }
  let a = null; for (let i = 0; i < n; i++) { if (i === 13) a = tr.slice(0, 14).reduce((x, y) => x + y, 0) / 14; else if (i > 13) a = (a * 13 + tr[i]) / 14; atr[i] = a; }
  let up = 0, dn = 0; for (let i = 1; i < n; i++) { const d = bars[i].c - bars[i - 1].c; if (i <= 14) { up += Math.max(d, 0); dn += Math.max(-d, 0); if (i === 14) { up /= 14; dn /= 14; rsi[i] = dn ? 100 - 100 / (1 + up / dn) : 100; } } else { up = (up * 13 + Math.max(d, 0)) / 14; dn = (dn * 13 + Math.max(-d, 0)) / 14; rsi[i] = dn ? 100 - 100 / (1 + up / dn) : 100; } }
  return { bars, atr, rsi, v: bars.map(b => +b.v || 0), idx: new Map(bars.map((b, i) => [b.t, i])) };
}
const avg = (xs, a, b) => { let s = 0, k = 0; for (let i = Math.max(0, a); i < b; i++) { s += xs[i]; k++; } return k ? s / k : null; };
const hiOf = (bars, a, b, key = 'h') => { let m = -Infinity; for (let i = Math.max(0, a); i < b; i++) m = Math.max(m, bars[i][key]); return m; };
export const smaClose = (bars, i, n) => (i + 1 >= n ? avg(bars.map(b => b.c), i + 1 - n, i + 1) : null);
// Earnings dates (YYYY-MM-DD, sorted) for one symbol: is one within n calendar days from day t (t included)?
export const addDays = (t, n) => new Date(Date.parse(t + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function earningsWithin(dates, t, n) {
  if (!dates?.length) return null;
  const end = addDays(t, n);
  return dates.find(d => d >= t && d <= end) || null;
}
// Is there an earnings report before the next session's close? next = the next bar's day, or (on the last
// bar) the next weekday.
export function earningsNext(dates, t, next) {
  if (!dates?.length) return null;
  const d0 = new Date(t + 'T12:00:00Z').getUTCDay(), nx = next || addDays(t, d0 === 5 ? 3 : d0 === 6 ? 2 : 1);
  return dates.find(d => d > t && d <= nx) || null;
}
// Industry filter on the SEC industry description (SIC); a symbol without one passes only when excluding.
export function sectorOk(industry, s) {
  if (s.sectorMode === 'off' || !s.sectors?.length) return true;
  const hit = !!industry && s.sectors.some(w => industry.toLowerCase().includes(w));
  return s.sectorMode === 'include' ? hit : !hit;
}
const roundAbove = x => { const step = x < 10 ? 1 : x < 50 ? 5 : x < 200 ? 10 : x < 1000 ? 50 : 100; return Math.ceil((x + 1e-9) / step) * step; };

// Does bar i break out? Returns { ok, level, strength, relVol, reasons: { name: passed } } (pure).
// ctx: { index: prepared SPY, regimeOk(t), tradesToday }
export function evaluate(P, i, s, ctx = {}) {
  const { bars, atr, rsi } = P, b = bars[i], need = Math.max(s.lookback, s.volLookback, 15) + 1;
  if (i < need) return { ok: false, reasons: { history: false } };
  const prior = bars[i - 1], lbHigh = hiOf(bars, i - s.lookback, i);
  const level = s.level === 'prior' ? prior.h : s.level === 'round' ? roundAbove(lbHigh) : lbHigh;
  const trig = level * (1 + s.bufferPct / 100), px = s.trigger === 'intraday' && !s.fClose ? b.h : b.c;
  // Cheap checks first: most bars are not breakouts, so the rest is skipped (the scanner asks for all).
  const strength0 = (px / level - 1) * 100;
  if (!ctx.full && !(px > trig && prior.c <= trig && strength0 >= s.minStrengthPct)) return { ok: false, level, reasons: { breakout: false } };
  const vols = P.v, avgVol = avg(vols, i - s.volLookback, i), relVol = avgVol ? b.v / avgVol : 0;
  const volRun = Math.max(s.volBars, s.fSustainedVol ? 2 : 1);
  let volOk = !!avgVol; for (let k = 0; k < volRun && volOk; k++) { const j = i - k, av = avg(vols, j - s.volLookback, j); volOk = !!av && bars[j].v >= s.relVol * av; }
  const strength = (px / level - 1) * 100, atrPct = atr[i] ? atr[i] / b.c * 100 : null, gapPct = (b.o / prior.c - 1) * 100;
  const r = {
    price: b.c >= s.minPrice && b.c <= s.maxPrice,
    liquidity: (avgVol || 0) >= s.minAvgVol && (avgVol || 0) * b.c >= s.minDollarVol,
    breakout: px > trig && prior.c <= trig && strength >= s.minStrengthPct,
    volume: volOk,
    rsi: rsi[i] == null || (rsi[i] >= s.rsiMin && rsi[i] <= s.rsiMax),
    atr: atrPct == null || (atrPct >= s.atrMinPct && atrPct <= s.atrMaxPct),
  };
  if (s.fClose) r.closeAbove = b.c > trig;
  if (s.fGap) r.gap = gapPct <= s.maxGapPct;
  if (s.fOverhead) { const yh = hiOf(bars, i - 252, i); r.overhead = !(yh > b.c && (yh / b.c - 1) * 100 <= s.overheadPct); }
  if (s.fRelStrength && ctx.index) { const j = ctx.index.idx.get(b.t), k0 = i - 20; if (j != null && j >= 20 && k0 >= 0) r.relStrength = b.c / bars[k0].c > ctx.index.bars[j].c / ctx.index.bars[j - 20].c; }
  if ((s.fMarket || s.indexFilter) && ctx.regimeOk) r.market = ctx.regimeOk(b.t);
  // No dates for this symbol: the check is left out (never faked); the scanner says so.
  if (s.earningsDays > 0 && ctx.earnings?.length) r.earnings = !earningsWithin(ctx.earnings, b.t, s.earningsDays);
  const ok = Object.values(r).every(Boolean);
  return { ok, level, trigger: trig, strength, relVol, atr: atr[i], avgVol, close: b.c, high: b.h, reasons: r };
}

// The SPY trend and breadth test for a day.
export function regime(index, universe, s) {
  const idxP = index ? prepare(index) : null;
  const above = new Map();
  if (s.breadthMin > 0) for (const P of universe) P.bars.forEach((b, i) => { const m = smaClose(P.bars, i, 50); if (m == null) return; const x = above.get(b.t) || [0, 0]; x[1]++; if (b.c > m) x[0]++; above.set(b.t, x); });
  return t => {
    if ((s.indexFilter || s.fMarket) && idxP) { const j = idxP.idx.get(t); if (j == null) return false; const m = smaClose(idxP.bars, j, s.indexMa); if (m == null || idxP.bars[j].c <= m) return false; }
    if (s.breadthMin > 0) { const x = above.get(t); if (!x || x[0] / x[1] * 100 < s.breadthMin) return false; }
    return true;
  };
}

// ---------- the risk module: may veto any order ----------
// state: { equity, cash, open: [{ symbol, value }], tradesToday, dayStartEquity, weekHighEquity }
export function veto(order, state, s) {
  const why = [];
  if (state.open.length >= s.maxPositions) why.push(`${s.maxPositions} positions are already open`);
  if (s.fTradesDay && state.tradesToday >= s.maxTradesDay) why.push(`${s.maxTradesDay} new trades today already`);
  if (state.dayStartEquity && (state.equity / state.dayStartEquity - 1) * 100 <= -s.dailyLossPct) why.push(`the daily loss limit (${s.dailyLossPct}%) is reached`);
  if (state.weekHighEquity && (state.equity / state.weekHighEquity - 1) * 100 <= -s.weeklyDdPct) why.push(`the weekly drawdown limit (${s.weeklyDdPct}%) is reached`);
  if (state.open.some(p => p.symbol === order.symbol)) why.push(`${order.symbol} is already held`);
  const cost = order.shares * order.price, free = state.cash - state.equity * s.cashBufferPct / 100;
  if (cost > free + 1e-6) why.push('not enough cash after the cash buffer (no margin)');
  if (order.shares < 1) why.push('the position would be under one share');
  return why;
}
// Whole shares from the risk per trade, capped by the position limits and the cash.
export function sizeOf({ equity, cash, entry, stop, avgVol }, s) {
  const perShare = entry - stop; if (!(perShare > 0)) return 0;
  const byRisk = equity * s.riskPct / 100 / perShare, byPos = equity * s.maxPosPct / 100 / entry, byAdv = (avgVol || 0) * s.maxAdvPct / 100;
  const byCash = Math.max(0, cash - equity * s.cashBufferPct / 100) / entry;
  return Math.max(0, Math.floor(Math.min(byRisk, byPos, avgVol ? byAdv : Infinity, byCash)));
}

// ---------- one execution model (FIX-11): the backtest and the daily run use these two functions ----------
// The exit on a bar for an open position p { entry, stop, initStop, risk, level, target, scaled, held }, held
// counting this bar. The stop is an order at the broker, so it fills at the stop, or at the open when the bar
// opens below it. Every other exit is decided on the bar's close and filled at that close, the way the run
// (after 3:50 pm New York) trades. ctx: { avgVol (the 20 bars before), earningsNext (a date or null) }.
// Returns [{ why, px, part }] (part < 1 is the partial exit; it can come before a full exit on the same bar).
export function barExit(p, b, s, ctx = {}) {
  if (b.o <= p.stop) return [{ why: 'gap below the stop', px: b.o, part: 1 }];
  if (b.l <= p.stop) return [{ why: p.stop > p.initStop + 1e-9 ? 'trailing stop' : 'stop', px: p.stop, part: 1 }];
  const out = [];
  if (s.scaleOutPct > 0 && !p.scaled && b.c >= p.entry + s.scaleOutR * p.risk) out.push({ why: 'part taken off', px: b.c, part: s.scaleOutPct / 100 });
  const full = why => [...out, { why, px: b.c, part: 1 }];
  if (p.target && b.c >= p.target) return full('profit target');
  if (s.exitBelowLevel && b.c < p.level && p.held > 1) return full('closed back below the level');
  if (s.exitVolCollapse && b.c < p.entry && ctx.avgVol && b.v < ctx.avgVol * 0.5) return full('volume collapsed');
  if (s.timeStopBars > 0 && p.held >= s.timeStopBars && b.c < p.entry + 0.5 * p.risk) return full('time stop');
  if (s.exitBeforeEarnings && ctx.earningsNext) return full('sold before earnings');
  return out;
}
// The stop after a bar with no full exit: the trailing stop only ever rises. hh: the highest close since entry
// (this bar included), hhHigh: the highest high, atr: this bar's ATR (or the first risk).
export function nextStop(p, s, { hh, hhHigh, atr }) {
  const trail = s.trail === 'atr' ? hh - s.trailAtr * atr : s.trail === 'pct' ? hh * (1 - s.trailPct / 100) : s.trail === 'chandelier' ? hhHigh - s.trailAtr * atr : -Infinity;
  return Math.max(p.stop, trail);
}
// The first stop from the entry price.
export const firstStop = (entry, level, atr, s) => { const a = atr || entry * 0.02; return s.stopType === 'pct' ? entry * (1 - s.stopPct / 100) : s.stopType === 'level' ? Math.min(level * (1 - 0.002), entry - a * 0.25) : entry - s.stopAtr * a; };

// ---------- the backtester ----------
// data: { SYMBOL: bars[] }, index: SPY bars. Signals on a bar's close, fills at the next bar's open
// (plus slippage), stops, targets, trailing and time stops checked bar by bar. from/to: trades are
// opened only on days in [from, to) (warm-up bars before from are used for the indicators).
export function backtest(data, index, settings, { from = null, to = null, journal = false, events = null } = {}) {
  const s = cleanSettings(settings), slip = s.slipBps / 1e4;
  const Ps = Object.fromEntries(Object.entries(data).filter(([, b]) => b?.length > 30).map(([k, b]) => [k, prepare(b)]));
  const days = [...new Set(Object.values(Ps).flatMap(P => P.bars.map(b => b.t)))].sort();
  const regOk = regime(index, Object.values(Ps), s), idxP = index ? prepare(index) : null;
  let cash = s.startEquity, equity = cash, peak = cash, maxDd = 0, dayStart = cash, weekHigh = cash, week = '';
  const open = [], trades = [], curve = [], vetoes = [], pend = [], waiting = []; // pend: entries for the next bar
  let exposureDays = 0;
  const fee = sh => s.commTrade + s.commShare * sh;
  // An entry at px on bar b of day t (atClose: bought at the signal bar's close, managed from the next bar).
  const enter = (o, px, b, t, atClose) => {
    const entry = px * (1 + slip), stop = firstStop(entry, o.level, o.atr, s);
    const shares = sizeOf({ equity, cash, entry, stop, avgVol: o.avgVol }, s);
    const st = { equity, cash, open, tradesToday: dayTrades, dayStartEquity: dayStart, weekHighEquity: weekHigh };
    const no = veto({ symbol: o.symbol, shares, price: entry }, st, s);
    if (no.length) { vetoes.push({ day: t, symbol: o.symbol, why: no }); return false; }
    const ef = fee(shares); cash -= shares * entry + ef; dayTrades++;
    open.push({ symbol: o.symbol, entry, stop, initStop: stop, risk: entry - stop, level: o.level, shares, origShares: shares, entryFee: ef, entryDay: t, held: 0, hh: b.c, hhHigh: b.h, realized: 0, scaled: false, target: s.targetR > 0 ? entry + s.targetR * (entry - stop) : null });
    return true;
  };
  let dayTrades = 0;
  const close = (p, px, why, t, part = 1) => {
    const sh = part >= 1 ? p.shares : Math.floor(p.shares * part); if (sh < 1) return;
    const fillPx = px * (1 - slip); cash += sh * fillPx - fee(sh);
    const pnl = (fillPx - p.entry) * sh - fee(sh) - p.entryFee * (sh / p.origShares);
    p.realized += pnl; p.shares -= sh;
    if (p.shares <= 0) { const R = p.realized / (p.risk * p.origShares); trades.push({ symbol: p.symbol, entryDay: p.entryDay, exitDay: t, entry: +p.entry.toFixed(4), exit: +fillPx.toFixed(4), shares: p.origShares, pnl: +p.realized.toFixed(2), r: +R.toFixed(3), bars: p.held, why, level: +p.level.toFixed(4) }); open.splice(open.indexOf(p), 1); }
  };
  for (const t of days) {
    const wk = weekKey(t); if (wk !== week) { week = wk; weekHigh = equity; }
    dayStart = equity; dayTrades = 0;
    let tradesToday = 0;
    // 1. Fills waiting from yesterday's signals, at today's open.
    for (const o of pend.splice(0)) {
      const P = Ps[o.symbol], i = P.idx.get(t); if (i == null) continue;
      const b = P.bars[i];
      let px = null;
      if (s.entry === 'open') px = b.o;
      else { const lim = s.entry === 'limit' ? o.trigger : o.level * (1 + s.maxChasePct / 100); px = b.o <= lim ? b.o : b.l <= lim ? lim : null; }
      if (px == null) { if (journal) vetoes.push({ day: t, symbol: o.symbol, why: ['the limit price was not reached'] }); continue; }
      if (enter(o, px, b, t, false)) tradesToday++;
    }
    // 2. Manage open positions on today's bar.
    for (const p of [...open]) {
      const P = Ps[p.symbol], i = P.idx.get(t); if (i == null) continue;
      const b = P.bars[i]; p.held++;
      const acts = barExit(p, b, s, { avgVol: avg(P.v, i - 20, i), earningsNext: s.exitBeforeEarnings && events?.[p.symbol] ? earningsNext(events[p.symbol], t, P.bars[i + 1]?.t) : null });
      for (const x of acts) { if (x.part < 1) p.scaled = true; close(p, x.px, x.why, t, x.part); }
      if (!open.includes(p)) continue;
      p.hh = Math.max(p.hh, b.c); p.hhHigh = Math.max(p.hhHigh, b.h);
      p.stop = nextStop(p, s, { hh: p.hh, hhHigh: p.hhHigh, atr: P.atr[i] || p.risk });
    }
    // 3. Mark to market.
    let held = 0; for (const p of open) { const P = Ps[p.symbol], i = P.idx.get(t); const px = i == null ? p.entry : P.bars[i].c; held += p.shares * px; }
    equity = cash + held; if (open.length) exposureDays++;
    peak = Math.max(peak, equity); maxDd = Math.min(maxDd, equity / peak - 1); weekHigh = Math.max(weekHigh, equity);
    curve.push({ t, equity: +equity.toFixed(2) });
    // Retest: a signal waits until a later bar dips into the band around the level and closes above it.
    for (const w of [...waiting]) {
      if (w.since === t) continue;
      const P = Ps[w.symbol], i = P.idx.get(t); if (i == null) continue;
      const b = P.bars[i], band = w.level * (1 + s.retestTolPct / 100);
      if (b.l <= band && b.c > w.level && !open.some(p => p.symbol === w.symbol)) { waiting.splice(waiting.indexOf(w), 1); if (s.entry === 'close') enter(w, b.c, b, t, true); else pend.push(w); }
      else if (--w.left <= 0) waiting.splice(waiting.indexOf(w), 1);
    }
    // 4. Today's signals, for tomorrow's open (only inside the test window).
    if ((from && t < from) || (to && t >= to)) continue;
    const cands = [];
    for (const [sym, P] of Object.entries(Ps)) {
      if (open.some(p => p.symbol === sym)) continue;
      const i = P.idx.get(t); if (i == null) continue;
      const e = evaluate(P, i, s, { index: idxP, regimeOk: regOk, earnings: events?.[sym] });
      if (e.ok) cands.push({ symbol: sym, ...e });
    }
    cands.sort((a, b) => b.strength * b.relVol - a.strength * a.relVol);
    if (s.retest) for (const c of cands) { if (!waiting.some(w => w.symbol === c.symbol)) waiting.push({ ...c, left: s.retestBars, since: t }); }
    else if (s.entry === 'close') { for (const c of cands) { const P = Ps[c.symbol], b = P.bars[P.idx.get(t)]; enter(c, b.c, b, t, true); } }
    else pend.push(...cands.slice(0, Math.max(0, s.maxPositions - open.length)));
  }
  // Anything still open is closed at the last close, so the numbers are complete.
  const last = days.at(-1);
  for (const p of [...open]) { const P = Ps[p.symbol]; close(p, P.bars.at(-1).c, 'end of the test', last); }
  return { settings: s, trades, curve: thin(curve, 400), stats: stats(trades, curve, s, exposureDays, days.length, maxDd), vetoes: journal ? vetoes : vetoes.length };
}
const weekKey = t => { const d = new Date(t + 'T12:00:00Z'); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); };
const thin = (c, n) => (c.length <= n ? c : c.filter((_, i) => i % Math.ceil(c.length / n) === 0 || i === c.length - 1));

export function stats(trades, curve, s, exposureDays = 0, nDays = 0, maxDdIn = null) {
  const wins = trades.filter(x => x.pnl > 0), losses = trades.filter(x => x.pnl <= 0);
  const gw = wins.reduce((a, x) => a + x.pnl, 0), gl = -losses.reduce((a, x) => a + x.pnl, 0);
  const R = trades.map(x => x.r), n = trades.length, eR = n ? R.reduce((a, b) => a + b, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(R.reduce((a, b) => a + (b - eR) ** 2, 0) / (n - 1)) : 0;
  let maxDd = maxDdIn; if (maxDd == null) { let pk = -Infinity; maxDd = 0; for (const c of curve) { pk = Math.max(pk, c.equity); maxDd = Math.min(maxDd, c.equity / pk - 1); } }
  const first = curve[0]?.equity ?? s.startEquity, lastEq = curve.at(-1)?.equity ?? s.startEquity, years = curve.length / 252;
  return {
    trades: n, winRate: n ? +(wins.length / n * 100).toFixed(1) : 0,
    expectancyR: +eR.toFixed(3), expectancy: n ? +(trades.reduce((a, x) => a + x.pnl, 0) / n).toFixed(2) : 0,
    profitFactor: gl ? +(gw / gl).toFixed(2) : wins.length ? 99 : 0,
    avgWinR: wins.length ? +(wins.reduce((a, x) => a + x.r, 0) / wins.length).toFixed(2) : 0, avgLossR: losses.length ? +(losses.reduce((a, x) => a + x.r, 0) / losses.length).toFixed(2) : 0,
    sqn: sd ? +(eR / sd * Math.sqrt(Math.min(n, 100))).toFixed(2) : 0,
    totalReturnPct: +((lastEq / first - 1) * 100).toFixed(2), cagrPct: years > 0.2 && first > 0 ? +(((lastEq / first) ** (1 / years) - 1) * 100).toFixed(2) : null,
    maxDrawdownPct: +(maxDd * 100).toFixed(2), exposurePct: nDays ? +(exposureDays / nDays * 100).toFixed(1) : 0,
    avgBars: n ? +(trades.reduce((a, x) => a + x.bars, 0) / n).toFixed(1) : 0,
    enough: n >= (s.minTrades || 0),
  };
}

// ---------- walk-forward ----------
// The grid is small and fixed (lookback x relative volume): 9 tries per window. Each try's score is
// its training expectancy less a penalty for every setting it moves away from the member's own, so a
// result found by tuning has to beat the untuned one clearly.
export const GRID = { lookback: [10, 20, 50], relVol: [1.5, 2, 3] };
export const PENALTY_R = 0.03;
// The bars before a day: a training run must not see the test window (FIX-MB06A: a trade opened near the end
// of the training window used to be managed, and scored, on the test window's bars).
export const barsBefore = (data, end) => Object.fromEntries(Object.entries(data).map(([k, b]) => [k, (b || []).filter(x => x.t < end)]));
export function walkForward(data, index, settings, events = null) {
  const s = cleanSettings(settings);
  const days = [...new Set(Object.values(data).flatMap(b => (b || []).map(x => x.t)))].sort();
  const windows = [];
  for (let a = s.wfTrain; a + 5 < days.length; a += s.wfTest) windows.push({ trainFrom: days[a - s.wfTrain], from: days[a], to: days[Math.min(days.length - 1, a + s.wfTest)] || null });
  const oos = [], chosen = [];
  for (const w of windows) {
    let best = null;
    const tData = barsBefore(data, w.from), tIndex = index ? index.filter(x => x.t < w.from) : null;
    for (const lb of GRID.lookback) for (const rv of GRID.relVol) {
      const tr = { ...s, lookback: lb, relVol: rv };
      const r = backtest(tData, tIndex, tr, { from: w.trainFrom, to: w.from, events });
      const moved = (lb !== s.lookback) + (rv !== s.relVol);
      const score = r.stats.trades >= 5 ? r.stats.expectancyR - PENALTY_R * moved : -Infinity;
      if (!best || score > best.score) best = { score, lookback: lb, relVol: rv, train: r.stats, lastExit: r.trades.reduce((m, x) => (x.exitDay > m ? x.exitDay : m), '') };
    }
    const test = backtest(data, index, { ...s, lookback: best.lookback, relVol: best.relVol }, { from: w.from, to: w.to, events });
    const inWin = test.trades.filter(x => x.entryDay >= w.from && (!w.to || x.entryDay < w.to));
    oos.push(...inWin); chosen.push({ from: w.from, to: w.to, lookback: best.lookback, relVol: best.relVol, trainExpectancyR: best.train.expectancyR, trainLastExit: best.lastExit || null, testTrades: inWin.length, testExpectancyR: inWin.length ? +(inWin.reduce((a, x) => a + x.r, 0) / inWin.length).toFixed(3) : 0 });
  }
  // The out-of-sample equity: the test trades compounded in order of exit, at the risk per trade.
  let eq = s.startEquity; const curve = [{ t: windows[0]?.from || days[0], equity: eq }];
  for (const x of [...oos].sort((a, b) => a.exitDay.localeCompare(b.exitDay))) { eq *= 1 + x.r * s.riskPct / 100; curve.push({ t: x.exitDay, equity: +eq.toFixed(2) }); }
  return { windows: chosen, trades: oos, stats: stats(oos, curve, s), curve: thin(curve, 400) };
}

// ---------- fakeout filters, one at a time ----------
export function filterImpact(data, index, settings, events = null) {
  const s = cleanSettings(settings), base = backtest(data, index, s, { events }).stats;
  return { base, rows: FILTERS.map(k => {
    const r = backtest(data, index, { ...s, [k]: !s[k] }, { events }).stats;
    // With the filter on vs off, whichever the member has now.
    const on = s[k] ? base : r, off = s[k] ? r : base;
    return { filter: k, label: FIELDS.find(f => f.k === k).label, enabled: s[k], on: pick(on), off: pick(off), helps: on.trades > 0 && on.expectancyR > off.expectancyR };
  }) };
}
const pick = x => ({ trades: x.trades, expectancyR: x.expectancyR, profitFactor: x.profitFactor, winRate: x.winRate, maxDrawdownPct: x.maxDrawdownPct });

// ---------- success criteria ----------
export function criteria(oos, s, paper = null) {
  const c = cleanSettings(s), st = oos || {};
  const rows = [
    { k: 'trades', label: `At least ${c.minTrades} out-of-sample trades`, ok: (st.trades || 0) >= c.minTrades, value: st.trades || 0 },
    { k: 'expectancy', label: `Expectancy after costs above ${c.cExpectancy} R`, ok: (st.expectancyR ?? -1) > c.cExpectancy, value: st.expectancyR },
    { k: 'pf', label: `Profit factor at least ${c.cProfitFactor}`, ok: (st.profitFactor || 0) >= c.cProfitFactor, value: st.profitFactor },
    { k: 'dd', label: `Largest drawdown at most ${c.cMaxDd}%`, ok: Math.abs(st.maxDrawdownPct || 0) <= c.cMaxDd, value: st.maxDrawdownPct },
  ];
  if (paper) {
    const d = drift(paper.expectancyR, st.expectancyR);
    rows.push({ k: 'drift', label: `Paper results within ${c.cDrift}% of the backtest`, ok: paper.trades >= 10 && d != null && d <= c.cDrift, value: d, note: paper.trades < 10 ? `${paper.trades} paper trades so far; 10 needed to judge` : '' });
  }
  return { rows, pass: rows.every(r => r.ok) };
}
export const drift = (live, test) => (test == null || live == null || !Number.isFinite(test) || test === 0 ? null : +(Math.abs(live - test) / Math.abs(test) * 100).toFixed(1));

// Today's candidates (the scanner): ranked by strength x relative volume, with every check shown.
export function scan(data, index, settings, events = null) {
  const s = cleanSettings(settings), idxP = index ? prepare(index) : null;
  const Ps = Object.entries(data).filter(([, b]) => b?.length > 30).map(([k, b]) => [k, prepare(b)]);
  const regOk = regime(index, Ps.map(x => x[1]), s);
  const rows = Ps.map(([sym, P]) => { const i = P.bars.length - 1, t = P.bars[i].t, ev = events?.[sym]; return { symbol: sym, day: t, nextEarnings: ev ? earningsWithin(ev, t, 120) : null, ...evaluate(P, i, s, { index: idxP, regimeOk: regOk, full: true, earnings: ev }) }; });
  const score = r => (r.strength ?? -99) * (r.relVol ?? 0);
  return rows.sort((a, b) => (b.ok - a.ok) || score(b) - score(a));
}

// Everything the Backtest tab shows, in one call (runs in the server's CPU pool).
export function study(data, index, settings, paper = null, events = null) {
  const s = cleanSettings(settings);
  const full = backtest(data, index, s, { journal: true, events });
  const wf = walkForward(data, index, s, events), fi = filterImpact(data, index, s, events);
  const res = { settings: s, full: { stats: full.stats, curve: full.curve, trades: full.trades.slice(-200), vetoes: full.vetoes.slice(-50), vetoCount: full.vetoes.length }, walkForward: wf, filters: fi, criteria: criteria(wf.stats, s, paper), symbols: Object.keys(data).length };
  res.tips = tips(res);
  return res;
}

// ---------- suggestions (MB-09): today's setups as plans, near-breakouts to watch, tips from a study ----------
// rows: scan() output; acct: { equity, cash } of the account the plan is sized for. Pure. Never a promise:
// a score orders today's candidates by how cleanly they meet the rules, not by how likely they are to work.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function quality(r, s) {
  const st = r.strength ?? 0, rv = r.relVol ?? 0, atrPct = r.atr && r.close ? r.atr / r.close * 100 : null;
  const parts = {
    // 0.5% to 3% above the level is clean; much more is a chase.
    strength: st <= 0 ? 0 : st <= 3 ? clamp(st / 3, 0, 1) : clamp(1 - (st - 3) / 6, 0, 1),
    volume: clamp((rv - 1) / 2.5, 0, 1),
    trend: r.reasons?.relStrength === false ? 0 : r.reasons?.relStrength ? 1 : 0.5,
    market: r.reasons?.market === false ? 0 : 1,
    room: atrPct == null ? 0.5 : atrPct < 1 ? 0.4 : atrPct <= 5 ? 1 : clamp(1 - (atrPct - 5) / 5, 0, 1),
  };
  const w = { strength: 30, volume: 30, trend: 15, market: 15, room: 10 };
  for (const k of Object.keys(parts)) parts[k] = +parts[k].toFixed(2);
  return { score: Math.round(Object.entries(w).reduce((a, [k, x]) => a + x * parts[k], 0)), parts };
}
export function planFor(r, s, acct) {
  const entry = r.close, stop = firstStop(entry, r.level, r.atr, s);
  const shares = acct?.equity > 0 ? sizeOf({ equity: acct.equity, cash: acct.cash ?? acct.equity, entry, stop, avgVol: r.avgVol }, s) : 0;
  const risk = entry - stop;
  return { entry: +entry.toFixed(2), stop: +stop.toFixed(2), stopPct: +((1 - stop / entry) * 100).toFixed(2), shares, cost: +(shares * entry).toFixed(2), riskUsd: +(shares * risk).toFixed(2),
    riskPctOfEquity: acct?.equity > 0 ? +(shares * risk / acct.equity * 100).toFixed(2) : null, target: s.targetR > 0 ? +(entry + s.targetR * risk).toFixed(2) : null };
}
export function suggest(rows, settings, acct = null, events = null) {
  const s = cleanSettings(settings), today = rows[0]?.day;
  const setups = rows.filter(r => r.ok).map(r => {
    const q = quality(r, s), good = [], care = [];
    if (r.relVol >= 2) good.push(`${r.relVol.toFixed(1)}× normal volume`); else care.push(`volume only ${(r.relVol || 0).toFixed(1)}× normal: weaker breakouts fail more often`);
    if (r.strength > 6) care.push(`already ${r.strength.toFixed(1)}% above the level: buying here is chasing, and the stop is far`);
    else good.push(`${r.strength.toFixed(1)}% above the ${H$(r.level)} level`);
    if (r.reasons?.relStrength) good.push('stronger than SPY over 20 days'); else if (r.reasons?.relStrength === false) care.push('weaker than SPY over 20 days');
    const eDays = r.nextEarnings && r.day ? Math.round((Date.parse(r.nextEarnings) - Date.parse(r.day)) / 864e5) : null;
    if (eDays != null && eDays >= 0 && eDays <= 14) care.push(`earnings in ${eDays} day${eDays === 1 ? '' : 's'} (${r.nextEarnings}): a report can gap through the stop`);
    const atrPct = r.atr && r.close ? r.atr / r.close * 100 : null;
    if (atrPct != null && atrPct > 5) care.push(`moves ${atrPct.toFixed(1)}% on a usual day: size is small for the risk`);
    return { symbol: r.symbol, score: q.score, parts: q.parts, level: +r.level.toFixed(2), close: r.close, strength: +r.strength.toFixed(2), relVol: +(r.relVol || 0).toFixed(2), plan: planFor(r, s, acct), good, care };
  }).sort((a, b) => b.score - a.score);
  // Close to a breakout: under the trigger by at most 3%, every other price and liquidity check passing.
  const watch = rows.filter(r => !r.ok && r.trigger && r.close < r.trigger && (r.trigger / r.close - 1) * 100 <= 3 && r.reasons?.price !== false && r.reasons?.liquidity !== false && r.reasons?.history !== false)
    .map(r => ({ symbol: r.symbol, close: r.close, trigger: +r.trigger.toFixed(2), awayPct: +((r.trigger / r.close - 1) * 100).toFixed(2), relVol: +(r.relVol || 0).toFixed(2), needs: `a ${s.trigger === 'close' || s.fClose ? 'close' : 'trade'} above ${H$(r.trigger)} on at least ${s.relVol}× volume`, nextEarnings: r.nextEarnings || null }))
    .sort((a, b) => a.awayPct - b.awayPct).slice(0, 12);
  // Breakouts that failed one check only: the check is named, so the member sees how close it was.
  const almost = rows.filter(r => !r.ok && r.reasons && Object.values(r.reasons).filter(v => v === false).length === 1 && r.reasons.breakout)
    .map(r => ({ symbol: r.symbol, failed: Object.entries(r.reasons).find(([, v]) => v === false)[0], close: r.close, relVol: +(r.relVol || 0).toFixed(2), strength: +(r.strength || 0).toFixed(2) })).slice(0, 10);
  return { day: today, setups, watch, almost, sizedFor: acct?.equity > 0 ? { equity: acct.equity, cash: acct.cash } : null,
    note: 'Ordered by how cleanly each one meets your rules today, not by how likely it is to work. Most breakouts fail; the stop limits the loss, not the gap past it.' };
}
const H$ = x => '$' + (+x).toFixed(2);

// What to try next, from a study: only changes the study measured, each with its numbers. Pure.
export function tips(r) {
  const out = [], s = r.settings || {}, oos = r.walkForward?.stats || {};
  for (const f of r.filters?.rows || []) {
    const on = f.on, off = f.off;
    if (on.trades < 20 || off.trades < 20) continue;
    const gain = +(on.expectancyR - off.expectancyR).toFixed(3);
    if (!f.enabled && gain >= 0.05) out.push({ kind: 'filter', key: f.filter, text: `Turn on "${f.label}": expectancy ${off.expectancyR} → ${on.expectancyR} R over ${on.trades} trades (whole history).` });
    if (f.enabled && gain <= -0.05) out.push({ kind: 'filter', key: f.filter, text: `"${f.label}" lowered expectancy here (${off.expectancyR} R without it vs ${on.expectancyR} R with it): consider turning it off and testing again.` });
  }
  const ws = r.walkForward?.windows || [];
  if (ws.length >= 3) {
    const mode = k => { const c = {}; ws.forEach(w => { c[w[k]] = (c[w[k]] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]; };
    const [lb, nlb] = mode('lookback'), [rv, nrv] = mode('relVol');
    if (+lb !== s.lookback && nlb / ws.length >= 0.6) out.push({ kind: 'setting', key: 'lookback', text: `The walk-forward picked a ${lb}-day lookback in ${nlb} of ${ws.length} windows; you use ${s.lookback}.` });
    if (+rv !== s.relVol && nrv / ws.length >= 0.6) out.push({ kind: 'setting', key: 'relVol', text: `The walk-forward picked ${rv}× volume in ${nrv} of ${ws.length} windows; you use ${s.relVol}×.` });
  }
  if ((oos.trades || 0) < (s.minTrades || 0)) out.push({ kind: 'data', text: `Only ${oos.trades || 0} out-of-sample trades: add years or symbols before trusting the numbers.` });
  if (oos.maxDrawdownPct != null && Math.abs(oos.maxDrawdownPct) > (s.cMaxDd || 99)) out.push({ kind: 'risk', key: 'riskPct', text: `The drawdown (${Math.abs(oos.maxDrawdownPct)}%) is over your ${s.cMaxDd}% limit: a lower risk per trade than ${s.riskPct}% shrinks it about in proportion.` });
  return out.slice(0, 6);
}
