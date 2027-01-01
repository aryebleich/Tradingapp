// AIM-02: the AI Portfolio Manager with real money, in a member's own linked Alpaca account. The decisions and the limits are
// the same as for simulated money (engine.js, rules.js). This file is the only way from them to a broker: it sends an order
// that passed every check, once, with an ID of its own, through the site's normal order path (so the member's own risk limits,
// account lock and kill switch hold too), reads back what really filled, and cancels. Off for everyone: it needs the owner's
// switch "aiManagerLive", and each member turns it on for one account after accepting the risks.
import { all, one, run, tx, now } from '../core/db.js';
import { legalGate } from '../core/legal-gates.js';
import { siteGet, siteSet } from '../admin/site.js';
import { isAlpaca, placeOrder } from '../trading/brokers.js';
import { tradingForAccount, extraAlpaca, tradingFor } from '../alpaca/connections.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
export const CAP = { default: 10, min: 1, max: 50 }, MIN_START = 250;
const clean = v => ({ cap: Number.isFinite(v?.cap) && v.cap >= CAP.min && v.cap <= CAP.max ? v.cap : CAP.default, stopped: v?.stopped === true, stoppedAt: v?.stoppedAt || null });
export const settings = () => clean(siteGet('aimLive', null));
// Straight from the database: read just before an order leaves, so a stop pressed on another server process counts at once.
export async function settingsNow() {
  const r = await all("SELECT k, v FROM site_settings WHERE k IN ('aimLive', 'legalGates')"), get = k => { try { return JSON.parse(r.find(x => x.k === k)?.v || 'null'); } catch { return null; } }, g = get('legalGates');
  return { ...clean(get('aimLive')), gate: g?.aiManagerLive?.on === true, open: g?.aiManager?.on === true };
}

/** Why everything of this manager must stand still, or null: the owner's stop, or the real-money switch turned off. */
export const held = m => (settings().stopped ? 'AI trading was stopped for the whole site.' : m.account && m.agreed && JSON.parse(m.agreed).real && !legalGate('aiManagerLive') ? 'Real-money trading was turned off.' : null);

export const AGREE_V = 1;
export const AGREEMENT = Object.freeze([
  'I can lose money, including all of the money it manages. No result is promised, and simulated results do not predict real ones.',
  'It buys and sells in my account by fixed rules and AI readings without asking me before each order. I chose the settings, and I can press STOP at any time.',
  'STOP cancels its open orders. It does not sell what it already bought: that stays in my account, and I decide what to do with it.',
  'An exit price is a target, not a guarantee. Prices can jump past it, and orders, data or the service can fail or be late.',
  'Selling can cause taxes. It does not know my whole financial situation, and this is not personal investment advice.',
]);

// ---------- the member's accounts ----------
/** Linked accounts it could use: Alpaca only. The other brokers take whole shares only, or need a confirmation for every order. */
export async function accounts(userId) {
  const out = [], t = await tradingFor(userId).catch(() => null);
  if (t) out.push({ id: 'alpaca', name: 'Alpaca', live: !!t.live });
  for (const x of await extraAlpaca(userId)) out.push({ id: x.id, name: 'Alpaca · ' + x.label, live: !!x.live });
  return out;
}
/** What the broker says is true now. `cash` is money that is there without borrowing. */
export async function accountNow(userId, account) {
  if (!isAlpaca(account)) throw bad('Choose one of your Alpaca accounts.');
  const t = await tradingForAccount(userId, account); if (!t) throw bad('That account is not linked any more.', 409);
  const [a, pos] = await Promise.all([t.account(), t.positions()]), equity = num(a?.equity), cash = [a?.cash, a?.non_marginable_buying_power, a?.cash_withdrawable].map(num).filter(x => x !== null);
  if (equity === null || num(a?.cash) === null || !Array.isArray(pos)) throw bad('Your broker did not send the account\'s figures.', 502);
  return { t, live: !!t.live, equity, cash: Math.max(0, Math.min(...cash)), blocked: a.status !== 'ACTIVE' || a.trading_blocked === true || a.account_blocked === true || a.trade_suspended_by_user === true, held: Object.fromEntries(pos.map(p => [p.symbol, +p.qty || 0])) };
}

