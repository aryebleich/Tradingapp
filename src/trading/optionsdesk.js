// Options desk: the chain the way professionals read it, one contract in depth, open positions with
// live return, exercise, portfolio Greeks, and AI on top.
//
//   Chain: per contract the premium (mid), bid/ask, IV and every Greek, in / at / out of the money
//   with the distance from the price, intrinsic and time value, break-even, the chance of ending in
//   the money, and the dollar time decay a day; the expected move for each expiration.
//   Contract: buy or sell to open, cost or credit, most you can lose and gain, break-even, chance of
//   profit, the time-decay curve, and a return table for price moves at today, halfway and expiry.
//   Positions: live return on investment, P/L, days left, moneyness, decay a day; close, roll and
//   exercise. Greeks: the whole account's delta, gamma, theta and vega.
//   AI: a strategist (outlook and budget in, ranked strategies built from the live chain out), a
//   plain-English explanation of any contract, and a review of open positions (hold, close, roll).
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';
import { aiLimits, useQuota } from '../ai/aiplans.js';
import * as D from '../alpaca/data.js';
import { evidence } from '../ai/ai-evidence.js';
import { greeks, probAbove, probTouch, greekWords } from '../../public/options-core.js';
export { greeks, probAbove }; // one copy of the math, shared with the page (public/options-core.js)

const r2 = x => Math.round((+x || 0) * 100) / 100;
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const dteOf = (exp, t = Date.now()) => Math.max(0, (Date.parse(exp + 'T20:00:00Z') - t) / 864e5);

export const mid = c => (c.bid > 0 && c.ask > 0 ? (c.bid + c.ask) / 2 : c.last || c.ask || c.bid || 0);

export function moneyness(type, K, S) {
  const pct = (K / S - 1) * 100;
  if (Math.abs(pct) <= 0.5) return { label: 'ATM', pct: r2(pct) };
  const itm = type === 'call' ? K < S : K > S;
  return { label: itm ? 'ITM' : 'OTM', pct: r2(pct) };
}
// One contract with everything a trader reads off it.
export function enrich(c, S, t = Date.now()) {
  const days = dteOf(c.expiration, t), T = days / 365, m = mid(c), iv = c.iv || null;
  const g = greeks(S, c.strike, T, iv || 0.3, c.type);
  const intrinsic = Math.max(0, c.type === 'call' ? S - c.strike : c.strike - S);
  const mo = moneyness(c.type, c.strike, S);
  return {
    symbol: c.symbol, type: c.type, strike: c.strike, expiration: c.expiration, dte: r2(days),
    bid: c.bid ?? null, ask: c.ask ?? null, last: c.last ?? null, mid: r2(m), spread: c.bid > 0 && c.ask > 0 ? r2(c.ask - c.bid) : null,
    iv: iv == null ? null : r2(iv * 100), volume: c.volume ?? null, openInterest: c.openInterest ?? null,
    delta: r2(c.greeks?.delta ?? g?.delta), gamma: +(c.greeks?.gamma ?? g?.gamma ?? 0).toFixed(4), theta: +(c.greeks?.theta ?? g?.theta ?? 0).toFixed(4), vega: +(c.greeks?.vega ?? g?.vega ?? 0).toFixed(4), rho: +(c.greeks?.rho ?? g?.rho ?? 0).toFixed(4),
    moneyness: mo.label, fromSpotPct: mo.pct, intrinsic: r2(intrinsic), timeValue: r2(Math.max(0, m - intrinsic)),
    breakeven: r2(c.type === 'call' ? c.strike + m : c.strike - m), probItm: r2((g?.probItm ?? 0) * 100),
    decayPerDay: r2(Math.abs(c.greeks?.theta ?? g?.theta ?? 0) * 100), // dollars a day for one contract
  };
}

