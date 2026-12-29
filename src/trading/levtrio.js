// The leveraged ETF trio (LEV-08, owner request 2026-12-20). Each trading day:
//  1. 9:35 ET: pick three leveraged ETFs and buy them with a third of the cash each. The picker scores every fund
//     in the leveraged list from the day's snapshot (pickTrio): dollar volume, today's move, volume against its
//     usual pace, price above the day's VWAP, and how closely the fund tracks its multiple. Only funds that are up
//     on the day, liquid and above VWAP qualify, and at most one fund per underlying, so the three are not one bet.
//  2. Every minute: a 7% trailing stop that Brightolio runs (the high since entry, sell at 7% below it).
//     A stop cancels that position's scheduled close, sells it, puts the fund out for the rest of the day, and buys
//     a different leveraged ETF with the full buying power (all cash; never margin). No replacement buys after 15:20.
//  3. 15:30 ET: for each open position, first cancel its stop, then close it.
//  A member can also run it by hand: "Pick and buy now" and "Close all now".
//
// Paper (the practice account) by default. A real account needs the site's Admin gate "Strategies trading real
// money" (liveStrategies) and the member's password. Leveraged ETFs reset daily and can lose value fast: the page
// and every alert carry the risk note. Rules, not predictions; no promise of results.
import { pausedFor } from './pausedays.js';
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit, confirmsIdentity } from '../core/auth.js';
import { stepUpGuard } from '../core/security.js';
import { legalGate } from '../core/legal-gates.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime } from '../core/time.js';
import { isTradingDay } from '../market/market-calendar.js';
import { RISK_NOTE } from './leveraged.js';

export const SOURCE = 'levtrio';
export const BUY_AT = 9 * 60 + 35, SELL_AT = 15 * 60 + 30, LAST_BUY = 15 * 60 + 20;
export const TRAIL_PCT = 7, PICKS = 3;
export const MIN_DOLLAR_VOL = 2e6;
// Finished paper days needed before a real account can be turned on (LEV-09).
export const PAPER_DAYS = 20;
export const paperDays = async userId => (await all("SELECT state FROM levtrio_days WHERE user_id = ? ORDER BY day DESC LIMIT 400", userId)).filter(r => { try { const x = JSON.parse(r.state); return x.account === 'paper' && x.phase === 'closed' && x.positions.length > 0; } catch { return false; } }).length;
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const r2 = x => +(+x).toFixed(2);

// ---------- the picker (pure) ----------
// rows: allLeveraged().rows from src/trading/levorb.js ({ symbol, u, lev, price, changePct, dollarVol, pace, rvol, vwap, gap }).
export function pickTrio(rows, { exclude = [], held = [], n = PICKS } = {}) {
  const out = new Set([...exclude, ...held].map(s => String(s).toUpperCase()));
  const heldU = new Set(rows.filter(r => held.includes(r.symbol)).map(r => r.u));
  const ok = rows.filter(r => r.price > 0 && r.changePct > 0 && r.dollarVol >= MIN_DOLLAR_VOL && !out.has(r.symbol)
    && (r.vwap == null || r.price >= r.vwap) && (r.gap == null || Math.abs(r.gap) <= 3));
  if (!ok.length) return [];
  // Percentile ranks, so one huge number can't swamp the others.
  const rank = key => { const v = ok.map(r => key(r) ?? 0).sort((a, b) => a - b); return r => (ok.length === 1 ? 1 : v.findIndex(x => x >= (key(r) ?? 0)) / (ok.length - 1)); };
  const rd = rank(r => r.dollarVol), rm = rank(r => r.changePct), rp = rank(r => r.pace ?? r.rvol);
  const scored = ok.map(r => {
    const parts = { volume: rd(r), move: rm(r), pace: rp(r), vwap: r.vwap ? 1 : 0.5 };
    const score = 0.35 * parts.volume + 0.30 * parts.move + 0.20 * parts.pace + 0.15 * parts.vwap;
    const why = [`${r.changePct > 0 ? '+' : ''}${r.changePct}% today`, `$${(r.dollarVol / 1e6).toFixed(0)}M traded`];
    if (r.pace != null) why.push(`volume ${r.pace}× its usual pace`);
    if (r.vwap) why.push(`above VWAP ($${r2(r.vwap)})`);
    return { symbol: r.symbol, u: r.u, lev: r.lev, price: r.price, score: +score.toFixed(3), why: why.join(', ') };
  }).sort((a, b) => b.score - a.score);
  const picks = [], usedU = new Set(heldU);
  for (const c of scored) { if (usedU.has(c.u)) continue; picks.push(c); usedU.add(c.u); if (picks.length >= n) break; }
  return picks;
}