// ---------- what an order may count on ----------
/** Read from the broker before every decision. `problem` stops the manager; `allowed` false only keeps it from trading. */
export async function context(m, book) {
  const a = await accountNow(m.user_id, m.account), c = await settingsNow(), agreed = m.agreed ? JSON.parse(m.agreed) : null, cap = Math.min(m.settings.pct || CAP.default, c.cap);
  const why = !c.open && m.role !== 'admin' ? 'The AI Portfolio Manager is off.' : c.stopped ? 'AI trading is paused on the whole site.' : a.live && !c.gate ? 'Real-money trading is off.' : agreed?.v !== AGREE_V ? 'The risk agreement has to be accepted.' : a.blocked ? 'Your broker has restricted the account.' : null;
  const short = Object.entries(book.hold).find(([s, h]) => (a.held[s] || 0) < h.qty - 1e-6 * Math.max(1, h.qty));
  return { account: m.account, allowed: !why, why, equity: a.equity, cash: a.cash, held: a.held, cap, room: a.equity * cap / 100, real: a.live, problem: short ? `Your account holds fewer shares of ${short[0]} than it bought. Turn it off, then start it again.` : null };
}

// ---------- orders ----------
const DONE = new Set(['filled', 'canceled', 'expired', 'rejected', 'done_for_day', 'replaced']), openOf = id => all("SELECT * FROM aim_orders WHERE manager_id = ? AND status = 'open' ORDER BY at", id);
const clientId = id => 'aim-' + id;
const finish = (id, status, why) => run("UPDATE aim_orders SET status = ?, done_at = ?, detail = json_set(detail, '$.ended', ?) WHERE id = ? AND status = 'open'", status, now(), String(why).slice(0, 300), id);
async function find(t, id) {
  try { return await t.acct('/orders:by_client_order_id', { query: { client_order_id: clientId(id) } }); } catch (e) { if (e.alpacaStatus === 404) return null; throw e; }
}
/** Sends one order that passed the checks. It is marked as sent first, so nothing can send it a second time; when the answer
 *  is lost, sync() asks the broker by the order's own ID instead of sending again (113, 115). */
export async function send(m, o, deps = {}) {
  const off = async () => { const c = await settingsNow(), r = await one('SELECT status, closed_at FROM aim_managers WHERE id = ?', m.id); return c.stopped || r?.status !== 'on' || r.closed_at ? 'It was stopped.' : null; };
  const no = await off(); if (no) { await finish(o.id, 'canceled', no); return 'canceled'; }
  const u = await run("UPDATE aim_orders SET detail = json_set(detail, '$.sent', ?) WHERE id = ? AND status = 'open' AND json_extract(detail, '$.sent') IS NULL AND json_extract(detail, '$.cancel') IS NULL", now(), o.id); if (!u.changes) return 'skipped';
  try {
    await (deps.place || placeOrder)(m.user_id, m.account, { symbol: o.symbol, side: o.side, qty: o.qty, type: 'limit', limit_price: o.limit, time_in_force: 'day', client_order_id: clientId(o.id), why: o.reason, autoId: 'aimanager:' + m.id, _fromQueue: true }, 'aimanager:' + m.id);
  } catch (e) {
    const s = e.alpacaStatus || e.status; if (e.risk || e.washSale || e.shabbos || (s >= 400 && s < 500 && s !== 408 && !e.timedOut)) { await finish(o.id, 'rejected', e.message); return 'rejected'; }
    console.warn('aim send', m.id, String(e.message).slice(0, 120)); return 'unknown';
  }
  if (await off()) { await run("UPDATE aim_orders SET detail = json_set(detail, '$.cancel', 'It was stopped.') WHERE id = ? AND status = 'open'", o.id); await flush(m).catch(() => {}); } // stopped while it was on its way
  return 'sent';
}
/** Asks the broker to cancel every order marked for it. Asked again at each look until the broker says it ended. */
export async function flush(m) {
  const list = (await openOf(m.id)).filter(o => JSON.parse(o.detail).cancel); if (!list.length) return 0; const t = await tradingForAccount(m.user_id, m.account); if (!t) throw bad('That account is not linked any more.', 409); let n = 0;
  for (const o of list) { const b = await find(t, o.id); if (b && !DONE.has(b.status)) await t.cancelOrder(b.id).then(() => n++, e => { if (![404, 422].includes(e.alpacaStatus)) throw e; }); }
  return n;
}
/** What happened to its orders at the broker. A fill is booked once, when the order has ended, at the real price and amount. */
export async function sync(m, t, { fill, save, halt }) {
  const list = await openOf(m.id); if (!list.length) return true; const T = await tradingForAccount(m.user_id, m.account); if (!T) throw bad('That account is not linked any more.', 409);
  for (const o of list) {
    const d = JSON.parse(o.detail), b = await find(T, o.id);
    if (!b) { if (t - (d.sent || o.at) > 180e3) await finish(o.id, 'canceled', d.cancel || 'It did not reach your broker.'); continue; }
    if (!DONE.has(b.status)) { if (d.cancel) await T.cancelOrder(b.id).catch(() => {}); continue; }
    const changed = b.status === 'replaced' && (() => halt(m, m.book, o.day, `The order for ${o.symbol} was changed at your broker, so its records may not match. Turn it off, then start it again.`)); // the member's own change
    const qty = num(b.filled_qty) || 0, price = num(b.filled_avg_price);
    if (!(qty > 0)) { await finish(o.id, b.status === 'expired' || b.status === 'done_for_day' ? 'expired' : b.status === 'rejected' ? 'rejected' : 'canceled', d.cancel || (b.status === 'rejected' ? 'Your broker refused it.' : b.status === 'canceled' ? 'It was canceled at your broker.' : changed ? 'It was changed at your broker.' : 'The price was not reached.')); if (changed) { await changed(); return false; } continue; }
    let x; try { if (!(price > 0)) throw bad('no price'); x = fill(m.book, { ...o, qty, detail: d, real: true }, price, o.day); } catch { await halt(m, m.book, o.day, `An order for ${o.symbol} filled differently from the records.`); return false; }
    await tx(async h => { const u = await h.run("UPDATE aim_orders SET status = 'filled', qty = ?, price = ?, fee = ?, pl = ?, done_at = ? WHERE id = ? AND status = 'open'", qty, price, x.fee, x.pl, Date.parse(b.filled_at) || t, o.id); if (!u.changes) throw bad('That order changed meanwhile', 409); await save(h, m, x.book); }); if (changed) { await changed(); return false; }
  }
  return true;
}

