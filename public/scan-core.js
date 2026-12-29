// The scanner's shared part (PRO-07, docs/PRO_SPEC.md S-01 to S-20): every figure with how it is worked out, conditions joined
// with AND, OR and groups, the ready-made scans and the plain words for all of them. The page and the server use this same file.
// Pure: no network, no DOM.
import { cleanCond, tfInfo } from './chart-core.js';
import { byId } from './indicators.js';
import { PATTERNS } from './patterns.js';

const bad = m => Object.assign(new Error(m), { status: 400 });
export const MAX_CONDS = 24, MAX_SLOW = 6, MAX_DEPTH = 3;
export const TFS = ['5Min', '15Min', '30Min', '1Hour', '4Hour', '1Day', '1Week'];

// ---------- figures ----------
// [id, group, name, unit, how it is worked out]. Units: $ price, % percent, x times, n plain number, sh shares, $M millions, $B billions, yn yes or no.
const F = [
  ['price', 'Price', 'Price', '$', 'The latest trade, or the last close when the market is closed.'],
  ['change', 'Price', 'Change today', '%', 'The latest price against the previous close.'],
  ['changeUsd', 'Price', 'Change today in dollars', '$', 'The latest price minus the previous close.'],
  ['gap', 'Price', 'Gap at the open', '%', 'Today\'s opening price against the previous close. Before the open: the latest trade against that close.'],
  ['gapUsd', 'Price', 'Gap in dollars', '$', 'Today\'s opening price minus the previous close.'],
  ['gapFilled', 'Price', 'Gap filled so far', '%', 'How much of the gap the price has already given back: 100% means it traded back to the previous close.'],
  ['range', 'Price', 'Range today', '%', 'Today\'s high against today\'s low.'],
  ['change1w', 'Price', 'Change over a week', '%', 'Against the close 5 trading days ago.'],
  ['change1m', 'Price', 'Change over a month', '%', 'Against the close 21 trading days ago.'],
  ['change3m', 'Price', 'Change over 3 months', '%', 'Against the close 63 trading days ago.'],
  ['change6m', 'Price', 'Change over 6 months', '%', 'Against the close 126 trading days ago.'],
  ['change1y', 'Price', 'Change over a year', '%', 'Against the close 251 trading days ago.'],
  ['volume', 'Volume', 'Volume today', 'sh', 'Shares traded today on this price feed.'],
  ['relVol', 'Volume', 'Relative volume', 'x', 'Today\'s volume against the average of the last 20 full days, for the same time of day. The usual share of a day\'s volume by each time is measured on 30 widely traded stocks.'],
  ['avgVol', 'Volume', 'Average volume', 'sh', 'The average of the last 20 full days on this price feed.'],
  ['dollars', 'Volume', 'Traded a day', '$M', 'The average volume times the price, in millions of dollars.'],
  ['spread', 'Volume', 'Bid-ask spread', '%', 'The gap between the best bid and ask on this price feed, against the middle price. Known only during market hours.'],
  ['offHigh', 'Highs and lows', 'From its 52-week high', '%', 'The price against the highest price of the past 252 trading days. 0% is at the high.'],
  ['offLow', 'Highs and lows', 'Above its 52-week low', '%', 'The price against the lowest price of the past 252 trading days. 0% is at the low.'],
  ['newHigh', 'Highs and lows', 'New 52-week high today', 'yn', 'Today\'s high is above every high of the 251 trading days before it.'],
  ['newLow', 'Highs and lows', 'New 52-week low today', 'yn', 'Today\'s low is under every low of the 251 trading days before it.'],
  ['high10', 'Highs and lows', 'Against its 10-day high', '%', 'The price against the highest price of the 10 days before today. Above 0% it has broken out.'],
  ['high20', 'Highs and lows', 'Against its 20-day high', '%', 'The price against the highest price of the 20 days before today. Above 0% it has broken out.'],
  ['high50', 'Highs and lows', 'Against its 50-day high', '%', 'The price against the highest price of the 50 days before today. Above 0% it has broken out.'],
  ['high100', 'Highs and lows', 'Against its 100-day high', '%', 'The price against the highest price of the 100 days before today. Above 0% it has broken out.'],
  ['low20', 'Highs and lows', 'Against its 20-day low', '%', 'The price against the lowest price of the 20 days before today. Under 0% it has broken down.'],
  ['low50', 'Highs and lows', 'Against its 50-day low', '%', 'The price against the lowest price of the 50 days before today. Under 0% it has broken down.'],
  ['width20', 'Highs and lows', 'Width of its 20-day range', '%', 'The highest against the lowest price of the 20 days before today. Small means a tight range.'],
  ['rsi', 'Technical', 'RSI (14)', 'n', 'The 14-day relative strength index, 0 to 100. Under 30 is commonly called oversold, over 70 overbought.'],
  ['stoch', 'Technical', 'Stochastic %K (14)', 'n', 'Where the price is between the 14-day low (0) and high (100). Under 20 is commonly called oversold, over 80 overbought.'],
  ['willr', 'Technical', 'Williams %R (14)', 'n', 'The same range from -100 (at the low) to 0 (at the high). Under -80 is commonly called oversold, over -20 overbought.'],
  ['sma20', 'Technical', 'Above its 20-day average', '%', 'The price against its 20-day average. Under 0% it is below.'],
  ['sma50', 'Technical', 'Above its 50-day average', '%', 'The price against its 50-day average. Under 0% it is below.'],
  ['sma200', 'Technical', 'Above its 200-day average', '%', 'The price against its 200-day average. Under 0% it is below.'],
  ['trend', 'Technical', '50-day against 200-day average', '%', 'The 50-day average against the 200-day average. Above 0% is commonly called an uptrend.'],
  ['macd', 'Technical', 'MACD histogram', '%', 'MACD (12, 26) minus its 9-day signal, as a percent of the price. Above 0% the MACD is over its signal.'],
  ['atrPct', 'Technical', 'ATR (14)', '%', 'The 14-day average true range as a percent of the price: the size of a usual day.'],
  ['hv20', 'Technical', 'Historical volatility', '%', 'How much the last 20 daily moves spread out, as a yearly figure.'],
  ['streak', 'Technical', 'Days in a row', 'n', 'Closes in a row in one direction: 3 is three up, -3 is three down.'],
  ['marketCap', 'Company', 'Market value', '$B', 'The price times the shares in the latest annual report, in billions of dollars.'],
  ['float', 'Company', 'Public float', '$B', 'The market value of the shares not held by insiders, as the company stated it on the cover of its annual report. It is from that report\'s date, not today.'],
  ['revGrowth', 'Financials', 'Sales growth', '%', 'The last fiscal year\'s sales against the year before.'],
  ['epsGrowth', 'Financials', 'Earnings growth', '%', 'Earnings per share of the last fiscal year against the year before.'],
  ['opMargin', 'Financials', 'Operating margin', '%', 'Operating income as a share of sales.'],
  ['netMargin', 'Financials', 'Net margin', '%', 'Net income as a share of sales.'],
  ['pe', 'Financials', 'Price to earnings (P/E)', 'n', 'The price against last fiscal year\'s earnings per share. Empty for a loss.'],
  ['ps', 'Financials', 'Price to sales (P/S)', 'n', 'The market value against last fiscal year\'s sales.'],
  ['pb', 'Financials', 'Price to book (P/B)', 'n', 'The market value against shareholders\' equity.'],
  ['debtEquity', 'Financials', 'Debt to equity', 'n', 'Long-term debt against shareholders\' equity. Empty when the company reports no figure.'],
  ['fcf', 'Financials', 'Free cash flow', '$M', 'Cash from operations minus spending on property and equipment, in millions of dollars.'],
  ['roe', 'Financials', 'Return on equity', '%', 'Net income against shareholders\' equity.'],
  ['yield', 'Dividends', 'Dividend yield', '%', 'Regular dividends of the last 12 months against the price.'],
  ['payout', 'Dividends', 'Payout ratio', '%', 'Dividends per share against earnings per share.'],
  ['divGrowth', 'Dividends', 'Dividend growth', '%', 'Dividends of the last 12 months against the 12 months before.'],
  ['divYears', 'Dividends', 'Years of dividend growth', 'n', 'Fiscal years in a row with a higher dividend per share, from the annual reports of the last 10 years.'],
  ['exDays', 'Dividends', 'Days to the next ex-dividend date', 'n', 'Calendar days until the next announced ex-dividend date. Empty when none is announced.'],
  ['optVol', 'Options', 'Option volume', 'n', 'Contracts traded today, all expirations up to 45 days out.'],
  ['optOi', 'Options', 'Option open interest', 'n', 'Contracts still open at the last count, expirations up to 45 days out.'],
  ['optSpread', 'Options', 'Usual option spread', '%', 'The middle bid-ask spread of the contracts near the price, against their middle price. Small is easier to trade.'],
  ['iv', 'Options', 'Implied volatility', '%', 'From options near the price with about 30 days left.'],
  ['ivRank', 'Options', 'Implied volatility rank', 'n', 'Where that volatility is between its low (0) and high (100) of the days kept so far, up to a year. Shown from 60 days on.'],
];
export const FIELDS = Object.fromEntries(F.map(([id, group, name, unit, calc]) => [id, { id, group, name, unit, calc }]));
export const GROUPS = [...new Set(F.map(f => f[1]))];
export const SECTORS = ['Technology', 'Communication', 'Consumer discretionary', 'Consumer staples', 'Health care', 'Financials', 'Industrials', 'Energy', 'Materials', 'Utilities', 'Real estate'];
export const CATS = {
  sector: { name: 'Sector', values: SECTORS }, exchange: { name: 'Exchange', values: ['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS'] },
  kind: { name: 'Type', values: ['stock', 'fund'], words: { stock: 'Company', fund: 'Fund or ETF' } },
  freq: { name: 'Dividend paid', values: ['monthly', 'quarterly', 'semiannual', 'annual'], words: { monthly: 'Monthly', quarterly: 'Every quarter', semiannual: 'Twice a year', annual: 'Once a year' } },
  industry: { name: 'Industry', text: true },
};
// Shown in the table, not filtered on.
export const EXTRA = { filed: 'Annual report filed', preVol: 'Volume before the open' };
export const CHART_PATTERNS = { hs: 'Head and shoulders', ihs: 'Inverse head and shoulders', dtop: 'Double top', dbottom: 'Double bottom', asc: 'Ascending triangle', desc: 'Descending triangle', sym: 'Symmetrical triangle' };
export const LISTS = {
  market: 'The whole US market', stocks: 'US companies', funds: 'US funds and ETFs', watch: 'My watchlist', held: 'My positions', mega: 'US mega caps', dow30: 'Dow 30', nasdaq: 'Nasdaq-100 leaders', etfs: 'Major ETFs', leveraged: 'Leveraged ETFs', crypto: 'Crypto (24/7)', custom: 'My symbols',
};
export const WHOLE = ['market', 'stocks', 'funds'];

