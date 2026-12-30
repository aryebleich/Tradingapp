// The whole-market scanner's engine (PRO-07, docs/PRO_SPEC.md S-01 to S-20). Three steps:
//  1. Once a night: a year of daily bars for every listed US stock and fund, boiled down to a small state each
//     (scanstate.js), with the companies' yearly figures from the SEC and the dividends of divscan.js.
//  2. While the market is open: one snapshot of the whole market, shared by everyone and kept for a few minutes, laid over it.
//  3. A scan filters those figures. Conditions that need price bars (indicators, patterns, scripts) are read only for the
//     stocks that pass everything else, the most traded first, up to a limit the answer names.
// It finds and lists. It never recommends, and it never places an order.
import { all, one, run } from '../core/db.js';
import { nyTime, nyAt, addDays, stockSession } from '../core/time.js';
import { sessionOf, isTradingDay } from './market-calendar.js';
import { sharedSoon, shared } from '../core/shared-cache.js';
import { compile } from '../trading/engine.js';
import { compute, crossings } from '../../public/indicators.js';
import { tfInfo, forming } from '../../public/chart-core.js';
import { detect } from '../../public/patterns.js';
import { patterns as shapes, trendlines } from '../../public/chartai.js';
import { run as runScript, firing } from '../../public/script.js';
import * as C from '../../public/scan-core.js';
import { stateOf, figures, volumeCurve, shareAt, sectorOfSic, atPrice, yearly } from './scanstate.js';
import * as D from '../alpaca/data.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), tick = () => new Promise(r => setImmediate(r)), sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5, CHUNK = 36, SLOW_MAX = 300, SLOW_MS = 12e3;
// What trades a day at least, in $M, for a stock to count as easy to trade. A feed of one exchange sees only a few percent of it.
export const liquid = () => ((process.env.ALPACA_STOCK_FEED || 'iex') === 'iex' ? 0.2 : 5);

// ---------- the store: a few hundred rows of JSON, read whole ----------
const put = (k, v, t = Date.now()) => run('INSERT INTO scan_store (k, v, at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at', k, JSON.stringify(v), t);
const take = async k => { const x = await one('SELECT v FROM scan_store WHERE k = ?', k); try { return x ? JSON.parse(x.v) : null; } catch { return null; } };
const takeAll = async prefix => { const out = {}; for (const x of await all('SELECT v FROM scan_store WHERE k >= ? AND k < ?', prefix, prefix + '~')) { try { Object.assign(out, JSON.parse(x.v)); } catch { /* one unreadable part is left out */ } await tick(); } return out; };
async function putAll(prefix, map, size, t) {
  const e = Object.entries(map), n = Math.ceil(e.length / size); for (let i = 0; i < n; i++) await put(prefix + String(i).padStart(4, '0'), Object.fromEntries(e.slice(i * size, (i + 1) * size)), t);
  await run('DELETE FROM scan_store WHERE k >= ? AND k < ?', prefix + String(n).padStart(4, '0'), prefix + '~');
}
export const metaOf = async () => (await take('meta')) || {};

