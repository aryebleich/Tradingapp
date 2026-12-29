// Momentum Breakout on the server (MB-01 to MB-05): the member's settings, the daily scan, the study
// (backtest, walk-forward, fakeout filters, criteria) in the CPU pool, and the runner. The runner trades
// the paper account, and (MB-10) the member's own brokerage account once live is turned on: behind the
// Admin legal gate "Strategies trading real money", the password and a confirm. A day that opens new live
// trades costs credits; exits always run. Every signal, order, veto and exit goes to the member's journal.
import { pausedFor } from './pausedays.js';
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit, confirmsIdentity } from '../core/auth.js';
import { stepUpGuard } from '../core/security.js';
import { legalGate } from '../core/legal-gates.js';
import { config as creditConfig, balance as creditBalance, trySpend } from '../billing/credits.js';
import { getSetting, setSetting } from '../core/settings.js';
import { cpu } from '../core/cpu.js';
import * as B from '../../public/breakout-core.js';

export const SOURCE = 'breakout';
const DAY = 864e5;

export async function settingsFor(userId) {
  const raw = await getSetting(userId, 'breakout', null);
  return { settings: B.cleanSettings(raw?.settings || {}), lock: raw?.lock || null };
}
// Settings for one scan or study: the saved ones with the page's changes, but while the paper run is on the
// locked criteria always win (FIX-MB06B: a study sent with looser criteria used to report a pass).
export async function settingsWith(userId, changes) {
  const { settings, lock } = await settingsFor(userId), s = B.cleanSettings({ ...settings, ...(changes && typeof changes === 'object' ? changes : {}) });
  if (lock?.criteria) for (const [k, v] of Object.entries(lock.criteria)) if (k in s) s[k] = v;
  return s;
}
// The criteria are locked while the paper run is on, so they cannot be loosened after seeing results.
export async function saveSettings(userId, input) {
  const cur = await settingsFor(userId);
  let s = B.cleanSettings(input || {}), lock = cur.lock;
  if (lock && s.paperOn) for (const f of B.FIELDS.filter(f => f.group === 'criteria' || f.k === 'minTrades')) s[f.k] = lock.criteria[f.k];
  if (s.paperOn && !lock) lock = { since: new Date().toISOString().slice(0, 10), criteria: Object.fromEntries(B.FIELDS.filter(f => f.group === 'criteria' || f.k === 'minTrades').map(f => [f.k, s[f.k]])) };
  if (!s.paperOn && lock) lock = null;
  await setSetting(userId, 'breakout', { settings: s, lock });
  return { settings: s, lock };
}

// Daily bars with high, low and volume for the universe and SPY. Symbols without full bars are listed.
export async function loadData(userId, s, { maxSymbols = 100 } = {}) {
  const { ohlcv } = await import('../market/stock.js');
  const days = Math.round(s.years * 365 + 420), syms = B.universeOf(s).slice(0, maxSymbols);
  const data = {}, missing = [];
  for (let i = 0; i < syms.length; i += 6) {
    await Promise.all(syms.slice(i, i + 6).map(async sym => {
      try { const r = await ohlcv(sym, userId, days); if (r.full && r.bars.length > 60) data[sym] = r.bars; else missing.push(sym); } catch { missing.push(sym); }
    }));
  }
  let index = null; try { const r = await ohlcv('SPY', userId, days); if (r.full) index = r.bars; } catch {}
  return { data, index, missing };
}

