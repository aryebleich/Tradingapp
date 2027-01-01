// Market data + broker adapters: Alpaca (paper/live) and the built-in paper simulator.
import { shortBy } from './ordererrors.js';
import { cleanWhy } from './why.js';
import { credRow } from '../core/memo.js';
import * as DS from '../market/datasources.js';
import { gated } from '../core/gate.js';
import { recordCommission } from '../billing/revenue.js';
import { one, all, run, now, tx } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { decrypt } from '../core/crypto.js';
import { rng } from './engine.js';
import { tradingForAccount, requireTradingFor, isExtraAlpaca } from '../alpaca/connections.js';
import { EXT_IDS, withExt } from '../ext/brokers.js';
import { checkOrder, logOrder } from './risk.js';
import { countAuto } from './autosafe.js';
import { breaker, chaos, isOutage, shedding } from '../core/reliability.js';
import { enqueue, AUTOMATED } from './orderqueue.js';
import { quoteAt, auditAppend, improvementBps, routePlan } from './execution.js';
import crypto from 'node:crypto';
import { needConfirmed } from '../core/email-confirm.js';
import { holdingsChanged } from './holdings-changed.js';
import { isSnap, gateOrder, review as snapReview, send as snapSend } from '../ext/snaptrade.js';
import { tradingSession } from '../market/market-calendar.js';

// Every account a user can trade: the paper simulator, Alpaca, and the other brokerages.
// Account ids: the paper account, the primary Alpaca connection, extra Alpaca accounts
// ("alpaca:2", "alpaca:3", ...) and the other brokerages. includes() accepts the extra ones too.
class AccountIds extends Array { includes(a) { return super.includes(a) || isExtraAlpaca(a) || isSnap(a); } }
export const ACCOUNT_IDS = AccountIds.from(['paper', 'alpaca', ...EXT_IDS]);
export const isAlpaca = a => a === 'alpaca' || isExtraAlpaca(a);
export const isExt = a => EXT_IDS.includes(a) || isSnap(a);

export const DATA = (process.env.ALPACA_DATA_URL || 'https://data.alpaca.markets') + '/v2';

export async function getCred(userId, provider) {
  const r = await credRow(userId, provider);
  if (!r) return null;
  // A changed ENCRYPTION_KEY makes stored keys unreadable; treat them as disconnected instead of failing every page.
  try { return decrypt(r.blob); } catch { console.warn(`credentials for user ${userId}/${provider} cannot be decrypted`); return null; }
}
// Fall back to a platform-wide market-data key so demo users can backtest real history.
async function dataCred(userId) {
  const c = userId && await getCred(userId, 'alpaca');
  if (c) return c;
  if (process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET) return { k: process.env.ALPACA_KEY_ID, s: process.env.ALPACA_SECRET };
  return null;
}
const hdr = c => ({ 'APCA-API-KEY-ID': c.k, 'APCA-API-SECRET-KEY': c.s, 'Content-Type': 'application/json' });

// Seeded geometric Brownian motion with regime shifts; clearly labeled as synthetic in the UI.
export function syntheticBars(symbol, n = 2520) {
  const seed = [...symbol].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const rand = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const closes = [], dates = [];
  let px = 50 + (seed % 250), mu = 0.0004, vol = 0.015;
  const d = new Date(Date.UTC(2016, 0, 4));
  for (let i = 0; i < n; i++) {
    if (i % 250 === 0) { mu = 0.0004 + (rand() - 0.5) * 0.0016; vol = 0.008 + rand() * 0.02; }
    px *= Math.exp(mu - vol * vol / 2 + vol * gauss());
    closes.push(+px.toFixed(2));
    do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
    dates.push(d.toISOString().slice(0, 10));
  }
  return { closes, dates, source: 'synthetic' };
}

// Made-up prices are only acceptable in development and tests. In production a data outage
// must surface as an error instead of silently filling orders at fictional prices.
const syntheticAllowed = () => process.env.FREE_DATA === 'off' || process.env.NODE_ENV !== 'production';
const unavailable = () => Object.assign(new Error('Market data is temporarily unavailable. Please try again in a minute.'), { status: 503 });
const unknownSymbol = symbol => Object.assign(new Error(`Unknown ticker "${symbol}". Use a US stock or ETF symbol like AAPL or SPY.`), { status: 404 });
export const validSymbol = s => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s);

// Small bounded cache so a stream of different tickers cannot grow memory without limit.
function cache(max) {
  const m = new Map();
  return {
    get(k, ttl) { const h = m.get(k); return h && now() - h.at < ttl ? h.v : undefined; },
    set(k, v) { m.delete(k); m.set(k, { at: now(), v }); if (m.size > max) m.delete(m.keys().next().value); },
  };
}
const barCache = cache(300), quoteCache = cache(500);

// The gate the other Alpaca stock prices use (src/core/gate.js): while Alpaca doesn't answer, the next source is asked
// at once instead of after another full wait (FREEZE-03).
const stockData = (c, path, timeout) => gated('data v2/stocks', async () => {
  const r = await fetch(DATA + path, { headers: hdr(c), signal: AbortSignal.timeout(+process.env.DATA_TIMEOUT_MS || timeout) });
  if (r.status >= 500) throw Object.assign(new Error(`Alpaca data ${r.status}`), { status: r.status });
  return { ok: r.ok, status: r.status, body: r.ok ? await r.json() : null };
});
async function alpacaBars(c, symbol, start) {
  const closes = [], dates = []; let tok = '';
  do {
    const r = await stockData(c, `/stocks/${encodeURIComponent(symbol)}/bars?timeframe=1Day&start=${start}&limit=10000&adjustment=all&feed=iex${tok ? '&page_token=' + tok : ''}`, 12000);
    if (!r.ok) throw new Error(`Alpaca data ${r.status}`);
    const d = r.body;
    for (const b of d.bars || []) { closes.push(b.c); dates.push(b.t.slice(0, 10)); }
    tok = d.next_page_token || '';
  } while (tok);
  if (!closes.length) throw unknownSymbol(symbol);
  // A request for the last few days or months is short on purpose; only a long one can be too short.
  if (closes.length < 260 && Date.now() - Date.parse(start) > 400 * 864e5) throw new Error(`${symbol} has only ${closes.length} days of history since ${start}; pick an earlier start date.`);
  return { closes, dates, source: 'alpaca' };
}