// ---------- once a night ----------
/** The newest trading day whose prices are complete (an hour and a quarter after its close). */
export function fullDay(t = Date.now()) {
  const n = nyTime(t), s = sessionOf(n.day); if (s && n.minutes >= s.close + 75) return n.day;
  let d = addDays(n.day, -1); while (!isTradingDay(d)) d = addDays(d, -1); return d;
}
const FUND = /\b(ETFs?|ETNs?|fund|funds|iShares|ProShares|SPDR|Direxion|Index|Portfolio|WisdomTree|Invesco Q\w*|Vanguard)\b/i, SKIP = /\b(warrants?|rights?|preferred|preference|notes due|subordinated|debentures?)\b|%/i, UNITS = /\bunits?\b/i, REAL_UNITS = /common units|limited partner|depositary units/i;
/** The broker's list of assets → { SYM: { name, ex, cik, kind } }: what is listed on an exchange and can be traded. Warrants, rights, preferred shares and the like are left out. */
export function universe(assets, ciks = {}) {
  const out = {};
  for (const a of assets || []) {
    const s = String(a.symbol || '').toUpperCase(), ex = String(a.exchange || '').replace('NYSEARCA', 'ARCA'), name = String(a.name || s).replace(/\s+(Common Stock|Class [A-Z] Common Stock|Ordinary Shares?|Common Shares?)\b.*$/i, '').slice(0, 70);
    if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(s) || ex === 'OTC' || !ex || a.tradable === false || a.status === 'inactive' || SKIP.test(a.name || '') || (UNITS.test(a.name || '') && !REAL_UNITS.test(a.name || ''))) continue;
    const cik = ciks[s]?.cik ?? ciks[s.replace('.', '-')]?.cik ?? null; out[s] = { name, ex, cik, kind: FUND.test(a.name || '') || (!cik && (ex === 'ARCA' || ex === 'BATS')) ? 'fund' : 'stock' };
  }
  return out;
}
const dayMemo = new Map(), dayOf = t => { let d = dayMemo.get(t); if (!d) { if (dayMemo.size > 3000) dayMemo.clear(); dayMemo.set(t, d = nyTime(Date.parse(t)).day); } return d; };
/** Daily bars of one stock → what the scanner keeps: the last full day's figures and the state after it. */
export function digest(raw, day) {
  const b = (raw || []).map(x => ({ d: dayOf(x.t), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v })).filter(x => x.d <= day && x.c > 0); if (b.length < 22 || Date.parse(day) - Date.parse(b.at(-1).d) > 10 * DAY) return null;
  const f = figures(stateOf(b.slice(0, -1)), b.at(-1)); return f && { d: b.at(-1).d, f, S: stateOf(b) };
}
const LIQUID30 = 'SPY QQQ IWM AAPL MSFT NVDA AMZN GOOGL META TSLA AMD AVGO NFLX JPM BAC XOM PLTR MU INTC BA DIS UBER WMT KO PFE T F CSCO ORCL C'.split(' ');
let building = null; export const isBuilding = () => !!building;
/** deps make it testable: { assets(), bars(symbols, opts), ciks(), corporateActions() , pause } */
export function build(t = Date.now(), deps = {}) {
  if (building) return building;
  building = (async () => {
    const day = fullDay(t), pause = deps.pause ?? 500, bars = deps.bars || D.bars; if (!deps.bars && !D.dataEnabled()) return { ok: false, reason: 'no data source' };
    await put('building', { at: Date.now() });
    const lister = deps.assets || await (await import('./overnight.js')).platformAssetLister(), F = await import('./fundamentals.js'), ciks = await (deps.ciks || F.tickerCiks)().catch(() => ({}));
    let list = lister ? await lister().catch(() => null) : null; if (!list?.length) list = Object.entries(await (deps.listed || F.listedCompanies)().catch(() => ({}))).map(([symbol, x]) => ({ symbol, name: x.name, exchange: /nasdaq/i.test(x.exchange) ? 'NASDAQ' : /arca/i.test(x.exchange) ? 'ARCA' : /american|amex/i.test(x.exchange) ? 'AMEX' : /cboe|bats/i.test(x.exchange) ? 'BATS' : 'NYSE' }));
    const uni = universe(list, ciks), syms = Object.keys(uni).sort(), out = {}; if (!syms.length) return { ok: false, reason: 'no list of stocks' }; let failed = 0, inRow = 0;
    const start = new Date(Date.parse(day) - 385 * DAY).toISOString().slice(0, 10), end = new Date(Math.min(t - 16 * 60e3, nyAt(day, 1439))).toISOString();
    for (let i = 0; i < syms.length; i += CHUNK) {
      const part = syms.slice(i, i + CHUNK); let b = null;
      for (let k = 0; k < 2 && !b; k++) { b = await bars(part, { timeframe: '1Day', start, end, limit: 10000 }).catch(() => null); if (!b) await sleep(pause * 8); }
      if (!b) { failed += part.length; if (++inRow >= 6) throw bad('The price source stopped answering during the nightly build.', 503); continue; } inRow = 0;
      for (const s of part) { const x = digest(b[s], day); if (x) out[s] = { ...uni[s], ...x }; }
      await sleep(pause);
    }
    const n = Object.keys(out).length; if (n < Math.min(syms.length, 500) * 0.5) return { ok: false, reason: `only ${n} of ${syms.length} had prices` };
    // Splits of the next days: on that day the state is in the old price, so the stock keeps its last figures until the next build.
    const ca = await (deps.corporateActions || D.corporateActions)({ types: 'forward_split,reverse_split,unit_split,stock_dividend', start: day, end: addDays(day, 6), limit: 1000 }).catch(() => ({})), splits = {};
    for (const l of Object.values(ca || {})) for (const x of Array.isArray(l) ? l : []) for (const s of [x.symbol, x.old_symbol, x.new_symbol]) if (s && x.ex_date > day) splits[s] = x.ex_date;
    const was = await metaOf(), c = await bars(LIQUID30, { timeframe: '15Min', start: new Date(Date.parse(day) - 16 * DAY).toISOString(), end, limit: 10000 }).catch(() => ({}));
    const curve = volumeCurve(Object.fromEntries(Object.entries(c || {}).map(([s, l]) => [s, l.map(x => { const p = nyTime(Date.parse(x.t)); return { d: p.day, m: p.minutes, v: x.v }; })]))) || was.curve || null;
    await putAll('day:', out, 60, t); await put('meta', { ...was, day, at: Date.now(), n, failed, splits, curve, feed: process.env.ALPACA_STOCK_FEED || 'iex' });
    return { ok: true, day, n, failed };
  })().finally(async () => { building = null; await run("DELETE FROM scan_store WHERE k = 'building'").catch(() => {}); });
  return building;
}

// ---------- companies, once a week ----------
// [name, tag, unit, when]: when 0 = the last fiscal year, 1 = the one before, 'i' = the balance sheet at that year's end.
const TAGS = [['rev', 'Revenues', 'USD', 0], ['rev2', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'USD', 0], ['revP', 'Revenues', 'USD', 1], ['revP2', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'USD', 1], ['ni', 'NetIncomeLoss', 'USD', 0], ['op', 'OperatingIncomeLoss', 'USD', 0],
  ['eps', 'EarningsPerShareDiluted', 'USD-per-shares', 0], ['epsP', 'EarningsPerShareDiluted', 'USD-per-shares', 1], ['sh', 'WeightedAverageNumberOfDilutedSharesOutstanding', 'shares', 0], ['cfo', 'NetCashProvidedByUsedInOperatingActivities', 'USD', 0], ['capex', 'PaymentsToAcquirePropertyPlantAndEquipment', 'USD', 0],
  ['eq', 'StockholdersEquity', 'USD', 'i'], ['debt', 'LongTermDebt', 'USD', 'i'], ['debtNon', 'LongTermDebtNoncurrent', 'USD', 'i'], ['debtCur', 'LongTermDebtCurrent', 'USD', 'i'], ['float', 'EntityPublicFloat', 'USD', 'f']];
