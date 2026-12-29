// The risk preview shown in every order review (RISK-01): what this one order could lose, what it does to
// cash and margin, and how the position fits the account. Read only: it never places or changes an order.
//  - worst case: a long can lose everything put in; a short has no upper limit;
//  - at the stop: the loss if the stop fills at its price (gaps can make it larger);
//  - a typical and a rough day, from the symbol's own last 20 days (one and two standard deviations);
//  - weight of the position before and after, and the effective exposure of the whole account, which counts a
//    3x fund at three times its value;
//  - a dry run of the member's own risk rules (checkOrder), so a refusal is seen before the order is sent.
import { LEVERAGED, RISK_NOTE } from './leveraged.js';
import { shortBy } from './ordererrors.js';

const LEV = new Map(LEVERAGED.map(x => [x[0], x[2]]));
export const leverageOf = s => LEV.get(String(s || '').toUpperCase()) || 1;
const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const pos = v => (Number.isFinite(+v) && +v > 0 ? +v : null);
const usd = x => '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Reward to risk of an entry with a stop and a target; null when a level is missing or on the wrong side.
export function rewardRisk(side, entry, stop, target) {
  const s = side === 'sell' ? -1 : 1, risk = (entry - stop) * s, reward = (target - entry) * s;
  return pos(entry) && pos(stop) && pos(target) && risk > 0 && reward > 0 ? reward / risk : null;
}
// Shares that keep the loss at the stop inside riskPct of the account.
export function sharesFor({ equity, riskPct, entry, stop }) {
  const per = Math.abs(entry - stop);
  return equity > 0 && riskPct > 0 && per > 0 ? Math.floor(equity * riskPct / 100 / per) : null;
}
// The two opt-in entry rules (Risk controls): a smallest reward-to-risk ratio and a largest loss at the stop.
// They only apply to entries that carry a stop. Returns a refusal message or null.
export function entryRules(s, { side, qty, entry, stop, target, equity }) {
  if (!pos(entry) || !pos(stop)) return null;
  if (s.minRewardRisk && pos(target)) {
    const rr = rewardRisk(side, entry, stop, target);
    if (rr == null || rr < s.minRewardRisk - 1e-9) return `Your rule asks for at least ${s.minRewardRisk}:1 reward to risk, and this order has ${rr == null ? 'its stop or target on the wrong side of the price' : `${rr.toFixed(2)}:1`}. Move the target or the stop, or change the rule under Risk controls.`;
  }
  if (s.riskPct && equity > 0 && qty > 0) {
    const loss = qty * Math.abs(entry - stop), cap = equity * s.riskPct / 100;
    if (loss > cap + 0.005) { const fit = sharesFor({ equity, riskPct: s.riskPct, entry, stop }); return `This order would lose ${usd(loss)} at its stop, over your ${s.riskPct}% of the account a trade (${usd(cap)}). ${fit > 0 ? `${fit} share${fit === 1 ? '' : 's'} would fit.` : 'Not even one share fits; use a closer stop.'}`; }
  }
  return null;
}
// "Locked stops": a protective stop may move toward the price, never away from it. `order` is the open order
// as the brokerage returns it, `change` the replacement, `held` the shares held. Returns a message or null.
export function widensStop(order, change, held) {
  const sell = order?.side === 'sell', type = order?.type;
  if (!(sell ? held > 0 : held < 0) || !['stop', 'stop_limit', 'trailing_stop'].includes(type)) return null; // an entry, not protection
  if (type === 'trailing_stop') {
    const old = pos(order.trail_percent) || pos(order.trail_price), next = pos(change.trail);
    return old && next && next > old + 1e-9 ? 'Your stops are locked: this trail can be made tighter, not wider. You can change that under Risk controls.' : null;
  }
  const old = pos(order.stop_price), next = pos(change.stop_price);
  return old && next && (sell ? next < old - 1e-9 : next > old + 1e-9) ? `Your stops are locked: this stop can move ${sell ? 'up' : 'down'} from ${usd(old)}, not ${sell ? 'down' : 'up'}. You can change that under Risk controls.` : null;
}

