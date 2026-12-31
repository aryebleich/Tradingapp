// BTOOL-01: a library strategy on a member's own broker account (SnapTrade). The strategy works out its trades as
// always, but nothing is sent by itself: the member opens the review, sees every order with the broker's estimate, and
// confirms. Buys that need money from today's sales come in a second review, once the broker shows that cash.
import { run, now } from '../core/db.js';
import { accountSummary } from '../trading/brokers.js';
import { makePlan, onSent, ownAccounts, fitCash, LATER, SHORT } from '../trading/orderplan.js';
import { isSnap } from '../ext/snaptrade.js';
import { ALL, RISK_NOTE, symbols } from '../trading/leveraged.js';
import { strategyWhy } from '../trading/why.js';
import { mine, walkdown, nyNow } from './runner.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), DAY = 864e5;
export async function needOwn(userId, account) { if (!(await ownAccounts(userId, 'ownStrategies')).some(a => a.id === account)) throw bad('This broker account can\'t run strategies right now. Check it under Other brokerages.', 409); }

export async function reviewStrategy(s, userId, { overrides } = {}) {
  if (!isSnap(s.account)) throw bad('This strategy doesn\'t run on a broker account you linked.', 409);
  await needOwn(userId, s.account);
  if (!s.ready) throw bad(`Choose the tickers first: ${s.missing.join(', ')}`, 409);
  const sum = await accountSummary(userId, s.account), have = Object.fromEntries((sum.positions || []).map(p => [p.symbol, +p.qty || 0]));
  // Shares sold outside the strategy are forgotten. For a day after its own orders the strategy trusts its own count: a
  // broker can be slow to show a new position, and a second buy must not come from that.
  const mineNow = Object.entries(s.state.holdings || {}).map(([t, q]) => [t, now() - (s.state.sentAt || 0) < DAY ? q : Math.min(q, Math.floor(have[t] || 0))]).filter(([, q]) => q > 0);
  const base = { ...s, allocation: s.allocation * 0.99, wholeShares: true, leverage: 1, state: { ...s.state, holdings: Object.fromEntries(mineNow) } }, today = nyNow().day, p = s.state.pending;
  let list, weights = null;
  if (p?.stop && p.day === today) list = p.orders.map(o => ({ symbol: o.ticker, side: 'sell', qty: Math.min(o.qty, base.state.holdings[o.ticker] || 0), price: o.price, why: `"${s.name}" trailing stop: ${o.ticker} fell ${s.stopPct}% or more from its high.` })).filter(o => o.qty > 0);
  else {
    const w = await walkdown(base, userId, { overrides });
    if (w.capital?.error) throw bad(w.capital.error, 409);
    if (s.spec.kind === 'tree' && !w.complete) throw bad('Not every step could be decided today, so there is nothing to review yet.', 409);
    weights = w.weights;
    list = w.orders.filter(o => o.delta).map(o => ({ symbol: o.ticker, side: o.delta > 0 ? 'buy' : 'sell', qty: Math.floor(Math.abs(o.delta) + 1e-9), price: o.price, why: strategyWhy(s, w, o.ticker, o.delta > 0 ? 'buy' : 'sell', { overrides }) })).filter(o => o.qty > 0);
  }
  if (!list.length) throw bad('No change today: your shares already match the strategy.', 409);
  const { orders, later } = fitCash(list.map(o => ({ account: s.account, ...o })), { [s.account]: sum.cash });
  if (!orders.length) throw bad('This account has no free cash for the buys yet. Come back once your broker shows the money.', 409);
  const lev = new Set(symbols(ALL)), wait = later.length > 0 && orders.some(o => o.side === 'sell');
  return makePlan(userId, 'strategy', s.name, orders, { strategyId: s.id, weights, later: wait ? later.length : 0, note: [wait ? LATER : later.length ? SHORT : '', orders.some(o => lev.has(o.symbol)) ? RISK_NOTE : ''].filter(Boolean).join(' ') });
}

onSent('strategy', async (userId, meta, results) => {
  const s = await mine(meta.strategyId, userId).catch(() => null); if (!s) return;
  const holdings = { ...(s.state.holdings || {}) }, highs = { ...(s.state.highs || {}) };
  for (const r of results.filter(x => x.ok || (x.unsure && x.side === 'buy'))) { // unsure: count it, so it is not bought twice
    holdings[r.symbol] = Math.max(0, (holdings[r.symbol] || 0) + (r.side === 'buy' ? r.qty : -r.qty));
    if (!holdings[r.symbol]) { delete holdings[r.symbol]; delete highs[r.symbol]; } else if (r.price) highs[r.symbol] = Math.max(highs[r.symbol] || 0, r.price);
  }
  const state = { ...s.state, holdings, highs, sentAt: now(), unfinished: meta.later > 0 }; delete state.pending;
  if (s.spec?.kind === 'pullback' && meta.weights) state.held = Object.fromEntries(Object.keys(meta.weights).map(t => [t, s.state.held?.[t] || nyNow().day]));
  const summary = results.map(r => `${r.ok ? '' : '✗ '}${r.side.toUpperCase()} ${r.qty} ${r.symbol}`).join(', ');
  await run('UPDATE user_strategies SET state = ?, last_run = ?, last_result = ? WHERE id = ?', JSON.stringify(state), nyNow().day, JSON.stringify({ weights: meta.weights || s.lastResult?.weights || {}, summary, at: now() }), s.id);
  await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, detail, at) VALUES (?,?,?,?,?,?)', s.id, userId, 'approved', summary, JSON.stringify({ results }), now());
});
/** A trailing stop on an account where Brightolio never sells by itself: the sale waits for the member. Once a day per ticker. */
export function stopWaits(s, ticker, qty, price, day) {
  const p = s.state.pending, cur = p?.stop && p.day === day ? p : null;
  if (cur?.orders.some(o => o.ticker === ticker)) return false;
  s.state.pending = { day, stop: true, at: now(), orders: [...(cur?.orders || []), { ticker, side: 'sell', qty, price }] };
  return true;
}