/** Every company's yearly figures from the SEC's all-company files. get(url) → JSON. A file that is missing leaves its figures empty. */
export async function refreshCompanies(t = Date.now(), deps = {}) {
  const I = await import('./institutions.js'), { fiscalYear, tickerCiks } = await import('./fundamentals.js'), get = deps.get || I.get, y = fiscalYear(t), pause = deps.pause ?? 250, f = {}; let ok = 0;
  const frame = async (tag, unit, period, tax = 'us-gaap') => { await sleep(pause); const d = await get(`${I.secData()}/api/xbrl/frames/${tax}/${tag}/${unit}/${period}.json`).catch(() => null), m = {}; if (d?.data?.length) ok++; for (const x of d?.data || []) m[x.cik] = x.val; return m; };
  for (const [name, tag, unit, when] of TAGS) {
    if (when === 'i') { f[name] = {}; for (const p of [`CY${y}Q1I`, `CY${y}Q2I`, `CY${y}Q3I`, `CY${y}Q4I`]) Object.assign(f[name], await frame(tag, unit, p)); } // a fiscal year can end in any quarter: the latest wins
    else if (when === 'f') { f[name] = {}; for (const p of [`CY${y - 1}Q4I`, `CY${y}Q1I`, `CY${y}Q2I`, `CY${y}Q3I`]) Object.assign(f[name], await frame(tag, unit, p, 'dei')); }
    else f[name] = await frame(tag, unit, `CY${y - when}`);
  }
  f.dps = []; for (let k = 0; k < 10; k++) f.dps.push(await frame('CommonStockDividendsPerShareDeclared', 'USD-per-shares', `CY${y - k}`));
  if (ok < 6) return { ok: false, reason: 'The SEC files are not answering' };
  const ciks = [...new Set(Object.values(await (deps.ciks || tickerCiks)()).map(x => x.cik))], out = {}; let i = 0;
  for (const cik of ciks) { const v = yearly(f, cik); if (Object.keys(v).length) out[cik] = v; if (++i % 500 === 0) await tick(); }
  await putAll('fd:', out, 400, t); await put('meta', { ...(await metaOf()), at: Date.now(), fdAt: t, fdYear: y }); return { ok: true, n: Object.keys(out).length, year: y };
}
/** Industry and the date of the last annual report, one company at a time (the most traded first), a few minutes a night. */
export async function refreshIndustries(t = Date.now(), { limit = 60, get, pause = 250 } = {}) {
  const I = await import('./institutions.js'), read = get || I.get, M = await load(), co = await takeAll('co:'), due = [...M.rows.values()].filter(r => r.kind === 'stock' && r.cik && !(t - (co[r.cik]?.at || 0) < 120 * DAY)).sort((a, b) => (co[a.cik] ? 1 : 0) - (co[b.cik] ? 1 : 0) || (b.f.dollars || 0) - (a.f.dollars || 0)).slice(0, limit); let n = 0;
  for (const r of due) {
    const d = await read(`${I.secData()}/submissions/CIK${String(r.cik).padStart(10, '0')}.json`).catch(e => (e.status === 404 ? {} : null)); if (!d) break;
    const q = d.filings?.recent || {}, i = (q.form || []).findIndex(x => /^(10-K|20-F|40-F)/.test(x)); co[r.cik] = { at: t, ind: d.sicDescription ? String(d.sicDescription).slice(0, 60) : null, sec: sectorOfSic(d.sic), filed: i >= 0 ? q.filingDate?.[i] || null : null }; n++; await sleep(pause);
  }
  if (n) { await putAll('co:', co, 400, t); await put('meta', { ...(await metaOf()), at: Date.now() }); } return { n, left: due.length === limit };
}