// The numbers. acct: accountSummary's shape. vol: annualized 20-day volatility in %.
// power: what the account can still spend (its buying power); left out when the account doesn't say.
export function previewOf({ symbol, side = 'buy', qty, entry, stop = null, target = null, acct, vol = null, riskPct = 0, stopFrom = null, power = null }) {
  const buy = side !== 'sell', crypto = symbol.includes('/'), equity = +acct.equity || 0, held = +(acct.positions || []).find(p => p.symbol === symbol)?.qty || 0;
  const value = qty * entry, closing = buy ? Math.min(qty, Math.max(0, -held)) : Math.min(qty, Math.max(0, held)), opening = +(qty - closing).toFixed(9);
  const kind = opening > 0 ? (buy ? 'long' : 'short') : 'close', openValue = opening * entry;
  const pct = x => (equity > 0 && x != null ? r2(x / equity * 100) : null), amount = x => (x == null ? null : { usd: r2(x), pct: pct(x) });
  const lev = leverageOf(symbol), after = held + (buy ? qty : -qty);
  const out = { symbol, side: buy ? 'buy' : 'sell', kind, qty: +(+qty).toFixed(9), entry: r2(entry), value: r2(value), equity: r2(equity), leverage: lev, warnings: [] };
  // What it could lose.
  const goodStop = pos(stop) && (buy ? stop < entry : stop > entry) ? +stop : null;
  if (kind !== 'close') {
    out.worst = kind === 'long' ? amount(openValue) : null; // null for a short: no upper limit
    out.atStop = goodStop ? { ...amount(opening * Math.abs(entry - goodStop)), price: r2(goodStop), from: stopFrom } : null;
    out.rewardRisk = r2(rewardRisk(side, entry, stop, target));
    out.fits = goodStop && riskPct ? { riskPct, shares: crypto ? Math.floor(equity * riskPct / 100 / Math.abs(entry - goodStop) * 1e6) / 1e6 : sharesFor({ equity, riskPct, entry, stop: goodStop }) } : null;
    const daily = pos(vol) ? vol / 100 / Math.sqrt(crypto ? 365 : 252) : null;
    out.typicalDay = daily ? amount(openValue * daily) : null;
    out.roughDay = daily ? amount(openValue * Math.min(1, daily * 2)) : null;
  }
  // Cash and margin. Money borrowed is what cash goes below zero by.
  const cash = +acct.cash || 0, cashAfter = cash + (buy ? -value : value);
  out.cash = { before: r2(cash), after: r2(cashAfter), borrowed: r2(Math.max(0, -cashAfter)), borrowsMore: cashAfter < 0 && cashAfter < cash };
  // Buying power (U-06). A short sale sets half its value aside; an order that only closes needs none.
  const need = kind === 'close' ? 0 : kind === 'short' ? openValue / 2 : openValue;
  out.power = power == null || !Number.isFinite(+power) ? null : { before: r2(+power), need: r2(need), after: r2(+power - need), short: need > +power + 0.005 ? shortBy(need, +power) : null };
  // How it fits.
  const others = (acct.positions || []).filter(p => p.symbol !== symbol), exposure = q => others.reduce((a, p) => a + Math.abs(+p.value || 0) * Math.abs(leverageOf(p.symbol)), 0) + Math.abs(q) * entry * Math.abs(lev);
  out.weight = { before: pct(Math.abs(held) * entry), after: pct(Math.abs(after) * entry) };
  out.exposure = { before: pct(exposure(held)), after: pct(exposure(after)) };
  // What deserves a second look.
  const W = (key, text) => out.warnings.push({ key, text });
  if (kind === 'short') W('short', 'A short sale has no upper limit on its loss: the price can keep rising.');
  if (pos(stop) && !goodStop && kind !== 'close') W('stopside', `A stop for a ${buy ? 'buy' : 'short sale'} belongs ${buy ? 'below' : 'above'} the entry price.`);
  if (out.cash.borrowsMore && buy) W('margin', `This order borrows money: about ${usd(-cashAfter)} on margin after it fills. You pay interest on it and can lose more than you put in.`);
  if (kind !== 'close' && out.weight.after >= 25) W('weight', `${symbol} would be ${Math.round(out.weight.after)}% of this account. One bad day in it moves everything.`);
  if (kind !== 'close' && out.exposure.after > 100.5 && out.exposure.after > (out.exposure.before || 0)) W('exposure', `Counting leveraged funds at their multiple, the account would behave like ${Math.round(out.exposure.after)}% invested.`);
  if (kind !== 'close' && lev !== 1) W('leveraged', RISK_NOTE);
  return out;
}

// The checks shown before the button (U-06): each one passed, worth a look, or in the way of the order.
export function checksOf(p) {
  const out = [], add = (key, state, text) => out.push({ key, state, text });
  if (p.power) add('power', p.power.short ? 'stop' : 'ok', p.power.short || (p.kind === 'close' ? 'No buying power needed: this order closes a position.' : `Enough buying power: ${usd(p.power.after)} left after this order.`));
  add('limits', p.rules?.blocked ? 'stop' : 'ok', p.rules?.blocked ? `Your own rules will refuse this order: ${p.rules.blocked}` : 'Inside your own risk limits.');
  if (p.kind !== 'close') {
    if (p.warnings.some(w => w.key === 'stopside')) add('stop', 'look', 'The stop is on the wrong side of the price.');
    else if (p.atStop) add('stop', 'ok', `At the stop you would lose about ${usd(p.atStop.usd)}${p.atStop.pct == null ? '' : `, ${p.atStop.pct}% of the account`}. A price gap can make it more.`);
    else add('stop', 'look', 'No stop on this order, so nothing limits the loss.');
    if (p.weight.after != null) add('size', p.weight.after >= 25 ? 'look' : 'ok', p.weight.after > 100 ? `${p.symbol} would be worth more than this whole account.` : `${p.symbol} would be ${p.weight.after < 0.1 ? 'under 0.1' : p.weight.after}% of this account.`);
  }
  return out;
}

