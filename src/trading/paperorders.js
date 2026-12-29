// Paper account order types beyond market: limit, stop and stop-limit, kept open until the price
// reaches them (checked every minute), Day orders expiring at the 4 PM New York close and
// Good-till-cancelled orders staying up to 90 days. A sell can never be for more shares than the
// paper account holds, counting shares already promised to other open sell orders.
// Brackets (BRKT-01): an entry (market or limit) with a target and a stop. Both exits are stored with
// the entry as 'held', open when it fills, and the first to fill cancels the other.
import { shortBy } from './ordererrors.js';
import express from 'express';
import { one, all, run, tx, now } from '../core/db.js';
import { requireUser } from '../core/auth.js';
import { placeOrder, lastPrice, validSymbol } from './brokers.js';
import { nyTime } from '../core/time.js';
import { orderDay, closeMin, reservedSells } from './desk.js';
import { isOutage } from '../core/reliability.js';

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const TYPES = ['limit', 'stop', 'stop_limit'];

// What happens to an order at a price: 'fill', 'trigger' (a stop-limit becomes a limit) or null.
export function evaluate(o, px) {
  const buy = o.side === 'buy';
  if (o.type === 'market') return 'fill';
  if (o.type === 'limit') return (buy ? px <= o.limit_price : px >= o.limit_price) ? 'fill' : null;
  const stopHit = buy ? px >= o.stop_price : px <= o.stop_price;
  if (o.type === 'stop') return stopHit ? 'fill' : null;
  if (!o.triggered) return stopHit ? ((buy ? px <= o.limit_price : px >= o.limit_price) ? 'fill' : 'trigger') : null;
  return (buy ? px <= o.limit_price : px >= o.limit_price) ? 'fill' : null;
}

