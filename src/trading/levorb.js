// Leveraged ETF Opening Momentum Breakout on the server (LEV-01). The decisions come from the pure engine
// (public/levorb-core.js: tick and applyFill), the same code the backtest runs. This file feeds it market
// data, keeps the day's state in the database (so a restart never enters twice), turns its actions into
// orders, books what the broker filled, and runs the backtest on 1-minute bars in the background.
//
// Modes: paper (the default, the practice account) and live (an Alpaca account), which needs the member's
// explicit confirmation with the password, the site's Admin gate "Strategies trading real money" and the
// day's credits. A 15% drawdown switches live back to paper. Half-days are no-trade days. Every decision is
// kept with its reason; alerts go to the member on entry, exit, a breaker, a flatten failure and errors.
import { FOMC, pausedFor } from './pausedays.js';
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit, confirmsIdentity } from '../core/auth.js';
import { stepUpGuard } from '../core/security.js';
import { legalGate } from '../core/legal-gates.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime, nyAt, addDays } from '../core/time.js';
import { isTradingDay, sessionOf } from '../market/market-calendar.js';
import { config as creditConfig, balance as creditBalance, trySpend } from '../billing/credits.js';
import { RISK_NOTE } from './leveraged.js';
import * as L from '../../public/levorb-core.js';

export const SOURCE = 'levorb';
const H = 3600e3;

// ---------- settings ----------
// Saved as the engine's config plus autoEvents (built-in FOMC days and estimated jobs-report Fridays).
export async function configFor(userId) {
  const raw = (await getSetting(userId, 'levorb', null)) || {};
  return { cfg: L.cleanConfig(raw), autoEvents: raw.autoEvents !== false, startEquity: +raw.startEquity > 0 ? +raw.startEquity : 100000,
    liveScalePct: LIVE_SCALES.includes(+raw.liveScalePct) ? +raw.liveScalePct : 25, liveCapUsd: Math.max(0, Math.min(1e7, +raw.liveCapUsd || 0)) };
}
// Real money trades smaller: a share of the paper risk per trade (25% unless picked), and an optional cap
// on the dollars in one position.
export const LIVE_SCALES = [10, 25, 50, 100];
// Real money trades a share of the paper size (liveScalePct): of the risk per trade, and of the daily allocation.
export const sizedFor = (cfg, conf, account) => (account === 'paper' ? cfg : { ...cfg, riskPct: +(cfg.riskPct * conf.liveScalePct / 100).toFixed(4), allocPct: +(cfg.allocPct * conf.liveScalePct / 100).toFixed(4) });
export const cashFor = (acct, conf, account) => { const cash = +acct?.cash || 0; return account !== 'paper' && conf.liveCapUsd > 0 ? Math.min(cash, conf.liveCapUsd) : cash; };
// The page saves everything except the live switch, which has its own confirmed route.
export async function saveConfig(userId, input = {}) {
  const cur = (await getSetting(userId, 'levorb', null)) || {};
  const next = L.cleanConfig({ ...input, mode: cur.mode, liveConfirmed: cur.liveConfirmed, account: cur.account });
  const startEquity = Math.min(1e8, Math.max(1000, +input.startEquity || +cur.startEquity || 100000));
  await setSetting(userId, 'levorb', { ...next, autoEvents: input.autoEvents !== false, startEquity, liveScalePct: cur.liveScalePct, liveCapUsd: cur.liveCapUsd });
  return configFor(userId);
}
async function patchConfig(userId, patch) {
  const cur = (await getSetting(userId, 'levorb', null)) || {};
  await setSetting(userId, 'levorb', { ...cur, ...patch });
}

// The Federal Reserve's FOMC decision days (the second day of each meeting), and the jobs report estimated as
// the first Friday of the month (the BLS sometimes moves it; add the exact date in the settings to be sure).
export { FOMC };
export function firstFriday(month) { for (let d = 1; d <= 7; d++) { const day = `${month}-${String(d).padStart(2, '0')}`; if (new Date(day + 'T12:00:00Z').getUTCDay() === 5) return day; } return null; }
export function withEvents(cfg, autoEvents, from, to) {
  if (!autoEvents) return cfg;
  const have = new Set(cfg.events.map(e => e.date + e.type)), ev = [...cfg.events];
  for (const d of FOMC) if (d >= from && d <= to && !have.has(d + 'FOMC')) ev.push({ date: d, type: 'FOMC' });
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(m + '-28', 5).slice(0, 7)) { const f = firstFriday(m); if (f && f >= from && f <= to && !ev.some(e => e.date === f && e.type === 'NFP')) ev.push({ date: f, type: 'NFP' }); }
  return { ...cfg, events: ev };
}
export const halfDay = day => { const s = sessionOf(day); return !!s && s.close < 960; };

// ---------- time ----------
// Exchange day and minute of a timestamp, fast (one Intl call per day, not per bar). Right for 0:00-23:00 ET.
const mids = new Map();
const nyMidnight = day => { let v = mids.get(day); if (v == null) { if (mids.size > 5000) mids.clear(); v = nyAt(day, 0); mids.set(day, v); } return v; };
export function nyMinute(t) { const ms = typeof t === 'number' ? t : Date.parse(t); const day = new Date(ms - 5 * H).toISOString().slice(0, 10); return { day, m: Math.round((ms - nyMidnight(day)) / 60e3) }; }
const iso = ms => new Date(ms).toISOString();