// Daily closes and the latest price come from the sources the owner set in Admin → Market data
// (src/market/datasources.js): the user's or platform's Alpaca key, Yahoo, Stooq, and keyed free APIs,
// fastest first by default.
DS.registerAlpaca({
  enabled: () => true,
  async quote(symbol, userId) {
    const c = await dataCred(userId); if (!c) return null;
    const r = await stockData(c, `/stocks/${encodeURIComponent(symbol)}/trades/latest?feed=iex`, 8000);
    return r.body?.trade?.p || null;
  },
  async bars(symbol, start, userId) {
    const c = await dataCred(userId); if (!c) return null;
    try { return await alpacaBars(c, symbol, start); } catch (e) { if (e.status === 404 || /history since/.test(e.message)) throw e; return null; }
  },
});
export async function getBars(symbol, start, userId) {
  symbol = String(symbol || '').trim().toUpperCase();
  if (!validSymbol(symbol)) throw unknownSymbol(symbol);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || isNaN(Date.parse(start)) || Date.parse(start) > Date.now() - 400 * 86400e3)
    throw new Error('Pick a start date at least about 1.5 years in the past (YYYY-MM-DD).');
  const key = symbol + start, hit = barCache.get(key, 3600e3);
  if (hit) return hit;
  let v = null;
  try { v = await DS.bars(symbol, start, userId); } catch (e) { if (e.status === 404) throw unknownSymbol(symbol); throw e; }
  if (v) {
    if (!v.closes.length) throw unknownSymbol(symbol);
    if (v.closes.length < 260) throw new Error(`${symbol} has only ${v.closes.length} days of history since ${start}; pick an earlier start date.`);
    v = { closes: v.closes, dates: v.dates, source: v.source };
  }
  if (!v) { if (!syntheticAllowed()) throw unavailable(); v = syntheticBars(symbol); }
  barCache.set(key, v);
  return v;
}

// Where the prices of an account's positions come from, so Home can say so next to them (UX-02 trust).
// Paper positions are priced from the first market-data source in the owner's order; a brokerage
// account's positions are priced by the brokerage itself.
const BROKER_NAMES = { alpaca: 'Alpaca', schwab: 'Schwab', tastytrade: 'tastytrade', tradier: 'Tradier', tradestation: 'TradeStation', ibkr: 'Interactive Brokers' };
// Where the prices on an account page came from. For the practice account, the sources that really
// priced its holdings (lastPrice remembers them) win over the planned provider, so a sample price is
// never labelled as a live quote.
export function priceInfo(account = 'paper', marketOpen = true, symbols = []) {
  if (account !== 'paper') return { source: BROKER_NAMES[String(account).replace(/[-_].*$/, '')] || 'your brokerage', label: 'Valued by your brokerage', at: Date.now() };
  const k = DS.plan('quote')[0], planned = k ? DS.PROVIDERS[k]?.name || k : null;
  const used = [...new Set(symbols.map(priceSourceOf).filter(Boolean))];
  if (used.some(u => /^Sample price/.test(u))) return { source: used.length > 1 ? 'Mixed' : null, label: 'Sample prices (no live source answered; not market quotes)', at: Date.now() };
  if (used.length && !(used.length === 1 && used[0] === planned)) return { source: used.join(', '), label: 'Last price', at: Date.now() };
  return k ? { source: planned, label: DS.freshness(k, marketOpen).label, at: Date.now() } : { source: null, label: 'Last known price (no live source)', at: Date.now() };
}
// Where each symbol's last price came from (a provider's name, or a sample price), so a fill can say so.
const priceSources = new Map();
export const priceSourceOf = symbol => priceSources.get(String(symbol || '').trim().toUpperCase()) || null;
export async function lastPrice(symbol, userId) {
  symbol = String(symbol || '').trim().toUpperCase();
  if (!validSymbol(symbol)) throw unknownSymbol(symbol);
  const hit = quoteCache.get(symbol, 15e3);
  if (hit) return hit;
  let p = null, src = null;
  try { const q = await DS.quote(symbol, userId); p = q?.price || null; if (p) src = q.source ? DS.PROVIDERS[q.source]?.name || String(q.source) : 'Market data'; } catch (e) { if (e.status === 404) throw unknownSymbol(symbol); }
  if (!p) {
    if (!syntheticAllowed()) throw unavailable();
    const b = syntheticBars(symbol); p = b.closes[b.closes.length - 1]; src = 'Sample price (no live source)';
  }
  quoteCache.set(symbol, p);
  if (priceSources.size > 5000) priceSources.clear();
  priceSources.set(symbol, String(src).slice(0, 80));
  return p;
}


// --- unified account interface; account is 'paper' (built-in sim) or 'alpaca' ---

export async function accountSummary(userId, account) {
  if (isExt(account)) return withExt(userId, account, async (b, c, save) => ({ account, live: !!c.live, broker: b.name, ...(await b.summary(c, save)) }));
  if (isAlpaca(account)) {
    const t = await requireTradingFor(userId, account);
    const [a, pos] = await Promise.all([t.account(), t.positions()]);
    return {
      account, live: t.live, cash: +a.cash, equity: +a.equity, buyingPower: +a.buying_power, lastEquity: +a.last_equity,
      positions: pos.map(p => ({ symbol: p.symbol, qty: +p.qty, qtyAvailable: p.qty_available != null ? +p.qty_available : +p.qty, avgPrice: +p.avg_entry_price, price: +p.current_price, value: +p.market_value, pnl: +p.unrealized_pl })),
    };
  }
  const acct = await one('SELECT * FROM paper_accounts WHERE user_id = ?', userId);
  const pos = await all("SELECT * FROM positions WHERE user_id = ? AND account = 'paper' AND qty != 0", userId);
  const priced = await Promise.all(pos.map(async p => {
    const price = await lastPrice(p.symbol, userId).catch(() => p.avg_price);
    return { symbol: p.symbol, qty: p.qty, avgPrice: p.avg_price, price, value: p.qty * price, pnl: (price - p.avg_price) * p.qty };
  }));
  const equity = acct.cash + priced.reduce((a, p) => a + p.value, 0);
  return { account, live: false, cash: acct.cash, equity, buyingPower: acct.cash, startCash: acct.start_cash, positions: priced };
}

