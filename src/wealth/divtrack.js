// Dividends received (DIV-01): every dividend paid into a member's Alpaca account, saved and kept
// current, with the tax withheld on it and the net amount, by month and by year.
//
// Where the data comes from (all on the server; no key ever reaches the browser):
//   - a member's own Alpaca connection (API keys, OAuth or a Brightolio account), saved encrypted;
//   - the site's own account, from the ALPACA_KEY_ID / ALPACA_SECRET environment variables (or Admin →
//     Keys), shown to admins only. The keys go in the APCA-API-KEY-ID / APCA-API-SECRET-KEY headers
//     (src/alpaca/http.js authHeaders).
// How it stays current:
//   - syncSource(): GET /v2/account/activities/DIV and /DIVNRA, page_token = the last activity's id;
//     each activity is saved under its id (re-runs never duplicate) and updated when its status or
//     amount changes (executed, correct, canceled). Run daily (src/core/jobs.js 'dividends'), once a
//     minute after start (server.js), and by "Refresh now" on the page.
//   - startActivityStream() (optional, ALPACA_ACTIVITY_STREAM=1): the server-sent events stream
//     GET /v2beta1/events/activities for the site account; DIV and DIVNRA events are saved at once, and
//     the stream reconnects with a growing wait when it drops.
// Rate limits: a 429 (or a passing 5xx) waits and tries again, 1 s, 2 s, 4 s ... up to 30 s, 5 tries.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { secret } from '../core/keystore.js';

export const TYPES = ['DIV', 'DIVNRA'];
export const SUBTYPES = { CDIV: 'Cash', SDIV: 'Stock', ROC: 'Return of capital' };
const PAGE = 100, MAX_PAGES = 200;
const log = (msg, extra = {}) => console.info('[dividends]', msg, JSON.stringify(extra));
const warn = (msg, extra = {}) => console.warn('[dividends]', msg, JSON.stringify(extra));
const realSleep = ms => new Promise(r => setTimeout(r, ms));

// The tables are in src/core/db.js (dividend_activities, dividend_sync); user_id is empty for the site account.
const uidOf = source => (source === 'site' ? null : +String(source).slice(2) || null);

// ---------- pure helpers (tested) ----------
const num = v => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
// One activity from the REST list or the stream, in the shape we store. The stream calls the subtype
// activity_subtype and links a DIVNRA to its dividend through details.parent_id.
export function normalize(a) {
  if (!a || !a.id) return null;
  const kind = String(a.activity_type || '').toUpperCase();
  if (!TYPES.includes(kind)) return null;
  const sub = a.activity_sub_type ?? a.activity_subtype ?? a.sub_type ?? null;
  return {
    id: String(a.id).slice(0, 200), kind, symbol: a.symbol ? String(a.symbol).toUpperCase().slice(0, 20) : null,
    net_amount: num(a.net_amount), qty: num(a.qty), per_share_amount: num(a.per_share_amount),
    date: String(a.date || a.transaction_time || a.created_at || '').slice(0, 10) || null,
    sub_type: sub ? String(sub).toUpperCase().slice(0, 10) : null,
    status: a.status ? String(a.status).toLowerCase().slice(0, 20) : null,
    parent_id: a.details?.parent_id || a.parent_id ? String(a.details?.parent_id || a.parent_id).slice(0, 200) : null,
  };
}
// Each dividend with its tax withheld and the net received. A DIVNRA belongs to the dividend named by
// its parent_id; without one (the REST list), to the dividend of the same symbol on the same day.
// Canceled dividends are listed but left out of the totals.
export function joinTax(rows) {
  const divs = rows.filter(r => r.kind === 'DIV'), byId = new Map(divs.map(d => [d.id, d]));
  const tax = new Map(divs.map(d => [d.id, 0])), unlinked = [];
  for (const w of rows.filter(r => r.kind === 'DIVNRA' && r.status !== 'canceled')) {
    const d = (w.parent_id && byId.get(w.parent_id)) || divs.find(x => x.symbol === w.symbol && x.date === w.date && x.status !== 'canceled');
    if (d) tax.set(d.id, tax.get(d.id) + Math.abs(w.net_amount || 0)); else unlinked.push(w);
  }
  const out = divs.map(d => {
    const t = +tax.get(d.id).toFixed(2), amount = d.net_amount || 0;
    return { ...d, tax: t, net: +(amount - t).toFixed(2) };
  }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.symbol?.localeCompare(b.symbol || ''));
  return { rows: out, unlinked };
}
export function totals(rows) {
  const add = (m, k, r) => { const x = m.get(k) || { period: k, amount: 0, tax: 0, net: 0, count: 0 }; x.amount += r.net_amount || 0; x.tax += r.tax; x.net += r.net; x.count++; m.set(k, x); };
  const month = new Map(), year = new Map(), all = { amount: 0, tax: 0, net: 0, count: 0 };
  for (const r of rows) {
    if (r.status === 'canceled' || !r.date) continue;
    add(month, r.date.slice(0, 7), r); add(year, r.date.slice(0, 4), r);
    all.amount += r.net_amount || 0; all.tax += r.tax; all.net += r.net; all.count++;
  }
  const fix = x => ({ ...x, amount: +x.amount.toFixed(2), tax: +x.tax.toFixed(2), net: +x.net.toFixed(2) });
  const sorted = m => [...m.values()].sort((a, b) => b.period.localeCompare(a.period)).map(fix);
  return { byMonth: sorted(month), byYear: sorted(year), all: fix(all) };
}
// Waits and tries again on a rate limit (429) or a passing server error; anything else is thrown.
export async function withBackoff(fn, { tries = 5, base = 1000, cap = 30000, sleep = realSleep, what = 'request' } = {}) {
  for (let k = 0; ; k++) {
    try { return await fn(); }
    catch (e) {
      const st = e.alpacaStatus ?? e.status;
      if (!(st === 429 || st === 503 || st === 502 || st === 504) || k >= tries - 1) throw e;
      const wait = Math.min(cap, base * 2 ** k) + Math.floor(Math.random() * 250);
      warn('waiting before retry', { what, status: st, waitMs: wait, attempt: k + 1 });
      await sleep(wait);
    }
  }
}

