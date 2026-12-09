// Congressional stock trades (registry I-03; plan in docs/research/insider-congressional.md).
// Under the STOCK Act, members of the House report each trade over $1,000 in a Periodic Transaction
// Report (PTR) within 45 days. The Clerk of the House publishes a yearly index of every financial
// disclosure (a ZIP holding <year>FD.txt / .xml) and each PTR as a PDF. A job every 6 hours:
//   1. reads this year's index (and last year's in January) and keeps each PTR filing (congress_filings);
//   2. reads up to 25 new PTR PDFs and pulls out each transaction (congress_tx): the asset and its
//      ticker, buy / sale / exchange, the trade date, the filing date and the amount range as filed.
// Paper filings (scanned images) have no text to read: they are listed with a link to the PDF.
// The amounts are ranges by law ($1,001 - $15,000 and so on), never exact. Every row links to the
// official filing. Public, delayed data; copying a member's trades is not a strategy we offer.
// The Senate (I-03S) publishes electronic PTRs as HTML tables on its eFD site (efdsearch.senate.gov), behind a
// one-click agreement that the data is not used for commercial solicitation; senateIngest accepts it per run.
// No PDF or ZIP library: Node's zlib inflates both, and the text operators are read directly.
import zlib from 'node:zlib';
import { all, one, run, now } from '../core/db.js';

export const NOTE = 'Periodic Transaction Reports filed with the Clerk of the House and the Secretary of the Senate under the STOCK Act. Members have up to 45 days to report, so these trades are old news; amounts are ranges, as filed. Not investment advice.';
export const TYPES = { P: 'Purchase', S: 'Sale', 'S (partial)': 'Partial sale', E: 'Exchange' };
export const OWNERS = { SP: 'Spouse', JT: 'Joint', DC: 'Dependent child' };
const base = () => process.env.HOUSE_DISC_URL || 'https://disclosures-clerk.house.gov';
export const indexUrl = year => `${base()}/public_disc/financial-pdfs/${year}FD.zip`;
export const ptrUrl = (year, docId) => `${base()}/public_disc/ptr-pdfs/${year}/${docId}.pdf`;
const DAY = 864e5, MAX = 60e6; // no file or stream is inflated past 60 MB

// ---------- ZIP (the central directory; stored or deflated entries) ----------
export function unzip(buf) {
  const out = {};
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a ZIP file');
  let p = buf.readUInt32LE(e + 16);
  const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), data = buf.slice(start, start + size);
    out[name] = method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX }) : data;
    p += 46 + nl + xl + cl;
  }
  return out;
}

// ---------- the yearly index ----------
const isoUS = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim()); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const memberRow = r => ({ docId: clean(r.DocID), name: clean([r.Prefix, r.First, r.Last, r.Suffix].filter(Boolean).join(' ')), state: clean(r.StateDst), year: +r.Year, filed: isoUS(r.FilingDate), type: clean(r.FilingType) });
// The PTR filings (FilingType P) from <year>FD.txt (tab-separated with a header) or <year>FD.xml.
export function parseIndex(text) {
  const s = String(text || '').replace(/^﻿/, '');
  let rows;
  if (/^\s*</.test(s)) {
    const tag = (b, t) => (new RegExp(`<${t}>([^<]*)</${t}>`).exec(b) || [])[1] || '';
    rows = [...s.matchAll(/<Member>([\s\S]*?)<\/Member>/g)].map(m => memberRow(Object.fromEntries(['Prefix', 'Last', 'First', 'Suffix', 'FilingType', 'StateDst', 'Year', 'FilingDate', 'DocID'].map(t => [t, tag(m[1], t)]))));
  } else {
    const lines = s.split(/\r?\n/).filter(l => l.trim()), head = (lines.shift() || '').split('\t').map(h => h.trim());
    rows = lines.map(l => { const c = l.split('\t'); return memberRow(Object.fromEntries(head.map((h, i) => [h, c[i]]))); });
  }
  return rows.filter(r => r.type === 'P' && /^\d{5,12}$/.test(r.docId) && r.filed && r.year);
}

