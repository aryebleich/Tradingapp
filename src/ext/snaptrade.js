// SNAP-01: more brokers through SnapTrade (snaptrade.com), for Pro members. The member signs in on SnapTrade's own
// page; Brightolio never sees the broker password. Every order is shown with its estimated cost and fees and is sent
// only after the member confirms that exact order, so automations can't use these accounts.
// Off for members until the switch in Admin → Security → Legal gates is on; admins can try it once the keys are saved.
//   registerUser → login (a link that lasts 5 minutes) → the member signs in → /app?snap=<state>&status=…&connection_id=…
// A new connection counts only when it comes back in the browser of the member who started it (one-time state). A link
// sent to somebody else therefore never gives the sender that person's account; what isn't finished is removed.
// SnapTrade's keys and each member's secret stay on the server. Members are known there by a random ID, not an email.
import express from 'express';
import crypto from 'node:crypto';
import { all, one, run, now, audit } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt, sha256, safeEqual, randomToken } from '../core/crypto.js';
import { startState, finishState } from '../core/connect-state.js';
import { legalGate } from '../core/legal-gates.js';
import { isPaid } from '../trading/fees.js';
import { toolFor } from '../admin/brokertools.js';
import { holdingsChanged, isHot, onHoldings } from '../trading/holdings-changed.js';

const env = k => String(process.env[k] || '').trim();
const bad = (m, status = 400, more = {}) => Object.assign(new Error(m), { status, ...more });
const API = () => env('SNAPTRADE_API_URL') || 'https://api.snaptrade.com';
const OFF = 'Linking more brokers is not available yet.', BUSY = 'The broker link service is not answering right now. Please try again in a few minutes.';
const PENDING_MS = 30 * 60e3, PREVIEW_MS = 4.5 * 60e3, GRACE_MS = 3 * 864e5, SYNC_MS = 6 * 3600e3, MAX_CONNS = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSnap = a => /^snap:\d{1,9}$/.test(String(a));
const rowId = account => +String(account).slice(5);
export const snapReady = () => !!(env('SNAPTRADE_CLIENT_ID') && env('SNAPTRADE_CONSUMER_KEY'));
export const snapFor = user => snapReady() && (user?.role === 'admin' || legalGate('snapTrade'));
const pro = () => bad('Linking more brokers is part of Pro.', 402, { upgrade: true, feature: 'More brokers' });

