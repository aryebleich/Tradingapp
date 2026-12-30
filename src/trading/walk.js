// Price-walking limit orders on the practice account (E-12). The order rests in paper_orders like any limit order;
// `walk` holds its step, wait and worst price, `walk_at` when it moved last. A timer moves it every few seconds, and the
// minute job takes it over after a restart. Two server processes can both run a timer: a move and a fill each happen
// only for the one that still finds the order as it was read. It never goes past the worst price.
import { one, run, now, all } from '../core/db.js';
import { quoteAt } from './execution.js';
import { marketStatus } from '../../public/market-calendar.js';
import { planWalk, nextPrice, fillAt } from '../../public/walk-core.js';
import { lastPrice, validSymbol } from './brokers.js';
import { logEvent } from './orderlog.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const MAX_WALKS = 3, FRESH = 90e3;
export const deps = { quote: quoteAt, open: () => marketStatus(Date.now()).open }; // replaced in tests
const crypto = s => s.includes('/');
// A bid and ask that can be used: both sides, not old, and near the last price.
export async function goodQuote(userId, symbol) {
  const last = await lastPrice(symbol, userId).catch(() => null), q = await deps.quote(symbol, null).catch(() => null);
  if (!(q?.bid > 0 && q?.ask >= q?.bid)) return null;
  if (q.quoteTime && Date.now() - Date.parse(q.quoteTime) > FRESH) return null;
  return last && Math.abs((q.bid + q.ask) / 2 - last) / last > 0.03 ? null : q;
}
export async function placeWalk(userId, b = {}) {
  const symbol = String(b.symbol || '').trim().toUpperCase(), side = b.side === 'sell' ? 'sell' : 'buy'; if (!validSymbol(symbol)) throw bad('Check the symbol');
  if (!crypto(symbol) && !deps.open()) throw bad('A walking order works in regular market hours (9:30 a.m. to 4 p.m. New York time). Use a limit order now.', 409);
  if ((await one("SELECT COUNT(*) n FROM paper_orders WHERE user_id = ? AND status = 'open' AND walk IS NOT NULL", userId)).n >= MAX_WALKS) throw bad(`Up to ${MAX_WALKS} orders can walk at a time`, 409);
  const p = planWalk({ side, step: b.step, secs: b.secs, worst: b.worst, symbol }, await goodQuote(userId, symbol));
  const { protectOrder } = await import('./protect.js'); // X-07, for the worst price it can reach
  await protectOrder(userId, 'paper', { symbol, side, type: 'limit', limit: p.worst, confirmed: b.confirmPrice === true }, 'web', { last: await lastPrice(symbol, userId).catch(() => null) });
  const P = await import('./paperorders.js'), o = await P.insert(userId, { symbol, side, qty: b.qty, type: 'limit', limit_price: p.start, time_in_force: 'day', source: 'web', walk: { step: p.step, secs: p.secs, worst: p.worst } });
  await tick(o.id); return P.parse(await one('SELECT * FROM paper_orders WHERE id = ?', o.id));
}
const timers = new Map();
function arm(id, secs) { if (timers.has(id)) return; const t = setTimeout(() => { timers.delete(id); tick(id, { later: true }).catch(e => console.warn('walking order', e.message)); }, secs * 1000); t.unref?.(); timers.set(id, t); }
/** Looks at one walking order: fills it, moves it one step, or leaves it. Returns 'filled', 'moved' or null. */
export async function tick(id, { later = false, t = now() } = {}) {
  let o = await one("SELECT * FROM paper_orders WHERE id = ? AND status = 'open' AND walk IS NOT NULL", id); if (!o) return null;
  const w = JSON.parse(o.walk); arm(o.id, w.secs);
  if (!crypto(o.symbol) && !deps.open()) return null;
  const q = await goodQuote(o.user_id, o.symbol); if (!q) return null;
  const { check } = await import('./paperorders.js'), fill = async () => { const at = fillAt({ side: o.side, limit: o.limit_price }, q); return at ? check(o, at, { later, at }) : null; };
  if (await fill() === 'filled') return 'filled';
  const next = nextPrice({ side: o.side, limit: o.limit_price, step: w.step, worst: w.worst, symbol: o.symbol });
  if (t - o.walk_at < w.secs * 1000 - 250 || next === o.limit_price) return null;
  const x = await run("UPDATE paper_orders SET limit_price = ?, walk_at = ? WHERE id = ? AND status = 'open' AND walk IS NOT NULL AND limit_price = ? AND walk_at = ?", next, t, o.id, o.limit_price, o.walk_at);
  if (!x.changes) return null;
  await logEvent(o.user_id, o.id, 'modified', { note: `Moved to ${next}${next === w.worst ? ', your worst price' : ''} (bid ${q.bid}, ask ${q.ask})`, price: next });
  o = { ...o, limit_price: next }; return await fill() === 'filled' ? 'filled' : 'moved';
}
/** The minute job: every open walking order gets a look, and its timer back after a restart. */
export async function runWalks() { for (const o of await all("SELECT id FROM paper_orders WHERE status = 'open' AND walk IS NOT NULL LIMIT 500")) await tick(o.id, { later: true }); }
