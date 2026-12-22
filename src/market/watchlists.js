// Watchlists kept on Brightolio (WATCH-01): they work with every account, practice money included. "My watchlist"
// (id "main") is the one on Market overview and in the WATCH text command; a member can add more lists.
// The answers have the same shape as Alpaca's watchlists, so the page draws both the same way.
import express from 'express';
import crypto from 'node:crypto';
import { requireUser } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { shared } from '../core/shared-cache.js';
import { validSymbol } from '../trading/brokers.js';
import * as DS from './datasources.js';
import { rows } from './overview.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const MAX_LISTS = 20, MAX_SYMBOLS = 50, MAX_MAIN = 30; // Market overview shows up to 30
const cleanName = n => { const s = String(n || '').trim().slice(0, 64); if (!s) throw bad('Name the watchlist'); return s; };
export function cleanSymbol(x) {
  const s = String(x || '').trim().toUpperCase();
  if (!validSymbol(s) && !/^[A-Z0-9]{2,10}\/[A-Z]{3,4}$/.test(s)) throw bad(s ? `"${s.slice(0, 20)}" is not a valid symbol` : 'Enter a symbol');
  return s;
}
const main = async uid => ({ id: 'main', name: 'My watchlist', symbols: await getSetting(uid, 'marketWatch', ['AAPL', 'MSFT', 'NVDA']) || [] });
const others = async uid => { const l = await getSetting(uid, 'watchlists', []); return Array.isArray(l) ? l : []; };
const out = w => ({ id: w.id, name: w.name, own: true, assets: w.symbols.map(symbol => ({ symbol })) });
async function find(uid, id) {
  const w = id === 'main' ? await main(uid) : (await others(uid)).find(x => x.id === id);
  if (!w) throw bad('That watchlist no longer exists', 404);
  return w;
}
async function save(uid, w) {
  const symbols = [...new Set(w.symbols)], max = w.id === 'main' ? MAX_MAIN : MAX_SYMBOLS;
  if (symbols.length > max) throw bad(`Up to ${max} symbols in this list`);
  if (w.id === 'main') await setSetting(uid, 'marketWatch', symbols);
  else { const l = await others(uid), i = l.findIndex(x => x.id === w.id), n = { id: w.id, name: w.name, symbols }; if (i < 0) l.push(n); else l[i] = n; await setSetting(uid, 'watchlists', l); }
  return out({ ...w, symbols });
}
// The last 30 daily closes, for the small trend line; shared by everyone and kept an hour.
const spark = (s, uid) => shared(`watchspark:${s}`, 36e5, 36e5, async () => (await DS.bars(s, new Date(Date.now() - 50 * 864e5).toISOString().slice(0, 10), uid))?.closes?.slice(-30) || []).catch(() => []);

export const watchlistsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => res.json([await main(req.user.id), ...await others(req.user.id)].map(out)));
  r.post('/', async (req, res) => {
    if ((await others(req.user.id)).length >= MAX_LISTS - 1) throw bad(`Up to ${MAX_LISTS} watchlists`);
    res.json(await save(req.user.id, { id: 'w' + crypto.randomBytes(6).toString('hex'), name: cleanName(req.body?.name), symbols: (Array.isArray(req.body?.symbols) ? req.body.symbols : []).map(cleanSymbol) }));
  });
  r.get('/:id', async (req, res) => res.json(out(await find(req.user.id, req.params.id))));
  // Prices for one list: the last price, the day's change, where each came from, and the 30-day trend.
  r.get('/:id/prices', async (req, res) => {
    const { symbols } = await find(req.user.id, req.params.id);
    const [px, sp] = await Promise.all([rows(symbols, req.user.id), Promise.all(symbols.map(s => spark(s, req.user.id)))]);
    res.json(px.map((p, i) => ({ ...p, closes: sp[i] })));
  });
  r.put('/:id', async (req, res) => {
    const w = await find(req.user.id, req.params.id);
    if (w.id === 'main') throw bad('My watchlist keeps its name');
    res.json(await save(req.user.id, { ...w, name: cleanName(req.body?.name) }));
  });
  r.delete('/:id', async (req, res) => {
    const w = await find(req.user.id, req.params.id);
    if (w.id === 'main') throw bad('My watchlist stays; remove its symbols instead');
    await setSetting(req.user.id, 'watchlists', (await others(req.user.id)).filter(x => x.id !== w.id));
    res.json({ ok: true });
  });
  r.post('/:id/assets', async (req, res) => { const w = await find(req.user.id, req.params.id); res.json(await save(req.user.id, { ...w, symbols: [...w.symbols, cleanSymbol(req.body?.symbol)] })); });
  r.delete('/:id/assets/:symbol', async (req, res) => { const w = await find(req.user.id, req.params.id), s = cleanSymbol(req.params.symbol); res.json(await save(req.user.id, { ...w, symbols: w.symbols.filter(x => x !== s) })); });
  return r;
})();