// ---------- the owner's controls (Admin → Security → Legal gates) ----------
const liveRows = () => all("SELECT * FROM aim_managers WHERE account IS NOT NULL AND closed_at IS NULL");
export async function adminView() {
  const c = settings(), rows = await liveRows(), open = (await one("SELECT COUNT(*) n FROM aim_orders o JOIN aim_managers m ON m.id = o.manager_id WHERE m.account IS NOT NULL AND o.status = 'open'")).n;
  const value = rows.reduce((a, r) => a + Object.values(JSON.parse(r.book).hold).reduce((x, h) => x + h.qty * h.px, 0), 0);
  return { ...c, limits: CAP, on: legalGate('aiManagerLive'), page: legalGate('aiManager'), members: new Set(rows.map(r => r.user_id)).size, accounts: rows.length, running: rows.filter(r => r.status === 'on').length, openOrders: open, invested: Math.round(value * 100) / 100 };
}
export async function setCap(v) {
  const cap = Math.round(+v * 10) / 10; if (!Number.isFinite(cap) || cap < CAP.min || cap > CAP.max) throw bad(`Choose a limit from ${CAP.min}% to ${CAP.max}%.`);
  await siteSet('aimLive', { ...settings(), cap }); return adminView();
}
/** Stops all AI trading, simulated too, and cancels every open order at the brokers. What fails is asked again every few minutes. */
export async function setStopped(on) {
  if (typeof on !== 'boolean') throw bad('Say stop or go on.'); await siteSet('aimLive', { ...settings(), stopped: on, stoppedAt: on ? now() : null }); if (!on) return { ...(await adminView()), failed: 0 };
  await run("UPDATE aim_orders SET detail = json_set(detail, '$.cancel', 'AI trading was stopped for the whole site.') WHERE status = 'open' AND manager_id IN (SELECT id FROM aim_managers WHERE account IS NOT NULL)");
  await run("UPDATE aim_orders SET status = 'canceled', done_at = ?, detail = json_set(detail, '$.ended', 'AI trading was stopped for the whole site.') WHERE status = 'open' AND manager_id IN (SELECT id FROM aim_managers WHERE account IS NULL)", now());
  const rows = (await liveRows()).map(r => ({ ...r })), bad = []; for (let i = 0; i < rows.length; i += 10) await Promise.all(rows.slice(i, i + 10).map(m => flush(m).catch(e => { bad.push(m.id); console.warn('aim stop all', m.id, String(e.message).slice(0, 120)); })));
  return { ...(await adminView()), failed: bad.length };
}