// ---------- the API ----------
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
const mac = (text, key) => crypto.createHmac('sha256', key).update(text).digest('base64');
/** SnapTrade's request signature: the body, path and query as JSON with sorted keys. */
export const signature = (content, path, query, key) => mac(JSON.stringify(sorted({ content, path, query })), encodeURI(key));
async function call(method, path, { query = {}, body = null, user = null, wait = 15000 } = {}) {
  const q = new URLSearchParams({ ...query, clientId: env('SNAPTRADE_CLIENT_ID'), timestamp: String(Math.round(now() / 1000)), ...(user ? { userId: user.uid, userSecret: user.secret } : {}) }).toString();
  let r, d;
  try {
    r = await fetch(`${API()}${path}?${q}`, { method, redirect: 'error', signal: AbortSignal.timeout(wait), body: body ? JSON.stringify(body) : undefined,
      headers: { Accept: 'application/json', 'User-Agent': 'Brightolio/1.0', Signature: signature(body, path, q, env('SNAPTRADE_CONSUMER_KEY')), ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    d = await r.json().catch(() => null);
  } catch (e) { console.warn(`snaptrade ${method} ${path.split('/')[1]}: ${e.name}`); throw bad(BUSY, 502, { noAnswer: true }); }
  if (r.ok) return d;
  const why = String([d?.detail, d?.message, d?.default_detail, d?.error].find(x => typeof x === 'string' && x) || '').replace(/[<>]/g, '').slice(0, 240);
  console.warn(`snaptrade ${method} ${path.split('/')[1]}: http ${r.status} ${String(d?.code ?? d?.status_code ?? '').slice(0, 12)}`);
  throw Object.assign(bad(r.status === 401 || r.status === 403 || r.status === 429 || r.status >= 500 || !why ? BUSY : why, r.status === 429 || r.status >= 500 ? 502 : r.status === 404 ? 404 : 409), { http: r.status, why });
}
const list = d => (Array.isArray(d) ? d : Array.isArray(d?.results) ? d.results : []);
const text = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[<>]/g, '').trim().slice(0, n) : '');
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

// ---------- brokers ----------
// Linked directly at no cost to anyone, so they are never offered here.
const DIRECT = /alpaca|schwab|tradestation|tastytrade|tastyworks|tradier/i;
const FIRST = ['fidelity', 'robinhood', 'webull', 'e*trade', 'etrade', 'interactive brokers', 'vanguard', 'coinbase', 'public', 'kraken'];
let brokerList = null;
const siteUrl = v => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.port ? u.href : null; } catch { return null; } };
export async function brokers() {
  const key = sha256(env('SNAPTRADE_CLIENT_ID') + API());
  const age = brokerList?.key === key ? now() - brokerList.at : Infinity; if (age < 3600e3) return brokerList.v; // an hour, so "May have problems" is not old news
  let got; try { got = await call('GET', '/brokerages'); } catch (e) { if (age < 6 * 3600e3) return brokerList.v; throw e; }
  const rank = n => { const i = FIRST.findIndex(f => n.toLowerCase().startsWith(f)); return i < 0 ? 99 : i; };
  const v = list(got).filter(b => b?.enabled !== false && !b?.maintenance_mode && /^[A-Z0-9][A-Z0-9_-]{0,60}$/i.test(b?.slug || '') && !DIRECT.test(`${b.slug} ${b.name}`))
    .map(b => ({ slug: b.slug, name: text(b.display_name) || text(b.name) || b.slug, trade: b.allows_trading === true, degraded: b.is_degraded === true, url: siteUrl(b.url) })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  brokerList = { key, at: now(), v };
  return v;
}

// ---------- the member at SnapTrade ----------
const keyId = () => sha256('snap:' + env('SNAPTRADE_CLIENT_ID')).slice(0, 16);
async function snapUser(userId) {
  const r = await one('SELECT * FROM snap_users WHERE user_id = ?', userId);
  if (!r || r.client !== keyId()) return null; // linked under other keys (test keys, for one)
  const secret = tryDecrypt(r.secret, 'SnapTrade member');
  return secret ? { uid: r.uid, secret, syncedAt: r.synced_at } : null;
}
/** Asks SnapTrade to delete a member. What fails is kept and tried again, because a member left there costs money. */
async function deleteThere(uid, client = keyId()) {
  await run('INSERT INTO snap_gone (uid, client, at) VALUES (?,?,?) ON CONFLICT DO NOTHING', uid, client, now());
  if (!snapReady() || client !== keyId()) return false;
  try { await call('DELETE', '/snapTrade/deleteUser', { query: { userId: uid } }); } catch (e) { if (e.http !== 404) return false; }
  await run('DELETE FROM snap_gone WHERE uid = ?', uid); return true;
}
export async function forget(userId) {
  const r = await one('SELECT uid, client FROM snap_users WHERE user_id = ?', userId);
  for (const t of ['snap_previews', 'snap_accounts', 'snap_conns', 'snap_users']) await run(`DELETE FROM ${t} WHERE user_id = ?`, userId);
  if (r) await deleteThere(r.uid, r.client);
  return !!r;
}
async function register(userId) {
  const have = await snapUser(userId); if (have) return have;
  await forget(userId);
  const uid = crypto.randomUUID(), d = await call('POST', '/snapTrade/registerUser', { body: { userId: uid } });
  if (!d?.userSecret) throw bad(BUSY, 502);
  const put = await run('INSERT INTO snap_users (user_id, uid, secret, client, created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', userId, uid, encrypt(String(d.userSecret)), keyId(), now());
  if (!put.changes) await deleteThere(uid); // two clicks at once: the first one counts
  return snapUser(userId);
}

// ---------- connections and accounts ----------
/** Reads the member's connections and accounts again and keeps them in step. finishing: the connection a member is
 *  confirming right now. SnapTrade gives the same login its first connection back, so that one can be an old unfinished
 *  try, and must not be cleaned up here. Returns how many accounts of another kind (a bank account) each connection has. */
export async function sync(userId, finishing = null) {
  const u = await snapUser(userId); if (!u) return false;
  const conns = list(await call('GET', '/authorizations', { user: u })).filter(c => UUID.test(c?.id || '')), t = now();
  for (const c of conns) {
    const before = await one('SELECT * FROM snap_conns WHERE id = ?', c.id), off = c.disabled ? 1 : 0;
    if (before && before.user_id !== userId) continue;
    await run(`INSERT INTO snap_conns (id, user_id, slug, broker, trade, disabled, confirmed, created_at) VALUES (?,?,?,?,?,?,0,?)
      ON CONFLICT(id) DO UPDATE SET broker = excluded.broker, trade = excluded.trade, disabled = excluded.disabled`,
    c.id, userId, text(c.brokerage?.slug, 60), text(c.brokerage?.display_name) || text(c.brokerage?.name) || 'Broker', c.type === 'trade' ? 1 : 0, off, t);
    if (before?.confirmed && !before.disabled && off) await tell(userId, `Your ${before.broker} link needs you to sign in again. Open Brokerages and tap Reconnect.`);
  }
  const ids = new Set(conns.map(c => c.id));
  for (const r of await all('SELECT id FROM snap_conns WHERE user_id = ?', userId)) if (!ids.has(r.id)) await dropRows(userId, r.id);
  // A sign-in nobody finished in the member's own browser.
  for (const r of await all('SELECT id FROM snap_conns WHERE user_id = ? AND confirmed = 0 AND created_at < ?', userId, t - PENDING_MS)) if (r.id !== finishing) await removeConn(userId, r.id).catch(() => {});
  const mine = new Set((await all('SELECT id FROM snap_conns WHERE user_id = ? AND confirmed = 1', userId)).map(r => r.id));
  const done = () => run('UPDATE snap_users SET synced_at = ? WHERE user_id = ?', now(), userId); // only when everything was read
  const seen = new Set(), others = {};
  if (!mine.size) { await done(); return { others }; }
  const got = list(await call('GET', '/accounts/all', { user: u })).filter(a => mine.has(a?.connection_id));
  // That list can lag behind a new connection, so one without accounts is asked for its own.
  for (const c of conns) if (mine.has(c.id) && !c.disabled && !got.some(a => a.connection_id === c.id)) {
    const own = await call('GET', `/connections/${encodeURIComponent(c.id)}/accounts`, { user: u }).catch(e => { console.warn('snaptrade accounts of a connection:', e.http || e.message); return []; });
    got.push(...list(own).map(a => ({ ...a, connection_id: c.id })));
  }
  for (const a of got) {
    if (!UUID.test(a.id || '')) continue;
    if (a.kind !== 'investment') { others[a.connection_id] = (others[a.connection_id] || 0) + 1; continue; }
    seen.add(a.id);
    await run(`INSERT INTO snap_accounts (user_id, conn_id, account_id, name, mask, paper, created_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(user_id, account_id) DO UPDATE SET conn_id = excluded.conn_id, name = excluded.name, mask = excluded.mask, paper = excluded.paper`,
    userId, a.connection_id, a.id, text(a.display_name, 60) || 'Account', text(a.masked_account_number).replace(/[^a-z0-9]/gi, '').slice(-4) || null, a.is_paper ? 1 : 0, t);
  }
  // An empty list right after linking only means SnapTrade is still reading the broker.
  if (seen.size) for (const r of await all('SELECT id, account_id FROM snap_accounts WHERE user_id = ?', userId)) if (!seen.has(r.account_id)) await run('DELETE FROM snap_accounts WHERE id = ?', r.id);
  await run('INSERT INTO snap_months (month, member) VALUES (?,?) ON CONFLICT DO NOTHING', new Date(t).toISOString().slice(0, 7), userId);
  await done(); return { others };
}
const tell = (userId, msg) => import('../messaging/notify-user.js').then(m => m.notifyUser(userId, msg)).catch(e => console.warn('snaptrade notice', e.message));
async function dropRows(userId, connId) {
  await run('DELETE FROM snap_accounts WHERE user_id = ? AND conn_id = ?', userId, connId);
  await run('DELETE FROM snap_conns WHERE user_id = ? AND id = ?', userId, connId);
}
async function removeConn(userId, connId) {
  const u = await snapUser(userId);
  if (u) await call('DELETE', `/connection/${encodeURIComponent(connId)}`, { user: u }).catch(e => { if (e.http !== 404) throw e; });
  await dropRows(userId, connId);
}
const ROW = 'SELECT a.*, c.broker, c.trade, c.disabled FROM snap_accounts a JOIN snap_conns c ON c.id = a.conn_id AND c.user_id = a.user_id WHERE c.confirmed = 1';
const nameOf = r => `${r.broker}${r.mask ? ' …' + r.mask : ''}`;
/** For the account pickers. manual: orders need the member's own confirmation, so automations leave them out. */
export async function snapAccounts(userId) {
  if (!snapReady()) return [];
  const u = await one('SELECT id, role, plan, plan_status FROM users WHERE id = ?', userId);
  if (!snapFor(u) || !isPaid(u) || !(await snapUser(userId))) return [];
  return (await all(ROW + ' AND a.user_id = ? ORDER BY a.id', userId)).map(r => ({ id: 'snap:' + r.id, name: nameOf(r), live: !r.paper, connected: true, manual: true, viewOnly: !r.trade }));
}
async function need(userId, account) {
  const u = await one('SELECT id, role, plan, plan_status FROM users WHERE id = ?', userId);
  if (!snapFor(u)) throw bad(OFF, 403);
  if (!isPaid(u)) throw pro();
  const row = isSnap(account) ? await one(ROW + ' AND a.user_id = ? AND a.id = ?', userId, rowId(account)) : null, user = row && await snapUser(userId);
  if (!user) throw bad('That broker account is not linked. Open Brokerages to link it.', 409);
  if (row.disabled) throw bad(`${row.broker} needs you to sign in again. Open Brokerages and tap Reconnect.`, 409);
  return { row, user, u, path: `/accounts/${encodeURIComponent(row.account_id)}` };
}

// ---------- balances, positions, orders ----------
const kept = new Map(); // read again after 10 seconds (3 just after an order), so a page that asks three times costs one call
async function cached(key, fn, hot = false) {
  const h = kept.get(key); if (h && now() - h.at < (hot ? 3e3 : 10e3)) return structuredClone(await h.p);
  if (kept.size > 1000) kept.clear();
  const p = fn(); kept.set(key, { at: now(), p }); p.catch(() => kept.delete(key));
  return structuredClone(await p);
}
const dropCopies = account => { for (const k of ['s:', 'o:']) kept.delete(k + account); }; onHoldings((_, a) => dropCopies(a));
const clear = (account, userId) => { dropCopies(account); if (userId) holdingsChanged(userId, account); }; // POSCL-01: the other processes too
const SHARES = new Set(['stock', 'etf', 'adr', 'cef', 'preferred_stock', 'mutualfund']);
const symOf = i => text(i?.symbol, 40).toUpperCase().replace(/\s+/g, '');
const dollars = (rows, cur) => { const m = (Array.isArray(rows) ? rows : []).filter(x => x?.currency === cur); return m.length ? num(m[0].amount) : null; };
async function readSummary({ row, user, path }) {
  const [b, p] = await Promise.all([call('GET', path + '/balances/v2', { user }), call('GET', path + '/positions/all', { user })]);
  const cur = text(b?.net_value?.currency, 5) || 'USD', cash = dollars(b?.cash, cur) ?? 0;
  const positions = list(p).filter(x => num(x?.units) && x.instrument?.kind !== 'cash' && symOf(x.instrument)).slice(0, 1000).map(x => {
    const qty = num(x.units), price = num(x.price) ?? 0, avg = num(x.cost_basis), m = /option/.test(x.instrument.kind) ? num(x.instrument.multiplier) || 100 : 1;
    return { symbol: symOf(x.instrument), qty, avgPrice: avg ?? price, price, value: qty * price * m, pnl: avg == null ? 0 : (price - avg) * qty * m, ...(SHARES.has(x.instrument.kind) ? {} : { kind: x.instrument.kind }) };
  });
  return { equity: num(b?.net_value?.amount) ?? cash + positions.reduce((s, x) => s + x.value, 0), cash, buyingPower: dollars(b?.buying_power, cur) ?? cash, positions, currency: cur, viewOnly: !row.trade };
}
const STATUS = { EXECUTED: 'filled', PARTIAL: 'partially filled', PARTIALLY_EXECUTED: 'partially filled', CANCELED: 'canceled', PARTIAL_CANCELED: 'partly filled, rest canceled', CANCEL_PENDING: 'canceling', REJECTED: 'rejected', FAILED: 'rejected', EXPIRED: 'expired', AWAITING_USER_APPROVAL: 'approve it in your broker\'s app' };
const statusOf = s => STATUS[s] || 'open';
async function readOrders({ user, path }) {
  return list(await call('GET', path + '/orders/all', { user })).slice(0, 100).map(o => {
    const leg = o.legs?.[0] || {}, status = statusOf(o.status);
    return { id: text(o.brokerage_order_id, 120), symbol: o.legs?.length > 1 ? symOf(leg.instrument) + ' +' + (o.legs.length - 1) : symOf(leg.instrument), side: /SELL/i.test(leg.action) ? 'sell' : 'buy', qty: num(o.total_quantity) ?? num(leg.total_quantity),
      status, price: num(o.execution_price) ?? num(leg.execution_price), limit: num(o.order_type?.limit_price), stop: num(o.order_type?.stop_price), at: o.time_placed || o.time_updated || null, canCancel: ['open', 'partially filled'].includes(status) };
  });
}
/** The account's money and share movements from one day to another, oldest first (BTOOL-01). SnapTrade refreshes them once a day. */
export async function transactions(userId, account, from, to) {
  const a = await need(userId, account), out = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const d = await call('GET', a.path + '/transactions', { user: a.user, query: { startDate: from, endDate: to, offset: String(offset), limit: '1000' }, wait: 30000 }), rows = Array.isArray(d?.data) ? d.data : null;
    if (!rows) throw bad(BUSY, 502);
    out.push(...rows); if (rows.length < 1000 || out.length >= (num(d.pagination?.total) ?? Infinity)) break;
  }
  return out.reverse().map(x => {
    let at = Date.parse(x?.date || ''); if (!Number.isFinite(at)) return null;
    const plain = at % 864e5 === 0, day = plain ? new Date(at).toISOString().slice(0, 10) : nyTime(at).day; if (plain) at += 16 * 36e5; // only a date: midday in New York
    const i = x.instrument, cur = text(x.priced_in?.symbol || x.priced_in?.currency || x.priced_in?.code, 5), usdOnly = !cur || cur === 'USD';
    return { type: text(x.type, 40).toUpperCase(), day, at, symbol: usdOnly && i && (SHARES.has(i.kind) || i.kind === 'crypto') ? symOf(i) : null, qty: num(x.units) ?? 0, price: num(x.price) ?? 0, amount: num(x.amount) ?? 0 };
  }).filter(Boolean);
}
/** withExt() for a SnapTrade account: the same shape as the other brokers' adapters. */
export async function adapter(userId, account) {
  const a = await need(userId, account);
  return [{ id: account, name: nameOf(a.row), shorts: false, summary: async () => ({ ...await cached('s:' + account, () => readSummary(a), isHot(a.u.id, account)), stops: !!a.row.trade && toolFor('stopOrders', a.u) }), orders: () => cached('o:' + account, () => readOrders(a)), place: () => { throw bad('Confirm this order first', 409); } }, { live: !a.row.paper }];
}

