// Market overview (works with any data source, not only Alpaca): the session, indexes, sectors
// and crypto with the day's change, the user's own watchlist, and for every price where it came
// from and whether it is real-time, delayed or the last close.
import express from 'express';
import { requireUser } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { validSymbol } from '../trading/brokers.js';
import * as DS from './datasources.js';
import { session } from '../trading/desk.js';
import { shared, sharedSoon } from '../core/shared-cache.js';
import { toolFor } from '../admin/brokertools.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const INDEXES = [['SPY', 'S&P 500'], ['QQQ', 'Nasdaq-100'], ['DIA', 'Dow 30'], ['IWM', 'Small caps'], ['TLT', 'Long bonds'], ['GLD', 'Gold']];
export const SECTORS = [['XLK', 'Technology'], ['XLC', 'Communication'], ['XLY', 'Consumer discretionary'], ['XLP', 'Consumer staples'], ['XLV', 'Health care'], ['XLF', 'Financials'], ['XLI', 'Industrials'], ['XLE', 'Energy'], ['XLB', 'Materials'], ['XLU', 'Utilities'], ['XLRE', 'Real estate']];
export const CRYPTO = [['BTC/USD', 'Bitcoin'], ['ETH/USD', 'Ether']];
// UX-03 (registry M-11, M-08, M-12): world markets, rates and the dollar, and commodities, through funds that follow
// each one. Index levels and futures prices are licensed (OWN-06), so the funds stand in and are named as funds.
export const WORLD = [
  ['World markets', [['EFA', 'Developed markets outside the US'], ['EEM', 'Emerging markets'], ['EWJ', 'Japan'], ['EWG', 'Germany'], ['EWU', 'United Kingdom'], ['FXI', 'China (large companies)'], ['INDA', 'India'], ['EWC', 'Canada']]],
  ['Rates and the dollar', [['SHY', 'Treasuries, 1 to 3 years'], ['IEF', 'Treasuries, 7 to 10 years'], ['UUP', 'US dollar against major currencies']]],
  ['Commodities', [['SLV', 'Silver'], ['USO', 'Crude oil (futures fund)'], ['UNG', 'Natural gas (futures fund)'], ['CPER', 'Copper (futures fund)'], ['DBA', 'Farm goods (futures fund)']]],
];
export const WORLD_NOTE = 'Each line is a fund that follows that market, standing in for the index or the commodity price, which are licensed. Futures funds (oil, gas, copper, farm goods) can drift from the price of the commodity itself over time. Long bonds (TLT) and gold (GLD) are in the tiles at the top. Information, not advice.';
const day = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// One symbol: live price, previous close, change, source and freshness. Shared by everyone
// (src/core/shared-cache.js): one fetch per symbol at a time, kept 30 seconds, and for 2 minutes more the
// last row is shown at once while one refresh runs, so an expiry never makes everyone wait.
// FREEZE-03: a source that hangs or is down gives the last good row with its time (up to 30 minutes old), never a long
// wait and never an empty row over a good one.
const none = new Map(); // symbol -> no price until (so a symbol without one isn't asked for on every request)
export async function row(symbol, userId, { wait = 4000 } = {}) {
  if (none.get(symbol) > Date.now()) return { symbol, error: 'No data' };
  try {
    const r = await sharedSoon(`overview:${symbol}`, 30e3, 120e3, async () => { const x = await fetchRow(symbol, userId); if (x.price == null && !x.error) throw Object.assign(new Error('No data'), { status: 503, empty: true }); return x; }, { wait });
    return r.late ? { ...r.v, late: true, freshness: { level: 'unknown', label: DS.FRESH_LABELS.unknown } } : r.v;
  } catch (e) { if (e.empty) { if (none.size > 2000) none.clear(); none.set(symbol, Date.now() + 15e3); } return { symbol, error: 'No data' }; }
}
async function fetchRow(symbol, userId) {
  const sess = session(), crypto = symbol.includes('/');
  let q = null, b = null;
  try { [q, b] = await Promise.all([DS.quote(symbol, userId).catch(e => (e.status === 404 ? { missing: true } : null)), DS.bars(symbol, day(Date.now() - 14 * 864e5), userId).catch(() => null)]); } catch {}
  if (q?.missing) return { symbol, error: 'Unknown symbol' };
  const closes = b?.closes || [], dates = b?.dates || [], today = day(Date.now());
  // The previous close: yesterday's bar when today's is already in the history.
  const prevClose = closes.length ? (dates.at(-1) === today && closes.length > 1 ? closes.at(-2) : closes.at(-1)) : null;
  const price = q?.price ?? closes.at(-1) ?? null;
  const fresh = q?.source ? DS.freshness(q.source, sess.open || crypto) : { level: 'close', label: 'Previous close' };
  const r = { symbol, price, prevClose, change: price && prevClose ? price - prevClose : null, changePct: price && prevClose ? (price / prevClose - 1) * 100 : null,
    source: q?.source ? DS.PROVIDERS[q.source]?.name || q.source : b?.source ? DS.PROVIDERS[b.source]?.name || b.source : null, freshness: fresh, at: Date.now() };
  return r;
}
export async function rows(symbols, userId) {
  // One wait for the whole list, not one for every six symbols.
  const out = [], end = Date.now() + 4000;
  for (let i = 0; i < symbols.length; i += 6) out.push(...await Promise.all(symbols.slice(i, i + 6).map(s => row(s, userId, { wait: Math.max(50, end - Date.now()) }).catch(() => ({ symbol: s, error: 'No data' })))));
  return out;
}
const named = (list, data) => list.map(([s, name]) => ({ name, ...(data.find(d => d.symbol === s) || { symbol: s }) }));