export async function chain(underlying, expiration) {
  if (!D.dataEnabled()) throw bad('Option data needs market data (ALPACA_KEY_ID / ALPACA_SECRET in Admin → Keys)', 503);
  const u = String(underlying).toUpperCase();
  const [all, snaps] = await Promise.all([D.optionChain(u, expiration ? { expiration } : {}), D.snapshots([u]).catch(() => ({}))]);
  const spot = snaps[u]?.price || null;
  const exp = expiration && all.expirations.includes(expiration) ? expiration : all.expirations.find(e => dteOf(e) >= 1) || all.expirations[0];
  if (!exp) return { underlying: u, spot, expirations: [], contracts: [] };
  const list = all.contracts.filter(c => c.expiration === exp);
  const S = spot || list.reduce((a, c) => a + c.strike, 0) / (list.length || 1);
  const L = await (await import('./optiondata.js')).listed(u).catch(() => null); // open interest is in the contract list, not with the prices
  const rows = list.map(c => enrich({ ...c, openInterest: c.openInterest ?? L?.oi.get(c.symbol) }, S));
  // Expected move by expiry: the at-the-money straddle, and the one-standard-deviation move from IV.
  const strikes = [...new Set(rows.map(r => r.strike))], atm = strikes.sort((a, b) => Math.abs(a - S) - Math.abs(b - S))[0];
  const ac = rows.find(r => r.strike === atm && r.type === 'call'), ap = rows.find(r => r.strike === atm && r.type === 'put');
  const straddle = ac && ap ? r2(ac.mid + ap.mid) : null, ivAtm = ac?.iv || ap?.iv || null;
  return {
    underlying: u, spot: r2(S), expiration: exp, dte: r2(dteOf(exp)), atmStrike: atm,
    expirations: all.expirations.map(e => ({ date: e, dte: Math.round(dteOf(e)) })),
    expectedMove: { straddle, pct: straddle && S ? r2(straddle / S * 100) : null, oneSd: ivAtm ? r2(S * ivAtm / 100 * Math.sqrt(dteOf(exp) / 365)) : null },
    contracts: rows.sort((a, b) => a.strike - b.strike || a.type.localeCompare(b.type)),
    levels: oiLevels(rows, S),
    // IV rank and percentile (OPT-01): the 30-day at-the-money IV across all expirations, against its history.
    iv: await (await import('./ivhistory.js')).deskIv(u, all.contracts, S).catch(() => null),
  };
}

// Open-interest levels for one expiration (O-07, O-08): open interest by strike, the call wall (most
// call open interest at or above the price) and the put wall (most put open interest at or below it),
// max pain (the strike where option holders would collect least at expiry), and an ESTIMATE of dealer
// gamma by strike. The estimate uses the common convention that dealers are long the calls (customers
// sell them, as covered calls) and short the puts (customers buy them, as protection); real positioning
// can be the reverse, so it is labelled an estimate: per strike,
// gamma x open interest x 100 x price^2 x 1%, calls positive and puts negative (dollars of delta per
// 1% move). The flip is the price level where the running total across strikes changes sign.
export const LEVELS_NOTE = 'Open interest is yesterday\'s count (the exchanges update it once a day). Gamma exposure is an estimate that assumes who holds which side; it is not a forecast. Walls and max pain are levels traders watch, not prices the stock must reach. Not investment advice.';
export function oiLevels(contracts, spot) {
  const by = new Map();
  for (const c of contracts || []) {
    const oi = +c.openInterest || 0; if (!(c.strike > 0)) continue;
    const r = by.get(c.strike) || { strike: c.strike, callOI: 0, putOI: 0, gex: 0 };
    if (c.type === 'call') r.callOI += oi; else r.putOI += oi;
    r.gex += (c.type === 'call' ? 1 : -1) * (+c.gamma || 0) * oi * 100 * spot * spot * 0.01;
    by.set(c.strike, r);
  }
  const rows = [...by.values()].sort((a, b) => a.strike - b.strike).map(r => ({ ...r, totalOI: r.callOI + r.putOI, gex: Math.round(r.gex) }));
  const totalOI = rows.reduce((a, r) => a + r.totalOI, 0);
  if (!rows.length || !totalOI) return { enough: false, rows, note: LEVELS_NOTE };
  const maxBy = (list, k) => list.reduce((m, r) => (r[k] > (m?.[k] ?? 0) ? r : m), null);
  const callWall = maxBy(rows.filter(r => r.strike >= spot), 'callOI') || maxBy(rows, 'callOI');
  const putWall = maxBy(rows.filter(r => r.strike <= spot), 'putOI') || maxBy(rows, 'putOI');
  const pain = K => rows.reduce((a, r) => a + r.callOI * Math.max(0, K - r.strike) + r.putOI * Math.max(0, r.strike - K), 0) * 100;
  const maxPain = rows.reduce((m, r) => (m == null || pain(r.strike) < pain(m) ? r.strike : m), null);
  let run = 0, flip = null;
  for (let i = 0; i < rows.length; i++) { const before = run; run += rows[i].gex; if (i && Math.sign(before) !== Math.sign(run) && before !== 0) { flip = rows[i].strike; } }
  const netGex = Math.round(rows.reduce((a, r) => a + r.gex, 0));
  const putCall = rows.reduce((a, r) => a + r.putOI, 0) / Math.max(1, rows.reduce((a, r) => a + r.callOI, 0));
  return {
    enough: true, spot: r2(spot), totalOI, putCallOI: r2(putCall), callWall: callWall?.strike ?? null, putWall: putWall?.strike ?? null, maxPain, gammaFlip: flip, netGex,
    gexSign: netGex >= 0 ? 'positive' : 'negative',
    gexWords: netGex >= 0 ? 'Estimated dealer gamma is positive: hedging tends to damp moves (buy dips, sell rallies).' : 'Estimated dealer gamma is negative: hedging tends to add to moves, so swings can be larger.',
    rows, note: LEVELS_NOTE,
  };
}

