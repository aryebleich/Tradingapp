// BROK-01: the Brokers section (#/brokers). One card for every broker with its state, what it supports, the balance and
// when it last answered; the account that opens first; and the positions and orders of all brokers in one list.
// Reads only: connecting, trading and canceling stay where they were (routes.js, snaptrade.js, trading/brokers.js).
import express from 'express';
import { all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { isPaid } from '../trading/fees.js';
import { listOrders } from '../trading/brokers.js';
import { catalog, getExtCred } from './brokers.js';
import { accountsFor } from './routes.js';
import { snapFor, isSnap } from './snaptrade.js';
import { readAll, visible, combine } from './brokertools.js';
import { isHot, onHoldings } from '../trading/holdings-changed.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), r2 = x => Math.round((+x || 0) * 100) / 100;
// What works in Brightolio at each broker today (src/ext/brokers.js, src/alpaca), not all the broker offers by itself.
const DIRECT = { stocks: 'trade', options: 'view', crypto: null, orders: 'Market and limit, whole shares' };
export const CAN = {
  alpaca: { stocks: 'trade', options: 'trade', crypto: 'trade', orders: 'Every order type, fractions of a share', live: true, test: true },
  tradier: { ...DIRECT, live: true, test: true }, tastytrade: { ...DIRECT, live: true, test: true },
  schwab: { ...DIRECT, live: true, test: false }, tradestation: { ...DIRECT, live: true, test: true },
};
const KEY = 'defaultAccount';
/** The account that opens first on a device where the member has not picked one. Null once it is no longer connected. */
export async function defaultOf(userId, list) {
  const id = await getSetting(userId, KEY, null); return id && list.some(a => a.id === id && a.connected) ? id : null;
}

// ---------- reading every account ----------
const kept = new Map(), KEEP = 15e3; // a page and its refresh ask several times: one round of calls to the brokers
onHoldings(u => { for (const k of kept.keys()) if (k.startsWith(u + '|')) kept.delete(k); });
async function read(userId, fresh) {
  const list = (await accountsFor(userId, { manual: true })).filter(a => a.connected && a.id !== 'paper'), key = `${userId}|${list.map(a => a.id).join()}`, h = kept.get(key);
  if (!fresh && h && now() - h.at < (list.some(a => isHot(userId, a.id)) ? 3e3 : KEEP)) return h.p;
  if (kept.size > 500) kept.clear();
  const at = now(), p = readAll(userId).then(async rows => { await note(userId, rows, at).catch(e => console.warn('broker health', e.message)); return { at, rows }; });
  kept.set(key, { at, p }); p.catch(() => kept.delete(key)); return p;
}
/** Remembers when each account last answered, so a broker that is down shows how old its last answer is. */
async function note(userId, rows, at) {
  for (const r of rows) {
    if (r.error) await run('INSERT INTO broker_health (user_id, account, err_at, err) VALUES (?,?,?,?) ON CONFLICT(user_id, account) DO UPDATE SET err_at = excluded.err_at, err = excluded.err', userId, r.id, at, String(r.error).slice(0, 300));
    else await run('INSERT INTO broker_health (user_id, account, ok_at) VALUES (?,?,?) ON CONFLICT(user_id, account) DO UPDATE SET ok_at = excluded.ok_at, err_at = NULL, err = NULL', userId, r.id, at);
  }
  await run(`DELETE FROM broker_health WHERE user_id = ? AND account NOT IN (${rows.map(() => '?').join() || "''"})`, userId, ...rows.map(r => r.id));
}
const health = async userId => new Map((await all('SELECT * FROM broker_health WHERE user_id = ?', userId)).map(r => [r.account, r]));

// ---------- the page ----------
const brokerOf = id => (/^alpaca/.test(id) ? 'alpaca' : isSnap(id) ? 'snap' : id);
/** Everything the page can draw at once, without asking a broker. */
export async function hub(user) {
  const list = await accountsFor(user.id, { manual: true }), def = await defaultOf(user.id, list), seen = await health(user.id), paid = isPaid(user);
  const broken = snapFor(user) ? await all('SELECT a.id, c.broker FROM snap_conns c LEFT JOIN snap_accounts a ON a.conn_id = c.id AND a.user_id = c.user_id WHERE c.user_id = ? AND c.confirmed = 1 AND c.disabled = 1', user.id) : [], off = new Set(broken.map(b => 'snap:' + b.id));
  const mine = list.filter(a => a.connected).map(a => { const h = seen.get(a.id); return { id: a.id, broker: brokerOf(a.id), name: a.id === 'paper' ? 'Paper account' : a.name, live: !!a.live, viewOnly: !!a.viewOnly, confirm: !!a.manual, isDefault: a.id === def, syncedAt: h?.ok_at || null, again: off.has(a.id) || (!!h?.err_at && /again/i.test(h.err || '')) }; });
  const brokers = [{ id: 'alpaca', name: 'Alpaca', kind: 'alpaca', suggested: true, about: 'Open a new commission-free account here, sign in to one you have, or use API keys.', can: CAN.alpaca, available: true, fields: [] }];
  for (const b of catalog()) {
    const c = await getExtCred(user.id, b.id);
    brokers.push({ ...b, can: CAN[b.id], last4: c ? String(c.accountNumber || c.account || '').slice(-4) : null, renewBy: c?.refreshExp || null });
  }
  for (const b of brokers) {
    const own = mine.filter(a => a.broker === b.id); b.accounts = own.map(a => a.id);
    b.status = own.length ? (own.some(a => a.again) || (b.renewBy && b.renewBy < now()) ? 'action' : 'connected') : b.available ? 'ready' : 'soon';
  }
  return { accounts: mine, brokers, broken: [...new Set(broken.map(b => b.broker))], chosen: def, paid };
}
const total = rows => { const t = combine(rows); return { equity: t.equity, cash: t.cash, pnl: t.pnl, holdings: t.holdings.length }; };
async function balances(user, fresh) {
  const { at, rows } = await read(user.id, fresh), v = visible(rows, isPaid(user)), seen = await health(user.id);
  return { at, mode: v.mode, total: v.shown.length ? total(v.shown) : null, in: v.shown.filter(r => r.counted).length, locked: v.locked.length,
    accounts: rows.map(({ positions, ...r }) => ({ ...r, equity: r.error ? null : r2(r.equity), cash: r.error ? null : r2(r.cash), count: positions.length, syncedAt: r.error ? seen.get(r.id)?.ok_at || null : at })) };
}
/** Every broker's holdings, by broker. The same rule as "Every broker": the free plan shows one, Pro shows them all. */
async function positions(user, pick, fresh) {
  const { at, rows } = await read(user.id, fresh), v = visible(rows, isPaid(user), pick), t = combine(v.shown);
  return { at, mode: v.mode, locked: v.locked, total: { equity: t.equity, cash: t.cash, pnl: t.pnl, value: r2(t.stocks + t.crypto + t.other) }, bySymbol: t.holdings,
    groups: v.shown.map(r => ({ id: r.id, name: r.name, broker: brokerOf(r.id), live: r.live, viewOnly: r.viewOnly, error: r.error || null, counted: r.counted !== false, currency: r.currency || 'USD', equity: r2(r.equity), cash: r2(r.cash),
      positions: r.positions.map(p => ({ symbol: p.symbol, qty: +p.qty, avg: +p.avgPrice || 0, price: +p.price || 0, value: r2(p.value), pnl: r2(p.pnl), ...(p.kind ? { kind: p.kind } : {}) })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)) })) };
}
export const isOpen = s => /^(open|new|accepted|pending|partially|filling|working|queued|received|routed|live|contingent|approve|awaiting|ack|held)/i.test(String(s || ''));
const timed = (p, ms = 15000) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(bad('No answer yet. Refresh in a minute.')), ms); })]).finally(() => clearTimeout(t)); };
async function orders(user, pick) {
  const list = (await accountsFor(user.id, { manual: true })).filter(a => a.connected && a.id !== 'paper'), v = visible(list.map(a => ({ ...a, live: !!a.live })), isPaid(user), pick);
  const got = await Promise.all(v.shown.map(async a => {
    try { return { a, rows: (await timed(listOrders(user.id, a.id))).slice(0, 50) }; } catch (e) { return { a, rows: [], error: e.status >= 400 && e.status < 500 ? e.message : 'This broker did not answer. Refresh in a minute.' }; }
  }));
  const when = o => { const t = typeof o.at === 'number' ? o.at : Date.parse(o.at || ''); return Number.isFinite(t) ? t : 0; };
  return { at: now(), mode: v.mode, locked: v.locked, accounts: got.map(g => ({ id: g.a.id, name: g.a.name, broker: brokerOf(g.a.id), viewOnly: !!g.a.viewOnly, error: g.error || null, count: g.rows.length })),
    orders: got.flatMap(g => g.rows.map(o => ({ account: g.a.id, broker: g.a.name, symbol: o.symbol || null, side: o.side || null, qty: o.qty ?? null, notional: o.notional ?? null, price: o.price ?? null, limit: o.limit ?? o.limitPrice ?? null, stop: o.stop ?? o.stopPrice ?? null, status: String(o.status || '').replace(/_/g, ' ').toLowerCase(), open: isOpen(o.status), at: when(o) || null })))
      .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 300) };
}

