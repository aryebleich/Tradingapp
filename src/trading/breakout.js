// Momentum Breakout on the server (MB-01 to MB-05): the member's settings, the daily scan, the study
// (backtest, walk-forward, fakeout filters, criteria) in the CPU pool, and the runner. The runner trades
// the paper account, and (MB-10) the member's own brokerage account once live is turned on: behind the
// Admin legal gate "Strategies trading real money", the paid plan, a passing test of the same settings,
// 10 paper trades, the password and a confirm. A day that opens new live trades costs credits; exits
// always run. Every signal, order, veto and exit goes to the member's journal.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit, confirmsIdentity } from '../core/auth.js';
import { stepUpGuard } from '../core/security.js';
import { legalGate } from '../core/legal-gates.js';
import { isPaid } from './fees.js';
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
  const tag = account === 'paper' ? {} : { account };
  const { data, index, missing, events } = await marketData(userId, s, deps);
  const today = deps.today || new Date().toISOString().slice(0, 10);
  const out = { exits: [], entries: [], vetoes: [], missing };
  const Ps = Object.fromEntries(Object.entries(data).map(([k, b]) => [k, B.prepare(b)]));
  // 1. Exits on the latest bar.
  for (const t of await all("SELECT * FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", userId, account)) {
    const P = Ps[t.symbol]; if (!P) continue;
    const i = P.bars.length - 1, b = P.bars[i], held = P.bars.filter(x => x.t > t.entry_day).length, risk = t.entry - t.init_stop;
    let why = null;
    if (b.l <= t.stop) why = t.stop > t.init_stop + 1e-9 ? 'trailing stop' : 'stop';
    else if (t.target && b.h >= t.target) why = 'profit target';
    else if (s.exitBelowLevel && b.c < t.level && held > 1) why = 'closed back below the level';
    else if (s.timeStopBars > 0 && held >= s.timeStopBars && b.c < t.entry + 0.5 * risk) why = 'time stop';
    else if (s.exitBeforeEarnings && B.earningsNext(events?.earnings?.[t.symbol], b.t)) why = 'sold before earnings';
    if (!why) {
      const hh = Math.max(t.hh || t.entry, b.c), a = P.atr[i] || risk;
      const trail = s.trail === 'atr' ? hh - s.trailAtr * a : s.trail === 'pct' ? hh * (1 - s.trailPct / 100) : s.trail === 'chandelier' ? Math.max(...P.bars.slice(-held - 1).map(x => x.h)) - s.trailAtr * a : -Infinity;
      await run('UPDATE breakout_trades SET hh = ?, stop = ? WHERE id = ?', hh, Math.max(t.stop, trail), t.id);
      continue;
    }
    try {
      const r = await place(userId, account, { symbol: t.symbol, side: 'sell', qty: t.shares }, SOURCE);
      const px = +(r?.price ?? b.c), pnl = (px - t.entry) * t.shares, R = risk > 0 ? pnl / (risk * t.shares) : 0;
      await run("UPDATE breakout_trades SET status = 'closed', exit = ?, exit_day = ?, pnl = ?, r = ?, why = ? WHERE id = ?", px, today, +pnl.toFixed(2), +R.toFixed(3), why, t.id);
      await journal(userId, 'exit', t.symbol, { why, price: px, r: +R.toFixed(3), ...tag });
      out.exits.push({ symbol: t.symbol, why, r: +R.toFixed(3) });
    } catch (e) { await journal(userId, 'error', t.symbol, { step: 'exit', error: e.message, ...tag }); }
  }
  // 2. Entries: today's breakouts, ranked, through the risk module.
  const acct = await summary();
  const openRows = await all("SELECT symbol, shares, entry FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", userId, account);
  const dayStart = (await one('SELECT equity FROM equity_history WHERE user_id = ? AND account = ? AND day < ? ORDER BY day DESC LIMIT 1', userId, account, today))?.equity || acct.equity;
  const weekHigh = (await one('SELECT MAX(equity) AS m FROM equity_history WHERE user_id = ? AND account = ? AND day >= ?', userId, account, new Date(Date.parse(today) - 7 * DAY).toISOString().slice(0, 10)))?.m || acct.equity;
  const tradesToday = (await one('SELECT COUNT(*) AS n FROM breakout_trades WHERE user_id = ? AND account = ? AND entry_day = ?', userId, account, today))?.n || 0;
  const state = { equity: acct.equity, cash: acct.cash, open: openRows.map(r => ({ symbol: r.symbol })), tradesToday, dayStartEquity: dayStart, weekHighEquity: Math.max(weekHigh, acct.equity) };
  const cands = B.scan(data, index, s, events?.earnings).filter(r => r.ok && r.day === today && !openRows.some(o => o.symbol === r.symbol));
  let allowed = null;
  for (const c of cands) {
    const entry = c.close, a = c.atr || entry * 0.02;
    const stop = s.stopType === 'pct' ? entry * (1 - s.stopPct / 100) : s.stopType === 'level' ? Math.min(c.level * 0.998, entry - a * 0.25) : entry - s.stopAtr * a;
    const shares = B.sizeOf({ equity: state.equity, cash: state.cash, entry, stop, avgVol: c.avgVol }, s);
    const no = B.veto({ symbol: c.symbol, shares, price: entry }, state, s);
    await journal(userId, 'signal', c.symbol, { level: +c.level.toFixed(2), close: c.close, relVol: +c.relVol.toFixed(2), strength: +c.strength.toFixed(2), checks: c.reasons });
    if (no.length) { await journal(userId, 'veto', c.symbol, { why: no, ...tag }); out.vetoes.push({ symbol: c.symbol, why: no }); continue; }
    // Live: asked once, before the first new entry (the plan, the gate, the tested settings, the day's credits).
    if (opts.canEnter && allowed === null) { allowed = await opts.canEnter(); if (!allowed.ok) { await journal(userId, 'hold', null, { why: allowed.why, ...tag }); out.held = allowed.why; break; } }
    try {
      const r = await place(userId, account, { symbol: c.symbol, side: 'buy', qty: shares, expectedPrice: entry }, SOURCE);
      const px = +(r?.price ?? entry), risk = px - stop;
      await run('INSERT INTO breakout_trades (user_id, symbol, shares, entry, stop, init_stop, level, target, hh, entry_day, status, opened_at, account) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        userId, c.symbol, shares, px, stop, stop, c.level, s.targetR > 0 ? px + s.targetR * risk : null, px, today, 'open', now(), account);
      await journal(userId, 'order', c.symbol, { side: 'buy', shares, price: px, stop: +stop.toFixed(2), ...tag });
      state.open.push({ symbol: c.symbol }); state.cash -= shares * px; state.tradesToday++;
      out.entries.push({ symbol: c.symbol, shares, price: px });
    } catch (e) { await journal(userId, 'error', c.symbol, { step: 'entry', error: e.message, ...tag }); }
  }
  await journal(userId, 'run', null, { exits: out.exits.length, entries: out.entries.length, vetoes: out.vetoes.length, candidates: cands.length, missing: missing.length, ...tag });
  return out;
}