// One contract in depth, for buying or selling (to open). qty in contracts.
export function analyzeContract(c, S, { side = 'buy', qty = 1, t = Date.now() } = {}) {
  const sign = side === 'sell' ? -1 : 1, m = c.mid, n = 100 * qty, days = dteOf(c.expiration, t), iv = (c.iv || 30) / 100;
  const be = c.type === 'call' ? c.strike + m : c.strike - m;
  const cost = r2(m * n);
  let maxLoss, maxGain;
  if (side === 'buy') { maxLoss = cost; maxGain = c.type === 'call' ? 'unlimited' : r2((c.strike - m) * n); }
  else { maxGain = cost; maxLoss = c.type === 'call' ? 'unlimited' : r2((c.strike - m) * n); }
  const pAbove = probAbove(S, be, days / 365, iv);
  const probProfit = r2(100 * (c.type === 'call' ? (side === 'buy' ? pAbove : 1 - pAbove) : (side === 'buy' ? 1 - pAbove : pAbove)));
  const valueAt = (price, daysLeft) => greeks(price, c.strike, Math.max(0, daysLeft) / 365, iv, c.type).price;
  // Time decay: the contract's value with the price unchanged, as expiry nears.
  const steps = [...new Set([days, days * 0.75, days * 0.5, days * 0.25, Math.min(days, 7), Math.min(days, 1), 0].map(d => r2(d)))].sort((a, b) => b - a);
  const decay = steps.map(d => ({ daysLeft: d, value: r2(valueAt(S, d)), pnl: r2(sign * (valueAt(S, d) - m) * n) }));
  // Return table: price moves at today, halfway and expiry.
  const moves = [-15, -10, -5, -2, 0, 2, 5, 10, 15], when = [['Today', days], ['Halfway', days / 2], ['At expiry', 0]];
  const basis = side === 'buy' ? cost : (c.type === 'put' ? r2(c.strike * n) : r2(S * n * 0.2)); // capital at risk for a seller: cash for a put, rough margin for a call
  const scenarios = moves.map(mv => {
    const price = S * (1 + mv / 100);
    return { move: mv, price: r2(price), cells: when.map(([label, d]) => { const pnl = r2(sign * (valueAt(price, d) - m) * n); return { label, pnl, roi: basis ? r2(pnl / basis * 100) : null }; }) };
  });
  return {
    side, qty, touch: r2(probTouch(S, c.strike, days / 365, iv) * 100), premium: r2(m), cost: side === 'buy' ? cost : -cost, maxLoss, maxGain, breakeven: r2(be), probProfit, dte: r2(days),
    capital: basis, thetaPerDay: r2(-sign * c.decayPerDay * qty), deltaShares: r2(sign * c.delta * n),
    decay, scenarios, assignment: side === 'sell' ? (c.type === 'put' ? `If assigned you buy ${n} shares at ${c.strike} (${r2(c.strike * n).toLocaleString('en-US')} dollars).` : `If assigned you sell ${n} shares at ${c.strike}; without the shares this is a naked call with unlimited risk.`) : null,
  };
}