// Records a fill and updates the average-cost position inside one transaction. `check` runs first
// in the same transaction, so two simultaneous paper orders cannot both spend the same cash.
export async function recordFill(userId, account, symbol, side, qty, price, source, { brokerId = null, check, at = now(), expected = null, signalAt = null, priceSource = null, why = null } = {}) {
  await tx(async ({ one, all, run }) => {
    if (check) await check(one, { one, all });
    if (brokerId && await one('SELECT id FROM fills WHERE broker_order_id = ?', brokerId)) return;
    // An order placed by an automation left its expected price and real source behind.
    const intent = brokerId ? await one('SELECT expected_price, signal_at, source, why FROM order_intents WHERE broker_order_id = ?', brokerId) : null;
    if (intent) { expected ??= intent.expected_price; signalAt ??= intent.signal_at; why ||= intent.why; if (source === 'alpaca' && intent.source) source = intent.source; }
    const p = await one('SELECT * FROM positions WHERE user_id = ? AND account = ? AND symbol = ?', userId, account, symbol);
    const cur = p?.qty || 0, avg = p?.avg_price || 0;
    const nq = +(side === 'buy' ? cur + qty : cur - qty).toFixed(6);
    // Average price: adding in the same direction (buying more of a long, or selling short more)
    // averages in; reducing keeps it; crossing zero starts again at this price. Shorts keep a
    // negative quantity, so their profit is (price - average) x quantity like any other position.
    const adds = (side === 'buy' && cur >= 0) || (side === 'sell' && cur <= 0);
    const navg = !nq ? 0 : Math.sign(nq) !== Math.sign(cur) && cur ? price : adds ? (Math.abs(cur) * avg + qty * price) / Math.abs(nq) : avg;
    await run('INSERT INTO positions (user_id, account, symbol, qty, avg_price) VALUES (?,?,?,?,?) ON CONFLICT(user_id, account, symbol) DO UPDATE SET qty = excluded.qty, avg_price = excluded.avg_price',
      userId, account, symbol, nq, nq ? navg : 0);
    await run('INSERT INTO fills (user_id, account, symbol, side, qty, price, source, broker_order_id, at, expected_price, signal_at, price_source, why) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', userId, account, symbol, side, qty, price, source, brokerId, at, expected, signalAt, priceSource ?? (brokerId ? 'Filled by the brokerage' : priceSourceOf(symbol)), why);
    if (account === 'paper') await run('UPDATE paper_accounts SET cash = cash + ? WHERE user_id = ?', +((side === 'buy' ? -1 : 1) * qty * price).toFixed(6), userId);
  });
}

// Annualized 20-day volatility of a symbol, cached for the day (used by the graduated risk limits).
const volCache = new Map();
export async function volatility(symbol, userId) {
  const k = symbol + ':' + new Date().toISOString().slice(0, 10);
  if (volCache.has(k)) return volCache.get(k);
  const c = (await getBars(symbol, new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10), userId)).closes.slice(-21);
  const r = c.slice(1).map((x, i) => Math.log(x / c[i])), m = r.reduce((a, b) => a + b, 0) / (r.length || 1);
  const v = r.length > 5 ? Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(symbol.includes('/') ? 365 : 252) * 100 : null;
  if (volCache.size > 2000) volCache.clear();
  volCache.set(k, v);
  return v;
}
export const riskDeps = userId => ({ summarize: accountSummary, price: s => lastPrice(s, userId), volatility: s => volatility(s, userId) });

