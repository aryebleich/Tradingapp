// Market Data API: stock and crypto bars/quotes/trades, snapshots, screeners, news, option
// chains (with Greeks and IV) and corporate actions. Uses the platform data key (header auth)
// or, when only Broker API keys are configured, the data sandbox with Basic auth.
import { URLS, request, paged } from './http.js';
import { gated } from '../core/gate.js';
import { brokerEnabled, brokerAuth } from './broker.js';
import { shared } from '../core/shared-cache.js';
import { isOvernight, isAtsOnly } from '../market/market-calendar.js';

export function dataSource() {
  if (process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET) return { base: URLS.data(), auth: { keys: [process.env.ALPACA_KEY_ID, process.env.ALPACA_SECRET] } };
  if (brokerEnabled()) return { base: URLS.dataSandbox(), auth: brokerAuth() };
  return null;
}
export const dataEnabled = () => !!dataSource();
const src = () => {
  const s = dataSource();
  if (!s) throw Object.assign(new Error('Market data is not configured (set ALPACA_KEY_ID / ALPACA_SECRET or Broker API keys).'), { status: 503 });
  return s;
};
// Each kind of data (stocks, options, news…) has its own gate, so one that stops answering can't hold up every page (src/core/gate.js).
const WAIT = () => +process.env.DATA_TIMEOUT_MS || 8000, kindOf = path => 'data ' + path.split('/').slice(1, 3).join('/');
const get = (path, query) => { const s = src(); return gated(kindOf(path), () => request(s.base, path, { auth: s.auth, query, timeout: WAIT() })); };
const getPaged = (path, query, key, maxPages) => { const s = src(); return gated(kindOf(path), () => paged(s.base, path, { auth: s.auth, query, timeout: Math.max(WAIT(), 12000) }, key, maxPages)); };

const feed = () => process.env.ALPACA_STOCK_FEED || 'iex';
// Overnight data (NMS 23/5, since 2026-12-06). With ALPACA_OVERNIGHT_FEED=sip (Algo Trader Plus: SIP is
// real-time overnight from 9 PM to 4 AM ET), the latest quotes, trades and snapshots in the overnight
// session come from SIP merged with the ATS feed (ALPACA_ATS_FEED, default boats; or overnight), because
// SIP has no ATS data and Alpaca has no combined feed. From 8 to 9 PM ET the exchanges are paused, so
// only the ATS feed is read. Unset (the default): every session uses ALPACA_STOCK_FEED, as before.
export function stockFeeds(t = Date.now()) {
  if (process.env.ALPACA_OVERNIGHT_FEED !== 'sip' || !isOvernight(t)) return [feed()];
  const ats = process.env.ALPACA_ATS_FEED === 'overnight' ? 'overnight' : 'boats';
  return isAtsOnly(t) ? [ats] : ['sip', ats];
}
const newest = list => list.filter(Boolean).sort((a, b) => Date.parse(b.t || 0) - Date.parse(a.t || 0))[0] || null;
// The best bid and the best ask across the feeds (with their sizes); a crossed or locked result falls
// back to the newest single quote. `feeds` names where it came from.
export function mergeQuotes(quotes, feeds) {
  const qs = quotes.filter(q => q && (q.bp > 0 || q.ap > 0));
  if (!qs.length) return null;
  const bid = qs.filter(q => q.bp > 0).sort((a, b) => b.bp - a.bp)[0], ask = qs.filter(q => q.ap > 0).sort((a, b) => a.ap - b.ap)[0];
  const top = newest(qs);
  if (bid && ask && bid.bp >= ask.ap) return { ...top, feed: feeds.join('+') };
  return { ...top, bp: bid?.bp ?? 0, bs: bid?.bs ?? 0, ap: ask?.ap ?? 0, as: ask?.as ?? 0, t: newest([bid, ask])?.t || top.t, feed: feeds.join('+') };
}
export const mergeTrades = (trades, feeds) => { const t = newest(trades); return t ? { ...t, feed: feeds.join('+') } : null; };
export const isCrypto = s => s.includes('/');
const list = symbols => (Array.isArray(symbols) ? symbols : String(symbols || '').split(',')).map(s => s.trim().toUpperCase()).filter(Boolean);
const split = syms => ({ stocks: syms.filter(s => !isCrypto(s)), crypto: syms.filter(isCrypto) });