// ---------- orders: review, confirm, send ----------
const usd = v => '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** First step of placeOrder(): only the member's own order from the site, and only what these brokers take. */
export async function gateOrder(userId, account, order, source) {
  if (source !== 'web') throw bad('You confirm every order in this account yourself, so automations, texts and "close all" can\'t trade in it. Place it from the order ticket.', 409);
  if (order.snapConfirm !== undefined) {
    const p = await one('SELECT * FROM snap_previews WHERE id = ? AND user_id = ? AND account = ? AND used = 0', sha256(String(order.snapConfirm)), userId, account);
    if (!p || p.exp < now()) throw bad('That review is out of date. Review the order again.', 409);
    return { ...JSON.parse(p.body), snapPreview: p };
  }
  const stops = ['stop', 'stop_limit'].includes(order.type);
  if (stops && !toolFor('stopOrders', await one('SELECT id, role FROM users WHERE id = ?', userId))) throw bad('This account takes market and limit orders here. Use your broker\'s own app for stop orders.');
  if (order.type && !stops && !['market', 'limit'].includes(order.type)) throw bad('This account takes market, limit and stop orders here. Use your broker\'s own app for other types.');
  if (order.order_class === 'bracket' || order.extended_hours || ['opg', 'cls'].includes(order.time_in_force)) throw bad('This account takes single orders in regular hours here, without an attached target or stop.');
  return { symbol: order.symbol, side: order.side, qty: order.qty, notional: order.notional, type: stops || order.type === 'limit' ? order.type : 'market', limit_price: order.limit_price, ...(stops ? { stop_price: order.stop_price } : {}), time_in_force: order.time_in_force === 'gtc' ? 'gtc' : 'day', why: order.why, allowWashSale: order.allowWashSale === true };
}
/** Asks the broker what the order would cost and stops there: the error carries the review the member must confirm. */
export async function review(userId, account, o, lastPrice) {
  const a = await need(userId, account);
  if (!a.row.trade) throw bad(`${a.row.broker} is linked to view only. To trade, link it again with "View and trade" if the broker allows it.`, 409);
  if (/[/]/.test(o.symbol)) throw bad('Crypto orders are not available in this account here yet.');
  const isStop = ['stop', 'stop_limit'].includes(o.type), limit = ['limit', 'stop_limit'].includes(o.type) ? +o.limit_price : null, stop = isStop ? +o.stop_price : null;
  if (limit !== null && !(limit > 0)) throw bad('Enter the limit price'); if (isStop && !(stop > 0)) throw bad('Enter the stop price');
  if (isStop) { // on the wrong side of the market a stop would trade at once
    const last = await lastPrice(o.symbol);
    if (o.side === 'sell' ? stop >= last : stop <= last) throw bad(`${o.symbol} is at about ${usd(last)}. A ${o.side} stop goes ${o.side === 'sell' ? 'below' : 'above'} the price, or it would trade right away.`);
    if (limit !== null && (o.side === 'sell' ? limit > stop : limit < stop)) throw bad(o.side === 'sell' ? 'Set the limit at or below the stop, or the sale may never happen.' : 'Set the limit at or above the stop, or the buy may never happen.');
  }
  const price = limit || stop || await lastPrice(o.symbol), qty = o.qty > 0 ? +o.qty : Math.floor(o.notional / price);
  if (!Number.isInteger(qty)) throw bad('This account takes whole shares only here.');
  if (!(qty >= 1)) throw bad('Amount is less than one share');
  if (o.side === 'sell') {
    const held = (await readSummary(a)).positions.find(p => p.symbol === o.symbol && !p.kind)?.qty || 0;
    if (qty > held) throw bad(held > 0 ? `You can sell up to ${held} ${o.symbol} in this account.` : `You do not own any ${o.symbol} in this account.`, 409);
  }
  const uni = list(await call('POST', a.path + '/symbols', { user: a.user, body: { substring: o.symbol } })).find(s => (s?.symbol === o.symbol || s?.raw_symbol === o.symbol) && (s.currency?.code || 'USD') === 'USD' && UUID.test(s.id || ''));
  if (!uni) throw bad(`${a.row.broker} does not list ${o.symbol} for this account.`, 404);
  const sent = { account_id: a.row.account_id, action: o.side === 'sell' ? 'SELL' : 'BUY', universal_symbol_id: uni.id, order_type: isStop ? (limit ? 'StopLimit' : 'Stop') : limit ? 'Limit' : 'Market', time_in_force: (limit || isStop) && o.time_in_force === 'gtc' ? 'GTC' : 'Day', price: limit, stop, units: qty };
  let trade = null, fees = null, fx = null, cash = null, note = null;
  try {
    const d = await call('POST', '/trade/impact', { user: a.user, body: sent, wait: 25000 }), i = list(d?.trade_impacts)[0] || {};
    if (UUID.test(d?.trade?.id || '')) trade = d.trade.id;
    fees = num(i.estimated_commission); fx = num(i.forex_fees); cash = num(d?.combined_remaining_balance?.cash) ?? num(i.remaining_cash);
  } catch (e) {
    if (!e.http || e.http === 401 || e.http === 403 || e.http === 429 || e.http >= 500) throw e;
    note = `${a.row.broker} gave no estimate for this order${e.why ? ` (${e.why})` : ''}. Its fees and the cash left are not known.`;
  }
  const token = randomToken(24), body = { symbol: o.symbol, side: o.side, qty, type: o.type || 'market', ...(limit ? { limit_price: limit } : {}), ...(stop ? { stop_price: stop } : {}), time_in_force: sent.time_in_force.toLowerCase(), why: o.why, allowWashSale: o.allowWashSale };
  await run('DELETE FROM snap_previews WHERE exp < ?', now() - 864e5);
  await run('INSERT INTO snap_previews (id, user_id, account, trade_id, body, sent, exp) VALUES (?,?,?,?,?,?,?)', sha256(token), userId, account, trade, JSON.stringify(body), JSON.stringify(sent), now() + PREVIEW_MS);
  const cost = qty * price;
  throw bad('Review this order and confirm it. Nothing was sent.', 409, { snapReview: { token, broker: nameOf(a.row), live: !a.row.paper, symbol: o.symbol, side: o.side, qty, type: body.type, tif: sent.time_in_force === 'GTC' ? 'Good till canceled' : 'Today only', limit, stop: stop ? usd(stop) : null,
    price: usd(price), amount: usd(cost), fees: fees == null ? null : usd(fees), fx: fx ? usd(fx) : null, total: fees == null ? null : usd(o.side === 'buy' ? cost + fees + (fx || 0) : cost - fees - (fx || 0)), cash: cash == null ? null : usd(cash), note, minutes: 4, raw: { amount: cost, fees: fees == null ? null : fees + (fx || 0) } } });
}
/** Sends the order the member confirmed. Each review works once, so a double tap can't buy twice. */
export async function send(userId, account, preview) {
  const a = await need(userId, account);
  if (!(await run('UPDATE snap_previews SET used = 1 WHERE id = ? AND user_id = ? AND account = ? AND used = 0 AND exp > ?', preview.id, userId, account, now())).changes) throw bad('That review was already used or is out of date. Review the order again.', 409);
  const o = JSON.parse(preview.body), wait = 30000;
  let r;
  try {
    r = preview.trade_id ? await call('POST', `/trade/${encodeURIComponent(preview.trade_id)}`, { user: a.user, body: { wait_to_confirm: true }, wait })
      : await call('POST', '/trade/place', { user: a.user, body: { ...JSON.parse(preview.sent), client_order_id: crypto.randomUUID() }, wait });
  } catch (e) {
    clear(account, userId);
    if (e.noAnswer || e.http >= 500) throw bad(`${a.row.broker} did not answer, so this order may or may not have gone through. Look at your orders there before you send it again.`, 502);
    throw e;
  }
  clear(account, userId);
  const status = statusOf(r?.status), price = num(r?.execution_price);
  if (status === 'rejected') throw bad(`${a.row.broker} refused this order.`, 409);
  if (status !== 'filled' && r?.brokerage_order_id && toolFor('fillNotice', a.u)) await run('INSERT OR IGNORE INTO snap_watch (account, order_id, user_id, symbol, side, qty, at) VALUES (?,?,?,?,?,?,?)', account, text(r.brokerage_order_id, 120), userId, o.symbol, o.side, o.qty, now()).catch(() => {});
  return { id: text(r?.brokerage_order_id, 120) || null, status, symbol: o.symbol, side: o.side, qty: o.qty, broker: account, live: !a.row.paper, ...(status === 'filled' && price > 0 ? { price } : {}), ...(o.limit_price || o.stop_price ? { type: o.type, ...(o.limit_price ? { limitPrice: o.limit_price } : {}), ...(o.stop_price ? { stopPrice: o.stop_price } : {}) } : {}) };
}