// order: { symbol, side, qty?, notional? }. Account "smart" routes to the best connected brokerage.
// Short selling and borrowing need margin switched on for the account (and approved by the brokerage).
const marginOn = async (userId, account) => (await import('./shortdesk.js')).marginOn(userId, account);
const needMargin = () => Object.assign(new Error("Short selling needs margin. Switch on margin for this account in Trading tools, Margin center (a brokerage account also needs the brokerage's approval)."), { status: 409, margin: true });
// A push receipt for every real-money order (src/messaging/receipts.js); never blocks or fails the order.
const receipt = (userId, o) => { if (o.account !== 'paper') import('../messaging/receipts.js').then(R => R.orderReceipt(userId, o)).catch(() => {}); };
export async function placeOrder(userId, account, order, source = 'manual') {
  const r = await placeNow(userId, account, order, source);
  if (account !== 'smart') holdingsChanged(userId, account); // POSCL-01 (a smart order comes through here again with its broker)
  return r;
}
async function placeNow(userId, account, order, source) {
  await needConfirmed(userId); // EMAIL-01: also covers orders that don't come through the site (phone, bots)
  // SNAP-01: these accounts take only an order the member reviewed and confirmed (src/ext/snaptrade.js).
  if (isSnap(account)) order = await gateOrder(userId, account, order, source);
  const symbol = String(order.symbol || '').trim().toUpperCase();
  const side = order.side === 'sell' ? 'sell' : 'buy';
  let q = +order.qty, n = +order.notional;
  if (!validSymbol(symbol)) throw new Error('Invalid symbol');
  if (!(Number.isFinite(q) && q > 0) && !(Number.isFinite(n) && n > 0)) throw new Error('Give a quantity or dollar amount');
  sessionCheck({ ...order, symbol });
  if (account === 'smart') return smartOrder(userId, { ...order, symbol, side }, source);
  // Values investing: no trading on Shabbos and Yom Tov for users who turned it on (every source).
  const holy = await (await import('../wealth/values.js')).shabbosBlock(userId);
  if (holy) throw Object.assign(new Error(`${holy.name}: trading is paused until ${new Date(holy.until).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} New York time (Settings → Values investing).`), { status: 423, shabbos: true });
  // Tax-saving autopilot: no buying back a stock harvested in the last 31 days (a wash sale).
  const wash = order.allowWashSale ? null : await (await import('../wealth/taxpilot.js')).washBlock(userId, account, symbol, side);
  if (wash) throw Object.assign(new Error(`${symbol} was sold for a tax loss recently. Buying it back before ${new Date(wash).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} would be a wash sale and cancel the tax saving. Remove the guard under Taxes → Autopilot to buy anyway.`), { status: 409, washSale: true });
  // Guardrails first (account lock, limits, speed bumps, daily loss stop, kill switch), for every source.
  const chk = await checkOrder(userId, account, { symbol, side, qty: q, notional: n, limitPrice: order.type === 'limit' ? +order.limit_price || 0 : 0, byHand: order.byHand === true, autoId: order.autoId, counted: order._counted === true, why: order.why, ...(order.order_class === 'bracket' ? { entry: +order.limit_price || 0, stopLoss: +order.stop_loss?.stop_price || 0, takeProfit: +order.take_profit?.limit_price || 0 } : {}) }, source, riskDeps(userId));
  if (chk?.resize) { if (chk.resize.notional) { n = chk.resize.notional; q = 0; } else { q = chk.resize.qty; n = 0; } }
  if (isSnap(account)) {
    if (order.snapPreview && chk?.resize) throw Object.assign(new Error('Your risk limits now allow less than this order. Review it again.'), { status: 409 });
    if (!order.snapPreview) await snapReview(userId, account, { ...order, symbol, side, qty: q, notional: n }, s => lastPrice(s, userId)); // always stops here, with the review
  }
  // During a surge, automated orders wait in the queue so manual trading and risk controls stay fast.
  if (AUTOMATED(source) && !order._fromQueue && shedding()) return enqueue(userId, account, { ...order, symbol, side }, source, 'server under heavy load');
  const ref = crypto.randomUUID(), quote = await quoteAt(symbol, D_ENABLED() ? null : await lastPrice(symbol, userId).catch(() => null));
  await (await import('./protect.js')).protectOrder(userId, account, { symbol, side, type: order.type, limit: order.limit_price, confirmed: order.confirmPrice === true, byHand: order.byHand === true }, source, quote); // X-07
  if (chk?.auto && !order._counted) { await countAuto(userId, chk.auto, { account, symbol, side }); order = { ...order, _counted: true }; } // X-05; an order that waited in the queue is counted once
  await auditAppend(userId, 'order', { event: 'sent', orderRef: ref, venue: account, symbol, side, qty: q || null, notional: n || null, ...sentAs(order, source), source, quote, at: now() });
  let r;
  try { r = await breaker(account).run(async () => { await chaos(); return sendOrder(userId, account, symbol, side, q, n, source, order); }); }
  catch (e) {
    const outage = e.breakerOpen || isOutage(e);
    await auditAppend(userId, 'order', { event: outage ? 'deferred' : 'rejected', orderRef: ref, venue: account, symbol, side, reason: e.message.slice(0, 200), at: now() });
    if (outage && AUTOMATED(source) && !order._fromQueue) return enqueue(userId, account, { ...order, symbol, side }, source, e.message);
    receipt(userId, { account, symbol, side, qty: q, notional: n, source, error: e.message });
    throw e;
  }
  const value = n || (q * (r.price || quote.ask || quote.last || 0));
  // A practice order that rests in the paper book is counted once, when it fills (placeOrder runs again then).
  if (!String(r.id || '').startsWith('po')) await logOrder(userId, account, { symbol, side, value }, source);
  const filled = r.status === 'filled' && r.price > 0;
  receipt(userId, { account, symbol, side, qty: r.qty || q, notional: n, price: r.price, status: r.status, source });
  await auditAppend(userId, 'order', { event: filled ? 'filled' : 'accepted', orderRef: ref, brokerOrderId: r.id ? String(r.id) : null, venue: account, symbol, side, qty: r.qty || q || null, price: r.price || null, status: r.status, improvementBps: filled ? improvementBps(side, quote, r.price) : null, at: now() });
  return { ...r, ...(chk?.notes?.length ? { notes: chk.notes } : {}) };
}
// X-08: the order's type and prices, for the execution log.
const sentAs = (o, source) => ({ type: /^paper-/.test(source || '') ? String(source).slice(6) : o.type || 'market', ...(+o.limit_price > 0 ? { limitPrice: +o.limit_price } : {}), ...(+o.stop_price > 0 ? { stopPrice: +o.stop_price } : {}) });
const D_ENABLED = () => !!(process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET);

