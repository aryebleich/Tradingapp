// CHART-01 (registry T-04): chart drawings saved to the account instead of the device, per symbol
// and timeframe, so trend lines, boxes, horizontal lines and Fibonacci levels follow the user to
// another browser or phone. Only the user's own rows are ever read or written; the shape check is
// the page's own (public/chartsync.js cleanDrawings), so nothing but known shapes with numbers is kept.
import express from 'express';
import { one, all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { cleanDrawings, symOk, tfOk } from '../../public/chartsync.js';

export const MAX_SETS = 500; // symbol and timeframe pairs with drawings, per user
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const args = q => {
  const symbol = String(q.symbol || '').toUpperCase().trim(), tf = String(q.tf || '');
  if (!symOk(symbol)) throw bad('Unknown symbol');
  if (!tfOk(tf)) throw bad('Unknown timeframe');
  return { symbol, tf };
};

export async function getDrawings(userId, symbol, tf) {
  const r = await one('SELECT data, updated_at FROM chart_drawings WHERE user_id = ? AND symbol = ? AND tf = ?', userId, symbol, tf);
  let d = []; try { d = cleanDrawings(JSON.parse(r?.data || '[]')); } catch { d = []; }
  return { symbol, tf, drawings: d, updatedAt: r?.updated_at || null };
}
export async function saveDrawings(userId, symbol, tf, list) {
  const d = cleanDrawings(list);
  if (!d.length) { await run('DELETE FROM chart_drawings WHERE user_id = ? AND symbol = ? AND tf = ?', userId, symbol, tf); return { symbol, tf, drawings: [], updatedAt: null }; }
  const has = await one('SELECT 1 x FROM chart_drawings WHERE user_id = ? AND symbol = ? AND tf = ?', userId, symbol, tf);
  if (!has && (await one('SELECT COUNT(*) n FROM chart_drawings WHERE user_id = ?', userId)).n >= MAX_SETS) throw bad(`Drawings are kept on up to ${MAX_SETS} charts; erase the drawings on an old chart first`, 409);
  const t = now();
  await run('INSERT INTO chart_drawings (user_id, symbol, tf, data, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, symbol, tf) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at', userId, symbol, tf, JSON.stringify(d), t);
  return { symbol, tf, drawings: d, updatedAt: t };
}

export const chartDrawingsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the drawings' }); } };
  // The charts that have drawings (symbol, timeframe, how many), newest first.
  r.get('/list', wrap(async (req, res) => {
    const rows = await all('SELECT symbol, tf, data, updated_at FROM chart_drawings WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100', req.user.id);
    res.json(rows.map(x => { let n = 0; try { n = JSON.parse(x.data).length; } catch {} return { symbol: x.symbol, tf: x.tf, count: n, updatedAt: x.updated_at }; }));
  }));
  r.get('/', wrap(async (req, res) => { const { symbol, tf } = args(req.query); res.json(await getDrawings(req.user.id, symbol, tf)); }));
  r.put('/', wrap(async (req, res) => {
    if (!rateLimit('draw:' + req.user.id, 120, 60e3)) throw bad('Too many saves; try again in a minute', 429);
    const { symbol, tf } = args(req.body || {});
    if (!Array.isArray(req.body?.drawings)) throw bad('drawings must be a list');
    res.json(await saveDrawings(req.user.id, symbol, tf, req.body.drawings));
  }));
  return r;
})();
