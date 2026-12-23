// Momentum ranking with managed paper positions (MOMO-01).
// Ranking: for each symbol in a list, three classic momentum measures from daily closes:
//   - the 12-month return without the last month (12-1: the last month tends to reverse, so it is left out);
//   - the 3-month return;
//   - how far the price is below its 52-week high (closer is stronger);
// each ranked against the rest of the list (percentiles) and combined 40/30/30 into a 0-100 score.
// Only symbols in an uptrend (price above the 200-day average, the 50-day above the 200-day) can be
// held. Sample (synthetic) prices are never ranked.
// Managed paper positions (optional, paid plans, always the practice account): hold the top N, each
// bought with a fixed dollar amount, with a stop and a target set in advance. The stop trails the
// highest price since entry; a position is sold at the stop, at the target, or when the symbol drops
// out of the top 2N or out of its uptrend. Past momentum does not promise future returns.
import { pausedFor } from '../trading/pausedays.js';
import { usdWhy } from '../trading/why.js';
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { shared } from '../core/shared-cache.js';
import { loadBars, UNIVERSES } from './scanner.js';
import { evidence } from '../ai/ai-evidence.js';
import { isPaid } from '../trading/fees.js';
import { session } from '../trading/desk.js';
import { nyTime } from '../core/time.js';

export const NOTE = 'Momentum ranks what has risen most, not what will. Strong trends can reverse quickly. Managed positions use the practice account only. Not investment advice.';
export const LISTS = ['mega', 'nasdaq', 'dow30', 'etfs'];
export const DEFAULTS = { enabled: false, universe: 'mega', topN: 5, perUsd: 1000, stopPct: 8, targetPct: 20 };
const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

// The measures for one series of daily closes (oldest first); null with fewer than 253 closes.
export function measures(closes) {
  const c = (closes || []).filter(x => Number.isFinite(x) && x > 0), n = c.length;
  if (n < 253) return null;
  const p = c[n - 1], s50 = mean(c.slice(-50)), s200 = mean(c.slice(-200)), hi = Math.max(...c.slice(-252));
  const rets = []; for (let i = n - 63; i < n; i++) rets.push(Math.log(c[i] / c[i - 1]));
  const m = mean(rets), vol = Math.sqrt(rets.reduce((s, x) => s + (x - m) ** 2, 0) / rets.length) * Math.sqrt(252) * 100;
  return {
    price: r2(p), r12_1: r2((c[n - 22] / c[n - 253] - 1) * 100), r3: r2((p / c[n - 64] - 1) * 100), offHigh: r2((p / hi - 1) * 100),
    sma50: r2(s50), sma200: r2(s200), uptrend: p > s200 && s50 > s200, vol: r2(vol),
  };
}
const pctile = (vals, x) => Math.round(vals.filter(v => v <= x).length / vals.length * 100);
// Ranks rows [{symbol, ...measures}] (rows without measures go last, unranked).
export function rank(rows) {
  const ok = rows.filter(r => r.r12_1 != null);
  const A = ok.map(r => r.r12_1), B = ok.map(r => r.r3), C = ok.map(r => r.offHigh);
  const scored = ok.map(r => ({ ...r, score: Math.round(0.4 * pctile(A, r.r12_1) + 0.3 * pctile(B, r.r3) + 0.3 * pctile(C, r.offHigh)) }))
    .sort((a, b) => b.score - a.score || b.r12_1 - a.r12_1 || a.symbol.localeCompare(b.symbol))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return [...scored, ...rows.filter(r => r.r12_1 == null).map(r => ({ ...r, score: null, rank: null }))];
}
// The ranked list for a universe (shared by everyone, kept 30 minutes).
export async function ranking(userId, universe = 'mega') {
  if (!LISTS.includes(universe)) universe = 'mega';
  return shared('momo:' + universe, 30 * 60e3, 30 * 60e3, async () => {
    const syms = UNIVERSES[universe].symbols, bars = await loadBars(userId, syms);
    return rank(syms.map(s => {
      const b = bars[s];
      if (!b || b.source === 'synthetic') return { symbol: s, r12_1: null, why: 'No market prices' };
      const m = measures(b.closes);
      return m ? { symbol: s, ...m } : { symbol: s, r12_1: null, why: 'Less than a year of prices' };
    }));
  });
}