// Smart routing: try brokerages in score order; buys fail over to the next one on an outage.
async function smartOrder(userId, order, source) {
  const { accountsFor } = await import('../ext/routes.js');
  const accounts = await accountsFor(userId), holdings = {};
  if (order.side === 'sell') for (const a of accounts.filter(x => x.connected && x.id !== 'paper')) holdings[a.id] = (await accountSummary(userId, a.id).catch(() => ({ positions: [] }))).positions.find(p => p.symbol === order.symbol)?.qty || 0;
  const plan = await routePlan(userId, order.symbol, order.side, { accounts, holdings });
  let last;
  for (const [i, venue] of plan.order.entries()) {
    try { const r = await placeOrder(userId, venue, { ...order, _fromQueue: true }, source); return { ...r, routedTo: venue, routing: plan.scores }; }
    catch (e) {
      last = e;
      if (!(plan.failover && (e.breakerOpen || isOutage(e))) || i === plan.order.length - 1) throw e;
      await auditAppend(userId, 'order', { event: 'failover', from: venue, to: plan.order[i + 1], symbol: order.symbol, side: order.side, reason: e.message.slice(0, 200), at: now() });
    }
  }
  throw last || new Error('No brokerage available');
}
// Outside the regular session (pre-market, after hours, overnight) only limit orders trade (TREND-02).
// An order that asks to trade in that session (extended_hours) must be a limit order; a plain market
// order still waits for the open, as before. Crypto trades around the clock and is not checked.
export function sessionCheck(order, t = Date.now()) {
  if (!order?.extended_hours || String(order.symbol || '').includes('/')) return null;
  const s = tradingSession(t);
  if (s.limitOnly && order.type !== 'limit') throw Object.assign(new Error(`${s.session === 'overnight' ? 'Overnight' : s.session === 'pre-market' ? 'Pre-market' : 'After-hours'} trading takes limit orders only: pick Limit and enter your price.`), { status: 400, session: s.session });
  return s;
}
// Automations pass the price they expected (expectedPrice) and when the signal fired (signalAt),
// so the execution report can measure slippage and delay.
// A limit order (type 'limit' with a positive limit_price) keeps its price on every venue; it is
// never turned into a market order. A dollar amount becomes shares at the limit price.
export function limitOf(order) {
  if (order?.type && !['market', 'limit'].includes(order.type)) throw Object.assign(new Error(`${String(order.type).replace('_', ' ')} orders go through the order ticket for this account`), { status: 400 });
  if (order?.type !== 'limit') return null;
  const price = +order.limit_price;
  if (!(price > 0)) throw Object.assign(new Error('Enter the limit price'), { status: 400 });
  return { price, tif: ['gtc', 'opg', 'cls'].includes(order.time_in_force) ? order.time_in_force : 'day', extended: !!order.extended_hours };
}
// Stop, stop-limit and trailing-stop orders, and bracket orders (an entry with a take-profit and a
// stop-loss attached). Shares only (no dollar amounts); brackets take whole shares. Validated here so
// every source (the desk, scheduled trades) gets the same checks through placeOrder.
export const ADVANCED = ['stop', 'stop_limit', 'trailing_stop'];
const bad400 = m => Object.assign(new Error(m), { status: 400 });
export function advancedOf(order) {
  const bracket = order?.order_class === 'bracket';
  if (!bracket && !ADVANCED.includes(order?.type)) return null;
  const type = order.type || 'market', qty = +order.qty, num = v => (v === undefined || v === null || v === '' ? null : +v);
  if (!(qty > 0)) throw bad400(`${bracket ? 'Bracket' : type.replace('_', ' ')} orders need a number of shares, not a dollar amount`);
  const a = { type, qty, tif: order.time_in_force === 'gtc' ? 'gtc' : 'day', bracket };
  if (type === 'limit' || type === 'stop_limit') { a.limit = num(order.limit_price); if (!(a.limit > 0)) throw bad400('Enter the limit price'); }
  if (type === 'stop' || type === 'stop_limit') { a.stop = num(order.stop_price); if (!(a.stop > 0)) throw bad400('Enter the stop price'); }
  if (type === 'trailing_stop') {
    a.trailPct = num(order.trail_percent); a.trailPrice = num(order.trail_price);
    if (!(a.trailPct > 0) === !(a.trailPrice > 0)) throw bad400('Enter the trail as a percent or a dollar amount (one of the two)');
    if (a.trailPct >= 50) throw bad400('A trail of 50% or more is not allowed');
  }
  if (bracket) {
    if (!['market', 'limit'].includes(type)) throw bad400('A bracket order starts with a market or limit order');
    if (!Number.isInteger(qty)) throw bad400('Bracket orders need a whole number of shares');
    a.tp = num(order.take_profit?.limit_price); a.sl = num(order.stop_loss?.stop_price); a.slLimit = num(order.stop_loss?.limit_price);
    if (!(a.tp > 0) || !(a.sl > 0)) throw bad400('A bracket needs a take-profit price and a stop-loss price');
    const buy = order.side !== 'sell';
    if (buy ? !(a.tp > a.sl) : !(a.tp < a.sl)) throw bad400(buy ? 'For a buy, the take-profit must be above the stop-loss' : 'For a sell, the take-profit must be below the stop-loss');
    if (a.slLimit !== null && !(a.slLimit > 0)) throw bad400('Enter a valid stop-loss limit price');
  }
  return a;
}
// The Alpaca order body for an advanced order.
export function advancedBody(symbol, side, a) {
  const b = { symbol, side, type: a.type, qty: String(a.qty), time_in_force: a.tif };
  if (a.limit) b.limit_price = String(a.limit);
  if (a.stop) b.stop_price = String(a.stop);
  if (a.trailPct) b.trail_percent = String(a.trailPct);
  if (a.trailPrice) b.trail_price = String(a.trailPrice);
  if (a.bracket) Object.assign(b, { order_class: 'bracket', take_profit: { limit_price: String(a.tp) }, stop_loss: { stop_price: String(a.sl), ...(a.slLimit ? { limit_price: String(a.slLimit) } : {}) } });
  return b;
}
// Opening and closing auction orders (time in force 'opg' / 'cls') exist on Alpaca only, for whole shares.
export function auctionOf(order, account) {
  const tif = order?.time_in_force;
  if (tif !== 'opg' && tif !== 'cls') return null;
  if (!isAlpaca(account)) throw Object.assign(new Error('Opening and closing auction orders are available on Alpaca accounts only'), { status: 400 });
  if (!(+order.qty > 0 && Number.isInteger(+order.qty))) throw Object.assign(new Error('Auction orders need a whole number of shares'), { status: 400 });
  return tif;
}
async function sendOrder(userId, account, symbol, side, q, n, source, order) {
  // Stop, trailing-stop and bracket orders are read by advancedOf; limitOf reads plain limit orders.
  const adv = advancedOf(order), auction = auctionOf(order, account);
  let lim = adv ? null : limitOf(order);
  if (adv && auction) throw bad400('Auction orders are market orders');
  const expected = +order.expectedPrice > 0 ? +order.expectedPrice : null, signalAt = +order.signalAt || (expected ? now() : null);
  const intent = (brokerId, acct) => (expected || source !== 'web') && brokerId
    ? run('INSERT INTO order_intents (user_id, account, broker_order_id, symbol, side, expected_price, signal_at, source, why, at) VALUES (?,?,?,?,?,?,?,?,?,?)', userId, acct, String(brokerId), symbol, side, expected, signalAt, source, cleanWhy(order.why), now()).catch(() => {}) : null;
  if (isSnap(account)) { const r = await snapSend(userId, account, order.snapPreview); await intent(r.id, account); return r; }
  if (adv && isExt(account)) throw bad400('Stop, trailing-stop and bracket orders are available on Alpaca and practice accounts here');
  if (isExt(account)) {
    return withExt(userId, account, async (b, c, save) => {
      // Other brokerages take whole shares. A sell beyond what is held opens a short; a buy
      // against a short position covers it (each broker names these differently).
      const qty = q > 0 ? Math.floor(q) : Math.floor(n / (lim?.price || await lastPrice(symbol, userId)));
      if (!(qty >= 1)) throw new Error('Amount is less than one share');
      const held = (await b.summary(c, save)).positions.find(p => p.symbol === symbol)?.qty || 0;
      const kind = side === 'buy' ? (held < 0 ? 'buy_to_cover' : 'buy') : held > 0 ? 'sell' : 'sell_short';
      // A sell must match what the account holds; going short only when the user asked for it.
      if (side === 'sell' && !order.allowShort && (held <= 0 || qty > held)) throw Object.assign(new Error(held > 0 ? `You can sell up to ${held} ${symbol} in this account.` : `You do not own any ${symbol} in this account; selling would open a short position.`), { status: 409 });
      if (kind === 'sell_short' && !b.shorts) throw new Error(`${b.name} does not support short selling here`);
      if (kind === 'sell_short' && !(await marginOn(userId, account))) throw needMargin();
      const r = await b.place(c, { symbol, side: kind, qty, ...(lim ? { type: 'limit', limit_price: lim.price, tif: lim.tif } : { type: 'market' }) }, save)
        .catch(e => { if (!String(e.message).includes(b.name)) e.message = `${b.name}: ${e.message}`; throw e; }); // BROK-01: which broker said no
      await intent(r.id, account);
      return { id: r.id, status: r.status, symbol, side, qty, broker: account, live: !!c.live, ...(lim ? { type: 'limit', limitPrice: lim.price } : {}) };
    });
  }
  if (isAlpaca(account)) {
    const t = await requireTradingFor(userId, account);
    // Fractional shares on Alpaca: day orders in regular hours only, and no bracket or trailing-stop orders.
    // A good-till-canceled order for a fraction becomes a day order; the others get a plain reason.
    if (q > 0 && Math.abs(q - Math.round(q)) > 1e-9) {
      const whole = Math.floor(q), alt = whole >= 1 ? `, or ${whole} whole share${whole === 1 ? '' : 's'} now` : '';
      if (lim?.extended) throw bad400(`${q} ${symbol} includes a fraction of a share, and fractions trade only in regular market hours (9:30 a.m. to 4 p.m. New York time). Place it then${alt}.`);
      if (adv && (adv.bracket || adv.type === 'trailing_stop')) throw bad400(`Bracket and trailing-stop orders need whole shares, and ${q} ${symbol} includes a fraction. Use a market, limit or stop order for it.`);
      if (lim && lim.tif !== 'day') lim = { ...lim, tif: 'day' };
      if (adv) adv.tif = 'day';
    }
    // Alpaca takes dollar amounts only on market orders: a limit order for dollars is sent as shares
    // (whole shares in extended hours, where fractional orders are not accepted).
    const limQty = lim && !(q > 0) ? (lim.extended ? Math.floor(n / lim.price) : +(n / lim.price).toFixed(6)) : 0;
    if (lim && !(q > 0) && !(limQty > 0)) throw new Error('Amount is less than one share at the limit price');
    const body = adv ? advancedBody(symbol, side, adv) : lim
      ? { symbol, side, type: 'limit', limit_price: String(lim.price), time_in_force: lim.extended ? (lim.tif === 'gtc' ? 'gtc' : 'day') : lim.tif, qty: String(q > 0 ? q : limQty), ...(lim.extended ? { extended_hours: true } : {}) }
      : { symbol, side, type: 'market', time_in_force: auction || 'day', ...(q > 0 ? { qty: String(q) } : { notional: n.toFixed(2) }) };
    if (/^aimanager:/.test(source) && /^aim-[0-9a-f-]{36}$/.test(order.client_order_id || '')) body.client_order_id = order.client_order_id; // AIM-02: an order of its own can be found again, and never sent twice
    if (side === 'sell' && order.allowShort) {
      const held = +(await t.position(symbol).then(p => p.qty, () => 0)) || 0, want = q > 0 ? q : (lim ? limQty : n / (await lastPrice(symbol, userId)));
      if (want > Math.max(0, held) + 1e-9 && !(await marginOn(userId, account))) throw needMargin();
    }
    await (await import('../market/overnight.js')).overnightGuard(body, s => t.asset(s)); // overnight: only overnight-tradable, not halted
    await (await import('../alpaca/trading.js')).sellCheck(t, body, { allowShort: !!order.allowShort });
    const o = await t.placeOrder(body);
    await intent(o.id, account);
    if (t.type === 'broker') await recordCommission(userId, o, +order.expectedPrice || 0).catch(() => {});
    // Usually fills within seconds; anything still open is picked up later by syncAlpacaFills.
    setTimeout(() => syncAlpacaFills(userId, account).catch(() => {}), 4000);
    return { id: o.id, status: o.status, symbol, side, broker: account, live: t.live, ...(lim ? { type: 'limit', limitPrice: lim.price } : {}), ...(adv ? { type: adv.bracket ? 'bracket' : adv.type } : {}) };
  }
  if (adv) {
    // Practice account: stop, stop-limit and trailing-stop orders wait in the paper order book (checked every minute).
    const po = await (await import('./paperorders.js')).place(userId, { symbol, side, qty: adv.qty, type: adv.type, limit_price: adv.limit, stop_price: adv.stop, trail_percent: adv.trailPct, trail_price: adv.trailPrice, time_in_force: adv.tif, why: order.why, source, ...(adv.bracket ? { bracket: { tp: adv.tp, sl: adv.sl, slLimit: adv.slLimit } } : {}) });
    return { id: 'po' + po.id, status: po.status === 'filled' ? 'filled' : 'open', symbol, side, qty: po.qty, broker: 'paper', live: false, type: adv.bracket ? 'bracket' : adv.type, ...(po.fillPrice ? { price: po.fillPrice } : {}) };
  }
  if (lim) {
    // Practice account: the limit order stays open until the price reaches it (checked every minute).
    const qty = q > 0 ? q : +(n / lim.price).toFixed(6);
    const po = await (await import('./paperorders.js')).place(userId, { symbol, side, qty, type: 'limit', limit_price: lim.price, time_in_force: lim.tif, extended: lim.extended, why: order.why, source });
    return { id: 'po' + po.id, status: po.status === 'filled' ? 'filled' : 'open', symbol, side, qty, broker: 'paper', live: false, type: 'limit', limitPrice: lim.price, ...(po.fillPrice ? { price: po.fillPrice } : {}) };
  }
  // A walking order (E-12) fills at the bid or ask its limit reached; and so does one filled outside regular hours (E-13); only src/trading/paperorders.js and walk.js send those sources.
  const price = ['paper-walk', 'paper-extended'].includes(source) && order.fillAt > 0 ? order.fillAt : await lastPrice(symbol, userId);
  const qty = q > 0 ? q : +(n / price).toFixed(6);
  if (!(qty > 0)) throw new Error('Amount is too small');
  const margin = await marginOn(userId, 'paper');
  // With margin on, buying power is Reg T: everything held may be up to twice the equity.
  // The prices come first (a network call); the cash and holdings are read again inside the fill's transaction,
  // so two orders at once can't both use the same margin room (BUG-003). A holding opened meanwhile counts at its cost.
  const marks = margin ? new Map((await accountSummary(userId, 'paper')).positions.map(x => [x.symbol, x.price])).set(symbol, price) : null;
  const roomIn = async (all, cash) => {
    const vals = (await all("SELECT symbol, qty, avg_price FROM positions WHERE user_id = ? AND account = 'paper' AND qty != 0", userId)).map(r => r.qty * (marks.get(r.symbol) ?? r.avg_price));
    return Math.max(0, 2 * (cash + vals.reduce((t, v) => t + v, 0)) - vals.reduce((t, v) => t + Math.abs(v), 0));
  };
  await recordFill(userId, 'paper', symbol, side, qty, price, source, { expected, signalAt, why: cleanWhy(order.why), priceSource: priceSourceOf(symbol), check: async (one, t) => {
    if (side === 'buy') {
      const a = await one('SELECT cash FROM paper_accounts WHERE user_id = ?', userId);
      const marginRoom = margin ? await roomIn(t.all, a.cash) : 0;
      if (qty * price > Math.max(a.cash, margin ? marginRoom : 0) + 1e-6) throw new Error(margin ? shortBy(qty * price, Math.max(a.cash, marginRoom)) : `${shortBy(qty * price, a.cash)} This is practice money. You can switch on margin for this account to borrow.`);
    } else {
      const p = await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", userId, symbol);
      const held = p?.qty || 0;
      if (held < qty - 1e-9) {
        // Short selling on practice money, with no minimum balance (a real account needs a margin
        // account with $2,000 or more). The Reg T rule still applies: equity of at least 50% of
        // everything held short (150% of the short value with the sale's own proceeds).
        if (!order.allowShort) throw Object.assign(new Error(held > 0 ? `You hold ${held} ${symbol}; tick "Sell short" to sell more than that` : `You hold no ${symbol}; tick "Sell short" to short it`), { status: 409 });
        if (!margin) throw needMargin();
        if (symbol.includes('/')) throw Object.assign(new Error('Crypto cannot be sold short'), { status: 409 });
        const s = await accountSummary(userId, 'paper');
        const shortAfter = s.positions.filter(x => x.qty < 0 && x.symbol !== symbol).reduce((t, x) => t - x.value, 0) + (Math.max(0, qty - Math.max(0, held)) + Math.max(0, -held)) * price;
        if (s.equity < shortAfter * 0.5) throw Object.assign(new Error(`Not enough equity to short: shorts of $${Math.round(shortAfter).toLocaleString('en-US')} need $${Math.round(shortAfter * 0.5).toLocaleString('en-US')} (50%), the practice account has $${Math.round(s.equity).toLocaleString('en-US')}`), { status: 409 });
      }
    }
  } });
  return { status: 'filled', symbol, side, qty, price, broker: 'paper' };
}

