// The day trading hub (DAY-01, docs/research/daytrader-pains.md): help for the ten problems day traders
// report most, from the member's own fills and their own plan. Everything here is about process, never
// about predicting prices:
//  - the tilt meter: trading again soon after a loss, bigger size after a loss, far more trades than usual,
//    and how close the day is to the member's loss limit;
//  - the day plan: written before the open, and when the member asks to be held to it, enforced on buys
//    (most trades, no new buys after a time, stop after N losing trades); selling is never blocked;
//  - the pattern-day-trader counter (day trades used in the last 5 trading days, per real account);
//  - the end-of-day review, and achievements that reward discipline only: never the number of trades,
//    never profit, never risk.
import express from 'express';
import { one, all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { nyTime, isCryptoSymbol } from '../core/time.js';
import { roundTrips } from '../wealth/insights.js';
import { PDT_EQUITY, PDT_MAX, pdtInForce, PDT_ENDED_TEXT } from './pdt.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const sum = a => a.reduce((x, y) => x + y, 0);
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const dayOf = t => nyTime(t).day;
const minOf = t => nyTime(t).minutes;
export const SOON_MIN = 10;      // a buy this soon after a losing exit counts as a quick re-entry
export const BIGGER = 1.5;       // a buy this many times the usual size, right after a loss, counts as bigger size

// ---------- the plan ----------
export const PLAN_DEFAULT = { maxTrades: 0, stopAt: '', maxLosers: 0, setups: '', rule: '', hold: false };
export function cleanPlan(b = {}) {
  const n = (v, hi) => { const x = Math.floor(+v || 0); if (x < 0 || x > hi) throw bad(`Use a number from 0 to ${hi}`); return x; };
  const stopAt = String(b.stopAt || '').trim();
  if (stopAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(stopAt)) throw bad('Write the stop time as HH:MM (New York time), for example 11:30');
  return { maxTrades: n(b.maxTrades, 200), stopAt, maxLosers: n(b.maxLosers, 50), setups: String(b.setups || '').replace(/\s+/g, ' ').trim().slice(0, 200), rule: String(b.rule || '').replace(/\s+/g, ' ').trim().slice(0, 200), hold: !!b.hold };
}
export function cleanReview(b = {}) {
  const score = Math.floor(+b.score);
  if (!(score >= 1 && score <= 5)) throw bad('Rate how well you followed your plan from 1 to 5');
  return { score, kept: !!b.kept, lesson: String(b.lesson || '').replace(/\s+/g, ' ').trim().slice(0, 300), at: now() };
}
async function dayRow(userId, day) {
  const r = await one('SELECT plan, review FROM day_plans WHERE user_id = ? AND day = ?', userId, day);
  return r ? { plan: r.plan ? JSON.parse(r.plan) : null, review: r.review ? JSON.parse(r.review) : null } : { plan: null, review: null };
}

// ---------- the numbers (pure, so they are tested without a database) ----------
// fills: every fill of the member (all accounts), oldest first. t: now.
export function tilt(fills, { t = Date.now(), lossLimit = 0, dayPnl = null } = {}) {
  const today = dayOf(t), trips = roundTrips(fills), todayTrips = trips.filter(x => dayOf(x.closedAt) === today);
  const buys = fills.filter(f => f.side === 'buy'), todayBuys = buys.filter(f => dayOf(f.at) === today);
  const size = f => f.qty * f.price, usual = med(buys.filter(f => dayOf(f.at) !== today).slice(-60).map(size)) || med(todayBuys.map(size));
  const losses = todayTrips.filter(x => x.pnl < 0);
  const soon = [], bigger = [];
  for (const b of todayBuys) {
    const last = losses.filter(l => l.closedAt <= b.at).at(-1);
    if (!last) continue;
    if (b.at - last.closedAt <= SOON_MIN * 60e3) soon.push(b);
    if (usual > 0 && size(b) > usual * BIGGER) bigger.push(b);
  }
  // Trades per day on the member's other trading days (last 20), against today.
  const perDay = new Map(); for (const b of buys) { const d = dayOf(b.at); if (d !== today) perDay.set(d, (perDay.get(d) || 0) + 1); }
  const typical = med([...perDay.values()].slice(-20));
  const pnl = dayPnl ?? +sum(todayTrips.map(x => x.pnl)).toFixed(2);
  const signs = [];
  if (soon.length) signs.push({ key: 'soon', points: Math.min(35, 15 * soon.length), text: `${soon.length} buy${soon.length === 1 ? '' : 's'} within ${SOON_MIN} minutes of a losing trade` });
  if (bigger.length) signs.push({ key: 'bigger', points: Math.min(30, 15 * bigger.length), text: `${bigger.length} buy${bigger.length === 1 ? '' : 's'} bigger than usual right after a loss` });
  if (typical >= 1 && todayBuys.length >= Math.max(4, typical * 2)) signs.push({ key: 'many', points: 20, text: `${todayBuys.length} trades today, about ${Math.round(todayBuys.length / typical)}× your usual ${typical}` });
  if (losses.length >= 3 && todayTrips.slice(-3).every(x => x.pnl < 0)) signs.push({ key: 'streak', points: 15, text: 'Your last 3 trades today were losses' });
  if (lossLimit > 0 && pnl < 0) { const used = -pnl / lossLimit; if (used >= 0.5) signs.push({ key: 'limit', points: used >= 1 ? 30 : 15, text: `${Math.min(100, Math.round(used * 100))}% of your daily loss limit used` }); }
  const score = Math.min(100, sum(signs.map(s => s.points)));
  const level = score >= 50 ? 'hot' : score >= 20 ? 'warm' : 'calm';
  const advice = { calm: 'Calm. Trade your plan.', warm: 'Warming up. Slow down: check your plan before the next trade.', hot: 'Tilt risk is high. Most traders do better stepping away now; your plan and limits are below.' }[level];
  return { score, level, advice, signs, today: { trades: todayBuys.length, closed: todayTrips.length, wins: todayTrips.filter(x => x.pnl > 0).length, losses: losses.length, pnl }, typical };
}

// Day trades (a buy and a sell of the same symbol on the same day) in the last 5 trading days, per account.
export function dayTrades(fills, account, t = Date.now()) {
  const days = []; for (let d = 0; days.length < 5 && d < 12; d++) { const n = nyTime(t - d * 864e5); if (!n.weekend && !days.includes(n.day)) days.push(n.day); }
  const seen = new Map();
  for (const f of fills) if (f.account === account && !isCryptoSymbol(f.symbol)) { const d = dayOf(f.at); if (!days.includes(d)) continue; const k = d + '|' + f.symbol, s = seen.get(k) || seen.set(k, { buy: 0, sell: 0 }).get(k); s[f.side === 'sell' ? 'sell' : 'buy']++; }
  return [...seen.values()].filter(s => s.buy && s.sell).reduce((a, s) => a + Math.min(s.buy, s.sell), 0);
}

// Whether a plan the member asked to be held to allows one more buy. Returns a refusal message or null.
export function planBlock(plan, { buysToday = 0, losersToday = 0, t = Date.now() } = {}) {
  if (!plan?.hold) return null;
  if (plan.maxTrades && buysToday >= plan.maxTrades) return `Your day plan says at most ${plan.maxTrades} trade${plan.maxTrades === 1 ? '' : 's'} today, and you have made them. Selling still works. You can change the plan on the Day trading hub.`;
  if (plan.maxLosers && losersToday >= plan.maxLosers) return `Your day plan says stop after ${plan.maxLosers} losing trade${plan.maxLosers === 1 ? '' : 's'}. Selling still works. Tomorrow is a new day.`;
  if (plan.stopAt) { const [h, m] = plan.stopAt.split(':').map(Number); if (minOf(t) >= h * 60 + m) return `Your day plan says no new buys after ${plan.stopAt} New York time. Selling still works.`; }
  return null;
}

// Achievements: discipline only. Each says what earned it; none counts trades or profit.
export const BADGES = [
  { key: 'first-plan', name: 'Plan before the open', icon: '📝', how: 'Write your first day plan' },
  { key: 'plans-5', name: 'Five planned days', icon: '🗓️', how: 'Write a day plan on 5 days' },
  { key: 'held', name: 'Held to my word', icon: '🤝', how: 'Turn on "Hold me to this plan"' },
  { key: 'review-1', name: 'Honest review', icon: '🔍', how: 'Finish your first end-of-day review' },
  { key: 'reviews-10', name: 'Ten reviews', icon: '📚', how: 'Finish 10 end-of-day reviews' },
  { key: 'kept-5', name: 'Plan kept, 5 days', icon: '🎯', how: 'Say you kept your plan on 5 reviewed days' },
  { key: 'cool-5', name: 'Cool head', icon: '🧊', how: '5 trading days with no buy within 10 minutes of a loss' },
  { key: 'practice-20', name: 'Practice first', icon: '🧪', how: '20 closed trades on the paper account' },
  { key: 'journal-10', name: 'Journal keeper', icon: '✍️', how: 'Write notes on 10 trades' },
  { key: 'walk-away', name: 'Walked away', icon: '🚶', how: 'Stop for the day after a 3-loss streak' },
];
export function badges({ fills = [], days = [], notes = 0 }) {
  const got = new Set(), planned = days.filter(d => d.plan), reviewed = days.filter(d => d.review);
  if (planned.length) got.add('first-plan');
  if (planned.length >= 5) got.add('plans-5');
  if (planned.some(d => d.plan.hold)) got.add('held');
  if (reviewed.length) got.add('review-1');
  if (reviewed.length >= 10) got.add('reviews-10');
  if (reviewed.filter(d => d.review.kept).length >= 5) got.add('kept-5');
  if (roundTrips(fills.filter(f => f.account === 'paper')).length >= 20) got.add('practice-20');
  if (notes >= 10) got.add('journal-10');
  // Per trading day: quick re-entries after a loss, and whether a 3-loss streak was the end of the day.
  const byDay = new Map(); for (const f of fills) { const d = dayOf(f.at); (byDay.get(d) || byDay.set(d, []).get(d)).push(f); }
  const trips = roundTrips(fills); let cool = 0;
  for (const [d, list] of byDay) {
    const lossesD = trips.filter(x => dayOf(x.closedAt) === d && x.pnl < 0), buysD = list.filter(f => f.side === 'buy');
    if (!buysD.length) continue;
    if (!buysD.some(b => lossesD.some(l => b.at >= l.closedAt && b.at - l.closedAt <= SOON_MIN * 60e3))) cool++;
    const tripsD = trips.filter(x => dayOf(x.closedAt) === d);
    for (let i = 2; i < tripsD.length; i++) if (tripsD[i].pnl < 0 && tripsD[i - 1].pnl < 0 && tripsD[i - 2].pnl < 0 && !buysD.some(b => b.at > tripsD[i].closedAt)) { got.add('walk-away'); break; }
  }
  if (cool >= 5) got.add('cool-5');
  // The streak: days in a row (newest back) with a plan and a review that says the plan was kept.
  let streak = 0; for (const d of [...days].sort((a, b) => (a.day < b.day ? 1 : -1))) { if (d.plan && d.review?.kept) streak++; else if (d.day !== dayOf(Date.now())) break; }
  return { list: BADGES.map(b => ({ ...b, earned: got.has(b.key) })), earned: got.size, streak };
}

// ---------- the order check (src/trading/risk.js calls it on every buy) ----------
export async function checkPlan(userId, t = Date.now()) {
  const day = dayOf(t), { plan } = await dayRow(userId, day);
  if (!plan?.hold) return null;
  const buysToday = (await one("SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'order' AND detail LIKE '%\"side\":\"buy\"%'", userId, day)).n;
  let losersToday = 0;
  if (plan.maxLosers) { const f = await all('SELECT * FROM fills WHERE user_id = ? AND at > ? ORDER BY at, id', userId, t - 3 * 864e5); losersToday = roundTrips(f).filter(x => dayOf(x.closedAt) === day && x.pnl < 0).length; }
  return planBlock(plan, { buysToday, losersToday, t });
}

// ---------- routes ----------
export function dayCoachRouter({ summarize } = {}) {
  const r = express.Router();
  r.use(requireUser);
  const limit = (req, res, next) => (rateLimit(`daycoach:${req.user.id}`, 60, 60e3) ? next() : next(bad('Too many requests; try again in a minute', 429)));
  r.get('/', limit, async (req, res) => {
    const uid = req.user.id, t = Date.now(), day = dayOf(t);
    const fills = await all('SELECT * FROM fills WHERE user_id = ? AND at > ? ORDER BY at, id', uid, t - 120 * 864e5);
    const { getRisk } = await import('./risk.js'), risk = await getRisk(uid);
    const cur = await dayRow(uid, day);
    // The small chip on the Trade page and the active desk (DAY-02): the tilt level, day trades left and a held plan's
    // refusal, with no broker calls.
    if ('lite' in req.query) {
      const pdtLite = [...new Set(fills.map(f => f.account))].filter(a => a !== 'paper').slice(0, 6).map(a => { const used = dayTrades(fills, a, t); return { account: a, used, left: pdtInForce(t) ? Math.max(0, PDT_MAX - used) : null }; });
      const tl = tilt(fills, { t, lossLimit: risk.maxDailyLossUsd || 0 });
      return res.json({ level: tl.level, score: tl.score, signs: tl.signs.length, pdt: pdtLite, pdtEnded: !pdtInForce(t), block: cur.plan?.hold ? await checkPlan(uid, t) : null, planSaved: !!cur.plan });
    }
    const days = (await all('SELECT day, plan, review FROM day_plans WHERE user_id = ? ORDER BY day DESC LIMIT 120', uid)).map(d => ({ day: d.day, plan: d.plan ? JSON.parse(d.plan) : null, review: d.review ? JSON.parse(d.review) : null }));
    const notes = (await one("SELECT COUNT(*) n FROM journal_notes WHERE user_id = ? AND (COALESCE(note, '') <> '' OR COALESCE(tags, '') <> '')", uid).catch(() => ({ n: 0 })))?.n || 0;
    // The pattern-day-trader counter for each real (not practice) account with fills.
    const accts = [...new Set(fills.map(f => f.account))].filter(a => a !== 'paper');
    const pdt = [];
    for (const a of accts.slice(0, 6)) {
      const used = dayTrades(fills, a, t);
      let equity = null; if (summarize) try { equity = (await summarize(uid, a)).equity; } catch { /* a broker that doesn't answer */ }
      pdt.push({ account: a, used, max: PDT_MAX, left: pdtInForce(t) ? Math.max(0, PDT_MAX - used) : null, equity, exempt: !pdtInForce(t) || (equity != null && equity >= PDT_EQUITY) });
    }
    res.json({ day, tilt: tilt(fills, { t, lossLimit: risk.maxDailyLossUsd || 0 }), plan: cur.plan || { ...PLAN_DEFAULT }, planSaved: !!cur.plan, review: cur.review,
      block: cur.plan?.hold ? await checkPlan(uid, t) : null, limits: { maxDailyLossUsd: risk.maxDailyLossUsd, maxOrdersPerDay: risk.maxOrdersPerDay, cooldownMin: risk.cooldownMin, kill: !!risk.kill },
      pdt, pdtEquity: PDT_EQUITY, pdtEnded: !pdtInForce(t), pdtText: pdtInForce(t) ? null : PDT_ENDED_TEXT, badges: badges({ fills, days, notes }) });
  });
  r.get('/ready', limit, async (req, res) => res.json(await (await import('./readiness.js')).readiness(req.user.id)));
  r.put('/plan', limit, async (req, res) => {
    const plan = cleanPlan(req.body), day = dayOf(Date.now());
    await run('INSERT INTO day_plans (user_id, day, plan, updated_at) VALUES (?,?,?,?) ON CONFLICT (user_id, day) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at', req.user.id, day, JSON.stringify(plan), now());
    res.json({ ok: true, plan });
  });
  r.put('/review', limit, async (req, res) => {
    const review = cleanReview(req.body), day = dayOf(Date.now());
    await run('INSERT INTO day_plans (user_id, day, review, updated_at) VALUES (?,?,?,?) ON CONFLICT (user_id, day) DO UPDATE SET review = excluded.review, updated_at = excluded.updated_at', req.user.id, day, JSON.stringify(review), now());
    res.json({ ok: true, review });
  });
  return r;
}
