// A-10 (docs/PRO_SPEC.md): what a member changes on one device shows on the others. The change itself is saved by its own
// route; after it succeeded, `syncNotices` tells the member's other open screens which topic changed, over one stream per screen
// (GET /api/sync/stream). Nothing of the content travels on the stream: a screen reads the topic again through its own
// route, with its own sign-in. A screen that was away asks GET /api/sync/state and reads what is newer than what it has.
// The latest change wins. When it replaced a change made on another screen, that earlier version is kept (sync_history),
// so the member can bring it back.
import express from 'express';
import { one, all, run, now } from './db.js';
import { requireUser, rateLimit } from './auth.js';
import { publish as busSend, on as busOn } from './bus.js';
import { getSetting, setSetting } from './settings.js';

const KEEP = 10, KEEP_MS = 30 * 864e5, MAX_KEEP = 1.5e6; // versions per topic, their age, and the largest one kept (characters)
const STREAM_MS = 15 * 60e3;
const SAME_MS = 10 * 60e3; // changes of one screen within ten minutes are one step in the history
export const TOPICS = { 'prefs:boards': 'Workspace boards', 'prefs:charts': 'Chart layouts and indicator settings', 'prefs:home': 'Home layouts', watchlists: 'Watchlists' }; // the ones with a history
/** The topic a changed path belongs to, or null. */
export function topicOf(path, body = {}) {
  const p = String(path).replace(/^\/api/, '').split('?')[0];
  if (/^\/watchlists(\/|$)/.test(p) || p === '/market/overview/watch') return { topic: 'watchlists' };
  const pref = /^\/prefs\/(boards|charts|home)$/.exec(p); if (pref) return { topic: 'prefs:' + pref[1] };
  if (p === '/chart/drawings') return { topic: 'drawings', about: String(body?.symbol || '').toUpperCase().slice(0, 15) };
  if (/^\/alerts(\/|$)/.test(p)) return { topic: 'alerts' };
  if (/^\/scanners\/market\/saved(\/|$)/.test(p)) return { topic: 'scans' };
  return null;
}
const screenOk = v => (/^[a-z0-9]{6,16}$/.test(String(v || '')) ? String(v) : '');
export const screenOf = req => screenOk(req.headers['x-bo-screen']);
/** "Chrome on Windows": enough for a member to know which of their own screens it was. */
export function deviceOf(ua = '') {
  const u = String(ua), app = /BrightolioAndroid|BrightolioApp/.test(u);
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : /Linux/.test(u) ? 'Linux' : '';
  const b = app ? 'The app' : /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'A browser';
  return os ? `${b} on ${os}` : b;
}

// ---------- the open screens ----------
const conns = new Map(), MAX_SCREENS = 12; // userId -> Set<{ res, screen }>
function deliver(userId, m) { for (const c of conns.get(userId) || []) { if (c.screen && c.screen === m.screen) continue; try { c.res.write(`event: changed\ndata: ${JSON.stringify({ topic: m.topic, about: m.about || undefined, at: m.at, device: m.device })}\n\n`); c.res.flush?.(); } catch { /* closed: its own close event removes it */ } } }
busOn('sync', m => deliver(m.userId, m));
/** Something public that is the same for everyone (news items): to every open screen of this process. */
export function broadcast(event, data) { const t = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const set of conns.values()) for (const c of set) { try { c.res.write(t); c.res.flush?.(); } catch { /* closed */ } } }
/** Something of this member changed. screen: the one that changed it (it already shows the change). */
export async function touched(userId, topic, { about = '', screen = '', device = 'Brightolio' } = {}) {
  const at = now(); await run('INSERT INTO sync_marks (user_id, topic, at, screen, device) VALUES (?,?,?,?,?) ON CONFLICT(user_id, topic) DO UPDATE SET at = excluded.at, screen = excluded.screen, device = excluded.device', userId, topic, at, screen, device);
  const m = { userId, topic, about, screen, device, at }; deliver(userId, m); busSend('sync', m); return at;
}
/** Tells every open screen of a member to look again at something that is read live (what they hold): nothing is stored. */
export function nudge(userId, topic) { const m = { userId, topic, at: now() }; deliver(userId, m); busSend('sync', m); }
/** After a change that succeeded: tell the other screens. Placed once in front of the API routes. */
export function syncNotices(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next(); const t = topicOf(req.originalUrl || req.path, req.body); if (!t) return next();
  // The note is written before the answer leaves, so the screen that changed it gets the time to compare with later.
  const send = res.json.bind(res);
  res.json = body => {
    if (res.statusCode >= 300 || !req.user || res.locals.syncDone) return send(body); res.locals.syncDone = true;
    touched(req.user.id, t.topic, { about: t.about, screen: screenOf(req), device: deviceOf(req.headers['user-agent']) }).then(at => { res.setHeader('X-BO-Sync', `${t.topic} ${at}`); }).catch(e => console.warn('sync', e.message)).finally(() => { if (!res.headersSent) send(body); });
    return res;
  };
  next();
}

// ---------- earlier versions ----------
const readTopic = {
  watchlists: async uid => ({ lists: await getSetting(uid, 'watchlists', []), main: await getSetting(uid, 'marketWatch', null), meta: await getSetting(uid, 'watchlistMain', null) }),
};
const readNow = (uid, k) => (readTopic[k] ? readTopic[k](uid) : getSetting(uid, 'pref:' + k.slice(6)));
/**
 * Called before a change is saved. The version it replaces is kept when another screen made it, or when the last kept one is
 * older than ten minutes. Returns what the change replaced ({ id, at, device }) when another screen changed it after `base`.
 */