// ---------- showing a value ----------
const big = v => { const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : String(Math.round(v)); };
const trim = (v, d) => String(+(+v).toFixed(d));
export function show(id, v) {
  if (id === 'preVol') return v == null ? '-' : big(v);
  const u = FIELDS[id]?.unit; if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '-';
  if (u === 'yn') return v ? 'Yes' : 'No';
  if (u === '$') return `${v < 0 ? '-' : ''}$${Math.abs(v) < 1 && v !== 0 ? trim(Math.abs(v), 4) : Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (u === '%') return trim(v, 2) + '%';
  if (u === 'x') return trim(v, 1) + '×';
  if (u === 'sh') return big(v);
  if (u === '$M') return `${v < 0 ? '-' : ''}$${Math.abs(v) >= 1000 ? trim(Math.abs(v) / 1000, 1) + 'B' : trim(Math.abs(v), 1) + 'M'}`;
  if (u === '$B') return `$${v >= 1000 ? trim(v / 1000, 2) + 'T' : v >= 1 ? trim(v, 1) + 'B' : trim(v * 1000, 0) + 'M'}`;
  return Math.abs(v) >= 1e4 ? big(v) : trim(v, 2);
}

// ---------- conditions ----------
// { f, op: '>=' | '<=', v }                         a figure against a number
// { f, op, g }                                      a figure against another figure of the same unit
// { cat, in: [..] } or { cat: 'industry', has }     a category
// { ind: { tf, a, op: above|below|up|down, b, tfb } | { tf, a, div } }   any indicator, on any timeframe (up/down = crosses)
// { candle, tf } · { pat, tf }                      a candlestick or chart pattern
// { line: up|down }                                 a break of a drawn-by-rule trend line on daily bars
// { open: 5|15|30, dir: up|down }                   a break of the opening range
// { rule, tf }                                      one line of the rule language: RSI(14) < 35
// { script, tf }                                    a Brightolio Script whose alert is true on the latest bar
// { all: [..] } or { any: [..] }                    a group
const NUM = v => (v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(+v) ? +v : null);
const TF = tf => { if (!TFS.includes(tf || '1Day')) throw bad('Pick a timeframe from the list.'); return tf || '1Day'; };
export const isGroup = c => Array.isArray(c?.all) || Array.isArray(c?.any);
/** Needs price bars, which are read only for the stocks that pass everything else. */
export const isSlow = c => !!c && !isGroup(c) && !('f' in c) && !('cat' in c);
export function cleanTree(t, st = { n: 0, slow: 0 }, depth = 0) {
  if (isGroup(t)) {
    if (depth >= MAX_DEPTH) throw bad(`Groups can be ${MAX_DEPTH} deep.`);
    const k = Array.isArray(t.any) ? 'any' : 'all', list = t[k].slice(0, 60).map(c => cleanTree(c, st, depth + 1)).filter(Boolean);
    return depth && !list.length ? null : { [k]: list };
  }
  if (!t || typeof t !== 'object') return null;
  if (++st.n > MAX_CONDS) throw bad(`A scan can have ${MAX_CONDS} conditions.`);
  if ('f' in t) {
    if (!Object.hasOwn(FIELDS, String(t.f))) throw bad('A condition uses a figure that does not exist.');
    if (!['>=', '<='].includes(t.op)) throw bad('Pick at least or at most.');
    if (t.g != null) { if (!Object.hasOwn(FIELDS, String(t.g)) || t.g === t.f || FIELDS[t.g].unit !== FIELDS[t.f].unit) throw bad('Two figures can be compared only when they are measured the same way.'); return { f: t.f, op: t.op, g: t.g }; }
    const v = NUM(t.v); if (v == null || Math.abs(v) > 1e12) throw bad(`Enter a number for "${FIELDS[t.f].name}".`);
    return { f: t.f, op: t.op, v };
  }
  if ('cat' in t) {
    const c = Object.hasOwn(CATS, String(t.cat)) ? CATS[t.cat] : null; if (!c) throw bad('A condition uses a category that does not exist.');
    if (c.text) { const has = String(t.has || '').replace(/[^\w &,.()/-]/g, '').trim().slice(0, 40); if (has.length < 2) throw bad('Type part of the industry\'s name.'); return { cat: t.cat, has }; }
    const list = (Array.isArray(t.in) ? t.in : []).filter(v => c.values.includes(v)); if (!list.length) throw bad(`Pick at least one ${c.name.toLowerCase()}.`); return { cat: t.cat, in: [...new Set(list)] };
  }
  if (++st.slow > MAX_SLOW) throw bad(`A scan can have ${MAX_SLOW} conditions that read price bars (indicators, patterns, scripts).`);
  if (t.ind) {
    const x = t.ind, tf = TF(x.tf); if (x.div) return { ind: cleanCond({ tf, a: { id: 'rsi' }, div: x.div }) };
    if (!['above', 'below', 'up', 'down'].includes(x.op)) throw bad('Pick above, below or crosses.');
    const c = cleanCond({ ...x, tf, op: 'up' }), out = { tf, a: c.a, op: x.op, b: c.b }, tfb = x.tfb && x.tfb !== tf ? TF(x.tfb) : null;
    if (tfb) { if (['up', 'down'].includes(x.op)) throw bad('A cross needs both sides on the same timeframe. Use above or below to compare timeframes.'); if ('v' in out.b) throw bad('A number has no timeframe.'); out.tfb = tfb; }
    return { ind: out };
  }
  if ('candle' in t) { if (!Object.hasOwn(PATTERNS, String(t.candle))) throw bad('Pick a candlestick pattern.'); return { candle: t.candle, tf: TF(t.tf) }; }
  if ('pat' in t) { if (!Object.hasOwn(CHART_PATTERNS, String(t.pat))) throw bad('Pick a chart pattern.'); return { pat: t.pat, tf: TF(t.tf) }; }
  if ('line' in t) { if (!['up', 'down'].includes(t.line)) throw bad('Pick up or down for the trend line.'); return { line: t.line }; }
  if ('open' in t) { if (![5, 15, 30].includes(+t.open) || !['up', 'down'].includes(t.dir)) throw bad('Pick a 5, 15 or 30 minute opening range.'); return { open: +t.open, dir: t.dir }; }
  if ('rule' in t) { const r = String(t.rule || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!r) throw bad('Write a rule, for example RSI(14) < 35.'); const tf = TF(t.tf); return { rule: r, ...(tf === '1Day' ? {} : { tf }) }; }
  if ('script' in t) { const s = String(t.script || '').slice(0, 8000); if (!s.trim()) throw bad('The script is empty.'); return { script: s, tf: TF(t.tf) }; }
  throw bad('A condition could not be read.');
}
/** Any scan from a browser, a link or the database → one that holds only known lists, figures and numbers. */
export function cleanSpec(x = {}) {
  const list = Object.hasOwn(LISTS, String(x.list)) ? x.list : 'market', where = cleanTree(isGroup(x.where) ? x.where : { all: [] });
  const symbols = list === 'custom' ? [...new Set((Array.isArray(x.symbols) ? x.symbols : String(x.symbols || '').split(/[\s,]+/)).map(s => String(s).trim().toUpperCase()).filter(s => /^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{3,4})?$/.test(s)))].slice(0, 60) : undefined;
  if (list === 'custom' && !symbols.length) throw bad('Type at least one symbol.');
  const used = [...new Set(conds(where).flatMap(c => [c.f, c.g]).filter(Boolean))], sf = Object.hasOwn(FIELDS, String(x.sort?.f)) ? x.sort.f : used[0] || 'change';
  const cols = [...new Set((Array.isArray(x.cols) ? x.cols : []).filter(c => Object.hasOwn(FIELDS, String(c)) || Object.hasOwn(CATS, String(c)) || Object.hasOwn(EXTRA, String(c))))].slice(0, 16);
  return { list, ...(symbols ? { symbols } : {}), where, sort: { f: sf, dir: x.sort?.dir === 'up' ? 'up' : 'down' }, cols: cols.length ? cols : defaultCols(where, sf) };
}
export const defaultCols = (where, sf) => [...new Set(['price', 'change', 'relVol', 'dollars', ...conds(where).flatMap(c => [c.f, c.g]).filter(Boolean), sf, 'sector'])].filter(Boolean).slice(0, 12);
export const conds = t => (isGroup(t) ? (t.all || t.any).flatMap(conds) : t ? [t] : []);
export const isWhole = s => WHOLE.includes(s.list);

/** true, false, or null when it can't be told: a figure that is missing never counts as met. */
export function test(c, row) {
  if ('f' in c) { const x = row[c.f], y = c.g ? row[c.g] : c.v; return x == null || y == null ? null : c.op === '>=' ? x >= y : x <= y; }
  if ('cat' in c) { const x = row[c.cat]; return x == null ? null : c.has ? String(x).toLowerCase().includes(c.has.toLowerCase()) : c.in.includes(x); }
  return undefined; // needs price bars
}
/** The whole tree: true, false, or undefined while a condition on price bars is still open. slow(c) answers those, once read. */
export function meets(t, row, slow = () => undefined) {
  if (!isGroup(t)) { const r = isSlow(t) ? slow(t) : test(t, row); return r === undefined ? undefined : r === true; }
  const any = !!t.any, list = t.any || t.all; if (!list.length) return true; let open = false;
  for (const c of list) { const r = meets(c, row, slow); if (r === any) return any; if (r === undefined) open = true; }
  return open ? undefined : !any;
}
export function sorted(rows, { f, dir }) { const k = dir === 'up' ? 1 : -1; return rows.sort((a, b) => (a[f] == null) - (b[f] == null) || (a[f] - b[f]) * k || (a.s < b.s ? -1 : 1)); }

// ---------- plain words ----------
const side = s => (s.price ? 'the price' : 'v' in s ? trim(s.v, 4) : `${(byId(s.id)?.name || s.id).replace(/\s*\(.*\)$/, '')}${s.params?.length ? `(${s.params.length})` : ''}`);
const tfName = tf => (tf === '1Day' ? 'daily' : tf === '1Week' ? 'weekly' : tfInfo(tf)?.label || tf) + ' bars';
const YN = { newHigh: ['A new 52-week high today', 'No new 52-week high today'], newLow: ['A new 52-week low today', 'No new 52-week low today'] };
export function condText(c) {
  if ('f' in c) {
    const n = FIELDS[c.f].name; if (YN[c.f] && !c.g) return YN[c.f][(c.op === '>=') === (c.v >= 1) ? 0 : 1];
    return `${n} ${c.op === '>=' ? 'at least' : 'at most'} ${c.g ? `its "${FIELDS[c.g].name}"` : show(c.f, c.v)}`;
  }
  if ('cat' in c) return c.has ? `Industry contains "${c.has}"` : `${CATS[c.cat].name}: ${c.in.map(v => CATS[c.cat].words?.[v] || v).join(' or ')}`;
  if (c.ind) { const x = c.ind; if (x.div) return `${x.div === 'bull' ? 'Bullish' : 'Bearish'} RSI divergence on ${tfName(x.tf)}`; const s = side(x.a); return `${s[0].toUpperCase() + s.slice(1)} ${{ above: 'is above', below: 'is below', up: 'crosses above', down: 'crosses below' }[x.op]} ${side(x.b)}${x.tfb ? ` (${tfName(x.tf)} against ${tfName(x.tfb)})` : ` on ${tfName(x.tf)}`}`; }
  if (c.candle) return `${PATTERNS[c.candle]} on the last of the ${tfName(c.tf)}`;
  if (c.pat) return `Looks like a ${CHART_PATTERNS[c.pat].toLowerCase()} on ${tfName(c.tf)}`;
  if (c.line) return c.line === 'up' ? 'Closed above a falling trend line' : 'Closed below a rising trend line';
  if (c.open) return `${c.dir === 'up' ? 'Above the high' : 'Below the low'} of the first ${c.open} minutes`;
  if (c.rule) return c.rule + (c.tf ? ` on ${tfName(c.tf)}` : '');
  return `A script's alert on ${tfName(c.tf)}`;
}
export function treeText(t, top = true) {
  if (!isGroup(t)) return condText(t); const list = (t.any || t.all).map(c => treeText(c, false)); if (!list.length) return 'Everything in the list';
  const s = list.join(t.any ? ' OR ' : ' AND '); return top || list.length < 2 ? s : `(${s})`;
}

