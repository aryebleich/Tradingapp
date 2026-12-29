// The order center (PRO-05): what the tickets, the Orders page and the chart ask about orders that already left.
//  GET  /api/orders/one?account=&id=        one order: its state, how much filled, the reason, and every step with its time
//  GET  /api/orders/chart?account=&symbol=  working orders, the position and the fills of one symbol, for the chart
//  GET  /api/orders/fills?account=&...      every fill with its fees and order number, filtered; format=csv downloads it
//  GET  /api/orders/warm?account=           opens the connection to the brokerage while the member reads the review (P-07)
//  POST /api/orders/cancel                  { account, symbol? } every open order, or those for one symbol
//  POST /api/positions/close-symbol         { account, symbol } cancels that symbol's orders and closes its position
import express from 'express';
import { all, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { nyTime, nyAt } from '../core/time.js';
import { listOrders, placeOrder, accountSummary, syncAlpacaFills, validSymbol } from './brokers.js';
import { detail, openOrders, cancelAll } from './paperorders.js';
import { requireTradingFor } from '../alpaca/connections.js';
import { fromAlpaca, stateKey, stateName, isFinal, orderText } from '../../public/order-core.js';
import { costs } from './desk.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const isAlpaca = a => /^alpaca/.test(a), PAGE = 100, CSV_MAX = 10000;
const symOf = v => { const s = String(v || '').trim().toUpperCase(); if (s && !/^[A-Z0-9.\-]{1,21}(\/[A-Z]{3,4})?$/.test(s)) throw bad('Check the symbol'); return s; };
const same = (a, b) => String(a).replace('/', '') === String(b).replace('/', '');
const bare = id => String(id || '').replace(/^po/, '');

// One order as the screens show it, whatever the account.
export async function oneOrder(userId, account, id) {
  if (!id || String(id).length > 80) throw bad('Which order?');
  if (account === 'paper') {
    if (!/^\d+$/.test(bare(id))) throw bad('Order not found', 404);
    const o = await detail(userId, bare(id)), key = o.status === 'open' ? (o.triggered ? 'triggered' : 'working') : stateKey(o.status);
    return { id: 'po' + o.id, account, symbol: o.symbol, side: o.side, type: o.type, state: key, label: stateName(key), final: isFinal(key), qty: o.qty, filled: key === 'filled' ? o.qty : 0, remaining: key === 'filled' ? 0 : o.qty, avgPrice: o.fillPrice || null, reason: ['rejected', 'cancelled', 'expired'].includes(key) ? o.note || null : null, text: orderText(o), timeline: o.timeline };
  }
  if (isAlpaca(account)) return { ...fromAlpaca(await (await requireTradingFor(userId, account)).order(String(id))), account };
  const o = (await listOrders(userId, account)).find(x => String(x.id) === String(id)); if (!o) throw bad('Order not found', 404);
  const key = stateKey(o.status);
  return { id: String(o.id), account, symbol: o.symbol, side: o.side, type: o.type || '', state: key, label: stateName(key), final: isFinal(key), qty: o.qty || null, filled: key === 'filled' ? o.qty : null, remaining: null, avgPrice: key === 'filled' ? o.price : null, reason: null, timeline: o.at ? [{ state: 'sent', at: +new Date(o.at) }] : [] };
}

// Working orders of one symbol as lines: which price a drag changes, and whether it can be changed here.
const alpacaLines = o => [o, ...(o.legs || [])].filter(x => !isFinal(stateKey(x.status)) && (x.limit_price || x.stop_price)).map(x => ({ id: String(x.id), symbol: x.symbol, side: x.side, qty: +x.qty || null, type: x.type, limitPrice: +x.limit_price || null, stopPrice: +x.stop_price || null, trailPct: +x.trail_percent || null, trailPrice: +x.trail_price || null, state: stateKey(x.status, x.filled_qty) }));
export async function chartLayer(userId, account, symbol) {
  const [sum, open, fills] = await Promise.all([
    accountSummary(userId, account),
    account === 'paper' ? openOrders(userId, { held: true }) : isAlpaca(account) ? requireTradingFor(userId, account).then(t => t.orders({ status: 'open', symbols: symbol, limit: 100 })).then(l => (l || []).flatMap(alpacaLines)) : listOrders(userId, account).then(l => l.filter(o => !isFinal(stateKey(o.status))).map(o => ({ id: String(o.id), symbol: o.symbol, side: o.side, qty: o.qty, type: o.type || 'limit', limitPrice: o.price || null, locked: true, state: stateKey(o.status) }))),
    all('SELECT id, side, qty, price, at FROM fills WHERE user_id = ? AND account = ? AND symbol IN (?, ?) ORDER BY at DESC, id DESC LIMIT 200', userId, account, symbol, symbol.replace('/', '')),
  ]);
  const p = (sum.positions || []).find(x => same(x.symbol, symbol) && +x.qty);
  return { account, symbol, live: !!sum.live, viewOnly: !!sum.viewOnly, position: p ? { qty: +p.qty, avgPrice: +p.avgPrice || null, price: +p.price || null, pnl: +p.pnl || 0 } : null,
    orders: open.filter(o => same(o.symbol, symbol)).map(o => ({ id: String(o.id), side: o.side, qty: o.qty, type: o.type, limitPrice: o.limitPrice, stopPrice: o.stopPrice, trailPct: o.trailPct || null, trailPrice: o.trailPrice || null, role: o.role || null, waiting: o.status === 'held', locked: !!o.locked })),
    fills: fills.map(f => ({ id: f.id, side: f.side, qty: f.qty, price: f.price, at: f.at })) };
}

// ---------- every fill (E-17) ----------
const dayStart = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') && Number.isFinite(Date.parse(d)) ? nyAt(d, 0) : null);
export async function fillsOf(userId, account, { symbol, side, from, to, before, limit = PAGE } = {}) {
  const w = ['user_id = ?', 'account = ?'], a = [userId, account], sym = symOf(symbol);
  if (sym) { w.push('symbol IN (?, ?)'); a.push(sym, sym.replace('/', '')); }
  if (side === 'buy' || side === 'sell') { w.push('side = ?'); a.push(side); }
  const f = dayStart(from), t = dayStart(to); if (f) { w.push('at >= ?'); a.push(f); } if (t) { w.push('at < ?'); a.push(t + 864e5); }
  if (/^\d+:\d+$/.test(before || '')) { const [x, i] = before.split(':').map(Number); w.push('(at < ? OR (at = ? AND id < ?))'); a.push(x, x, i); }
  const rows = await all(`SELECT id, symbol, side, qty, price, source, broker_order_id, price_source, why, at FROM fills WHERE ${w.join(' AND ')} ORDER BY at DESC, id DESC LIMIT ${limit + 1}`, ...a);
  const list = rows.slice(0, limit).map(r => {
    const option = /\d{6}[CP]\d{8}$/.test(r.symbol), mult = option ? 100 : 1, crypto = r.symbol.includes('/');
    // The regulators' fees on stock sales, from the rates in Admin. An estimate: the statement has the exact cents.
    const c = option || crypto ? null : costs({ side: r.side, qty: r.qty, price: r.price, type: 'limit' });
    return { id: r.id, at: r.at, symbol: r.symbol, side: r.side, qty: r.qty, price: r.price, value: +(r.qty * r.price * mult).toFixed(2), fees: c ? +(c.commission + c.regulatory).toFixed(2) : null, source: r.source, orderId: r.broker_order_id || null, priceSource: r.price_source || null, why: r.why || null };
  });
  const z = list.at(-1); return { account, fills: list, next: rows.length > limit && z ? `${z.at}:${z.id}` : null, practice: account === 'paper' };
}
const cell = v => { if (typeof v === 'number') return String(v); let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const fillsCsv = list => [['Time (New York)', 'Symbol', 'Side', 'Quantity', 'Price', 'Value', 'Fees (estimate)', 'Order number', 'Price source', 'Placed by'], ...list.map(f => { const n = nyTime(f.at); return [`${n.day} ${String(Math.floor(n.minutes / 60)).padStart(2, '0')}:${String(Math.floor(n.minutes % 60)).padStart(2, '0')}`, f.symbol, f.side, f.qty, f.price, f.value, f.fees ?? '', f.orderId || `fill ${f.id}`, f.priceSource || '', f.source || '']; })].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';

// ---------- cancel and close ----------
export async function cancelFor(userId, account, symbol = '') {
  if (account === 'paper') return cancelAll(userId, symbol || null);
  if (!isAlpaca(account)) throw bad('Cancel these orders in your brokerage\'s own app', 409);
  const t = await requireTradingFor(userId, account);
  if (!symbol) { const r = await t.cancelAllOrders(); return Array.isArray(r) ? r.length : 0; }
  let n = 0; for (const o of await t.orders({ status: 'open', symbols: symbol, limit: 200 })) await t.cancelOrder(o.id).then(() => n++, e => { if (!/422|not cancelable|already/i.test(e.message || '')) throw e; });
  return n;
}
export async function closeSymbol(userId, account, symbol) {
  const cancelled = isAlpaca(account) || account === 'paper' ? await cancelFor(userId, account, symbol) : 0;
  const p = (await accountSummary(userId, account)).positions.find(x => same(x.symbol, symbol) && +x.qty);
  if (!p) return { symbol, cancelled, closed: false };
  if (isAlpaca(account)) {
    const t = await requireTradingFor(userId, account), sym = symbol.replace('/', ''), { freeForSale } = await import('../alpaca/trading.js');
    if (+p.qty > 0) await freeForSale(t, sym, +p.qty, 0); // the cancelled orders let go of the shares first
    const o = await t.closePosition(sym); return { symbol, cancelled, closed: true, qty: Math.abs(+p.qty), side: +p.qty > 0 ? 'sell' : 'buy', id: o.id, status: o.status };
  }
  const r = await placeOrder(userId, account, { symbol: p.symbol, side: p.qty > 0 ? 'sell' : 'buy', qty: Math.abs(p.qty), byHand: true }, 'web');
  return { symbol, cancelled, closed: true, qty: r.qty, side: r.side, id: r.id || null, status: r.status, price: r.price || null };
}

// accountOf reads and checks the account of a request (server.js); manualAccount: accounts whose every order is reviewed on its own.
export function orderCenter({ accountOf, manualAccount }) {
  const r = express.Router(), slow = (req, k, n) => { if (!rateLimit(`${k}:${req.user.id}`, n, 60e3)) throw bad('Too many requests; try again in a minute', 429); };
  const must = req => { const a = req.body?.account || req.query.account; if (a && accountOf(req) !== a) throw bad('Pick an account'); return accountOf(req); };
  r.get('/orders/one', requireUser, async (req, res) => { slow(req, 'ordone', 240); res.json(await oneOrder(req.user.id, must(req), req.query.id)); });
  r.get('/orders/chart', requireUser, async (req, res) => { slow(req, 'ordchart', 120); const s = symOf(req.query.symbol); if (!s) throw bad('Which symbol?'); res.json(await chartLayer(req.user.id, must(req), s)); });
  r.get('/orders/fills', requireUser, async (req, res) => {
    const account = must(req), csv = req.query.format === 'csv'; slow(req, csv ? 'fillscsv' : 'fills', csv ? 10 : 120);
    if (isAlpaca(account) && !req.query.before) await Promise.race([syncAlpacaFills(req.user.id, account).catch(e => console.warn('alpaca sync', e.message)), new Promise(x => setTimeout(x, 2500))]);
    const d = await fillsOf(req.user.id, account, { ...req.query, limit: csv ? CSV_MAX : PAGE });
    if (!csv) return res.json(d);
    res.set('Cache-Control', 'private, no-store').type('text/csv').attachment(`brightolio-fills-${account.replace(/[^\w-]/g, '-')}.csv`).send(fillsCsv(d.fills));
  });
  r.get('/orders/warm', requireUser, async (req, res) => { slow(req, 'ordwarm', 40); const a = must(req); if (isAlpaca(a)) await (await requireTradingFor(req.user.id, a)).clock().catch(() => {}); res.json({ ok: true }); });
  r.post('/orders/cancel', requireUser, async (req, res) => { slow(req, 'ordcancel', 60); const a = must(req), s = symOf(req.body?.symbol), n = await cancelFor(req.user.id, a, s); await audit(req.user.id, 'orders_cancelled', { account: a, symbol: s || null, count: n }, req.ip); res.json({ cancelled: n, symbol: s || null }); });
  r.post('/positions/close-symbol', requireUser, async (req, res) => {
    slow(req, 'closesym', 30); const a = must(req), s = symOf(req.body?.symbol); if (!s || !(validSymbol(s) || s.includes('/') || /\d{6}[CP]\d{8}$/.test(s))) throw bad('Which symbol?');
    if (await manualAccount(req.user.id, a)) throw bad('You confirm every order in this account yourself: close it with the trade ticket.', 409);
    const x = await closeSymbol(req.user.id, a, s); await audit(req.user.id, 'position_closed', { account: a, symbol: s, cancelled: x.cancelled }, req.ip); res.json(x);
  });
  return r;
}