// The member's plan, checked and clamped.
export function cleanPlan(x = {}) {
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    enabled: x.enabled === true, universe: LISTS.includes(x.universe) ? x.universe : DEFAULTS.universe,
    topN: Math.round(num(x.topN, 1, 10, DEFAULTS.topN)), perUsd: Math.round(num(x.perUsd, 100, 50000, DEFAULTS.perUsd)),
    stopPct: num(x.stopPct, 2, 30, DEFAULTS.stopPct), targetPct: num(x.targetPct, 5, 100, DEFAULTS.targetPct),
  };
}
export async function planOf(userId) {
  const r = await one('SELECT json FROM momo_plans WHERE user_id = ?', userId);
  let v = {}; try { v = r ? JSON.parse(r.json) : {}; } catch {}
  return cleanPlan({ ...DEFAULTS, ...v });
}
// What to do with one open position at price p (pure): 'stop', 'target', 'rank' or null, and the new
// trailing stop.
export function decide(tr, p, rankRow, plan) {
  const high = Math.max(tr.high || tr.entry, p), stop = Math.max(tr.stop, +(high * (1 - plan.stopPct / 100)).toFixed(2));
  const why = p <= stop ? 'stop' : p >= tr.target ? 'target' : rankRow && (rankRow.rank == null || rankRow.rank > plan.topN * 2 || !rankRow.uptrend) ? 'rank' : null;
  return { why, high, stop };
}

