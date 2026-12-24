// What a fund holds, from its latest public SEC N-PORT report (registry M-10, INVEST-01): the top
// holdings with their share of the fund, how many holdings there are, the split by kind (stocks, bonds,
// cash, other funds) and US versus other countries, the fund's net assets and the date of the report.
// N-PORT is free public data on EDGAR. Funds file it every month, but the SEC makes only the last month
// of each quarter public, about 60 days later, so the holdings are a few months old: the page says so.
// Only the funds in the fund table (src/wealth/invest.js FUNDS) can be looked up, so a member can't make
// the server fetch arbitrary filings. Each result is kept for a week.
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';
import { dbCached } from '../core/memo.js';
import { secWww, secCached, companySubmissions, get as secGet } from './institutions.js';
import { FUNDS } from '../wealth/invest.js';
import { accountSummary } from '../trading/brokers.js';

const UA = () => ({ 'User-Agent': `Brightolio ${process.env.SEC_CONTACT || process.env.ADMIN_EMAIL || 'support@quantpocket.app'}`, Accept: 'application/json, application/atom+xml, text/xml, */*' });
async function fetchSec(path, type, timeout = 20000) {
  const r = await fetch(secWww() + path, { headers: UA(), signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw Object.assign(new Error(`SEC EDGAR answered ${r.status}`), { status: r.status === 404 ? 404 : 502 });
  return type === 'json' ? r.json() : r.text();
}

// Kinds of holding (N-PORT assetCat and issuerCat) in plain words.
const KIND = { EC: 'Stocks', EP: 'Stocks', DBT: 'Bonds', 'ABS-MBS': 'Bonds', 'ABS-ABCP': 'Bonds', 'ABS-CBDO': 'Bonds', 'ABS-O': 'Bonds', LON: 'Bonds', STIV: 'Cash and short-term', RA: 'Cash and short-term' };
const kindOf = (asset, issuer) => issuer === 'RF' ? 'Other funds' : KIND[asset] || (/^D/.test(asset || '') ? 'Derivatives' : 'Other');
const tag = (xml, name) => { const m = new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`, 'i').exec(xml); return m ? m[1].trim() : null; };
const attr = (xml, name) => { const m = new RegExp(`<(?:\\w+:)?${name}\\s+value="([^"]*)"`, 'i').exec(xml); return m ? m[1].trim() : null; };
const unxml = s => String(s ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'");
const r2 = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

// The N-PORT report (primary_doc.xml) to the summary the page shows. Pure: tested with a fixture.
export function parseNport(xml, top = 15) {
  xml = String(xml);
  const gen = /<(?:\w+:)?genInfo>([\s\S]*?)<\/(?:\w+:)?genInfo>/i.exec(xml)?.[1] || '', fund = /<(?:\w+:)?fundInfo>([\s\S]*?)<\/(?:\w+:)?fundInfo>/i.exec(xml)?.[1] || '';
  const rows = [];
  for (const m of xml.matchAll(/<(?:\w+:)?invstOrSec>([\s\S]*?)<\/(?:\w+:)?invstOrSec>/gi)) {
    const x = m[1], pct = +tag(x, 'pctVal');
    if (!Number.isFinite(pct)) continue;
    const ids = /<(?:\w+:)?identifiers>([\s\S]*?)<\/(?:\w+:)?identifiers>/i.exec(x)?.[1] || '';
    const cusip = tag(x, 'cusip'), isin = attr(ids, 'isin');
    rows.push({ name: unxml(tag(x, 'name') || tag(x, 'title') || 'Unnamed'), title: unxml(tag(x, 'title') || ''), ticker: attr(ids, 'ticker'), pct, value: +tag(x, 'valUSD') || 0,
      key: /^(?!0{9})[0-9A-Z]{9}$/i.test(cusip || '') ? cusip.toUpperCase() : /^[A-Z]{2}[0-9A-Z]{10}$/i.test(isin || '') ? isin.toUpperCase().slice(2, 11) : null,
      kind: kindOf(tag(x, 'assetCat'), tag(x, 'issuerCat')), country: tag(x, 'invCountry') });
  }
  if (!rows.length) throw Object.assign(new Error('No holdings in this report'), { status: 502 });
  const split = (key) => { const o = {}; for (const r of rows) o[key(r)] = (o[key(r)] || 0) + r.pct; return Object.entries(o).map(([name, pct]) => ({ name, pct: r2(pct) })).filter(x => Math.abs(x.pct) >= 0.01).sort((a, b) => b.pct - a.pct); };
  const sorted = [...rows].sort((a, b) => b.pct - a.pct), longs = sorted.filter(r => r.pct > 0);
  return {
    fund: unxml(tag(gen, 'seriesName') || ''), registrant: unxml(tag(gen, 'regName') || ''), seriesId: tag(gen, 'seriesId'),
    reportDate: tag(gen, 'repPdDate'), netAssets: +tag(fund, 'netAssets') || null, count: rows.length,
    top: sorted.slice(0, top).map(r => ({ name: r.name, ticker: /^[A-Z.]{1,6}$/.test(r.ticker || '') ? r.ticker : null, pct: r2(r.pct), kind: r.kind })),
    top10Pct: r2(longs.slice(0, 10).reduce((a, r) => a + r.pct, 0)),
    kinds: split(r => r.kind), countries: split(r => (r.country === 'US' ? 'United States' : r.country ? 'Other countries' : 'Not stated')),
    // Every long holding, for the overlap between two funds: [id, share %, name, ticker]. The id is the
    // CUSIP (or the CUSIP inside the ISIN), else the ticker, else the name, so the same company matches.
    weights: longs.map(r => [r.key || (/^[A-Z.]{1,6}$/.test(r.ticker || '') ? 'T:' + r.ticker : 'N:' + r.name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()), r2(r.pct, 4), r.name, /^[A-Z.]{1,6}$/.test(r.ticker || '') ? r.ticker : null]),
  };
}

// The newest N-PORT filing of a fund series, from EDGAR's filing list (Atom) for the series ID. Only an
// EDGAR archive path is followed.
export function latestFilingPath(atom) {
  for (const m of String(atom).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    if ((tag(m[1], 'filing-type') || '') !== 'NPORT-P') continue;
    const href = tag(m[1], 'filing-href') || '', p = /\/Archives\/edgar\/data\/\d+\/\d{18}\//.exec(href);
    if (p) return p[0];
    const acc = /(\d{10})-(\d{2})-(\d{6})-index/.exec(href), cik = /\/data\/(\d+)\//.exec(href);
    if (acc && cik) return `/Archives/edgar/data/${cik[1]}/${acc[1]}${acc[2]}${acc[3]}/`;
  }
  return null;
}

const seriesMap = () => dbCached('sec:mf-tickers', 7 * 864e5, async () => {
  const d = await fetchSec('/files/company_tickers_mf.json', 'json'), f = d.fields || [], m = {};
  const iS = f.indexOf('seriesId'), iT = f.indexOf('symbol');
  for (const row of d.data || []) if (row[iT] && row[iS]) m[String(row[iT]).toUpperCase()] = row[iS];
  return m;
});

export async function fundHoldings(symbol) {
  symbol = String(symbol || '').toUpperCase();
  if (!FUNDS[symbol]) throw Object.assign(new Error('Holdings are shown only for the funds on this page.'), { status: 404 });
  return dbCached('sec:nport2:' + symbol, 7 * 864e5, async () => {
    const series = (await seriesMap())[symbol];
    if (!series || !/^S\d{9}$/.test(series)) throw Object.assign(new Error('The SEC has no fund series for this ticker.'), { status: 404 });
    const atom = await fetchSec(`/cgi-bin/browse-edgar?action=getcompany&CIK=${series}&type=NPORT-P&dateb=&owner=include&count=10&output=atom`, 'text');
    const dir = latestFilingPath(atom);
    if (!dir) throw Object.assign(new Error('No public N-PORT report found for this fund yet.'), { status: 404 });
    const out = parseNport(await fetchSec(dir + 'primary_doc.xml', 'text', 60000));
    return { symbol, ...out, source: { name: 'SEC EDGAR, Form N-PORT', url: secWww().startsWith('https://www.sec.gov') ? `https://www.sec.gov${dir}` : null } };
  });
}

// How much two funds hold in common: the sum over shared holdings of the smaller share (the usual
// "weighted overlap", 0 to 100%). Pure.
export function overlapOf(wa, wb, top = 10) {
  const B = new Map(); for (const [k, p] of wb) B.set(k, (B.get(k) || 0) + p);
  const A = new Map(); for (const [k, p, name, ticker] of wa) { const o = A.get(k); A.set(k, { k, name, ticker, a: (o?.a || 0) + p }); }
  const shared = [];
  for (const x of A.values()) if (B.has(x.k)) shared.push({ name: x.name, ticker: x.ticker, a: r2(x.a), b: r2(B.get(x.k)), both: Math.min(x.a, B.get(x.k)) });
  shared.sort((x, y) => y.both - x.both);
  return { pct: r2(Math.min(100, shared.reduce((t, x) => t + x.both, 0)), 1), shared: shared.length, aCount: A.size, bCount: B.size,
    top: shared.slice(0, top).map(x => ({ name: x.name, ticker: x.ticker, a: x.a, b: x.b, both: r2(x.both) })) };
}

export async function fundOverlap(a, b) {
  a = String(a || '').toUpperCase(); b = String(b || '').toUpperCase();
  if (!a || !b || a === b) throw Object.assign(new Error('Pick two different funds.'), { status: 400 });
  const [da, db] = await Promise.all([fundHoldings(a), fundHoldings(b)]);
  if (!da.weights || !db.weights) throw Object.assign(new Error('Holdings for these funds are still loading. Try again in a minute.'), { status: 503 });
  const same = !!da.seriesId && da.seriesId === db.seriesId;
  return { a, b, same, reportDates: [da.reportDate, db.reportDate], ...overlapOf(da.weights, db.weights) };
}

// How much a fund overlaps what an account already holds (INVEST-02). Pure: positions are
// [{ symbol, value }]; a stock is matched to the fund's holding by its ticker. "covered" is the share of
// the fund in companies the account already owns; "overlap" adds the smaller of the two shares.
export function overlapWithPositions(weights, positions, top = 10) {
  const total = positions.reduce((t, p) => t + Math.max(0, +p.value || 0), 0);
  const mine = new Map();
  for (const p of positions) { const v = Math.max(0, +p.value || 0), s = String(p.symbol || '').toUpperCase(); if (v > 0 && s) mine.set(s, (mine.get(s) || 0) + v); }
  const fund = new Map();
  for (const [, pct, name, ticker] of weights) if (ticker) { const o = fund.get(ticker); fund.set(ticker, { name: o?.name || name, pct: (o?.pct || 0) + pct }); }
  const shared = [];
  for (const [t, v] of mine) if (fund.has(t)) { const f = fund.get(t), you = total ? (v / total) * 100 : 0; shared.push({ ticker: t, name: f.name, you: r2(you), fund: r2(f.pct), both: Math.min(you, f.pct) }); }
  shared.sort((a, b) => b.both - a.both);
  return { total: r2(total), held: mine.size, shared: shared.length,
    covered: r2(Math.min(100, shared.reduce((t, x) => t + x.fund, 0)), 1), overlap: r2(Math.min(100, shared.reduce((t, x) => t + x.both, 0)), 1),
    top: shared.slice(0, top).map(({ both, ...x }) => x) };
}

export async function fundVsAccount(userId, symbol, account) {
  const d = await fundHoldings(symbol);
  if (!d.weights) throw Object.assign(new Error('Holdings for this fund are still loading. Try again in a minute.'), { status: 503 });
  const sum = await accountSummary(userId, account).catch(() => null);
  if (!sum) throw Object.assign(new Error('Could not read that account.'), { status: 404 });
  return { symbol: d.symbol, account, reportDate: d.reportDate, ...overlapWithPositions(d.weights, sum.positions || []) };
}

// Portfolio X-ray (XRAY-01): look through each fund an account holds into the companies underneath and
// add the stocks held directly. Pure. positions: [{ symbol, value }]; funds: { SYMBOL: { weights, kinds,
// countries } } for the funds that could be read. A position that is neither a looked-through fund nor a
// stock it can name stays as itself. Weights are shares of each fund; amounts are dollars.
export function xrayOf(positions, funds, top = 25) {
  const pos = positions.map(p => ({ s: String(p.symbol || '').toUpperCase(), v: Math.max(0, +p.value || 0) })).filter(p => p.s && p.v > 0);
  const total = pos.reduce((t, p) => t + p.v, 0), co = new Map(), kinds = new Map(), countries = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  let through = 0;
  for (const p of pos) {
    const f = funds[p.s];
    if (!f) {
      const k = 'T:' + p.s, o = co.get(k) || { ticker: p.s, name: p.s, direct: 0, via: 0, funds: new Set() };
      o.direct += p.v; co.set(k, o); add(kinds, 'Stocks and other direct holdings', p.v); continue;
    }
    through += p.v;
    for (const [key, pct, name, ticker] of f.weights) {
      const k = ticker ? 'T:' + ticker : key, o = co.get(k) || { ticker: ticker || null, name, direct: 0, via: 0, funds: new Set() };
      if (o.name === o.ticker && name) o.name = name;
      o.via += p.v * pct / 100; o.funds.add(p.s); co.set(k, o);
    }
    for (const x of f.kinds || []) add(kinds, x.name, p.v * x.pct / 100);
    for (const x of f.countries || []) add(countries, x.name, p.v * x.pct / 100);
  }
  const share = v => (total ? r2((v / total) * 100) : 0);
  const rows = [...co.values()].map(o => ({ ticker: o.ticker, name: o.name, direct: r2(o.direct), via: r2(o.via), total: r2(o.direct + o.via), pct: share(o.direct + o.via), funds: [...o.funds] }))
    .sort((a, b) => b.total - a.total);
  const list = m => [...m].map(([name, v]) => ({ name, pct: share(v) })).filter(x => Math.abs(x.pct) >= 0.01).sort((a, b) => b.pct - a.pct);
  return { total: r2(total), throughPct: share(through), companies: rows.length, top: rows.slice(0, top), top10Pct: r2(rows.slice(0, 10).reduce((t, r) => t + r.pct, 0)),
    doubled: rows.filter(r => r.funds.length + (r.direct > 0 ? 1 : 0) > 1).slice(0, 15).map(r => ({ ticker: r.ticker, name: r.name, pct: r.pct, from: [...(r.direct > 0 ? ['you hold it directly'] : []), ...r.funds] })),
    kinds: list(kinds), countries: list(countries) };
}

// A company's broad sector from its SEC industry code (SIC), close to the usual 11 sectors. Approximate:
// SIC is older and coarser than the sector lists funds use (search and social media file as "computer
// services", so they land in Technology). Pure.
export function sectorOf(sic) {
  const n = +sic; if (!Number.isFinite(n) || n <= 0) return null;
  const d2 = Math.floor(n / 100), d3 = Math.floor(n / 10);
  if (d2 <= 9) return 'Consumer Staples';
  if (d2 === 13 || d2 === 12 || d2 === 29) return 'Energy';
  if (d2 >= 10 && d2 <= 14) return 'Materials';
  if (d2 >= 15 && d2 <= 17) return 'Industrials';
  if (d2 === 20 || d2 === 21) return 'Consumer Staples';
  if (d2 === 22 || d2 === 23 || d2 === 25 || d2 === 31 || d2 === 39) return 'Consumer Discretionary';
  if (d2 === 27) return 'Communication Services';
  if (d2 === 28) return d3 === 283 ? 'Health Care' : d3 === 284 ? 'Consumer Staples' : 'Materials';
  if (d2 === 24 || d2 === 26 || d2 === 30 || d2 === 32 || d2 === 33) return 'Materials';
  if (d2 === 34) return 'Industrials';
  if (d2 === 35) return d3 === 357 ? 'Information Technology' : 'Industrials';
  if (d2 === 36) return d3 === 366 || d3 === 367 ? 'Information Technology' : d3 === 363 || d3 === 365 ? 'Consumer Discretionary' : 'Industrials';
  if (d2 === 37) return d3 === 371 || d3 === 375 ? 'Consumer Discretionary' : 'Industrials';
  if (d2 === 38) return d3 === 384 || n === 3851 ? 'Health Care' : 'Information Technology';
  if (d2 >= 40 && d2 <= 47) return 'Industrials';
  if (d2 === 48) return 'Communication Services';
  if (d2 === 49) return 'Utilities';
  if (d2 === 50 || d2 === 51) return d3 === 512 ? 'Health Care' : d3 === 514 ? 'Consumer Staples' : 'Industrials';
  if (d2 === 54 || n === 5912 || n === 5331 || n === 5399) return 'Consumer Staples';
  if (d2 >= 52 && d2 <= 59) return 'Consumer Discretionary';
  if (n === 6798 || d2 === 65) return 'Real Estate';
  if (d2 >= 60 && d2 <= 67) return 'Financials';
  if (d3 === 737) return 'Information Technology';
  if (d2 === 78 || d2 === 79) return 'Communication Services';
  if (d2 === 70 || d2 === 82 || d2 === 72) return 'Consumer Discretionary';
  if (d2 === 80) return 'Health Care';
  if (d2 >= 73 && d2 <= 89) return 'Industrials';
  return null;
}
// Sector shares from X-ray rows (ticker, pct) and each ticker's SIC; rows without one stay "Not classified".
export function sectorBreakdown(rows, sicBy) {
  const m = new Map(); let classified = 0;
  for (const r of rows) {
    const s = r.ticker ? sectorOf(sicBy[r.ticker]) : null;
    if (s) classified += r.pct;
    m.set(s || 'Not classified', (m.get(s || 'Not classified') || 0) + r.pct);
  }
  return { classifiedPct: r2(classified, 1), sectors: [...m].map(([name, pct]) => ({ name, pct: r2(pct) })).filter(x => x.pct >= 0.01).sort((a, b) => (a.name === 'Not classified') - (b.name === 'Not classified') || b.pct - a.pct) };
}
export async function sicFor(tickers) {
  const map = await secCached('sec:cik', 7 * 864e5, async () => {
    const d = await secGet(`${secWww()}/files/company_tickers.json`), m = {};
    for (const r of Object.values(d)) m[r.ticker] = String(r.cik_str).padStart(10, '0');
    return m;
  }).catch(() => ({}));
  const out = {}, list = tickers.filter(t => map[t.replace('.', '-')]);
  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(list.slice(i, i + 5).map(async t => { const s = await companySubmissions(map[t.replace('.', '-')], 30 * 864e5).catch(() => null); if (s?.sic) out[t] = s.sic; }));
  }
  return out;
}

export async function accountXray(userId, account) {
  const sum = await accountSummary(userId, account).catch(() => null);
  if (!sum) throw Object.assign(new Error('Could not read that account.'), { status: 404 });
  const positions = (sum.positions || []).map(p => ({ symbol: p.symbol, value: p.value })), funds = {}, skipped = [];
  for (const s of [...new Set(positions.map(p => String(p.symbol).toUpperCase()).filter(s => FUNDS[s]))].slice(0, 12)) {
    try { const d = await fundHoldings(s); if (d.weights) funds[s] = { weights: d.weights, kinds: d.kinds, countries: d.countries }; else skipped.push(s); }
    catch { skipped.push(s); }
  }
  const x = xrayOf(positions, funds, 50);
  // Sectors for the 50 largest exposures (each company's SEC industry code, cached a month).
  const sic = x.top.length ? await sicFor(x.top.filter(r => r.ticker).map(r => r.ticker)) : {};
  const sec = sectorBreakdown(x.top, sic), rest = r2(100 - x.top.reduce((t, r) => t + r.pct, 0));
  if (rest > 0.01) { const nc = sec.sectors.find(s => s.name === 'Not classified'); if (nc) nc.pct = r2(nc.pct + rest); else sec.sectors.push({ name: 'Not classified', pct: rest }); }
  return { account, funds: Object.keys(funds), skipped, ...x, top: x.top.slice(0, 25), sectors: sec.sectors, sectorsPct: sec.classifiedPct };
}

export const fundHoldingsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/overlap', async (req, res) => {
    if (!rateLimit('fundholdings:' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    try { res.json(await fundOverlap(req.query.a, req.query.b)); }
    catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not load the holdings from the SEC right now.' }); }
  });
  r.get('/xray', async (req, res) => {
    if (!rateLimit('fundholdings:' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    const account = typeof req.query.account === 'string' ? req.query.account.slice(0, 64) : '';
    if (!/^[\w:.-]+$/.test(account)) return res.status(400).json({ error: 'Pick an account.' });
    try { res.json(await accountXray(req.user.id, account)); }
    catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not build the X-ray right now.' }); }
  });
  r.get('/vsaccount/:symbol', async (req, res) => {
    if (!rateLimit('fundholdings:' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    const account = typeof req.query.account === 'string' ? req.query.account.slice(0, 64) : '';
    if (!/^[\w:.-]+$/.test(account)) return res.status(400).json({ error: 'Pick an account.' });
    try { res.json(await fundVsAccount(req.user.id, req.params.symbol, account)); }
    catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not load the holdings from the SEC right now.' }); }
  });
  r.get('/:symbol', async (req, res) => {
    if (!rateLimit('fundholdings:' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    try { const { weights, ...d } = await fundHoldings(req.params.symbol); res.json(d); }
    catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not load the holdings from the SEC right now.' }); }
  });
  return r;
})();
