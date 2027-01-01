// Risk guardrails: per-user limits checked on every order (manual, bots, alerts, scanners, fleet),
// a daily loss stop, an emergency kill switch, and a guardian that closes positions at a
// stop-loss or take-profit level on any connected account.
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { nyTime, stockSession, isCryptoSymbol } from '../core/time.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting } from '../core/settings.js';
import { entryRules } from './riskpreview.js';
import { noticeBlocked, recentBlocks } from './blocked.js';
import { checkPaused, pauseView, savePause } from './pausedays.js';
import { checkAuto, autoView, saveAuto } from './autosafe.js';
import { closesOnly, namesOf, optionWorth } from './option-worth.js';

export const DEFAULTS = {
  maxOrderUsd: 0,        // largest single buy, $ (0 = no limit)
  maxPositionPct: 0,     // largest position after a buy, % of account equity
  maxDailyLossUsd: 0,    // stop new buys for the day after losing this much
  maxDailyLossPct: 0,    // ... or this % of the day's starting equity
  maxOrdersPerDay: 0,    // buys per day, all sources together (sells are never capped)
  allowSymbols: [],      // when set, only these can be bought
  denySymbols: [],       // never bought
  guardStopPct: 0,       // guardian: sell a position that is down this %
  guardTakePct: 0,       // guardian: sell a position that is up this %
  guardAccounts: ['paper'],
  maxBuyUsdDay: 0,       // capital deployment quota: new money put to work per day, $
  maxBuyUsdWeek: 0,      // ... per 7 days
  cooldownMin: 15,       // after a losing trade, high-risk buys wait this long (0 = off)
  riskPct: 0,            // RISK-01: the most an entry may lose at its stop, % of the account (0 = off)
  minRewardRisk: 0,      // ... the smallest reward to risk for entries with a stop and a target (0 = off)
  lockStops: false,      // ... a protective stop can be tightened, never widened
  bandPct: 10,           // X-07: a limit this % or more through the market is confirmed or refused (0 = off)
  bandMode: 'confirm',   // ... 'confirm' asks a person first, 'block' refuses; automations are always refused
  spreadPct: 1,          // ... the review asks for a tick when the bid and ask are this % or more apart (0 = off)
  haltPause: true,       // ... automations open nothing in a halted stock
  tiered: true,          // graduated size limits in volatile markets instead of outright bans
};
const MANUAL = new Set(['web', 'manual', 'sms', 'hotline', 'close-all']); // 'close-all': the member's own Close all button
// A resting practice order that reached its price. With the kill switch on, a stop or target that is already
// waiting still sells, as it would at a brokerage; buys stay blocked.
const RESTING = /^paper-/;
const bad = (msg, rule) => Object.assign(new Error(msg), { status: 409, risk: true, rule });
const list = v => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map(s => String(s).trim().toUpperCase()).filter(Boolean);

export async function getRisk(userId) {
  const r = await one('SELECT settings, kill FROM risk_settings WHERE user_id = ?', userId);
  let s = {}; try { s = JSON.parse(r?.settings || '{}'); } catch {}
  return { ...DEFAULTS, ...s, kill: !!r?.kill };
}
export const killed = async userId => !!(await one('SELECT kill FROM risk_settings WHERE user_id = ?', userId))?.kill;