// ---------- ready-made scans ----------
// make(k, liq) → the scan's conditions. k: the chosen settings. liq: the least traded a day in $M that is still easy to
// trade on this price feed (a feed of one exchange sees only part of the volume).
const f = (id, op, v) => ({ f: id, op, v }), LIQ = l => f('dollars', '>=', l);
const VOL = [['0', 'Any volume'], ['1.5', '1.5× or more'], ['2', '2× or more'], ['3', '3× or more']];
const TREND = [['any', 'Any trend'], ['up', 'Only in an uptrend'], ['down', 'Only in a downtrend']];
const trendOf = k => (k === 'up' ? [f('sma200', '>=', 0), f('trend', '>=', 0)] : k === 'down' ? [f('sma200', '<=', 0), f('trend', '<=', 0)] : []);
export const PRESETS = {
  unusual: { id: 'S-04', name: 'Unusual volume', group: 'Volume and price', about: 'Trading well above the usual volume for this time of day.', note: 'Heavy volume shows strong interest, not its direction: it comes with falls as often as with rises.',
    knobs: { x: ['Relative volume', [['2', '2×'], ['3', '3×'], ['5', '5×']]] }, sort: ['relVol'], cols: ['price', 'change', 'relVol', 'volume', 'avgVol', 'dollars', 'sector'], make: (k, l) => [f('relVol', '>=', +k.x), LIQ(l), f('price', '>=', 1)] },
  gap: { id: 'S-06', name: 'Gaps', group: 'Volume and price', about: 'Opened well above or below the last close. From 4:00 AM New York time it uses the trades before the open.', note: 'A gap can fill within minutes. Trades before the open are thin, so prices jump.',
    knobs: { dir: ['Direction', [['up', 'Up'], ['down', 'Down']]], size: ['At least', [['2', '2%'], ['4', '4%'], ['10', '10%']]], fill: ['Filling', [['any', 'Any'], ['no', 'Still open (under half filled)'], ['yes', 'Filling (half or more)']]] }, sort: ['gap'], cols: ['price', 'gap', 'gapUsd', 'gapFilled', 'change', 'preVol', 'relVol', 'dollars', 'sector'],
    make: (k, l) => [k.dir === 'down' ? f('gap', '<=', -k.size) : f('gap', '>=', +k.size), LIQ(l), f('price', '>=', 1), ...(k.fill === 'no' ? [f('gapFilled', '<=', 50)] : k.fill === 'yes' ? [f('gapFilled', '>=', 50)] : [])], dir: k => (k.dir === 'down' ? 'up' : 'down') },
  breakout: { id: 'S-09', name: 'Breakouts', group: 'Volume and price', about: 'Above a recent high, a tight range, a trend line or the opening range, with the volume to back it.', note: 'Many breakouts fail and fall back. A stop under the level limits the loss.',
    knobs: { what: ['Breaks', [['high20', '20-day high'], ['high10', '10-day high'], ['high50', '50-day high'], ['high100', '100-day high'], ['tight', 'Tight 20-day range'], ['line', 'Falling trend line'], ['o5', 'First 5 minutes'], ['o15', 'First 15 minutes'], ['o30', 'First 30 minutes']]], vol: ['Confirmed by volume', [VOL[1], VOL[0], VOL[2], VOL[3]]] }, sort: ['relVol'], cols: ['price', 'change', 'relVol', 'high20', 'width20', 'offHigh', 'dollars', 'sector'],
    make: (k, l) => [...(k.what === 'tight' ? [f('high20', '>=', 0), f('width20', '<=', 12)] : k.what === 'line' ? [{ line: 'up' }] : /^o/.test(k.what) ? [f('change', '>=', 0), { open: +k.what.slice(1), dir: 'up' }] : [f(k.what, '>=', 0)]), ...(+k.vol ? [f('relVol', '>=', +k.vol)] : []), LIQ(l), f('price', '>=', 1)] },
  newhigh: { id: 'S-18', name: 'New 52-week highs', group: 'Volume and price', about: 'Traded above every price of the past year today.', note: 'Stocks at a high can keep rising or turn back.', knobs: {}, sort: ['relVol'], cols: ['price', 'change', 'offHigh', 'relVol', 'dollars', 'sector', 'marketCap'], make: (k, l) => [f('newHigh', '>=', 1), LIQ(l), f('price', '>=', 1)] },
  newlow: { id: 'S-18', name: 'New 52-week lows', group: 'Volume and price', about: 'Traded below every price of the past year today.', note: 'A stock at a low is often there for a reason, and can go lower.', knobs: {}, sort: ['relVol'], cols: ['price', 'change', 'offLow', 'relVol', 'dollars', 'sector', 'marketCap'], make: (k, l) => [f('newLow', '>=', 1), LIQ(l), f('price', '>=', 1)] },
  high52: { id: 'S-18', name: 'Near the 52-week high', group: 'Volume and price', about: 'Within a few percent of the highest price of the past year.', note: 'Being near a high is not a promise of more.', knobs: { near: ['Within', [['2', '2%'], ['5', '5%'], ['10', '10%']]] }, sort: ['offHigh'], cols: ['price', 'change', 'offHigh', 'relVol', 'change3m', 'dollars', 'sector'], make: (k, l) => [f('offHigh', '>=', -k.near), LIQ(l), f('price', '>=', 5)] },
  oversold: { id: 'S-10', name: 'Oversold and overbought', group: 'Technical', about: 'RSI, Stochastic or Williams %R at an extreme, with a trend filter: for example only dips in uptrends.', note: 'Oversold can become more oversold. An extreme reading is not a turning point.',
    knobs: { side: ['Look for', [['low', 'Oversold'], ['high', 'Overbought']]], by: ['Measured by', [['rsi', 'RSI (14)'], ['stoch', 'Stochastic'], ['willr', 'Williams %R'], ['all', 'All three']]], trend: ['Trend', TREND] }, sort: ['rsi'], cols: ['price', 'change', 'rsi', 'stoch', 'willr', 'sma200', 'relVol', 'sector'], dir: k => (k.side === 'high' ? 'down' : 'up'),
    make: (k, l) => { const L = { rsi: [30, 70], stoch: [20, 80], willr: [-80, -20] }, hi = k.side === 'high'; return [...(k.by === 'all' ? Object.keys(L) : [k.by]).map(b => f(b, hi ? '>=' : '<=', L[b][hi ? 1 : 0])), ...trendOf(k.trend), LIQ(l), f('price', '>=', 5)]; } },
  volatile: { id: 'S-11', name: 'High volatility', group: 'Technical', about: 'The biggest usual daily moves, by average true range.', note: 'Big swings go both ways. Size positions for the swing, not for the hope.', knobs: { atr: ['A usual day is at least', [['4', '4%'], ['6', '6%'], ['10', '10%']]] }, sort: ['atrPct'], cols: ['price', 'change', 'atrPct', 'range', 'hv20', 'iv', 'ivRank', 'relVol', 'sector'], make: (k, l) => [f('atrPct', '>=', +k.atr), LIQ(l), f('price', '>=', 1)] },
  momentum: { id: 'S-15', name: 'Momentum', group: 'Technical', about: 'Up strongly over 3 months, above its 50-day average, which is above its 200-day.', note: 'Momentum can reverse quickly, often after the strongest runs.', knobs: { up: ['Up over 3 months at least', [['10', '10%'], ['20', '20%'], ['40', '40%']]] }, sort: ['change3m'], cols: ['price', 'change', 'change1m', 'change3m', 'sma50', 'offHigh', 'dollars', 'sector'], make: (k, l) => [f('change3m', '>=', +k.up), f('sma50', '>=', 0), f('trend', '>=', 0), LIQ(l), f('price', '>=', 5)] },
  technical: { id: 'S-15', name: 'Signals and patterns', group: 'Technical', about: 'A crossing, a divergence or a chart shape on finished daily bars.', note: 'A pattern match says what the bars look like. It is not a prediction.',
    knobs: { what: ['Signal', [['golden', '50-day average crosses above the 200-day'], ['death', '50-day average crosses below the 200-day'], ['macdup', 'MACD crosses above its signal'], ['macddown', 'MACD crosses below its signal'], ['bull', 'Bullish RSI divergence'], ['bear', 'Bearish RSI divergence'], ...Object.entries(CHART_PATTERNS)]], trend: ['Trend', TREND] }, sort: ['dollars'], cols: ['price', 'change', 'rsi', 'sma50', 'sma200', 'relVol', 'dollars', 'sector'],
    make: (k, l) => { const ma = n => ({ id: 'sma', params: { length: n } }), x = { golden: { ind: { tf: '1Day', a: ma(50), op: 'up', b: ma(200) } }, death: { ind: { tf: '1Day', a: ma(50), op: 'down', b: ma(200) } }, macdup: { ind: { tf: '1Day', a: { id: 'macd', line: 0 }, op: 'up', b: { id: 'macd', line: 1 } } }, macddown: { ind: { tf: '1Day', a: { id: 'macd', line: 0 }, op: 'down', b: { id: 'macd', line: 1 } } }, bull: { ind: { tf: '1Day', div: 'bull' } }, bear: { ind: { tf: '1Day', div: 'bear' } } }[k.what] || { pat: k.what, tf: '1Day' };
      return [...(k.what === 'golden' || k.what === 'death' ? [f('trend', '>=', -1), f('trend', '<=', 1)] : []), x, ...trendOf(k.trend), LIQ(l), f('price', '>=', 5)]; } },
  penny: { id: 'S-12', name: 'Penny stocks', group: 'Company', about: 'Stocks under $5, with how much trades and how wide the spread is.', risk: 'Low-priced stocks carry extra risk. Prices jump on little news, spreads are wide, some are hard to sell, and some are targets of pump-and-dump schemes. Try the practice account first.', note: 'Over-the-counter (OTC) stocks are left out: they are not in this price feed.',
    knobs: { max: ['Price under', [['5', '$5'], ['2', '$2'], ['1', '$1']]], liq: ['Trading', [['1', 'Easier to trade'], ['0.1', 'Also thinly traded']]], ex: ['Exchange', [['any', 'Any'], ['NASDAQ', 'Nasdaq'], ['NYSE', 'NYSE'], ['AMEX', 'NYSE American']]], spread: ['Spread', [['any', 'Any'], ['1', 'Under 1%'], ['3', 'Under 3%']]] }, sort: ['dollars'], cols: ['price', 'change', 'relVol', 'dollars', 'spread', 'atrPct', 'marketCap', 'exchange'],
    make: (k, l) => [f('price', '<=', +k.max), LIQ(+(l * k.liq).toFixed(4)), { cat: 'kind', in: ['stock'] }, ...(k.ex !== 'any' ? [{ cat: 'exchange', in: [k.ex] }] : []), ...(k.spread !== 'any' ? [f('spread', '<=', +k.spread)] : [])] },
  dividend: { id: 'S-13', name: 'Dividends', group: 'Company', about: 'Yield, payout, growth and the next ex-dividend date.', note: 'A company can cut its dividend at any time. A very high yield is often a warning sign.',
    knobs: { y: ['Yield at least', [['2', '2%'], ['3', '3%'], ['5', '5%']]], pay: ['Payout ratio', [['80', 'Under 80%'], ['60', 'Under 60%'], ['any', 'Any']]], yrs: ['Raised for', [['0', 'Any number of years'], ['3', '3 years or more'], ['5', '5 years or more'], ['9', '9 years or more']]] }, sort: ['yield'], cols: ['price', 'yield', 'payout', 'divGrowth', 'divYears', 'exDays', 'freq', 'marketCap', 'sector'],
    make: (k, l) => [f('yield', '>=', +k.y), f('yield', '<=', 15), ...(k.pay !== 'any' ? [f('payout', '<=', +k.pay)] : []), ...(+k.yrs ? [f('divYears', '>=', +k.yrs)] : []), LIQ(l)] },
  growth: { id: 'S-14', name: 'Growing companies', group: 'Company', about: 'Sales and earnings growing, with a profit, from the annual reports.', note: 'Last year\'s growth says nothing certain about this year\'s.', knobs: { g: ['Sales and earnings up at least', [['10', '10%'], ['20', '20%'], ['40', '40%']]] }, sort: ['revGrowth'], cols: ['price', 'change', 'revGrowth', 'epsGrowth', 'netMargin', 'pe', 'marketCap', 'sector', 'filed'], make: (k, l) => [f('revGrowth', '>=', +k.g), f('epsGrowth', '>=', +k.g), f('netMargin', '>=', 0), LIQ(l)] },
  value: { id: 'S-14', name: 'Low price for the earnings', group: 'Company', about: 'A low P/E and P/S, a profit and moderate debt.', note: 'A stock can be cheap because its business is shrinking.', knobs: { pe: ['P/E at most', [['15', '15'], ['10', '10'], ['20', '20']]] }, sort: ['pe'], dir: () => 'up', cols: ['price', 'pe', 'ps', 'pb', 'netMargin', 'debtEquity', 'marketCap', 'sector', 'filed'], make: (k, l) => [f('pe', '<=', +k.pe), f('pe', '>=', 1), f('ps', '<=', 3), f('debtEquity', '<=', 1.5), LIQ(l)] },
  quality: { id: 'S-14', name: 'Strong finances', group: 'Company', about: 'A high return on equity, free cash flow and little debt.', note: 'A good company can still be an expensive stock.', knobs: { roe: ['Return on equity at least', [['15', '15%'], ['25', '25%']]] }, sort: ['roe'], cols: ['price', 'roe', 'opMargin', 'fcf', 'debtEquity', 'pe', 'marketCap', 'sector', 'filed'], make: (k, l) => [f('roe', '>=', +k.roe), f('roe', '<=', 200), f('fcf', '>=', 0), f('debtEquity', '<=', 1), LIQ(l)] },
  options: { id: 'S-16', name: 'Easy-to-trade options', group: 'Options', about: 'Stocks and funds whose options trade a lot, with small spreads.', note: 'Easy to trade is not the same as a good trade. Options can lose all of their value.', knobs: { s: ['Usual spread under', [['5', '5%'], ['10', '10%'], ['3', '3%']]], v: ['Contracts today at least', [['1000', '1,000'], ['10000', '10,000'], ['100', '100']]] }, sort: ['optVol'], cols: ['price', 'change', 'optVol', 'optOi', 'optSpread', 'iv', 'ivRank'], make: k => [f('optVol', '>=', +k.v), f('optSpread', '<=', +k.s)] },
};
export const knobsOf = (id, k = {}) => Object.fromEntries(Object.entries(PRESETS[id].knobs).map(([key, [, opts]]) => [key, opts.some(o => o[0] === String(k[key])) ? String(k[key]) : opts[0][0]]));
export function presetSpec(id, k = {}, liq = 5) {
  const P = Object.hasOwn(PRESETS, id) ? PRESETS[id] : null; if (!P) throw bad('That scan does not exist.');
  const set = knobsOf(id, k); return cleanSpec({ list: 'market', where: { all: P.make(set, liq) }, sort: { f: P.sort[0], dir: P.dir ? P.dir(set) : 'down' }, cols: P.cols });
}