// Open option positions with live value.
export async function positions(userId, account) {
  const { accountSummary } = await import('./brokers.js');
  const s = await accountSummary(userId, account);
  const opts = (s.positions || []).map(p => ({ ...p, occ: D.parseOcc(p.symbol) })).filter(p => p.occ);
  if (!opts.length) return { account, positions: [], greeks: { delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0 } };
  const groups = {};
  for (const p of opts) (groups[`${p.occ.root}|${p.occ.expiration}`] ||= []).push(p);
  const out = [], tot = { delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0 };
  for (const [k, list] of Object.entries(groups)) {
    const [root, exp] = k.split('|');
    const ch = await chain(root, exp).catch(() => null);
    for (const p of list) {
      const c = ch?.contracts.find(x => x.symbol === p.symbol) || enrich({ symbol: p.symbol, ...p.occ, last: p.price }, ch?.spot || p.occ.strike);
      const qty = p.qty, n = Math.abs(qty) * 100, avg = +p.avgPrice || 0, now = c.mid || p.price;
      const roi = avg ? r2((qty > 0 ? now - avg : avg - now) / avg * 100) : null;
      const sgn = qty > 0 ? 1 : -1;
      tot.delta += sgn * c.delta * n; tot.gamma += sgn * c.gamma * n; tot.theta += sgn * c.theta * n; tot.vega += sgn * c.vega * n; tot.rho += sgn * c.rho * n;
      out.push({ symbol: p.symbol, underlying: root, type: c.type, strike: c.strike, expiration: c.expiration, dte: c.dte, qty, avgPrice: r2(avg), mid: r2(now), value: r2(now * n * sgn), pnl: r2((now - avg) * n * sgn), roi,
        moneyness: c.moneyness, fromSpotPct: c.fromSpotPct, spot: ch?.spot ?? null, iv: c.iv, delta: c.delta, theta: c.theta, greeks: { delta: r2(sgn * c.delta * n), gamma: r2(sgn * c.gamma * n), theta: r2(sgn * c.theta * n), vega: r2(sgn * c.vega * n), rho: r2(sgn * c.rho * n) }, decayPerDay: r2(c.decayPerDay * Math.abs(qty) * -sgn), probItm: c.probItm, canExercise: qty > 0 && /^alpaca/.test(account) });
    }
  }
  return { account, positions: out.sort((a, b) => a.dte - b.dte), greeks: { delta: r2(tot.delta), gamma: r2(tot.gamma), theta: r2(tot.theta), vega: r2(tot.vega), rho: r2(tot.rho) }, words: greekWords(tot) };
}

