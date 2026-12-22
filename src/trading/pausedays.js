// PAUSE-01: days on which automation opens nothing new: dates the member chose, Federal Reserve decision days,
// and earnings days. Sells that close or protect a position still run, and so does everything done by hand.
// Two layers: checkOrder (src/trading/risk.js) refuses automated orders that open or add to a position, for every
// source; and the runners that sell first and buy after (rebalancers) skip the whole day, so no plan is left half done.
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime } from '../core/time.js';

// The second day of each meeting, when the decision is announced, from the Fed's calendar. 2027 is the calendar as
// revised on November 12, 2026: October 26-27 has no policy decision, and December 7-8 moved to November 16-17.
export const FOMC = ['2024-01-31', '2024-03-20', '2024-05-01', '2024-06-12', '2024-07-31', '2024-09-18', '2024-11-07', '2024-12-18',
  '2025-01-29', '2025-03-19', '2025-05-07', '2025-06-18', '2025-07-30', '2025-09-17', '2025-10-29', '2025-12-10',
  '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
  '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-11-17', '2028-01-26'];
export const EARNINGS = ['off', 'stock', 'all'];
export const MAX_DATES = 40;
// Orders a person placed or confirmed one by one. An order can also carry byHand (a rebalance the member pressed).
const HAND = new Set(['web', 'manual', 'sms', 'hotline', 'alpaca', 'ai', 'ai-live', 'guard']);
export const byPerson = (order, source) => order?.byHand === true || HAND.has(String(source || '').split(':')[0]);

const bad = m => Object.assign(new Error(m), { status: 400 });
const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
const add = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Checks what the member sent; dates that are over are dropped.
export function cleanPause(b, today = nyTime().day) {
  const dates = [];
  if (b?.dates !== undefined && !Array.isArray(b.dates)) throw bad('Send the dates as a list');
  for (const x of b?.dates || []) {
    const from = x?.from, to = x?.to || x?.from;
    if (!isDay(from) || !isDay(to)) throw bad('Pick a valid date');
    if (to < from) throw bad('The last day must be on or after the first day');
    if (to > add(today, 730)) throw bad('Pick dates within the next two years');
    if (to < today) continue;
    if (!dates.some(d => d.from === from && d.to === to)) dates.push({ from, to, note: String(x.note || '').replace(/\s+/g, ' ').trim().slice(0, 60) });
  }
  if (dates.length > MAX_DATES) throw bad(`Up to ${MAX_DATES} dates`);
  return { dates: dates.sort((a, c) => a.from.localeCompare(c.from)), fomc: b?.fomc === true, earnings: EARNINGS.includes(b?.earnings) ? b.earnings : 'off' };
}
export async function pauseOf(userId) {
  const v = await getSetting(userId, 'autopause', null);
  return { dates: Array.isArray(v?.dates) ? v.dates : [], fomc: v?.fomc === true, earnings: EARNINGS.includes(v?.earnings) ? v.earnings : 'off' };
}
export async function savePause(userId, body) { const s = cleanPause(body); await setSetting(userId, 'autopause', s); return s; }

// The reason one day is paused by the member's dates or the Fed calendar, or null. Pure.
export function dayReason(s, day) {
  const d = s.dates.find(x => x.from <= day && day <= x.to);
  if (d) return d.note ? `you paused this date (${d.note})` : 'you paused this date';
  return s.fomc && FOMC.includes(day) ? 'it is a Federal Reserve decision day' : null;
}

// ---------- earnings ----------
const heldCache = new Map();
async function heldSymbols(userId) {
  const c = heldCache.get(userId); if (c && Date.now() - c.at < 5 * 60e3) return c.v;
  const { accountsFor } = await import('../ext/routes.js'), { accountSummary } = await import('./brokers.js'), v = new Set();
  for (const a of (await accountsFor(userId)).filter(x => x.connected)) (await accountSummary(userId, a.id).catch(() => ({ positions: [] }))).positions.forEach(p => v.add(p.symbol));
  if (heldCache.size > 2000) heldCache.clear();
  heldCache.set(userId, { at: Date.now(), v }); return v;
}
const reports = async (from, to) => { const E = await import('../market/events.js'); return E.eventsEnabled() ? E.earningsCalendar(from, to) : []; };

// Is automation paused for this member now (for one stock, when `symbol` is given)? { why, message } or null.
// When earnings dates can't be read, nothing is paused for them; the page says so.
export async function pausedFor(userId, { symbol = null, t = Date.now(), deps = {} } = {}) {
  const s = await pauseOf(userId);
  if (!s.dates.length && !s.fomc && s.earnings === 'off') return null;
  const day = nyTime(t).day;
  let why = dayReason(s, day);
  if (!why && s.earnings !== 'off' && (s.earnings === 'all' || symbol)) {
    const list = await (deps.reports || reports)(day, day).catch(() => []), today = new Set(list.map(e => e.symbol));
    if (symbol && today.has(symbol)) why = `${symbol} reports earnings today`;
    else if (s.earnings === 'all' && today.size) { const mine = [...await (deps.held || heldSymbols)(userId).catch(() => [])].filter(x => today.has(x)); if (mine.length) why = `${mine.slice(0, 3).join(', ')}, which you hold, report${mine.length === 1 ? 's' : ''} earnings today`; }
  }
  return why && { why, message: `Automation is paused today: ${why}. Sells that close a position still run, and you can trade by hand. Change it in Risk controls.` };
}
export const pausedError = p => Object.assign(new Error(p.message), { status: 409, risk: true, paused: true });

// The rule for one order, called by checkOrder for every source. Selling what is held and buying back a short are
// always allowed; if the positions can't be read, a sell goes through and a buy does not.
export async function checkPaused(userId, account, order, source, summarize, deps) {
  if (byPerson(order, source)) return;
  const symbol = String(order.symbol || '').toUpperCase(), p = await pausedFor(userId, { symbol, deps });
  if (!p) return;
  const pos = await summarize(userId, account).then(a => +a.positions.find(x => x.symbol === symbol)?.qty || 0, () => null);
  if (order.side === 'sell' ? pos === null || pos > 0 : pos < 0 && +order.qty > 0 && +order.qty <= -pos + 1e-6) return;
  throw pausedError(p);
}

// What the page shows: the settings, today, and the next paused days.
export async function pauseView(userId, t = Date.now()) {
  const s = await pauseOf(userId), today = nyTime(t).day, { eventsEnabled } = await import('../market/events.js'), next = [];
  for (const d of s.dates) if (d.to >= today) next.push({ from: d.from, to: d.to, why: d.note || 'Your date' });
  if (s.fomc) for (const d of FOMC) if (d >= today && d <= add(today, 180)) next.push({ from: d, to: d, why: 'Federal Reserve decision day' });
  if (s.earnings !== 'off' && eventsEnabled()) {
    const held = await heldSymbols(userId).catch(() => new Set());
    for (const e of held.size ? await reports(today, add(today, 14)).catch(() => []) : []) if (held.has(e.symbol)) next.push({ from: e.date, to: e.date, why: `${e.symbol} earnings${s.earnings === 'stock' ? ` (${e.symbol} only)` : ''}` });
  }
  return { settings: s, day: today, today: (await pausedFor(userId, { t }))?.why || null, next: next.sort((a, b) => a.from.localeCompare(b.from)).slice(0, 12), earningsReady: eventsEnabled(), max: MAX_DATES };
}