// ---------- the accounts ----------
const siteKeys = () => { const k = secret('ALPACA_KEY_ID').trim(), s = secret('ALPACA_SECRET').trim(); return k && s ? { k, s } : null; };
const siteLive = () => !/paper/i.test(secret('ALPACA_TRADING_URL') || 'paper');
// source: 'u:<user id>' (the member's own Alpaca connection) or 'site' (the environment keys).
async function clientFor(source) {
  const { Trading } = await import('../alpaca/trading.js');
  if (source === 'site') { const k = siteKeys(); return k ? new Trading({ type: 'keys', ...k, live: siteLive() }) : null; }
  const uid = +String(source).slice(2);
  if (!(uid > 0)) return null;
  return (await import('../alpaca/connections.js')).tradingFor(uid);
}

// ---------- the sync ----------
// Pulls one activity type page by page and saves each activity. deps (tests): { fetchPage(type, query), sleep }.
async function pullType(source, type, fetchPage, { after, sleep, tries }) {
  let token, added = 0, changed = 0, pages = 0;
  for (; pages < MAX_PAGES; pages++) {
    const list = await withBackoff(() => fetchPage(type, { direction: 'desc', page_size: PAGE, after, page_token: token }), { sleep, tries, what: `${type} page ${pages + 1}` });
    const items = Array.isArray(list) ? list : [];
    for (const a of items) { const r = await save(source, a); if (r === 'added') added++; else if (r === 'changed') changed++; }
    if (items.length < PAGE) break;
    token = items.at(-1).id; // the next page starts after the last activity of this one
    await sleep(200); // stays far below Alpaca's 200 requests a minute
  }
  return { added, changed, pages: pages + 1 };
}
// Saves one activity: a new id is added, a known id is updated when its status or amounts changed.
export async function save(source, raw) {
  const a = normalize(raw);
  if (!a) return null;
  const old = await one('SELECT status, net_amount, qty, per_share_amount, parent_id FROM dividend_activities WHERE source = ? AND id = ?', source, a.id);
  if (!old) {
    await run('INSERT INTO dividend_activities (source, user_id, id, kind, symbol, net_amount, qty, per_share_amount, date, sub_type, status, parent_id, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source, id) DO NOTHING',
      source, uidOf(source), a.id, a.kind, a.symbol, a.net_amount, a.qty, a.per_share_amount, a.date, a.sub_type, a.status, a.parent_id, now());
    return 'added';
  }
  const same = old.status === a.status && old.net_amount === a.net_amount && old.qty === a.qty && old.per_share_amount === a.per_share_amount && (!a.parent_id || a.parent_id === old.parent_id);
  if (same) return 'same';
  await run('UPDATE dividend_activities SET status = ?, net_amount = ?, qty = ?, per_share_amount = ?, sub_type = COALESCE(?, sub_type), parent_id = COALESCE(?, parent_id), updated_at = ? WHERE source = ? AND id = ?',
    a.status, a.net_amount, a.qty, a.per_share_amount, a.sub_type, a.parent_id, now(), source, a.id);
  if (old.status !== a.status) log('status changed', { source: source === 'site' ? 'site' : 'member', id: a.id, from: old.status, to: a.status });
  return 'changed';
}
// One account. The first sync reads the whole history; later ones re-read the last 120 days, which is
// where corrections and cancellations land, so a daily run stays a page or two.
export async function syncSource(source, { via = 'job', deps = {}, tries = 5 } = {}) {
  const sleep = deps.sleep || realSleep, started = Date.now();
  let fetchPage = deps.fetchPage;
  if (!fetchPage) {
    const t = await clientFor(source);
    if (!t) return { ok: false, skipped: true, error: 'No Alpaca account is connected.' };
    fetchPage = (type, query) => t.activitiesOf(type, query);
  }
  const newest = (await one('SELECT MAX(date) AS d FROM dividend_activities WHERE source = ?', source))?.d;
  const after = newest ? new Date(Date.parse(newest) - 120 * 864e5).toISOString().slice(0, 10) : undefined;
  try {
    let added = 0, changed = 0;
    for (const type of TYPES) { const r = await pullType(source, type, fetchPage, { after, sleep, tries }); added += r.added; changed += r.changed; }
    await run('INSERT INTO dividend_sync (source, user_id, at, ok, added, changed, error, via) VALUES (?,?,?,1,?,?,NULL,?) ON CONFLICT(source) DO UPDATE SET at = excluded.at, ok = 1, added = excluded.added, changed = excluded.changed, error = NULL, via = excluded.via', source, uidOf(source), now(), added, changed, via);
    log('synced', { source: source === 'site' ? 'site' : 'member', via, added, changed, ms: Date.now() - started, full: !after });
    return { ok: true, added, changed };
  } catch (e) {
    // Alpaca's message only (no headers, no keys).
    const error = String(e.message || e).slice(0, 300);
    await run('INSERT INTO dividend_sync (source, user_id, at, ok, added, changed, error, via) VALUES (?,?,?,0,0,0,?,?) ON CONFLICT(source) DO UPDATE SET at = excluded.at, ok = 0, error = excluded.error, via = excluded.via', source, uidOf(source), now(), error, via);
    warn('sync failed', { source: source === 'site' ? 'site' : 'member', via, status: e.alpacaStatus ?? e.status ?? null, error });
    return { ok: false, error };
  }
}
// Every connected account, one after another (the daily job and the start-up run).
export async function syncAll({ via = 'job' } = {}) {
  const ids = await all("SELECT DISTINCT user_id FROM credentials WHERE provider IN ('alpaca', 'alpaca_oauth') UNION SELECT user_id FROM broker_accounts");
  const sources = [...(siteKeys() ? ['site'] : []), ...ids.map(r => 'u:' + r.user_id)];
  let ok = 0, failed = 0;
  for (const s of sources) { const r = await syncSource(s, { via }); if (r.ok) ok++; else if (!r.skipped) failed++; await realSleep(250); }
  log('daily sync done', { accounts: sources.length, ok, failed });
  return { accounts: sources.length, ok, failed };
}

