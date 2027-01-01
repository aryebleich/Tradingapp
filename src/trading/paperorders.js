// Paper account order types beyond market: limit, stop, stop-limit and trailing stop, kept open until the price
// reaches them (checked every minute), Day orders expiring at the 4 PM New York close and
// Good-till-cancelled orders staying up to 90 days. A sell can never be for more shares than the
// paper account holds, counting shares already promised to other open sell orders.
// Brackets (BRKT-01): an entry (market or limit) with a target and a stop. Both exits are stored with
// the entry as 'held', open when it fills, and the first to fill cancels the other.
// An open order can be changed in place (PATCH), and each step is kept with its time and reason (orderlog.js).
import { shortBy } from './ordererrors.js';
import express from 'express';
import { one, all, run, tx, now, audit } from '../core/db.js';
import { requireUser } from '../core/auth.js';
import { placeOrder, lastPrice, validSymbol } from './brokers.js';
import { nyTime } from '../core/time.js';
import { marketStatus, earlyClose, isTradingDay, nextTradingDay, AFTER_END_MIN, EARLY_AFTER_END_MIN } from '../market/market-calendar.js';
import { fillAt } from '../../public/walk-core.js';
import { orderDay, closeMin, reservedSells } from './desk.js';
import { isOutage } from '../core/reliability.js';
import { logEvent, eventsOf } from './orderlog.js';
import { trailStop, nextWater, toTick } from '../../public/order-core.js';
import { widensStop } from './riskpreview.js';

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const TYPES = ['limit', 'stop', 'stop_limit', 'trailing_stop'];

// When a waiting order may fill (E-13, E-14), as at a brokerage: crypto always; stocks in regular hours; a limit order
// marked `extended` also from 4 AM to the open and from the close to 8 PM (5 PM after an early close), and there only
// at a fresh bid or ask. A market order on the practice account fills at the last price at any hour, as before.
export const deps = { status: () => marketStatus(Date.now()).status, quote: async (userId, symbol) => (await import('./walk.js')).goodQuote(userId, symbol) }; // replaced in tests
async function look(o, px) {
  const s = o.symbol.includes('/') || o.type === 'market' ? 'open' : deps.status(); if (s === 'open') return { px };
  if (!o.extended || !['pre-market', 'after-hours'].includes(s)) return null;
  const at = fillAt({ side: o.side, limit: o.limit_price }, await deps.quote(o.user_id, o.symbol)); return at ? { px: at, at } : null;
}
const lateEnd = day => (earlyClose(day) != null ? EARLY_AFTER_END_MIN : AFTER_END_MIN);
/** The day a day order works: one that trades after hours still has today until 8 PM. */
export function dayOf(extended, t = now()) { if (!extended) return orderDay(t); const n = nyTime(t); return isTradingDay(n.day) && n.minutes < lateEnd(n.day) ? n.day : nextTradingDay(n.day); }