// ---------- market data ----------
// 15-minute bars -> per day and symbol: the pre-market (4:00 to the 9:15 check) last price and volume, and
// the opening 15-minute bar.
export function summarize15(bySym, cfg) {
  const out = {};
  for (const [s, bars] of Object.entries(bySym || {})) for (const b of bars || []) {
    const { day, m } = nyMinute(b.t), x = ((out[day] ||= {})[s] ||= { vol: 0, last: null, o15: null });
    if (m >= 240 && m + 15 <= cfg.t.premarket) { x.vol += +b.v || 0; x.last = +b.c; }
    if (m === cfg.t.open) x.o15 = { o: +b.o, h: +b.h, l: +b.l, c: +b.c, v: +b.v || 0, vwap: +b.vw || null };
  }
  return out;
}
const avgBefore = (sum, days, i, s, f, n) => { const v = []; for (let k = i - 1; k >= 0 && v.length < n; k--) { const x = sum[days[k]]?.[s]; v.push(x ? f(x) : 0); } return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
// The 9:15 rows for a day: prior close, pre-market last and volume, and its 20-day average.
export function preRows(day, sum, closes, cfg, latest = {}) {
  const days = Object.keys(sum).sort(), i = days.indexOf(day);
  return cfg.universe.map(p => {
    const x = sum[day]?.[p.u], prev = (closes[p.u] || []).filter(c => c.day < day).at(-1)?.c ?? null;
    return { u: p.u, prevClose: prev, last: latest[p.u] ?? x?.last ?? null, vol: x?.vol || 0, avgVol: i < 0 ? 0 : avgBefore(sum, days, i, p.u, y => y.vol, cfg.avgDays) };
  });
}
// The 9:45 data for the candidate ETFs: the opening 15-minute bar and the 20-day average of its volume.
export function open15Rows(day, sum, etfs, cfg) {
  const days = Object.keys(sum).sort(), i = days.indexOf(day), out = {};
  for (const e of etfs) { const b = sum[day]?.[e]?.o15; if (b) out[e] = { ...b, avgV: avgBefore(sum, days, i, e, y => y.o15?.v || 0, cfg.avgDays) }; }
  return Object.keys(out).length ? out : null;
}
const compact = bars => (bars || []).map(b => { const { m } = nyMinute(b.t); return { m, o: +b.o, h: +b.h, l: +b.l, c: +b.c, v: +b.v || 0, vw: +b.vw || 0 }; });
const dailyCloses = bySym => Object.fromEntries(Object.entries(bySym || {}).map(([s, bs]) => [s, (bs || []).map(b => ({ day: nyMinute(Date.parse(b.t) + 12 * H).day, c: +b.c }))]));

// The VIX: the Cboe's free daily history; the prior day's close. Cached for 6 hours; null when it cannot be read.
let vixCache = { at: 0, map: null };
export async function vixHistory(deps = {}) {
  if (deps.vix) return deps.vix;
  if (vixCache.map && Date.now() - vixCache.at < 6 * H) return vixCache.map;
  try {
    const r = await fetch('https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('vix ' + r.status);
    const map = new Map();
    for (const line of (await r.text()).split('\n').slice(1)) { const [d, , , , c] = line.split(','), m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ''); if (m && +c > 0) map.set(`${m[3]}-${m[1]}-${m[2]}`, +c); }
    vixCache = { at: Date.now(), map };
  } catch { vixCache = { at: Date.now() - 5 * H, map: vixCache.map || new Map() }; } // retry in an hour
  return vixCache.map;
}
export const vixBefore = (map, day) => { let best = null, bd = ''; for (const [d, c] of map || []) if (d < day && d > bd) { bd = d; best = c; } return best; };

const memo = new Map();
async function cached(key, ms, fn) { const c = memo.get(key); if (c && Date.now() - c.at < ms) return c.v; const v = await fn(); if (memo.size > 300) memo.clear(); memo.set(key, { at: Date.now(), v }); return v; }
const dataApi = async deps => deps.data || import('../alpaca/data.js');

// The 9:15 rows and the VIX for a day (the latest trade only on today's date). Shared by every member (cached).
const backOf = (day, cfg) => nyAt(addDays(day, -Math.ceil(cfg.avgDays * 1.6) - 7), 240);
async function preFor(day, m, cfg, deps, today = true) {
  const D = await dataApi(deps), us = cfg.universe.map(p => p.u);
  const [b15, b1d, lat, vix] = await cached(`pre:${day}:${us.join(',')}:${today ? Math.floor(m / 2) : 'x'}`, 90e3, () => Promise.all([
    D.bars(us, { timeframe: '15Min', start: iso(backOf(day, cfg)), end: iso(nyAt(day, cfg.t.premarket)), limit: 10000 }),
    D.bars(us, { timeframe: '1Day', start: iso(nyAt(addDays(day, -12), 0)), end: iso(nyAt(day, 0)), limit: 100 }),
    today && D.latest ? D.latest(us).catch(() => ({})) : {},
    vixHistory(deps),
  ]));
  const latest = Object.fromEntries(Object.entries(lat || {}).map(([s, x]) => [s, +x?.trade?.p || null]).filter(([, p]) => p > 0));
  const rows = preRows(day, summarize15(b15, cfg), dailyCloses(b1d), cfg, latest);
  return { pre: rows.some(r => r.prevClose > 0 && r.last > 0) ? rows : null, vix: vixBefore(vix, day) };
}
async function open15For(day, etfs, cfg, deps) {
  const D = await dataApi(deps);
  const b15 = await cached(`o15:${day}:${etfs.join(',')}`, 50e3, () => D.bars(etfs, { timeframe: '15Min', start: iso(backOf(day, cfg)), end: iso(nyAt(day, cfg.t.select)), limit: 10000 }));
  return open15Rows(day, summarize15(b15, cfg), etfs, cfg);
}
async function min1For(sym, day, m, cfg, deps) {
  const D = await dataApi(deps);
  return cached(`m1:${sym}:${day}:${m}`, 50e3, async () => compact((await D.bars([sym], { timeframe: '1Min', start: iso(nyAt(day, cfg.t.open)), end: iso(nyAt(day, m)), limit: 10000 }))[sym]));
}

// What the engine needs this minute.
export async function marketFor(S, day, m, cfg, deps = {}) {
  const mk = { day, m, pre: null, open15: null, bars: [], vix: null };
  if (S.phase === 'wait' && m >= cfg.t.premarket) Object.assign(mk, await preFor(day, m, cfg, deps));
  if (S.phase === 'ranked' && m >= cfg.t.select && S.cands?.length) mk.open15 = await open15For(day, S.cands.map(c => c.etf), cfg, deps);
  // On the selection minute the engine picks the ETF from the same data, so its bars are loaded now too.
  const sym = S.sel?.etf || (mk.open15 && S.cands ? L.selectEtf(S.cands, mk.open15, cfg).pick?.etf : null);
  if (sym) mk.bars = await min1For(sym, day, m, cfg, deps);
  return mk;
}

// ---------- the broker ----------
// The practice account (limit and stop orders in the paper order book) or an Alpaca account. Other brokers
// are not offered: the strategy needs a protective stop order at the broker.
const FINAL = ['filled', 'canceled', 'cancelled', 'expired', 'rejected', 'done_for_day', 'replaced'];
export function brokerFor(userId, account, deps = {}) {
  if (deps.broker) return deps.broker;
  const B = () => import('./brokers.js'), T = async () => (await import('../alpaca/connections.js')).requireTradingFor(userId, account);
  const paperId = id => (String(id).startsWith('po') ? +String(id).slice(2) : null);
  return {
    real: account !== 'paper',
    place: async o => (await B()).placeOrder(userId, account, o, SOURCE),
    async status(id) {
      const p = paperId(id);
      if (p) { const o = await one('SELECT status, qty, fill_price FROM paper_orders WHERE id = ? AND user_id = ?', p, userId); if (!o) return { filled: 0, avg: 0, final: true, status: 'missing' }; return { filled: o.status === 'filled' ? o.qty : 0, avg: o.fill_price || 0, final: FINAL.includes(o.status), status: o.status }; }
      const o = await (await T()).order(id);
      return { filled: +o.filled_qty || 0, avg: +o.filled_avg_price || 0, final: FINAL.includes(o.status), status: o.status, replacedBy: o.replaced_by || null };
    },
    async cancel(id) {
      const p = paperId(id);
      if (p) return run("UPDATE paper_orders SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'open'", p, userId);
      return (await T()).cancelOrder(id).catch(e => (/422|not cancelable|already/i.test(e.message) ? null : Promise.reject(e)));
    },
    // Moves the protective stop (price, shares) and returns the order id that now holds it.
    async replaceStop(id, qty, stop) {
      const p = paperId(id);
      if (p) { const r = await run("UPDATE paper_orders SET qty = ?, stop_price = ? WHERE id = ? AND user_id = ? AND status = 'open'", qty, stop, p, userId); return r.changes ? id : null; }
      const o = await (await T()).replaceOrder(id, { qty: String(qty), stop_price: String(stop) }).catch(() => null);
      // The replaced stop has a new id at the broker: its fill keeps the name and the reason.
      if (o?.id) await (await B()).saveIntent(userId, account, o.id, { symbol: o.symbol, side: 'sell', source: SOURCE, why: `Leveraged ETF breakout: the protective stop at $${stop} was hit.` });
      return o?.id || null;
    },
    held: async symbol => (await (await B()).accountSummary(userId, account)).positions.find(x => x.symbol === symbol)?.qty || 0,
    summary: async () => (await B()).accountSummary(userId, account),
  };
}

// ---------- the day's state ----------
async function loadDay(userId, day) { const r = await one('SELECT * FROM levorb_days WHERE user_id = ? AND day = ?', userId, day); return r ? { account: r.account, S: JSON.parse(r.state), O: JSON.parse(r.orders || '{}') } : null; }
async function saveDay(userId, day, account, S, O) {
  if (S.log.length > 400) S.log = S.log.slice(-400);
  await run('INSERT INTO levorb_days (user_id, day, account, state, orders, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET state = excluded.state, orders = excluded.orders, updated_at = excluded.updated_at',
    userId, day, account, JSON.stringify(S), JSON.stringify(O), now());
}
const say = (S, m, kind, msg) => S.log.push({ m, kind, msg });
async function alert(userId, msg, deps) { try { await (deps.notify || (await import('../messaging/notify-user.js')).notifyUser)(userId, 'Leveraged ETF breakout: ' + msg); } catch { /* an alert never stops the run */ } }

// Books fills reported by the broker since the last minute: the entry (partial fills add up), the stop, the
// sells. Also notices shares closed outside the strategy. Mutates and returns S.
export async function reconcile(S, O, bk, m, cfg, ctx) {
  const late = o => (o.applied || 0);
  const take = async (o, kind) => {
    if (!o?.id || o.done) return;
    let st; try { st = await bk.status(o.id); } catch (e) { say(S, m, 'error', `Could not read order ${kind}: ${e.message}`); return; }
    if (st.replacedBy) { o.id = st.replacedBy; return; }
    const newQ = +(st.filled - late(o)).toFixed(6);
    if (newQ > 0) {
      const px = late(o) > 0 && o.avgSoFar ? (st.avg * st.filled - o.avgSoFar * late(o)) / newQ : st.avg;
      if (kind === 'entry') {
        if (!S.pending && !S.pos) { S.pending = { symbol: o.symbol, qty: o.qty, limit: o.limit, stop: o.stop, at: o.at, ref: o.ref }; say(S, m, 'filled', 'The entry filled after it was cancelled; the position is managed as normal'); }
        S = Object.assign(S, L.applyFill(S, { kind: 'entry', qty: newQ, price: px, m, done: st.final }, cfg));
        ctx.entered = true;
      } else S = Object.assign(S, L.applyFill(S, { kind, qty: newQ, price: px, m }, cfg));
      o.applied = st.filled; o.avgSoFar = st.avg;
    }
    if (st.final) {
      o.done = true;
      if (kind === 'entry') { if (S.pending) S.pending = null; if (!(st.filled > 0)) say(S, m, 'cancel', `Entry order ${st.status}`); }
      if (kind === 'stop' && O.stop === o && !(st.filled > 0)) O.stop = null;
    }
  };
  await take(O.entry, 'entry');
  await take(O.stop, 'stop');
  for (const s of O.sells || []) await take(s, s.kind);
  O.sells = (O.sells || []).filter(s => !s.done);
  // Shares sold outside the strategy (on Positions, in the broker's app): booked at the last price.
  if (S.pos && O.base != null) {
    const held = await bk.held(S.pos.symbol).catch(() => null);
    const pendingSells = O.sells.reduce((a, s) => a + s.qty - (s.applied || 0), 0);
    if (held != null && held - O.base < S.pos.qty - 1e-6 && !pendingSells) {
      const gone = +(S.pos.qty - Math.max(0, held - O.base)).toFixed(6), px = ctx.lastPrice || S.pos.entry;
      say(S, m, 'exit', `${gone} ${S.pos.symbol} closed outside the strategy; booked at ${px.toFixed(2)}`);
      Object.assign(S, L.applyFill(S, { kind: 'exit', qty: gone, price: px, m }, cfg));
    }
  }
  return S;
}
// Places the protective stop for the whole position, or moves it.
async function protect(S, O, bk, m) {
  if (!S.pos) return;
  // Shares already promised to an exit order are not covered twice (the broker would refuse the stop).
  if ((O.sells || []).some(s => s.market)) return;
  const qty = +(S.pos.qty - (O.sells || []).reduce((a, s) => a + s.qty - (s.applied || 0), 0)).toFixed(6), stop = +S.pos.stop.toFixed(2);
  if (!(qty > 0)) return;
  if (O.stop?.id && !O.stop.done) {
    if (O.stop.qty === qty && O.stop.stopPrice === stop) return;
    const id = await bk.replaceStop(O.stop.id, qty, stop);
    if (id) { Object.assign(O.stop, { id, qty, stopPrice: stop }); return; }
  }
  const r = await bk.place({ symbol: S.pos.symbol, side: 'sell', type: 'stop', stop_price: stop, qty, time_in_force: 'day', why: `Leveraged ETF breakout: the protective stop at $${stop} was hit.` });
  O.stop = { id: r.id, qty, stopPrice: stop, applied: 0 };
  say(S, m, 'stop', `Protective stop ${stop} for ${qty} ${S.pos.symbol} at the broker`);
}
// Cancels every open order of the strategy and, at a real broker, waits (up to about 2 seconds each) until
// the cancel is final, so the shares are free for the sell that follows.
async function cancelAll(O, bk, wait = ms => new Promise(r => setTimeout(r, ms))) {
  for (const o of [O.entry, O.stop, ...(O.sells || [])]) {
    if (!o?.id || o.done) continue;
    await bk.cancel(o.id).catch(() => {});
    if (bk.real) for (let i = 0; i < 5; i++) { const st = await bk.status(o.id).catch(() => null); if (!st || st.final) break; await wait(400); }
  }
}
// A market sell of the position (the 15:00 flatten, a breaker, the kill switch, a stale exit order).
async function marketOut(S, O, bk, m, cfg, kind, ctx, why) {
  if (!S.pos) return true;
  let qty = S.pos.qty;
  const held = await bk.held(S.pos.symbol).catch(() => null);
  if (held != null && O.base != null) qty = Math.min(qty, Math.max(0, +(held - O.base).toFixed(6)));
  if (!(qty > 0)) return false; // nothing left at the broker: reconcile books it next minute
  const r = await bk.place({ symbol: S.pos.symbol, side: 'sell', qty, why: `Leveraged ETF breakout: sold at the market${why ? ` (${why})` : ' to end the day flat'}.` });
  // The practice account fills a market order at once (no order id); a broker reports it later.
  if (!r?.id && r?.price) { Object.assign(S, L.applyFill(S, { kind, qty, price: +r.price, m }, cfg)); return true; }
  (O.sells ||= []).push({ id: r.id, qty, kind, at: m, applied: 0, market: true });
  return true;
}

// Turns the engine's actions into orders. Each order is saved right after it is placed.
async function execute(userId, account, actions, S, O, bk, m, cfg, ctx, deps) {
  for (const a of actions) {
    try {
      if (a.type === 'buy') {
        if (account !== 'paper' && ctx.canEnter) { const ok = await ctx.canEnter(); if (!ok.ok) { S.pending = null; S.halted = ok.why; say(S, m, 'hold', ok.why); continue; } }
        O.base = await bk.held(a.symbol).catch(() => 0);
        const r = await bk.place({ symbol: a.symbol, side: 'buy', type: 'limit', limit_price: a.limit, qty: a.qty, time_in_force: 'day', expectedPrice: a.limit, why: `Leveraged ETF breakout: ${a.reason || 'the opening range broke'}. Limit $${a.limit}, stop $${a.stop}.` });
        O.entry = { id: r.id, symbol: a.symbol, qty: a.qty, limit: a.limit, stop: a.stop, at: m, ref: a.ref, applied: 0 };
        if (!r.id && r.price) { Object.assign(S, L.applyFill(S, { kind: 'entry', qty: a.qty, price: +r.price, m }, cfg)); O.entry.done = true; ctx.entered = true; }
      } else if (a.type === 'cancel') {
        if (O.entry?.id && !O.entry.done) await bk.cancel(O.entry.id);
      } else if (a.type === 'stop') {
        // protect() after the actions places or moves the stop to the position's current stop and size.
      } else if (a.type === 'sell') {
        if (!S.pos) continue;
        const rest = S.pos.qty - a.qty;
        if (O.stop?.id && !O.stop.done) { if (rest > 0) { const id = await bk.replaceStop(O.stop.id, rest, +S.pos.stop.toFixed(2)); if (id) Object.assign(O.stop, { id, qty: rest }); } else { await bk.cancel(O.stop.id); O.stop.done = true; O.stop = null; } }
        const r = await bk.place({ symbol: a.symbol, side: 'sell', type: 'limit', limit_price: a.limit, qty: a.qty, time_in_force: 'day', why: `Leveraged ETF breakout: ${a.reason || a.kind || 'profit target'} at $${a.limit}.` });
        if (!r.id && r.price) Object.assign(S, L.applyFill(S, { kind: a.kind, qty: a.qty, price: +r.price, m }, cfg));
        else (O.sells ||= []).push({ id: r.id, qty: a.qty, kind: a.kind, at: m, applied: 0, limit: a.limit });
      } else if (a.type === 'flatten') {
        // Cancel everything, book whatever filled meanwhile, then sell what is left at market.
        await cancelAll(O, bk); await reconcile(S, O, bk, m, cfg, ctx);
        if (O.entry) O.entry.done = true; O.stop = null; O.sells = [];
        if (S.pos) { const q = S.pos.qty; await marketOut(S, O, bk, m, cfg, 'flatten', ctx, a.reason); say(S, m, 'flatten', `Market sell of ${q} ${a.symbol} sent (${a.reason})`); }
      } else if (a.type === 'alert' || a.type === 'halt') {
        if (a.type === 'alert') await alert(userId, a.msg, deps);
      } else if (a.type === 'verifyFlat') {
        const open = [O.entry, O.stop, ...(O.sells || [])].filter(o => o?.id && !o.done).length;
        const sym = S.pos?.symbol || S.trades.at(-1)?.symbol || O.entry?.symbol, held = sym && O.base != null ? await bk.held(sym).catch(() => null) : null;
        const extra = held == null ? 0 : +(held - O.base).toFixed(6);
        if (S.pos || open || extra > 1e-6) { say(S, m, 'error', `Not flat at ${L.hhmm(cfg.t.verifyFlat)}: ${S.pos ? `${S.pos.qty} ${S.pos.symbol} still open` : extra > 0 ? `${extra} shares still held` : `${open} order(s) still open`}`); await alert(userId, `NOT FLAT at ${L.hhmm(cfg.t.verifyFlat)}. Check the account now and close the position by hand if needed.`, deps); ctx.notFlat = true; }
        else say(S, m, 'flat', `Flat at ${L.hhmm(cfg.t.verifyFlat)}`);
      }
      await saveDay(userId, S.day, account, S, O);
    } catch (e) {
      say(S, m, 'error', `${a.type} failed: ${e.message}`);
      if (a.type === 'buy') S.pending = null;
      await alert(userId, `${a.type === 'flatten' ? 'FLATTEN FAILED' : 'order error'}: ${e.message}`, deps);
      if (a.type === 'flatten') ctx.flattenFailed = true;
    }
  }
  // The protective stop right after the entry fills, and after any change of size or price.
  if (S.pos && !S.flat) await protect(S, O, bk, m).catch(async e => { say(S, m, 'error', `Protective stop failed: ${e.message}`); await alert(userId, `PROTECTIVE STOP FAILED: ${e.message}`, deps); });
}

// The account for today and the live rules: live needs the explicit confirmation, the Admin gate and an
// Alpaca account; otherwise the day runs on paper and says why.
function accountFor(cfg) {
  if (cfg.mode !== 'live') return { account: 'paper' };
  if (!cfg.liveConfirmed) return { account: 'paper', why: 'Live is not confirmed: running on paper' };
  if (!legalGate('liveStrategies')) return { account: 'paper', why: 'Real-money strategies are turned off for the site: running on paper' };
  if (!/^alpaca/.test(cfg.account)) return { account: 'paper', why: 'No Alpaca account picked: running on paper' };
  return { account: cfg.account };
}
const liveCost = () => creditConfig().costs.liveStrategy ?? 0;
// Before a real-money entry: the site's gate, then the day's credits (once a day, shared by the run and the Buy button).
const canEnterLive = (user, O, day) => async () => {
  if (!legalGate('liveStrategies')) return { ok: false, why: 'Real-money strategies were turned off for the site' };
  if (O.paidDay === day || !liveCost()) return { ok: true };
  if (!(await trySpend(user, 'liveStrategy', { memo: `Leveraged ETF breakout live, ${day}` }))) return { ok: false, why: `Not enough credits for a live day (${liveCost()})` };
  O.paidDay = day; return { ok: true };
};

// One minute of one member's day. deps (tests): { broker, data, vix, notify, user }.
export async function tickUser(userId, t = now(), deps = {}) {
  const { day, minutes: m } = nyTime(t), conf = await configFor(userId);
  let cfg = withEvents(conf.cfg, conf.autoEvents, addDays(day, -1), day);
  let row = await loadDay(userId, day), fresh = false;
  if (row && row.S.verified && row.O.closed && !row.S.pos) return { state: row.S };
  if (!row) {
    fresh = true;
    if (!cfg.enabled) return null;
    const pick = accountFor(cfg), S = L.newDay(day);
    if (pick.why) say(S, m, 'mode', pick.why);
    if (halfDay(day)) { say(S, m, 'notrade', 'Half-day session: no trading'); S.phase = 'done'; }
    row = { account: pick.account, S, O: {} };
  }
  const { account } = row; let { S, O } = row;
  cfg = sizedFor(cfg, conf, account);
  const before = S.trades.length; // trades closed from here on (in reconcile or by an action) go to the journal
  if (S.phase === 'done' && !S.pos && !S.pending && (S.verified || !S.trades.length) && m < cfg.t.flatten && !O.entry) { if (fresh) await saveDay(userId, day, account, S, O); return { state: S }; }
  const bk = brokerFor(userId, account, deps), ctx = {};
  // The day's start equity (for the daily loss breaker) and the peak (for the drawdown rules).
  const acct = await bk.summary().catch(() => null);
  if (!acct) { say(S, m, 'error', 'Could not read the account; trying again next minute'); await saveDay(userId, day, account, S, O); return { state: S }; }
  O.startEquity ??= +acct.equity;
  const peakKey = `levorb_peak_${account}`, peak = Math.max(+(await getSetting(userId, peakKey, 0)) || 0, O.startEquity);
  // Turned off during the day: no new entries; anything open is still managed and flattened.
  if (!cfg.enabled && !S.halted) { S.halted = 'Turned off'; say(S, m, 'hold', 'Turned off: no new entries; anything open is still managed'); }
  // A day the member paused automation (PAUSE-01): the same, for the rest of the day.
  if (!S.halted) { const p = await pausedFor(userId, { t }); if (p) { S.halted = 'Automation paused today'; say(S, m, 'hold', `Automation is paused today: ${p.why}. No new entries; anything open is still managed`); } }
  // A drawdown of 15% or more switches live to paper.
  const dd = L.drawdownRule(+acct.equity, peak, cfg);
  if (account !== 'paper' && dd.disableLive && !O.ddStopped) {
    O.ddStopped = true; S.halted ||= `Drawdown ${dd.ddPct}%: live switched to paper`;
    await patchConfig(userId, { mode: 'paper', liveConfirmed: false });
    say(S, m, 'breaker', `Drawdown ${dd.ddPct}% from the peak (limit ${cfg.ddDisablePct}%): live is off, paper from tomorrow`);
    await alert(userId, `drawdown ${dd.ddPct}% from the peak: live trading switched off, back to paper.`, deps);
  }
  const mk = await marketFor(S, day, m, cfg, deps).catch(e => { say(S, m, 'error', `Market data: ${e.message}`); return { day, m, pre: null, open15: null, bars: [], vix: null }; });
  ctx.lastPrice = mk.bars.at(-1)?.c;
  S = await reconcile(S, O, bk, m, cfg, ctx);
  // An exit order not filled in time becomes a market order.
  for (const s of O.sells || []) if (!s.market && !s.done && m - s.at >= cfg.cancelAfterMin) { await bk.cancel(s.id).catch(() => {}); s.done = true; say(S, m, 'manage', `${s.kind} sell not filled in ${cfg.cancelAfterMin} minutes: selling at market`); await marketOut(S, O, bk, m, cfg, s.kind, ctx).catch(e => say(S, m, 'error', e.message)); }
  O.sells = (O.sells || []).filter(s => !s.done);
  if (ctx.entered && S.pos) await alert(userId, `bought ${S.pos.qty} ${S.pos.symbol} at ${S.pos.entry.toFixed(2)}, stop ${S.pos.stop.toFixed(2)}`, deps);
  mk.acct = { equity: +acct.equity, cash: cashFor(acct, conf, account), buyingPower: +acct.buyingPower || undefined, startEquity: O.startEquity, peakEquity: peak };
  if (account !== 'paper') ctx.canEnter = canEnterLive(deps.user || await one('SELECT * FROM users WHERE id = ?', userId), O, day);
  const r = L.tick(S, mk, cfg); S = r.state;
  await execute(userId, account, r.actions, S, O, bk, m, cfg, ctx, deps);
  // After 15:00, a failed flatten is retried every minute until 15:10.
  if (S.flat && S.pos && m <= cfg.t.verifyFlat + 5 && !r.actions.some(a => a.type === 'flatten')) { await cancelAll(O, bk); await marketOut(S, O, bk, m, cfg, 'flatten', ctx).catch(async e => { say(S, m, 'error', `Flatten retry failed: ${e.message}`); await alert(userId, `FLATTEN FAILED again: ${e.message}`, deps); }); }
  for (const tr of S.trades.slice(before)) await recordTrade(userId, account, S, tr, O.startEquity);
  if (S.trades.length > before) await alert(userId, S.trades.slice(before).map(x => `exit ${x.symbol} ${x.reason}: ${x.R >= 0 ? '+' : ''}${x.R}R, $${x.pnl}`).join('; '), deps);
  if (S.verified && !O.closed) { O.closed = true; await closeDay(userId, account, S, +acct.equity, peak, O.startEquity); }
  await saveDay(userId, day, account, S, O);
  return { state: S, orders: O, actions: r.actions };
}

// The compounded record from the journal: each day's P&L on that day's starting equity, paper and real apart.
export async function compoundFor(userId) {
  const rows = await all('SELECT day, account, pnl, start_equity FROM levorb_journal WHERE user_id = ? AND start_equity > 0 ORDER BY id', userId);
  const one = paper => {
    const days = new Map();
    for (const x of rows.filter(r => (r.account === 'paper') === paper)) { const k = `${x.account}|${x.day}`, d = days.get(k) || { day: x.day, startEq: x.start_equity, pnl: 0 }; d.pnl += x.pnl || 0; days.set(k, d); }
    const list = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
    return list.length ? L.compound(list, list[0].startEq) : null;
  };
  return { paper: one(true), live: one(false) };
}

// The journal: a row per trade, and a row for a day without a trade, with the reason.
// start_equity (the day's starting equity) lets the journal chain each day's return (compounding).
async function recordTrade(userId, account, S, t, startEq = null) {
  await run('INSERT INTO levorb_journal (user_id, day, account, etf, rvol15, score, entry, stop, exit, exit_reason, r, pnl, shares, why, at, start_equity) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    userId, S.day, account, t.symbol, S.sel?.rvol15 ?? null, S.sel?.score ?? null, t.entry, t.stop, t.exit, t.reason, t.R, t.pnl, t.shares, null, now(), startEq);
}
async function closeDay(userId, account, S, equity, peak, startEq = null) {
  if (!S.trades.length) await run('INSERT INTO levorb_journal (user_id, day, account, etf, rvol15, score, why, at, start_equity) VALUES (?,?,?,?,?,?,?,?,?)', userId, S.day, account, S.sel?.etf || null, S.sel?.rvol15 ?? null, S.sel?.score ?? null, S.log.filter(l => ['notrade', 'hold', 'breaker'].includes(l.kind)).at(-1)?.msg || (S.sel ? 'No entry signal' : 'No trade'), now(), startEq);
  await setSetting(userId, `levorb_peak_${account}`, Math.max(peak, equity));
}

// The scheduler: every minute from 9:15 to 15:15 New York on full trading days, for each member who turned
// it on and each member with something open today.
export async function runTicks(t, claimOnce) {
  const { day, minutes: m } = nyTime(t);
  if (!isTradingDay(day)) return 0;
  const on = (await all("SELECT user_id, v FROM user_settings WHERE k = 'levorb'")).filter(r => { try { return JSON.parse(r.v)?.enabled === true; } catch { return false; } }).map(r => r.user_id);
  const open = (await all('SELECT user_id FROM levorb_days WHERE day = ?', day)).map(r => r.user_id);
  let n = 0;
  for (const id of new Set([...on, ...open])) {
    if (!(await claimOnce(`levorb:${id}:${day}:${m}`))) continue;
    try { await tickUser(id, t); n++; } catch (e) { console.error('levorb', id, e.message); }
  }
  return n;
}

// ---------- the scanner and the Buy button ----------
// The rules applied right now: the 9:15 ranking, the 9:45 scores, and for each scored fund the opening range,
// the latest completed 5-minute bar, VWAP, the entry checks and a trade plan sized for the account picked.
// Before 9:15, on a closed day or after the close it shows the last full session (no buying).
const lastSession = day => { let d = day; do d = addDays(d, -1); while (!isTradingDay(d) || halfDay(d)); return d; };
// The list scan: one snapshot call for every fund, shared by every member for a minute.
const SORTS = { volume: r => r.vol, dollar: r => r.dollarVol, change: r => Math.abs(r.changePct ?? 0), rvol: r => r.pace ?? r.rvol ?? 0 };
// Share of a regular session's volume that is usually done after a fraction x of the session: volume is
// heaviest at the open, so the curve rises fast early (x^0.75 is a rough fit). Used only to label pace.
export const sessionShare = x => (x <= 0 ? 0 : x >= 1 ? 1 : x ** 0.75);
export async function allLeveraged(sort = 'volume', deps = {}, t = now()) {
  const by = SORTS[sort] ? sort : 'volume', D = await dataApi(deps), funds = L.LEV_ETFS.map(x => x.s);
  // One snapshot call for the funds and the ETFs (or stocks) they track, shared by every member for a minute.
  const syms = [...funds, ...L.UNDERLYINGS.filter(u => !funds.includes(u))];
  const n = nyTime(t), today = n.day, cache = deps.data ? (k, ms, fn) => fn() : cached;
  const [snaps, avg] = await Promise.all([
    cache('levall2', 60e3, () => D.snapshots(syms)),
    // The 20-session average daily volume, from daily bars of the last 6 weeks (kept 6 hours).
    cache('levavg2:' + today, 6 * 3600e3, async () => {
      const b = await D.bars?.(syms, { timeframe: '1Day', start: new Date(t - 45 * 864e5).toISOString(), limit: 10000 }).catch(() => null), o = {};
      for (const [k, list] of Object.entries(b || {})) { const v = (list || []).filter(x => String(x.t).slice(0, 10) < today).slice(-20).map(x => +x.v || 0); if (v.length >= 5) o[k] = v.reduce((a, x) => a + x, 0) / v.length; }
      return o;
    }).catch(() => ({})),
  ]);
  const regular = isTradingDay(today), m = n.minutes;
  const frac = !regular ? 1 : m < 570 ? null : Math.min(1, (m - 570) / 390);
  const stats = sym => {
    const s = snaps?.[sym]; if (!s || typeof s !== 'object') return null;
    const live = String(s.dailyBar?.t || '').slice(0, 10) === today;
    const price = +(s.latestTrade?.p ?? s.dailyBar?.c) || null, prev = +s.prevDailyBar?.c || null, vol = +s.dailyBar?.v || 0, pv = +s.prevDailyBar?.v || 0;
    const av = avg?.[sym] || null, share = live ? (frac == null ? null : sessionShare(Math.max(frac, 0.02))) : 1;
    return { price, changePct: price && prev ? +((price / prev - 1) * 100).toFixed(2) : null, vol, prevVol: pv,
      dollarVol: price ? Math.round(vol * price) : 0, vwap: live && +s.dailyBar?.vw > 0 ? +s.dailyBar.vw : null, rvol: pv > 0 ? +(vol / pv).toFixed(2) : null,
      avgVol: av ? Math.round(av) : null, pace: av && share ? +(vol / (av * share)).toFixed(2) : null };
  };
  const under = new Map(L.UNDERLYINGS.map(u => [u, stats(u)]));
  const rows = [];
  for (const x of L.LEV_ETFS) {
    const st = stats(x.s); if (!st) continue;
    // vs target: today's move against the leverage times the underlying's move (a rough daily tracking check;
    // fees, swaps and the time of the last trade make small gaps normal).
    const uc = under.get(x.u)?.changePct ?? null, target = uc == null ? null : +(x.lev * uc).toFixed(2);
    rows.push({ symbol: x.s, u: x.u, lev: x.lev, ...st, uChange: uc, target, gap: target == null || st.changePct == null ? null : +(st.changePct - target).toFixed(2) });
  }
  rows.sort((a, b) => SORTS[by](b) - SORTS[by](a));
  // The underlyings, each with its funds and where the leveraged money went today (bull against bear dollars).
  const unders = [];
  for (const [u, st] of under) {
    if (!st) continue;
    const fs = rows.filter(r => r.u === u).sort((a, b) => b.lev - a.lev);
    const bull = fs.filter(r => r.lev > 0).reduce((a, r) => a + r.dollarVol, 0), bear = fs.filter(r => r.lev < 0).reduce((a, r) => a + r.dollarVol, 0);
    unders.push({ symbol: u, name: L.UNDER_NAMES[u] || '', type: L.SINGLE_STOCKS.has(u) ? 'stock' : 'etf', ...st,
      funds: fs.map(r => ({ symbol: r.symbol, lev: r.lev, changePct: r.changePct, dollarVol: r.dollarVol, gap: r.gap })),
      levDollar: bull + bear, bullShare: bull + bear > 0 ? +(bull / (bull + bear)).toFixed(3) : null });
  }
  unders.sort((a, b) => SORTS[by](b) - SORTS[by](a));
  return { sort: by, at: Date.now(), rows, missing: L.LEV_ETFS.length - rows.length, unders, underMissing: L.UNDERLYINGS.length - unders.length,
    session: frac == null ? 'pre' : frac >= 1 ? 'closed' : 'open' };
}

export async function scanNow(userId, t = now(), deps = {}, account = 'paper') {
  const conf = await configFor(userId), n = nyTime(t), base = conf.cfg;
  let day = n.day, m = n.minutes;
  const fullToday = isTradingDay(day) && !halfDay(day);
  const open = fullToday && m >= base.t.premarket && m < base.t.flatten;
  if (!fullToday || m < base.t.premarket) { day = lastSession(day); m = base.t.flatten; }
  else m = Math.min(m, base.t.flatten);
  const today = day === n.day, cfg = sizedFor(withEvents(base, conf.autoEvents, addDays(day, -1), day), conf, account);
  const T = cfg.t, out = { day, today, open, m, nowM: n.minutes, account, scalePct: account === 'paper' ? 100 : conf.liveScalePct, capUsd: account === 'paper' ? 0 : conf.liveCapUsd,
    times: T, cands: [], pick: null, stage: m < T.select ? 'ranked' : 'scored' };
  const { pre, vix } = await preFor(day, m, cfg, deps, today);
  const f = L.dayFilter(day, cfg, vix); out.vix = vix; out.filter = f;
  if (!pre) { out.why = 'No pre-market data yet.'; return out; }
  const r = L.rankPremarket(pre, cfg); out.ranked = r.all.slice(0, 9);
  const daily = cfg.allocMode === 'daily'; out.daily = daily ? { allocPct: cfg.allocPct } : null;
  if (daily && f.skip) out.filter = { ...f, skip: false, mult: 0.5, reasons: [...f.reasons, 'Daily allocation: invests anyway, at half size'] };
  else if (f.skip) { out.why = f.reasons[0]; return out; }
  if (daily && !r.top.length) r.top = r.all.slice(0, cfg.topN);
  if (!r.top.length) { out.why = 'No index gapped with pre-market volume.'; return out; }
  const bk = brokerFor(userId, account, deps), acct = await bk.summary().catch(() => null);
  out.acct = acct ? { equity: +acct.equity, cash: +acct.cash } : null;
  const sizing = { equity: +acct?.equity || conf.startEquity, cash: acct ? cashFor(acct, conf, account) : conf.startEquity };
  const row = today ? await loadDay(userId, day) : null, S = row?.S;
  out.run = row ? { account: row.account, phase: S.phase, sel: S.sel?.etf || null, pos: S.pos ? { symbol: S.pos.symbol, qty: S.pos.qty, entry: S.pos.entry, stop: S.pos.stop } : null, pending: !!S.pending, halted: S.halted, entries: S.entries } : null;
  const dd = L.drawdownRule(sizing.equity, Math.max(+(await getSetting(userId, `levorb_peak_${account}`, 0)) || 0, sizing.equity), cfg);
  if (m < T.select) { out.cands = r.top.map(x => ({ ...x, why: `Scored at ${L.hhmm(T.select)}` })); out.why = `Scores come at ${L.hhmm(T.select)}, after the first 15 minutes.`; return out; }
  const o15 = await open15For(day, r.top.map(x => x.etf), cfg, deps), sel = L.selectEtf(r.top, o15, cfg);
  if (daily && !sel.pick) { const d = L.dailyPick(sel, r.top); sel.pick = d.pick; out.pickWhy = d.why; }
  out.pick = sel.pick?.etf || null; if (!sel.pick) out.why = sel.why;
  const fm = out.filter.mult;
  for (const c of sel.scored) {
    const row1 = { u: c.u, etf: c.etf, side: c.side, gapPct: c.gapPct, volRatio: c.volRatio, rvol15: c.rvol15, agree: c.agree, score: c.score, scoreWhy: c.why, best: c.etf === out.pick };
    out.cands.push(row1);
    if (!(c.score > 0) && !(daily && row1.best)) { row1.why = c.why || 'Score 0'; continue; }
    const bars = (await min1For(c.etf, day, m, cfg, deps)).filter(b => b.m < m), or = L.openingRange(bars, cfg);
    if (!or) { row1.why = 'No opening bars yet'; continue; }
    const b5s = L.fiveMin(bars, T.open, m), b5 = b5s.at(-1), vwap = L.vwapAt(bars, T.open, m);
    row1.or = or; row1.last = bars.at(-1)?.c ?? null; row1.vwap = vwap;
    if (daily) {
      // Daily allocation: only the pick is bought, once a day, at the latest price after the opening range.
      const entry = row1.last, stop = L.dailyStop(entry, or, cfg), shares = L.allocShares({ ...sizing, startEquity: sizing.equity }, entry, cfg, fm * dd.mult);
      row1.plan = { entry, limit: +(entry * (1 + cfg.limitSlipPct / 100)).toFixed(2), stop: +stop.toFixed(2), shares, riskUsd: +(shares * (entry - stop)).toFixed(2), costUsd: +(shares * entry).toFixed(2), mult: fm * dd.mult, alloc: true };
      const no = !today || !open ? 'The market is not in the trading window now' : m < T.entryStart ? `Entries start at ${L.hhmm(T.entryStart)}`
        : m > T.entryEnd ? `The daily allocation buys by ${L.hhmm(T.entryEnd)}` : !row1.best ? `The daily allocation buys only today's pick (${out.pick})`
        : !(shares > 0) ? 'The size comes to 0 shares' : row && row.account !== account ? `Today already runs on ${row.account === 'paper' ? 'the paper account' : row.account}`
        : S?.pos || S?.pending ? 'Already in a trade today' : S?.halted && S.halted !== 'Turned off' ? `Stopped for today: ${S.halted}` : (S?.entries || 0) > 0 ? "Today's allocation is already bought" : null;
      row1.canBuy = !no; if (no) row1.why = no;
      continue;
    }
    if (!b5 || b5.m + 5 <= T.entryStart) { row1.why = 'Waiting for the first 5-minute bar after the pick'; continue; }
    const sig = L.entrySignal(b5, b5s.slice(0, -1), or, L.vwapAt(bars, T.open, b5.m + 5), cfg);
    const entry = b5.c, stop = L.stopFor(entry, or, cfg);
    row1.bar = { m: b5.m, c: b5.c, v: b5.v, avgV: sig.avgVol }; row1.checks = sig.checks; row1.signal = sig.ok;
    if (stop != null) {
      const shares = L.sharesFor(sizing, entry, stop, cfg, fm * dd.mult);
      row1.plan = { entry, limit: +(entry * (1 + cfg.limitSlipPct / 100)).toFixed(2), stop: +stop.toFixed(2), shares, riskUsd: +(shares * (entry - stop)).toFixed(2), costUsd: +(shares * entry).toFixed(2), mult: fm * dd.mult };
    }
    // Whether the Buy button may place it now, and why not.
    const no = !today || !open ? 'The market is not in the trading window now' : m < T.entryStart ? `Entries start at ${L.hhmm(T.entryStart)}`
      : m > T.noNewAfter ? `No new entries after ${L.hhmm(T.noNewAfter)}` : !sig.ok ? `No signal on the ${L.hhmm(b5.m)} bar: ${[!sig.checks.aboveOr && 'not above the range high', !sig.checks.volume && 'volume too low', !sig.checks.aboveVwap && 'below VWAP'].filter(Boolean).join(', ')}`
      : stop == null ? 'No valid stop below the price' : !(row1.plan?.shares > 0) ? 'The size comes to 0 shares' : row && row.account !== account ? `Today already runs on ${row.account === 'paper' ? 'the paper account' : row.account}`
      : S?.pos || S?.pending ? 'Already in a trade today' : S?.halted && S.halted !== 'Turned off' ? `Stopped for today: ${S.halted}` : (S?.entries || 0) > cfg.maxReentries ? 'No entries left today' : null;
    row1.canBuy = !no; if (no) row1.why = no;
  }
  return out;
}

// The Buy button: the scan runs again here, so the signal, price, stop and size never come from the page. The
// order goes through the same path as the run's (a marketable limit, the stop at the broker after the fill),
// and the runner then manages it to the exit and the 15:00 flatten, even with the daily run turned off.
export async function buyNow(user, b = {}, deps = {}) {
  const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
  const etf = String(b.etf || '').toUpperCase(), account = String(b.account || 'paper'), real = account !== 'paper';
  if (real) {
    if (!/^alpaca/.test(account)) throw bad('Real-money buys here use an Alpaca account (the stop sits at the broker).');
    if (!legalGate('liveStrategies')) throw bad('Real-money strategies are turned off for the site. The site owner turns them on in Admin.', 409);
    const accts = deps.accounts || await (await import('../ext/routes.js')).accountsFor(user.id);
    if (!accts.some(a => a.id === account && a.connected)) throw bad('That account is not connected.');
    if (b.understood !== true) throw bad('Confirm that you understand this trades a 3x leveraged ETF with real money and can lose it.');
    if (!await confirmsIdentity(user, b)) throw bad('Enter your password to trade real money.', 401);
  }
  const t = deps.t || now(), snap = await scanNow(user.id, t, deps, account), c = snap.cands.find(x => x.etf === etf);
  if (!c) throw bad(`${etf || 'That fund'} is not a candidate today.`, 409);
  if (!c.canBuy) throw bad(c.why || 'No buy signal right now.', 409);
  const { day } = snap, m = snap.nowM, conf = await configFor(user.id), cfg = sizedFor(withEvents(conf.cfg, conf.autoEvents, addDays(day, -1), day), conf, account);
  const row = (await loadDay(user.id, day)) || { account, S: L.newDay(day), O: {} }, { O } = row, S = row.S;
  if (row.account !== account) throw bad(`Today already runs on ${row.account}.`, 409);
  if (!S.sel || S.sel.etf !== etf) { if (S.sel) say(S, m, 'select', `Buy button: switched from ${S.sel.etf} to ${etf}`); S.sel = { etf, u: c.u, gapPct: c.gapPct, rvol15: c.rvol15, score: c.score }; }
  S.mult = c.plan.mult; S.or = c.or; S.phase = 'selected'; if (c.bar) S.last5 = c.bar.m; // so the engine manages it (breakeven, scale-out, trail) S.last5 = c.bar.m;
  const p = c.plan, ref = `${day}-${etf}-${S.entries + 1}-button`;
  S.pending = { symbol: etf, qty: p.shares, limit: p.limit, stop: p.stop, at: m, ref, signal: p.entry };
  say(S, m, 'entry', `Buy button: buy ${p.shares} ${etf} limit ${p.limit} (signal ${p.entry.toFixed(2)}, stop ${p.stop.toFixed(2)})`);
  const bk = brokerFor(user.id, account, deps), ctx = real ? { canEnter: canEnterLive(user, O, day) } : {};
  if (O.startEquity == null && snap.acct) O.startEquity = snap.acct.equity;
  await execute(user.id, account, [{ type: 'buy', symbol: etf, qty: p.shares, limit: p.limit, stop: p.stop, ref, reason: 'Buy button' }], S, O, bk, m, cfg, ctx, deps);
  if (!S.pending && !S.pos) { await saveDay(user.id, day, account, S, O); throw bad(S.log.at(-1)?.msg || 'The order was not placed.', 409); }
  // A marketable limit usually fills at once: book it and put the stop at the broker now, not next minute.
  Object.assign(S, await reconcile(S, O, bk, m, cfg, ctx));
  if (S.pos) await protect(S, O, bk, m).catch(e => say(S, m, 'error', `Protective stop failed: ${e.message}`));
  await saveDay(user.id, day, account, S, O);
  if (S.pos) await alert(user.id, `bought ${S.pos.qty} ${etf} at ${S.pos.entry.toFixed(2)}, stop ${S.pos.stop.toFixed(2)} (Buy button)`, deps);
  return { ok: true, account, etf, shares: p.shares, limit: p.limit, stop: p.stop, filled: !!S.pos, price: S.pos?.entry ?? null };
}

// What the Live tab shows: the gate, the accounts, credits, the size, the account's money and both records.
export async function liveStatus(user, deps = {}) {
  const conf = await configFor(user.id), c = conf.cfg, { day } = nyTime(deps.t || now());
  const accounts = deps.accounts || (await (await import('../ext/routes.js')).accountsFor(user.id)).filter(a => /^alpaca/.test(a.id) && a.connected).map(a => ({ id: a.id, name: a.name, live: !!a.live }));
  const pickAcc = accounts.find(a => a.id === c.account)?.id || accounts[0]?.id || null;
  const acct = pickAcc ? await brokerFor(user.id, pickAcc, deps).summary().catch(() => null) : null;
  const rows = await all('SELECT account, r, pnl, day FROM levorb_journal WHERE user_id = ? AND r IS NOT NULL ORDER BY id', user.id);
  const rec = which => L.stats(rows.filter(x => (which === 'paper') === (x.account === 'paper')).map(x => ({ day: x.day, R: x.r, pnl: x.pnl })), conf.startEquity);
  const credits = await creditBalance(user).catch(() => ({ total: 0 })), row = await loadDay(user.id, day);
  return { on: c.mode === 'live' && c.liveConfirmed, account: c.account, gate: legalGate('liveStrategies'), accounts, pick: pickAcc,
    acct: acct ? { equity: +acct.equity, cash: +acct.cash } : null, cost: liveCost(), credits: credits.total, paidToday: row?.O?.paidDay === day,
    scalePct: conf.liveScalePct, scales: LIVE_SCALES, capUsd: conf.liveCapUsd, riskPct: c.riskPct, ddDisablePct: c.ddDisablePct,
    today: row ? { account: row.account, phase: row.S.phase, halted: row.S.halted, pos: row.S.pos ? { symbol: row.S.pos.symbol, qty: row.S.pos.qty, entry: row.S.pos.entry, stop: row.S.pos.stop } : null, trades: row.S.trades.length } : null,
    record: { paper: { ...rec('paper'), curve: undefined }, live: { ...rec('live'), curve: undefined } } };
}

// The kill switch: cancel every order, flatten, turn the strategy off (and live back to paper).
export async function kill(userId, deps = {}) {
  const { day, minutes: m } = nyTime(deps.t || now()), row = await loadDay(userId, day), conf = await configFor(userId);
  await patchConfig(userId, { enabled: false, mode: 'paper', liveConfirmed: false });
  if (!row) return { ok: true, flat: true };
  const { account } = row, { O } = row; let { S } = row;
  const bk = brokerFor(userId, account, deps), ctx = {};
  S = await reconcile(S, O, bk, m, conf.cfg, ctx);
  await cancelAll(O, bk); if (O.stop) O.stop.done = true;
  S.pending = null; S.halted = 'Kill switch'; S.phase = 'done';
  say(S, m, 'kill', 'Kill switch: every order cancelled, position closed, strategy off');
  const before = S.trades.length;
  if (S.pos) await marketOut(S, O, bk, m, conf.cfg, 'flatten', ctx);
  for (const tr of S.trades.slice(before)) await recordTrade(userId, account, S, tr, O.startEquity);
  await saveDay(userId, day, account, S, O);
  await alert(userId, 'kill switch used: orders cancelled, position closed, strategy off.', deps);
  return { ok: true, flat: !S.pos };
}

// ---------- the backtest ----------
// Builds the days for core.backtest: the pre-market and opening data from 15-minute bars, the prior closes,
// the VIX, and the 1-minute bars of the ETF the rules select that day (fetched once and kept in levorb_cache).
async function cacheGet(k) { const r = await one('SELECT v FROM levorb_cache WHERE k = ?', k); return r ? JSON.parse(r.v) : undefined; }
async function cacheSet(k, v) { await run('INSERT INTO levorb_cache (k, v, at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at', k, JSON.stringify(v), now()); }
const months = (from, to) => { const out = []; for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(m + '-28', 5).slice(0, 7)) out.push(m); return out; };

export async function buildDays(cfg, { from, to, deps = {}, progress = () => {} } = {}) {
  const D = await dataApi(deps), us = cfg.universe.map(p => p.u), etfs = [...new Set(cfg.universe.flatMap(p => [p.bull, p.bear]))];
  const warm = addDays(from, -Math.ceil(cfg.avgDays * 1.6) - 7), curMonth = nyTime(now()).day.slice(0, 7), sum = {};
  const ms = months(warm, to);
  for (let i = 0; i < ms.length; i++) {
    const mo = ms[i], key = `s15:${cfg.t.open}:${cfg.t.premarket}:${[...us, ...etfs].join(',')}:${mo}`;
    let part = mo < curMonth ? await cacheGet(key) : undefined;
    if (!part) {
      const start = iso(nyAt(mo + '-01', 0)), end = iso(nyAt(addDays(addDays(mo + '-28', 5).slice(0, 7) + '-01', 0), 0));
      const [a, b] = await Promise.all([D.bars(us, { timeframe: '15Min', start, end, limit: 10000 }), D.bars(etfs, { timeframe: '15Min', start, end, limit: 10000 })]);
      const raw = summarize15({ ...a, ...b }, cfg);
      part = Object.fromEntries(Object.entries(raw).map(([d, x]) => [d, Object.fromEntries(Object.entries(x).map(([s, y]) => [s, us.includes(s) ? { vol: y.vol, last: y.last } : { vol: 0, last: null, o15: y.o15 }]))]));
      if (mo < curMonth) await cacheSet(key, part);
    }
    Object.assign(sum, part);
    progress({ step: 'Opening and pre-market data', done: i + 1, of: ms.length });
  }
  const closes = dailyCloses(await D.bars(us, { timeframe: '1Day', start: iso(nyAt(warm, 0)), end: iso(nyAt(addDays(to, 1), 0)), limit: 10000 }));
  const vix = await vixHistory(deps);
  const days = [];
  const trading = Object.keys(sum).sort().filter(d => d >= from && d <= to && isTradingDay(d) && !halfDay(d));
  const need = [];
  for (const day of trading) {
    const pre = preRows(day, sum, closes, cfg), f = L.dayFilter(day, cfg, vixBefore(vix, day));
    const r = f.skip ? { top: [] } : L.rankPremarket(pre, cfg), open15 = r.top.length ? open15Rows(day, sum, r.top.map(x => x.etf), cfg) : null;
    const pick = r.top.length ? L.selectEtf(r.top, open15, cfg).pick : null;
    const d = { day, pre, open15, vix: vixBefore(vix, day), bars: {} };
    if (pick) need.push([d, pick.etf]);
    days.push(d);
  }
  // The 1-minute bars of each day's selected ETF, 9:30 to 15:06.
  let done = 0;
  const one1 = async ([d, sym]) => {
    const k = `m1:${sym}:${d.day}`; let b = await cacheGet(k);
    if (!b) { const raw = (await D.bars([sym], { timeframe: '1Min', start: iso(nyAt(d.day, cfg.t.open)), end: iso(nyAt(d.day, cfg.t.verifyFlat + 1)), limit: 10000 }))[sym]; b = compact(raw).map(x => [x.m, x.o, x.h, x.l, x.c, x.v, x.vw]); if (b.length && d.day < nyTime(now()).day) await cacheSet(k, b); }
    d.bars[sym] = b.map(([m, o, h, l, c, v, vw]) => ({ m, o, h, l, c, v, vw }));
    progress({ step: '1-minute bars of the selected ETFs', done: ++done, of: need.length });
  };
  for (let i = 0; i < need.length; i += 4) await Promise.all(need.slice(i, i + 4).map(one1));
  return days;
}

const jobs = new Map();
export async function startBacktest(userId, b = {}, deps = {}) {
  if (jobs.get(userId)?.running) throw Object.assign(new Error('A backtest is already running.'), { status: 409 });
  const conf = await configFor(userId), years = Math.min(5, Math.max(2, Math.round(+b.years || 2)));
  const to = addDays(nyTime(now()).day, -1), from = addDays(to, -Math.round(years * 365.25));
  const cfg = withEvents(L.cleanConfig({ ...conf.cfg, ...(b.config || {}) }), conf.autoEvents, from, to);
  const startEquity = Math.min(1e8, Math.max(1000, +b.startEquity || conf.startEquity));
  const job = { running: true, at: Date.now(), years, progress: { step: 'Starting', done: 0, of: 1 } };
  jobs.set(userId, job);
  const work = (async () => {
    try {
      const days = await buildDays(cfg, { from, to, deps, progress: p => { job.progress = p; } });
      if (!days.length) throw new Error('No market data for the period. Connect market data (Alpaca) and try again.');
      job.progress = { step: 'Running the rules', done: 0, of: 1 };
      const { cpu } = await import('../core/cpu.js');
      const out = deps.data ? L.backtest(days, cfg, { startEquity }) : await cpu('levorb', 'backtest', [days, cfg, { startEquity }]);
      const res = { at: Date.now(), from, to, years, startEquity, vixDays: days.filter(d => d.vix != null).length, ...out };
      delete res.config;
      await setSetting(userId, 'levorb_bt', res);
      job.result = true;
    } catch (e) { job.error = e.message; }
    job.running = false;
  })();
  if (deps.wait) await work;
  return { started: true };
}

// ---------- routes ----------
export const levorbRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again in a moment.' }));
  const limit = (name, max, ms) => (req, res, next) => (rateLimit(`levorb-${name}:${req.user.id}`, max, ms) ? next() : res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' }));
  const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
  r.get('/', wrap(async (req, res) => {
    const { day } = nyTime(), conf = await configFor(req.user.id), row = await loadDay(req.user.id, day);
    const journal = await all('SELECT day, account, etf, rvol15, score, entry, stop, exit, exit_reason, r, pnl, shares, why, start_equity FROM levorb_journal WHERE user_id = ? ORDER BY id DESC LIMIT 250', req.user.id);
    const trades = journal.filter(j => j.r != null).map(j => ({ day: j.day, symbol: j.etf, R: j.r, pnl: j.pnl })).reverse();
    res.json({ config: conf.cfg, autoEvents: conf.autoEvents, startEquity: conf.startEquity, defaults: L.CONFIG, eventTypes: L.EVENT_TYPES, note: L.NOTE, riskNote: RISK_NOTE,
      today: { day, halfDay: halfDay(day), tradingDay: isTradingDay(day), account: row?.account || null, state: row ? { phase: row.S.phase, cands: row.S.cands, scored: row.S.scored || null, sel: row.S.sel, or: row.S.or, mult: row.S.mult, pos: row.S.pos, pending: row.S.pending, trades: row.S.trades, halted: row.S.halted, log: row.S.log.slice(-120) } : null },
      live: { mode: conf.cfg.mode, confirmed: conf.cfg.liveConfirmed, account: conf.cfg.account, gate: legalGate('liveStrategies'), cost: liveCost(), scalePct: conf.liveScalePct, capUsd: conf.liveCapUsd },
      journal, stats: L.stats(trades, conf.startEquity), compound: await compoundFor(req.user.id) });
  }));
  r.put('/config', limit('save', 60, 60e3), wrap(async (req, res) => {
    const before = await configFor(req.user.id), out = await saveConfig(req.user.id, req.body?.config || {});
    if (before.cfg.enabled !== out.cfg.enabled) await audit(req.user.id, 'levorb.enabled', { on: out.cfg.enabled }, req.ip).catch(() => {});
    res.json({ config: out.cfg, autoEvents: out.autoEvents, startEquity: out.startEquity });
  }));
  // Every leveraged and inverse fund (LEV_ETFS) with today's price, change and volume, sorted.
  r.get('/all', limit('scanall', 30, 60e3), wrap(async (req, res) => res.json(await allLeveraged(String(req.query.sort || 'volume')))));
  r.get('/scan', limit('scan', 30, 60e3), wrap(async (req, res) => {
    const account = String(req.query.account || 'paper');
    if (account !== 'paper' && !/^alpaca/.test(account)) throw bad('Pick the paper account or an Alpaca account.');
    res.json(await scanNow(req.user.id, now(), {}, account));
  }));
  r.post('/buy', stepUpGuard, limit('buy', 10, 60e3), wrap(async (req, res) => {
    const out = await buyNow(req.user, req.body || {});
    if (out.account !== 'paper') await audit(req.user.id, 'levorb.buy', { etf: out.etf, account: out.account, shares: out.shares }, req.ip).catch(() => {});
    res.json(out);
  }));
  r.get('/live', wrap(async (req, res) => res.json(await liveStatus(req.user))));
  r.post('/live/on', stepUpGuard, limit('live', 6, 60e3), wrap(async (req, res) => {
    const b = req.body || {}, account = String(b.account || '');
    const scalePct = b.scalePct == null ? 25 : +b.scalePct, capUsd = Math.max(0, +b.capUsd || 0);
    if (!LIVE_SCALES.includes(scalePct)) throw bad('Pick a size.');
    if (!legalGate('liveStrategies')) throw bad('Real-money strategies are turned off for the site. The site owner turns them on in Admin.', 409);
    const accts = await (await import('../ext/routes.js')).accountsFor(req.user.id);
    if (!/^alpaca/.test(account) || !accts.some(a => a.id === account && a.connected)) throw bad('Pick a connected Alpaca account (the strategy needs a stop order at the broker).');
    const credits = await creditBalance(req.user);
    if (credits.total < liveCost()) throw bad(`You need ${liveCost()} credits for a live trading day; you have ${credits.total}.`, 402);
    if (b.understood !== true) throw bad('Confirm that you understand this trades leveraged ETFs with real money and can lose it.');
    if (!await confirmsIdentity(req.user, b)) throw bad('Enter your password to turn on real money.', 401);
    await patchConfig(req.user.id, { mode: 'live', liveConfirmed: true, account, liveScalePct: scalePct, liveCapUsd: Math.min(1e7, capUsd) });
    await audit(req.user.id, 'levorb.live', { on: true, account, scalePct, capUsd }, req.ip).catch(() => {});
    res.json({ ok: true, note: 'Live starts with the next trading day that has not begun yet.' });
  }));
  r.post('/live/off', limit('live', 6, 60e3), wrap(async (req, res) => {
    await patchConfig(req.user.id, { mode: 'paper', liveConfirmed: false });
    await audit(req.user.id, 'levorb.live', { on: false }, req.ip).catch(() => {});
    res.json({ ok: true });
  }));
  r.post('/kill', limit('kill', 6, 60e3), wrap(async (req, res) => {
    const out = await kill(req.user.id);
    await audit(req.user.id, 'levorb.kill', out, req.ip).catch(() => {});
    res.json(out);
  }));
  r.post('/backtest', limit('bt', 3, 60e3), wrap(async (req, res) => res.json(await startBacktest(req.user.id, req.body || {}))));
  r.get('/backtest', wrap(async (req, res) => {
    const job = jobs.get(req.user.id) || null, last = await getSetting(req.user.id, 'levorb_bt', null);
    res.json({ running: !!job?.running, progress: job?.running ? job.progress : null, error: job && !job.running ? job.error || null : null, result: last });
  }));
  return r;
})();