export const TIMEFRAMES = ['1Min', '5Min', '15Min', '30Min', '1Hour', '4Hour', '1Day', '1Week', '1Month'];

// OHLCV bars for any mix of stock and crypto symbols, keyed by symbol.
export async function bars(symbols, { timeframe = '1Day', start, end, limit = 1000, adjustment = 'all', feed: from = null } = {}) { // feed: 'sip' reads the whole market's past days (free once they are 15 minutes old)
  if (!TIMEFRAMES.includes(timeframe) && !/^([1-9]|[1-5]\d)Min$|^([1-9]|1\d|2[0-3])Hour$/.test(timeframe)) throw Object.assign(new Error('Unknown timeframe'), { status: 400 });
  const { stocks, crypto } = split(list(symbols)), out = {};
  const q = { timeframe, start, end, limit: Math.min(+limit || 1000, 10000) };
  if (stocks.length) Object.assign(out, await getPaged('/v2/stocks/bars', { ...q, symbols: stocks, adjustment, feed: from === 'sip' ? 'sip' : feed() }, 'bars', 5));
  if (crypto.length) Object.assign(out, await getPaged('/v1beta3/crypto/us/bars', { ...q, symbols: crypto }, 'bars', 5));
  return out;
}

// CH-05, R-07: the same history asked by many charts and members is fetched once and kept for a few seconds (older pages, which
// end in the past, for ten minutes). Only the answer is kept, never who asked.
const keptBars = new Map();
export function barsKept(symbols, o = {}) {
  const k = [list(symbols).sort().join(','), o.timeframe || '1Day', o.start || '', o.end || '', o.limit || '', o.adjustment || ''].join('|'), t = Date.now(), ttl = o.end && Date.parse(o.end) < t - 864e5 ? 6e5 : 12e3, x = keptBars.get(k);
  if (x && t < x.until) return x.p;
  for (const [q, v] of keptBars) { if (keptBars.size < 150 && v.until > t) break; keptBars.delete(q); }
  const p = bars(symbols, o); keptBars.set(k, { p, until: t + ttl }); p.catch(() => keptBars.delete(k)); return p;
}

// Historical top-of-book quotes of one stock (bid/ask price and size, every update), oldest first.
export async function quotesRange(symbol, { start, end, limit = 20000 } = {}) {
  const per = Math.min(10000, limit);
  const q = await getPaged(`/v2/stocks/${encodeURIComponent(String(symbol).toUpperCase())}/quotes`, { start, end, limit: per, feed: feed(), sort: 'asc' }, 'quotes', Math.ceil(limit / per));
  return (q || []).slice(0, limit);
}
// Latest quote and trade per symbol.
export async function latest(symbols) {
  const { stocks, crypto } = split(list(symbols)), out = {};
  const put = (sym, k, v) => { (out[sym] ||= {})[k] = v; };
  await Promise.all([
    stocks.length && latestStocks(stocks, put),
    crypto.length && get('/v1beta3/crypto/us/latest/quotes', { symbols: crypto }).then(d => Object.entries(d.quotes || {}).forEach(([s, q]) => put(s, 'quote', q))),
    crypto.length && get('/v1beta3/crypto/us/latest/trades', { symbols: crypto }).then(d => Object.entries(d.trades || {}).forEach(([s, t]) => put(s, 'trade', t))),
  ]);
  return out;
}