// The trailing stop (pure): the new high, and whether the price is at or below the stop.
export function trail(pos, price, pct = TRAIL_PCT) {
  const peak = Math.max(+pos.peak || 0, +pos.entry || 0, price);
  const stop = r2(peak * (1 - pct / 100));
  return { peak, stop, hit: price > 0 && price <= stop };
}

// ---------- settings ----------
export async function configFor(userId) {
  const c = (await getSetting(userId, 'levtrio', null)) || {};
  return { enabled: c.enabled === true, account: String(c.account || 'paper'), liveConfirmed: !!c.liveConfirmed, trailPct: [5, 7, 10].includes(+c.trailPct) ? +c.trailPct : TRAIL_PCT };
}
async function saveConfig(userId, patch) { const c = (await getSetting(userId, 'levtrio', null)) || {}; await setSetting(userId, 'levtrio', { ...c, ...patch }); return configFor(userId); }
// The account a run uses: paper unless the member confirmed a real account and the site allows real-money strategies.
export function accountFor(c) { return c.account !== 'paper' && c.liveConfirmed && legalGate('liveStrategies') ? c.account : 'paper'; }

// ---------- the day's state ----------
const blank = (day, account) => ({ day, account, phase: 'idle', positions: [], banned: [], log: [], startedBy: null });
async function loadDay(userId, day) { const r = await one('SELECT state FROM levtrio_days WHERE user_id = ? AND day = ?', userId, day); return r ? JSON.parse(r.state) : null; }
async function saveDay(userId, S) {
  if (S.log.length > 300) S.log = S.log.slice(-300);
  await run('INSERT INTO levtrio_days (user_id, day, state, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at', userId, S.day, JSON.stringify(S), now());
}
const say = (S, t, msg) => S.log.push({ at: t, msg });

// The world the strategy talks to; tests replace every part.
export function depsFor(userId, account, deps = {}) {
  const B = () => import('./brokers.js');
  return {
    scan: deps.scan || (async t => (await import('./levorb.js')).allLeveraged('dollar', {}, t)),
    price: deps.price || (async sym => (await B()).lastPrice(sym, userId)),
    place: deps.place || (async o => (await B()).placeOrder(userId, account, o, SOURCE)),
    summary: deps.summary || (async () => (await B()).accountSummary(userId, account)),
    notify: deps.notify || (async msg => { try { (await import('../messaging/notify-user.js')).notifyUser(userId, 'Leveraged ETF trio: ' + msg); } catch { /* alerts never stop a run */ } }),
  };
}

const heldQty = (sum, sym) => +(sum?.positions || []).find(p => p.symbol === sym)?.qty || 0;

// Buys `n` new funds with `cash` split evenly (n = 3 at the start, 1 for a replacement with the full buying power).
async function buyPicks(S, D, t, n, cash, why, byHand = false) {
  const scan = await D.scan(t);
  const held = S.positions.filter(p => p.status === 'open').map(p => p.symbol);
  const picks = pickTrio(scan.rows || [], { exclude: S.banned, held, n });
  if (!picks.length) { say(S, t, `${why}: no leveraged ETF passed the checks (up on the day, above VWAP, enough volume); holding cash.`); return 0; }
  const each = Math.floor(cash / picks.length * 100) / 100;
  let bought = 0;
  for (const p of picks) {
    const qty = Math.floor(each / p.price);
    if (qty < 1) { say(S, t, `${p.symbol}: $${each} buys less than one share at $${p.price}; skipped.`); continue; }
    try {
      const o = await D.place({ symbol: p.symbol, side: 'buy', qty, type: 'market', timeInForce: 'day', byHand, why: `Leveraged ETF trio, ${why}: ${p.why}.` });
      // The broker's fill when it reports one at once (the paper account always does); otherwise the quote, until
      // readFills() books the real shares and price on the next minute (LEV-09).
      const filled = o?.status === 'filled' && +o.price > 0, entry = filled ? +o.price : p.price;
      // The scheduled close at 15:30 and the trailing stop belong to the position from now on.
      S.positions.push({ symbol: p.symbol, u: p.u, lev: p.lev, qty: filled && +o.qty > 0 ? +o.qty : qty, entry, peak: entry, stop: r2(entry * (1 - S.trailPct / 100)), boughtAt: t, status: 'open', stopActive: true, closeScheduled: true, why: p.why, score: p.score,
        pending: !filled, orderId: o?.id ? String(o.id) : null });
      say(S, t, `${why}: bought ${qty} ${p.symbol} at about $${p.price} (${p.why}). Trailing stop ${S.trailPct}% at $${r2(p.price * (1 - S.trailPct / 100))}; scheduled close 15:30.`);
      bought++;
    } catch (e) { say(S, t, `${p.symbol}: the buy failed (${e.message}).`); }
  }
  return bought;
}

