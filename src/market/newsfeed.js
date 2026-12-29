// The news feed (PRO-10, M-01 and M-02): company filings (SEC 8-K, 10-Q, 10-K) and releases of the Federal Reserve and the SEC,
// read once for everyone by the job "newsfeed" every two minutes and kept 30 days, together with the headlines the market-data
// plan already gives (src/alpaca/data.js, shared for a minute). New items go to the open screens over the one stream each screen
// already has (src/core/sync.js). A continuous stream of licensed headlines runs only while the owner's switch "Licensed news and
// forecasts" is on (Admin → Security → Legal gates), over one connection for the whole site.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { publish as busSend, on as busOn, isLeader } from '../core/bus.js';
import { broadcast } from '../core/sync.js';
import { legalGate } from '../core/legal-gates.js';
import { get as secGet, secWww } from './institutions.js';
import { filingTitle, filingText, FORMS, symbolsIn, NEWS_KINDS } from '../../public/events-core.js';

const KEEP = 30 * 864e5, bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const unesc = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const plain = s => unesc(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (s, t) => new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(s)?.[1] || '';
const when = s => { const t = Date.parse(s); return Number.isFinite(t) ? t : null; };

/** EDGAR's latest filings (Atom): one row per filing. byCik: company number → { symbol, name }. */
export function parseFilings(atom, byCik) {
  const seen = new Set(), out = [];
  for (const [, e] of String(atom).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const url = /<link[^>]*href="([^"]+)"/i.exec(e)?.[1] || '', acc = /(\d{10}-\d{2}-\d{6})/.exec(url)?.[1], cik = +(/\/data\/(\d+)\//.exec(url)?.[1] || 0), form = /<category[^>]*term="([^"]+)"/i.exec(e)?.[1] || '', co = byCik.get(cik), at = when(tag(e, 'updated'));
    if (!acc || !co || !FORMS[form] || !at || seen.has(acc)) continue; seen.add(acc);
    const codes = [...new Set([...plain(tag(e, 'summary')).matchAll(/Item (\d\.\d\d)/g)].map(m => m[1]))];
    out.push({ id: 'sec:' + acc, kind: 'filing', source: 'SEC filing', form, codes, title: filingTitle(co.name, form, codes).slice(0, 220), summary: filingText(form, codes).slice(0, 600), url: unesc(url), symbols: co.symbols, at });
  }
  return out;
}
/** An RSS feed of a public agency. */
export function parseRss(xml, source, prefix) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(([, e]) => ({ id: `${prefix}:${plain(tag(e, 'link')) || plain(tag(e, 'guid'))}`.slice(0, 300), kind: 'official', source, title: plain(tag(e, 'title')).slice(0, 220), summary: plain(tag(e, 'description')).slice(0, 600), url: plain(tag(e, 'link')), symbols: [], at: when(plain(tag(e, 'pubDate'))) })).filter(x => x.title && x.at && /^https:\/\//.test(x.url));
}
async function companies() {
  const m = new Map(), t = await (await import('./fundamentals.js')).tickerCiks();
  for (const [symbol, c] of Object.entries(t)) { const x = m.get(+c.cik); if (x) { if (x.symbols.length < 4) x.symbols.push(symbol); } else m.set(+c.cik, { name: nice(c.name), symbols: [symbol] }); }
  return m;
}
/** "APPLE INC" → "Apple Inc"; mixed-case names stay as they are. */
export const nice = n => (n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s\-.&/(])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : n).replace(/\s*\/[a-z]{2,3}\/?$/i, '').trim();