// Stocks' latest quote and trade: one feed, or in the overnight session (see stockFeeds) each feed
// read and merged. A feed that fails is skipped when another one answers.
async function latestStocks(stocks, put) {
  const feeds = stockFeeds();
  if (feeds.length === 1) {
    await Promise.all([
      get('/v2/stocks/quotes/latest', { symbols: stocks, feed: feeds[0] }).then(d => Object.entries(d.quotes || {}).forEach(([s, q]) => put(s, 'quote', q))),
      get('/v2/stocks/trades/latest', { symbols: stocks, feed: feeds[0] }).then(d => Object.entries(d.trades || {}).forEach(([s, t]) => put(s, 'trade', t))),
    ]);
    return;
  }
  const each = await Promise.allSettled(feeds.map(f => Promise.all([get('/v2/stocks/quotes/latest', { symbols: stocks, feed: f }), get('/v2/stocks/trades/latest', { symbols: stocks, feed: f })])));
  const ok = each.map((r, i) => r.status === 'fulfilled' && { feed: feeds[i], quotes: r.value[0].quotes || {}, trades: r.value[1].trades || {} }).filter(Boolean);
  if (!ok.length) throw each[0].reason;
  const used = ok.map(x => x.feed);
  for (const s of stocks) {
    const q = mergeQuotes(ok.map(x => x.quotes[s]), used), t = mergeTrades(ok.map(x => x.trades[s]), used);
    if (q) put(s, 'quote', q); if (t) put(s, 'trade', t);
  }
}
// Snapshots across the overnight feeds: the newest trade and minute bar, the best bid and ask, and the
// daily bars from SIP (the exchanges' official day) when it answered.
async function snapshotStocks(stocks) {
  const feeds = stockFeeds();
  if (feeds.length === 1) return get('/v2/stocks/snapshots', { symbols: stocks, feed: feeds[0] });
  const each = await Promise.allSettled(feeds.map(f => get('/v2/stocks/snapshots', { symbols: stocks, feed: f })));
  const ok = each.map((r, i) => r.status === 'fulfilled' && { feed: feeds[i], snaps: r.value || {} }).filter(Boolean);
  if (!ok.length) throw each[0].reason;
  const used = ok.map(x => x.feed), out = {};
  for (const s of stocks) {
    const list = ok.map(x => x.snaps[s]).filter(Boolean); if (!list.length) continue;
    const base = list[0]; // SIP first when it answered (feeds are listed SIP first)
    out[s] = { ...base, latestTrade: mergeTrades(list.map(x => x.latestTrade), used), latestQuote: mergeQuotes(list.map(x => x.latestQuote), used) || base.latestQuote, minuteBar: newest(list.map(x => x.minuteBar)) || base.minuteBar, feed: used.join('+') };
  }
  return out;
}

// Snapshot = latest trade + quote + minute bar + daily bar + previous daily bar.
export async function snapshots(symbols) {
  const { stocks, crypto } = split(list(symbols)), out = {};
  if (stocks.length) Object.assign(out, await snapshotStocks(stocks));
  if (crypto.length) Object.assign(out, (await get('/v1beta3/crypto/us/snapshots', { symbols: crypto })).snapshots || {});
  for (const s of Object.values(out)) {
    const last = s?.latestTrade?.p ?? s?.dailyBar?.c, prev = s?.prevDailyBar?.c;
    if (s && last != null && prev) { s.change = last - prev; s.changePct = (last / prev - 1) * 100; s.price = last; }
  }
  return out;
}

// The screeners and the news are the same for everyone: shared for 60 seconds, and the last answer is
// given at once for 10 more minutes while one refresh runs (src/core/shared-cache.js, PERFORMANCE.md).
const SHARED_TTL = 60e3, SHARED_STALE = 600e3;
export const mostActives = (by = 'volume', top = 20) => { const q = { by: by === 'trades' ? 'trades' : 'volume', top: Math.min(+top || 20, 100) }; return shared(`alpaca:ma:${q.by}:${q.top}`, SHARED_TTL, SHARED_STALE, () => get('/v1beta1/screener/stocks/most-actives', q)); };
export const movers = (market = 'stocks', top = 10) => { const m = market === 'crypto' ? 'crypto' : 'stocks', t = Math.min(+top || 10, 50); return shared(`alpaca:mv:${m}:${t}`, SHARED_TTL, SHARED_STALE, () => get(`/v1beta1/screener/${m}/movers`, { top: t })); };