// Earnings dates and industries (MB-07), only when a setting uses them. Past dates: the SEC filings of
// earnings releases (8-K item 2.02), free and cached a day. Upcoming dates: the Finnhub calendar when its
// key is set; otherwise about 91 days after the last report, marked as an estimate. Never invented when
// a company has no reports: that symbol skips the earnings checks, and the scanner says so.
export const needsEvents = s => s.earningsDays > 0 || s.exitBeforeEarnings || (s.sectorMode !== 'off' && s.sectors.length > 0);
export async function loadEvents(syms, s, deps = {}) {
  if (!needsEvents(s) || !syms.length) return null;
  const ciks = await (deps.ciks || (() => import('../market/fundamentals.js').then(m => m.tickerCiks())))().catch(() => ({}));
  const subs = deps.submissions || (async cik => (await import('../market/institutions.js')).companySubmissions(cik));
  const earnings = {}, industry = {}, estimated = [];
  for (let i = 0; i < syms.length; i += 8) {
    await Promise.all(syms.slice(i, i + 8).map(async sym => {
      const hit = ciks[sym.replace('.', '-')] || ciks[sym]; if (!hit) return;
      try {
        const sub = await subs(String(hit.cik).padStart(10, '0'));
        if (sub?.sicDescription) industry[sym] = sub.sicDescription;
        const d = [...new Set((sub?.filings?.recent?.filingDate || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort();
        if (d.length) earnings[sym] = d;
      } catch {}
    }));
  }
  let source = 'SEC earnings releases (past)';
  const today = (deps.today || new Date().toISOString().slice(0, 10)), until = B.addDays(today, 120);
  let upcoming = null;
  try {
    const ev = deps.events || await import('../market/events.js');
    if (ev.eventsEnabled()) { upcoming = await ev.earningsCalendar(today, until, syms); source += ' and the Finnhub calendar (upcoming)'; }
  } catch {}
  for (const sym of Object.keys(earnings)) {
    const ahead = (upcoming || []).filter(e => e.symbol === sym).map(e => e.date);
    if (ahead.length) earnings[sym] = [...new Set([...earnings[sym], ...ahead])].sort();
    else if (earnings[sym].at(-1) < today) {
      // No announced date: estimate the next one a quarter after the last report (and the one after, if that has passed).
      let next = B.addDays(earnings[sym].at(-1), 91); while (next < today) next = B.addDays(next, 91);
      earnings[sym] = [...earnings[sym], next]; estimated.push(sym);
    }
  }
  if (!upcoming) source += ', the next date estimated where none is announced';
  return { earnings, industry, estimated, source, without: syms.filter(x => !earnings[x]).length };
}
// The universe after the industry filter (industries are fixed per company, so no look-ahead).
const bySector = (data, events, s) => {
  if (!events || s.sectorMode === 'off' || !s.sectors.length) return { data, dropped: 0 };
  const out = {}; let dropped = 0;
  for (const [k, v] of Object.entries(data)) if (B.sectorOk(events.industry[k], s)) out[k] = v; else dropped++;
  return { data: out, dropped };
};
export async function marketData(userId, s, deps = {}) {
  const { data, index, missing } = await (deps.loadData || loadData)(userId, s);
  const events = await (deps.loadEvents || loadEvents)(Object.keys(data), s);
  const f = bySector(data, events, s);
  if (events) events.sectorDropped = f.dropped;
  return { data: f.data, index, missing, events };
}

export async function journal(userId, kind, symbol, detail) {
  await run('INSERT INTO breakout_journal (user_id, at, kind, symbol, detail) VALUES (?,?,?,?,?)', userId, now(), kind, symbol || null, detail ? JSON.stringify(detail) : null);
}

// The paper record: open and closed trades and their statistics (for the drift check).
export async function paperRecord(userId, account = 'paper') {
  const rows = await all(`SELECT * FROM breakout_trades WHERE user_id = ? AND account ${account === 'paper' ? "= 'paper'" : "<> 'paper'"} ORDER BY id DESC LIMIT 500`, userId);
  const closed = rows.filter(r => r.status === 'closed'), R = closed.map(r => r.r || 0);
  return {
    open: rows.filter(r => r.status === 'open'), closed: closed.slice(0, 100),
    stats: { trades: closed.length, expectancyR: closed.length ? +(R.reduce((a, b) => a + b, 0) / closed.length).toFixed(3) : 0, winRate: closed.length ? +(closed.filter(r => r.r > 0).length / closed.length * 100).toFixed(1) : 0, pnl: +closed.reduce((a, r) => a + (r.pnl || 0), 0).toFixed(2) },
  };
}

// One run on an account: manage the open trades on the latest bar, then enter today's breakouts that the
// risk module allows. deps (tests): { loadData, placeOrder, summary, today }. opts (live): { scale, canEnter }:
// scale shrinks the risk per trade; canEnter() is asked once before the first new entry and can hold them all.
export const runPaper = (userId, deps = {}) => runAccount(userId, 'paper', deps);
export async function runAccount(userId, account, deps = {}, opts = {}) {
  const { settings: saved } = await settingsFor(userId);
  const s = opts.scale ? { ...saved, riskPct: +(saved.riskPct * opts.scale).toFixed(3) } : saved;
  const { placeOrder, accountSummary } = await import('./brokers.js');
  const place = deps.placeOrder || placeOrder, summary = deps.summary || (() => accountSummary(userId, account));
  const tag = account === 'paper' ? {} : { account }, stops = stopsFor(account, deps);
  const { data, index, missing, events } = await marketData(userId, s, deps);
  const today = deps.today || new Date().toISOString().slice(0, 10);
  const out = { exits: [], entries: [], vetoes: [], missing };
  const Ps = Object.fromEntries(Object.entries(data).map(([k, b]) => [k, B.prepare(b)]));
  // 1. Exits: the same rules as the backtest (B.barExit, B.nextStop). On paper a stop order rests at the
  // broker after each entry, so a stop fills when the price gets there (or at the open after a gap), as the
  // backtest assumes; the 3:50 pm run then only sells on a close-based rule. Without a stop order (a real
  // account, or a stop order that was cancelled) the stop is checked on the day's bar and sold at the run.
  for (const t of await all("SELECT * FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", userId, account)) {
    try { await manage(userId, account, t, Ps[t.symbol], s, { place, stops, today, events, tag, out }); }
    catch (e) { await journal(userId, 'error', t.symbol, { step: 'exit', error: e.message, ...tag }); }
  }
  // 2. Entries: today's breakouts, ranked, through the risk module.
  const state = await riskState(userId, account, await summary(), today);
  const cands = B.scan(data, index, s, events?.earnings).filter(r => r.ok && r.day === today && !state.open.some(o => o.symbol === r.symbol));
  let allowed = null;
  for (const c of cands) {
    const { shares, stop, entry } = sized(c, s, state), no = B.veto({ symbol: c.symbol, shares, price: entry }, state, s);
    await journal(userId, 'signal', c.symbol, { level: +c.level.toFixed(2), close: c.close, relVol: +c.relVol.toFixed(2), strength: +c.strength.toFixed(2), checks: c.reasons });
    if (no.length) { await journal(userId, 'veto', c.symbol, { why: no, ...tag }); out.vetoes.push({ symbol: c.symbol, why: no }); continue; }
    // A day the member paused automation (PAUSE-01): exits above ran, nothing new is opened.
    const paused = await pausedFor(userId, { symbol: c.symbol }); if (paused) { await journal(userId, 'hold', c.symbol, { why: `Automation is paused today: ${paused.why}`, ...tag }); out.held = paused.why; continue; }
    // Live: asked once, before the first new entry (the gate, the day's credits). A quiet hold is not journaled.
    if (opts.canEnter && allowed === null) { allowed = await opts.canEnter(); if (!allowed.ok) { if (!allowed.quiet) await journal(userId, 'hold', null, { why: allowed.why, ...tag }); out.held = allowed.why; break; } }
    try { out.entries.push(await enter(userId, account, c, s, state, { place, stops, today, tag })); }
    catch (e) { await journal(userId, 'error', c.symbol, { step: 'entry', error: e.message, ...tag }); }
  }
  await journal(userId, 'run', null, { exits: out.exits.length, entries: out.entries.length, vetoes: out.vetoes.length, candidates: cands.length, missing: missing.length, ...tag });
  return out;
}

// The risk module's view of an account: equity, cash, open breakout trades, trades today, the day's and week's highs.
async function riskState(userId, account, acct, today) {
  const openRows = await all("SELECT symbol FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", userId, account);
  const dayStart = (await one('SELECT equity FROM equity_history WHERE user_id = ? AND account = ? AND day < ? ORDER BY day DESC LIMIT 1', userId, account, today))?.equity || acct.equity;
  const weekHigh = (await one('SELECT MAX(equity) AS m FROM equity_history WHERE user_id = ? AND account = ? AND day >= ?', userId, account, new Date(Date.parse(today) - 7 * DAY).toISOString().slice(0, 10)))?.m || acct.equity;
  const tradesToday = (await one('SELECT COUNT(*) AS n FROM breakout_trades WHERE user_id = ? AND account = ? AND entry_day = ?', userId, account, today))?.n || 0;
  return { equity: +acct.equity || 0, cash: +acct.cash || 0, open: openRows.map(r => ({ symbol: r.symbol })), tradesToday, dayStartEquity: dayStart, weekHighEquity: Math.max(weekHigh, acct.equity) };
}
// Entry at the signal close, the stop from the settings, the size from the risk per trade (as planFor shows it).
const sized = (c, s, state) => {
  const entry = c.close, stop = B.firstStop(entry, c.level, c.atr, s);
  return { entry, stop, shares: B.sizeOf({ equity: state.equity, cash: state.cash, entry, stop, avgVol: c.avgVol }, s) };
};
// One entry: the order (through placeOrder's guardrails), the trade the runner manages, the stop order, the journal.
// The stop comes from the fill price (as the backtest does); the highest close and high start at the signal bar.
async function enter(userId, account, c, s, state, { place, stops = null, today, tag = {}, by = 'run' }) {
  const { shares, entry } = sized(c, s, state);
  const r = await place(userId, account, { symbol: c.symbol, side: 'buy', qty: shares, expectedPrice: entry, byHand: by === 'scanner' }, SOURCE);
  const px = +(r?.price ?? entry), stop = B.firstStop(px, c.level, c.atr, s), risk = px - stop;
  const id = Number((await run('INSERT INTO breakout_trades (user_id, symbol, shares, orig_shares, entry, stop, init_stop, level, target, hh, hh_high, entry_day, status, opened_at, account) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    userId, c.symbol, shares, shares, px, stop, stop, c.level, s.targetR > 0 ? px + s.targetR * risk : null, c.close, c.high ?? c.close, today, 'open', now(), account)).lastInsertRowid);
  await journal(userId, 'order', c.symbol, { side: 'buy', shares, price: px, stop: +stop.toFixed(2), ...tag, ...(by === 'run' ? {} : { by }) });
  if (stops) await placeStop(userId, stops, { id, symbol: c.symbol }, shares, stop, tag);
  state.open.push({ symbol: c.symbol }); state.cash -= shares * px; state.tradesToday++;
  return { symbol: c.symbol, shares, price: px, stop: +stop.toFixed(2) };
}

// ---------- stop orders at the broker (FIX-11) ----------
// stops: { place(userId, symbol, qty, stop) -> order id, status(userId, id) -> { status, price }, cancel(userId, id) -> bool }.
// Paper uses resting paper stop orders (GTC). A real account has none yet: its stop is checked at the daily run.
// deps.stops (tests) replaces it; a run with an injected placeOrder and no deps.stops has none (same broker for both).
export const paperStops = {
  async place(userId, symbol, qty, stop) {
    const P = await import('./paperorders.js');
    return (await P.place(userId, { symbol, side: 'sell', qty, type: 'stop', stop_price: +stop.toFixed(2), time_in_force: 'gtc' })).id;
  },
  async status(userId, id) {
    const o = await one('SELECT status, fill_price FROM paper_orders WHERE id = ? AND user_id = ?', id, userId);
    return o ? { status: o.status, price: o.fill_price } : { status: 'gone' };
  },
  async cancel(userId, id) { return (await run("UPDATE paper_orders SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'open'", id, userId)).changes > 0; },
};
const stopsFor = (account, deps) => (deps.stops !== undefined ? deps.stops : account === 'paper' && !deps.placeOrder ? paperStops : null);
async function placeStop(userId, stops, t, qty, stop, tag) {
  try { const id = await stops.place(userId, t.symbol, qty, stop); await run('UPDATE breakout_trades SET stop_order = ? WHERE id = ?', id ?? null, t.id); return id; }
  catch (e) { await run('UPDATE breakout_trades SET stop_order = NULL WHERE id = ?', t.id); await journal(userId, 'error', t.symbol, { step: 'stop order', error: e.message, ...tag }); return null; }
}
// A filled stop's reason, from its fill price.
const stopWhy = (t, px) => (px < t.stop - 1e-9 ? 'gap below the stop' : t.stop > t.init_stop + 1e-9 ? 'trailing stop' : 'stop');
// Closes the trade: R over the whole trade (what part exits already took plus this sale).
async function finish(userId, t, px, qty, why, { today, tag, out, by }) {
  const risk = t.entry - t.init_stop, orig = t.orig_shares || t.shares, pnl = (t.realized || 0) + (px - t.entry) * qty, R = risk > 0 ? pnl / (risk * orig) : 0;
  await run("UPDATE breakout_trades SET status = 'closed', shares = ?, exit = ?, exit_day = ?, pnl = ?, r = ?, why = ?, stop_order = NULL WHERE id = ?", orig, px, today, +pnl.toFixed(2), +R.toFixed(3), why, t.id);
  await journal(userId, 'exit', t.symbol, { why, price: px, r: +R.toFixed(3), ...tag, ...(by ? { by } : {}) });
  out.exits.push({ symbol: t.symbol, why, r: +R.toFixed(3) });
}
// One open trade on the latest bar.
async function manage(userId, account, t, P, s, { place, stops, today, events, tag, out }) {
  let order = stops ? t.stop_order : null;
  // A stop order that filled closes the trade at its fill; one being filled right now waits for the next run.
  const filled = async () => {
    const st = await stops.status(userId, order);
    if (st.status === 'filled') { await finish(userId, t, +st.price, t.shares, stopWhy(t, +st.price), { today, tag, out, by: 'stop order' }); return true; }
    if (st.status === 'filling') return true;
    if (st.status !== 'open') order = null; // cancelled, expired or rejected: placed again below
    return false;
  };
  if (order && await filled()) return;
  if (!P) return;
  const i = P.bars.length - 1, b = P.bars[i];
  if (b.t <= t.entry_day) { if (stops && !order) await placeStop(userId, stops, t, t.shares, t.stop, tag); return; } // managed from the next bar
  const held = P.bars.filter(x => x.t > t.entry_day).length, risk = t.entry - t.init_stop;
  const p = { entry: t.entry, stop: order ? -Infinity : t.stop, initStop: t.init_stop, risk, level: t.level, target: t.target, held, scaled: !!t.scaled };
  const vs = P.v.slice(Math.max(0, i - 20), i), ctx = { avgVol: vs.length ? vs.reduce((a, x) => a + x, 0) / vs.length : null, earningsNext: s.exitBeforeEarnings ? B.earningsNext(events?.earnings?.[t.symbol], b.t) : null };
  const acts = B.barExit(p, b, s, ctx);
  // Before selling, the stop order comes off (so the shares are free); if it filled meanwhile, that is the exit.
  const unhook = async () => { if (!order) return false; if (await stops.cancel(userId, order)) { order = null; return false; } return filled(); };
  let left = t.shares, scaled = !!t.scaled;
  for (const x of acts) {
    if (x.part < 1) scaled = true;
    const qty = x.part >= 1 ? left : Math.floor(left * x.part); if (qty < 1) continue;
    if (await unhook()) return;
    const r = await place(userId, account, { symbol: t.symbol, side: 'sell', qty }, SOURCE);
    const px = +(r?.price ?? b.c);
    if (qty >= left) { await finish(userId, t, px, qty, x.why, { today, tag, out }); return; }
    left -= qty; t.realized = (t.realized || 0) + (px - t.entry) * qty;
    await journal(userId, 'exit', t.symbol, { why: x.why, price: px, shares: qty, left, part: true, ...tag });
  }
  const hh = Math.max(t.hh ?? t.entry, b.c), hhHigh = Math.max(t.hh_high ?? t.hh ?? t.entry, b.h);
  const stop = B.nextStop({ stop: t.stop }, s, { hh, hhHigh, atr: P.atr[i] || risk });
  await run('UPDATE breakout_trades SET shares = ?, realized = ?, scaled = ?, hh = ?, hh_high = ?, stop = ? WHERE id = ?', left, t.realized || 0, scaled ? 1 : 0, hh, hhHigh, stop, t.id);
  if (!stops) return;
  // The resting stop follows the trailing stop and the shares still held.
  if (order && (stop > t.stop + 1e-9 || left !== t.shares) && await unhook()) return;
  if (!order) { t.stop = stop; await placeStop(userId, stops, t, left, stop, tag); }
}
// The live size: a share of the paper risk per trade (25% unless the member picked another on the Live tab).
export const liveScaled = (s, live) => ({ ...s, riskPct: +(s.riskPct * (LIVE_SCALES.includes(live?.scalePct) ? live.scalePct : 25) / 100).toFixed(3) });

// ---------- live (MB-10) ----------
export const LIVE_SCALES = [10, 25, 50, 100];
// The settings that decide trades; a live run only opens trades with the exact settings that passed the test.
export const sigOf = s => JSON.stringify({ ...B.cleanSettings(s), paperOn: false });
export async function liveFor(userId) { const v = await getSetting(userId, 'breakout_live', null); return v && typeof v === 'object' ? v : { on: false }; }
const liveCost = () => creditConfig().costs.liveStrategy ?? 0;
// What has to be true to turn live on, each with a plain reason: the site's gate and credits for a day.
// The owner removed the paid-plan, connected-account, backtest and paper-trade requirements (2026-12-13);
// an account still has to be picked to trade on. deps (tests): { accounts }.
export async function liveChecks(user, deps = {}) {
  const [test, credits] = await Promise.all([getSetting(user.id, 'breakout_study', null), creditBalance(user)]);
  const accounts = deps.accounts || ((await (await import('../ext/routes.js')).accountsFor(user.id)).filter(a => a.connected && a.id !== 'paper').map(a => ({ id: a.id, name: a.name, live: !!a.live })));
  const cost = liveCost();
  const checks = [
    { k: 'gate', ok: legalGate('liveStrategies'), label: 'Live strategies are turned on for the site', note: 'The site owner turns this on in Admin.' },
    { k: 'credits', ok: credits.total >= cost, label: `Credits for a trading day (${cost})`, note: `You have ${credits.total}.` },
  ];
  return { checks, ready: checks.every(c => c.ok), accounts, cost, credits: credits.total, test: test ? { at: test.at, pass: test.pass } : null };
}
// Before the first new live entry of a run: the gate, then the day's credits (once a day).
export function liveGuard(user, live, today) {
  return async () => {
    if (!legalGate('liveStrategies')) return { ok: false, why: 'Live strategies are turned off for the site. Open trades keep their exits.' };
    return payLiveDay(user, live, today);
  };
}
// Credits for a day with new real-money trades, once a day (the run and the Buy button share it).
export async function payLiveDay(user, live, today) {
  if (live.paidDay === today) return { ok: true };
  if (!(await trySpend(user, 'liveStrategy', { memo: `Momentum breakout live, ${today}` }))) return { ok: false, why: `Not enough credits for today (${liveCost()}). No new trades; open trades keep their exits. Buy credits under Plans & billing.` };
  await setSetting(user.id, 'breakout_live', { ...(await liveFor(user.id)), paidDay: today }); live.paidDay = today;
  return { ok: true };
}
// The live run: exits on every open live trade, then new entries only through liveGuard.
export async function runLive(user, deps = {}, account = null) {
  const live = await liveFor(user.id), acc = account || live.account;
  if (!acc) return null;
  const today = deps.today || new Date().toISOString().slice(0, 10), auto = live.on && acc === live.account;
  const opts = { scale: (LIVE_SCALES.includes(live.scalePct) ? live.scalePct : 25) / 100, canEnter: auto ? liveGuard(user, live, today) : async () => ({ ok: false, quiet: !live.on && acc !== live.account, why: 'Live is off: open trades keep their exits, no new trades.' }) };
  return runAccount(user.id, acc, { ...deps, today }, opts);
}

// The scheduler: after 3:50 pm New York on a trading day, once, for each member with paper trading on,
// and once for each member with live on or live trades still open.
export async function runDaily(t, claimOnce) {
  const day = new Date(t).toISOString().slice(0, 10);
  const on = new Set((await all("SELECT user_id, v FROM user_settings WHERE k = 'breakout'")).filter(r => { try { return JSON.parse(r.v)?.settings?.paperOn; } catch { return false; } }).map(r => r.user_id));
  // Paper: the paper run, and the exits of paper trades bought from the scanner while the run is off.
  const paper = new Set([...on, ...(await all("SELECT DISTINCT user_id FROM breakout_trades WHERE account = 'paper' AND status = 'open'")).map(r => r.user_id)]);
  let n = 0;
  for (const id of paper) {
    if (!(await claimOnce(`breakout:${id}:${day}`))) continue;
    try { await runAccount(id, 'paper', {}, on.has(id) ? {} : { canEnter: async () => ({ ok: false, quiet: true, why: 'The paper run is off: only exits.' }) }); n++; } catch (e) { await journal(id, 'error', null, { step: 'daily run', error: e.message }).catch(() => {}); }
  }
  // Real money: each account with live on or live trades still open.
  const live = (await all("SELECT user_id, v FROM user_settings WHERE k = 'breakout_live'")).flatMap(r => { try { const v = JSON.parse(r.v); return v?.on && v.account ? [[r.user_id, v.account]] : []; } catch { return []; } });
  const pairs = new Map([...live, ...(await all("SELECT DISTINCT user_id, account FROM breakout_trades WHERE account <> 'paper' AND status = 'open'")).map(r => [r.user_id, r.account])].map(([u, a]) => [`${u}|${a}`, [u, a]]));
  for (const [id, acc] of pairs.values()) {
    if (!(await claimOnce(`breakout-live:${id}:${acc}:${day}`))) continue;
    try { const user = await one('SELECT * FROM users WHERE id = ?', id); if (user) { await runLive(user, {}, acc); n++; } } catch (e) { await journal(id, 'error', null, { step: 'live run', error: e.message, account: acc }).catch(() => {}); }
  }
  return n;
}

// Buy one signal from the scanner (MB-11). The scan runs again here for this symbol, so the price, stop and
// size never come from the page. Paper needs nothing more; a real account needs the Admin gate, a connected
// account, "I understand", the password and the day's credits. The trade is then managed like the run's own
// (stops, trailing, exits). deps (tests): { loadData, placeOrder, summary, accounts, today }.
export async function buySignal(user, b = {}, deps = {}) {
  const bad = (msg, status = 400, extra = {}) => Object.assign(new Error(msg), { status, ...extra });
  const symbol = String(b.symbol || '').trim().toUpperCase(), account = String(b.account || 'paper');
  const brokers = await import('./brokers.js');
  if (!brokers.validSymbol(symbol)) throw bad('Pick a symbol from the scan.');
  if (!brokers.ACCOUNT_IDS.includes(account)) throw bad('Pick an account.');
  const real = account !== 'paper', live = await liveFor(user.id);
  if (real) {
    if (!legalGate('liveStrategies')) throw bad('Real-money breakout trades are turned off for the site. The site owner turns them on in Admin.', 409);
    const accts = deps.accounts || (await (await import('../ext/routes.js')).accountsFor(user.id));
    if (!accts.some(a => a.id === account && a.connected)) throw bad('That account is not connected.');
    if (b.understood !== true) throw bad('Confirm that you understand this trades real money and can lose it.');
    if (!await confirmsIdentity(user, b)) throw bad('Enter your password to trade real money.', 401);
  }
  const { settings } = await settingsFor(user.id), s = real ? liveScaled(settings, live) : settings;
  const { data, index, events } = await marketData(user.id, s, deps);
  if (!data[symbol]) throw bad(`No daily bars for ${symbol} right now.`, 503);
  const rows = deps.loadData ? B.scan(data, index, s, events?.earnings) : await cpu('breakout', 'scan', [data, index, s, events?.earnings || null]);
  const latest = rows.reduce((m, x) => (x.day > m ? x.day : m), ''), c = rows.find(x => x.symbol === symbol);
  if (!c?.ok || c.day !== latest) throw bad(`${symbol} has no buy signal on the latest bar (${latest || '-'}). Scan again.`, 409);
  if (await one("SELECT id FROM breakout_trades WHERE user_id = ? AND account = ? AND symbol = ? AND status = 'open'", user.id, account, symbol)) throw bad(`A breakout trade in ${symbol} is already open on this account.`, 409);
  const acct = await (deps.summary ? deps.summary() : brokers.accountSummary(user.id, account));
  const state = await riskState(user.id, account, acct, c.day), { shares, entry } = sized(c, s, state), tag = real ? { account } : {};
  if (!shares) throw bad('The size comes to 0 shares with your risk settings and this account.', 409);
  const no = B.veto({ symbol, shares, price: entry }, state, s);
  if (no.length) { await journal(user.id, 'veto', symbol, { why: no, by: 'scanner', ...tag }); throw bad(`The risk module said no: ${no.join('; ')}`, 409, { vetoes: no }); }
  if (real) { const paid = await payLiveDay(user, live, deps.today || new Date().toISOString().slice(0, 10)); if (!paid.ok) throw bad(paid.why, 402, { credits: true }); }
  const trade = await enter(user.id, account, c, s, state, { place: deps.placeOrder || brokers.placeOrder, stops: stopsFor(account, deps), today: c.day, tag, by: 'scanner' });
  return { ok: true, trade, account };
}

// What the page shows about the dates: the source, the estimated ones and the industries of the rows shown.
const eventsSummary = (ev, rows) => (ev ? { source: ev.source, without: ev.without, sectorDropped: ev.sectorDropped || 0, estimated: ev.estimated.filter(x => rows.some(r => r.symbol === x)), industry: Object.fromEntries(rows.filter(r => ev.industry[r.symbol]).map(r => [r.symbol, ev.industry[r.symbol]])) } : null);

export const breakoutRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'The breakout study could not run. Try again in a moment.' }));
  const limit = (name, max, ms) => (req, res, next) => (rateLimit(`breakout-${name}:${req.user.id}`, max, ms) ? next() : res.status(429).json({ error: 'Too many runs. Wait a minute and try again.' }));
  r.get('/', wrap(async (req, res) => {
    const [{ settings, lock }, paper, log, live] = await Promise.all([settingsFor(req.user.id), paperRecord(req.user.id), all('SELECT at, kind, symbol, detail FROM breakout_journal WHERE user_id = ? ORDER BY id DESC LIMIT 80', req.user.id), liveFor(req.user.id)]);
    res.json({ settings, lock, paper, live: { on: !!live.on, account: live.account || null, scalePct: live.scalePct || 25, since: live.since || null }, journal: log.map(x => ({ ...x, detail: x.detail ? JSON.parse(x.detail) : null })), note: B.NOTE });
  }));
  r.put('/settings', limit('save', 60, 60e3), wrap(async (req, res) => {
    const before = await settingsFor(req.user.id), saved = await saveSettings(req.user.id, req.body?.settings || {});
    if (before.settings.paperOn !== saved.settings.paperOn) await audit(req.user.id, 'breakout.paper', { on: saved.settings.paperOn }, req.ip);
    res.json(saved);
  }));
  r.post('/scan', limit('scan', 12, 60e3), wrap(async (req, res) => {
    const s = await settingsWith(req.user.id, req.body?.settings);
    const { data, index, missing, events } = await marketData(req.user.id, s);
    if (!Object.keys(data).length) return res.status(503).json({ error: 'Daily bars with volume are not available right now. Connect market data (Alpaca) to scan.' });
    const rows = await cpu('breakout', 'scan', [data, index, s, events?.earnings || null]);
    // Suggestions (MB-09), each trade plan sized for the account picked (the paper account by default).
    const { ACCOUNT_IDS, accountSummary } = await import('./brokers.js');
    const account = ACCOUNT_IDS.includes(req.body?.account) ? req.body.account : 'paper';
    const acct = await accountSummary(req.user.id, account).catch(() => null);
    const sz = account === 'paper' ? s : liveScaled(s, await liveFor(req.user.id));
    const suggestions = { ...B.suggest(rows, sz, acct ? { equity: +acct.equity || 0, cash: +acct.cash || 0 } : null), account, scaled: sz !== s ? sz.riskPct : null };
    res.json({ day: rows[0]?.day || null, suggestions, rows: rows.slice(0, 60), count: rows.length, hits: rows.filter(x => x.ok).length, missing, index: !!index, events: eventsSummary(events, rows.slice(0, 60)) });
  }));
  r.post('/study', limit('study', 6, 60e3), wrap(async (req, res) => {
    const s = await settingsWith(req.user.id, req.body?.settings);
    const [{ data, index, missing, events }, paper] = await Promise.all([marketData(req.user.id, s), paperRecord(req.user.id)]);
    if (Object.keys(data).length < 3) return res.status(503).json({ error: 'Not enough daily bars with volume to test. Connect market data (Alpaca) and try again.' });
    const out = await cpu('breakout', 'study', [data, index, s, paper.stats.trades ? paper.stats : null, events?.earnings || null]);
    // Remembered for the live checks (MB-10): only what decides, and the settings it tested.
    await setSetting(req.user.id, 'breakout_study', { at: Date.now(), pass: !!out.criteria?.pass, sig: sigOf(s), expectancyR: out.walkForward?.stats?.expectancyR ?? null, trades: out.walkForward?.stats?.trades ?? 0 });
    res.json({ ...out, missing, index: !!index, events: eventsSummary(events, []) });
  }));
  r.post('/paper/run', limit('paper', 4, 60e3), wrap(async (req, res) => {
    const { settings } = await settingsFor(req.user.id);
    if (!settings.paperOn) return res.status(400).json({ error: 'Turn on paper trading in the settings first.' });
    res.json(await runPaper(req.user.id));
  }));
  // Buy one signal from the scanner (MB-11): the scan is run again on the server for this symbol, so the
  // price, stop and size never come from the page. Paper needs nothing more; a real account needs the gate,
  // the day's credits, "I understand" and the password. The trade is then managed like the run's own.
  r.post('/buy', stepUpGuard, limit('buy', 10, 60e3), wrap(async (req, res) => {
    const out = await buySignal(req.user, req.body || {});
    if (out.account !== 'paper') await audit(req.user.id, 'breakout.buy', { symbol: out.trade.symbol, account: out.account, shares: out.trade.shares }, req.ip).catch(() => {});
    res.json(out);
  }));
  // Live (MB-10).
  const bad = (msg, status = 400, extra = {}) => Object.assign(new Error(msg), { status, ...extra });
  r.get('/live', wrap(async (req, res) => {
    const [live, c, rec] = await Promise.all([liveFor(req.user.id), liveChecks(req.user), paperRecord(req.user.id, 'live')]);
    res.json({ live: { on: !!live.on, account: live.account || null, scalePct: live.scalePct || 25, since: live.since || null, paidDay: live.paidDay || null }, ...c, scales: LIVE_SCALES, record: rec });
  }));
  r.post('/live/on', stepUpGuard, limit('live', 6, 60e3), wrap(async (req, res) => {
    const b = req.body || {}, account = String(b.account || ''), scalePct = +b.scalePct;
    const c = await liveChecks(req.user), miss = c.checks.find(x => !x.ok);
    if (miss) throw bad(`Not yet: ${miss.label.charAt(0).toLowerCase() + miss.label.slice(1)}. ${miss.note}`.trim(), 409);
    if (!c.accounts.some(a => a.id === account)) throw bad('Pick a brokerage account to trade on (connect one under Accounts).');
    if (!LIVE_SCALES.includes(scalePct)) throw bad('Pick a size.');
    const cur = await liveFor(req.user.id);
    if (cur.account && cur.account !== account && (await one("SELECT COUNT(*) AS n FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", req.user.id, cur.account)).n) throw bad('Live trades are still open on the other account. Wait for them to close, or close them on Positions, before moving.', 409);
    if (b.understood !== true) throw bad('Confirm that you understand this trades real money and can lose it.');
    if (!await confirmsIdentity(req.user, b)) throw bad('Enter your password to turn on real money.', 401);
    const { settings } = await settingsFor(req.user.id);
    await setSetting(req.user.id, 'breakout_live', { on: true, account, scalePct, since: new Date().toISOString().slice(0, 10), sig: sigOf(settings), paidDay: cur.paidDay || null });
    await audit(req.user.id, 'breakout.live', { on: true, account, scalePct }, req.ip).catch(() => {});
    await journal(req.user.id, 'live', null, { on: true, account, scalePct });
    res.json({ ok: true });
  }));
  r.post('/live/off', limit('live', 6, 60e3), wrap(async (req, res) => {
    const cur = await liveFor(req.user.id);
    await setSetting(req.user.id, 'breakout_live', { ...cur, on: false });
    await audit(req.user.id, 'breakout.live', { on: false }, req.ip).catch(() => {});
    await journal(req.user.id, 'live', null, { on: false, account: cur.account || null });
    res.json({ ok: true });
  }));
  return r;
})();
