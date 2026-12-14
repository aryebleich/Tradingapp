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
import { secWww } from './institutions.js';
import { FUNDS } from '../wealth/invest.js';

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
    rows.push({ name: unxml(tag(x, 'name') || tag(x, 'title') || 'Unnamed'), title: unxml(tag(x, 'title') || ''), ticker: attr(ids, 'ticker'), pct, value: +tag(x, 'valUSD') || 0,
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
  return dbCached('sec:nport:' + symbol, 7 * 864e5, async () => {
    const series = (await seriesMap())[symbol];
    if (!series || !/^S\d{9}$/.test(series)) throw Object.assign(new Error('The SEC has no fund series for this ticker.'), { status: 404 });
    const atom = await fetchSec(`/cgi-bin/browse-edgar?action=getcompany&CIK=${series}&type=NPORT-P&dateb=&owner=include&count=10&output=atom`, 'text');
    const dir = latestFilingPath(atom);
    if (!dir) throw Object.assign(new Error('No public N-PORT report found for this fund yet.'), { status: 404 });
    const out = parseNport(await fetchSec(dir + 'primary_doc.xml', 'text', 60000));
    return { symbol, ...out, source: { name: 'SEC EDGAR, Form N-PORT', url: secWww().startsWith('https://www.sec.gov') ? `https://www.sec.gov${dir}` : null } };
  });
}

export const fundHoldingsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/:symbol', async (req, res) => {
    if (!rateLimit('fundholdings:' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    try { res.json(await fundHoldings(req.params.symbol)); }
    catch (e) { res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not load the holdings from the SEC right now.' }); }
  });
  return r;
})();
