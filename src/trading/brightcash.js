// BTOOL-01: Bright Cash. A member keeps a list of what to sell first, in their own order. When they need cash, this
// works out the sales, shows them with the expected costs, and sends them only after the member confirms. The money
// stays in the member's own broker account; Brightolio never holds it or moves it.
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { isPaid } from './fees.js';
import { accountSummary, isExt, lastPrice } from './brokers.js';
import { makePlan, planHistory, MAX_ORDERS } from './orderplan.js';
import { isSnap } from '../ext/snaptrade.js';
import { nyTime } from '../core/time.js';
import { isTradingDay, marketStatus } from '../market/market-calendar.js';

const bad = (m, status = 400, more = {}) => Object.assign(new Error(m), { status, ...more });
const r2 = x => Math.round((+x || 0) * 100) / 100, MAX = 20;
const whole = account => isSnap(account) || isExt(account);
const accountsOf = async userId => (await (await import('../ext/routes.js')).accountsFor(userId, { manual: true })).filter(a => a.connected && !a.viewOnly);

/** rows: [{ account, symbol, qty, price, pnl }] in the member's order. Sells down the list until the amount is reached. */
export function planSales(rows, amount) {
  let left = amount; const orders = [];
  for (const r of rows) {
    if (left < 0.01 || !(r.price > 0) || !(r.qty > 0)) continue;
    const most = whole(r.account) ? Math.floor(r.qty + 1e-9) : r.qty, step = whole(r.account) ? 1 : 1e4;
    // Rounded up: a whole share can bring a little more than asked, and the review shows the real total.
    const want = whole(r.account) ? Math.ceil(left / r.price - 1e-9) : Math.ceil(left / r.price * step - 1e-6) / step, qty = Math.min(most, want);
    if (!(qty > 0)) continue;
    orders.push({ account: r.account, symbol: r.symbol, qty: +qty.toFixed(6), price: r.price, gain: r.pnl == null ? null : r2(r.pnl * qty / r.qty) }); left -= qty * r.price;
  }
  const raised = r2(orders.reduce((s, o) => s + o.qty * o.price, 0));
  return { orders, raised, short: left > 0.01 ? r2(left) : 0 };
}
/** Stock sales settle on the next trading day after the trade. */
export function settles(t = now()) {
  const next = d => { let x = new Date(d + 'T12:00:00Z'); do x = new Date(+x + 864e5); while (!isTradingDay(x.toISOString().slice(0, 10))); return x.toISOString().slice(0, 10); };
  const n = nyTime(t), s = marketStatus(t), trade = isTradingDay(n.day) && (s.open || n.minutes < 570) ? n.day : next(n.day);
  return next(trade);
}
const load = async userId => { const r = await one('SELECT * FROM bright_cash WHERE user_id = ?', userId); return { list: r ? JSON.parse(r.list) : [], floor: r?.floor || 0, account: r?.account || null, warnedAt: r?.warned_at || 0 }; };
const canSell = p => p.qty > 0 && !p.kind && !/\d{6}[CP]\d{8}$/.test(p.symbol) && !p.symbol.includes('/');
async function read(userId, ids) {
  const out = new Map();
  await Promise.all(ids.map(async id => { try { const s = await accountSummary(userId, id); out.set(id, { cash: r2(s.cash), positions: (s.positions || []).filter(canSell) }); } catch (e) { out.set(id, { error: e.status >= 400 && e.status < 500 ? e.message : 'This broker did not answer. Refresh in a minute.', cash: null, positions: [] }); } }));
  return out;
}
async function view(user) {
  const [s, accts] = await Promise.all([load(user.id), accountsOf(user.id)]), data = await read(user.id, accts.map(a => a.id));
  return { paid: isPaid(user), floor: s.floor, account: s.account, settles: settles(), max: MAX,
    accounts: accts.map(a => ({ id: a.id, name: a.name, live: !!a.live, cash: data.get(a.id).cash, error: data.get(a.id).error || null, positions: data.get(a.id).positions.map(p => ({ symbol: p.symbol, qty: +p.qty, value: r2(p.value) })) })),
    list: s.list.map(x => { const a = accts.find(y => y.id === x.account), p = data.get(x.account)?.positions.find(y => y.symbol === x.symbol); return { ...x, accountName: a?.name || 'Account not linked', qty: p ? +p.qty : 0, value: p ? r2(p.value) : 0 }; }),
    history: await planHistory(user.id, 'cash', 5) };
}
/** The sales that raise this amount, ready to review. Nothing is sold until the member confirms. practiceOnly: the test debit card (CARD-01). */
export async function reviewSales(user, amount, { kind = 'cash', title = null, practiceOnly = false } = {}) {
  const s = await load(user.id), accts = await accountsOf(user.id); if (!s.list.length) throw bad('Add at least one position to your list first.', 409);
  const mine = s.list.filter(x => accts.some(a => a.id === x.account) && (!practiceOnly || x.account === 'paper'));
  if (!mine.length && practiceOnly) throw bad('The test card refills only from your practice account. Put practice positions on your Bright Cash list first. Nothing is ever sold in a real account for it.', 409);
  if (mine.some(x => accts.find(a => a.id === x.account).live) && !isPaid(user)) throw bad('Bright Cash with a real account is part of Pro. You can try it with your practice account.', 402, { upgrade: true, feature: 'Bright Cash' });
  const data = await read(user.id, [...new Set(mine.map(x => x.account))]), down = [...data.entries()].find(([, d]) => d.error);
  if (down) throw bad(`${accts.find(a => a.id === down[0]).name}: ${down[1].error}`, 409);
  // Sized at today's price: some brokers report yesterday's with the holdings.
  const rows = await Promise.all(mine.map(async x => {
    const q = data.get(x.account).positions.find(y => y.symbol === x.symbol), qty = +q?.qty || 0; if (!qty) return { ...x, qty: 0 };
    const price = await lastPrice(x.symbol, user.id).catch(() => 0) || +q.price || 0, cost = Number.isFinite(q.pnl) && +q.price > 0 ? q.price - q.pnl / qty : null;
    return { ...x, qty, price, pnl: cost == null ? null : (price - cost) * qty };
  })), p = planSales(rows, amount);
  if (!p.orders.length) throw bad('Nothing on your list can be sold right now. Accounts that take whole shares need at least one.', 409);
  if (p.orders.length > MAX_ORDERS) throw bad('That amount needs too many sales at once. Ask for less, or put larger positions first.', 409);
  const gain = p.orders.every(o => o.gain != null) ? r2(p.orders.reduce((x, o) => x + o.gain, 0)) : null;
  return makePlan(user.id, kind, title || `Raise ${'$' + amount.toLocaleString('en-US')}`, p.orders.map(o => ({ account: o.account, symbol: o.symbol, side: 'sell', qty: o.qty, price: o.price, why: 'Bright Cash: you asked for cash and confirmed this sale from your own list.' })), { amount, raised: p.raised, short: p.short, gain, settles: settles() });
}
export const cashRouter = (() => { // mounted under /api/broker-tools/cash
  const r = express.Router();
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.put('/', async (req, res) => {
    const b = req.body || {}, accts = await accountsOf(req.user.id), list = [];
    for (const x of (Array.isArray(b.list) ? b.list : []).slice(0, MAX + 1)) {
      const account = String(x?.account || ''), symbol = String(x?.symbol || '').toUpperCase();
      if (!accts.some(a => a.id === account)) throw bad('One of these accounts is not linked any more. Remove it from the list.');
      if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) throw bad('Check the symbols');
      if (!list.some(y => y.account === account && y.symbol === symbol)) list.push({ account, symbol });
    }
    if (list.length > MAX) throw bad(`Up to ${MAX} positions`);
    if (new Set(list.map(x => !!accts.find(a => a.id === x.account).live)).size > 1) throw bad('Keep real and practice accounts apart: the list can hold one kind.');
    const floor = Math.min(1e7, Math.max(0, r2(b.floor))), account = floor > 0 ? accts.find(a => a.id === b.account)?.id : null;
    if (floor > 0 && !account) throw bad('Pick the account to watch');
    await run(`INSERT INTO bright_cash (user_id, list, floor, account, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET list = excluded.list, floor = excluded.floor, account = excluded.account, warned_at = NULL, updated_at = excluded.updated_at`, req.user.id, JSON.stringify(list), floor, account, now());
    await audit(req.user.id, 'bright_cash_saved', { positions: list.length, floor }, req.ip);
    res.json(await view(req.user));
  });
  r.post('/review', async (req, res) => {
    const amount = r2(req.body?.amount); if (!(amount >= 1 && amount <= 1e6)) throw bad('Enter an amount from $1 to $1,000,000');
    res.json(await reviewSales(req.user, amount));
  });
  return r;
})();
/** The floor: one notice when the watched account's cash falls under it, at most every three days. Nothing is sold. */
export async function runLowCash(t, allowed) {
  let sent = 0;
  for (const r of await all('SELECT b.*, u.role, u.plan, u.plan_status FROM bright_cash b JOIN users u ON u.id = b.user_id WHERE b.floor > 0 AND b.account IS NOT NULL')) {
    if (!allowed(r) || !isPaid(r) || t - (r.warned_at || 0) < 3 * 864e5) continue;
    const a = (await accountsOf(r.user_id)).find(x => x.id === r.account), s = a && await accountSummary(r.user_id, a.id).catch(() => null);
    if (!s || !(+s.cash < r.floor)) continue;
    if (!(await run('UPDATE bright_cash SET warned_at = ? WHERE user_id = ? AND COALESCE(warned_at, 0) = ?', t, r.user_id, r.warned_at || 0)).changes) continue;
    await (await import('../messaging/notify-user.js')).notifyUser(r.user_id, `Cash at ${a.name} is under your $${r.floor.toLocaleString('en-US')} level. Open Bright Cash to see which sales from your list would refill it. Nothing is sold until you confirm.`).catch(() => {}); sent++;
  }
  return sent;
}