// ---------- options, a few times a day (S-16) ----------
const mid = a => { const s = a.filter(x => x != null && Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[(s.length - 1) >> 1] : null; }, r2 = x => (x == null ? null : +x.toFixed(2));
/** One underlying's contracts → its totals, the usual spread near the price, its 30-day volatility and its most traded contracts. */
export function optionRead(contracts, spot, t = Date.now()) {
  const spr = c => (c.bid > 0 && c.ask >= c.bid ? (c.ask - c.bid) / ((c.ask + c.bid) / 2) * 100 : null), near = contracts.filter(c => Math.abs(c.strike / spot - 1) <= 0.05), dte = c => (Date.parse(c.expiration) - t) / DAY, atm = near.filter(c => c.iv > 0 && dte(c) >= 14 && dte(c) <= 45).sort((a, b) => Math.abs(dte(a) - 30) - Math.abs(dte(b) - 30) || Math.abs(a.strike - spot) - Math.abs(b.strike - spot)).slice(0, 4);
  const oi = contracts.some(c => c.openInterest != null) ? contracts.reduce((a, c) => a + (c.openInterest || 0), 0) : null;
  return { vol: contracts.reduce((a, c) => a + (c.volume || 0), 0), oi, spread: r2(mid(near.map(spr))), iv: atm.length ? r2(atm.reduce((a, c) => a + c.iv, 0) / atm.length * 100) : null, top: contracts.filter(c => c.volume > 0 && spr(c) != null).sort((a, b) => b.volume - a.volume).slice(0, 5).map(c => ({ c: c.symbol, type: c.type, strike: c.strike, exp: c.expiration, vol: c.volume, oi: c.openInterest ?? null, spread: r2(spr(c)), iv: c.iv ? r2(c.iv * 100) : null })) };
}
export const ivRank = hist => { const v = (hist || []).map(x => x[1]); if (v.length < 60) return null; const lo = Math.min(...v), hi = Math.max(...v); return hi > lo ? Math.round((v.at(-1) - lo) / (hi - lo) * 100) : null; };
async function openInterest(sym, t) {
  if (!process.env.ALPACA_KEY_ID || !process.env.ALPACA_SECRET) return {}; const { URLS, request } = await import('../alpaca/http.js'), out = {}; let token;
  for (let i = 0; i < 3; i++) { const d = await request(URLS.trading(false), '/v2/options/contracts', { auth: { keys: [process.env.ALPACA_KEY_ID, process.env.ALPACA_SECRET] }, query: { underlying_symbols: sym, status: 'active', expiration_date_lte: new Date(t + 45 * DAY).toISOString().slice(0, 10), limit: 10000, page_token: token }, timeout: 15000 }); for (const c of d.option_contracts || []) if (c.open_interest != null) out[c.symbol] = +c.open_interest; token = d.next_page_token; if (!token) break; }
  return out;
}
export async function refreshOptions(t = Date.now(), { max = 120, chain, oi, pause = 600 } = {}) {
  const M = await load(), was = (await take('opt')) || {}, day = fullDay(t), exp = new Date(t + 45 * DAY).toISOString().slice(0, 10), list = [...M.rows.values()].filter(r => r.f.price >= 5).sort((a, b) => (b.f.dollars || 0) - (a.f.dollars || 0)).slice(0, max), out = {}; let fail = 0;
  for (const r of list) {
    const c = await (chain || D.optionChain)(r.s).catch(() => null); if (!c) { if (was[r.s]) out[r.s] = was[r.s]; if (++fail >= 6) break; await sleep(pause); continue; } if (!c.contracts.length) { await sleep(pause); continue; }
    const got = await (oi || openInterest)(r.s, t).catch(() => ({})), x = optionRead(c.contracts.filter(k => k.expiration <= exp).map(k => ({ ...k, openInterest: k.openInterest ?? got[k.symbol] ?? null })), r.f.price, t), h = (was[r.s]?.hist || []).filter(k => k[0] !== day); if (x.iv != null) h.push([day, x.iv]);
    out[r.s] = { ...x, at: t, hist: h.slice(-252) }; await sleep(pause);
  }
  if (!Object.keys(out).length) return { ok: false }; await put('opt', { ...was, ...out }); await put('meta', { ...(await metaOf()), at: Date.now(), optAt: t }); return { ok: true, n: Object.keys(out).length };
}

// ---------- in memory ----------
let kept = null, loading = null, usedAt = 0;
/** Everything of the last build, read once and kept until a newer build (or 30 quiet minutes). */
export async function load() {
  usedAt = Date.now(); if (kept && Date.now() - kept.checked < 30e3) return kept; if (loading) return loading;
  loading = (async () => {
    const meta = await metaOf(); if (kept && kept.meta.at === meta.at) { kept.checked = Date.now(); return kept; }
    const [days, fd, co, opt, divs] = [await takeAll('day:'), await takeAll('fd:'), await takeAll('co:'), (await take('opt')) || {}, await all('SELECT symbol, dps, payout, growth, freq, next_ex FROM div_scan').catch(() => [])], div = new Map(divs.map(x => [x.symbol, x])), rows = new Map(); let i = 0;
    const { sectorOf } = await import('../wealth/portfoliorisk.js');
    for (const [s, x] of Object.entries(days)) {
      const y = x.kind === 'stock' && x.cik ? fd[x.cik] || null : null, k = x.kind === 'stock' && x.cik ? co[x.cik] || null : null, v = div.get(s), o = opt[s], known = sectorOf(s);
      const base = { s, name: x.name, exchange: x.ex, kind: x.kind, sector: C.SECTORS.includes(known) ? known : k?.sec || null, industry: k?.ind || null, filed: k?.filed || null, ...(y ? { revGrowth: y.revGrowth, epsGrowth: y.epsGrowth, opMargin: y.opMargin, netMargin: y.netMargin, debtEquity: y.debtEquity, fcf: y.fcf, roe: y.roe, float: y.float, divYears: y.divYears } : {}), ...(v ? { payout: v.payout, divGrowth: v.growth, freq: v.freq } : {}), ...(o ? { optVol: o.vol, optOi: o.oi, optSpread: o.spread, iv: o.iv, ivRank: ivRank(o.hist) } : {}) };
      rows.set(s, { s, kind: x.kind, cik: x.cik, base, fd: { ...(y || {}), dps: v?.dps }, nextEx: v?.next_ex || null, d: x.d, f: x.f, S: x.S }); if (++i % 1000 === 0) await tick();
    }
    composed = null; return (kept = { meta, rows, checked: Date.now(), opt });
  })().finally(() => { loading = null; });
  return loading;
}
setInterval(() => { if (kept && Date.now() - usedAt > 30 * 60e3) { kept = null; composed = null; } }, 5 * 60e3).unref?.();
export const forget = () => { kept = null; composed = null; };

// ---------- now ----------
const slim = x => ({ o: x.dailyBar?.o, h: x.dailyBar?.h, l: x.dailyBar?.l, c: x.dailyBar?.c, v: x.dailyBar?.v, d: x.dailyBar?.t ? dayOf(x.dailyBar.t) : null, pd: x.prevDailyBar?.t ? dayOf(x.prevDailyBar.t) : null, p: x.latestTrade?.p, t: x.latestTrade?.t ? Date.parse(x.latestTrade.t) : 0, b: x.latestQuote?.bp, a: x.latestQuote?.ap });
async function wholeSnapshot(symbols, snapshots) {
  const out = {}, parts = []; for (let i = 0; i < symbols.length; i += 400) parts.push(symbols.slice(i, i + 400)); let bads = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let p; (p = parts.shift());) { const x = await snapshots(p).catch(() => null); if (!x) { bads++; continue; } for (const [s, v] of Object.entries(x)) if (v) out[s] = slim(v); } }));
  if (!Object.keys(out).length) throw bad('Live prices are not answering right now.', 503); return { snaps: out, partial: bads > 0 };
}
/** One stock's figures now: today's bar over the state, the trades before the open, or the last full day. */
export function rowNow(r, q, x) {
  let f = r.f, live = false; const ok = q && x.splits?.[r.s] !== x.today;
  if (ok && q.d > r.S.d && q.pd === r.S.d && q.c > 0) { const own = x.open ? x.share : 1, bar = { o: q.o, h: q.h, l: q.l, c: x.open && q.p > 0 && q.t >= x.start ? q.p : q.c, v: q.v }; f = figures(r.S, bar, { share: own }) || f; live = true; }
  else if (ok && x.pre && q.d === r.S.d && q.t >= x.start && q.p > 0) { f = figures(r.S, { o: q.p, h: q.p, l: q.p, c: q.p, v: null }, { pre: true }) || f; live = true; }
  const spread = ok && x.open && q.b > 0 && q.a >= q.b ? +((q.a - q.b) / ((q.a + q.b) / 2) * 100).toFixed(2) : null, ex = r.nextEx && r.nextEx >= x.today ? Math.round((Date.parse(r.nextEx) - Date.parse(x.today)) / DAY) : null;
  return { ...r.base, ...f, ...atPrice(r.fd, f.price), spread, exDays: ex, live, day: live ? x.today : r.d };
}
let composed = null;
export async function fast() { const { legalGate } = await import('../core/legal-gates.js'), L = await import('./datalicense.js'); return legalGate('dataLicensing') && (await L.licensedFeeds().catch(() => [])).length > 0; }
/** Every stock's figures as of now, shared by all members on this server. */
export async function market(t = Date.now(), { snapshots = D.snapshots, everyMs } = {}) {
  const M = await load(); if (!M.rows.size) return null;
  const n = nyTime(t), s = sessionOf(n.day), open = !!s && n.minutes >= s.open && n.minutes < s.close, pre = !!s && n.minutes >= 240 && n.minutes < s.open, after = !!s && n.minutes >= s.close, need = open || pre || (after && M.meta.day < n.day);
  const every = everyMs ?? (open || pre ? (await fast() ? 55e3 : 270e3) : 30 * 60e3); let q = null, at = null, note = null;
  if (need) try { const got = await sharedSoon('marketsnap', every, open ? 30e3 : 300e3, () => wholeSnapshot([...M.rows.keys()], snapshots), { wait: 9000, keep: 20 * 60e3 }); q = got.v; at = got.at; if (got.late) note = 'Live prices are late right now, so these are a few minutes old.'; } catch { note = 'Live prices are not answering right now. These are the figures of the last full day.'; }
  const key = `${M.meta.at}|${at}|${open}|${pre}|${n.day}`; if (composed?.key === key) return { ...composed.v, note };
  const x = { today: n.day, open, pre, share: open ? shareAt(M.meta.curve, n.minutes, s.close) : 1, start: s ? nyAt(n.day, pre ? 240 : s.open) : 0, splits: M.meta.splits }, rows = []; let i = 0;
  for (const r of M.rows.values()) { rows.push(rowNow(r, q?.snaps[r.s], x)); if (++i % 800 === 0) await tick(); }
  const v = { rows, by: new Map(rows.map(r => [r.s, r])), at: at || M.meta.at, day: q ? n.day : M.meta.day, phase: open ? 'open' : pre ? 'pre' : after ? 'after' : 'closed', live: !!q, partial: !!q?.partial, fdYear: M.meta.fdYear || null, optAt: M.meta.optAt || null }; composed = { key, v }; return { ...v, note };
}

