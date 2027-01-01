// A-10 (docs/PRO_SPEC.md): watchlists, boards, Home layouts, chart settings, drawings, scans and alerts stay the same on every
// open screen of a member. One stream tells this screen which topic changed (never the content); the page that shows the
// topic reads it again. A screen that was hidden or offline asks what changed since, when it is back. src/core/sync.js.
import { toast } from './fx.js';
export const SCREEN = Math.random().toString(36).slice(2, 12).padEnd(10, '0');
const HIDE_MS = 30e3, KEY = 'bo:sync', known = new Map(), copies = new Map(); // topic -> the time of the version this screen has; path -> when a saved copy was made
let api = null, signedIn = () => false, forget = () => {}, es = null, since = 0, hideT = 0, refused = 0;

/** The topic of a path, for the header that says which version this screen has seen. */
export const topicOf = p => (/^\/watchlists(\/|$)/.test(p) ? 'watchlists' : /^\/prefs\/(boards|charts|home)(\?|$)/.test(p) ? 'prefs:' + /^\/prefs\/(\w+)/.exec(p)[1] : null);
export function headers(path, write) { const t = write && topicOf(path); return { 'X-BO-Screen': SCREEN, ...(t ? { 'X-BO-Base': String(known.get(t) || 0) } : {}) }; }
/** Called with every answer: which version it was, and whether it is a copy saved on this device. */
export function answered(path, r) {
  const [t, at] = (r.headers.get('x-bo-sync') || '').split(' '), off = r.headers.get('x-qp-offline') === '1'; if (t && +at && !off) known.set(t, Math.max(known.get(t) || 0, +at));
  if (off) copies.set(path, +r.headers.get('x-qp-saved') || Date.now()); else copies.delete(path);
  if (!es) connect(); // the first answer after signing in
}
/** When the copy on this device was made, if the last answer for this path was one (no connection). */
export const savedAt = path => copies.get(path) || null;
export const offline = () => navigator.onLine === false;

function tell(topic, about, at, device) { if (at && at <= (known.get(topic) || 0)) return; if (at) known.set(topic, at); forget(topic); document.dispatchEvent(new CustomEvent(KEY, { detail: { topic, about, at, device } })); }
/** A page that shows a topic: fn({ topic, about, at, device }) when another screen changed it. Returns the stop function. */
export function onSync(topics, fn) { const l = [].concat(topics), h = e => { if (l.includes(e.detail.topic)) fn(e.detail); }; document.addEventListener(KEY, h); return () => document.removeEventListener(KEY, h); }
/** New news items as they arrive: fn([item…]). Returns the stop function. */
export function onNews(fn) { const h = e => fn(e.detail); document.addEventListener('bo:news', h); return () => document.removeEventListener('bo:news', h); }
async function catchUp() {
  try { const s = await api('/sync/state'); if (since) for (const [t, at] of Object.entries(s.marks)) if (at > Math.max(since, known.get(t) || 0)) tell(t, '', at, ''); since = Math.max(since, s.now); } catch { /* the next connection asks again */ }
}
function connect() {
  if (es || Date.now() < refused || !signedIn() || document.hidden || offline() || typeof EventSource !== 'function') return;
  es = new EventSource(`/api/sync/stream?screen=${SCREEN}`); es.addEventListener('hello', catchUp);
  es.addEventListener('changed', e => { try { const m = JSON.parse(e.data); if (m.topic === 'holdings') { document.dispatchEvent(new CustomEvent('bo:holdings')); return; } // POSCL-01: an order ran somewhere
    tell(m.topic, m.about || '', m.at, m.device); since = Math.max(since, m.at); } catch { /* not ours */ } });
  es.addEventListener('news', e => { try { const l = JSON.parse(e.data); document.dispatchEvent(new CustomEvent('bo:news', { detail: l })); } catch { /* not ours */ } });
  es.onerror = () => { if (es?.readyState === 2) { drop(); refused = Date.now() + 15e3; setTimeout(connect, 15100); } }; // the browser tries again by itself unless the server refused
}
function drop() { es?.close(); es = null; }
export function start(o) {
  ({ api, signedIn, forget } = o); connect();
  document.addEventListener('visibilitychange', () => { clearTimeout(hideT); if (document.hidden) hideT = setTimeout(drop, HIDE_MS); else connect(); });
  addEventListener('online', () => { drop(); connect(); }); addEventListener('offline', drop); document.addEventListener('qp:signout', () => { drop(); known.clear(); copies.clear(); since = 0; });
}

const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** This screen's change replaced one made elsewhere: say so, with the way back. */
export function sayReplaced(r, what, done) {
  if (!r) return; toast({ title: `Your change to ${what} was kept`, body: `It replaced one from ${r.device || 'another screen'} at ${clock(r.at)}.`, ms: 12000, act: ['Use that one instead', async () => { await api('/sync/restore/' + r.id, { body: {} }); await done?.(); }] });
}
/** Another screen changed what is shown here: say so, with Undo when the page can go back. */
let lastSaid = null; // one message per thing: a newer one takes its place
export const sayChanged = (d, what, undo) => { if (lastSaid?.what === what) lastSaid.el?.remove(); lastSaid = { what, el: toast({ title: `${what} updated`, body: d.device ? `Changed on ${d.device}.` : 'Changed on another screen while this one was away.', ms: undo ? 10000 : 4000, ...(undo ? { act: ['Undo', undo] } : {}) }) }; };
export const savedText = t => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], same ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

/** Settings → On all your devices: what follows the account, and the earlier versions that can be brought back. */
export function syncCard({ esc, api: call, act }) {
  const el = document.createElement('div'); el.className = 'card'; el.id = 'syncCard';
  const own = () => { try { return localStorage.getItem('qp_chart_own') === '1'; } catch { return false; } };
  const draw = async () => {
    const h = await call('/sync/history').catch(() => ({ versions: [] }));
    el.innerHTML = `<h2>The same on all your devices</h2><p class="mu" style="margin-top:0">Watchlists, Workspace boards, Home layouts, chart settings, drawings, saved scans and alerts follow your account. A change shows on your other open screens within a second or two. If two screens change the same thing, the latest change wins and the other one is kept here.</p>
      <label class="chk"><input type="checkbox" ${own() ? '' : 'checked'}> Use my latest chart settings and indicators on this device too</label>
      <h3>Earlier versions</h3>${h.versions.length ? `<ul class="sync-l">${h.versions.slice(0, 12).map(v => `<li><span><b>${esc(v.name)}</b><span class="mu">${esc([v.size, savedText(v.at), v.device].filter(Boolean).join(', '))}</span></span><button type="button" class="small ghost" data-back="${v.id}" aria-label="Bring back ${esc(v.name)} of ${esc(savedText(v.at))}">Bring back</button></li>`).join('')}</ul>` : '<p class="mu">None yet. Up to ten versions of each are kept for 30 days.</p>'}<div class="err" role="status"></div>`;
    el.querySelector('input').onchange = e => { try { e.target.checked ? localStorage.removeItem('qp_chart_own') : localStorage.setItem('qp_chart_own', '1'); } catch { /* a private window */ } };
    el.querySelectorAll('[data-back]').forEach(b => act(b, async () => { const r = await call('/sync/restore/' + b.dataset.back, { body: {} }); forget(r.topic); await draw(); return ''; }, el.querySelector('.err')));
  };
  draw(); return el;
}