export function cleanSettings(b) {
  const num = (v, max) => { const n = +v; return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
  return {
    maxOrderUsd: num(b.maxOrderUsd, 1e8), maxPositionPct: num(b.maxPositionPct, 100), maxDailyLossUsd: num(b.maxDailyLossUsd, 1e8),
    maxDailyLossPct: num(b.maxDailyLossPct, 100), maxOrdersPerDay: Math.floor(num(b.maxOrdersPerDay, 10000)),
    allowSymbols: list(b.allowSymbols).slice(0, 500), denySymbols: list(b.denySymbols).slice(0, 500),
    guardStopPct: num(b.guardStopPct, 95), guardTakePct: num(b.guardTakePct, 1000),
    maxBuyUsdDay: num(b.maxBuyUsdDay, 1e8), maxBuyUsdWeek: num(b.maxBuyUsdWeek, 1e8),
    cooldownMin: b.cooldownMin === undefined ? 15 : Math.min(1440, Math.max(0, Math.round(+b.cooldownMin || 0))), tiered: b.tiered !== false,
    riskPct: num(b.riskPct, 100), minRewardRisk: num(b.minRewardRisk, 20), lockStops: b.lockStops === true || b.lockStops === 'on',
    bandPct: num(b.bandPct, 90), bandMode: b.bandMode === 'block' ? 'block' : 'confirm', spreadPct: num(b.spreadPct, 50), haltPause: b.haltPause !== false && b.haltPause !== 'off',
    guardAccounts: (Array.isArray(b.guardAccounts) ? b.guardAccounts : String(b.guardAccounts || 'paper').split(',')).map(s => String(s).trim()).filter(Boolean).slice(0, 10),
  };
}
export async function saveRisk(userId, body) {
  const s = cleanSettings(body || {});
  // A client that doesn't know the entry rules yet (an older app) must not switch them off by leaving them out.
  const cur = await getRisk(userId);
  for (const k of ['riskPct', 'minRewardRisk', 'lockStops', 'bandPct', 'bandMode', 'spreadPct', 'haltPause']) if (body?.[k] === undefined) s[k] = cur[k];
  await run('INSERT INTO risk_settings (user_id, settings, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at', userId, JSON.stringify(s), now());
  return s;
}

// Equity at the start of the day: the last snapshot before today, else the current equity.
async function dayStart(userId, account, equity) {
  const r = await one('SELECT equity FROM equity_history WHERE user_id = ? AND account = ? AND day < ? ORDER BY day DESC LIMIT 1', userId, account, nyTime().day);
  return r?.equity ?? equity;
}

// What kind of instrument an order is, for speed bumps and lessons.
export function assetClass(order) {
  if (order.order_class === 'mleg' || (order.legs || []).length) return 'options';
  const sym = String(order.symbol || '').toUpperCase();
  if (/^[A-Z.]{1,6}\d{6}[CP]\d{8}$/.test(sym)) return 'options';
  if (sym.includes('/')) return 'crypto';
  return 'stock';
}
// Graduated limits: the more volatile the symbol (annualized 20-day volatility) or the more
// leveraged the account, the smaller the largest new buy, so traders are slowed down instead of
// being switched to "sell only".
export const VOL_TIERS = [
  { name: 'normal', upTo: 40, maxPct: null },
  { name: 'elevated', upTo: 80, maxPct: 50 },
  { name: 'high', upTo: 150, maxPct: 25 },
  { name: 'extreme', upTo: Infinity, maxPct: 10 },
];
export const volTier = v => VOL_TIERS.find(t => (v ?? 0) < t.upTo);

// Throws a clear error when an order breaks a rule; returns { resize, notes } when a graduated
// limit makes a buy smaller. `summarize`, `price` and `volatility` are injected to avoid an
// import cycle with brokers.js (which calls this before every order).
// Every order passes here. When a rule stops an automated one, the member is told once a day per rule (RISK-02).
export async function checkOrder(userId, account, order, source, deps) {
  try { return await check(userId, account, order, source, deps); }
  catch (e) { if (e.risk) await noticeBlocked(userId, { account, symbol: String(order.symbol || '').toUpperCase(), side: order.side, source, byHand: order.byHand }, e).catch(x => console.warn('block notice', x.message)); throw e; }
}
async function check(userId, account, order, source, { summarize, price, volatility }) {
  const lock = await getSetting(userId, 'lock');
  if (lock?.on) throw Object.assign(bad('Your account is locked: orders and withdrawals are frozen. Unlock it under Security.'), { locked: true });
  const s = await getRisk(userId);
  const side = order.side === 'sell' || closesOnly(order) ? 'sell' : 'buy', symbol = String(order.symbol || '').toUpperCase();
  if (s.kill && (side === 'buy' || !(MANUAL.has(source) || RESTING.test(source || '')))) throw bad('Kill switch is on: new orders are blocked (you can still sell by hand). Turn it off under Risk controls.', 'kill');
  // Days the member paused automation (PAUSE-01): nothing new from an automation; closing sells still run.
  await checkPaused(userId, account, order, source, summarize);
  const day = nyTime().day, out = { notes: [] };
  if (s.maxOrdersPerDay && side === 'buy') { // selling to reduce risk is never capped
    const n = (await one("SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'order' AND detail LIKE '%\"side\":\"buy\"%'", userId, day)).n;
    if (n >= s.maxOrdersPerDay) throw bad(`Daily order limit reached (${s.maxOrdersPerDay})`, 'count');
  }
  // The member's own day plan, when they asked to be held to it (DAY-01): buys only, every source.
  if (side === 'buy') { const why = await (await import('./daycoach.js')).checkPlan(userId).catch(() => null); if (why) throw Object.assign(bad(why), { plan: true }); }
  const cls = assetClass(order), manual = MANUAL.has(source);
  // Speed bumps for high-risk instruments on real money: the lesson, a fresh risk acknowledgment,
  // and a cool-down after a losing trade.
  if (side === 'buy' && cls !== 'stock' && account !== 'paper' && manual) {
    const lessons = await getSetting(userId, 'lessons', {});
    if (!lessons[cls]) throw Object.assign(bad(`Finish the short ${cls} lesson (Learn page) before trading ${cls} with real money.`), { needsLesson: cls });
    const ack = await getSetting(userId, 'ack:' + cls);
    if (!ack || Date.now() - ack.at > 12 * 3600e3) throw Object.assign(bad(`Please read and confirm the ${cls} risk notice first.`), { needsAck: cls });
    if (s.cooldownMin) {
      const { roundTrips } = await import('../wealth/insights.js');
      const recent = (await all('SELECT * FROM fills WHERE user_id = ? AND at > ? ORDER BY at, id', userId, Date.now() - 30 * 864e5));
      const lastLoss = roundTrips(recent).filter(t => t.pnl < 0).at(-1);
      const wait = lastLoss ? lastLoss.closedAt + s.cooldownMin * 60e3 - Date.now() : 0;
      if (wait > 0) throw Object.assign(bad(`Cool-down after a losing trade: high-risk buys open again in ${Math.ceil(wait / 60e3)} minutes.`), { cooldown: true });
    }
  }
  // The member's entry rules (RISK-01): only for entries that carry a stop, long or short.
  if (+order.stopLoss > 0 && (s.riskPct || s.minRewardRisk)) {
    const entry = +order.entry || +order.limitPrice || await price(symbol).catch(() => null);
    const equity = s.riskPct ? (await summarize(userId, account)).equity : 0;
    const why = entryRules(s, { side, qty: +order.qty || (+order.notional || 0) / (entry || Infinity), entry, stop: +order.stopLoss, target: +order.takeProfit || null, equity });
    if (why) throw bad(why, 'trade');
  }
  if (side === 'buy') {
    const names = namesOf(order), no = names.find(x => s.denySymbols.includes(x)); // an option counts as its stock too (RISK-03)
    if (no) throw bad(`${no} is on your blocked list`, 'deny');
    if (s.allowSymbols.length && !names.some(x => s.allowSymbols.includes(x))) throw bad(`${names.at(-1) || symbol} is not on your allowed list`, 'allow');
    const needsPrice = s.maxOrderUsd || s.maxPositionPct || s.maxBuyUsdDay || s.maxBuyUsdWeek || s.tiered;
    const worth = optionWorth(order), px = worth === undefined && needsPrice && !(+order.notional > 0) ? (+order.limitPrice > 0 ? +order.limitPrice : await price(symbol).catch(() => null)) : null;
    if (worth === null && (s.maxOrderUsd || s.maxPositionPct || s.maxBuyUsdDay || s.maxBuyUsdWeek)) throw bad('Use a limit price for this options order, so your own limits can be checked.', 'size');
    const value = worth !== undefined ? worth || 0 : +order.notional > 0 ? +order.notional : +order.qty * (px || 0);
    if (s.maxOrderUsd && value > s.maxOrderUsd + 1e-6) throw bad(`Order of $${value.toFixed(2)} is over your $${s.maxOrderUsd} limit per order`, 'size');
    // Capital deployment quotas.
    for (const [cap, days, label] of [[s.maxBuyUsdDay, 1, 'today'], [s.maxBuyUsdWeek, 7, 'this week']]) {
      if (!cap) continue;
      const since = days === 1 ? day : nyTime(Date.now() - 6 * 864e5).day;
      const used = (await all("SELECT detail FROM risk_log WHERE user_id = ? AND day >= ? AND kind = 'order'", userId, since)).reduce((a, r) => { const d = JSON.parse(r.detail); return a + (d.side === 'buy' ? +d.value || 0 : 0); }, 0);
      if (used + value > cap + 1e-6) throw bad(`That would put $${(used + value).toFixed(2)} to work ${label}, over your $${cap} quota ($${Math.max(0, cap - used).toFixed(2)} left).`, 'budget');
    }
    if (s.maxPositionPct || s.maxDailyLossUsd || s.maxDailyLossPct || s.tiered) {
      const a = await summarize(userId, account);
      if (s.maxPositionPct && a.equity > 0 && (symbol || worth > 0)) {
        const held = a.positions.find(p => p.symbol === symbol)?.value || 0;
        const pct = (held + value) / a.equity * 100;
        if (pct > s.maxPositionPct + 1e-6) throw bad(`${symbol || 'This options order'} would be ${pct.toFixed(1)}% of the account (limit ${s.maxPositionPct}%)`, 'position');
      }
      if (s.maxDailyLossUsd || s.maxDailyLossPct) {
        const start = await dayStart(userId, account, a.equity), loss = start - a.equity;
        if ((s.maxDailyLossUsd && loss >= s.maxDailyLossUsd) || (s.maxDailyLossPct && start > 0 && loss / start * 100 >= s.maxDailyLossPct))
          throw bad(`Daily loss limit reached (down $${loss.toFixed(2)} today): no new buys until tomorrow`, 'loss');
      }
      // Graduated limits by volatility and leverage: the buy is made smaller, not refused.
      if (s.tiered && a.equity > 0 && value > 0 && cls !== 'options') {
        const v = volatility ? await volatility(symbol).catch(() => null) : null, tier = volTier(v);
        const invested = a.positions.reduce((x, p) => x + Math.abs(p.value || 0), 0), leverage = invested / a.equity;
        let maxPct = tier.maxPct, why = tier.maxPct ? `${symbol} is in the ${tier.name} volatility tier (${Math.round(v)}% a year)` : '';
        if (leverage >= 1.5 && (!maxPct || maxPct > 10)) { maxPct = 10; why = `the account is ${leverage.toFixed(1)}x leveraged`; }
        if (maxPct) {
          const cap = a.equity * maxPct / 100;
          if (value > cap + 1e-6) {
            if (cap < 1) throw bad(`New buys are limited because ${why}.`, 'volatility');
            out.resize = +order.notional > 0 ? { notional: +cap.toFixed(2) } : { qty: Math.max(px > 100 ? 1 : 0.0001, +(cap / (px || 1)).toFixed(px > 100 ? 0 : 4)) };
            out.notes.push(`Order reduced to ${maxPct}% of the account ($${cap.toFixed(2)}) because ${why}.`);
          }
        }
      }
    }
    out.value = out.resize ? Math.min(value, out.resize.notional ?? out.resize.qty * (px || 0)) : value;
  }
  // X-05: the safeguards for automatic orders come last, so a dry run lists only what every other rule allows.
  out.auto = await checkAuto(userId, account, { ...order, ...(out.resize ? { qty: 0, notional: 0, ...out.resize } : {}) }, source, { summarize, price });
  return out;
}
export async function logOrder(userId, account, order, source) {
  await run("INSERT INTO risk_log (user_id, day, kind, detail, at) VALUES (?,?, 'order', ?, ?)", userId, nyTime().day, JSON.stringify({ account, symbol: order.symbol, side: order.side, source, value: +order.value || 0 }), now());
}

// Kill switch: blocks orders, pauses every automation that checks it, cancels open Alpaca orders.
export async function setKill(userId, on, { cancelAlpaca } = {}) {
  await run('INSERT INTO risk_settings (user_id, kill, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET kill = excluded.kill, updated_at = excluded.updated_at', userId, on ? 1 : 0, now());
  let cancelled = null;
  if (on && cancelAlpaca) cancelled = await cancelAlpaca(userId).then(r => (Array.isArray(r) ? r.length : 0), () => null);
  return { kill: !!on, cancelled };
}

// Guardian: sells a whole position at the stop-loss or take-profit level. Stocks are checked in
// market hours, crypto at any time; each position is sold at most once per day.
export async function runGuardian({ summarize, place, t = now() }) {
  const rows = await all("SELECT user_id, settings FROM risk_settings WHERE kill = 0 AND (settings LIKE '%guardStopPct%' OR settings LIKE '%guardTakePct%')");
  const day = nyTime(t).day, open = stockSession(t), out = [];
  for (const r of rows) {
    let s; try { s = { ...DEFAULTS, ...JSON.parse(r.settings) }; } catch { continue; }
    if (!s.guardStopPct && !s.guardTakePct) continue;
    for (const account of s.guardAccounts) {
      let a; try { a = await summarize(r.user_id, account); } catch { continue; }
      for (const p of a.positions) {
        if (!(p.qty > 0) || !(p.avgPrice > 0) || !(p.price > 0)) continue;
        if (!open && !isCryptoSymbol(p.symbol)) continue;
        const ch = (p.price / p.avgPrice - 1) * 100;
        const why = s.guardStopPct && ch <= -s.guardStopPct ? `stop-loss ${ch.toFixed(1)}%` : s.guardTakePct && ch >= s.guardTakePct ? `take-profit +${ch.toFixed(1)}%` : null;
        if (!why) continue;
        const key = JSON.stringify({ account, symbol: p.symbol });
        if (await one("SELECT 1 FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'guard' AND detail = ?", r.user_id, day, key)) continue;
        await run("INSERT INTO risk_log (user_id, day, kind, detail, at) VALUES (?,?, 'guard', ?, ?)", r.user_id, day, key, now());
        let result;
        try { await place(r.user_id, account, { symbol: p.symbol, side: 'sell', qty: p.qty, why: `Your automatic exit in Risk controls: ${p.symbol} reached its ${why} from your average price.` }, 'guard'); result = `sold ${p.qty} ${p.symbol} (${why})`; }
        catch (e) { result = `could not sell ${p.symbol}: ${e.message}`; }
        out.push({ userId: r.user_id, account, symbol: p.symbol, result });
      }
    }
  }
  return out;
}

export function riskRouter({ summarize, cancelAlpaca }) {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => {
    const s = await getRisk(req.user.id), day = nyTime().day;
    const orders = (await one("SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'order'", req.user.id, day)).n;
    const guard = await all("SELECT detail, at FROM risk_log WHERE user_id = ? AND kind = 'guard' ORDER BY id DESC LIMIT 20", req.user.id);
    res.json({ settings: s, blocked: await recentBlocks(req.user.id), ordersToday: orders, guardRecent: guard.map(x => ({ ...JSON.parse(x.detail), at: x.at })) });
  });
  r.put('/', async (req, res) => { const s = await saveRisk(req.user.id, req.body); await audit(req.user.id, 'risk_settings', s, req.ip); res.json({ settings: { ...s, kill: await killed(req.user.id) } }); });
  // What an order could lose and how it fits, before it is sent (RISK-01).
  r.post('/preview', async (req, res) => {
    if (!rateLimit(`riskpreview:${req.user.id}`, 120, 60e3)) throw Object.assign(new Error('Too many requests; try again in a minute'), { status: 429 });
    res.json(await (await import('./riskpreview.js')).riskPreview(req.user.id, req.body || {}));
  });
  // Days automation is paused (PAUSE-01).
  r.get('/pause', async (req, res) => {
    if (!rateLimit(`pause:${req.user.id}`, 60, 60e3)) throw Object.assign(new Error('Too many requests; try again in a minute'), { status: 429 });
    res.json(await pauseView(req.user.id));
  });
  r.put('/pause', async (req, res) => {
    if (!rateLimit(`pause:${req.user.id}`, 60, 60e3)) throw Object.assign(new Error('Too many requests; try again in a minute'), { status: 429 });
    const s = await savePause(req.user.id, req.body || {}); await audit(req.user.id, 'automation_pause', { dates: s.dates.length, fomc: s.fomc, earnings: s.earnings }, req.ip);
    res.json(await pauseView(req.user.id));
  });
  // Safeguards for automatic orders (X-05).
  r.get('/auto', async (req, res) => {
    if (!rateLimit(`autosafe:${req.user.id}`, 60, 60e3)) throw Object.assign(new Error('Too many requests; try again in a minute'), { status: 429 });
    res.json(await autoView(req.user.id));
  });
  r.put('/auto', async (req, res) => {
    if (!rateLimit(`autosafe:${req.user.id}`, 60, 60e3)) throw Object.assign(new Error('Too many requests; try again in a minute'), { status: 429 });
    const s = await saveAuto(req.user.id, req.body || {}); await audit(req.user.id, 'automation_limits', { perDay: s.perDay, each: s.each, maxUsd: s.maxUsd, dry: s.dry, own: Object.keys(s.one).length }, req.ip);
    res.json(await autoView(req.user.id));
  });
  r.post('/kill', async (req, res) => {
    const on = !!req.body?.on;
    const out = await setKill(req.user.id, on, { cancelAlpaca: on ? cancelAlpaca : null });
    await audit(req.user.id, on ? 'kill_switch_on' : 'kill_switch_off', out, req.ip);
    res.json(out);
  });
  return r;
}