// ---------- conditions that read price bars ----------
const LRU = new Map(), keepBars = (k, v) => { LRU.delete(k); LRU.set(k, { v, at: Date.now() }); while (LRU.size > 700) LRU.delete(LRU.keys().next().value); return v; };
/** Bars of many stocks on one timeframe: { SYM: [{ t, o, h, l, c, v }] }, oldest first. */
export async function barsOf(symbols, tf, userId, deps = {}) {
  const out = {}, miss = [], ttl = tf === '1Day' || tf === '1Week' ? 5 * 60e3 : 60e3; for (const s of symbols) { const k = LRU.get(tf + s); if (k && Date.now() - k.at < ttl) out[s] = k.v; else miss.push(s); } if (!miss.length) return out;
  const map = l => l.map(x => ({ t: typeof x.t === 'number' ? x.t : Date.parse(x.t), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0 }));
  // Closing prices from the general price source, for a short list the feed has no history for.
  const closes = async list => { if (tf !== '1Day' || list.length > 60) return out; const { getBars } = await import('../trading/brokers.js'); for (const s of list) { try { const b = await getBars(s, new Date(Date.now() - 730 * DAY).toISOString().slice(0, 10), userId); out[s] = Object.assign(b.closes.map((c, i) => ({ t: Date.parse(b.dates[i]), o: c, h: c, l: c, c, v: 0 })), { src: b.source || 'close' }); } catch { /* no history for this one */ } } return out; };
  if (!deps.bars && !D.dataEnabled()) return closes(miss);
  const info = tfInfo(tf), days = tf === '1Day' ? 480 : tf === '1Week' ? 1500 : Math.min(120, Math.max(8, Math.ceil(info.min * 320 / 390 * 1.6))), per = tf === '1Day' ? 330 : tf === '1Week' ? 215 : days * 0.7 * 960 / info.min, size = Math.max(1, Math.min(100, Math.floor(45000 / per))), start = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
  const parts = []; for (let i = 0; i < miss.length; i += size) parts.push(miss.slice(i, i + size));
  await Promise.all([0, 1, 2].map(async () => { for (let p; (p = parts.shift());) { const b = await (deps.bars || D.bars)(p, { timeframe: tf, start, limit: 10000 }).catch(() => null); for (const s of p) if (b?.[s]?.length) out[s] = keepBars(tf + s, map(b[s])); } }));
  return deps.bars ? out : closes(miss.filter(s => !(out[s]?.length >= 22)));
}
const tfsOf = c => (c.ind ? [c.ind.tf, c.ind.tfb].filter(Boolean) : c.open ? ['5Min'] : [c.tf || '1Day']);
/** One condition on one stock: true, false, or null when there are too few bars. bars(tf) → its bars. Crossings, shapes and scripts are read on finished bars, so a match does not vanish while a bar is still forming. */
export function slowTest(c, sym, bars, t = Date.now()) {
  const done = tf => { const b = bars(tf) || [], info = tfInfo(tf); return b.length && forming(b.at(-1), info, sym, t) ? b.slice(0, -1) : b; };
  if (c.ind) {
    const x = c.ind, cross = x.op === 'up' || x.op === 'down' || x.div, A = cross ? done(x.tf) : bars(x.tf) || [], B = x.tfb ? bars(x.tfb) || [] : A; if (A.length < 3 || B.length < 1) return null;
    if (x.div) { const l = (compute('rsi', A, { ...x.a.params, divergence: 1 }).marks || []).filter(m => m.up === (x.div === 'bull')); return l.some(m => m.seen >= A.length - 3); }
    const line = (s, b) => (s.price ? b.map(k => k.c) : 'v' in s ? null : compute(s.id, b, s.params).lines[s.line]?.values), a = line(x.a, A), b = 'v' in x.b ? x.b.v : line(x.b, B); if (!a || b == null) return null;
    if (cross) return crossings(a, b).some(m => m.up === (x.op === 'up') && m.i === A.length - 1); const p = a.at(-1), q = typeof b === 'number' ? b : b.at(-1); return p == null || q == null ? null : x.op === 'above' ? p > q : p < q;
  }
  if (c.candle) { const b = done(c.tf).slice(-40); return b.length < 12 ? null : detect(b, b.length - 1).some(p => p.i === b.length - 1 && p.name === c.candle); }
  if (c.pat) { const b = done(c.tf).slice(-140); return b.length < 40 ? null : shapes(b).some(p => p.key === c.pat && p.to >= b.length - 15); }
  if (c.line) {
    const b = (bars('1Day') || []).slice(-160), n = b.length - 1; if (n < 40) return null; const L = trendlines(b.slice(0, -1)).find(l => l.kind === (c.line === 'up' ? 'resistance' : 'support')); if (!L) return false;
    const slope = (L.b.p - L.a.p) / (L.b.i - L.a.i), at = i => L.a.p + slope * (i - L.a.i); return c.line === 'up' ? b[n - 1].c <= at(n - 1) && b[n].c > at(n) : b[n - 1].c >= at(n - 1) && b[n].c < at(n);
  }
  if (c.open) {
    const day = nyTime(t).day, s = sessionOf(day), b = bars('5Min') || []; if (!s || sym.includes('/')) return null; const from = nyAt(day, s.open), to = from + c.open * 60e3; if (t < to) return null;
    const first = b.filter(x => x.t >= from && x.t < to), last = b.filter(x => x.t >= from).at(-1); if (!first.length || !last || last.t < to) return null; return c.dir === 'up' ? last.c > Math.max(...first.map(x => x.h)) : last.c < Math.min(...first.map(x => x.l));
  }
  if (c.rule) { const p = (bars(c.tf || '1Day') || []).map(x => x.c); return p.length < 30 ? null : compile(c.rule, p).every(fn => fn(p.length - 1)); }
  if (c.script) { const b = done(c.tf); return b.length < 30 ? null : firing(runScript(c.script, b)).length > 0; }
  return null;
}
/** A rule or a script that can't be read is refused at once with its own message, before any price is asked for. */
export function checkText(spec) {
  const p = Array.from({ length: 300 }, (_, i) => 100 + (i % 5)), b = p.map((c, i) => ({ t: Date.UTC(2025, 0, 1) + i * DAY, o: c, h: c + 1, l: c - 1, c, v: 1000 }));
  for (const c of C.conds(spec.where)) { try { if (c.rule) compile(c.rule, p); if (c.script && !runScript(c.script, b).alerts.length) throw bad('The script needs an alertcondition() line. The scan matches when it is true.'); } catch (e) { throw bad(e.message); } }
  return spec;
}

