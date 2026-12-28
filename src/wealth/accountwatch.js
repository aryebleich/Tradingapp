// WATCH-01 (registry AL-06, J-10 and AL-14): alerts about a whole account, before a limit trips, and a report after the
// close. Both are off until the member turns them on. They go to the inbox and to devices with notifications on, never
// by email or text. Nothing here buys, sells or changes a limit.
import express from 'express';
import { all, one, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime, addDays, nyAt, stockSession } from '../core/time.js';
import { sessionOf, isTradingDay } from '../market/market-calendar.js';
import { accountSummary } from '../trading/brokers.js';
import { getRisk } from '../trading/risk.js';
import { isPaid } from '../trading/fees.js';
import { shabbosBlock } from './values.js';
import { roundTrips } from './insights.js';

const K = 'accountWatch', STATE = 'accountWatchState', bad = (m, status = 400) => Object.assign(new Error(m), { status });
export const DEFAULTS = { on: false, accounts: [], dropPct: 10, posPct: 25, lossPct: 80, report: false };
const num = (v, lo, hi, d) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? d : n <= 0 ? 0 : Math.min(hi, Math.max(lo, n)); };
export const clean = b => ({
  on: b?.on === true, report: b?.report === true, accounts: [...new Set((Array.isArray(b?.accounts) ? b.accounts : []).map(String).filter(a => /^[\w:.-]{1,80}$/.test(a)))].slice(0, 12),
  dropPct: num(b?.dropPct, 1, 90, DEFAULTS.dropPct), posPct: num(b?.posPct, 5, 100, DEFAULTS.posPct), lossPct: num(b?.lossPct, 10, 99, DEFAULTS.lossPct),
});
export const load = async id => ({ ...DEFAULTS, ...((await getSetting(id, K, null)) || {}) });
const usd = (v, d = 0) => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`, up = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';

/**
 * One account against the member's levels. st: what the last check left ({ day, start, value, peak, flags }).
 * A message goes out when a level is crossed, and again only after the account came back well inside it.
 */
export function check(s, sum, st, { day, limit = 0, name }) {
  const v = sum.equity, out = [], f = { ...(st?.flags || {}) };
  const start = sum.lastEquity > 0 ? sum.lastEquity : st?.day === day ? st.start : st?.value ?? v; // the value before today
  const peak = Math.max(st?.peak || 0, v), drop = peak > 0 ? (1 - v / peak) * 100 : 0;
  if (s.dropPct && drop >= s.dropPct && !f.drop) { f.drop = 1; out.push({ kind: 'drop', text: `${name} is ${drop.toFixed(1)}% under its highest value since you turned this on (${usd(peak)}, now ${usd(v)}). Money you moved out counts too.` }); }
  else if (drop < s.dropPct * 0.8) delete f.drop;
  for (const p of sum.positions || []) {
    const share = v > 0 ? Math.abs(p.value) / v * 100 : 0, k = 'p:' + p.symbol;
    if (s.posPct && share >= s.posPct && !f[k]) { f[k] = 1; out.push({ kind: 'position', text: `${p.symbol} is now ${share.toFixed(0)}% of ${name}. Your level is ${s.posPct}%.` }); }
    else if (share < s.posPct * 0.9) delete f[k];
  }
  for (const k of Object.keys(f)) if (k.startsWith('p:') && !(sum.positions || []).some(p => 'p:' + p.symbol === k)) delete f[k];
  const lost = start - v; if (f.loss && f.loss !== day) delete f.loss;
  if (s.lossPct && limit > 0 && lost >= limit * s.lossPct / 100 && !f.loss) { f.loss = day; out.push({ kind: 'loss', text: lost >= limit ? `${name} is down ${usd(lost)} today. That is past your daily loss limit of ${usd(limit)}.` : `${name} is down ${usd(lost)} today. Your daily loss limit is ${usd(limit)}.` }); }
  return { alerts: out, state: { day, start, value: v, peak, flags: f } };
}
/** The report's lines. rows: [{ name, equity, start, trips, movers }] */
export function reportText(rows, next = []) {
  const lines = rows.map(r => {
    const c = r.start > 0 ? r.equity - r.start : null, won = r.trips.reduce((s, t) => s + t.pnl, 0), [best] = r.movers, worst = r.movers.at(-1);
    return `${r.name}: ${usd(r.equity)}${c == null ? '' : `, ${c >= 0 ? 'up' : 'down'} ${usd(Math.abs(c))} today (${up(c / r.start * 100)})`}.`
      + (r.trips.length ? ` Closed ${r.trips.length} trade${r.trips.length === 1 ? '' : 's'} for ${usd(won, 2)}.` : '')
      + (best?.usd > 0 ? ` Helped most: ${best.symbol} (${usd(best.usd)}).` : '') + (worst?.usd < 0 ? ` Hurt most: ${worst.symbol} (${usd(worst.usd)}).` : '');
  });
  if (next.length) lines.push(`Reports next: ${next.slice(0, 5).join(', ')}.`);
  return lines.join(' ');
}
const names = async id => new Map((await (await import('../ext/routes.js')).accountsFor(id, { manual: false })).filter(a => a.connected).map(a => [a.id, a.id === 'paper' ? 'Your practice account' : a.name || a.id]));
const timed = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('no answer')), 15000); })]).finally(() => clearTimeout(t)); };

async function movers(sum) { // today's change of each holding, in dollars: price now against the close before
  const held = (sum.positions || []).filter(p => p.qty && /^[A-Z.]{1,6}$/.test(p.symbol)).slice(0, 60); if (!held.length) return [];
  const D = await import('../alpaca/data.js'); if (!D.dataEnabled()) return [];
  const snap = await D.snapshots(held.map(p => p.symbol)).catch(() => ({}));
  return held.map(p => ({ symbol: p.symbol, usd: (p.price - (snap[p.symbol]?.prevDailyBar?.c || p.price)) * p.qty })).sort((a, b) => b.usd - a.usd);
}
async function buildReport(id, accts, st, t) {
  const day = nyTime(t).day, rows = [], held = new Set();
  for (const [a, name] of accts) {
    const sum = await timed(accountSummary(id, a)).catch(() => null); if (!sum || !(sum.equity > 0)) continue;
    const fills = await all('SELECT * FROM fills WHERE user_id = ? AND account = ? ORDER BY at, id', id, a), from = nyAt(day, 0), x = st[a];
    for (const p of sum.positions || []) held.add(p.symbol);
    rows.push({ name, equity: sum.equity, start: sum.lastEquity > 0 ? sum.lastEquity : x?.day === day ? x.start : x?.value ?? null, trips: roundTrips(fills).filter(r => r.closedAt >= from && r.closedAt <= t), movers: await movers(sum) });
  }
  if (!rows.length) return null;
  let next = [];
  if (held.size) try { const E = await import('../market/events.js'); next = (await E.earningsCalendar(addDays(day, 1), addDays(day, 4), [...held])).map(e => `${e.symbol} ${new Date(e.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`); } catch {}
  return reportText(rows, next);
}

async function forUser(id, t, send) {
  const u = await one('SELECT id, role, plan, plan_status FROM users WHERE id = ?', id); if (!u) return 0;
  const s = await load(id), report = s.report && isPaid(u); if ((!s.on && !report) || await shabbosBlock(id, t)) return 0;
  const n = nyTime(t), ses = sessionOf(n.day), known = await names(id), accts = [...known].filter(([a]) => s.accounts.includes(a)); if (!accts.length) return 0;
  const st = { ...((await getSetting(id, STATE, null)) || {}) }; let sent = 0;
  if (stockSession(t)) {
    const risk = s.on ? await getRisk(id) : {};
    for (const [a, name] of accts) {
      const sum = await timed(accountSummary(id, a)).catch(() => null); if (!sum || !(sum.equity > 0)) continue; // a broker that doesn't answer is not a loss
      const start = sum.lastEquity || st[a]?.value || sum.equity, limits = [risk.maxDailyLossUsd, risk.maxDailyLossPct && start * risk.maxDailyLossPct / 100].filter(x => x > 0);
      const r = check(s.on ? s : { ...s, dropPct: 0, posPct: 0, lossPct: 0 }, sum, st[a], { day: n.day, limit: limits.length ? Math.min(...limits) : 0, name });
      st[a] = r.state;
      if (r.alerts.length) { await send(id, { title: 'Account alert', body: r.alerts.slice(0, 4).map(x => x.text).join(' '), url: '/app#/risk', kind: 'alerts' }); sent++; }
    }
    await setSetting(id, STATE, st);
  } else if (report && n.minutes >= ses.close + 15 && n.minutes < ses.close + 240 && st.reportDay !== n.day) {
    await setSetting(id, STATE, { ...st, reportDay: n.day }); // first, so a second server never sends it twice
    const body = await buildReport(id, accts, st, t);
    if (body) { await send(id, { title: 'Your day', body, url: '/app#/insights', kind: 'reports' }); sent++; }
  }
  return sent;
}
/** Every 15 minutes on trading days (src/core/jobs.js). */
export async function runWatch(t = now(), { send } = {}) {
  if (!isTradingDay(nyTime(t).day)) return 0;
  send ||= (await import('../messaging/webpush.js')).pushToUser; let k = 0;
  const ids = (await all('SELECT user_id, v FROM user_settings WHERE k = ?', K)).filter(r => /"(on|report)":true/.test(String(r.v))).map(r => r.user_id);
  for (let i = 0; i < ids.length; i += 4) for (const r of await Promise.allSettled(ids.slice(i, i + 4).map(id => forUser(id, t, send)))) { if (r.status === 'fulfilled') k += r.value; else console.warn('account watch', r.reason?.message); }
  return k;
}

export const watchRouter = (() => { // mounted under /api/account-watch
  const r = express.Router(); r.use(requireUser);
  r.use((req, res, next) => (rateLimit('acctwatch:' + req.user.id, 60, 60e3) ? next() : res.status(429).json({ error: 'Too many requests. Try again in a minute.' })));
  const view = async u => { const s = await load(u.id), k = await getRisk(u.id); return { settings: s, accounts: [...await names(u.id)].map(([id, name]) => ({ id, name: id === 'paper' ? 'Practice account' : name })), paid: isPaid(u), hasLossLimit: k.maxDailyLossUsd > 0 || k.maxDailyLossPct > 0 }; };
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.put('/', async (req, res) => {
    const s = clean(req.body), was = await load(req.user.id), mine = await names(req.user.id);
    s.accounts = s.accounts.filter(a => mine.has(a));
    if ((s.on || s.report) && !s.accounts.length) throw bad('Choose at least one account.');
    if (s.report && !isPaid(req.user)) throw bad('The daily report is part of Pro.', 402);
    await setSetting(req.user.id, K, s);
    if (s.on && !was.on) await setSetting(req.user.id, STATE, {}); // the highest value counts from today
    res.json(await view(req.user));
  });
  return r;
})();