export async function keepVersion(req, topic, { base } = {}) {
  const uid = req.user.id, screen = screenOf(req), last = await one('SELECT at, screen, device FROM sync_marks WHERE user_id = ? AND topic = ?', uid, topic);
  const other = !!last && !!screen && last.screen !== screen, newest = await one('SELECT id, at FROM sync_history WHERE user_id = ? AND k = ? ORDER BY id DESC LIMIT 1', uid, topic);
  if (!other && newest && now() - newest.at < SAME_MS) return null;
  const v = await readNow(uid, topic); if (v == null) return null; const text = JSON.stringify(v); if (text.length > MAX_KEEP) return null;
  const same = newest && (await one('SELECT v FROM sync_history WHERE id = ?', newest.id))?.v === text; let id = newest?.id;
  if (!same) { ({ lastInsertRowid: id } = await run('INSERT INTO sync_history (user_id, k, v, at, saved_at, device) VALUES (?,?,?,?,?,?)', uid, topic, text, now(), last?.at || now(), last?.device || ''));
    await run('DELETE FROM sync_history WHERE user_id = ? AND k = ? AND (at < ? OR id NOT IN (SELECT id FROM sync_history WHERE user_id = ? AND k = ? ORDER BY id DESC LIMIT ?))', uid, topic, now() - KEEP_MS, uid, topic, KEEP); }
  return other && base !== undefined && last.at > (+base || 0) ? { id: Number(id), at: last.at, device: last.device } : null;
}
export const markOf = async (uid, topic) => (await one('SELECT at FROM sync_marks WHERE user_id = ? AND topic = ?', uid, topic))?.at || 0;
const count = (k, v) => (k === 'watchlists' ? `${(v.lists?.length || 0) + 1} ${v.lists?.length ? 'lists' : 'list'}` : k === 'prefs:boards' ? `${v.boards?.length || 0} ${v.boards?.length === 1 ? 'board' : 'boards'}` : k === 'prefs:home' ? `${v.layouts?.length || 0} ${v.layouts?.length === 1 ? 'layout' : 'layouts'}` : '');

export const syncRouter = (() => {
  const r = express.Router(); r.use(requireUser);
  r.get('/stream', (req, res) => {
    if (!rateLimit('syncs:' + req.user.id, 60, 60e3)) return res.status(429).json({ error: 'Too many connections; try again in a minute' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write('retry: 5000\nevent: hello\ndata: {}\n\n');
    const uid = req.user.id, c = { res, screen: screenOk(req.query.screen) }; let set = conns.get(uid); if (!set) conns.set(uid, (set = new Set()));
    while (set.size >= MAX_SCREENS) { const old = set.values().next().value; set.delete(old); try { old.res.end(); } catch { /* gone */ } } set.add(c);
    const beat = setInterval(() => { try { res.write(': ping\n\n'); res.flush?.(); } catch { /* closed */ } }, 25e3); beat.unref?.(); // the compression and the proxy keep the line open
    const end = setTimeout(() => { try { res.end(); } catch { /* closed */ } }, STREAM_MS); end.unref?.(); // the browser connects again by itself, with a fresh sign-in check
    const done = () => { clearInterval(beat); clearTimeout(end); set.delete(c); if (!set.size && conns.get(uid) === set) conns.delete(uid); }; res.on('close', done); res.flush?.();
  });
  r.get('/state', async (req, res) => res.json({ marks: Object.fromEntries((await all('SELECT topic, at FROM sync_marks WHERE user_id = ?', req.user.id)).map(x => [x.topic, x.at])), now: now() }));
  r.get('/history', async (req, res) => res.json({ versions: (await all('SELECT id, k, v, at, saved_at, device FROM sync_history WHERE user_id = ? ORDER BY id DESC LIMIT 60', req.user.id)).filter(x => TOPICS[x.k]).map(x => { let v = {}; try { v = JSON.parse(x.v) || {}; } catch { /* shown without a size */ } return { id: x.id, topic: x.k, name: TOPICS[x.k], at: x.saved_at, device: x.device, size: count(x.k, v) }; }) }));
  // Bringing a version back keeps the one it replaces, so this can be undone too.
  r.post('/restore/:id', async (req, res) => {
    if (!rateLimit('syncr:' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Too many changes; try again in a minute' });
    const x = await one('SELECT * FROM sync_history WHERE id = ? AND user_id = ?', +req.params.id || 0, req.user.id); if (!x || !TOPICS[x.k]) return res.status(404).json({ error: 'That version is no longer kept' });
    const v = JSON.parse(x.v), cur = JSON.stringify(await readNow(req.user.id, x.k)), last = await one('SELECT at, device FROM sync_marks WHERE user_id = ? AND topic = ?', req.user.id, x.k);
    if (cur !== x.v && cur.length <= MAX_KEEP) await run('INSERT INTO sync_history (user_id, k, v, at, saved_at, device) VALUES (?,?,?,?,?,?)', req.user.id, x.k, cur, now(), last?.at || now(), last?.device || '');
    if (x.k === 'watchlists') { await setSetting(req.user.id, 'watchlists', v.lists || []); if (v.main) await setSetting(req.user.id, 'marketWatch', v.main); await setSetting(req.user.id, 'watchlistMain', v.meta || {}); }
    else await setSetting(req.user.id, 'pref:' + x.k.slice(6), v);
    const at = await touched(req.user.id, x.k, { screen: screenOf(req), device: deviceOf(req.headers['user-agent']) }); res.json({ ok: true, topic: x.k, at });
  });
  return r;
})();