// ---------- a scan ----------
async function symbolsOf(spec, userId) {
  if (spec.list === 'custom') return spec.symbols;
  if (spec.list === 'watch') { const { getSetting } = await import('../core/settings.js'); return ((await getSetting(userId, 'marketWatch', ['AAPL', 'MSFT', 'NVDA'])) || []).slice(0, 60); }
  if (spec.list === 'held') { const { accountSummary } = await import('../trading/brokers.js'), a = await accountSummary(userId, 'paper'); return (a.positions || []).map(p => p.symbol).filter(s => /^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{3,4})?$/.test(s)).slice(0, 60); }
  if (spec.list === 'leveraged') return (await import('../trading/leveraged.js')).symbols().slice(0, 60);
  return (await import('./scanner.js')).UNIVERSES[spec.list].symbols;
}
/** Rows of a short list. What the nightly build doesn't hold (crypto, a new listing, a server without the build) is worked out from its bars. */
/** The figures of a short list, whether or not its symbols are in the whole-market build. */
export async function listRows(symbols, m, userId, t, deps) {
  const out = [], miss = []; for (const s of symbols) { const r = m?.by.get(s); if (r) out.push(r); else miss.push(s); } if (!miss.length) return { rows: out, source: null };
  const b = await barsOf(miss, '1Day', userId, deps), n = nyTime(t), s = sessionOf(n.day), open = !!s && n.minutes >= s.open && n.minutes < s.close, { sectorOf } = await import('../wealth/portfoliorisk.js'); let source = null;
  for (const sym of miss) {
    const src = b[sym]?.src, real = !src; if (src === 'synthetic') source = 'sample';
    const x = (b[sym] || []).map(k => ({ ...k, v: real ? k.v : null, d: new Date(k.t).toISOString().slice(0, 10) })); if (x.length < 22) continue; const last = x.at(-1), part = forming(last, tfInfo('1Day'), sym, t), utc = new Date(t), share = !part ? 1 : sym.includes('/') ? Math.max(0.02, (utc.getUTCHours() * 60 + utc.getUTCMinutes()) / 1440) : open ? shareAt(m?.curve, n.minutes, s.close) : 1, f = figures(stateOf(x.slice(0, -1)), last, { share }); if (!f) continue;
    const sec = sectorOf(sym); out.push({ s: sym, name: sym, exchange: null, kind: null, sector: C.SECTORS.includes(sec) ? sec : null, ...f, live: part, day: last.d });
  }
  return { rows: out, source };
}
/** Runs a checked scan. limit: rows given back; countOnly: only how many match, and for conditions on bars how many are still to be read. */
export async function runScan(spec, { userId = null, limit = 100, countOnly = false, t = Date.now(), deps = {} } = {}) {
  checkText(spec); const m = await market(t, deps).catch(e => { if (C.isWhole(spec)) throw e; return null; }); let rows, source = null;
  if (C.isWhole(spec)) { if (!m) return { building: true, total: 0, looked: 0, rows: [], message: 'The whole-market list is being prepared. It takes a few minutes the first time. Short lists work now.' }; rows = spec.list === 'market' ? m.rows : m.rows.filter(r => r.kind === (spec.list === 'funds' ? 'fund' : 'stock')); }
  else { const l = await symbolsOf(spec, userId); if (!l.length) return { total: 0, looked: 0, rows: [], message: spec.list === 'held' ? 'You have no positions in the practice account.' : 'This list has no symbols yet.' }; ({ rows, source } = await listRows(l, m, userId, t, deps)); if (!rows.length) return { total: 0, looked: 0, rows: [], source, message: 'No price history is available for this list right now.' }; }
  const hits = [], open = []; for (const r of rows) { const x = C.meets(spec.where, r); if (x === true) hits.push(r); else if (x === undefined) open.push(r); }
  const slowCs = C.conds(spec.where).filter(C.isSlow), base = { looked: rows.length, at: m?.at || Date.now(), day: rows[0]?.day || m?.day || null, phase: m?.phase || 'closed', live: !!m?.live, note: m?.note || null, partial: m?.partial || false, source, fdYear: m?.fdYear || null };
  if (countOnly) return { ...base, total: hits.length, toRead: open.length };
  let read = null, unread = []; const truth = new Map();
  if (open.length) {
    C.sorted(open, { f: 'dollars', dir: 'down' }); const max = slowCs.some(c => c.script) ? SLOW_MAX / 2 : SLOW_MAX, cand = open.slice(0, max), end = Date.now() + SLOW_MS, sets = {}; let checked = 0;
    for (const tf of new Set(slowCs.flatMap(tfsOf))) sets[tf] = await barsOf(cand.map(r => r.s), tf, userId, deps);
    for (const r of cand) {
      if (Date.now() > end) break; const got = new Map(), ask = c => { if (!got.has(c)) { let v = null; try { v = slowTest(c, r.s, tf => sets[tf]?.[r.s], t); } catch { /* a script that fails on this stock does not match it */ } got.set(c, v === true); } return got.get(c); };
      if (C.meets(spec.where, r, ask) === true) { hits.push(r); truth.set(r.s, got); } if (++checked % 10 === 0) await tick();
    }
    read = { checked, of: open.length }; unread = open.slice(checked).map(r => r.s);
  }
  C.sorted(hits, spec.sort);
  const why = r => C.conds(spec.where).filter(c => (C.isSlow(c) ? truth.get(r.s)?.get(c) : C.test(c, r) === true)).map(c => ('f' in c ? `${C.FIELDS[c.f].name} ${C.show(c.f, r[c.f])}` : C.condText(c))).slice(0, 8);
  const list = hits.slice(0, limit), cols = spec.cols, extra = cols.includes('preVol') ? await preVolume(list.slice(0, 60).map(r => r.s), t, deps).catch(() => ({})) : null;
  return { ...base, total: hits.length, read, unread, symbols: hits.map(r => r.s), rows: list.map(r => ({ s: r.s, name: r.name, kind: r.kind, price: r.price, change: r.change, ...Object.fromEntries(cols.map(c => [c, extra && c === 'preVol' ? extra[r.s] ?? null : r[c] ?? null])), why: why(r) })) };
}
/** Shares traded before today's open (from 4:00 AM New York time) on this price feed, for the rows shown (S-06). */
async function preVolume(symbols, t, deps) {
  const n = nyTime(t), s = sessionOf(n.day); if (!symbols.length || !s || n.minutes < 240) return {}; const from = nyAt(n.day, 240), to = nyAt(n.day, s.open); if (!deps.bars && !D.dataEnabled()) return {};
  return shared(`prevol:${n.day}:${n.minutes < s.open ? Math.floor(n.minutes / 5) : 'x'}:${symbols.join(',')}`, 280e3, 0, async () => { const b = await (deps.bars || D.bars)(symbols, { timeframe: '5Min', start: new Date(from).toISOString(), end: new Date(Math.min(to - 1, t)).toISOString(), limit: 10000 }); return Object.fromEntries(symbols.map(x => [x, (b[x] || []).filter(k => Date.parse(k.t) >= from && Date.parse(k.t) < to).reduce((a, k) => a + (k.v || 0), 0)])); });
}