const usd = x => '$' + (+x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: x < 1 ? 4 : 2 });
// The exits of a bracket, checked against the price the entry can fill at.
async function bracketOf(userId, b, { symbol, side, qty, type, limit }) {
  if (side !== 'buy') throw bad('On the practice account a bracket starts with a buy');
  if (symbol.includes('/')) throw bad('Bracket orders are for stocks and funds');
  if (!Number.isInteger(qty)) throw bad('Bracket orders need a whole number of shares');
  const tp = +b.bracket.tp, sl = +b.bracket.sl, slLimit = +b.bracket.slLimit || null, last = await lastPrice(symbol, userId);
  const entry = type === 'limit' ? Math.min(limit, last) : last;
  if (!(tp > (type === 'limit' ? limit : last))) throw bad(`The target must be above the entry price (${usd(type === 'limit' ? limit : last)})`);
  if (!(sl > 0 && sl < entry)) throw bad(`The stop must be below the price the entry can fill at (${usd(entry)})`);
  if (slLimit && slLimit > sl) throw bad('The stop-loss limit must be at or below the stop');
  return { tp, sl, slLimit };
}
export async function place(userId, b) {
  const symbol = String(b.symbol || '').trim().toUpperCase(), side = b.side === 'sell' ? 'sell' : 'buy', type = b.type;
  if (!validSymbol(symbol)) throw bad('Check the symbol');
  if (!(b.bracket ? ['market', 'limit'] : TYPES).includes(type)) throw bad(b.bracket ? 'A bracket order starts with a market or limit order' : 'Pick limit, stop or stop limit');
  const qty = +b.qty; if (!(qty > 0)) throw bad('Enter how many shares (dollar amounts are for market orders)');
  const limit = +b.limit_price || null, stop = +b.stop_price || null;
  if ((type === 'limit' || type === 'stop_limit') && !(limit > 0)) throw bad('Enter the limit price');
  if ((type === 'stop' || type === 'stop_limit') && !(stop > 0)) throw bad('Enter the stop price');
  const tif = b.time_in_force === 'gtc' ? 'gtc' : 'day';
  const exits = b.bracket ? await bracketOf(userId, b, { symbol, side, qty, type, limit }) : null;
  if (side === 'sell') {
    const p = await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", userId, symbol);
    const free = (p?.qty || 0) - await reservedSells(userId, symbol);
    if (qty > free + 1e-9) throw bad(p?.qty ? `You can sell up to ${+free.toFixed(6)} ${symbol} (you hold ${p.qty}${free < p.qty ? '; the rest is promised to open sell orders' : ''})` : `You hold no ${symbol} in the paper account`, 409);
  } else {
    const a = await one('SELECT cash FROM paper_accounts WHERE user_id = ?', userId);
    const px = limit || stop || await lastPrice(symbol, userId);
    if (qty * px > (a?.cash || 0) + 1e-6) throw bad(shortBy(qty * px, a?.cash || 0), 409);
  }
  // The entry and its exits are saved together, so an entry can never fill without them.
  const id = await tx(async t => {
    const add = async o => Number((await t.run('INSERT INTO paper_orders (user_id, symbol, side, qty, type, limit_price, stop_price, tif, day, why, created_at, status, parent_id, role) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', userId, symbol, o.side, qty, o.type, o.limit || null, o.stop || null, tif, orderDay(), o.why ? String(o.why).slice(0, 400) : null, now(), o.status || 'open', o.parent || null, o.role || null)).lastInsertRowid);
    const entry = await add({ side, type, limit, stop, why: b.why, role: exits ? 'entry' : null });
    if (exits) {
      await add({ side: 'sell', type: 'limit', limit: exits.tp, status: 'held', parent: entry, role: 'target', why: `Your bracket order: ${symbol} reached your target of ${usd(exits.tp)}.` });
      await add({ side: 'sell', type: exits.slLimit ? 'stop_limit' : 'stop', stop: exits.sl, limit: exits.slLimit, status: 'held', parent: entry, role: 'stop', why: `Your bracket order: ${symbol} reached your stop of ${usd(exits.sl)}.` });
    }
    return entry;
  });
  // A marketable order fills right away.
  const px = await lastPrice(symbol, userId).catch(() => null);
  if (px) await check(await one('SELECT * FROM paper_orders WHERE id = ?', id), px);
  const made = await one('SELECT * FROM paper_orders WHERE id = ?', id);
  if (made.status === 'rejected') throw bad(made.note || 'The order was refused', 409);
  return parse(made);
}
// A filled entry opens its exits; an entry that ended without filling drops them.
async function settleBrackets(t = now()) {
  await run(`UPDATE paper_orders SET status = 'open', day = ?, created_at = ? WHERE status = 'held' AND parent_id IN (SELECT id FROM paper_orders WHERE role = 'entry' AND status = 'filled')`, orderDay(t), t);
  await run(`UPDATE paper_orders SET status = 'cancelled', note = 'The entry did not fill' WHERE status = 'held' AND parent_id IN (SELECT id FROM paper_orders WHERE role = 'entry' AND status IN ('cancelled', 'expired', 'rejected'))`);
}
export async function cancelAll(userId) {
  const x = await run("UPDATE paper_orders SET status = 'cancelled' WHERE user_id = ? AND status = 'open'", userId);
  await run("UPDATE paper_orders SET status = 'cancelled' WHERE user_id = ? AND status = 'held'", userId);
  return x.changes;
}
async function check(o, px) {
  const r = evaluate(o, px);
  if (r === 'trigger') { await run('UPDATE paper_orders SET triggered = 1 WHERE id = ?', o.id); return 'triggered'; }
  if (r !== 'fill') return null;
  // Claim the order first so two checks can never fill it twice.
  // One exit of a bracket never starts while the other is filling or filled.
  const claim = await run(`UPDATE paper_orders SET status = 'filling' WHERE id = ? AND status = 'open' AND (parent_id IS NULL OR NOT EXISTS
    (SELECT 1 FROM paper_orders s WHERE s.parent_id = paper_orders.parent_id AND s.id != paper_orders.id AND s.status IN ('filling', 'filled')))`, o.id);
  if (!claim.changes) return null;
  let qty = o.qty;
  try {
    if (o.parent_id) {
      const held = (await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", o.user_id, o.symbol))?.qty || 0;
      if (!(held > 0)) { await run("UPDATE paper_orders SET status = 'cancelled', note = 'The shares were already sold' WHERE id = ? OR (parent_id = ? AND status = 'open')", o.id, o.parent_id); return null; }
      qty = Math.min(qty, held);
    }
    // byHand: the order was allowed when it was placed, so a paused day doesn't refuse it now.
    const f = await placeOrder(o.user_id, 'paper', { symbol: o.symbol, side: o.side, qty, why: o.why, byHand: true }, 'paper-' + o.type);
    await run("UPDATE paper_orders SET status = 'filled', qty = ?, fill_price = ?, filled_at = ? WHERE id = ?", f.qty || qty, f.price, now(), o.id);
    if (o.role === 'entry') { if (f.qty && f.qty !== qty) await run('UPDATE paper_orders SET qty = ? WHERE parent_id = ?', f.qty, o.id); await settleBrackets(); }
    if (o.parent_id) await run("UPDATE paper_orders SET status = 'cancelled', note = ? WHERE parent_id = ? AND id != ? AND status = 'open'", `Cancelled: the ${o.role} filled first`, o.parent_id, o.id);
    return 'filled';
  } catch (e) {
    // A bracket's exit protects a holding and an outage passes: both stay open and try again in a minute.
    if (o.parent_id || isOutage(e)) { await run("UPDATE paper_orders SET status = 'open', note = ? WHERE id = ?", String(e.message).slice(0, 200), o.id); return null; }
    await run("UPDATE paper_orders SET status = 'rejected', note = ? WHERE id = ?", String(e.message).slice(0, 200), o.id);
    return 'rejected';
  }
}
// Every minute: fill what reached its price; Day orders end at the close, GTC after 90 days.
export async function runPaperOrders(t = now()) {
  const n = nyTime(t); let done = 0;
  await run("UPDATE paper_orders SET status = 'expired' WHERE status = 'open' AND ((tif = 'day' AND (day < ? OR (day = ? AND ?))) OR created_at < ?)", n.day, n.day, n.minutes >= closeMin(n.day) ? 1 : 0, t - 90 * 864e5);
  await settleBrackets(t);
  // Exits whose shares were sold another way must not sell shares bought later.
  await run(`UPDATE paper_orders SET status = 'cancelled', note = 'The shares were already sold' WHERE status = 'open' AND parent_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM positions p WHERE p.user_id = paper_orders.user_id AND p.account = 'paper' AND p.symbol = paper_orders.symbol AND p.qty > 0)`);
  const open = await all("SELECT * FROM paper_orders WHERE status = 'open' ORDER BY id LIMIT 500");
  const prices = new Map();
  for (const o of open) {
    if (!prices.has(o.symbol)) prices.set(o.symbol, await lastPrice(o.symbol, o.user_id).catch(() => null));
    const px = prices.get(o.symbol); if (!px) continue;
    if (await check(o, px) === 'filled') done++;
  }
  return done;
}
const parse = o => o && ({ id: o.id, symbol: o.symbol, side: o.side, qty: o.qty, type: o.type, limitPrice: o.limit_price, stopPrice: o.stop_price, tif: o.tif, status: o.status === 'filling' ? 'open' : o.status, triggered: !!o.triggered, fillPrice: o.fill_price, note: o.note, at: o.created_at, filledAt: o.filled_at, ...(o.role ? { role: o.role, parentId: o.parent_id } : {}) });
export async function openOrders(userId) { return (await all("SELECT * FROM paper_orders WHERE user_id = ? AND status IN ('open', 'filling') ORDER BY id DESC", userId)).map(parse); }

export const paperOrdersRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => res.json((await all('SELECT * FROM paper_orders WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.user.id)).map(parse)));
  r.post('/', async (req, res) => res.json(await place(req.user.id, req.body || {})));
  r.delete('/:id', async (req, res) => {
    const x = await run("UPDATE paper_orders SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'open'", +req.params.id, req.user.id);
    if (!x.changes) throw bad('That order is no longer open', 404);
    await settleBrackets(); // a cancelled entry takes its exits with it
    res.json({ ok: true });
  });
  r.delete('/', async (req, res) => res.json({ cancelled: await cancelAll(req.user.id) }));
  return r;
})();