// ---------- results as a file ----------
/** One CSV cell. A text that a spreadsheet could run as a formula gets a quote in front. */
export const cell = v => { let s = v == null ? '' : String(v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const colName = c => FIELDS[c]?.name || CATS[c]?.name || EXTRA[c] || c, colUnit = c => ({ '%': ' (%)', '$': ' ($)', $M: ' ($ millions)', $B: ' ($ billions)', x: ' (times)', sh: ' (shares)' }[FIELDS[c]?.unit] || '');
export const toCsv = (rows, cols, foot = []) => [['Symbol', 'Name', ...cols.map(c => colName(c) + colUnit(c)), 'Why'], ...rows.map(r => [r.s, r.name, ...cols.map(c => r[c]), (r.why || []).join('; ')]), ...foot.map(x => [x])].map(l => l.map(cell).join(',')).join('\n');

// ---------- alerts on a saved scan (S-20) ----------
export const EVENTS = { enter: 'enters the scan', leave: 'leaves the scan', both: 'enters or leaves it' }, CHANNELS = { push: 'Phone or browser notice', email: 'Email', text: 'Text message' };
const clampInt = (v, lo, hi, d) => { const n = Math.round(+v); return Number.isFinite(n) && v !== '' && v != null ? Math.min(hi, Math.max(lo, n)) : d; };
const HM = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : null);
export const cleanAlert = (x = {}) => ({ event: Object.hasOwn(EVENTS, String(x.event)) ? x.event : 'enter', via: Object.keys(CHANNELS).filter(c => (Array.isArray(x.via) ? x.via : ['push', 'email']).includes(c)), cooldown: clampInt(x.cooldown, 15, 10080, 1440), cap: clampInt(x.cap, 1, 50, 10), quietFrom: HM(x.quietFrom), quietTo: HM(x.quietTo) });
export const cleanTimes = l => [...new Set((Array.isArray(l) ? l : String(l || '').split(/[\s,]+/)).map(HM).filter(Boolean))].sort().slice(0, 6);
const mins = hm => +hm.slice(0, 2) * 60 + +hm.slice(3);
export const inQuiet = (a, m) => { if (!a.quietFrom || !a.quietTo || a.quietFrom === a.quietTo) return false; const f0 = mins(a.quietFrom), t0 = mins(a.quietTo); return f0 < t0 ? m >= f0 && m < t0 : m >= f0 || m < t0; };
/** Pure: what the scan held at its last look and holds now → who to name, and the state to keep. The first look only remembers. */
export function changes(was, now, a, t, day) {
  const first = !Array.isArray(was?.in), told = Object.fromEntries(Object.entries(was?.told || {}).filter(([, at]) => t - at < a.cooldown * 60e3)), sent = was?.day === day ? was.sent || 0 : 0;
  const isNew = first ? [] : now.filter(s => !was.in.includes(s)), gone = first ? [] : was.in.filter(s => !now.includes(s)), may = l => (sent >= a.cap ? [] : l.filter(s => !(s in told)));
  const enter = a.event !== 'leave' ? may(isNew) : [], leave = a.event !== 'enter' ? may(gone) : [];
  for (const s of [...enter, ...leave]) told[s] = t;
  return { enter, leave, fresh: isNew, held: !first && sent >= a.cap && isNew.length + gone.length > 0, state: { in: now.slice(0, 1500), told, day, sent: sent + (enter.length || leave.length ? 1 : 0), at: t } };
}
const names = l => `${l.slice(0, 6).join(', ')}${l.length > 6 ? ` and ${l.length - 6} more` : ''}`;
export const alertText = (name, c) => [c.enter.length ? `${names(c.enter)} ${c.enter.length === 1 ? 'now matches' : 'now match'} "${name}"` : '', c.leave.length ? `${names(c.leave)} no longer ${c.leave.length === 1 ? 'matches' : 'match'}${c.enter.length ? '' : ` "${name}"`}` : ''].filter(Boolean).join('. ') + '.';
