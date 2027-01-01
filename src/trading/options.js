// Options tools: Black-Scholes pricing and payoff/what-if curves, one-tap strategy templates built
// from the live chain, a scanner for income trades (covered calls, cash-secured puts, credit
// spreads, iron condors), and income bots that open and manage those trades on an Alpaca account
// with built-in risk controls (target delta, days to expiry, profit take, stop, size limits).
import { pausedFor } from './pausedays.js';
import express from 'express';
import { all, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { saveIntent, lastPrice, accountSummary, riskDeps } from './brokers.js';
import { tradingFor } from '../alpaca/connections.js';
import { nyTime, stockSession } from '../core/time.js';
import { killed, getRisk, checkOrder } from './risk.js';
import { countAuto } from './autosafe.js';
import { notifyUser } from '../messaging/notify-user.js';
import * as D from '../alpaca/data.js';
import * as C from '../../public/options-core.js';
import { greeks } from '../../public/options-core.js';

// ---------- pricing ----------
export const bs = (S, K, T, iv, type) => greeks(S, K, T, iv, type); // one copy of the math (public/options-core.js)
const dte = exp => Math.max(0, (Date.parse(exp + 'T20:00:00Z') - Date.now()) / 864e5);

// legs: see public/options-core.js. The graph ends on the first expiration; later legs keep their estimated value there.
export function payoff(legs, { spot, daysForward = 0, ivShift = 0, points = 81, range = 0.35, t = Date.now() } = {}) {
  const lo = spot * (1 - range), hi = spot * (1 + range), xs = Array.from({ length: points }, (_, i) => lo + (hi - lo) * i / (points - 1));
  const R = C.read(legs, spot, { t }), end = C.endOf(legs) ?? t, day = Math.min(end, t + daysForward * C.DAY), r = x => +x.toFixed(2);
  return { prices: xs.map(r), atExpiry: xs.map(x => r(C.pnlAt(legs, x, end))), atDate: xs.map(x => r(C.pnlAt(legs, x, day, { shift: ivShift / 100 }))), breakevens: R.breakevens, netCredit: R.net, maxProfit: R.maxProfit, maxLoss: R.maxLoss, probProfit: R.probProfit };
}

// ---------- templates ----------
export const TEMPLATES = Object.fromEntries(Object.entries(C.STRATEGIES).map(([k, s]) => [k, { name: s.name, desc: s.desc }]));
const mid = c => (c.bid > 0 && c.ask > 0 ? (c.bid + c.ask) / 2 : c.last || c.ask || c.bid || 0);
const byDelta = (list, target) => list.filter(c => c.greeks?.delta != null).sort((a, b) => Math.abs(Math.abs(a.greeks.delta) - target) - Math.abs(Math.abs(b.greeks.delta) - target))[0];
const leg = (c, side, qty = 1) => c && { kind: c.type, side, qty, strike: c.strike, premium: +mid(c).toFixed(2), iv: c.iv || 0.3, expiration: c.expiration, symbol: c.symbol, delta: c.greeks?.delta ?? null };
const wing = (list, from, dir, steps = 2) => { const s = list.map(c => c.strike).filter(k => (dir > 0 ? k > from : k < from)).sort((a, b) => dir * (a - b)); return list.find(c => c.strike === s[Math.min(steps, s.length) - 1]); };

export function buildTemplate(id, contracts, spot, expiration) {
  const dates = [...new Set(contracts.map(c => c.expiration))].sort(), exp = expiration || dates.find(e => dte(e) >= 20) || dates[0], later = dates.find(e => dte(e) >= dte(exp) + 21) || dates.filter(e => e > exp).at(-1);
  const legs = C.build(id, { S: spot, u: contracts[0]?.root, near: contracts.filter(c => c.expiration === exp), far: contracts.filter(c => c.expiration === later) });
  return { template: id, ...TEMPLATES[id], expiration: exp, dte: +dte(exp).toFixed(1), spot, legs, payoff: payoff(legs, { spot }) };
}

// ---------- income scanner ----------
// Ranks income trades by return on capital at risk, annualized, with a rough chance of profit from delta.
export function incomeCandidates(chain, spot, { strategy = 'cash_secured_put', dteMin = 20, dteMax = 50, targetDelta = 0.3 } = {}) {
  const out = [];
  for (const exp of chain.expirations) {
    const d = dte(exp); if (d < dteMin || d > dteMax) continue;
    const calls = chain.contracts.filter(c => c.type === 'call' && c.expiration === exp), puts = chain.contracts.filter(c => c.type === 'put' && c.expiration === exp);
    const ann = (credit, capital) => +(credit / capital * 365 / d * 100).toFixed(1);
    if (strategy === 'covered_call' || strategy === 'cash_secured_put') {
      const c = byDelta(strategy === 'covered_call' ? calls : puts, targetDelta); if (!c || !(mid(c) > 0)) continue;
      const credit = mid(c) * 100, capital = strategy === 'covered_call' ? spot * 100 : c.strike * 100;
      out.push({ strategy, expiration: exp, dte: Math.round(d), legs: [leg(c, 'sell')], credit: +credit.toFixed(2), capital: +capital.toFixed(0), returnPct: +(credit / capital * 100).toFixed(2), annualizedPct: ann(credit, capital), popPct: +((1 - Math.abs(c.greeks.delta)) * 100).toFixed(0), iv: c.iv });
    } else if (strategy === 'bull_put' || strategy === 'bear_call' || strategy === 'iron_condor') {
      const sp = byDelta(puts, strategy === 'iron_condor' ? 0.2 : targetDelta), sc = byDelta(calls, strategy === 'iron_condor' ? 0.2 : targetDelta);
      const lp = sp && wing(puts, sp.strike, -1, 2), lc = sc && wing(calls, sc.strike, 1, 2);
      const legs = strategy === 'bull_put' ? [sp && leg(sp, 'sell'), lp && leg(lp, 'buy')] : strategy === 'bear_call' ? [sc && leg(sc, 'sell'), lc && leg(lc, 'buy')] : [lp && leg(lp, 'buy'), sp && leg(sp, 'sell'), sc && leg(sc, 'sell'), lc && leg(lc, 'buy')];
      if (legs.some(l => !l)) continue;
      const credit = legs.reduce((a, l) => a + (l.side === 'sell' ? 1 : -1) * l.premium * 100, 0);
      const width = Math.max(strategy !== 'bear_call' ? sp.strike - lp.strike : 0, strategy !== 'bull_put' ? lc.strike - sc.strike : 0) * 100;
      if (!(credit > 0) || !(width > credit)) continue;
      const pop = strategy === 'iron_condor' ? 1 - Math.abs(sp.greeks.delta) - Math.abs(sc.greeks.delta) : 1 - Math.abs((strategy === 'bull_put' ? sp : sc).greeks.delta);
      out.push({ strategy, expiration: exp, dte: Math.round(d), legs, credit: +credit.toFixed(2), capital: +(width - credit).toFixed(0), returnPct: +(credit / (width - credit) * 100).toFixed(2), annualizedPct: ann(credit, width - credit), popPct: +(pop * 100).toFixed(0) });
    }
  }
  return out.sort((a, b) => b.annualizedPct - a.annualizedPct);
}

// ---------- income bots ----------
// A number from a form field; an empty or missing field takes the default (0 is a real value here).
const num = (v, dflt) => (v === undefined || v === null || v === '' || !Number.isFinite(+v) ? dflt : +v);
// The bot's settings from the form, each kept within its safe range.
export const botConfig = b => ({
      targetDelta: Math.max(0.05, Math.min(0.5, +b.targetDelta || BOT_DEFAULTS.targetDelta)), dteMin: Math.max(1, +b.dteMin || BOT_DEFAULTS.dteMin), dteMax: Math.max(2, +b.dteMax || BOT_DEFAULTS.dteMax),
      takeProfitPct: Math.max(10, Math.min(95, +b.takeProfitPct || BOT_DEFAULTS.takeProfitPct)), stopMultiple: Math.max(0.5, Math.min(5, +b.stopMultiple || BOT_DEFAULTS.stopMultiple)),
      closeDte: Math.max(0, Math.min(30, num(b.closeDte, BOT_DEFAULTS.closeDte))), contracts: Math.max(1, Math.min(10, Math.round(+b.contracts || 1))),
});
export const BOT_DEFAULTS = { targetDelta: 0.25, dteMin: 25, dteMax: 45, takeProfitPct: 50, stopMultiple: 2, closeDte: 7, contracts: 1 };
const occMid = async (symbol, underlying, expiration) => { const ch = await D.optionChain(underlying, { expiration }); const c = ch.contracts.find(x => x.symbol === symbol); return c ? { mid: mid(c), ask: c.ask, bid: c.bid } : null; };

// Once a day in the session: open a trade when none is open, otherwise manage the open one.
export async function runIncomeBots(t = now()) {
  const n = nyTime(t); if (!stockSession(t) || n.minutes < 630) return 0; // from 10:30 New York time
  const bots = await all('SELECT b.*, u.plan, u.role, u.plan_status FROM income_bots b JOIN users u ON u.id = b.user_id WHERE b.active = 1 AND (b.last_run IS NULL OR b.last_run != ?)', n.day);
  let ran = 0;
  for (const b of bots) {
    if (!(await run('UPDATE income_bots SET last_run = ? WHERE id = ? AND (last_run IS NULL OR last_run != ?)', n.day, b.id, n.day)).changes) continue;
    ran++;
    let action;
    try { action = await stepIncomeBot(b); } catch (e) { action = 'error: ' + e.message; }
    await run('UPDATE income_bots SET last_action = ? WHERE id = ?', action, b.id);
    if (!/^hold/.test(action)) await notifyUser(b.user_id, `Option income bot ${b.underlying} (${b.kind}): ${action}`);
  }
  return ran;
}
export async function stepIncomeBot(b) {
  if (await killed(b.user_id)) return 'hold: kill switch on';
  const t = await tradingFor(b.user_id); if (!t) throw new Error('connect Alpaca first');
  const cfg = { ...BOT_DEFAULTS, ...JSON.parse(b.config) }, state = JSON.parse(b.state || '{}'), save = s => run('UPDATE income_bots SET state = ? WHERE id = ?', JSON.stringify(s), b.id);
  // An order sent earlier: keep it once filled, cancel it if the day passed unfilled.
  if (state.pending) {
    const o = await t.order(state.pending.orderId);
    if (o.status === 'filled') { if (state.pending.close) { (state.history ||= []).push({ ...state.open, closedAt: Date.now(), closePrice: +o.filled_avg_price }); delete state.open; } else state.open = { ...state.pending, credit: +o.filled_avg_price }; delete state.pending; await save(state); }
    else if (['canceled', 'expired', 'rejected'].includes(o.status) || Date.now() - state.pending.at > 20 * 3600e3) { await t.cancelOrder(o.id).catch(() => {}); delete state.pending; await save(state); return 'previous order did not fill; will try again'; }
    else return 'hold: order still working';
  }
  if (state.open) {
    const q = await occMid(state.open.symbol, b.underlying, state.open.expiration); if (!q) throw new Error('no quote for the open contract');
    const why = q.mid <= state.open.credit * (1 - cfg.takeProfitPct / 100) ? `take profit (${cfg.takeProfitPct}% of credit)` : q.mid >= state.open.credit * (1 + cfg.stopMultiple) ? `stop (${cfg.stopMultiple}x credit)` : dte(state.open.expiration) <= cfg.closeDte ? `${cfg.closeDte} days to expiry` : null;
    if (!why) return `hold: ${state.open.symbol} worth ${q.mid.toFixed(2)} vs credit ${state.open.credit.toFixed(2)}`;
    const o = await t.placeOrder({ symbol: state.open.symbol, qty: String(state.open.qty), side: 'buy', type: 'limit', limit_price: (q.ask || q.mid).toFixed(2), time_in_force: 'day', position_intent: 'buy_to_close' });
    await saveIntent(b.user_id, 'alpaca', o.id, { symbol: state.open.symbol, side: 'buy', source: 'income', why: `Options income on ${b.underlying}: closed the contract, ${why}.` });
    state.pending = { ...state.open, orderId: o.id, at: Date.now(), close: true }; await save(state);
    return `closing ${state.open.symbol}: ${why}`;
  }
  const paused = await pausedFor(b.user_id, { symbol: b.underlying }); if (paused) return `hold: automation is paused today, ${paused.why}`;
  const spot = await lastPrice(b.underlying, b.user_id), chain = await D.optionChain(b.underlying);
  const acct = await accountSummary(b.user_id, 'alpaca'), shares = acct.positions.find(p => p.symbol === b.underlying)?.qty || 0;
  const kind = b.kind === 'wheel' ? (shares >= 100 * cfg.contracts ? 'covered_call' : 'cash_secured_put') : b.kind;
  if (kind === 'covered_call' && shares < 100 * cfg.contracts) return `hold: needs ${100 * cfg.contracts} shares of ${b.underlying} for covered calls`;
  const best = incomeCandidates(chain, spot, { strategy: kind, dteMin: cfg.dteMin, dteMax: cfg.dteMax, targetDelta: cfg.targetDelta })[0];
  if (!best) return 'hold: no contract matches the delta and expiry settings';
  if (kind === 'cash_secured_put' && best.legs[0].strike * 100 * cfg.contracts > acct.cash) return 'hold: not enough cash to secure the put';
  const r = await getRisk(b.user_id);
  if (r.maxOrderUsd && kind === 'cash_secured_put' && best.legs[0].strike * 100 * cfg.contracts > r.maxOrderUsd) return 'hold: over your per-order limit';
  const l = best.legs[0];
  // Every rule in Risk controls also holds for this order: the account lock, paused days and the automatic order limits (X-05).
  try {
    const c = await checkOrder(b.user_id, 'alpaca', { symbol: l.symbol, side: 'sell', qty: cfg.contracts, limitPrice: l.premium * 100, autoId: `income:${b.id}`, why: `Options income on ${b.underlying}: would sell the ${kind.replaceAll('_', ' ')}.` }, 'income', riskDeps(b.user_id));
    if (c.auto) await countAuto(b.user_id, c.auto, { account: 'alpaca', symbol: l.symbol, side: 'sell' });
  } catch (e) { if (e.risk) return 'hold: ' + e.message; throw e; }
  const o = await t.placeOrder({ symbol: l.symbol, qty: String(cfg.contracts), side: 'sell', type: 'limit', limit_price: l.premium.toFixed(2), time_in_force: 'day', position_intent: 'sell_to_open' });
  await saveIntent(b.user_id, 'alpaca', o.id, { symbol: l.symbol, side: 'sell', source: 'income', why: `Options income on ${b.underlying}: this ${kind.replaceAll('_', ' ')} was the best match for your delta and expiry settings (strike $${l.strike}, expires ${l.expiration}).` });
  state.pending = { symbol: l.symbol, expiration: l.expiration, strike: l.strike, kind, qty: cfg.contracts, credit: l.premium, orderId: o.id, at: Date.now() };
  await save(state);
  return `sold to open ${cfg.contracts} ${l.symbol} at ${l.premium.toFixed(2)} (about ${best.popPct}% chance of profit, ${best.annualizedPct}%/yr)`;
}

export const optionsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
  const needData = () => { if (!D.dataEnabled()) throw bad('Option data needs the market-data source (ALPACA_KEY_ID / ALPACA_SECRET)', 503); };
  r.get('/templates', (req, res) => res.json(TEMPLATES));
  r.post('/template', async (req, res) => {
    needData();
    const u = String(req.body.underlying || '').toUpperCase(), spot = await lastPrice(u, req.user.id), chain = await D.optionChain(u, req.body.expiration ? { expiration: req.body.expiration } : {});
    res.json({ ...buildTemplate(String(req.body.template), chain.contracts, spot, req.body.expiration), expirations: chain.expirations });
  });
  r.post('/payoff', (req, res) => {
    const legs = (req.body.legs || []).slice(0, 8).map(l => ({ kind: ['call', 'put', 'stock'].includes(l.kind) ? l.kind : 'call', side: l.side === 'sell' ? 'sell' : 'buy', qty: Math.max(1, +l.qty || 1), strike: +l.strike, premium: +l.premium || 0, iv: +l.iv || 0.3, expiration: l.expiration }));
    res.json(payoff(legs, { spot: +req.body.spot, daysForward: +req.body.daysForward || 0, ivShift: +req.body.ivShift || 0 }));
  });
  r.post('/scan', async (req, res) => {
    needData();
    if (!rateLimit('optscan:' + req.user.id, 20, 3600e3)) throw bad('Too many option scans this hour', 429);
    const unders = String(req.body.underlyings || 'SPY,QQQ,AAPL,MSFT').split(/[\s,]+/).map(s => s.trim().toUpperCase()).filter(Boolean).slice(0, 10), out = [];
    for (const u of unders) {
      try { const spot = await lastPrice(u, req.user.id), chain = await D.optionChain(u); for (const c of incomeCandidates(chain, spot, req.body).slice(0, 3)) out.push({ underlying: u, spot, ...c }); }
      catch (e) { out.push({ underlying: u, error: e.message }); }
    }
    res.json(out.sort((a, b) => (b.annualizedPct || -1) - (a.annualizedPct || -1)));
  });
  r.get('/bots', async (req, res) => res.json((await all('SELECT * FROM income_bots WHERE user_id = ? ORDER BY id DESC', req.user.id)).map(b => ({ ...b, config: JSON.parse(b.config), state: JSON.parse(b.state || '{}') }))));
  r.post('/bots', async (req, res) => {
    if (!(await tradingFor(req.user.id))) throw bad('Connect your Alpaca account first (options trade on Alpaca)');
    const kind = ['covered_call', 'cash_secured_put', 'wheel'].includes(req.body.kind) ? req.body.kind : 'cash_secured_put';
    const cfg = botConfig(req.body || {});
    if (cfg.dteMax <= cfg.dteMin) throw bad('Maximum days must be above the minimum');
    const id = (await run('INSERT INTO income_bots (user_id, underlying, kind, config, created_at) VALUES (?,?,?,?,?)', req.user.id, String(req.body.underlying || 'SPY').toUpperCase(), kind, JSON.stringify(cfg), now())).lastInsertRowid;
    await audit(req.user.id, 'income_bot_created', { id, kind }, req.ip);
    res.json({ id });
  });
  r.patch('/bots/:id', async (req, res) => { await run('UPDATE income_bots SET active = ? WHERE id = ? AND user_id = ?', req.body.active ? 1 : 0, +req.params.id, req.user.id); res.json({ ok: true }); });
  r.delete('/bots/:id', async (req, res) => { await run('DELETE FROM income_bots WHERE id = ? AND user_id = ?', +req.params.id, req.user.id); res.json({ ok: true }); });
  return r;
})();