// ---------- the market at a glance (S-18) and option contracts (S-16) ----------
export function breadthOf(rows) {
  const l = rows.filter(r => r.kind === 'stock' && r.price >= 1), n = f => l.filter(f).length, share = k => { const a = l.filter(r => r[k] != null); return a.length ? Math.round(a.filter(r => r[k] > 0).length / a.length * 100) : null; }, vol = f => l.filter(f).reduce((a, r) => a + (r.volume || 0) * r.price, 0), up = vol(r => r.change > 0), down = vol(r => r.change < 0);
  return { stocks: l.length, up: n(r => r.change > 0), down: n(r => r.change < 0), newHighs: n(r => r.newHigh === 1), newLows: n(r => r.newLow === 1), above50: share('sma50'), above200: share('sma200'), upVolume: up + down > 0 ? Math.round(up / (up + down) * 100) : null,
    sectors: C.SECTORS.map(name => { const s = l.filter(r => r.sector === name); return { name, stocks: s.length, highs: s.filter(r => r.newHigh === 1).length, lows: s.filter(r => r.newLow === 1).length, up: s.length ? Math.round(s.filter(r => r.change > 0).length / s.length * 100) : null }; }).filter(s => s.stocks >= 5) };
}
export async function contracts({ maxSpread = 10, minOi = 0, type = 'any' } = {}) {
  const M = await load(), out = []; for (const [s, x] of Object.entries(M.opt || {})) for (const c of x.top || []) if (c.spread <= maxSpread && (c.oi ?? 0) >= minOi && (type === 'any' || c.type === type)) out.push({ s, ...c });
  return { rows: out.sort((a, b) => b.vol - a.vol).slice(0, 100), at: M.meta.optAt || null, underlyings: Object.keys(M.opt || {}).length };
}

