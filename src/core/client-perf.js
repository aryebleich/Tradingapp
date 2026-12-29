// FREEZE-01: freezes and slow pages as members' browsers see them (public/freeze-guard.js).
// A browser sends, now and then, the long tasks it saw (the screen could not react for 200 ms or more)
// and the pages still on their loading outline after 8 seconds, by page. Kept in memory per page
// (counts and the worst, no user, no address, no text), and shown in Admin → Hosting with the
// server's own slowest API routes, so a freeze on a phone can be traced to its page and its cause.
import express from 'express';
import { requireUser, requireAdmin, rateLimit } from './auth.js';
import { one, all, run } from './db.js';

const PAGES = new Map(), MAX_PAGES = 200, since = Date.now();
const page = r => (typeof r === 'string' && /^[a-z0-9-]{1,40}$/.test(r) ? r : null);
const ms = v => (Number.isFinite(+v) && +v >= 0 ? Math.min(600e3, Math.round(+v)) : null);

// Short hitches, 50 to 200 ms (P-02): only how many.
const hit = v => Math.min(2000, Math.max(0, Math.round(+v.hitches) || 0));
// One report's page in the saved shape (same filters as record).
function one1(v) {
  const t = (Array.isArray(v.tasks) ? v.tasks : []).slice(0, 50).map(ms).filter(x => x != null && x >= 200);
  const l = (Array.isArray(v.slow) ? v.slow : []).slice(0, 10).map(ms).filter(x => x != null && x >= 3000);
  return { tasks: t.length, hitches: hit(v), over1s: t.filter(x => x >= 1000).length, worstTask: Math.max(0, ...t), stuck: Math.min(10, Math.max(0, Math.round(+v.stuck) || 0)), slow: l.length, worstLoad: Math.max(0, ...l) };
}
// Pure: one report into the totals. report: { pages: { route: { tasks: [ms], stuck: n, slow: [ms] } } }
export function record(report, store = PAGES, t = Date.now()) {
  let n = 0;
  for (const [k, v] of Object.entries(report?.pages || {}).slice(0, 20)) {
    const r = page(k); if (!r || !v || typeof v !== 'object') continue;
    if (!store.has(r) && store.size >= MAX_PAGES) continue;
    const a = store.get(r) || { tasks: 0, hitches: 0, worstTask: 0, over1s: 0, stuck: 0, slow: 0, worstLoad: 0, at: 0 };
    for (const d of (Array.isArray(v.tasks) ? v.tasks : []).slice(0, 50).map(ms).filter(x => x != null && x >= 200)) { a.tasks++; a.worstTask = Math.max(a.worstTask, d); if (d >= 1000) a.over1s++; }
    a.hitches += hit(v);
    a.stuck += Math.min(10, Math.max(0, Math.round(+v.stuck) || 0));
    for (const d of (Array.isArray(v.slow) ? v.slow : []).slice(0, 10).map(ms).filter(x => x != null && x >= 3000)) { a.slow++; a.worstLoad = Math.max(a.worstLoad, d); }
    a.at = t; store.set(r, a); n++;
    if (store === PAGES) DELTA.set(r, addPage(DELTA.get(r) || {}, one1(v)));
  }
  return n;
}
// The pages worst first: stuck loads, then freezes over a second, then the longest task.
export function summary(store = PAGES) {
  const rows = [...store].map(([route, a]) => ({ route, ...a })).sort((x, y) => y.stuck - x.stuck || y.over1s - x.over1s || y.worstTask - x.worstTask);
  return { since, pages: rows.slice(0, 50) };
}
export const reset = () => { PAGES.clear(); DELTA.clear(); };

// ---------- FREEZE-02: kept across deploys ----------
// The totals above live in memory and start again at every deploy (several a day), so a week of real use
// never builds up there. What arrived since the last save is added to one row per day, page or route, every
// 10 minutes (and pruned after 30 days); Admin → Hosting reads the last 7 days from there.
const DELTA = new Map();
const DAY = d => new Date(d).toISOString().slice(0, 10);
const addPage = (a, b) => ({ tasks: (a.tasks || 0) + (b.tasks || 0), hitches: (a.hitches || 0) + (b.hitches || 0), over1s: (a.over1s || 0) + (b.over1s || 0), stuck: (a.stuck || 0) + (b.stuck || 0), slow: (a.slow || 0) + (b.slow || 0),
  worstTask: Math.max(a.worstTask || 0, b.worstTask || 0), worstLoad: Math.max(a.worstLoad || 0, b.worstLoad || 0) });