const view = r => ({ id: r.id, kind: r.kind, source: r.source, title: r.title, summary: r.summary || '', url: r.url, symbols: (r.symbols || '').split(',').filter(Boolean), at: r.at, ...(r.form ? { form: r.form } : {}) });
const known = new Set(); // ids this process has already stored, so a quiet round writes nothing
/** Keeps new items and returns the ones that were new. */
export async function keep(items, t = now()) {
  const fresh = [];
  for (const x of items) {
    if (x.at < t - KEEP || known.has(x.id)) continue; if (known.size > 5000) known.clear(); const syms = (x.symbols || []).join(',');
    if (!(await run('INSERT OR IGNORE INTO news_items (id, kind, source, form, title, summary, url, symbols, at, seen_at) VALUES (?,?,?,?,?,?,?,?,?,?)', x.id, x.kind, x.source, x.form || null, x.title, x.summary || '', x.url, syms, x.at, t)).changes) { known.add(x.id); continue; }
    for (const s of x.symbols || []) await run('INSERT OR IGNORE INTO news_symbols (symbol, at, id) VALUES (?,?,?)', s, x.at, x.id); known.add(x.id); fresh.push(x);
  }
  return fresh;
}
const RSS = [['Federal Reserve', 'fed', () => process.env.FED_RSS_URL || 'https://www.federalreserve.gov/feeds/press_all.xml'], ['SEC', 'secpr', () => process.env.SEC_RSS_URL || 'https://www.sec.gov/news/pressreleases.rss']];
let lastSlow = 0;
export async function ingest(t = now()) {
  startWire(); const byCik = await companies(), slow = t - lastSlow > 9 * 60e3, forms = slow ? ['8-K', '10-Q', '10-K'] : ['8-K'], got = []; if (slow) lastSlow = t;
  for (const f of forms) got.push(...parseFilings(await secGet(`${secWww()}/cgi-bin/browse-edgar?action=getcurrent&type=${f}&owner=include&count=100&output=atom`, 'text').catch(() => ''), byCik));
  if (slow) for (const [name, p, url] of RSS) got.push(...parseRss(await (p === 'secpr' ? secGet(url(), 'text') : fetch(url(), { headers: { 'User-Agent': 'Mozilla/5.0 Brightolio' }, signal: AbortSignal.timeout(12000) }).then(r => (r.ok ? r.text() : ''))).catch(() => ''), name, p));
  const fresh = await keep(got, t); send(fresh.filter(x => x.at > t - 3600e3));
  if (slow) { await run('DELETE FROM news_symbols WHERE at < ?', t - KEEP); await run('DELETE FROM news_items WHERE at < ?', t - KEEP); }
  return fresh.length;
}

// ---------- to the open screens ----------
const slim = x => ({ id: x.id, kind: x.kind, source: x.source, title: x.title, summary: x.summary || '', url: x.url, symbols: x.symbols, at: x.at, ...(x.form ? { form: x.form } : {}) });
function send(items) { if (!items.length) return; const l = items.sort((a, b) => b.at - a.at).slice(0, 25).map(slim); broadcast('news', l); busSend('news', l); }
busOn('news', l => broadcast('news', l));

// ---------- headlines ----------
const headline = n => ({ id: 'n:' + n.id, kind: 'news', source: String(n.source || 'News').replace(/^./, c => c.toUpperCase()), title: String(unesc(n.headline)).slice(0, 300), summary: plain(n.summary).slice(0, 600), url: n.url || '', symbols: (n.symbols || []).slice(0, 12), at: when(n.created_at) || now() });
// The licensed stream: one connection for the site, on the leader, only while the switch is on.
let ws = null, wait = 5000, timer = null;
export const wireOn = () => legalGate('licensedNews') && !!process.env.ALPACA_KEY_ID && !!process.env.ALPACA_SECRET && typeof WebSocket === 'function';
export async function startWire() {
  if (!isLeader()) return; if (!wireOn()) { clearTimeout(timer); if (ws) { const w = ws; ws = null; try { w.close(); } catch { /* closed */ } } return; } if (ws) return;
  const { URLS } = await import('../alpaca/http.js'); if (ws) return; let c; try { c = ws = new WebSocket(`${URLS.stream()}/v1beta1/news`); } catch { ws = null; return; }
  c.onmessage = ev => { let l; try { l = JSON.parse(ev.data); } catch { return; } for (const m of [].concat(l)) {
    if (m.T === 'success' && m.msg === 'connected') c.send(JSON.stringify({ action: 'auth', key: process.env.ALPACA_KEY_ID, secret: process.env.ALPACA_SECRET })); else if (m.T === 'success' && m.msg === 'authenticated') { wait = 5000; c.send(JSON.stringify({ action: 'subscribe', news: ['*'] })); }
    else if (m.T === 'error') console.warn('news stream:', m.code, m.msg); else if (m.T === 'n' && m.headline) send([headline(m)]);
  } };
  c.onclose = () => { if (ws !== c) return; ws = null; clearTimeout(timer); timer = setTimeout(startWire, wait = Math.min(wait * 2, 300e3)); timer.unref?.(); }; c.onerror = () => {};
}
export async function headlines(symbols, limit = 50) {
  const D = await import('../alpaca/data.js'); if (!D.dataEnabled()) return { on: false, items: [] };
  try { return { on: true, items: (await D.news({ symbols: symbols ? symbols.slice(0, 50).sort().join(',') : undefined, limit })).map(headline) }; } catch { return { on: true, down: true, items: [] }; }
}