// For an order sent straight to Alpaca (option income bots) or replaced there: keeps who sent it and why.
export const saveIntent = (userId, account, id, { symbol, side, source, why }) =>
  run('INSERT INTO order_intents (user_id, account, broker_order_id, symbol, side, source, why, at) VALUES (?,?,?,?,?,?,?,?)', userId, account, String(id), symbol, side, source, cleanWhy(why), now()).catch(() => {});

// Copies filled Alpaca orders into local fills so tax lots stay complete, including orders that
// filled later (placed after hours, by bots, or directly in Alpaca).
export async function syncAlpacaFills(userId, account = 'alpaca') {
  const t = await tradingForAccount(userId, account);
  if (!t || (t.type === 'broker' && t.conn.status !== 'ACTIVE')) return 0;
  const orders = await t.orders({ status: 'closed', limit: 200, direction: 'desc', nested: false });
  let added = 0;
  for (const o of orders.reverse()) {
    if (o.status !== 'filled' && !(+o.filled_qty > 0)) continue;
    if (await one('SELECT id FROM fills WHERE broker_order_id = ?', o.id)) continue;
    if (!o.symbol || o.order_class === 'mleg') continue; // spreads: legs are recorded by Alpaca per contract
    await recordFill(userId, account, o.symbol, o.side, +o.filled_qty, +o.filled_avg_price, 'alpaca', { brokerId: o.id, at: Date.parse(o.filled_at) || now(), priceSource: 'Alpaca (the fill price)' });
    await auditFill(userId, o).catch(() => {});
    added++;
  }
  return added;
}