// ---------- the job (every 10 minutes, src/core/jobs.js) ----------
let busy = false, triedAt = 0;
/** Starts what is due and returns at once: a build takes minutes and must never hold up orders and alerts. */
export async function runMarketScan(t = Date.now(), { wait = false } = {}) {
  if (!D.dataEnabled() || busy) return 0; const meta = await metaOf(), other = await take('building'); if (other && Date.now() - other.at < 25 * 60e3) return 0;
  const n = nyTime(t), stale = meta.day !== fullDay(t), hours = n.minutes < 540 || n.minutes >= 1035 || !stockSession(t), optDue = isTradingDay(n.day) && ((n.minutes >= 720 && n.minutes < 900 && !(meta.optAt >= nyAt(n.day, 720))) || (n.minutes >= 990 && !(meta.optAt >= nyAt(n.day, 990))));
  const work = stale && (hours || !meta.day) && Date.now() - triedAt > 30 * 60e3 ? async () => { triedAt = Date.now(); return build(t); } : meta.day && hours && !(t - (meta.fdAt || 0) < 7 * DAY) && Date.now() - triedAt > 30 * 60e3 ? async () => { triedAt = Date.now(); return refreshCompanies(t); } : meta.day && optDue ? () => refreshOptions(t) : meta.day && hours ? () => refreshIndustries(t) : null;
  if (!work) return 0; busy = true;
  const p = work().then(r => { console.log(JSON.stringify({ src: 'marketscan', ...r })); }, e => console.warn(JSON.stringify({ src: 'marketscan', event: 'failed', reason: e.message }))).finally(() => { busy = false; }); if (wait) await p; return 1;
}