// ---------- reading ----------
/** The items of a view, newest first. symbols: null for the whole market, or a list. */
export async function feed({ symbols = null, kinds = Object.keys(NEWS_KINDS), before = null, limit = 60, q = '' } = {}) {
  const top = +before > 0 ? +before : now() + 60e3, own = kinds.filter(k => k !== 'news'), like = q ? `%${q.replace(/[\\%_]/g, c => '\\' + c)}%` : null; let rows = [], h = { on: null, items: [] };
  if (symbols && !symbols.length) return { items: [], more: false, headlines: null };
  if (own.length) {
    const ks = own.map(() => '?').join(','), extra = like ? " AND title LIKE ? ESCAPE '\\'" : '', tail = like ? [like] : [];
    if (!symbols) rows = await all(`SELECT * FROM news_items WHERE at < ? AND kind IN (${ks})${extra} ORDER BY at DESC LIMIT ?`, top, ...own, ...tail, limit + 1);
    else for (let i = 0; i < Math.min(symbols.length, 1000); i += 200) { const s = symbols.slice(i, i + 200); rows.push(...await all(`SELECT * FROM news_items WHERE id IN (SELECT id FROM news_symbols WHERE symbol IN (${s.map(() => '?').join(',')}) AND at < ? ORDER BY at DESC LIMIT ?) AND kind IN (${ks})${extra} ORDER BY at DESC`, ...s, top, limit * 3, ...own, ...tail)); }
  }
  if (kinds.includes('news')) h = await headlines(symbols); const word = q.toLowerCase();
  const by = new Map([...rows.map(view), ...h.items.filter(x => x.at < top && (!word || x.title.toLowerCase().includes(word)))].map(x => [x.id, x])), l = [...by.values()].sort((a, b) => b.at - a.at);
  return { items: l.slice(0, limit), more: l.length > limit, headlines: h.on == null ? null : h.down ? 'down' : h.on ? 'on' : 'off' };
}
/** What event alerts read: stored items seen since a time. */
export const seenSince = (since, until) => all('SELECT * FROM news_items WHERE seen_at > ? AND seen_at <= ? ORDER BY at DESC LIMIT 500', since, until).then(l => l.map(r => ({ ...view(r), seen: r.seen_at })));
export const lastRead = async () => (await one('SELECT MAX(seen_at) t FROM news_items'))?.t || null;

export const newsFeedRouter = (() => {
  const r = express.Router(); r.use(requireUser);
  r.get('/', async (req, res) => {
    if (!rateLimit('newsfeed:' + req.user.id, 60, 60e3)) throw bad('Too many requests; try again in a minute', 429);
    const M = await import('./mydates.js'), scope = String(req.query.scope || 'all').slice(0, 80), kinds = String(req.query.kinds || '').split(',').filter(k => Object.hasOwn(NEWS_KINDS, k)), typed = symbolsIn(req.query.symbols);
    const symbols = scope === 'all' ? null : scope === 'sym' ? typed : (await M.symbolsFor(req.user.id, scope)).symbols;
    const d = await feed({ symbols, kinds: kinds.length ? kinds : undefined, before: req.query.before, q: String(req.query.q || '').trim().slice(0, 60) });
    res.json({ ...d, symbols: symbols ? symbols.slice(0, 1000) : null, readAt: await lastRead(), live: wireOn() });
  });
  return r;
})();
