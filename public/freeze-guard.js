// FREEZE-01: the page never looks frozen, and real freezes get reported.
// 1. A page still on its loading outline after 8 seconds gets a bar: "Still loading…" with Try again,
//    Reload and Dashboard, so nobody is left waiting on a blank page (the menu keeps working meanwhile).
// 2. Long tasks (moments the screen could not react) and slow loads are counted by page: each one of 200 ms
//    or more with its length, the shorter ones from 50 ms up (P-02) as a number of hitches; they are
//    sent to the server now and then (POST /api/client-perf, signed in only: counts and times, no text).
//    Admin → Hosting shows the worst pages next to the server's slowest routes.
export const STUCK_MS = 8000, TASK_MS = 200, HITCH_MS = 50, SLOW_MS = 3000, FLUSH_MS = 300e3;
const routeOf = () => ((location.hash.slice(2) || 'dashboard').split(/[?/]/)[0] || 'dashboard').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'dashboard';

// Pure: the counts waiting to be sent, by page.
export const emptyStore = () => ({ pages: {} });
const slot = (s, r) => (s.pages[r] ||= { tasks: [], hitches: 0, stuck: 0, slow: [] });
export const noteTask = (s, r, d) => { if (d >= TASK_MS) { const p = slot(s, r); if (p.tasks.length < 50) p.tasks.push(Math.round(d)); } else if (d >= HITCH_MS) slot(s, r).hitches++; };
export const noteStuck = (s, r) => { slot(s, r).stuck++; };
export const noteSlow = (s, r, d) => { if (d >= SLOW_MS) { const p = slot(s, r); if (p.slow.length < 10) p.slow.push(Math.round(d)); } };
export const take = s => { const out = Object.keys(s.pages).length ? { pages: s.pages } : null; s.pages = {}; return out; };

const store = emptyStore();
let started = false;

// Called when a page starts to draw into view (a fresh container holding the loading outline).
export function guardRender(view, { retry, stuckMs = STUCK_MS } = {}) {
  const t0 = Date.now(), r = routeOf();
  const loading = () => view.isConnected && !!view.querySelector(':scope > .skel');
  let bar = null;
  const stuck = setTimeout(() => {
    if (!loading()) return;
    noteStuck(store, r);
    bar = document.createElement('div'); bar.className = 'slowbar'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>This page is taking longer than usual. The menu still works.</span> <button type="button" class="small" data-fg="retry">Try again</button> <button type="button" class="small ghost" data-fg="reload">Reload</button> <a class="small" href="#/dashboard">Dashboard</a>';
    bar.querySelector('[data-fg=retry]').onclick = () => (retry ? retry() : location.reload());
    bar.querySelector('[data-fg=reload]').onclick = () => location.reload();
    view.prepend(bar);
  }, stuckMs);
  // When the outline goes, a slow load is counted (checked twice a second, for at most a minute).
  const poll = setInterval(() => {
    const gone = !view.isConnected, done = !gone && !view.querySelector(':scope > .skel');
    if (done) noteSlow(store, r, Date.now() - t0);
    if (gone || done || Date.now() - t0 > 60e3) { clearInterval(poll); clearTimeout(stuck); bar?.remove(); }
  }, 500);
}

export function flush(signedIn, send = body => fetch('/api/client-perf', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify(body) })) {
  if (!signedIn()) { take(store); return; }
  const body = take(store); if (body) Promise.resolve().then(() => send(body)).catch(() => {});
}

export function startFreezeGuard({ signedIn = () => false } = {}) {
  if (started || typeof window === 'undefined') return; started = true;
  try { new PerformanceObserver(l => { const r = routeOf(); for (const e of l.getEntries()) noteTask(store, r, e.duration); }).observe({ type: 'longtask', buffered: true }); } catch { /* not in this browser (Safari): the stuck bar still works */ }
  setInterval(() => flush(signedIn), FLUSH_MS);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(signedIn); });
}