// ---------- the real-time stream (optional) ----------
// Server-sent events: "data: {json}" lines, an event ends at a blank line. Returns what is left over.
export function parseSse(buffer, onEvent) {
  const parts = buffer.split(/\r?\n\r?\n/), rest = parts.pop();
  for (const p of parts) {
    const data = p.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    try { const v = JSON.parse(data); for (const x of Array.isArray(v) ? v : [v]) onEvent(x); } catch { /* a keep-alive or a partial line */ }
  }
  return rest;
}
// Listens to GET /v2beta1/events/activities with the site keys and saves DIV and DIVNRA events as they
// come. Reconnects after 1 s, 2 s, 4 s ... (at most 60 s); the wait resets after a minute connected.
// After each connect a catch-up sync (at most every 10 minutes) fills anything missed while it was down.
// deps: { fetch, sleep, active } (active(): false on a standby server). Returns stop().
export function startActivityStream(deps = {}) {
  const keys = siteKeys();
  if (secret('ALPACA_ACTIVITY_STREAM') !== '1' || !keys) return () => {};
  const doFetch = deps.fetch || fetch, sleep = deps.sleep || realSleep, active = deps.active || (() => true);
  let stopped = false, ctrl = null, wait = 1000, lastCatchUp = 0;
  const base = (secret('ALPACA_EVENTS_URL') || (siteLive() ? secret('ALPACA_LIVE_URL') || 'https://api.alpaca.markets' : secret('ALPACA_TRADING_URL') || 'https://paper-api.alpaca.markets')).replace(/\/$/, '');
  (async () => {
    while (!stopped) {
      if (!active()) { await sleep(60e3); continue; } // a standby server listens to nothing
      const since = Date.now();
      try {
        ctrl = new AbortController();
        const r = await doFetch(base + '/v2beta1/events/activities', { headers: { 'APCA-API-KEY-ID': keys.k, 'APCA-API-SECRET-KEY': keys.s, Accept: 'text/event-stream' }, signal: ctrl.signal });
        if (r.status === 429) throw Object.assign(new Error('rate limited'), { status: 429 });
        if (!r.ok || !r.body) throw Object.assign(new Error(`stream refused (${r.status})`), { status: r.status });
        log('stream connected');
        if (Date.now() - lastCatchUp > 10 * 60e3) { lastCatchUp = Date.now(); syncSource('site', { via: 'stream catch-up' }).catch(() => {}); }
        const dec = new TextDecoder(); let buf = '';
        for await (const chunk of r.body) {
          buf = parseSse(buf + dec.decode(chunk, { stream: true }), ev => {
            if (!TYPES.includes(String(ev?.activity_type || '').toUpperCase())) return;
            save('site', ev).then(x => x && log('stream saved', { kind: ev.activity_type, result: x })).catch(e => warn('stream save failed', { error: e.message }));
          });
        }
        if (!stopped) warn('stream ended');
      } catch (e) {
        if (stopped) break;
        warn('stream dropped', { status: e.status ?? null, error: String(e.message).slice(0, 200) });
        if ([401, 403].includes(e.alpacaStatus ?? e.status)) wait = 60000; // bad keys: try rarely, not in a loop
      }
      if (stopped) break;
      if (Date.now() - since > 60e3) wait = 1000;
      await sleep(wait); wait = Math.min(60000, wait * 2);
    }
  })();
  return () => { stopped = true; ctrl?.abort(); };
}