const addRoute = (a, b) => ({ n: (a.n || 0) + b.n, sum: (a.sum || 0) + b.sum, max: Math.max(a.max || 0, b.max), b: b.b.map((x, i) => x + (a.b?.[i] || 0)) });
let flushing = null;
export async function flush(t = Date.now()) {
  if (flushing) return flushing;
  flushing = (async () => {
    const R = await import('./reliability.js'), day = DAY(t);
    const pages = [...DELTA]; DELTA.clear();
    const rows = [...pages.map(([k, v]) => ['page', k, v]), ...R.takeRouteDelta().map(([k, v]) => ['route', k, v])];
    for (const [kind, key, v] of rows) {
      const old = await one('SELECT data FROM perf_days WHERE day = ? AND kind = ? AND key = ?', day, kind, key);
      const prev = old ? JSON.parse(old.data) : {};
      const data = kind === 'page' ? addPage(prev, v) : addRoute(prev, v);
      await run('INSERT INTO perf_days (day, kind, key, data) VALUES (?,?,?,?) ON CONFLICT (day, kind, key) DO UPDATE SET data = excluded.data', day, kind, key, JSON.stringify(data));
    }
    await run('DELETE FROM perf_days WHERE day < ?', DAY(t - 30 * 864e5));
    return rows.length;
  })().finally(() => { flushing = null; });
  return flushing;
}
let timer = null;
export function start() { if (!timer) { timer = setInterval(() => flush().catch(() => {}), 600e3); timer.unref?.(); } }

// Pure: the route's 95th percentile, read from its bands (the band's upper edge; the worst for the last band).
export function bandP95(r, bands) {
  const want = Math.ceil(r.n * 0.95); let seen = 0;
  for (let i = 0; i < bands.length; i++) { seen += r.b[i] || 0; if (seen >= want) return Number.isFinite(bands[i]) ? Math.min(bands[i], r.max) : r.max; }
  return r.max;
}
// The last `days` days: pages worst first (stuck, then freezes over 1 s), routes by p95 (at least 20 calls),
// and the one to fix first.
export async function week(days = 7, t = Date.now()) {
  const R = await import('./reliability.js');
  const rows = await all('SELECT kind, key, data FROM perf_days WHERE day >= ?', DAY(t - (days - 1) * 864e5));
  const P = new Map(), Q = new Map();
  for (const r of rows) {
    const d = JSON.parse(r.data);
    if (r.kind === 'page') P.set(r.key, addPage(P.get(r.key) || {}, d));
    else Q.set(r.key, addRoute(Q.get(r.key) || {}, d));
  }
  const pages = [...P].map(([route, a]) => ({ route, ...a })).sort((x, y) => y.stuck - x.stuck || y.over1s - x.over1s || y.worstTask - x.worstTask).slice(0, 15);
  const routes = [...Q].filter(([, a]) => a.n >= 20).map(([route, a]) => ({ route, count: a.n, avg: Math.round(a.sum / a.n), p95: bandP95(a, R.ROUTE_BANDS), max: a.max, over3s: (a.b[4] || 0) + (a.b[5] || 0) }))
    .sort((x, y) => y.p95 - x.p95 || y.avg - x.avg).slice(0, 10);
  const worst = pages.find(p => p.stuck || p.over1s) || null;
  return { days, from: DAY(t - (days - 1) * 864e5), pages, routes, fixFirst: worst ? { page: worst.route, why: worst.stuck ? `${worst.stuck} stuck load${worst.stuck === 1 ? '' : 's'}` : `${worst.over1s} freeze${worst.over1s === 1 ? '' : 's'} over 1 s` } : routes[0]?.p95 >= 3000 ? { route: routes[0].route, why: `p95 ${(routes[0].p95 / 1000).toFixed(1)} s` } : null };
}

export const clientPerfRouter = express.Router();
clientPerfRouter.post('/', requireUser, (req, res) => {
  if (!rateLimit('cperf:' + req.user.id, 6, 60e3)) return res.status(429).json({ error: 'Too many reports.' });
  if (JSON.stringify(req.body || {}).length > 8000) return res.status(413).json({ error: 'Too large.' });
  res.json({ ok: true, pages: record(req.body) });
});
clientPerfRouter.get('/admin', requireUser, requireAdmin, async (req, res) => {
  const R = await import('./reliability.js');
  await flush().catch(() => {}); // so the week includes what arrived in the last few minutes
  res.json({ ...summary(), server: R.routeTimes(60).sort((a, b) => (b.p95 || 0) - (a.p95 || 0)).slice(0, 10), lag: R.loadParts(), week: await week(7).catch(() => null) });
});