// ---------- live (MB-10) ----------
export const LIVE_SCALES = [10, 25, 50, 100];
export const MIN_PAPER_TRADES = 10;
// The settings that decide trades; a live run only opens trades with the exact settings that passed the test.
export const sigOf = s => JSON.stringify({ ...B.cleanSettings(s), paperOn: false });
export async function liveFor(userId) { const v = await getSetting(userId, 'breakout_live', null); return v && typeof v === 'object' ? v : { on: false }; }
const liveCost = () => creditConfig().costs.liveStrategy ?? 0;
// What has to be true to turn live on, each with a plain reason. deps (tests): { accounts }.
export async function liveChecks(user, deps = {}) {
  const [{ settings }, test, paper, credits] = await Promise.all([settingsFor(user.id), getSetting(user.id, 'breakout_study', null), paperRecord(user.id), creditBalance(user)]);
  const accounts = deps.accounts || ((await (await import('../ext/routes.js')).accountsFor(user.id)).filter(a => a.connected && a.id !== 'paper').map(a => ({ id: a.id, name: a.name, live: !!a.live })));
  const fresh = test?.at > Date.now() - 30 * DAY, same = test?.sig === sigOf(settings), cost = liveCost();
  const checks = [
    { k: 'gate', ok: legalGate('liveStrategies'), label: 'Live strategies are turned on for the site', note: 'The site owner turns this on in Admin.' },
    { k: 'plan', ok: isPaid(user), label: 'A paid plan', note: 'Real-money strategies are part of the paid plans.' },
    { k: 'account', ok: accounts.length > 0, label: 'A connected brokerage account', note: 'Connect one under Accounts.' },
    { k: 'test', ok: !!(fresh && same && test?.pass), label: 'A passing backtest of these exact settings in the last 30 days', note: !test ? 'Run the backtest.' : !fresh ? 'The last test is over 30 days old.' : !same ? 'The settings changed since the last test. Run it again.' : !test.pass ? 'The last test did not meet your success criteria.' : '' },
    { k: 'paper', ok: paper.stats.trades >= MIN_PAPER_TRADES, label: `At least ${MIN_PAPER_TRADES} closed paper trades`, note: `${paper.stats.trades} so far.` },
    { k: 'credits', ok: credits.total >= cost, label: `Credits for a trading day (${cost})`, note: `You have ${credits.total}.` },
  ];
  return { checks, ready: checks.every(c => c.ok), accounts, cost, credits: credits.total, test: test ? { at: test.at, pass: test.pass, same, fresh } : null };
}
// Before the first new live entry of a run: the gate, the plan, the tested settings, then the day's credits (once a day).
export function liveGuard(user, live, today) {
  return async () => {
    if (!legalGate('liveStrategies')) return { ok: false, why: 'Live strategies are turned off for the site. Open trades keep their exits.' };
    if (!isPaid(user)) return { ok: false, why: 'Live strategies need a paid plan. Open trades keep their exits.' };
    const { settings } = await settingsFor(user.id);
    if (sigOf(settings) !== live.sig) return { ok: false, why: 'The settings changed since live was turned on. Run the backtest again and turn live on again.' };
    if (live.paidDay === today) return { ok: true };
    if (!(await trySpend(user, 'liveStrategy', { memo: `Momentum breakout live, ${today}` }))) return { ok: false, why: `Not enough credits for today (${liveCost()}). No new trades; open trades keep their exits. Buy credits under Plans & billing.` };
    await setSetting(user.id, 'breakout_live', { ...live, paidDay: today }); live.paidDay = today;
    return { ok: true };
  };
}
// The live run: exits on every open live trade, then new entries only through liveGuard.
export async function runLive(user, deps = {}) {
  const live = await liveFor(user.id);
  if (!live.account) return null;
  const today = deps.today || new Date().toISOString().slice(0, 10);
  const opts = { scale: (LIVE_SCALES.includes(live.scalePct) ? live.scalePct : 25) / 100, canEnter: live.on ? liveGuard(user, live, today) : async () => ({ ok: false, why: 'Live is off: open trades keep their exits, no new trades.' }) };
  return runAccount(user.id, live.account, { ...deps, today }, opts);
}