export const brokerHubRouter = (() => { // mounted under /api/broker-hub
  const r = express.Router(); r.use(requireUser);
  const limit = req => { if (!rateLimit('bhub:' + req.user.id, 120, 10 * 60e3)) throw bad('Too many requests. Wait a few minutes.', 429); }, fresh = req => req.query.fresh === '1' && rateLimit('bhubf:' + req.user.id, 20, 10 * 60e3), pick = req => String(req.query.account || '').slice(0, 40);
  r.get('/', async (req, res) => res.json(await hub(req.user)));
  r.get('/balances', async (req, res) => { limit(req); res.json(await balances(req.user, fresh(req))); });
  r.get('/positions', async (req, res) => { limit(req); res.json(await positions(req.user, pick(req), fresh(req))); });
  r.get('/orders', async (req, res) => { limit(req); res.json(await orders(req.user, pick(req))); });
  r.put('/default', async (req, res) => {
    const id = req.body?.account; if (id !== null && typeof id !== 'string') throw bad('Choose an account.');
    if (id && !(await accountsFor(req.user.id, { manual: true })).some(a => a.id === id && a.connected)) throw bad('That account is not connected.', 409);
    await setSetting(req.user.id, KEY, id || null); res.json({ ok: true, account: id || null });
  });
  return r;
})();
