// Option chains, loaded fast (PRO-08: O-01, O-04, O-05, P-09). The list of expirations and the open interest come from
// the exchanges' contract list (once a day changes, kept 6 hours); prices of one expiration come alone, the strikes near
// the price first; the rows on screen are refreshed by symbol. Everything here is public market data, so one answer is
// shared by every member who looks at the same thing.
import * as D from '../alpaca/data.js';
import { expiryKind, daysTo, greeks, realized, expectedMove, midOf } from '../../public/options-core.js';

const DAY = 864e5, H = 3600e3, bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), r2 = x => Math.round(x * 100) / 100;
/** One shared answer per key for `ms`; callers that arrive together share one request. Failures are not kept. */
const kept = new Map();
export function once(key, ms, get) {
  const c = kept.get(key); if (c && Date.now() - c.at < ms) return c.p;
  const p = Promise.resolve().then(get); kept.delete(key); kept.set(key, { at: Date.now(), p }); p.catch(() => { if (kept.get(key)?.p === p) kept.delete(key); });
  while (kept.size > 300) kept.delete(kept.keys().next().value);
  return p;
}
export const forget = () => kept.clear();
const need = () => { if (!D.dataEnabled()) throw bad('Option prices are not available right now. Please try again later.', 503); };

/** How fresh option prices are: the free feed is an estimate of the market, with trades 15 minutes late. */
export const feedLabel = () => (process.env.ALPACA_OPTIONS_FEED === 'opra' ? { level: 'realtime', note: 'Option quotes from all US exchanges.' } : { level: 'delayed', note: 'Bid and ask are indicative and last trades are 15 minutes late. Check the price at your brokerage before you trade.' });

/** Every contract listed on a stock: { expirations: [{ date, dte, kind }], oi: Map(symbol → open interest), oiDate }. */
export function listed(u) {
  return once('l:' + u, 6 * H, async () => {
    need();
    const oi = new Map(), dates = new Set(); let oiDate = null, token;
    try {
      const { URLS, request } = await import('../alpaca/http.js'), today = new Date().toISOString().slice(0, 10);
      for (let i = 0; i < 6; i++) {
        const d = await request(URLS.trading(false), '/v2/options/contracts', { auth: { keys: [process.env.ALPACA_KEY_ID, process.env.ALPACA_SECRET] }, query: { underlying_symbols: u, status: 'active', expiration_date_gte: today, expiration_date_lte: new Date(Date.now() + 1100 * DAY).toISOString().slice(0, 10), limit: 10000, page_token: token }, timeout: 15000 });
        for (const c of d.option_contracts || []) { dates.add(c.expiration_date); if (c.open_interest != null) oi.set(c.symbol, +c.open_interest); if (c.open_interest_date > (oiDate || '')) oiDate = c.open_interest_date; }
        token = d.next_page_token; if (!token) break;
      }
    } catch { /* the price feed's own list below */ }
    const full = dates.size > 0;
    if (!full) for (const e of (await D.optionChain(u)).expirations) dates.add(e);
    const now = Date.now();
    return { full, oi, oiDate, expirations: [...dates].sort().filter(e => daysTo(e, now) > 0 || !full).map(date => ({ date, dte: Math.max(0, Math.round(daysTo(date, now))), kind: expiryKind(date, now) })) };
  });
}
export const spotOf = u => once('s:' + u, 4000, async () => { need(); const s = (await D.snapshots([u]))[u]; return s?.price > 0 ? { price: s.price, changePct: s.changePct ?? null } : null; });

