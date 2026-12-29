// CHART-01 (registry T-04): chart drawings saved to the account instead of the device, per symbol
// and timeframe, so trend lines, boxes, horizontal lines and Fibonacci levels follow the user to
// another browser or phone. Only the user's own rows are ever read or written; the shape check is
// the page's own (public/chartsync.js cleanDrawings), so nothing but known shapes with numbers is kept.
import express from 'express';
import { tfInfo } from '../../public/chart-core.js';
import { one, all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { cleanDrawings, symOk, tfOk, MAX_DRAWINGS } from '../../public/chartsync.js';

export const MAX_SETS = 500; // symbols with drawings, per user
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const args = q => {
  const symbol = String(q.symbol || '').toUpperCase().trim(), tf = tfInfo(q.tf)?.tf;
  if (!symOk(symbol)) throw bad('Unknown symbol');
  if (!tfOk(tf)) throw bad('Unknown timeframe');
  return { symbol, tf };
};

async function getRow(userId, symbol, tf) {
  const r = await one('SELECT data, updated_at FROM chart_drawings WHERE user_id = ? AND symbol = ? AND tf = ?', userId, symbol, tf);
  let d = []; try { d = cleanDrawings(JSON.parse(r?.data || '[]')); } catch { d = []; }
  return { symbol, tf, drawings: d, updatedAt: r?.updated_at || null };
}
async function saveRow(userId, symbol, tf, list) {
  const d = cleanDrawings(list);
  if (!d.length) { await run('DELETE FROM chart_drawings WHERE user_id = ? AND symbol = ? AND tf = ?', userId, symbol, tf); return { symbol, tf, drawings: [], updatedAt: null }; }
  const has = await one('SELECT 1 x FROM chart_drawings WHERE user_id = ? AND symbol = ?', userId, symbol);
  if (!has && (await one('SELECT COUNT(DISTINCT symbol) n FROM chart_drawings WHERE user_id = ?', userId)).n >= MAX_SETS) throw bad(`Drawings are kept for up to ${MAX_SETS} symbols; erase the drawings of an old one first`, 409);
  const t = now();
  await run('INSERT INTO chart_drawings (user_id, symbol, tf, data, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, symbol, tf) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at', userId, symbol, tf, JSON.stringify(d), t);
  return { symbol, tf, drawings: d, updatedAt: t };
}

// CH-03: a drawing shows on every timeframe of its symbol (row "all") unless the member keeps it on the one it was drawn on
// (that timeframe's row, marked only). Drawings from before this were kept per timeframe, so they stay where they were.
export const ALL = 'all';
export async function getDrawings(userId, symbol, tf) {
  const [a, b] = await Promise.all([getRow(userId, symbol, ALL), getRow(userId, symbol, tf)]), at = Math.max(a.updatedAt || 0, b.updatedAt || 0) || null;
  return { symbol, tf, drawings: [...a.drawings, ...b.drawings.map(d => ({ ...d, only: true }))].slice(0, 2 * MAX_DRAWINGS), updatedAt: at };
}
/** base: the updatedAt the page last saw. When the account has something newer, 409 with the account's list, and the page merges the two. */
export async function saveDrawings(userId, symbol, tf, list, base) {
  const d = cleanDrawings(list), now0 = await getDrawings(userId, symbol, tf);
  if (base !== undefined && (now0.updatedAt || 0) !== (+base || 0)) throw Object.assign(bad('These drawings changed on another screen', 409), { latest: now0 });
  await saveRow(userId, symbol, ALL, d.filter(x => !x.only)); await saveRow(userId, symbol, tf, d.filter(x => x.only)); return getDrawings(userId, symbol, tf);
}

export const chartDrawingsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the drawings', ...(e.latest ? { latest: e.latest } : {}) }); } };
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
    res.json(await saveDrawings(req.user.id, symbol, tf, req.body.drawings, req.body.base));
  }));
  return r;
})();
