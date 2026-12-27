// EXEC-02: what a member's own past orders paid in spread. Each order sent through Brightolio records the bid and ask at
// that moment (execution.js); the fill is compared with the middle of that quote. An order counts only when the quote
// then is known, fresh and usable, and the order filled soon after; every other filled order is counted as not checked,
// with the reason. Nothing is estimated for those.
import { all } from '../core/db.js';

const SOON = 60e3, OLD = 60e3, WIDE = 0.05, LIMIT = 5000;
const REASONS = { noQuote: 'no bid and ask were recorded when it was sent', oldQuote: 'the quote was more than a minute old', wideQuote: 'the bid and ask were more than 5% apart', lateFill: 'it filled more than a minute after it was sent' };
const cents = x => Math.round(x * 100) / 100;

/** One filled order against the quote when it was sent: { skip } or its numbers. A positive cost is worse than the middle. */
export function checkFill(sent, fill) {
  const q = sent?.quote; if (!(q?.bid > 0) || !(q?.ask > 0) || q.ask < q.bid) return { skip: 'noQuote' };
  const age = (q.capturedAt || sent.at) - Date.parse(q.quoteTime || ''); if (age > OLD) return { skip: 'oldQuote' };
  const mid = (q.bid + q.ask) / 2; if ((q.ask - q.bid) / mid > WIDE) return { skip: 'wideQuote' };
  if (Math.abs(fill.at - sent.at) > SOON) return { skip: 'lateFill' };
  const each = /^[A-Z]{1,6}\d{6}[CP]\d{8}$/.test(fill.symbol || '') ? 100 : 1; // an option contract covers 100 shares
  const qty = +fill.qty || (sent.notional > 0 ? sent.notional / fill.price : 0); if (!(qty > 0)) return { skip: 'noQuote' };
  const value = qty * fill.price * each, atMid = qty * mid * each, cost = fill.side === 'sell' ? atMid - value : value - atMid;
  return { symbol: fill.symbol, side: fill.side, venue: fill.venue, at: sent.at, qty, price: fill.price, bid: q.bid, ask: q.ask, mid, value, atMid, cost, bps: cost / atMid * 1e4 };
}

export async function spreadPaid(userId) {
  const rows = await all("SELECT data FROM exec_audit WHERE user_id = ? AND kind IN ('order', 'fill') ORDER BY id DESC LIMIT ?", userId, LIMIT);
  const sent = new Map(), fills = new Map();
  for (const r of rows) {
    const d = JSON.parse(r.data); if (!d.orderRef) continue;
    if (d.event === 'sent') sent.set(d.orderRef, d);
    else if (d.event === 'filled' && d.price > 0 && !fills.has(d.orderRef)) fills.set(d.orderRef, d); // one fill per order, the newest
  }
  const checked = [], skipped = {};
  for (const [ref, f] of fills) { const x = checkFill(sent.get(ref), f); if (x.skip) skipped[x.skip] = (skipped[x.skip] || 0) + 1; else checked.push(x); }
  checked.sort((a, b) => b.at - a.at);
  const sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
  const total = l => ({ orders: l.length, cost: cents(sum(l, 'cost')), bps: l.length ? +(sum(l, 'cost') / sum(l, 'atMid') * 1e4).toFixed(2) : null });
  // Practice fills are simulated, so they never mix with orders that went to a brokerage.
  return { filled: fills.size, brokerage: total(checked.filter(x => x.venue !== 'paper')), practice: total(checked.filter(x => x.venue === 'paper')),
    notChecked: Object.entries(skipped).map(([k, n]) => ({ n, why: REASONS[k] })), partial: rows.length === LIMIT,
    orders: checked.slice(0, 25).map(x => ({ ...x, value: cents(x.value), atMid: cents(x.atMid), cost: cents(x.cost), mid: +x.mid.toFixed(4), bps: +x.bps.toFixed(2) })) };
}
