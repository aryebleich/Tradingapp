// Earnings and dividend dates for what a member holds and follows (PRO-10, M-04 and M-05), the marks on the charts, and the
// reminder the day before (off until the member turns it on). Reports: the Finnhub calendar when its key is set; without it, and
// for symbols it doesn't know, the next date is worked out from the company's own past reports (SEC 8-K) and marked as an estimate.
// Dividends: the cash dividends announced in the market-data plan's corporate actions.
import { all, now } from '../core/db.js';
import { getSetting, setSetting } from '../core/settings.js';
import { shared } from '../core/shared-cache.js';
import { accountSummary, validSymbol } from '../trading/brokers.js';
import { eventsEnabled, earnings as fhEarnings, WELL_KNOWN } from './events.js';
import { earnings as ahead } from './watchlists.js';
import { addDays, nextTradingDay, nyParts } from './market-calendar.js';
import * as D from '../alpaca/data.js';

const r2 = (x, d = 2) => (x == null || !Number.isFinite(+x) ? null : +(+x).toFixed(d)), today = t => nyParts(t).day;
const pool = async (l, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, l.length) }, async () => { while (i < l.length) { const k = i++; out[k] = await fn(l[k]).catch(() => null); } })); return out; };

/** Shares held by symbol over the practice and the brokerage account. */
export async function heldBy(uid) {
  const m = new Map(); for (const a of ['paper', 'alpaca']) for (const p of (await accountSummary(uid, a).catch(() => null))?.positions || []) if (validSymbol(p.symbol) && +p.qty) { const x = m.get(p.symbol) || { qty: 0, accounts: [] }; x.qty += +p.qty; x.accounts.push(a); m.set(p.symbol, x); }
  return m;
}
async function listsOf(uid) {
  const l = await getSetting(uid, 'watchlists', []); return [{ id: 'main', symbols: await getSetting(uid, 'marketWatch', ['AAPL', 'MSFT', 'NVDA']) || [] }, ...(Array.isArray(l) ? l : [])];
}
/** scope: held · lists (every watchlist) · mine (both) · big (large companies) · list:<id>. */
export async function symbolsFor(uid, scope = 'mine') {
  const held = await heldBy(uid), of = id => l => l.filter(w => !id || w.id === id).flatMap(w => w.symbols || []); let s = [];
  if (scope === 'big') s = WELL_KNOWN; else if (scope === 'held') s = [...held.keys()]; else { const l = await listsOf(uid); s = scope.startsWith('list:') ? of(scope.slice(5))(l) : scope === 'lists' ? of()(l) : [...held.keys(), ...of()(l)]; }
  return { symbols: [...new Set(s)].filter(validSymbol).slice(0, 1000), held };
}

// ---------- earnings ----------
const EST_MAX = 60;
export async function earningsList(uid, { scope = 'mine', days = 90 } = {}, t = now()) {
  const { symbols, held } = await symbolsFor(uid, scope), from = today(t), to = addDays(from, Math.min(120, days)), known = await ahead(symbols).catch(() => null) || {}, rows = [];
  for (const s of symbols) if (known[s]) rows.push({ symbol: s, date: known[s].date, when: known[s].when || '', eps: known[s].eps, estimated: false });
  // Holdings first, then the rest in order; each company's filings are read once and shared.
  const rest = symbols.filter(s => !known[s]).sort((a, b) => held.has(b) - held.has(a)), tried = rest.slice(0, EST_MAX), { earningsFacts } = await import('./stock.js');
  (await pool(tried, 4, s => earningsFacts(s))).forEach((f, i) => { if (f?.next) rows.push({ symbol: tried[i], date: f.next.date, when: f.next.when || '', eps: null, estimated: !!f.next.estimated, last: f.reports.at(-1) || null }); });
  return { rows: rows.filter(r => r.date >= from && r.date <= to).map(r => ({ ...r, held: held.has(r.symbol) })).sort((a, b) => a.date.localeCompare(b.date) || b.held - a.held || a.symbol.localeCompare(b.symbol)), scope, symbols: symbols.length, skipped: Math.max(0, rest.length - EST_MAX), calendar: eventsEnabled(), from, to };
}
/** One company: past reports with what was expected, and the move after each. */
export async function earningsOf(symbol, uid) {
  const S = await import('./stock.js'), [f, h, px] = await Promise.all([S.earningsFacts(symbol).catch(() => null), eventsEnabled() ? fhEarnings(symbol).catch(() => null) : null, S.ohlcv(symbol, uid).catch(() => null)]);
  const moves = f && px ? S.earningsReactions(f.reports.slice(-8), px.bars.map(b => b.c), px.bars.map(b => b.t)) : [], abs = moves.filter(m => m.move != null).map(m => Math.abs(m.move));
  return { symbol, next: f?.next || h?.next || null, moves: moves.reverse(), usual: abs.length >= 3 ? r2(abs.reduce((a, b) => a + b, 0) / abs.length, 1) : null, history: (h?.history || []).filter(x => x.eps != null), hasEstimates: !!h };
}