// Reads the account's positions for each buy still pending: the shares held and their average price become the
// position's. A buy with nothing held after 5 minutes is marked unfilled (its order may have been rejected).
export async function readFills(S, D, t) {
  const sum = await D.summary().catch(() => null); if (!sum) return;
  for (const pos of S.positions.filter(p => p.status === 'open' && p.pending)) {
    const h = (sum.positions || []).find(x => x.symbol === pos.symbol);
    if (h && +h.qty > 0) {
      pos.qty = +h.qty; if (+h.avgPrice > 0) pos.entry = r2(+h.avgPrice);
      pos.peak = Math.max(pos.peak || 0, pos.entry); pos.stop = r2(pos.peak * (1 - S.trailPct / 100)); pos.pending = false;
      say(S, t, `${pos.symbol}: the broker filled ${pos.qty} shares at $${pos.entry}.`);
    } else if (t - pos.boughtAt > 5 * 60e3) {
      pos.status = 'unfilled'; pos.pending = false; pos.stopActive = false; pos.closeScheduled = false;
      say(S, t, `${pos.symbol}: no shares after 5 minutes; the buy did not fill. Check Orders.`);
      await D.notify(`the ${pos.symbol} buy did not fill. Check Orders.`);
    }
  }
}

async function sell(S, D, pos, t, reason) {
  // Never sell more than is held (a sale of shares the account doesn't have would open a short).
  const sum = await D.summary().catch(() => null), qty = sum ? Math.min(heldQty(sum, pos.symbol), pos.qty) : pos.pending ? 0 : pos.qty;
  const o = qty > 0 ? await D.place({ symbol: pos.symbol, side: 'sell', qty, type: 'market', timeInForce: 'day', why: reason === 'stop' ? `Leveraged ETF trio: the ${S.trailPct}% trailing stop at $${pos.stop} was hit.` : 'Leveraged ETF trio: the end-of-day close.' }) : null;
  // The broker's fill price when it reports one; otherwise the last price, marked as an estimate.
  const filled = o?.status === 'filled' && +o.price > 0, px = filled ? +o.price : await D.price(pos.symbol).catch(() => null);
  pos.status = reason === 'stop' ? 'stopped' : 'closed'; pos.exit = px; pos.exitAt = t; pos.exitEstimated = !filled;
  pos.pnl = px ? r2((px - pos.entry) * pos.qty) : null;
  return px;
}