// The scheduler: after 3:50 pm New York on a trading day, once, for each member with paper trading on,
// and once for each member with live on or live trades still open.
export async function runDaily(t, claimOnce) {
  const day = new Date(t).toISOString().slice(0, 10);
  const users = (await all("SELECT user_id, v FROM user_settings WHERE k = 'breakout'")).filter(r => { try { return JSON.parse(r.v)?.settings?.paperOn; } catch { return false; } });
  let n = 0;
  for (const u of users) {
    if (!(await claimOnce(`breakout:${u.user_id}:${day}`))) continue;
    try { await runPaper(u.user_id); n++; } catch (e) { await journal(u.user_id, 'error', null, { step: 'daily run', error: e.message }).catch(() => {}); }
  }
  const live = new Set([...(await all("SELECT user_id, v FROM user_settings WHERE k = 'breakout_live'")).filter(r => { try { return JSON.parse(r.v)?.on; } catch { return false; } }).map(r => r.user_id),
    ...(await all("SELECT DISTINCT user_id FROM breakout_trades WHERE account <> 'paper' AND status = 'open'")).map(r => r.user_id)]);
  for (const id of live) {
    if (!(await claimOnce(`breakout-live:${id}:${day}`))) continue;
    try { const user = await one('SELECT * FROM users WHERE id = ?', id); if (user) { await runLive(user); n++; } } catch (e) { await journal(id, 'error', null, { step: 'live run', error: e.message }).catch(() => {}); }
  }
  return n;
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
    const { settings } = await settingsFor(req.user.id), s = B.cleanSettings({ ...settings, ...(req.body?.settings || {}) });
    const { data, index, missing, events } = await marketData(req.user.id, s);
    if (!Object.keys(data).length) return res.status(503).json({ error: 'Daily bars with volume are not available right now. Connect market data (Alpaca) to scan.' });
    const rows = await cpu('breakout', 'scan', [data, index, s, events?.earnings || null]);
    // Suggestions (MB-09), each trade plan sized for the account picked (the paper account by default).
    const { ACCOUNT_IDS, accountSummary } = await import('./brokers.js');
    const account = ACCOUNT_IDS.includes(req.body?.account) ? req.body.account : 'paper';
    const acct = await accountSummary(req.user.id, account).catch(() => null);
    const suggestions = { ...B.suggest(rows, s, acct ? { equity: +acct.equity || 0, cash: +acct.cash || 0 } : null), account };
    res.json({ day: rows[0]?.day || null, suggestions, rows: rows.slice(0, 60), count: rows.length, hits: rows.filter(x => x.ok).length, missing, index: !!index, events: eventsSummary(events, rows.slice(0, 60)) });
  }));
  r.post('/study', limit('study', 6, 60e3), wrap(async (req, res) => {
    const { settings } = await settingsFor(req.user.id), s = B.cleanSettings({ ...settings, ...(req.body?.settings || {}) });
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
  // Live (MB-10).
  const bad = (msg, status = 400, extra = {}) => Object.assign(new Error(msg), { status, ...extra });
  r.get('/live', wrap(async (req, res) => {
    const [live, c, rec] = await Promise.all([liveFor(req.user.id), liveChecks(req.user), paperRecord(req.user.id, 'live')]);
    res.json({ live: { on: !!live.on, account: live.account || null, scalePct: live.scalePct || 25, since: live.since || null, paidDay: live.paidDay || null }, ...c, scales: LIVE_SCALES, record: rec, minPaperTrades: MIN_PAPER_TRADES });
  }));
  r.post('/live/on', stepUpGuard, limit('live', 6, 60e3), wrap(async (req, res) => {
    const b = req.body || {}, account = String(b.account || ''), scalePct = +b.scalePct;
    const c = await liveChecks(req.user), miss = c.checks.find(x => !x.ok);
    if (miss) throw bad(`Not yet: ${miss.label.charAt(0).toLowerCase() + miss.label.slice(1)}. ${miss.note}`.trim(), miss.k === 'plan' ? 402 : 409, miss.k === 'plan' ? { upgrade: true, feature: 'Live strategies on your brokerage account' } : {});
    if (!c.accounts.some(a => a.id === account)) throw bad('Pick one of your connected brokerage accounts.');
    if (!LIVE_SCALES.includes(scalePct)) throw bad('Pick a size.');
    const cur = await liveFor(req.user.id);
    if (cur.account && cur.account !== account && (await one("SELECT COUNT(*) AS n FROM breakout_trades WHERE user_id = ? AND account = ? AND status = 'open'", req.user.id, cur.account)).n) throw bad('Live trades are still open on the other account. Wait for them to close, or close them on Positions, before moving.', 409);
    if (b.understood !== true) throw bad('Confirm that you understand this trades real money and can lose it.');
    if (!confirmsIdentity(req.user, b)) throw bad('Enter your password to turn on real money.', 401);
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