// ---------- dividends ----------
const divs = (symbols, from, to) => shared(`divs:${symbols.join(',')}:${from}:${to}`, 3600e3, 12 * 3600e3, async () => { const out = []; for (let i = 0; i < symbols.length; i += 100) out.push(...((await D.corporateActions({ symbols: symbols.slice(i, i + 100).join(','), types: 'cash_dividend', start: from, end: to, limit: 1000 })).cash_dividends || [])); return out; });
export async function dividendList(uid, { scope = 'mine' } = {}, t = now()) {
  const { symbols, held } = await symbolsFor(uid, scope), day = today(t), base = { scope, symbols: symbols.length, day }; if (!symbols.length) return { ...base, rows: [], available: true };
  const scan = new Map(); for (let i = 0; i < symbols.length; i += 200) { const s = symbols.slice(i, i + 200); for (const x of await all(`SELECT symbol, name, price, dps, yield, freq, next_ex, next_pay, next_rate FROM div_scan WHERE symbol IN (${s.map(() => '?').join(',')})`, ...s).catch(() => [])) scan.set(x.symbol, x); }
  let l = null; if (D.dataEnabled()) l = await divs([...symbols].sort(), addDays(day, -45), addDays(day, 90)).catch(() => null);
  const seen = new Set(), rows = [];
  for (const d of l || [...scan.values()].filter(x => x.next_ex).map(x => ({ symbol: x.symbol, ex_date: x.next_ex, payable_date: x.next_pay, rate: x.next_rate }))) {
    const k = `${d.symbol}|${d.ex_date}|${d.rate}|${d.special ? 1 : 0}`; if (!d.ex_date || !(+d.rate > 0) || seen.has(k)) continue; seen.add(k); const x = scan.get(d.symbol), qty = held.get(d.symbol)?.qty || 0, pay = d.payable_date || null; if ((pay || d.ex_date) < day && d.ex_date < day) continue;
    rows.push({ symbol: d.symbol, name: x?.name || null, ex: d.ex_date, record: d.record_date || null, pay, rate: +d.rate, special: !!d.special, foreign: !!d.foreign, yieldPct: x?.yield ?? null, freq: x?.freq || null, held: qty > 0, qty: qty > 0 ? r2(qty, 4) : null, cash: qty > 0 ? r2(qty * d.rate) : null, late: d.ex_date <= day });
  }
  // A yield for symbols the daily dividend list doesn't hold is left out, not guessed.
  return { ...base, available: !!l || !!rows.length, rows: rows.sort((a, b) => a.ex.localeCompare(b.ex) || b.held - a.held || a.symbol.localeCompare(b.symbol)) };
}

/** Report and ex-dividend days for a chart, shared by everyone for 12 hours. */
export const marksOf = symbol => shared(`evmarks:${symbol}`, 12 * 3600e3, 24 * 3600e3, async () => {
  const day = today(now()), [f, d] = await Promise.all([import('./stock.js').then(S => S.earningsFacts(symbol)).catch(() => null), D.dataEnabled() ? D.corporateActions({ symbols: symbol, types: 'cash_dividend', start: addDays(day, -5 * 365), end: addDays(day, 60), limit: 1000 }).catch(() => null) : null]);
  if (!f && !d) throw new Error('Dates are not readable now');
  return { symbol, earnings: f?.reports || [], next: f?.next || null, dividends: (d?.cash_dividends || []).filter(x => x.ex_date && +x.rate > 0).map(x => ({ ex: x.ex_date, rate: +x.rate })) };
});

// ---------- the reminder the day before ----------
export const cleanReminders = v => ({ earnings: v?.earnings === true, dividends: v?.dividends === true, lists: v?.lists === true });
export const reminders = async uid => cleanReminders(await getSetting(uid, 'eventReminders', {}));
export const saveReminders = (uid, v) => setSetting(uid, 'eventReminders', cleanReminders(v));
/** Hourly: from 3 PM New York time on trading days, one message per member about the days up to the next trading day. */
export async function runReminders(t = now(), { send, list = earningsList, divList = dividendList } = {}) {
  const n = nyParts(t); if (n.minutes < 900 || n.minutes >= 1260) return 0; const next = nextTradingDay(n.day); if (nextTradingDay(addDays(n.day, -1)) !== n.day) return 0; // not a trading day
  send ||= async (u, m) => (await import('../messaging/notify-user.js')).notifyUser(u, m); let sent = 0;
  for (const { user_id: uid } of await all("SELECT user_id FROM user_settings WHERE k = 'eventReminders'")) {
    const p = await reminders(uid); if ((!p.earnings && !p.dividends) || (await getSetting(uid, 'eventReminded', '')) === n.day) continue; const scope = p.lists ? 'mine' : 'held', soon = d => d > n.day && d <= next, parts = [];
    if (p.earnings) { const l = (await list(uid, { scope, days: 7 }, t).catch(() => ({ rows: [] }))).rows.filter(r => !r.estimated && soon(r.date)); if (l.length) parts.push(`Earnings ${label(next)}: ${l.slice(0, 8).map(r => r.symbol + (r.when ? ` (${r.when})` : '')).join(', ')}${l.length > 8 ? ` and ${l.length - 8} more` : ''}. Prices can jump either way after a report.`); }
    if (p.dividends) { const l = (await divList(uid, { scope }, t).catch(() => ({ rows: [] }))).rows.filter(r => soon(r.ex)); if (l.length) parts.push(`Ex-dividend ${label(next)}: ${l.slice(0, 8).map(r => `${r.symbol} $${r.rate}`).join(', ')}. To get it, own the shares before that day; the price usually opens lower by about the dividend.`); }
    await setSetting(uid, 'eventReminded', n.day); if (!parts.length) continue; await send(uid, `${parts.join(' ')} Information, not advice. Turn this off on the Calendar page.`).catch(() => {}); sent++;
  }
  return sent;
}
const label = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