// The job: every 5 minutes in the session, from 9:45 New York time.
export async function runMomentum(t = now(), deps) {
  if (!session(t).open || nyTime(t).minutes < 585) return 0;
  deps ||= await import('../trading/brokers.js');
  let n = 0;
  for (const row of await all('SELECT user_id, json FROM momo_plans')) {
    let plan; try { plan = cleanPlan(JSON.parse(row.json)); } catch { continue; }
    const open = await all("SELECT * FROM momo_trades WHERE user_id = ? AND status = 'open'", row.user_id);
    if (!plan.enabled && !open.length) continue;
    const u = await one('SELECT * FROM users WHERE id = ?', row.user_id); if (!u) continue;
    const list = await (deps.ranking || ranking)(u.id, plan.universe).catch(() => null); if (!list) continue;
    const by = Object.fromEntries(list.map(r => [r.symbol, r]));
    // Manage what is held (also after the plan is switched off, so stops still work).
    for (const tr of open) {
      const p = await deps.lastPrice(tr.symbol, u.id).catch(() => null); if (!p) continue;
      const d = decide(tr, p, plan.enabled ? by[tr.symbol] : null, plan);
      if (d.why) {
        const claim = await run("UPDATE momo_trades SET status = 'closing' WHERE id = ? AND status = 'open'", tr.id); if (!claim.changes) continue;
        try { await deps.placeOrder(u.id, 'paper', { symbol: tr.symbol, side: 'sell', qty: tr.qty, why: d.why === 'rank' ? `Momentum plan: ${tr.symbol} fell out of the top ranks or lost its uptrend.` : `Momentum plan: ${usdWhy(p)} reached the ${d.why} of ${usdWhy(d.why === 'stop' ? d.stop : tr.target)}.` }, 'momentum'); await run("UPDATE momo_trades SET status = 'closed', exit_price = ?, note = ?, closed_at = ? WHERE id = ?", p, d.why, now(), tr.id); n++; }
        catch (e) { await run("UPDATE momo_trades SET status = 'open', note = ? WHERE id = ?", 'sell failed: ' + String(e.message).slice(0, 150), tr.id); }
      } else if (d.high > (tr.high || 0) || d.stop > tr.stop) await run('UPDATE momo_trades SET high = ?, stop = ? WHERE id = ?', d.high, d.stop, tr.id);
    }
    if (!plan.enabled || !isPaid(u)) continue;
    // Fill up to the top N.
    const held = new Set((await all("SELECT symbol FROM momo_trades WHERE user_id = ? AND status IN ('open', 'closing', 'opening')", u.id)).map(r => r.symbol));
    let room = plan.topN - held.size;
    for (const r of list.filter(x => x.rank != null && x.rank <= plan.topN && x.uptrend)) {
      if (room <= 0) break; if (held.has(r.symbol)) continue;
      if (await pausedFor(u.id, { t, symbol: r.symbol })) continue; // PAUSE-01
      const p = await deps.lastPrice(r.symbol, u.id).catch(() => null); if (!p) continue;
      const qty = Math.floor(plan.perUsd / p); if (qty < 1) continue;
      const id = Number((await run("INSERT INTO momo_trades (user_id, universe, symbol, qty, entry, high, stop, target, status, opened_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        u.id, plan.universe, r.symbol, qty, p, p, +(p * (1 - plan.stopPct / 100)).toFixed(2), +(p * (1 + plan.targetPct / 100)).toFixed(2), 'opening', now())).lastInsertRowid);
      try { await deps.placeOrder(u.id, 'paper', { symbol: r.symbol, side: 'buy', qty, why: `Momentum plan: ${r.symbol} ranked ${r.rank} in its list and was in an uptrend.` }, 'momentum'); await run("UPDATE momo_trades SET status = 'open' WHERE id = ?", id); room--; n++; }
      catch (e) { await run("UPDATE momo_trades SET status = 'failed', note = ? WHERE id = ?", String(e.message).slice(0, 200), id); }
    }
  }
  return n;
}

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const momentumRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.use((req, res, next) => (rateLimit('momo:' + req.user.id, 60, 60e3) ? next() : res.status(429).json({ error: 'Too many requests, try again in a minute' })));
  r.get('/', async (req, res, next) => {
    try {
      const universe = LISTS.includes(req.query.universe) ? req.query.universe : 'mega';
      res.json({ universe, lists: LISTS.map(id => ({ id, name: UNIVERSES[id].name })), rows: await ranking(req.user.id, universe), note: NOTE,
        evidence: evidence({ data: [`Daily closes for the ${UNIVERSES[universe].name} list`] }) });
    } catch (e) { next(e); }
  });
  r.get('/plan', async (req, res, next) => {
    try {
      const trades = await all('SELECT id, universe, symbol, qty, entry, high, stop, target, status, exit_price, note, opened_at, closed_at FROM momo_trades WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user.id);
      res.json({ plan: await planOf(req.user.id), trades, paid: isPaid(req.user), account: 'paper', note: NOTE });
    } catch (e) { next(e); }
  });
  r.post('/plan', async (req, res, next) => {
    try {
      const plan = cleanPlan(req.body || {});
      if (plan.enabled && !isPaid(req.user)) throw Object.assign(bad('Managed momentum positions are part of the paid plans', 402), { upgrade: true });
      await run('INSERT INTO momo_plans (user_id, json, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at', req.user.id, JSON.stringify(plan), now());
      await audit(req.user.id, 'momentum_plan', plan, req.ip);
      res.json({ plan });
    } catch (e) { next(e); }
  });
  // Sell one managed position now (practice account).
  r.post('/trades/:id/close', async (req, res, next) => {
    try {
      const tr = await one("SELECT * FROM momo_trades WHERE id = ? AND user_id = ? AND status = 'open'", Number(req.params.id), req.user.id);
      if (!tr) throw bad('No open position with that id', 404);
      const claim = await run("UPDATE momo_trades SET status = 'closing' WHERE id = ? AND status = 'open'", tr.id); if (!claim.changes) throw bad('Already closing', 409);
      const B = await import('../trading/brokers.js');
      try {
        const p = await B.lastPrice(tr.symbol, req.user.id).catch(() => null);
        await B.placeOrder(req.user.id, 'paper', { symbol: tr.symbol, side: 'sell', qty: tr.qty, why: 'Momentum plan: you closed this trade.' }, 'momentum');
        await run("UPDATE momo_trades SET status = 'closed', exit_price = ?, note = 'you', closed_at = ? WHERE id = ?", p, now(), tr.id);
      } catch (e) { await run("UPDATE momo_trades SET status = 'open' WHERE id = ?", tr.id); throw e; }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  return r;
})();