// Symbols by today's move, biggest gain first; without a move they come last. One request with Alpaca's data; other sources
// answer symbol by symbol.
export async function rank(symbols, userId) {
  const D = await import('../alpaca/data.js'), snaps = D.dataEnabled() ? await D.snapshots(symbols).catch(() => null) : null;
  const move = new Map(snaps ? symbols.map(s => [s, snaps[s]?.changePct]) : (await rows(symbols, userId)).map(r => [r.symbol, r.changePct]));
  if (![...move.values()].some(Number.isFinite)) throw Object.assign(new Error('No moves yet'), { status: 503 });
  return symbols.slice().sort((a, b) => (move.get(b) ?? -1e9) - (move.get(a) ?? -1e9));
}
export const overviewRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => {
    const watch = await getSetting(req.user.id, 'marketWatch', ['AAPL', 'MSFT', 'NVDA']) || [];
    const syms = [...new Set([...INDEXES, ...SECTORS, ...CRYPTO].map(x => x[0]).concat(watch))];
    const data = await rows(syms, req.user.id);
    const sectors = named(SECTORS, data).sort((a, b) => (b.changePct ?? -1e9) - (a.changePct ?? -1e9));
    res.json({ session: session(), indexes: named(INDEXES, data), sectors, crypto: named(CRYPTO, data), watch: watch.map(s => data.find(d => d.symbol === s) || { symbol: s }),
      labels: { realtime: 'Real-time: prices as they trade', 'realtime-iex': 'Real-time from the IEX exchange only (a small share of trading)', delayed: 'Up to about 15 minutes late', close: 'The previous day\'s closing price', closed: 'The market is closed: the last price before the close' } });
  });
  // World markets, rates and commodities (UX-03): the same rows as the tiles, by group.
  r.get('/world', async (req, res) => {
    const data = await rows([...new Set(WORLD.flatMap(([, l]) => l.map(x => x[0])))], req.user.id);
    res.json({ groups: WORLD.map(([name, list]) => ({ name, funds: named(list, data) })), note: WORLD_NOTE });
  });
  // Leveraged ETFs (src/trading/leveraged.js, LETF-01): grouped, one row per symbol, each price with its source and time.
  r.get('/leveraged', async (req, res) => {
    const L = await import('../trading/leveraged.js');
    if (!toolFor('moreLetfs', req.user)) return res.json({ groups: L.grouped(await rows(L.symbols(), req.user.id)), risk: L.RISK_NOTE_INDEX });
    // LETF-02: the order of all funds by today's move, from one request for everyone; prices only for the first page. The
    // page asks /quotes for the others as they are opened.
    const all = L.symbols(L.ALL), order = await shared('overview:letf-order', 60e3, 240e3, () => rank(all, req.user.id)).catch(() => all);
    res.json({ groups: L.grouped(await rows(order.slice(0, L.PAGE), req.user.id), L.ALL), risk: L.RISK_NOTE, order, page: L.PAGE });
  });
  r.get('/quotes', async (req, res) => {
    const syms = [...new Set(String(req.query.symbols || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean))].slice(0, 30);
    res.json(await rows(syms, req.user.id));
  });
  r.put('/watch', async (req, res) => {
    const list = [...new Set((Array.isArray(req.body?.symbols) ? req.body.symbols : String(req.body?.symbols || '').split(/[\s,]+/)).map(s => String(s).trim().toUpperCase()).filter(Boolean))];
    if (list.length > 30) throw bad('Up to 30 symbols');
    const wrong = list.find(s => !validSymbol(s) && !/^[A-Z0-9]{2,10}\/[A-Z]{3,4}$/.test(s));
    if (wrong) throw bad(`"${wrong}" is not a valid symbol`);
    await setSetting(req.user.id, 'marketWatch', list);
    res.json({ symbols: list });
  });
  return r;
})();