// One step of the day. kind: 'tick' (the scheduler, every minute), 'run' (Pick and buy now), 'close' (Close all now).
export async function step(userId, t = Date.now(), { kind = 'tick', deps = {} } = {}) {
  const { day, minutes: m } = nyTime(t), c = await configFor(userId);
  let S = await loadDay(userId, day);
  if (!S) { if (kind === 'tick' && !c.enabled) return null; S = blank(day, accountFor(c)); S.trailPct = c.trailPct; }
  S.trailPct ||= c.trailPct;
  const D = depsFor(userId, S.account, deps);
  const open = () => S.positions.filter(p => p.status === 'open');
  // A day the member paused automation (PAUSE-01): no scheduled buy and no replacement; stops and the 15:30 close still run.
  const paused = kind === 'tick' && m >= BUY_AT && m < LAST_BUY ? await pausedFor(userId, { t }) : null;
  if (paused && !S.pausedSaid) { S.pausedSaid = true; say(S, t, `Automation is paused today: ${paused.why}. No new buys.`); }

  // 1. The buy: at 9:35 on its own, or now by hand (during the regular session, before the last buy time).
  if (S.phase === 'idle' && ((kind === 'tick' && c.enabled && !paused && m >= BUY_AT && m < LAST_BUY) || kind === 'run')) {
    if (kind === 'run' && (m < 570 || m >= LAST_BUY)) throw bad('Pick and buy works from 9:30 AM to 3:20 PM New York time on trading days.', 409);
    const sum = await D.summary(), cash = Math.max(0, +sum.cash || 0);
    S.startedBy = kind === 'run' ? 'hand' : 'schedule'; S.phase = 'bought';
    const n = await buyPicks(S, D, t, PICKS, cash, kind === 'run' ? 'Run by hand' : '9:35 buy', kind === 'run');
    if (n) await D.notify(`bought ${open().map(p => p.symbol).join(', ')} on the ${S.account === 'paper' ? 'practice' : 'real'} account. ${RISK_NOTE}`);
  }

  // 1b. Buys the broker hadn't filled yet: book the shares and the average price it reports (LEV-09).
  if (S.phase === 'bought' && open().some(p => p.pending)) await readFills(S, D, t);

  // 2. Each open position: the trailing stop, unless the scheduled close comes first.
  if (S.phase === 'bought' && kind !== 'close' && m < SELL_AT) {
    for (const pos of open()) {
      if (!pos.stopActive || pos.pending) continue;
      const px = await D.price(pos.symbol).catch(() => null); if (!px) continue;
      const tr = trail(pos, px, S.trailPct); pos.peak = tr.peak; pos.stop = tr.stop; pos.last = px;
      if (!tr.hit) continue;
      // The stop came first: cancel this position's scheduled close, sell, and put the fund out for the day.
      pos.closeScheduled = false; pos.stopActive = false;
      const exit = await sell(S, D, pos, t, 'stop');
      S.banned.push(pos.symbol);
      say(S, t, `${pos.symbol}: the ${S.trailPct}% trailing stop hit at $${exit ?? px} (high $${r2(tr.peak)}). Its 15:30 close is cancelled; sold, and ${pos.symbol} is out for today.`);
      await D.notify(`${pos.symbol} hit its ${S.trailPct}% trailing stop and was sold.`);
      if (paused) say(S, t, 'Automation is paused today: no replacement; holding cash.');
      else if (m < LAST_BUY) {
        const sum = await D.summary().catch(() => null), cash = Math.max(0, +sum?.cash || 0);
        const n = await buyPicks(S, D, t, 1, cash, `Replacing ${pos.symbol} with the full buying power`);
        if (n) await D.notify(`bought ${open().at(-1).symbol} in place of ${pos.symbol}.`);
      } else say(S, t, 'After 15:20: no replacement; holding cash.');
    }
  }

  // 3. The scheduled close at 15:30 (or Close all now): for each position, cancel its stop first, then close it.
  if (S.phase === 'bought' && (kind === 'close' || (kind === 'tick' && m >= SELL_AT))) {
    for (const pos of open()) {
      pos.stopActive = false; say(S, t, `${pos.symbol}: trailing stop cancelled for the close.`);
      try { const px = await sell(S, D, pos, t, 'close'); say(S, t, `${pos.symbol}: closed at about $${px ?? '?'} (${kind === 'close' ? 'by hand' : 'scheduled 15:30 close'}).`); }
      catch (e) { pos.status = 'open'; say(S, t, `${pos.symbol}: the close failed (${e.message}); trying again next minute.`); await D.notify(`closing ${pos.symbol} failed: ${e.message}`); }
    }
    if (!open().length) { S.phase = 'closed'; const pnl = S.positions.reduce((a, p) => a + (p.pnl || 0), 0); say(S, t, `Day closed. Result before fees: ${pnl >= 0 ? '+' : '−'}$${Math.abs(r2(pnl))}.`); }
  }
  await saveDay(userId, S);
  return S;
}

// The scheduler calls this every minute from 9:35 to 15:35 on trading days.
export async function runTicks(t, claimOnce) {
  const { day, minutes: m } = nyTime(t);
  if (!isTradingDay(day)) return 0;
  const on = (await all("SELECT user_id, v FROM user_settings WHERE k = 'levtrio'")).filter(r => { try { return JSON.parse(r.v)?.enabled === true; } catch { return false; } }).map(r => r.user_id);
  const started = (await all('SELECT user_id FROM levtrio_days WHERE day = ?', day)).map(r => r.user_id);
  let n = 0;
  for (const id of new Set([...on, ...started])) {
    if (!(await claimOnce(`levtrio:${id}:${day}:${m}`))) continue;
    try { await step(id, t); n++; } catch (e) { console.error('levtrio', id, e.message); }
  }
  return n;
}