// What happens to an order at a price: 'fill', 'trigger' (a stop-limit becomes a limit) or null.
export function evaluate(o, px) {
  const buy = o.side === 'buy';
  if (o.type === 'market') return 'fill';
  if (o.type === 'limit') return (buy ? px <= o.limit_price : px >= o.limit_price) ? 'fill' : null;
  const stopHit = buy ? px >= o.stop_price : px <= o.stop_price;
  if (o.type === 'stop' || o.type === 'trailing_stop') return stopHit ? 'fill' : null;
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
  // A pair and a walk have their own checks (placePair, walk.js): never taken from a plain order.
  const made = await insert(userId, { ...b, pair: null, walk: null }), px = await lastPrice(made.symbol, userId).catch(() => null);
  // A marketable order fills right away.
  const see = px && await look(made, px); if (see) await check(made, see.px, { at: see.at });
  const o = await one('SELECT * FROM paper_orders WHERE id = ?', made.id);
  if (o.status === 'rejected') throw bad(o.note || 'The order was refused', 409);
  return parse(o);
}
// Two orders for one symbol where the first to fill cancels the other (E-07): a buy above the price and a sell below it,
// a target and a stop, or two entries. Both wait: an order that would fill at once has nothing to be linked to.
export async function placePair(userId, { symbol, time_in_force, a, b, source = 'web' } = {}) {
  const sym = String(symbol || '').trim().toUpperCase(); if (!validSymbol(sym)) throw bad('Check the symbol');
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') throw bad('Fill in both orders');
  const last = await lastPrice(sym, userId), legs = [a, b].map(o => ({ side: o.side === 'sell' ? 'sell' : 'buy', type: o.type, qty: o.qty, limit_price: o.limit_price, stop_price: o.stop_price, trail_percent: o.trail_percent, symbol: sym, time_in_force, source }));
  legs.forEach((o, i) => { if (o.type !== 'trailing_stop' && TYPES.includes(o.type) && evaluate({ ...o, limit_price: +o.limit_price, stop_price: +o.stop_price }, last)) throw bad(`Order ${i + 1} would fill now, at ${usd(last)}. In a pair both orders wait for their price.`); });
  if (['side', 'type'].every(k => legs[0][k] === legs[1][k]) && ['limit_price', 'stop_price', 'trail_percent'].every(k => +(legs[0][k] || 0) === +(legs[1][k] || 0))) throw bad('The two orders are the same');
  const first = await insert(userId, legs[0]);
  try { await insert(userId, { ...legs[1], pair: first.id }); } catch (e) { await end([first], 'cancelled', 'The other order of the pair was refused', ['open']); throw e; }
  return (await all('SELECT * FROM paper_orders WHERE user_id = ? AND oco = ? ORDER BY id', userId, first.id)).map(parse);
}
const mates = o => (o.oco ? all("SELECT id, user_id FROM paper_orders WHERE oco = ? AND id != ? AND status = 'open'", o.oco, o.id) : []);
export async function insert(userId, b) {
  const symbol = String(b.symbol || '').trim().toUpperCase(), side = b.side === 'sell' ? 'sell' : 'buy', type = b.type;
  if (!validSymbol(symbol)) throw bad('Check the symbol');
  if (!(b.bracket ? ['market', 'limit'] : TYPES).includes(type)) throw bad(b.bracket ? 'A bracket order starts with a market or limit order' : 'Pick limit, stop, stop limit or trailing stop');
  const extended = (b.extended === true || [true, 'true'].includes(b.extended_hours)) && !symbol.includes('/');
  if (extended && (type !== 'limit' || b.bracket || b.pair || b.walk)) throw bad('Outside regular hours only a plain limit order trades');
  if (extended && !Number.isInteger(+b.qty)) throw bad('Outside regular hours only whole shares trade');
  const qty = +b.qty; if (!(qty > 0)) throw bad('Enter how many shares (dollar amounts are for market orders)');
  const limit = type.includes('limit') ? toTick(b.limit_price, symbol) : null; let stop = ['stop', 'stop_limit'].includes(type) ? toTick(b.stop_price, symbol) : null, trail = null;
  if ((type === 'limit' || type === 'stop_limit') && !(limit > 0)) throw bad('Enter the limit price');
  if ((type === 'stop' || type === 'stop_limit') && !(stop > 0)) throw bad('Enter the stop price');
  if (type === 'trailing_stop') {
    const pct = +b.trail_percent || null, amount = +b.trail_price || null, water = await lastPrice(symbol, userId);
    if (!(pct > 0) === !(amount > 0)) throw bad('Enter the trail as a percent or a dollar amount (one of the two)');
    if (pct >= 50 || (amount && amount >= water * 0.5)) throw bad('A trail of 50% or more is not allowed');
    trail = { pct, amount, water }; stop = trailStop({ side, water, pct, amount }, symbol);
    if (!stop) throw bad('Enter the trail as a percent or a dollar amount (one of the two)');
  }
  const tif = b.time_in_force === 'gtc' ? 'gtc' : 'day';
  const exits = b.bracket ? await bracketOf(userId, b, { symbol, side, qty, type, limit }) : null;
  if (side === 'sell') {
    const p = await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", userId, symbol);
    let free = (p?.qty || 0) - await reservedSells(userId, symbol);
    // The other half of the pair is not counted: only one of the two can sell.
    const mate = b.pair ? await one('SELECT side, qty FROM paper_orders WHERE id = ?', b.pair) : null; if (mate?.side === 'sell') free += mate.qty;
    if (qty > free + 1e-9) throw bad(p?.qty ? `You can sell up to ${+free.toFixed(6)} ${symbol} (you hold ${p.qty}${free < p.qty ? '; the rest is promised to open sell orders' : ''})` : `You hold no ${symbol} in the paper account`, 409);
  } else {
    const a = await one('SELECT cash FROM paper_accounts WHERE user_id = ?', userId);
    const px = b.walk?.worst || limit || stop || await lastPrice(symbol, userId);
    if (qty * px > (a?.cash || 0) + 1e-6) throw bad(shortBy(qty * px, a?.cash || 0), 409);
  }
  // The entry and its exits are saved together, so an entry can never fill without them.
  const id = await tx(async t => {
    const add = async o => Number((await t.run('INSERT INTO paper_orders (user_id, symbol, side, qty, type, limit_price, stop_price, tif, day, why, created_at, status, parent_id, role, trail_price, trail_pct, water, source, extended) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', userId, symbol, o.side, qty, o.type, o.limit || null, o.stop || null, tif, dayOf(extended), o.why ? String(o.why).slice(0, 400) : null, now(), o.status || 'open', o.parent || null, o.role || null, o.trail?.amount || null, o.trail?.pct || null, o.trail?.water || null, b.source ? String(b.source).slice(0, 40) : null, extended ? 1 : null)).lastInsertRowid);
    const entry = await add({ side, type, limit, stop, trail, why: b.why, role: exits ? 'entry' : null });
    if (b.walk) await t.run('UPDATE paper_orders SET walk = ?, walk_at = ? WHERE id = ?', JSON.stringify(b.walk), now(), entry);
    if (b.pair) {
      const x = await t.run("UPDATE paper_orders SET oco = ? WHERE id = ? AND user_id = ? AND symbol = ? AND status = 'open'", b.pair, b.pair, userId, symbol);
      if (!x.changes) throw bad('The first order ended just now, so the pair was not placed', 409);
      await t.run('UPDATE paper_orders SET oco = ? WHERE id = ?', b.pair, entry);
    }
    if (exits) {
      await add({ side: 'sell', type: 'limit', limit: exits.tp, status: 'held', parent: entry, role: 'target', why: `Your bracket order: ${symbol} reached your target of ${usd(exits.tp)}.` });
      await add({ side: 'sell', type: exits.slLimit ? 'stop_limit' : 'stop', stop: exits.sl, limit: exits.slLimit, status: 'held', parent: entry, role: 'stop', why: `Your bracket order: ${symbol} reached your stop of ${usd(exits.sl)}.` });
    }
    return entry;
  });
  await logEvent(userId, id, 'accepted', { qty, note: 'Waiting for its price' + (extended ? ', also outside regular hours' : symbol.includes('/') || type === 'market' || deps.status() === 'open' ? '' : '. It can fill once the market is open') });
  return one('SELECT * FROM paper_orders WHERE id = ?', id);
}
const get = (userId, id) => one('SELECT * FROM paper_orders WHERE id = ? AND user_id = ?', +id, userId);
// Ends orders that are still in one of `from`, and writes the step and its reason down for each one that really ended.
async function end(rows, status, note, from = ['open', 'held']) {
  let n = 0;
  for (const o of rows) {
    const x = await run(`UPDATE paper_orders SET status = ?, note = COALESCE(?, note) WHERE id = ? AND status IN (${from.map(() => '?').join(',')})`, status, note, o.id, ...from);
    if (x.changes) { n++; await logEvent(o.user_id, o.id, status, { note }); }
  }
  return n;
}
// Cancels one open order. A cancelled entry takes its exits with it, and an order of a pair the other one. false when it is no longer open.
export async function cancelOne(userId, id, note = null) {
  const o = await get(userId, id); if (!o || o.status !== 'open' || !await end([o], 'cancelled', note, ['open'])) return false;
  await end(await mates(o), 'cancelled', 'Cancelled with its linked order', ['open']);
  await settleBrackets(); return true;
}
// Changes a working order in place (E-15): shares, limit, stop, trail or how long it stays. A new limit on a bracket's
// entry moves both exits by the same amount (E-06). Throws when the order filled or ended in the meantime.
export async function modify(userId, id, b = {}) {
  const o = await get(userId, id), given = k => b[k] !== undefined && b[k] !== null && b[k] !== '';
  if (!o || !['open', 'held'].includes(o.status)) throw bad('That order is no longer open', 404);
  const n = { qty: o.qty, limit: o.limit_price, stop: o.stop_price, tif: o.tif, tp: o.trail_price, tpct: o.trail_pct }, said = [], num = (k, name) => { const v = +b[k]; if (!(v > 0)) throw bad(`Enter ${name} above zero`); return v; };
  if (given('qty') && num('qty', 'a number of shares') !== o.qty) {
    if (o.parent_id) throw bad('The shares of a target or stop follow the bracket order they belong to');
    n.qty = +b.qty; if (o.role === 'entry' && !Number.isInteger(n.qty)) throw bad('Bracket orders need a whole number of shares');
    said.push(`shares ${o.qty} to ${n.qty}`);
  }
  if (given('limit_price')) { if (!o.type.includes('limit')) throw bad('This order has no limit price'); n.limit = toTick(num('limit_price', 'a limit price'), o.symbol); if (n.limit !== o.limit_price) said.push(`limit ${usd(o.limit_price)} to ${usd(n.limit)}`); }
  if (given('stop_price')) { if (!['stop', 'stop_limit'].includes(o.type)) throw bad(o.type === 'trailing_stop' ? 'A trailing stop moves by itself: change its trail' : 'This order has no stop price'); n.stop = toTick(num('stop_price', 'a stop price'), o.symbol); if (n.stop !== o.stop_price) said.push(`stop ${usd(o.stop_price)} to ${usd(n.stop)}`); }
  if (given('trail')) {
    if (o.type !== 'trailing_stop') throw bad('This order has no trail'); const v = num('trail', 'a trail');
    if (o.trail_pct ? v >= 50 : v >= o.water * 0.5) throw bad('A trail of 50% or more is not allowed');
    if (v !== (o.trail_pct || o.trail_price)) said.push(`trail ${o.trail_pct ? `${o.trail_pct}% to ${v}%` : `${usd(o.trail_price)} to ${usd(v)}`}`);
    if (o.trail_pct) n.tpct = v; else n.tp = v; n.stop = trailStop({ side: o.side, water: o.water, pct: n.tpct, amount: n.tp }, o.symbol);
  }
  if (given('time_in_force')) { n.tif = b.time_in_force === 'gtc' ? 'gtc' : 'day'; if (n.tif !== o.tif) said.push(n.tif === 'gtc' ? 'stays until cancelled' : 'ends today'); }
  if (!said.length) return parse(o);
  const stops = o.walk && (n.limit !== o.limit_price || n.qty !== o.qty || n.tif !== o.tif); if (stops) said.push('no longer walks'); // E-12: the member took over
  const held = (await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", userId, o.symbol))?.qty || 0;
  // Locked stops (RISK-01): a protective stop never moves away from the price.
  if (n.stop !== o.stop_price || n.tp !== o.trail_price || n.tpct !== o.trail_pct) {
    const { getRisk } = await import('./risk.js');
    const why = (await getRisk(userId)).lockStops && widensStop({ side: o.side, type: o.type, stop_price: o.stop_price, trail_percent: o.trail_pct, trail_price: o.trail_price }, { stop_price: n.stop, trail: n.tpct || n.tp }, held);
    if (why) throw Object.assign(bad(why, 409), { risk: true });
  }
  if (!o.parent_id && n.qty > o.qty && o.side === 'sell') { const free = held - await reservedSells(userId, o.symbol) + o.qty; if (n.qty > free + 1e-9) throw bad(`You can sell up to ${+free.toFixed(6)} ${o.symbol}`, 409); }
  if (o.side === 'buy') { const cash = (await one('SELECT cash FROM paper_accounts WHERE user_id = ?', userId))?.cash || 0, px = n.limit || n.stop || await lastPrice(o.symbol, userId); if (n.qty * px > cash + 1e-6) throw bad(shortBy(n.qty * px, cash), 409); }
  const kids = o.role === 'entry' ? await all("SELECT * FROM paper_orders WHERE parent_id = ? AND status = 'held'", o.id) : o.parent_id ? await all("SELECT * FROM paper_orders WHERE parent_id = ? AND id != ? AND status IN ('open', 'held')", o.parent_id, o.id) : [];
  // The target stays above the stop, and an entry's exits keep their distance from it.
  if (o.parent_id && kids[0]) { const tp = o.role === 'target' ? n.limit : kids[0].limit_price, sl = o.role === 'stop' ? n.stop : kids[0].stop_price; if (!(tp > sl)) throw bad(`The target (${usd(tp)}) must stay above the stop (${usd(sl)})`); }
  const d = o.role === 'entry' && n.limit && o.limit_price ? n.limit - o.limit_price : 0, moved = k => ({ limit: k.limit_price ? toTick(k.limit_price + d, o.symbol) : null, stop: k.stop_price ? toTick(k.stop_price + d, o.symbol) : null });
  if (d && kids.some(k => k.stop_price && !(k.stop_price + d > 0))) throw bad('That price would push the stop below zero');
  if (o.extended && !Number.isInteger(n.qty)) throw bad('Outside regular hours only whole shares trade');
  const stamp = n.tif === 'day' ? dayOf(o.extended) : o.day;
  await tx(async t => {
    const x = await t.run('UPDATE paper_orders SET qty = ?, limit_price = ?, stop_price = ?, trail_price = ?, trail_pct = ?, tif = ?, day = ?, triggered = CASE WHEN stop_price IS NOT ? THEN 0 ELSE triggered END, walk = CASE WHEN ? THEN NULL ELSE walk END WHERE id = ? AND status = ?', n.qty, n.limit, n.stop, n.tp, n.tpct, n.tif, stamp, n.stop, stops ? 1 : 0, o.id, o.status);
    if (!x.changes) throw bad('That order filled or ended just now, so it was not changed', 409);
    if (o.role === 'entry') for (const k of kids) { const m = moved(k); await t.run("UPDATE paper_orders SET qty = ?, limit_price = ?, stop_price = ?, tif = ? WHERE id = ? AND status = 'held'", n.qty, m.limit, m.stop, n.tif, k.id); }
  });
  await logEvent(userId, o.id, 'modified', { note: `Changed: ${said.join(', ')}`, qty: n.qty });
  if (d) for (const k of kids) { const m = moved(k); await logEvent(userId, k.id, 'modified', { note: `Moved with the entry: ${k.role} ${usd(k.role === 'stop' ? k.stop_price : k.limit_price)} to ${usd(k.role === 'stop' ? m.stop : m.limit)}` }); }
  const now2 = await get(userId, o.id), px = now2.status === 'open' ? await lastPrice(o.symbol, userId).catch(() => null) : null;
  const see = px && await look(now2, px); if (see) await check(now2, see.px, { at: see.at });
  return parse(await get(userId, o.id));
}
// A member's own orders: a fill, a refusal or an expiry that happens later goes to the inbox, fills and refusals also to
// the devices that take order messages. Automations tell the member themselves. Never a text or an email.
const OWN = new Set(['web', 'manual', 'ai', 'sms', 'hotline']);
async function tell(o, title, body, push = true) {
  if (!OWN.has(o.source || '')) return;
  const m = { title, body, url: '/app#/orders?status=all', kind: 'orders' };
  await import('../messaging/inbox.js').then(I => I.saveMessage(o.user_id, m)).catch(e => console.warn('order notice', e.message));
  if (push) await import('../messaging/webpush.js').then(W => W.pushToUser(o.user_id, { ...m, save: false })).catch(() => {});
}
const lineOf = (o, qty = o.qty) => `${o.side === 'sell' ? 'Sell' : 'Buy'} ${qty} ${o.symbol} (${o.type.replace('_', ' ')})`;
// A filled entry opens its exits; an entry that ended without filling drops them.
async function settleBrackets(t = now()) {
  const ready = await all("SELECT id, user_id, role FROM paper_orders WHERE status = 'held' AND parent_id IN (SELECT id FROM paper_orders WHERE role = 'entry' AND status = 'filled')");
  await run(`UPDATE paper_orders SET status = 'open', day = ?, created_at = ? WHERE status = 'held' AND parent_id IN (SELECT id FROM paper_orders WHERE role = 'entry' AND status = 'filled')`, orderDay(t), t);
  for (const o of ready) await logEvent(o.user_id, o.id, 'accepted', { note: 'The entry filled: this exit is now working' });
  await end(await all("SELECT id, user_id FROM paper_orders WHERE status = 'held' AND parent_id IN (SELECT id FROM paper_orders WHERE role = 'entry' AND status IN ('cancelled', 'expired', 'rejected'))"), 'cancelled', 'The entry did not fill');
}
// Every open order, or only those for one symbol. Returns how many were working.
export async function cancelAll(userId, symbol = null) {
  const rows = await all(`SELECT id, user_id, status FROM paper_orders WHERE user_id = ? AND status IN ('open', 'held')${symbol ? ' AND symbol = ?' : ''} ORDER BY id`, userId, ...(symbol ? [String(symbol).toUpperCase()] : []));
  const n = await end(rows.filter(o => o.status === 'open'), 'cancelled', null, ['open']);
  await end(rows.filter(o => o.status === 'held'), 'cancelled', null, ['held', 'open']);
  return n;
}
// at: the bid or ask a walking order fills at (E-12); the others fill at the last price.
export async function check(o, px, { later = false, at = null } = {}) {
  if (o.type === 'trailing_stop') { // the trigger follows the best price seen, and never goes back
    const water = nextWater(o.side, o.water, px), stop = trailStop({ side: o.side, water, pct: o.trail_pct, amount: o.trail_price }, o.symbol);
    if (stop && water !== o.water) { await run("UPDATE paper_orders SET water = ?, stop_price = ? WHERE id = ? AND status = 'open' AND water IS ? AND trail_pct IS ? AND trail_price IS ?", water, stop, o.id, o.water, o.trail_pct, o.trail_price); o = { ...o, water, stop_price: stop }; }
  }
  const r = evaluate(o, px);
  if (r === 'trigger') { await run('UPDATE paper_orders SET triggered = 1 WHERE id = ?', o.id); await logEvent(o.user_id, o.id, 'triggered', { note: `The price reached the stop (${usd(o.stop_price)}). Now a limit order at ${usd(o.limit_price)}`, price: px }); return 'triggered'; }
  if (r !== 'fill') return null;
  // Claim the order first so two checks can never fill it twice.
  // One exit of a bracket never starts while the other is filling or filled.
  const claim = await run(`UPDATE paper_orders SET status = 'filling' WHERE id = ? AND status = 'open' AND (parent_id IS NULL OR NOT EXISTS
    (SELECT 1 FROM paper_orders s WHERE s.parent_id = paper_orders.parent_id AND s.id != paper_orders.id AND s.status IN ('filling', 'filled')))
    AND (oco IS NULL OR NOT EXISTS (SELECT 1 FROM paper_orders s WHERE s.oco = paper_orders.oco AND s.id != paper_orders.id AND s.status IN ('filling', 'filled')))`, o.id);
  if (!claim.changes) return null;
  let qty = o.qty;
  try {
    if (o.parent_id) {
      const held = (await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper' AND symbol = ?", o.user_id, o.symbol))?.qty || 0;
      if (!(held > 0)) { await end([o, ...await all("SELECT id, user_id FROM paper_orders WHERE parent_id = ? AND id != ? AND status = 'open'", o.parent_id, o.id)], 'cancelled', 'The shares were already sold', ['open', 'filling']); return null; }
      qty = Math.min(qty, held);
    }
    // byHand: the order was allowed when it was placed, so a paused day doesn't refuse it now.
    const f = await placeOrder(o.user_id, 'paper', { symbol: o.symbol, side: o.side, qty, why: o.why, byHand: true, ...(at ? { fillAt: at } : {}) }, at ? (o.walk ? 'paper-walk' : 'paper-extended') : 'paper-' + o.type);
    await run("UPDATE paper_orders SET status = 'filled', qty = ?, fill_price = ?, filled_at = ? WHERE id = ?", f.qty || qty, f.price, now(), o.id);
    await logEvent(o.user_id, o.id, 'filled', { qty: f.qty || qty, price: f.price, note: `${f.qty || qty} at ${usd(f.price)}` });
    if (later) await tell(o, 'Practice order filled', `${lineOf(o, f.qty || qty)} filled at ${usd(f.price)}. Practice money.`);
    if (o.role === 'entry') { if (f.qty && f.qty !== qty) await run('UPDATE paper_orders SET qty = ? WHERE parent_id = ?', f.qty, o.id); await settleBrackets(); }
    await end(await mates(o), 'cancelled', 'Cancelled: its linked order filled first', ['open']);
    if (o.parent_id) await end(await all("SELECT id, user_id FROM paper_orders WHERE parent_id = ? AND id != ? AND status = 'open'", o.parent_id, o.id), 'cancelled', `Cancelled: the ${o.role} filled first`, ['open']);
    return 'filled';
  } catch (e) {
    // A bracket's exit protects a holding and an outage passes: both stay open and try again in a minute.
    if (o.parent_id || isOutage(e)) { await run("UPDATE paper_orders SET status = 'open', note = ? WHERE id = ?", String(e.message).slice(0, 200), o.id); return null; }
    await run("UPDATE paper_orders SET status = 'rejected', note = ? WHERE id = ?", String(e.message).slice(0, 200), o.id);
    await logEvent(o.user_id, o.id, 'rejected', { note: e.message, price: px });
    if (later) await tell(o, 'Practice order refused', `${lineOf(o)}: ${e.message}`);
    return 'rejected';
  }
}
// Every minute: fill what reached its price; Day orders end at the close, GTC after 90 days.
export async function runPaperOrders(t = now()) {
  const n = nyTime(t); let done = 0;
  for (const o of await all("SELECT * FROM paper_orders WHERE status = 'open' AND ((tif = 'day' AND (day < ? OR (day = ? AND CASE WHEN extended = 1 THEN ? ELSE ? END))) OR created_at < ?) LIMIT 2000", n.day, n.day, n.minutes >= lateEnd(n.day) - 1 ? 1 : 0, n.minutes >= closeMin(n.day) ? 1 : 0, t - 90 * 864e5)) {
    const why = o.tif === 'day' ? (o.extended ? 'A day order that trades after hours ends at 8 PM New York time' : 'A day order ends at the close') : 'Orders stay open for up to 90 days';
    if (await end([o], 'expired', why, ['open'])) await tell(o, 'Practice order ended without a fill', `${lineOf(o)} did not reach its price. ${why}.`, false);
  }
  await settleBrackets(t);
  // The other half of a pair never outlives a fill, also after a restart in between.
  await end(await all("SELECT id, user_id FROM paper_orders WHERE status = 'open' AND oco IN (SELECT oco FROM paper_orders WHERE oco IS NOT NULL AND status = 'filled')"), 'cancelled', 'Cancelled: its linked order filled first', ['open']);
  // Exits whose shares were sold another way must not sell shares bought later.
  await end(await all(`SELECT id, user_id FROM paper_orders WHERE status = 'open' AND parent_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM positions p WHERE p.user_id = paper_orders.user_id AND p.account = 'paper' AND p.symbol = paper_orders.symbol AND p.qty > 0)`), 'cancelled', 'The shares were already sold', ['open']);
  // (the last minute before 8 PM counts as the end: the job doesn't run after it on a Friday)
  // With the market closed only the orders that can fill are read, so the waiting ones never crowd them out.
  const st = deps.status(), open = await all(`SELECT * FROM paper_orders WHERE status = 'open'${st === 'open' ? '' : ` AND (symbol LIKE '%/%' OR type = 'market'${['pre-market', 'after-hours'].includes(st) ? ' OR extended = 1' : ''})`} ORDER BY id LIMIT 500`);
  const prices = new Map();
  if (open.some(o => o.walk)) await (await import('./walk.js')).runWalks();
  for (const o of open) {
    if (o.walk) continue;
    if (!prices.has(o.symbol)) prices.set(o.symbol, await lastPrice(o.symbol, o.user_id).catch(() => null));
    const px = prices.get(o.symbol); if (!px) continue;
    const see = await look(o, px); if (see && await check(o, see.px, { later: true, at: see.at }) === 'filled') done++;
  }
  return done;
}
export const parse = o => o && ({ id: o.id, symbol: o.symbol, side: o.side, qty: o.qty, type: o.type, limitPrice: o.limit_price, stopPrice: o.stop_price, tif: o.tif, status: o.status === 'filling' ? 'open' : o.status, triggered: !!o.triggered, fillPrice: o.fill_price, note: o.note, at: o.created_at, filledAt: o.filled_at, ...(o.type === 'trailing_stop' ? { trailPct: o.trail_pct, trailPrice: o.trail_price, best: o.water } : {}), ...(o.role ? { role: o.role, parentId: o.parent_id } : {}), ...(o.oco ? { pair: o.oco } : {}), ...(o.extended ? { extended: true } : {}), ...(o.walk ? { walk: JSON.parse(o.walk) } : {}) });
export async function openOrders(userId, { held = false } = {}) { return (await all(`SELECT * FROM paper_orders WHERE user_id = ? AND status IN ('open', 'filling'${held ? ", 'held'" : ''}) ORDER BY id DESC`, userId)).map(parse); }

// One order with every step it went through.
export async function detail(userId, id) {
  const o = await get(userId, id); if (!o) throw bad('Order not found', 404);
  const steps = await eventsOf(userId, o.id);
  // An order from before the steps were kept still shows when it was placed and how it ended.
  if (!steps.length) { steps.push({ state: 'accepted', at: o.created_at }); if (o.status === 'filled') steps.push({ state: 'filled', at: o.filled_at, qty: o.qty, price: o.fill_price }); else if (!['open', 'held', 'filling'].includes(o.status)) steps.push({ state: o.status, note: o.note, at: null }); }
  return { ...parse(o), timeline: steps };
}

export const paperOrdersRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => res.json((await all('SELECT * FROM paper_orders WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.user.id)).map(parse)));
  r.post('/', async (req, res) => res.json(await place(req.user.id, { ...(req.body || {}), source: 'web' })));
  r.post('/pair', async (req, res) => {
    const b = req.body || {}, sym = String(b.symbol || '').trim().toUpperCase(), last = await lastPrice(sym, req.user.id).catch(() => null), { protectOrder } = await import('./protect.js');
    for (const o of [b.a, b.b]) if (o?.type === 'limit') await protectOrder(req.user.id, 'paper', { symbol: sym, side: o.side === 'sell' ? 'sell' : 'buy', type: 'limit', limit: o.limit_price, confirmed: b.confirmPrice === true }, 'web', { last }); // X-07
    const orders = await placePair(req.user.id, { ...b, source: 'web' });
    await audit(req.user.id, 'paper_order_pair', { ids: orders.map(o => o.id), symbol: sym }, req.ip); res.json({ orders });
  });
  r.post('/walk', async (req, res) => { const o = await (await import('./walk.js')).placeWalk(req.user.id, req.body || {}); await audit(req.user.id, 'paper_order_walk', { id: o.id, symbol: o.symbol, status: o.status }, req.ip); res.json(o); });
  r.get('/:id', async (req, res) => res.json(await detail(req.user.id, req.params.id)));
  r.patch('/:id', async (req, res) => {
    if (+req.body?.limit_price > 0) { const c = await detail(req.user.id, req.params.id); await (await import('./protect.js')).protectOrder(req.user.id, 'paper', { symbol: c.symbol, side: c.side, type: c.type, limit: req.body.limit_price, confirmed: req.body.confirmPrice === true }, 'web', { last: await lastPrice(c.symbol, req.user.id).catch(() => null) }); } // X-07
    const o = await modify(req.user.id, req.params.id, req.body || {}); await audit(req.user.id, 'paper_order_changed', { id: o.id, status: o.status }, req.ip); res.json(o);
  });
  r.delete('/:id', async (req, res) => {
    if (!await cancelOne(req.user.id, req.params.id)) throw bad('That order is no longer open', 404);
    res.json({ ok: true });
  });
  r.delete('/', async (req, res) => res.json({ cancelled: await cancelAll(req.user.id, req.query.symbol || null) }));
  return r;
})();
