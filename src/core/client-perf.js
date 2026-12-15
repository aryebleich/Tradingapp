// FREEZE-01: freezes and slow pages as members' browsers see them (public/freeze-guard.js).
// A browser sends, now and then, the long tasks it saw (the screen could not react for 200 ms or more)
// and the pages still on their loading outline after 8 seconds, by page. Kept in memory per page
// (counts and the worst, no user, no address, no text), and shown in Admin → Hosting with the
// server's own slowest API routes, so a freeze on a phone can be traced to its page and its cause.
import express from 'express';
import { requireUser, requireAdmin, rateLimit } from './auth.js';

const PAGES = new Map(), MAX_PAGES = 200, since = Date.now();
const page = r => (typeof r === 'string' && /^[a-z0-9-]{1,40}$/.test(r) ? r : null);
const ms = v => (Number.isFinite(+v) && +v >= 0 ? Math.min(600e3, Math.round(+v)) : null);

// Pure: one report into the totals. report: { pages: { route: { tasks: [ms], stuck: n, slow: [ms] } } }
export function record(report, store = PAGES, t = Date.now()) {
  let n = 0;
  for (const [k, v] of Object.entries(report?.pages || {}).slice(0, 20)) {
    const r = page(k); if (!r || !v || typeof v !== 'object') continue;
    if (!store.has(r) && store.size >= MAX_PAGES) continue;
    const a = store.get(r) || { tasks: 0, worstTask: 0, over1s: 0, stuck: 0, slow: 0, worstLoad: 0, at: 0 };
    for (const d of (Array.isArray(v.tasks) ? v.tasks : []).slice(0, 50).map(ms).filter(x => x != null && x >= 200)) { a.tasks++; a.worstTask = Math.max(a.worstTask, d); if (d >= 1000) a.over1s++; }
    a.stuck += Math.min(10, Math.max(0, Math.round(+v.stuck) || 0));
    for (const d of (Array.isArray(v.slow) ? v.slow : []).slice(0, 10).map(ms).filter(x => x != null && x >= 3000)) { a.slow++; a.worstLoad = Math.max(a.worstLoad, d); }
    a.at = t; store.set(r, a); n++;
  }
  return n;
}
// The pages worst first: stuck loads, then freezes over a second, then the longest task.
export function summary(store = PAGES) {
  const rows = [...store].map(([route, a]) => ({ route, ...a })).sort((x, y) => y.stuck - x.stuck || y.over1s - x.over1s || y.worstTask - x.worstTask);
  return { since, pages: rows.slice(0, 50) };
}
export const reset = () => PAGES.clear();

export const clientPerfRouter = express.Router();
clientPerfRouter.post('/', requireUser, (req, res) => {
  if (!rateLimit('cperf:' + req.user.id, 6, 60e3)) return res.status(429).json({ error: 'Too many reports.' });
  if (JSON.stringify(req.body || {}).length > 8000) return res.status(413).json({ error: 'Too large.' });
  res.json({ ok: true, pages: record(req.body) });
});
clientPerfRouter.get('/admin', requireUser, requireAdmin, async (req, res) => {
  const R = await import('./reliability.js');
  res.json({ ...summary(), server: R.routeTimes(60).sort((a, b) => (b.p95 || 0) - (a.p95 || 0)).slice(0, 10), lag: R.loadParts() });
});