export async function listOrders(userId, account) {
  if (isExt(account)) return withExt(userId, account, (b, c, save) => b.orders(c, save));
  if (isAlpaca(account)) {
    const t = await requireTradingFor(userId, account);
    syncAlpacaFills(userId, account).catch(e => console.warn('alpaca sync', e.message));
    return (await t.orders({ status: 'all', limit: 50, nested: false })).map(o => ({ id: o.id, symbol: o.symbol, side: o.side, ...(o.order_class === 'mleg' ? { spread: (o.legs || []).length || true } : {}), qty: +o.qty || null, notional: +o.notional || null, status: o.status, price: +o.filled_avg_price || null, at: o.submitted_at }));
  }
  const rows = await all("SELECT * FROM paper_orders WHERE user_id = ? AND status IN ('open', 'filling', 'held') ORDER BY id DESC", userId), held = rows.filter(o => o.status === 'held');
  // A bracket's exits show inside their waiting entry, and as orders of their own once it fills.
  const bracketText = o => { if (o.extended) return ' · also before the open and after the close'; if (o.walk) { const w = JSON.parse(o.walk); return o.limit_price === w.worst ? ' · walked to your worst price, waiting there' : ` · walking to $${w.worst}, $${w.step} every ${w.secs} seconds`; } if (o.oco) return ' · linked: one fills, the other is cancelled'; if (o.parent_id) return ` · bracket ${o.role}`; const x = held.filter(h => h.parent_id === o.id); return x.length ? ` · bracket: target ${x.find(h => h.role === 'target')?.limit_price}, stop ${x.find(h => h.role === 'stop')?.stop_price}` : ''; };
  const open = rows.filter(o => o.status !== 'held').map(o => ({ id: 'po' + o.id, orderId: o.id, bookId: o.id, symbol: o.symbol, side: o.side, qty: o.qty, price: o.limit_price || o.stop_price, status: 'open', type: o.type, limitPrice: o.limit_price, stopPrice: o.stop_price, tif: o.tif, triggered: !!o.triggered, role: o.role || undefined, ...(o.type === 'trailing_stop' ? { trailPct: o.trail_pct, trailPrice: o.trail_price } : {}), source: `${o.type.replace('_', ' ')}${o.limit_price ? ' @ ' + o.limit_price : ''}${o.stop_price ? ' stop ' + o.stop_price : ''} · ${o.tif.toUpperCase()}${bracketText(o)}`, bracket: bracketText(o).slice(3) || undefined, at: o.created_at }));
  // What ended without a fill is listed too, with its reason, and a fill of a waiting order knows its order (E-16).
  const [fills, ended] = await Promise.all([
    all("SELECT id, symbol, side, qty, price, source, price_source AS priceSource, at FROM fills WHERE user_id = ? AND account = 'paper' ORDER BY id DESC LIMIT 50", userId),
    all("SELECT * FROM paper_orders WHERE user_id = ? AND status IN ('filled', 'cancelled', 'expired', 'rejected') ORDER BY id DESC LIMIT 60", userId)]);
  const book = f => { const o = String(f.source || '').startsWith('paper-') && ended.find(x => x.status === 'filled' && x.symbol === f.symbol && x.side === f.side && x.fill_price === f.price && Math.abs(x.filled_at - f.at) < 10e3); return o ? { bookId: o.id } : {}; };
  const gone = ended.filter(o => o.status !== 'filled').slice(0, 30).map(o => ({ id: 'px' + o.id, bookId: o.id, symbol: o.symbol, side: o.side, qty: o.qty, price: null, status: o.status, type: o.type, reason: o.note || null, asked: o.limit_price || o.stop_price, at: o.created_at }));
  return [...open, ...[...fills.map(f => ({ ...f, status: 'filled', ...book(f) })), ...gone].sort((a, b) => b.at - a.at)];
}