// ---------- PDF text ----------
const unesc = s => s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (m, c) => ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[c] ?? String.fromCharCode(parseInt(c, 8))));
const hex = h => { const x = h.replace(/\s/g, ''), b = Buffer.from(x.length % 2 ? x + '0' : x, 'hex'); return b[0] === 0xfe && b[1] === 0xff ? Buffer.from(b.slice(2)).swap16().toString('utf16le') : b.toString('latin1'); };
// The text shown by each content stream, one PDF text line per line (best effort: plain fonts only).
export function pdfText(buf) {
  const s = buf.toString('latin1'), out = [];
  for (const m of s.matchAll(/<<([\s\S]{0,600}?)>>\s*stream\r?\n/g)) {
    const start = m.index + m[0].length, end = s.indexOf('endstream', start); if (end < 0) continue;
    let data = buf.slice(start, end);
    if (/FlateDecode/.test(m[1])) { try { data = zlib.inflateSync(data, { maxOutputLength: MAX }); } catch { try { data = zlib.inflateSync(data.slice(0, data.length - 2), { maxOutputLength: MAX }); } catch { continue; } } }
    else if (/Filter/.test(m[1])) continue; // images and other filters
    const c = data.toString('latin1'); if (!/(Tj|TJ)/.test(c)) continue;
    let line = '';
    const tok = /\[((?:\\.|[^\]\\])*)\]\s*TJ|\(((?:\\.|[^)\\])*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*Tj|(T\*|\bT[dDm]\b|\bET\b)/g;
    for (const t of c.matchAll(tok)) {
      if (t[4]) { if (line.trim()) out.push(line); line = ''; continue; }
      if (t[2] != null) line += unesc(t[2]);
      else if (t[3] != null) line += hex(t[3]);
      else for (const p of t[1].matchAll(/\(((?:\\.|[^)\\])*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g)) {
        if (p[1] != null) line += unesc(p[1]); else if (p[2] != null) line += hex(p[2]); else if (+p[3] < -200) line += ' ';
      }
    }
    if (line.trim()) out.push(line);
  }
  return out.join('\n').replace(/\u0000/g, '');
}

// ---------- PTR transactions ----------
const money = s => +String(s).replace(/[$,\s]/g, '');
export function amountRange(text) {
  const t = clean(text), r = /\$([\d,]+)\s*-\s*\$([\d,]+)/.exec(t);
  if (r) return { low: money(r[1]), high: money(r[2]) };
  const o = /Over\s*\$([\d,]+)/i.exec(t); if (o) return { low: money(o[1]) + 1, high: null };
  return { low: null, high: null };
}
// Transactions from a PTR's text: "[owner] Asset name (TICKER) [ST] P 01/15/2026 01/20/2026 $1,001 - $15,000".
export function parsePtr(text) {
  const t = String(text || '').replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' '), out = [];
  const re = /\(([A-Z][A-Z0-9.\-]{0,7})\)\s*\[([A-Z]{2})\]\s*(S \(partial\)|P|S|E)\s+(\d{2}\/\d{2}\/\d{4})\s*(\d{2}\/\d{2}\/\d{4})\s*(\$[\d,]+\s*-\s*\$[\d,]+|Over\s*\$[\d,]+)/g;
  // Lines that are not part of an asset's name: the table header, filing status, descriptions, comments.
  const junk = /^(?:ID\b|Owner\b|Asset\b|Transaction|Notification|Amount|Cap\.?\s*Gains|F\s*S\s*:|S\s*O\s*:|D\s*:|L\s*:|C\s*:|\*|Filing ID|Name:|Status:|State\/District:|P\s*T\s*R|Gains\b|\$200|Type$|Date$|Clerk|Periodic)/i;
  let last = 0;
  for (const m of t.matchAll(re)) {
    const lines = t.slice(last, m.index).split('\n').map(l => l.trim());
    const tail = lines.pop() || '', keep = [tail];
    // A long name can wrap: take the lines above it up to the first that is not part of the name.
    while (lines.length && !/^(SP|JT|DC)\s/.test(keep[0]) && !junk.test(lines[lines.length - 1]) && keep.join(' ').length < 80 && lines[lines.length - 1]) keep.unshift(lines.pop());
    let asset = clean(keep.join(' ')).replace(/^\$?[\d,]+\s*-\s*\$[\d,]+\s*/, '');
    let owner = null; const o = /^(SP|JT|DC)\s+/.exec(asset); if (o) { owner = o[1]; asset = asset.slice(o[0].length); }
    out.push({ symbol: m[1].toUpperCase(), assetType: m[2], tx: m[3], owner, asset: asset.slice(-120).trim(), tradeDate: isoUS(m[4]), notified: isoUS(m[5]), amountText: clean(m[6]), ...amountRange(m[6]) });
    last = m.index + m[0].length;
  }
  return out;
}
export const lagDays = (trade, filed) => (trade && filed ? Math.max(0, Math.round((Date.parse(filed) - Date.parse(trade)) / DAY)) : null);