// ---------- AI ----------
const OUTLOOKS = {
  bullish: ['long_call', 'bull_call', 'bull_put', 'risk_reversal'], bearish: ['long_put', 'bear_put', 'bear_call'],
  neutral: ['iron_condor', 'iron_butterfly', 'butterfly', 'short_strangle'], volatile: ['straddle', 'strangle'], income: ['cash_secured_put', 'bull_put', 'iron_condor', 'covered_call'],
};
export async function strategist(user, { underlying, outlook = 'bullish', budget = 1000, expiration, userId }) {
  const O = await import('./options.js');
  const ch = await D.optionChain(underlying, expiration ? { expiration } : {});
  const snaps = await D.snapshots([underlying]).catch(() => ({}));
  const spot = snaps[underlying]?.price;
  if (!spot) throw bad('No price for ' + underlying, 404);
  const cands = [];
  for (const id of OUTLOOKS[outlook] || OUTLOOKS.bullish) {
    try {
      const t = O.buildTemplate(id, ch.contracts, spot, expiration);
      const p = t.payoff;
      const maxLoss = p.maxLoss === 'unlimited' ? null : Math.abs(p.maxLoss);
      const scale = maxLoss ? Math.max(1, Math.floor(budget / maxLoss)) : 1;
      cands.push({ id, name: t.name, desc: t.desc, expiration: t.expiration, dte: t.dte, legs: t.legs, netCredit: p.netCredit, maxProfit: p.maxProfit, maxLoss: p.maxLoss, breakevens: p.breakevens, probProfit: p.probProfit, fitsBudget: maxLoss != null && maxLoss <= budget, units: scale, undefinedRisk: p.maxLoss === 'unlimited' });
    } catch {}
  }
  if (!cands.length) throw bad('The chain does not have the strikes these strategies need', 404);
  cands.sort((a, b) => (b.fitsBudget - a.fitsBudget) || (b.probProfit - a.probProfit));
  const { llmEnabled, jsonCall, llmInfo } = await import('../ai/llm.js');
  if (!llmEnabled()) return { underlying, spot: r2(spot), outlook, budget, candidates: cands, pick: cands[0].id, why: `Ranked by whether the most you can lose fits $${budget} and by the chance of profit at expiry.`, engine: null };
  await useQuota(user, 'optionsai', aiLimits(user).optionsAi, 'day', 'AI options analysis');
  const out = await jsonCall({
    system: 'You are an options strategist. From the candidate strategies given (already priced from the live chain), pick the best fit for the outlook and budget and explain it in plain English: why, what has to happen to make money, what can go wrong, and how to manage it (when to take profit, when to cut, when to roll). Prefer defined risk unless the user can carry the risk. Use only the numbers given. Education, not advice.',
    user: JSON.stringify({ underlying, spot, outlook, budget, candidates: cands.map(({ legs, ...c }) => ({ ...c, legs: legs.map(l => `${l.side} ${l.qty} ${l.kind}${l.strike ? ' ' + l.strike : ''}`) })) }),
    schema: { type: 'object', additionalProperties: false, required: ['pick', 'why', 'howToProfit', 'risks', 'manage'], properties: { pick: { type: 'string' }, why: { type: 'string' }, howToProfit: { type: 'string' }, risks: { type: 'array', items: { type: 'string' } }, manage: { type: 'array', items: { type: 'string' } } } },
    maxTokens: 1400,
  });
  return { underlying, spot: r2(spot), outlook, budget, candidates: cands, ...out, engine: llmInfo()?.name || 'AI' };
}
export async function explain(user, c, a, spot) {
  const { llmEnabled, jsonCall, llmInfo } = await import('../ai/llm.js');
  const plain = `${a.side === 'buy' ? 'Buying' : 'Selling'} this ${c.type} gives ${c.type === 'call' ? 'the right to buy' : 'the right to sell'} 100 shares at ${c.strike} until ${c.expiration} (${Math.round(c.dte)} days). It is ${c.moneyness === 'ITM' ? 'in the money' : c.moneyness === 'ATM' ? 'at the money' : 'out of the money'} (${c.fromSpotPct}% from the price). The premium is ${c.mid} a share; ${c.timeValue} of that is time value, which shrinks about ${c.decayPerDay} dollars a day. Break-even at expiry: ${a.breakeven}. Chance of profit at expiry: about ${a.probProfit}%.`;
  if (!llmEnabled()) return { text: plain, engine: null };
  await useQuota(user, 'optionsai', aiLimits(user).optionsAi, 'day', 'AI options analysis');
  const out = await jsonCall({ system: 'Explain this option trade to a beginner in 4 to 6 short sentences: what it is, what has to happen to profit, how time decay and volatility affect it, the most that can be lost, and one thing to watch. Use only the numbers given. Education, not advice.', user: JSON.stringify({ spot, contract: c, analysis: { ...a, scenarios: undefined, decay: a.decay.slice(0, 4) } }), schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } }, maxTokens: 700 });
  return { text: out.text, engine: llmInfo()?.name || 'AI' };
}
export async function review(user, pos) {
  if (!pos.positions.length) return { overview: 'No open option positions in this account.', positions: [] };
  const { llmEnabled, jsonCall, llmInfo } = await import('../ai/llm.js');
  const rule = p => (p.dte <= 3 && p.moneyness !== 'ITM' && p.qty > 0 ? ['close', 'Little time left and out of the money: the rest of its value is time value that is about to go.'] : p.roi != null && p.roi >= 50 && p.qty < 0 ? ['close', 'Most of the premium is already earned; the rest is not worth the risk.'] : p.roi != null && p.roi <= -50 ? ['close', 'Down half or more: review whether the reason for the trade still holds.'] : p.dte <= 10 && p.qty < 0 && p.moneyness === 'ITM' ? ['roll', 'Short and in the money near expiry: assignment is likely; roll out in time to keep the position.'] : ['hold', 'Within normal range.']);
  if (!llmEnabled()) return { overview: 'Plain rules (no AI set up): take most of a credit early, cut big losers, do not let long options decay to zero, roll short options that are in the money near expiry.', positions: pos.positions.map(p => { const [action, why] = rule(p); return { symbol: p.symbol, action, why }; }), engine: null };
  await useQuota(user, 'optionsai', aiLimits(user).optionsAi, 'day', 'AI options analysis');
  const out = await jsonCall({ system: 'Review these option positions. For each, suggest hold / close / roll / take profit with one plain reason from the data (return, days left, moneyness, decay). Then one overview sentence on the account\'s Greeks. Only the data; education, not advice.', user: JSON.stringify(pos),
    schema: { type: 'object', additionalProperties: false, required: ['overview', 'positions'], properties: { overview: { type: 'string' }, positions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['symbol', 'action', 'why'], properties: { symbol: { type: 'string' }, action: { type: 'string', enum: ['hold', 'close', 'roll', 'take profit'] }, why: { type: 'string' } } } } } }, maxTokens: 1500 });
  return { ...out, engine: llmInfo()?.name || 'AI' };
}