// ---------- orders left waiting at the broker (SNAP-02) ----------
const ENDED = { filled: 'was filled', canceled: 'was canceled', 'partly filled, rest canceled': 'was filled in part, and the rest was canceled', rejected: 'was refused by the broker', expired: 'ended without a fill' };
/** Every 10 minutes: a member hears once when an order they left at a linked broker is filled or ended. */
export async function watchOrders({ notify } = {}) {
  if (!snapReady()) return 0; let n = 0;
  await run("DELETE FROM snap_watch WHERE at < ? OR account NOT IN (SELECT 'snap:' || id FROM snap_accounts)", now() - 100 * 864e5);
  for (const g of await all('SELECT account, user_id FROM snap_watch GROUP BY account, user_id ORDER BY MIN(at) LIMIT 300')) {
    try {
      const a = await need(g.user_id, g.account); if (!toolFor('fillNotice', a.u)) continue;
      const list = new Map((await readOrders(a)).map(o => [o.id, o]));
      for (const w of await all('SELECT * FROM snap_watch WHERE account = ? AND user_id = ?', g.account, g.user_id)) {
        const o = list.get(w.order_id), how = o && ENDED[o.status]; if (!how || !(await run('DELETE FROM snap_watch WHERE account = ? AND order_id = ?', w.account, w.order_id)).changes) continue;
        notify ||= (await import('../messaging/webpush.js')).pushToUser; clear(g.account, g.user_id); n++;
        await notify(g.user_id, { title: `${w.side === 'sell' ? 'Sell' : 'Buy'} order ${o.status === 'filled' ? 'filled' : 'ended'}: ${w.symbol}`, body: `Your order to ${w.side} ${w.qty} ${w.symbol} at ${nameOf(a.row)} ${how}${o.price > 0 && /fill/.test(o.status) ? ` at ${usd(o.price)}` : ''}.`, url: '/app#/orders', kind: 'orders' }).catch(() => {});
      }
    } catch (e) { console.warn('snaptrade orders', g.user_id, e.message); }
  }
  return n;
}