// ---------- the job ----------
async function fetchBuf(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Brightolio research (public disclosures)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw Object.assign(new Error(`The House Clerk answered ${r.status}`), { status: 502 });
  if (+r.headers.get('content-length') > MAX) throw new Error('File too large');
  const b = Buffer.from(await r.arrayBuffer()); if (b.length > MAX) throw new Error('File too large');
  return b;
}
export async function ingest(t = now(), deps = {}) {
  const get = deps.fetchBuf || fetchBuf, y = new Date(t).getUTCFullYear(), years = new Date(t).getUTCMonth() === 0 ? [y - 1, y] : [y];
  let added = 0, read = 0;
  for (const year of years) {
    let files; try { files = unzip(await get(indexUrl(year))); } catch (e) { if (deps.strict) throw e; continue; }
    const name = Object.keys(files).find(n => /FD\.txt$/i.test(n)) || Object.keys(files).find(n => /FD\.xml$/i.test(n)); if (!name) continue;
    for (const f of parseIndex(files[name].toString('utf8'))) {
      const r = await run('INSERT OR IGNORE INTO congress_filings (doc_id, chamber, member, state, year, filed, url, at) VALUES (?,?,?,?,?,?,?,?)', f.docId, 'House', f.name, f.state, f.year, f.filed, ptrUrl(f.year, f.docId), now());
      added += r.changes || 0;
    }
  }
  for (const f of await all("SELECT * FROM congress_filings WHERE chamber = 'House' AND parsed IS NULL ORDER BY filed DESC LIMIT ?", deps.limit || 25)) {
    let tx = [];
    try { tx = parsePtr(pdfText(await get(f.url))); } catch { await run('UPDATE congress_filings SET parsed = -1 WHERE doc_id = ?', f.doc_id); continue; }
    let line = 0;
    for (const x of tx) {
      await run(`INSERT OR REPLACE INTO congress_tx (doc_id, line, chamber, member, state, symbol, asset, asset_type, owner, tx, trade_date, filed, amount_low, amount_high, amount_text, url, at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, f.doc_id, line++, f.chamber, f.member, f.state, x.symbol, x.asset, x.assetType, x.owner, x.tx, x.tradeDate, f.filed, x.low, x.high, x.amountText, f.url, now());
    }
    await run('UPDATE congress_filings SET parsed = ? WHERE doc_id = ?', tx.length, f.doc_id); read++;
  }
  let senate = null; if (!deps.noSenate) { try { senate = await senateIngest(t, deps); } catch (e) { if (deps.strict) throw e; } }
  return deps.noSenate ? { added, read } : { added, read, senate };
}

// ---------- the Senate (I-03S) ----------
const senBase = () => process.env.SENATE_EFD_URL || 'https://efdsearch.senate.gov';
export const SEN_TYPES = { purchase: 'P', 'sale (full)': 'S', sale: 'S', 'sale (partial)': 'S (partial)', exchange: 'E' };
export const SEN_OWNERS = { spouse: 'SP', joint: 'JT', child: 'DC', 'dependent child': 'DC' };
const strip = h => clean(String(h || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
const usDate = d => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(d || ''); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
// One row of the eFD search results: [first, last, office, '<a href="/search/view/ptr/<id>/">Periodic Transaction Report for 01/02/2026</a>', '01/05/2026'].
export function senateRow(r) {
  const a = /href="([^"]*\/search\/view\/(ptr|paper)\/([0-9a-fA-F-]{8,40})\/?)"/.exec(r?.[3] || ''); if (!a) return null;
  const title = strip(r[3]); if (/amendment/i.test(title) && !/periodic/i.test(title)) return null;
  return { docId: 'S-' + a[3].toLowerCase(), kind: a[2], url: senBase() + a[1].replace(/^https?:\/\/[^/]+/, ''), name: clean(`${strip(r[0])} ${strip(r[1])}`), office: strip(r[2]), filed: usDate(strip(r[4])) };
}
// An electronic PTR page: a table with #, Transaction Date, Owner, Ticker, Asset Name, Asset Type, Type, Amount, Comment.
export function parseSenatePtr(html) {
  const body = (/<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(String(html || '')) || [])[1] || '', out = [];
  for (const tr of body.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const c = (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(strip); if (c.length < 8) continue;
    const symbol = (c[3] || '').toUpperCase(), tx = SEN_TYPES[(c[6] || '').toLowerCase()];
    if (!/^[A-Z][A-Z0-9.\-]{0,7}$/.test(symbol) || !tx) continue; // "--" (no ticker) and options without one are skipped
    out.push({ symbol, tx, owner: SEN_OWNERS[(c[2] || '').toLowerCase()] || null, asset: c[4].slice(0, 120), assetType: c[5].slice(0, 30), tradeDate: usDate(c[1]), amountText: c[7], ...amountRange(c[7]) });
  }
  return out;
}
// A cookie jar of one: the eFD site is Django (csrftoken + sessionid).
function jar() {
  const c = {};
  return { take(res) { for (const v of res.headers.getSetCookie?.() || [res.headers.get('set-cookie')].filter(Boolean)) { const m = /^([^=;\s]+)=([^;]*)/.exec(v); if (m) c[m[1]] = m[2]; } },
    header: () => Object.entries(c).map(([k, v]) => `${k}=${v}`).join('; '), get: k => c[k] };
}
async function senateSession(f) {
  const j = jar(), ua = { 'User-Agent': 'Brightolio research (public disclosures)' }, home = senBase() + '/search/home/';
  const h = await f(home, { headers: ua, signal: AbortSignal.timeout(30000) }); j.take(h);
  const token = (/name="csrfmiddlewaretoken" value="([^"]+)"/.exec(await h.text()) || [])[1];
  if (!h.ok || !token) throw Object.assign(new Error(`The Senate eFD site answered ${h.status}`), { status: 502 });
  const a = await f(home, { method: 'POST', redirect: 'manual', headers: { ...ua, 'Content-Type': 'application/x-www-form-urlencoded', Referer: home, Cookie: j.header() }, body: new URLSearchParams({ prohibition_agreement: '1', csrfmiddlewaretoken: token }), signal: AbortSignal.timeout(30000) });
  j.take(a);
  const get = async (url, opt = {}) => {
    const r = await f(url, { ...opt, headers: { ...ua, Referer: senBase() + '/search/', Cookie: j.header(), ...(opt.headers || {}) }, signal: AbortSignal.timeout(30000) });
    j.take(r); if (!r.ok) throw Object.assign(new Error(`The Senate eFD site answered ${r.status}`), { status: 502 });
    const len = +r.headers.get('content-length'); if (len > MAX) throw new Error('File too large');
    return r.text();
  };
  return { get, csrf: () => j.get('csrftoken') || token };
}
export async function senateIngest(t = now(), deps = {}) {
  const f = deps.fetch || fetch, s = await senateSession(f);
  const from = new Date(t - 60 * DAY), mdY = d => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/${d.getUTCFullYear()}`;
  let added = 0, read = 0;
  for (let start = 0; start < 1000; start += 100) {
    const txt = await s.get(senBase() + '/search/report/data/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRFToken': s.csrf() },
      body: new URLSearchParams({ start: String(start), length: '100', report_types: '[11]', filer_types: '[]', submitted_start_date: `${mdY(from)} 00:00:00`, submitted_end_date: '', candidate_state: '', senator_state: '', office_id: '', first_name: '', last_name: '', csrfmiddlewaretoken: s.csrf() }) });
    let j; try { j = JSON.parse(txt); } catch { throw Object.assign(new Error('The Senate eFD site sent no data'), { status: 502 }); }
    const rows = (j.data || []).map(senateRow).filter(Boolean);
    for (const r of rows) added += (await run('INSERT OR IGNORE INTO congress_filings (doc_id, chamber, member, state, year, filed, url, parsed, at) VALUES (?,?,?,?,?,?,?,?,?)', r.docId, 'Senate', r.name, null, +(r.filed || '').slice(0, 4) || null, r.filed, r.url, r.kind === 'paper' ? 0 : null, now())).changes || 0;
    if ((j.data || []).length < 100) break;
  }
  for (const f of await all("SELECT * FROM congress_filings WHERE chamber = 'Senate' AND parsed IS NULL ORDER BY filed DESC LIMIT ?", deps.limit || 25)) {
    let tx = [];
    try { tx = parseSenatePtr(await s.get(f.url)); } catch { await run('UPDATE congress_filings SET parsed = -1 WHERE doc_id = ?', f.doc_id); continue; }
    let line = 0;
    for (const x of tx) {
      await run(`INSERT OR REPLACE INTO congress_tx (doc_id, line, chamber, member, state, symbol, asset, asset_type, owner, tx, trade_date, filed, amount_low, amount_high, amount_text, url, at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, f.doc_id, line++, 'Senate', f.member, f.state, x.symbol, x.asset, x.assetType, x.owner, x.tx, x.tradeDate, f.filed, x.low, x.high, x.amountText, f.url, now());
    }
    await run('UPDATE congress_filings SET parsed = ? WHERE doc_id = ?', tx.length, f.doc_id); read++;
  }
  return { added, read };
}

// ---------- reading ----------
const SYM = /^[A-Z][A-Z0-9.\-]{0,7}$/;
export async function list({ symbol = '', member = '', tx = '', chamber = '', days = 90, minAmount = 0, limit = 200 } = {}) {
  const where = ['filed >= ?'], args = [new Date(Date.now() - Math.min(730, Math.max(1, +days || 90)) * DAY).toISOString().slice(0, 10)];
  const s = String(symbol || '').trim().toUpperCase(); if (s) { if (!SYM.test(s)) throw Object.assign(new Error('Invalid symbol'), { status: 400 }); where.push('symbol = ?'); args.push(s); }
  const m = clean(member).slice(0, 60); if (m) { where.push('member LIKE ?'); args.push('%' + m.replace(/[%_]/g, '') + '%'); }
  if (tx === 'P') where.push("tx = 'P'"); else if (tx === 'S') where.push("tx IN ('S', 'S (partial)')");
  if (chamber === 'House' || chamber === 'Senate') { where.push('chamber = ?'); args.push(chamber); }
  if (+minAmount > 0) { where.push('amount_low >= ?'); args.push(+minAmount); }
  const rows = (await all(`SELECT * FROM congress_tx WHERE ${where.join(' AND ')} ORDER BY filed DESC, doc_id, line LIMIT ?`, ...args, Math.min(500, limit)))
    .map(r => ({ member: r.member, state: r.state, chamber: r.chamber, symbol: r.symbol, asset: r.asset, assetType: r.asset_type, owner: OWNERS[r.owner] || 'Member', tx: TYPES[r.tx] || r.tx, txCode: r.tx,
      tradeDate: r.trade_date, filed: r.filed, lagDays: lagDays(r.trade_date, r.filed), late: lagDays(r.trade_date, r.filed) > 45, amount: r.amount_text, amountLow: r.amount_low, amountHigh: r.amount_high, url: r.url }));
  // Filings with no readable text (paper filings), so nothing is hidden.
  const paper = s ? [] : await all(`SELECT member, state, filed, url FROM congress_filings WHERE parsed = 0 AND filed >= ?${chamber === 'House' || chamber === 'Senate' ? ' AND chamber = ?' : ''} ORDER BY filed DESC LIMIT 20`, args[0], ...(chamber === 'House' || chamber === 'Senate' ? [chamber] : []));
  const last = await one('SELECT MAX(at) at, COUNT(*) n FROM congress_filings');
  return { rows, paper, note: NOTE, updatedAt: last?.at || null, filings: last?.n || 0 };
}