// ---------- the API the page uses ----------
const sourcesFor = user => ['u:' + user.id, ...(user.role === 'admin' && siteKeys() ? ['site'] : [])];
async function view(source) {
  const rows = await all('SELECT id, kind, symbol, net_amount, qty, per_share_amount, date, sub_type, status, parent_id FROM dividend_activities WHERE source = ? ORDER BY date DESC LIMIT 20000', source);
  const j = joinTax(rows), sync = await one('SELECT at, ok, added, changed, error, via FROM dividend_sync WHERE source = ?', source);
  return { rows: j.rows, unlinkedTax: j.unlinked.length, totals: totals(j.rows), sync: sync || null };
}
export const divtrackRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const pick = (req, s) => { const ok = sourcesFor(req.user); return ok.includes(s) ? s : null; };
  r.get('/', async (req, res) => {
    const source = pick(req, String(req.query.source || 'u:' + req.user.id));
    if (!source) return res.status(403).json({ error: 'That account is not yours.' });
    res.json({ source, sources: sourcesFor(req.user).map(s => ({ id: s, label: s === 'site' ? 'Site account (environment keys)' : 'My Alpaca account' })), ...(await view(source)) });
  });
  // "Refresh now": one sync of the chosen account, at most 4 a minute per member.
  r.post('/refresh', async (req, res) => {
    const source = pick(req, String(req.body?.source || 'u:' + req.user.id));
    if (!source) return res.status(403).json({ error: 'That account is not yours.' });
    if (!rateLimit('divsync:' + req.user.id, 4, 60e3)) return res.status(429).json({ error: 'Refreshed a moment ago. Try again in a minute.' });
    const out = await syncSource(source, { via: 'refresh', tries: 3 }); // a member is waiting: 1 s and 2 s, not 15 s
    if (out.skipped) return res.status(409).json({ error: 'Connect an Alpaca account first (Accounts page).' });
    res.status(out.ok ? 200 : 502).json(out.ok ? out : { error: 'Alpaca did not answer: ' + out.error });
  });
  return r;
})();
