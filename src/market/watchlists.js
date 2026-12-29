// Watchlists kept on Brightolio (WATCH-01): they work with every account, practice money included. "My watchlist"
// (id "main") is the one on Market overview and in the WATCH text command; a member can add any number of lists.
// The answers have the same shape as Alpaca's watchlists, so the page draws both the same way.
// A-08: folders, the columns and sorting of each list, a color flag and a note per symbol, any order (public/watch-core.js
// has the checks). A-10: what another screen of the member replaced is kept (src/core/sync.js).
import express from 'express';
import crypto from 'node:crypto';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { shared } from '../core/shared-cache.js';
import { validSymbol } from '../trading/brokers.js';
import { keepVersion, markOf } from '../core/sync.js';
import * as W from '../../public/watch-core.js';
import * as DS from './datasources.js';
import { rows } from './overview.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const { MAX_LISTS, MAX_SYMBOLS, MAX_MAIN } = W;
const MAX_ALL = 3e6; // characters of all lists together, so one member's lists stay quick to read
const cleanName = n => { const s = String(n || '').trim().slice(0, 64); if (!s) throw bad('Name the watchlist'); return s; };
export function cleanSymbol(x) {
  const s = String(x || '').trim().toUpperCase();
  if (!validSymbol(s) && !/^[A-Z0-9]{2,10}\/[A-Z]{3,4}$/.test(s)) throw bad(s ? `"${s.slice(0, 20)}" is not a valid symbol` : 'Enter a symbol');
  return s;
}
const main = async uid => ({ ...(await getSetting(uid, 'watchlistMain', null) || {}), id: 'main', name: 'My watchlist', folder: '', symbols: await getSetting(uid, 'marketWatch', ['AAPL', 'MSFT', 'NVDA']) || [] });
const others = async uid => { const l = await getSetting(uid, 'watchlists', []); return Array.isArray(l) ? l : []; };
const out = w => ({ id: w.id, name: w.name, own: true, assets: w.symbols.map(symbol => ({ symbol })), folder: W.cleanFolder(w.folder), cols: W.cleanCols(w.cols), sort: W.cleanSort(w.sort), ...W.cleanMarks(w, w.symbols) });
async function find(uid, id) {
  const w = id === 'main' ? await main(uid) : (await others(uid)).find(x => x.id === id);
  if (!w) throw bad('That watchlist no longer exists', 404);
  return w;
}
async function saveOthers(uid, l) { if (JSON.stringify(l).length > MAX_ALL) throw bad('Your watchlists are full. Delete a list or some notes you no longer use first.'); await setSetting(uid, 'watchlists', l); }
/** A list as it is kept: only what differs from a plain list takes space. */
const pack = w => { const m = W.cleanMarks(w, w.symbols), o = { id: w.id, name: w.name, symbols: w.symbols }; if (W.cleanFolder(w.folder)) o.folder = W.cleanFolder(w.folder); if (w.cols?.length) o.cols = W.cleanCols(w.cols); if (W.cleanSort(w.sort)) o.sort = W.cleanSort(w.sort); if (Object.keys(m.flags).length) o.flags = m.flags; if (Object.keys(m.notes).length) o.notes = m.notes; return o; };
async function save(uid, w) {
  const symbols = [...new Set(w.symbols)], max = w.id === 'main' ? MAX_MAIN : MAX_SYMBOLS;
  if (symbols.length > max) throw bad(`Up to ${max} symbols in this list`);
  const n = pack({ ...w, symbols });
  if (w.id === 'main') { await setSetting(uid, 'marketWatch', symbols); const { id, name, symbols: _, ...rest } = n; await setSetting(uid, 'watchlistMain', rest); }
  else { const l = [...await others(uid)], i = l.findIndex(x => x.id === w.id); if (i < 0) l.push(n); else l[i] = n; await saveOthers(uid, l); }
  return out({ ...w, symbols });
}
// The last 30 daily closes, for the small trend line; shared by everyone and kept an hour.
const spark = (s, uid) => shared(`watchspark:${s}`, 36e5, 36e5, async () => (await DS.bars(s, new Date(Date.now() - 50 * 864e5).toISOString().slice(0, 10), uid))?.closes?.slice(-30) || []).catch(() => []);
const day = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
/** The next earnings date of each symbol, from the calendar of the coming three months (one read, shared by everyone for six hours). */
export async function earnings(symbols) {
  const E = await import('./events.js'); if (!E.eventsEnabled()) return null;
  const list = await shared(`earncal:${day(Date.now())}`, 6 * 36e5, 24 * 36e5, async () => { const by = {}; for (let k = 0; k < 90; k += 15) for (const e of await E.earningsCalendar(day(Date.now() + k * 864e5), day(Date.now() + (k + 14) * 864e5))) if (e.symbol && (!by[e.symbol] || e.date < by[e.symbol].date)) by[e.symbol] = { date: e.date, when: e.when, eps: e.epsEstimate ?? null, quarter: e.quarter ?? null }; return by; }).catch(() => null);
  return list && Object.fromEntries(symbols.filter(s => list[s]).map(s => [s, list[s]]));
}