/** One contract for the page. iv is a fraction; Greeks are the feed's, or worked out from iv when the feed has none. */
export function row(c, S, oi, t = Date.now()) {
  const g = c.iv > 0 && S > 0 ? greeks(S, c.strike, daysTo(c.expiration, t) / 365, c.iv, c.type) : null, k = (n, d) => { const v = c.greeks?.[n] ?? g?.[n]; return v == null ? null : +v.toFixed(d); };
  return { symbol: c.symbol, type: c.type, strike: c.strike, expiration: c.expiration, bid: c.bid ?? null, ask: c.ask ?? null, last: c.last ?? null, volume: c.volume ?? null, openInterest: c.openInterest ?? oi?.get(c.symbol) ?? null, iv: c.iv > 0 ? +c.iv.toFixed(4) : null, delta: k('delta', 3), gamma: k('gamma', 4), theta: k('theta', 3), vega: k('vega', 3), rho: k('rho', 3), itm: g ? +g.probItm.toFixed(3) : null };
}
/** One expiration. near = only strikes within that share of the price (0.12 = 12%). */
export async function part(u, exp, { near = 0, t = Date.now() } = {}) {
  need();
  const [L, s] = await Promise.all([listed(u), spotOf(u).catch(() => null)]);
  if (!L.expirations.length) return { underlying: u, spot: s?.price ?? null, expirations: [], contracts: [], feed: feedLabel() };
  const date = L.expirations.some(e => e.date === exp) ? exp : (L.expirations.find(e => e.dte >= 1) || L.expirations.at(-1)).date;
  const lo = near && s ? s.price * (1 - near) : undefined, hi = near && s ? s.price * (1 + near) : undefined, r = x => x && +x.toPrecision(2); // rounded, so a moving price keeps using the same answer
  const C = await once(`c:${u}:${date}:${r(lo) || ''}:${r(hi) || ''}`, 10000, () => D.optionChain(u, { expiration: date, strikeMin: r(lo), strikeMax: r(hi) }));
  const list = C.contracts.filter(c => c.expiration === date), S = s?.price || (list.length ? list.reduce((a, c) => a + c.strike, 0) / list.length : null);
  const out = list.map(c => row(c, S, L.oi, t)), levels = near && s ? undefined : (await import('./optionsdesk.js')).oiLevels(out, S);
  return { levels, underlying: u, spot: S, changePct: s?.changePct ?? null, expiration: date, dte: daysTo(date, t), expirations: L.expirations, part: near && s ? near : 0, oiDate: L.oiDate, contracts: out, feed: feedLabel(), at: Date.now() };
}
/** Fresh prices for the rows on screen. Each contract is asked for at most every 5 seconds, whoever looks. */
const seen = new Map();
export async function quotes(symbols, t = Date.now()) {
  need();
  const ask = symbols.filter(s => !(t - (seen.get(s)?.at || 0) < 5000));
  if (ask.length) {
    const roots = [...new Set(symbols.map(s => D.parseOcc(s).root))], spot = Object.fromEntries(await Promise.all(roots.map(async u => [u, (await spotOf(u).catch(() => null))?.price ?? null])));
    const got = await D.optionSnapshots(ask); for (const c of got) { const { openInterest, ...x } = row(c, spot[c.root], null, t); seen.delete(c.symbol); seen.set(c.symbol, { at: t, x }); }
    while (seen.size > 6000) seen.delete(seen.keys().next().value);
  }
  const spots = {}; for (const u of new Set(symbols.map(s => D.parseOcc(s).root))) spots[u] = (await spotOf(u).catch(() => null))?.price ?? null;
  return { quotes: symbols.map(s => seen.get(s)?.x).filter(Boolean), spots };
}

/** Volatility of a stock's options over time and by date (O-04, O-05). */
export async function volatility(u, t = Date.now()) {
  need();
  return once('v:' + u, 10 * 60e3, async () => {
    const I = await import('./ivhistory.js'), s = await spotOf(u), S = s?.price; if (!S) throw bad('No price for ' + u, 404);
    const [C, B, hist] = await Promise.all([D.optionChain(u, { strikeMin: +(S * 0.95).toFixed(2), strikeMax: +(S * 1.05).toFixed(2), days: 800 }), D.bars(u, { timeframe: '1Day', start: new Date(t - 480 * DAY).toISOString().slice(0, 10), limit: 400 }).then(b => b[u] || [], () => []), I.history(u).catch(() => [])]);
    const term = C.expirations.map(e => {
      const l = C.contracts.filter(c => c.expiration === e), k = l.reduce((a, c) => (a == null || Math.abs(c.strike - S) < Math.abs(a - S) ? c.strike : a), null), at = l.filter(c => c.strike === k), iv = at.filter(c => c.iv > 0).map(c => c.iv), days = daysTo(e, t), v = iv.length ? iv.reduce((a, x) => a + x, 0) / iv.length : null, m = expectedMove(S, v, days), st = at.length === 2 && at.every(c => midOf(c) > 0) ? at.reduce((a, c) => a + midOf(c), 0) : null;
      return { date: e, days: r2(days), kind: expiryKind(e, t), iv: v && +v.toFixed(4), move: m && r2(m), movePct: m && r2(m / S * 100), straddle: st && r2(st) };
    }).filter(x => x.iv);
    const cur = I.iv30(C.contracts, S, t), closes = B.map(b => b.c), days = B.map(b => new Date(b.t).toISOString().slice(0, 10)), from = Math.max(0, closes.length - 252), hv = Object.fromEntries([10, 20, 30, 60].map(n => [n, realized(closes, n).slice(from).map(x => (x == null ? null : +x.toFixed(4)))])), was = new Map(hist.map(h => [h.day, h.iv / 100]));
    if (cur) await I.record(u, cur.iv, (await import('../core/time.js')).nyTime(t).day).catch(() => {});
    return { underlying: u, spot: S, term, now: { iv: cur ? cur.iv / 100 : null, ...I.ivStats(hist, cur?.iv), minDays: I.MIN_DAYS, note: I.IV_NOTE }, hv, days: days.slice(from), ivDays: days.slice(from).map(d => was.get(d) ?? null), feed: feedLabel(), at: Date.now() };
  });
}
