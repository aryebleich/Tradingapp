// CH-05, P-04 (docs/PRO_SPEC.md): the price history behind the charts. One copy per symbol and timeframe is shared by every
// chart of the page and kept on this device (IndexedDB), so a chart opens from the last prices at once and then asks only
// for what is new. When a split or a dividend changed the past, the kept copy no longer matches and is loaded again whole.
// Signing out deletes it. Prices only: nothing about the account is stored here.
import { tfInfo } from './chart-core.js';
import { group } from './ws-core.js';
import { unpack } from './bars-pack.js'; // MB-06
import { weak, timed } from './net.js';

const DAY = 864e5, FRESH = 20e3, MAX_MEM = 24, MAX_DISK = 60, MAX_BARS = 20000, DB = 'brightolio-bars';
const mem = new Map();

// ---------- pure ----------
/** New bars over the kept ones (same time = replaced), or null when the overlap no longer agrees (a split or dividend). */
export function mergeBars(old, add) {
  if (!old.length) return add; if (!add.length) return old;
  const from = add[0].t; let k = old.length; while (k > 0 && old[k - 1].t >= from) k--;
  const over = old.slice(k), at = new Map(add.map(b => [b.t, b]));
  // The newest kept bar may have been unfinished; the ones before it were final.
  for (const b of over.slice(0, -1)) { const n = at.get(b.t); if (n && Math.abs(n.c / b.c - 1) > 0.0002) return null; }
  return [...old.slice(0, k), ...add];
}
export const toBars = rows => unpack(rows).filter(b => b.t && b.c > 0);

/** How far back the first request goes: on a weak connection less than half, but enough for a 200-day average; the rest comes when the chart is moved back. */
export const firstDays = (info, light) => (light ? Math.max(5, Math.min(info.days, Math.round(info.days * 0.45))) : info.days);

// ---------- the copy on this device ----------
let dbp = null;
const open = () => (dbp ||= new Promise(res => { if (typeof indexedDB === 'undefined') return res(null); try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('b', { keyPath: 'k' }).createIndex('at', 'at'); q.onsuccess = () => res(q.result); q.onerror = q.onblocked = () => res(null); } catch { res(null); } }));
const ask = async (mode, f) => { const db = await open(); if (!db) return null; return new Promise(res => { try { const tx = db.transaction('b', mode), r = f(tx.objectStore('b')); tx.oncomplete = () => res(r?.result ?? null); tx.onerror = tx.onabort = () => res(null); } catch { res(null); } }); };
async function writeDisk(k, e) {
  await ask('readwrite', s => s.put({ k, bars: e.bars.slice(-6000), source: e.source, at: Date.now() }));
  if ((await ask('readonly', s => s.count())) > MAX_DISK) await ask('readwrite', s => { let left = 10; s.index('at').openCursor().onsuccess = ev => { const c = ev.target.result; if (c && left-- > 0) { c.delete(); c.continue(); } }; });
}
export async function forgetBars() { mem.clear(); const db = await open(); db?.close(); dbp = null; try { indexedDB.deleteDatabase(DB); } catch { /* no database on this device */ } }
if (typeof document !== 'undefined') document.addEventListener('qp:signout', () => { forgetBars(); });

// ---------- asking ----------
const iso = t => new Date(t).toISOString().slice(0, 16) + ':00Z';
async function fetchBars(api, sym, info, start, end, tail = false) {
  let err = null; const t0 = Date.now();
  try {
    const d = await api(`/alpaca/data/bars?symbols=${encodeURIComponent(sym)}&timeframe=${info.tf}&start=${iso(start)}${end ? `&end=${iso(end)}` : ''}&limit=10000&compact=1`), rows = d[sym] || Object.values(d)[0];
    if (tail) timed(Date.now() - t0);
    if (rows?.length || rows?.t?.length) return { bars: toBars(rows), ohlc: true, source: 'Alpaca' };
    if (end || tail) return { bars: [], ohlc: true };
  } catch (e) { err = e; }
  if (tail) throw err; // real candles are kept rather than replaced by daily closes
  if (info.intraday) throw new Error(err?.status === 429 ? err.message : 'Intraday charts aren\'t available right now');
  if (end) return { bars: [], ohlc: true };
  const p = (await api(`/code/prices?symbols=${encodeURIComponent(sym)}&start=${iso(start).slice(0, 10)}`))[sym]; if (!p?.close?.length) throw new Error(`No prices for ${sym}`);
  const b = p.close.map((c, i) => { const o = p.close[i - 1] ?? c; return { t: Date.parse(p.dates[i]), o, h: Math.max(c, o), l: Math.min(c, o), c, v: 0 }; });
  return { bars: info.unit === 'Day' ? b : group(b, info.tf), ohlc: false, synthetic: p.source === 'synthetic', source: p.source };
}
/**
 * The bars of one symbol and timeframe. onKept(entry) is called at once when a kept copy exists. Charts asking together
 * share one request. The entry { bars, ohlc, source, synthetic, at, saved, first } is the same object for every chart.
 */
export async function history(api, sym, tf, { onKept = () => {}, since = null } = {}) {
  const info = tfInfo(tf), k = `${sym}|${info.tf}`; let e = mem.get(k);
  if (e) { mem.delete(k); mem.set(k, e); if (e.bars.length) onKept(e); }
  else {
    mem.set(k, e = { bars: [], ohlc: true, at: 0, sym, info }); while (mem.size > MAX_MEM) mem.delete(mem.keys().next().value);
    const d = await ask('readonly', s => s.get(k)); if (d?.bars?.length && !e.bars.length && Date.now() - d.at < 30 * DAY) { Object.assign(e, { bars: d.bars, source: d.source, saved: d.at }); onKept(e); }
  }
  const start = Math.min(since ?? Infinity, Date.now() - firstDays(info, weak()) * DAY), need = e.bars.length && since != null && since < e.bars[0].t - info.ms * 5 && !e.done;
  if (e.p) { await e.p; if (!need) return e; }
  else if (Date.now() - e.at < FRESH && !need) return e;
  e.p = (async () => {
    const tail = e.bars.length > 6 && !need && e.ohlc ? e.bars.at(-6).t : null;
    let r = await fetchBars(api, sym, info, tail ?? start, null, !!tail), merged = tail && r.ohlc ? mergeBars(e.bars, r.bars) : r.bars;
    if (merged === null) { r = await fetchBars(api, sym, info, start); merged = r.bars; }
    Object.assign(e, { bars: merged.slice(-MAX_BARS), ohlc: r.ohlc, source: r.source || e.source, synthetic: !!r.synthetic, at: Date.now(), saved: null });
    if (r.ohlc && merged.length) writeDisk(k, e);
  })().finally(() => { e.p = null; });
  await e.p; return e;
}
/** Older bars in front, when the member moves the chart back past the first one. Returns how many were added. */
export async function older(api, e, until = Infinity) {
  if (e.o) return e.o; // another chart is already asking: its bars count for both
  if (e.done || !e.ohlc || !e.bars.length || e.bars.length >= MAX_BARS) return 0;
  e.o = (async () => {
    const first = e.bars[0].t, r = await fetchBars(api, e.sym, e.info, Math.min(first - e.info.days * DAY, until), first - 60e3), add = r.bars.filter(b => b.t < first);
    if (!add.length) { e.done = true; return 0; } e.bars = [...add, ...e.bars]; return add.length;
  })().catch(() => { e.done = true; return 0; });
  const n = await e.o; e.o = null; return n;
}