export async function news({ symbols, limit = 20, start, end } = {}) {
  const q = { symbols: list(symbols), limit: Math.min(+limit || 20, 50), start, end, sort: 'desc', include_content: false };
  const load = async () => (await get('/v1beta1/news', q)).news || [];
  // The latest news is shared (see SHARED_TTL); a search with dates goes to Alpaca each time.
  return start || end ? load() : shared(`alpaca:news:${q.symbols || ''}:${q.limit}`, SHARED_TTL, SHARED_STALE, load);
}

// Time and sales (TAPE-01): the latest trades of one symbol, newest first, from the last four days (so a
// weekend or a holiday still shows the last session). Stocks come from the configured feed (IEX on the free
// plan: only that exchange's trades, which the page says); crypto from Alpaca's US crypto venues.
export async function tape(symbol, { limit = 100 } = {}) {
  const sym = String(symbol).toUpperCase(), n = Math.max(1, Math.min(500, +limit || 100));
  const start = new Date(Date.now() - 4 * 86400e3).toISOString();
  if (isCrypto(sym)) {
    const d = await get('/v1beta3/crypto/us/trades', { symbols: sym, limit: n, sort: 'desc', start });
    return { symbol: sym, feed: 'crypto', trades: (d.trades?.[sym] || []).map(t => ({ t: t.t, price: +t.p, size: +t.s, side: t.tks === 'B' ? 'buy' : t.tks === 'S' ? 'sell' : null })) };
  }
  const f = feed();
  const d = await get(`/v2/stocks/${encodeURIComponent(sym)}/trades`, { limit: n, sort: 'desc', start, feed: f });
  return { symbol: sym, feed: f, trades: (d.trades || []).map(t => ({ t: t.t, price: +t.p, size: +t.s, x: t.x || null, c: t.c || [] })) };
}

// Level II for crypto: the latest order book (bids and asks with sizes). US stock depth is not part
// of Alpaca's data, so stocks show the best bid and ask only.
export async function orderbook(symbol) {
  const d = await get('/v1beta3/crypto/us/latest/orderbooks', { symbols: symbol });
  const b = d.orderbooks?.[symbol];
  return b ? { symbol, at: b.t, bids: (b.b || []).slice(0, 25).map(x => ({ price: x.p, size: x.s })), asks: (b.a || []).slice(0, 25).map(x => ({ price: x.p, size: x.s })) } : { symbol, bids: [], asks: [] };
}

// Option chain for an underlying: one row per contract with quote, Greeks and implied volatility.
const contractRows = snaps => Object.entries(snaps || {}).map(([symbol, s]) => {
  const p = parseOcc(symbol);
  return p && { symbol, ...p, bid: s.latestQuote?.bp, ask: s.latestQuote?.ap, last: s.latestTrade?.p, iv: s.impliedVolatility, greeks: s.greeks || null, volume: s.dailyBar?.v, openInterest: s.openInterest };
}).filter(Boolean);
/** Prices of up to 200 contracts by symbol. */
export async function optionSnapshots(symbols) {
  const out = [];
  for (let i = 0; i < Math.min(200, symbols.length); i += 100) out.push(...contractRows((await get('/v1beta1/options/snapshots', { symbols: symbols.slice(i, i + 100), feed: process.env.ALPACA_OPTIONS_FEED || 'indicative', limit: 100 })).snapshots));
  return out;
}
export async function optionChain(underlying, { expiration, type, strikeMin, strikeMax, days = 75 } = {}) {
  const q = { feed: process.env.ALPACA_OPTIONS_FEED || 'indicative', limit: 1000, type, strike_price_gte: strikeMin, strike_price_lte: strikeMax };
  if (expiration) q.expiration_date = expiration;
  else { q.expiration_date_gte = new Date().toISOString().slice(0, 10); q.expiration_date_lte = new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10); }
  const snaps = await getPaged(`/v1beta1/options/snapshots/${encodeURIComponent(String(underlying).toUpperCase())}`, q, 'snapshots', 5);
  const rows = contractRows(snaps);
  rows.sort((a, b) => a.expiration.localeCompare(b.expiration) || a.strike - b.strike || a.type.localeCompare(b.type));
  return { underlying: String(underlying).toUpperCase(), expirations: [...new Set(rows.map(r => r.expiration))], contracts: rows };
}