export async function portfolioHistory(userId, account) {
  if (isExt(account)) return [];
  if (isAlpaca(account)) {
    const t = await requireTradingFor(userId, account);
    const h = await t.portfolioHistory({ period: '1A', timeframe: '1D' });
    return h.timestamp.map((t, i) => ({ day: new Date(t * 1000).toISOString().slice(0, 10), equity: h.equity[i] })).filter(x => x.equity != null);
  }
  return await all("SELECT day, equity FROM equity_history WHERE user_id = ? AND account = 'paper' ORDER BY day", userId);
}

export async function snapshotEquity(userId) {
  const s = await accountSummary(userId, 'paper');
  await run("INSERT INTO equity_history (user_id, account, day, equity) VALUES (?, 'paper', ?, ?) ON CONFLICT DO UPDATE SET equity = excluded.equity", userId, nyTime().day, s.equity);
  return s;
}

// A broker fill that arrives later is added to the execution log next to the order it belongs to.
async function auditFill(userId, o) {
  const sent = await one("SELECT data FROM exec_audit WHERE user_id = ? AND kind = 'order' AND data LIKE ? ORDER BY id DESC LIMIT 1", userId, `%"brokerOrderId":"${o.id}"%`);
  const prev = sent ? JSON.parse(sent.data) : null;
  if (await one("SELECT 1 FROM exec_audit WHERE user_id = ? AND kind = 'fill' AND data LIKE ?", userId, `%"brokerOrderId":"${o.id}"%`)) return;
  let quote = null;
  if (prev) { const s0 = await one("SELECT data FROM exec_audit WHERE user_id = ? AND data LIKE ? AND data LIKE '%\"event\":\"sent\"%'", userId, `%"orderRef":"${prev.orderRef}"%`); quote = s0 ? JSON.parse(s0.data).quote : null; }
  await auditAppend(userId, 'fill', { event: 'filled', orderRef: prev?.orderRef || o.id, brokerOrderId: String(o.id), venue: 'alpaca', symbol: o.symbol, side: o.side, qty: +o.filled_qty, price: +o.filled_avg_price, filledAt: o.filled_at, improvementBps: improvementBps(o.side, quote, +o.filled_avg_price), at: Date.parse(o.filled_at) || now() });
}