// ---------- routes ----------
const OCC = /^[A-Z]{1,6}\d{6}[CP]\d{8}$/;
const okAccount = a => (a === 'paper' || a === 'alpaca' || /^alpaca:\d{1,3}$/.test(a) ? a : 'paper');
// Each AI answer says what it was built on and how sure it is (src/ai/ai-evidence.js, registry A-19).
const ev = (data, a) => ({ ...a, evidence: evidence({ by: a?.engine ? 'ai' : 'rules', data }) });
export const optionsDeskRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => (req, res, next) => fn(req, res).catch(next);
  const und = s => { const u = String(s || '').toUpperCase(); if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(u)) throw bad('Check the symbol'); return u; };
  r.get('/chain/:u', wrap(async (req, res) => res.json(await chain(und(req.params.u), /^\d{4}-\d{2}-\d{2}$/.test(req.query.expiration || '') ? req.query.expiration : undefined))));
  r.get('/levels/:u', wrap(async (req, res) => {
    const ch = await chain(und(req.params.u), /^\d{4}-\d{2}-\d{2}$/.test(req.query.expiration || '') ? req.query.expiration : undefined);
    res.json({ underlying: ch.underlying, expiration: ch.expiration, dte: ch.dte, expirations: ch.expirations, ...ch.levels });
  }));
  r.get('/contract/:sym', wrap(async (req, res) => {
    const sym = String(req.params.sym).toUpperCase(); if (!OCC.test(sym)) throw bad('Not an option symbol');
    const p = D.parseOcc(sym), ch = await chain(p.root, p.expiration), c = ch.contracts.find(x => x.symbol === sym);
    if (!c) throw bad('That contract is not trading now', 404);
    const side = req.query.side === 'sell' ? 'sell' : 'buy', qty = Math.min(500, Math.max(1, Math.round(+req.query.qty || 1)));
    res.json({ spot: ch.spot, contract: c, analysis: analyzeContract(c, ch.spot, { side, qty }) });
  }));
  // PRO-08: one expiration at a time (near = the strikes closest to the price first), the rows on screen, volatility, and what the member holds.
  const date = q => (/^\d{4}-\d{2}-\d{2}$/.test(q || '') ? q : undefined), few = (req, k, n) => { if (!rateLimit(`${k}:${req.user.id}`, n, 60e3)) throw bad('Too many requests. Please wait a moment.', 429); };
  const M = () => import('./optiondata.js');
  r.get('/part/:u', wrap(async (req, res) => { few(req, 'optpart', 120); res.json(await (await M()).part(und(req.params.u), date(req.query.expiration), { near: Math.min(0.5, Math.max(0, +req.query.near || 0)) })); }));
  r.get('/quotes', wrap(async (req, res) => {
    few(req, 'optquotes', 60); const list = [...new Set(String(req.query.symbols || '').toUpperCase().split(','))].filter(Boolean).slice(0, 120); if (!list.length || list.some(s => !OCC.test(s))) throw bad('Not an option symbol');
    res.json({ ...(await (await M()).quotes(list)), at: Date.now() });
  }));
  r.get('/volatility/:u', wrap(async (req, res) => { few(req, 'optvol', 30); res.json(await (await M()).volatility(und(req.params.u))); }));
  r.get('/holding/:u', wrap(async (req, res) => {
    const u = und(req.params.u), account = okAccount(String(req.query.account || 'paper')), s = await (await import('./brokers.js')).accountSummary(req.user.id, account).catch(e => { if (e.status === 409) return null; throw e; });
    if (!s) return res.json({ account, underlying: u, shares: null, cost: null, cash: null, sold: 0 }); // no brokerage connected
    const p = (s.positions || []).find(x => x.symbol === u);
    res.json({ account, underlying: u, shares: Math.max(0, p?.qty || 0), cost: p?.avgPrice || null, cash: s.cash ?? null, sold: (s.positions || []).filter(x => { const o = D.parseOcc(x.symbol); return o?.root === u && o.type === 'call' && x.qty < 0; }).reduce((a, x) => a - x.qty, 0) });
  }));
  // Checks before an order: earnings before expiry, days left, time decay (src/trading/optioncheck.js).
  r.post('/precheck', wrap(async (req, res) => {
    const list = Array.isArray(req.body?.legs) ? req.body.legs : [];
    if (!list.length || list.length > 4) throw bad('Send 1 to 4 legs');
    const legs = list.map(l => { const symbol = String(l?.symbol || '').toUpperCase(); if (!OCC.test(symbol)) throw bad('Not an option symbol'); return { symbol, side: l.side === 'sell' ? 'sell' : 'buy', qty: Math.min(5000, Math.max(1, Math.round(+l.qty || 1))) }; });
    if (new Set(legs.map(l => D.parseOcc(l.symbol).root)).size > 1) throw bad('All legs must be on the same stock');
    if (!rateLimit('optcheck:' + req.user.id, 60, 60e3)) throw bad('Too many checks. Please wait a moment.', 429);
    res.json(await (await import('./optioncheck.js')).precheck(req.user.id, legs));
  }));
  r.get('/positions', wrap(async (req, res) => res.json(await positions(req.user.id, okAccount(String(req.query.account || 'paper'))))));
  r.post('/exercise', wrap(async (req, res) => {
    const account = okAccount(String(req.body?.account || '')), sym = String(req.body?.symbol || '').toUpperCase();
    if (!/^alpaca/.test(account)) throw bad('Exercising is done on an Alpaca account');
    if (!OCC.test(sym)) throw bad('Not an option symbol');
    const { requireTradingFor } = await import('../alpaca/connections.js');
    await (await requireTradingFor(req.user.id, account)).exerciseOption(sym);
    res.json({ ok: true, note: 'Exercise sent. The shares (or the sale) show up after the broker processes it, usually by the next morning.' });
  }));
  r.post('/ai/strategy', wrap(async (req, res) => {
    const b = req.body || {};
    res.json(ev(['The options chain', 'The underlying price'], await strategist(req.user, { underlying: und(b.underlying), outlook: Object.keys(OUTLOOKS).includes(b.outlook) ? b.outlook : 'bullish', budget: Math.min(1e7, Math.max(50, +b.budget || 1000)), expiration: /^\d{4}-\d{2}-\d{2}$/.test(b.expiration || '') ? b.expiration : undefined })));  }));
  r.post('/ai/explain', wrap(async (req, res) => {
    const sym = String(req.body?.symbol || '').toUpperCase(); if (!OCC.test(sym)) throw bad('Not an option symbol');
    const p = D.parseOcc(sym), ch = await chain(p.root, p.expiration), c = ch.contracts.find(x => x.symbol === sym);
    if (!c) throw bad('That contract is not trading now', 404);
    res.json(ev(['The options chain', 'The underlying price'], await explain(req.user, c, analyzeContract(c, ch.spot, { side: req.body?.side === 'sell' ? 'sell' : 'buy' }), ch.spot)));  }));
  r.post('/ai/review', wrap(async (req, res) => res.json(ev(['Your option positions', 'The options chain'], await review(req.user, await positions(req.user.id, okAccount(String(req.body?.account || 'paper'))))))));
  return r;
})();