// Changes of one member run one after the other, so two quick ones (a flag, then a drag) never undo each other.
const line = new Map();
const inLine = fn => async (req, res) => {
  if (!rateLimit('wl:' + req.user.id, 240, 60e3)) throw bad('Too many changes; try again in a minute', 429);
  const uid = req.user.id, before = line.get(uid) || Promise.resolve(), mine = before.catch(() => {}).then(async () => { const replaced = await keepVersion(req, 'watchlists', { base: req.get('x-bo-base') }); const r = await fn(req, uid); return replaced ? { ...r, replaced } : r; });
  line.set(uid, mine); try { res.json(await mine); } finally { if (line.get(uid) === mine) line.delete(uid); }
};

export const watchlistsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => { res.set('X-BO-Sync', `watchlists ${await markOf(req.user.id, 'watchlists')}`); res.json([await main(req.user.id), ...await others(req.user.id)].map(out)); });
  // Everything a list can hold may come along, so a deleted list can be put back as it was.
  r.post('/', inLine(async (req, uid) => {
    if ((await others(uid)).length >= MAX_LISTS - 1) throw bad(`Up to ${MAX_LISTS} watchlists`);
    const b = req.body || {}; return save(uid, { id: 'w' + crypto.randomBytes(6).toString('hex'), name: cleanName(b.name), symbols: (Array.isArray(b.symbols) ? b.symbols : []).map(cleanSymbol), folder: b.folder, cols: Array.isArray(b.cols) ? b.cols : null, sort: b.sort, flags: b.flags, notes: b.notes });
  }));
  // The order of the lists (My watchlist is always first), and a folder's name.
  r.put('/order', inLine(async (req, uid) => { const l = await others(uid), by = new Map(l.map(w => [w.id, w])); await saveOthers(uid, W.reorder(l.map(w => w.id), (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String)).map(id => by.get(id))); return { ok: true }; }));
  r.put('/folder', inLine(async (req, uid) => { const from = W.cleanFolder(req.body?.from), to = W.cleanFolder(req.body?.to); if (!from) throw bad('Name the folder'); const l = await others(uid); if (!l.some(w => W.cleanFolder(w.folder) === from)) throw bad('That folder no longer exists', 404); await saveOthers(uid, l.map(w => (W.cleanFolder(w.folder) === from ? pack({ ...w, folder: to }) : w))); return { ok: true }; }));
  r.get('/:id', async (req, res) => res.json(out(await find(req.user.id, req.params.id))));
  // Prices for one list: the last price, the day's change, where each came from, and the 30-day trend.
  r.get('/:id/prices', async (req, res) => {
    const { symbols } = await find(req.user.id, req.params.id), bare = req.query.spark === '0';
    const [px, sp] = await Promise.all([rows(symbols, req.user.id), bare ? [] : Promise.all(symbols.map(s => spark(s, req.user.id)))]);
    res.json(px.map((p, i) => ({ ...p, ...(bare ? {} : { closes: sp[i] }) })));
  });
  // The other columns: the figures of the scanner for the symbols of this list, and the next earnings date.
  r.get('/:id/figures', async (req, res) => {
    if (!rateLimit('wlf:' + req.user.id, 60, 60e3)) throw bad('Too many requests; try again in a minute', 429);
    const w = await find(req.user.id, req.params.id), cols = W.cleanCols(String(req.query.cols || '').split(',')), need = W.needs(cols), M = await import('./marketscan.js');
    const [fig, earn] = await Promise.all([need.figures.length && w.symbols.length ? (async () => { const m = await M.market().catch(() => null), x = await M.listRows(w.symbols, m, req.user.id, Date.now(), {}); return { ...x, at: m?.at || Date.now(), day: m?.day || null }; })() : null, need.earn ? earnings(w.symbols) : undefined]);
    res.json({ rows: Object.fromEntries((fig?.rows || []).map(x => [x.s, Object.fromEntries(need.figures.map(c => [c, x[c] ?? null]))])), at: fig?.at || null, day: fig?.rows[0]?.day || fig?.day || null, sample: fig?.source === 'sample', ...(need.earn ? { earn: earn || {}, earnOff: earn === null } : {}) });
  });
  r.put('/:id', inLine(async (req, uid) => {
    const w = await find(uid, req.params.id);
    if (w.id === 'main') throw bad('My watchlist keeps its name');
    return save(uid, { ...w, name: cleanName(req.body?.name) });
  }));
  // The folder, columns, sorting and order of a list; flags and notes are merged symbol by symbol.
  r.patch('/:id', inLine(async (req, uid) => {
    const w = { ...await find(uid, req.params.id) }, b = req.body || {}, fixed = w.id === 'main';
    if (b.name !== undefined && !fixed) w.name = cleanName(b.name); if (b.folder !== undefined && !fixed) w.folder = W.cleanFolder(b.folder);
    if (b.cols !== undefined) w.cols = W.cleanCols(b.cols); if (b.sort !== undefined) w.sort = W.cleanSort(b.sort); if (Array.isArray(b.order)) w.symbols = W.reorder(w.symbols, b.order.map(String));
    const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}); w.flags = { ...w.flags, ...obj(b.flags) }; w.notes = { ...w.notes, ...obj(b.notes) }; return save(uid, w);
  }));
  r.delete('/:id', inLine(async (req, uid) => {
    const w = await find(uid, req.params.id);
    if (w.id === 'main') throw bad('My watchlist stays; remove its symbols instead');
    await setSetting(uid, 'watchlists', (await others(uid)).filter(x => x.id !== w.id));
    return { ok: true };
  }));
  // symbol: one; symbols: several; at: the place in the list (Undo puts a removed one back where it was).
  r.post('/:id/assets', inLine(async (req, uid) => {
    const w = await find(uid, req.params.id), b = req.body || {}, add = (Array.isArray(b.symbols) ? b.symbols.slice(0, MAX_SYMBOLS + 1) : [b.symbol]).map(cleanSymbol).filter(s => !w.symbols.includes(s)), at = Number.isInteger(b.at) && b.at >= 0 ? Math.min(b.at, w.symbols.length) : w.symbols.length, l = [...w.symbols]; l.splice(at, 0, ...add);
    return save(uid, { ...w, symbols: l, flags: { ...w.flags, ...(add.length === 1 && b.flag ? { [add[0]]: b.flag } : {}) }, notes: { ...w.notes, ...(add.length === 1 && b.note ? { [add[0]]: b.note } : {}) } });
  }));
  r.delete('/:id/assets/:symbol', inLine(async (req, uid) => { const w = await find(uid, req.params.id), s = cleanSymbol(req.params.symbol); return save(uid, { ...w, symbols: w.symbols.filter(x => x !== s) }); }));
  return r;
})();