// OCC symbol: ROOT + YYMMDD + C/P + strike*1000 (8 digits).
export function parseOcc(sym) {
  const m = /^([A-Z]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(sym);
  if (!m) return null;
  return { root: m[1], expiration: `20${m[2]}-${m[3]}-${m[4]}`, type: m[5] === 'C' ? 'call' : 'put', strike: +m[6] / 1000 };
}

// Every cash dividend in a date range, market-wide (no symbol list), following the pages (FEAT-01).
export const allCashDividends = ({ start, end, maxPages = 30 } = {}) =>
  getPaged('/v1/corporate-actions', { types: 'cash_dividend', start, end, limit: 1000 }, 'corporate_actions', maxPages).then(d => (Array.isArray(d) ? [] : d.cash_dividends || []));
export const corporateActions = ({ symbols, types, start, end, limit = 100 } = {}) =>
  get('/v1/corporate-actions', { symbols: list(symbols), types, start, end, limit: Math.min(+limit || 100, 1000) }).then(d => d.corporate_actions || {});

// ---------- bonds and Treasuries (Fixed Income Data API, beta), by ISIN ----------
const isins = v => list(v).filter(x => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(x)).slice(0, 50);
export async function fixedIncome(ids) {
  const want = isins(ids);
  if (!want.length) throw Object.assign(new Error('Enter one or more ISINs, e.g. US912797KJ59'), { status: 400 });
  const [p, q] = await Promise.all([get('/v1beta1/fixed_income/latest/prices', { isins: want }).catch(() => ({})), get('/v1beta1/fixed_income/latest/quotes', { isins: want }).catch(() => ({}))]);
  return want.map(isin => ({ isin, price: p.prices?.[isin] || null, quote: q.quotes?.[isin] || null }));
}

// ---------- crypto from several liquidity sources (v1beta3) ----------
// us: Alpaca US · us-1: Kraken US · eu-1: Kraken EU
export const CRYPTO_LOCATIONS = { us: 'Alpaca US', 'us-1': 'Kraken US', 'eu-1': 'Kraken EU' };
export async function cryptoQuotes(symbols, locations = Object.keys(CRYPTO_LOCATIONS)) {
  const syms = list(symbols).filter(isCrypto).slice(0, 20);
  if (!syms.length) throw Object.assign(new Error('Enter crypto pairs such as BTC/USD'), { status: 400 });
  const out = {};
  await Promise.all(locations.filter(l => CRYPTO_LOCATIONS[l]).map(async l => {
    const d = await get(`/v1beta3/crypto/${l}/latest/quotes`, { symbols: syms }).catch(() => ({}));
    for (const [s, q] of Object.entries(d.quotes || {})) (out[s] ||= {})[l] = q;
  }));
  return syms.map(s => ({ symbol: s, venues: Object.entries(out[s] || {}).map(([loc, q]) => ({ location: loc, name: CRYPTO_LOCATIONS[loc], bid: q.bp, ask: q.ap, bidSize: q.bs, askSize: q.as, at: q.t })) }));
}