// Crypto pairs (BTC/USD) have their own prices and history: [latest price, yearly volatility in %], null when unknown.
const CRYPTO = /^[A-Z0-9]{2,10}\/[A-Z]{3,4}$/;
export function yearlyVol(closes, days = 365) {
  const c = closes.slice(-21), r = c.slice(1).map((x, i) => Math.log(x / c[i])), m = r.reduce((a, b) => a + b, 0) / (r.length || 1);
  return r.length > 5 ? Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(days) * 100 : null;
}
async function cryptoMarket(symbol) {
  const D = await import('../alpaca/data.js'); if (!D.dataEnabled()) return [null, null];
  const [snap, bars] = await Promise.all([D.snapshots([symbol]).catch(() => ({})), D.bars(symbol, { timeframe: '1Day', start: new Date(Date.now() - 40 * 864e5).toISOString(), limit: 100 }).catch(() => ({}))]);
  const closes = (bars[symbol] || []).map(b => b.c).filter(x => x > 0);
  return [snap[symbol]?.latestTrade?.p || closes.at(-1) || null, yearlyVol(closes)];
}

// POST /api/risk/preview: { account, symbol, side, qty | notional, price?, stop?, target? }
export async function riskPreview(userId, b = {}) {
  const bad = m => Object.assign(new Error(m), { status: 400 });
  const { riskDeps, validSymbol, lastPrice, accountSummary, volatility } = await import('./brokers.js'), { checkOrder, getRisk } = await import('./risk.js');
  const symbol = String(b.symbol || '').trim().toUpperCase(), side = b.side === 'sell' ? 'sell' : 'buy', account = String(b.account || 'paper');
  const crypto = CRYPTO.test(symbol);
  if (!crypto && !validSymbol(symbol)) throw bad('Check the symbol');
  if (/\d{6}[CP]\d{8}$/.test(symbol)) throw bad('For options, the options desk shows the most you can lose');
  const market = crypto ? cryptoMarket(symbol) : Promise.all([lastPrice(symbol, userId).catch(() => null), volatility(symbol, userId).catch(() => null)]);
  const [sum, s, [last, vol]] = await Promise.all([accountSummary(userId, account), getRisk(userId), market]);
  // Alpaca orders BTC/USD but lists the holding as BTCUSD.
  const acct = crypto ? { ...sum, positions: sum.positions.map(p => (p.symbol === symbol.replace('/', '') ? { ...p, symbol } : p)) } : sum;
  const entry = pos(b.price) || pos(last); if (!entry) throw bad('No price for this symbol right now');
  const qty = pos(b.qty) || (pos(b.notional) ? b.notional / entry : null); if (!qty) throw bad('Enter shares or dollars');
  // No stop on the order: the member's automatic stop-loss (the guardian) is the next best answer.
  let stop = pos(b.stop), stopFrom = stop ? 'order' : null;
  if (!stop && side === 'buy' && s.guardStopPct && s.guardAccounts.includes(account)) { stop = entry * (1 - s.guardStopPct / 100); stopFrom = 'guard'; }
  // The practice account with margin on can hold twice its equity; its cash alone would say too little.
  let power = sum.buyingPower;
  if (account === 'paper' && !crypto && await (await import('./shortdesk.js')).marginOn(userId, 'paper').catch(() => false)) power = Math.max(+sum.cash || 0, 2 * (+sum.equity || 0) - sum.positions.reduce((t, p) => t + Math.abs(+p.value || 0), 0));
  const target = pos(b.target), out = previewOf({ power, symbol, side, qty, entry, stop, target, acct, vol, riskPct: s.riskPct, stopFrom });
  // The first order on a real-money account also shows the paper-to-live checklist (READY-01). It never blocks.
  out.ready = await (await import('./readiness.js')).firstLive(userId, account, !!sum.live).catch(() => null);
  out.rules = { blocked: null, notes: [] };
  try {
    const c = await checkOrder(userId, account, { symbol, side, qty: pos(b.notional) ? 0 : qty, notional: pos(b.notional) || 0, entry, stopLoss: pos(b.stop), takeProfit: target }, 'web', riskDeps(userId));
    out.rules.notes = c?.notes || [];
  } catch (e) { if (!e.risk) throw e; out.rules.blocked = e.message; }
  out.checks = checksOf(out);
  return out;
}