// ---------- routes ----------
export const levTrioRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const limit = (k, n, ms) => (req, res, next) => (rateLimit(`levtrio:${k}:${req.user.id}`, n, ms) ? next() : next(bad('Too many requests; try again in a minute', 429)));
  const wrap = fn => (req, res, next) => fn(req, res).catch(next);
  r.get('/', limit('get', 60, 60e3), wrap(async (req, res) => {
    const c = await configFor(req.user.id), day = nyTime().day, S = await loadDay(req.user.id, day);
    const past = (await all('SELECT day, state FROM levtrio_days WHERE user_id = ? AND day < ? ORDER BY day DESC LIMIT 20', req.user.id, day)).map(x => { const s = JSON.parse(x.state); return { day: x.day, account: s.account, picks: s.positions.map(p => ({ symbol: p.symbol, status: p.status, pnl: p.pnl ?? null })), pnl: r2(s.positions.reduce((a, p) => a + (p.pnl || 0), 0)) }; });
    const accounts = legalGate('liveStrategies') ? (await (await import('../ext/routes.js')).accountsFor(req.user.id).catch(() => [])).filter(a => a.connected && a.id !== 'paper').map(a => ({ id: a.id, name: a.name, live: !!a.live })) : [];
    const own = await (await import('./levtrio-own.js')).ownView(req.user.id);
    res.json({ own, config: c, account: accountFor(c), gate: legalGate('liveStrategies'), accounts, paperDays: await paperDays(req.user.id), paperNeeded: PAPER_DAYS, today: S, past, rules: { buyAt: '9:35', sellAt: '15:30', lastBuy: '15:20', trailPct: c.trailPct, picks: PICKS }, risk: RISK_NOTE });
  }));
  r.get('/preview', limit('preview', 20, 60e3), wrap(async (req, res) => {
    const day = nyTime().day, S = await loadDay(req.user.id, day), D = depsFor(req.user.id, 'paper');
    const scan = await D.scan(Date.now());
    res.json({ picks: pickTrio(scan.rows || [], { exclude: S?.banned || [], held: (S?.positions || []).filter(p => p.status === 'open').map(p => p.symbol) }), session: scan.session, at: scan.at });
  }));
  r.put('/', limit('save', 20, 60e3), wrap(async (req, res) => {
    const b = req.body || {}, patch = {};
    if ('enabled' in b) patch.enabled = !!b.enabled;
    if ('trailPct' in b) { if (![5, 7, 10].includes(+b.trailPct)) throw bad('The trailing stop can be 5%, 7% or 10%'); patch.trailPct = +b.trailPct; }
    if ('account' in b && String(b.account) === 'paper') Object.assign(patch, { account: 'paper', liveConfirmed: false });
    res.json({ config: await saveConfig(req.user.id, patch) });
  }));
  // A real account: the site's gate, the member's password, and the account must be one of theirs.
  r.post('/live', stepUpGuard, limit('live', 6, 60e3), wrap(async (req, res) => {
    if (!legalGate('liveStrategies')) throw bad('Real-money strategies are turned off for the site. The site owner turns them on in Admin.', 409);
    if (!await confirmsIdentity(req.user, req.body || {})) throw bad('Enter your password to trade real money.', 401);
    const done = await paperDays(req.user.id);
    if (done < PAPER_DAYS) throw bad(`Run it on paper first: ${done} of ${PAPER_DAYS} finished paper days.`, 409);
    const account = String(req.body?.account || '');
    const mine = (await (await import('../ext/routes.js')).accountsFor(req.user.id)).filter(a => a.connected && a.id !== 'paper').map(a => a.id);
    if (!account || account === 'paper' || !mine.includes(account)) throw bad('Pick one of your connected real accounts');
    await audit(req.user.id, 'levtrio_live', { account });
    res.json({ config: await saveConfig(req.user.id, { account, liveConfirmed: true }) });
  }));
  r.post('/run', stepUpGuard, limit('run', 6, 60e3), wrap(async (req, res) => {
    const day = nyTime().day, S = await loadDay(req.user.id, day);
    if (S && S.phase !== 'idle') throw bad(S.phase === 'closed' ? 'Today\'s run is finished. It starts again on the next trading day.' : 'Today\'s run is already going.', 409);
    if (!isTradingDay(day)) throw bad('The market is closed today.', 409);
    res.json({ today: await step(req.user.id, Date.now(), { kind: 'run' }) });
  }));
  r.post('/close', limit('close', 6, 60e3), wrap(async (req, res) => {
    const S = await loadDay(req.user.id, nyTime().day);
    if (!S || S.phase !== 'bought') throw bad('Nothing open from today\'s run.', 409);
    res.json({ today: await step(req.user.id, Date.now(), { kind: 'close' }) });
  }));
  return r;
})();