// ---------- webhooks ----------
/** SnapTrade signs the body with the consumer key. The message is only a hint: the data is always read from the API. */
export function webhookOk(raw, header) {
  const key = env('SNAPTRADE_CONSUMER_KEY'), sig = String(header || ''); if (!key || !sig || !raw?.length) return null;
  let d; try { d = JSON.parse(raw.toString('utf8')); } catch { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  // As it was sent, or as JSON with sorted keys, the way their request signatures are made. Both need the key.
  const ok = [raw, JSON.stringify(sorted(d))].some(t => safeEqual(sig, mac(t, key)));
  const age = now() - Date.parse(d.eventTimestamp); // a late retry is fine (it starts after 30 minutes); an old copy is not
  return ok && d.clientId === env('SNAPTRADE_CLIENT_ID') && age < 2 * 864e5 && age > -10 * 60e3 ? d : null;
}
export async function snapWebhook(req, res) {
  const d = webhookOk(Buffer.isBuffer(req.body) ? req.body : null, req.headers.signature);
  if (!d) return res.status(401).send('bad signature');
  const id = text(d.webhookId, 80) || sha256(req.body).slice(0, 40), first = (await run('INSERT INTO snap_events (id, type, at) VALUES (?,?,?) ON CONFLICT DO NOTHING', id, text(d.eventType, 60), now())).changes;
  res.send('ok');
  if (!first || !/^(CONNECTION_|NEW_ACCOUNT|ACCOUNT_)/.test(d.eventType || '')) return;
  const u = await one('SELECT user_id FROM snap_users WHERE uid = ?', text(d.userId, 80));
  if (u) { for (const a of await all('SELECT id FROM snap_accounts WHERE user_id = ?', u.user_id)) clear('snap:' + a.id, u.user_id); if (!/HOLDINGS/.test(d.eventType)) await sync(u.user_id).catch(e => console.warn('snaptrade webhook sync', e.message)); }
}

// ---------- upkeep (src/core/jobs.js, every 30 minutes) ----------
export async function snapUpkeep(t = now()) {
  if (!snapReady()) return 0;
  let n = 0;
  await run('DELETE FROM snap_events WHERE at < ?', t - 30 * 864e5);
  for (const g of await all('SELECT uid, client FROM snap_gone WHERE client = ? LIMIT 20', keyId())) if (await deleteThere(g.uid, g.client)) n++;
  for (const r of await all('SELECT s.user_id, s.synced_at, s.unpaid_at, u.role, u.plan, u.plan_status FROM snap_users s JOIN users u ON u.id = s.user_id WHERE s.client = ?', keyId())) {
    try {
      if (isPaid(r)) {
        if (r.unpaid_at) await run('UPDATE snap_users SET unpaid_at = NULL WHERE user_id = ?', r.user_id);
        const waiting = await one('SELECT 1 x FROM snap_conns WHERE user_id = ? AND confirmed = 0 AND created_at < ?', r.user_id, t - PENDING_MS);
        // Linked in the last days and still without accounts: read again every time, not only every six hours.
        const empty = await one('SELECT 1 x FROM snap_conns c WHERE c.user_id = ? AND c.confirmed = 1 AND c.disabled = 0 AND c.created_at > ? AND NOT EXISTS (SELECT 1 FROM snap_accounts a WHERE a.conn_id = c.id)', r.user_id, t - 3 * 864e5);
        if (waiting || empty || t - (r.synced_at || 0) > SYNC_MS) { await sync(r.user_id); n++; }
      } else if (!r.unpaid_at) await run('UPDATE snap_users SET unpaid_at = ? WHERE user_id = ?', t, r.user_id);
      else if (t - r.unpaid_at > GRACE_MS) {
        const had = await one('SELECT 1 x FROM snap_conns WHERE user_id = ? AND confirmed = 1', r.user_id);
        await forget(r.user_id); await audit(r.user_id, 'snaptrade_ended', { why: 'plan' }, null); n++;
        if (had) await tell(r.user_id, 'Your Pro plan ended, so the broker links that need Pro were removed from Brightolio. Your broker accounts are not changed.');
      }
    } catch (e) { console.warn('snaptrade upkeep', r.user_id, e.message); }
  }
  return n;
}

// ---------- pages ----------
async function view(user, others = {}) {
  if (!snapFor(user)) return { on: false };
  const paid = isPaid(user), conns = paid ? await all('SELECT * FROM snap_conns WHERE user_id = ? AND confirmed = 1 ORDER BY created_at', user.id) : [], rows = paid ? await all(ROW + ' AND a.user_id = ? ORDER BY a.id', user.id) : [];
  let offered = [], down = false; try { offered = await brokers(); } catch { down = true; }
  return { on: true, paid, down, brokers: offered.map(({ slug, name, trade }) => ({ slug, name, trade })), ...(user.role === 'admin' && !legalGate('snapTrade') ? { note: 'Only admins see this card until "More brokers (SnapTrade)" is on in Admin → Security → Legal gates.' } : {}),
    links: conns.map(c => ({ id: c.id, broker: c.broker, slug: c.slug, trade: !!c.trade, broken: !!c.disabled, ...(rows.some(r => r.conn_id === c.id) || c.disabled ? {} : { loading: !others[c.id], other: others[c.id] || 0 }), accounts: rows.filter(r => r.conn_id === c.id).map(r => ({ id: 'snap:' + r.id, name: r.name, mask: r.mask, paper: !!r.paper })) })) };
}
export const snapRouter = (() => { // mounted under /api/snaptrade
  const r = express.Router(); r.use(requireUser);
  const open = req => { if (!snapFor(req.user)) throw bad(OFF, 403); if (!isPaid(req.user)) throw pro(); };
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.post('/start', async (req, res) => {
    open(req);
    if (!rateLimit('snap:' + req.user.id, 15, 3600e3)) throw bad('Too many tries. Wait a little and try again.', 429);
    const b = (await brokers()).find(x => x.slug === req.body?.broker); if (!b) throw bad('Pick a broker from the list');
    const trade = req.body?.access === 'trade'; if (trade && !b.trade) throw bad(`${b.name} can be viewed here, not traded.`);
    if ((await one('SELECT COUNT(*) n FROM snap_conns WHERE user_id = ? AND confirmed = 1', req.user.id)).n >= MAX_CONNS) throw bad(`Up to ${MAX_CONNS} linked brokers`);
    const u = await register(req.user.id), state = await startState(req.user.id, 'snap');
    // An earlier try with the same login comes back as the same connection: it counts as new again.
    await run('UPDATE snap_conns SET created_at = ? WHERE user_id = ? AND confirmed = 0', now(), req.user.id);
    // The Android app opens the sign-in in a browser tab, which may not be signed in here: the page there hands it back.
    const app = /Brightolio(?:App|Android)\//.test(req.get('user-agent') || '') ? '&from=app' : '';
    const site = (env('PUBLIC_URL') || 'http://localhost:3000').replace(/\/$/, '');
    const d = await call('POST', '/snapTrade/login', { user: u, body: { broker: b.slug, connectionType: trade ? 'trade' : 'read', immediateRedirect: true, customRedirect: `${site}/app?snap=${state}${app}`, darkMode: true } });
    let url; try { url = new URL(d?.redirectURI); } catch { throw bad(BUSY, 502); }
    if (url.protocol !== 'https:' && !env('SNAPTRADE_API_URL')) throw bad(BUSY, 502);
    await audit(req.user.id, 'brokerage_link_started', { broker: 'snaptrade', name: b.name, app: !!app }, req.ip);
    res.json({ url: url.href });
  });
  r.post('/finish', async (req, res) => {
    open(req);
    if (!rateLimit('snapf:' + req.user.id, 60, 3600e3)) throw bad('Too many tries. Wait a little and try again.', 429);
    const id = String(req.body?.connection || ''), good = String(req.body?.status || '').toUpperCase() === 'SUCCESS' && UUID.test(id);
    const no = why => audit(req.user.id, 'brokerage_link_unfinished', { broker: 'snaptrade', why }, req.ip);
    const state = String(req.body?.state || ''); let s = await finishState(state, req.user.id, ['snap'], { peek: true });
    // Not listed there yet, or no answer: the page asks again, and the one-time state is still unused.
    if (good && !s.why) {
      try { await sync(req.user.id, id); } catch (e) { console.warn('snaptrade finish: reading the connections:', e.message); return res.status(202).json({ wait: true }); }
      if (!(await one('SELECT 1 x FROM snap_conns WHERE id = ? AND user_id = ?', id, req.user.id))) return res.status(202).json({ wait: true });
    }
    if (!s.why) s = await finishState(state, req.user.id, ['snap']);
    if (s.why || !good) await no(s.why || `not finished at the broker (${text(req.body?.status, 20).replace(/[^a-z_]/gi, '') || 'no status'}${id ? '' : ', no connection'})`);
    if (s.why) throw bad(s.why === 'other' ? 'This sign-in was started from a different Brightolio login. Nothing was linked.' : 'That sign-in took too long or was already used. Please link the broker again.', 409);
    if (!good) throw bad('The sign-in at the broker was not finished, so nothing was linked. You can try again any time.', 409);
    await run('UPDATE snap_conns SET confirmed = 1 WHERE id = ? AND user_id = ?', id, req.user.id);
    const c = await one('SELECT broker, slug, trade FROM snap_conns WHERE id = ?', id);
    // Signing in again after a broken link makes a new one, so the broken one goes. (SnapTrade's own "reconnect" would
    // repair the old link, whose ID the member knows: a link sent to somebody else could then be finished by the sender.)
    for (const old of await all('SELECT id FROM snap_conns WHERE user_id = ? AND slug = ? AND disabled = 1 AND id <> ?', req.user.id, c.slug, id)) await removeConn(req.user.id, old.id).catch(() => {});
    let others = {}; try { ({ others } = await sync(req.user.id)); } catch (e) { console.warn('snaptrade finish: reading the accounts:', e.message); } // the page and the job read them again
    const accounts = (await one('SELECT COUNT(*) n FROM snap_accounts WHERE user_id = ? AND conn_id = ?', req.user.id, id)).n;
    await audit(req.user.id, 'brokerage_connected', { broker: 'snaptrade', name: c.broker, trade: !!c.trade, accounts }, req.ip);
    res.json({ ok: true, broker: c.broker, trade: !!c.trade, accounts, other: others[id] || 0 });
  });
  r.post('/refresh', async (req, res) => { open(req); let got; if (rateLimit('snapr:' + req.user.id, 40, 3600e3)) got = await sync(req.user.id); res.json(await view(req.user, got?.others)); });
  r.post('/cancel', async (req, res) => {
    const account = String(req.body?.account || ''), id = String(req.body?.id || '').slice(0, 120), a = await need(req.user.id, account);
    if (!id) throw bad('Pick an order');
    await call('POST', a.path + '/trading/cancel', { user: a.user, body: { brokerage_order_id: id } }); clear(account);
    await audit(req.user.id, 'order_cancel', { account, id }, req.ip); res.json({ ok: true });
  });
  r.delete('/:id', async (req, res) => { // works with the switch off or without Pro: leaving is always possible
    const c = await one('SELECT * FROM snap_conns WHERE id = ? AND user_id = ?', req.params.id, req.user.id); if (!c) throw bad('Not found', 404);
    await removeConn(req.user.id, c.id); await audit(req.user.id, 'brokerage_disconnected', { broker: 'snaptrade', name: c.broker }, req.ip); res.json({ ok: true });
  });
  return r;
})();

/** Admin → Brokerage accounts. No key is ever part of the answer. */
export async function snapAdmin({ test = false } = {}) {
  const month = new Date().toISOString().slice(0, 7), n = async (q, ...p) => (await one(q, ...p)).n;
  const site = (env('PUBLIC_URL') || 'http://localhost:3000').replace(/\/$/, ''), ready = snapReady(), on = legalGate('snapTrade'), out = { title: 'More brokers (SnapTrade)', tone: on ? 'pos' : ready ? 'warn' : '', button: ready ? 'Check the keys' : null };
  const links = await n('SELECT COUNT(*) n FROM snap_conns WHERE confirmed = 1'), broken = await n('SELECT COUNT(*) n FROM snap_conns WHERE confirmed = 1 AND disabled = 1'), members = await n('SELECT COUNT(*) n FROM snap_months WHERE month = ?', month),
    last = (await one('SELECT MAX(at) t FROM snap_events')).t, left = await n('SELECT COUNT(*) n FROM snap_gone');
  out.state = on && ready ? 'On for Pro members' : ready ? 'Admins only' : 'Keys needed';
  // The words come from here, so no file a member's browser loads describes the setup.
  out.next = !ready ? ['In the SnapTrade dashboard, create a Commercial test key.', 'Save its two values in Admin → Keys: SNAPTRADE_CLIENT_ID and SNAPTRADE_CONSUMER_KEY.', `In the SnapTrade dashboard, set the webhook address to ${site}/webhooks/snaptrade`]
    : !on ? ['Tap "Check the keys".', 'Open Brokers, choose one of your own brokers under "Add a broker" and place one small order to test it. Only admins can link these now.', `Set the webhook address in the SnapTrade dashboard to ${site}/webhooks/snaptrade`, 'For members: get SnapTrade\'s production approval, save the production keys, then turn on "More brokers (SnapTrade)" in Admin → Security → Legal gates.'] : [];
  // Launch Real-time as published in December 2026: $100 a month and $2 for each member linked that month. The free Build plan costs nothing.
  out.facts = [['Broker links', links + (broken ? ` (${broken} need a new sign-in)` : '')], ['Members this month', members], ['SnapTrade bill on Launch Real-time', '$' + (100 + 2 * members)], ['Last webhook', last ? new Date(last).toISOString() : 'None yet'], ...(left ? [['Members still to delete at SnapTrade', left]] : [])];
  const waits = await (await import('./brokerguide.js')).waitingCounts(); if (waits.length) out.facts.push(['Members waiting to link', waits.slice(0, 8).map(w => `${w.broker} ${w.n}`).join(', ')]); // BROK-02
  if (test) try { const p = await call('GET', '/snapTrade/partners'); brokerList = null; const b = await brokers(); out.test = { ok: true, text: `The keys work${text(p?.name) ? ` (${text(p.name)})` : ''}. ${b.length} brokers can be linked, ${b.filter(x => x.trade).length} of them for trading.` }; }
    catch (e) { out.test = { ok: false, text: !ready ? 'Save both keys first.' : e.http === 401 || e.http === 403 ? 'SnapTrade refused the keys. Check that both values come from the same key and that it is a Commercial key.' : 'SnapTrade did not answer. Try again in a minute.' }; }
  if (out.test?.ok) { const m = (await import('./snap-broker-notes.js')).unmatched(await brokers()); out.facts.push(['Setup notes that match no SnapTrade broker', m.join(', ') || 'None']); } // BROK-03
  return out;
}
