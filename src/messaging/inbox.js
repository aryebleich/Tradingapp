// INBOX-01: the member's in-app inbox (the bell in the top bar, #/inbox). Every message sent to a
// member's devices (alerts, order receipts, new-key notices, reports) is saved here first, so nothing
// depends on push or email being turned on. Only the member's own messages, newest first; the last
// KEEP per member are kept. Deleting the account deletes them (deleteUserData finds every user_id table).
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';

export const KEEP = 300;
export const KINDS = ['alerts', 'orders', 'reports', 'account'];
// INBOX-02: a member may stop keeping alerts, reports or account notices in the inbox. Order
// receipts are never muted: they are how a member notices an order they did not place.
export const MUTABLE = ['alerts', 'reports', 'account'];
export const mutedKinds = async userId => { const v = await getSetting(userId, 'inboxMute', []).catch(() => []); return Array.isArray(v) ? v.filter(k => MUTABLE.includes(k)) : []; };
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, n);
// A link inside the app only (no other site, no javascript:): "/app#/orders" or "#/orders".
export const safeLink = u => { const s = String(u || ''); if (/^#\/[\w/?=&.%-]*$/.test(s)) return s; const m = /^\/app(#\/[\w/?=&.%-]*)?$/.exec(s); return m ? (m[1] || '#/dashboard') : '#/dashboard'; };

export async function saveMessage(userId, { title = 'Brightolio', body = '', url = '/app', kind = 'alerts' } = {}) {
  if (!userId || !String(body).trim()) return null;
  if (kind !== 'orders' && (await mutedKinds(userId)).includes(kind)) return null;
  const r = await run('INSERT INTO inbox (user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?)',
    userId, KINDS.includes(kind) ? kind : 'alerts', clip(title, 80), clip(body, 600), safeLink(url), now());
  await run('DELETE FROM inbox WHERE user_id = ? AND id <= (SELECT id FROM inbox WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)', userId, userId, KEEP);
  return r.lastInsertRowid;
}
export const unreadCount = async userId => Number((await one('SELECT COUNT(*) AS n FROM inbox WHERE user_id = ? AND read_at IS NULL', userId))?.n || 0);
export async function listMessages(userId, { kind, unread, before, limit = 30 } = {}) {
  const w = ['user_id = ?'], a = [userId];
  if (KINDS.includes(kind)) { w.push('kind = ?'); a.push(kind); }
  if (unread) w.push('read_at IS NULL');
  if (Number.isInteger(before) && before > 0) { w.push('id < ?'); a.push(before); }
  const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const rows = await all(`SELECT id, kind, title, body, link, created_at, read_at FROM inbox WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT ${n + 1}`, ...a);
  return { messages: rows.slice(0, n).map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link, at: r.created_at, read: !!r.read_at })), more: rows.length > n };
}
// ids: some of the member's own messages; all: every one. Another member's ids change nothing.
export async function markRead(userId, { ids, all: every } = {}) {
  if (every) return (await run('UPDATE inbox SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), userId)).changes;
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100);
  if (!list.length) return 0;
  return (await run(`UPDATE inbox SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${list.map(() => '?').join(',')})`, now(), userId, ...list)).changes;
}

export const inboxRouter = express.Router();
inboxRouter.use(requireUser, (req, res, next) => (rateLimit('inbox:' + req.user.id, 120, 60e3) ? next() : res.status(429).json({ error: 'Too many requests, try again in a minute.' })));
inboxRouter.get('/', async (req, res, next) => {
  try {
    const before = /^\d{1,12}$/.test(String(req.query.before || '')) ? Number(req.query.before) : undefined;
    res.json({ ...(await listMessages(req.user.id, { kind: String(req.query.kind || ''), unread: req.query.unread === '1', before, limit: req.query.limit })), unread: await unreadCount(req.user.id) });
  } catch (e) { next(e); }
});
inboxRouter.get('/count', async (req, res, next) => { try { res.json({ unread: await unreadCount(req.user.id) }); } catch (e) { next(e); } });
inboxRouter.get('/prefs', async (req, res, next) => { try { res.json({ mute: await mutedKinds(req.user.id), mutable: MUTABLE }); } catch (e) { next(e); } });
inboxRouter.put('/prefs', async (req, res, next) => {
  try {
    const mute = [...new Set((Array.isArray(req.body?.mute) ? req.body.mute : []).filter(k => MUTABLE.includes(k)))];
    await setSetting(req.user.id, 'inboxMute', mute); res.json({ mute, mutable: MUTABLE });
  } catch (e) { next(e); }
});
inboxRouter.post('/read', async (req, res, next) => {
  try { await markRead(req.user.id, { ids: req.body?.ids, all: req.body?.all === true }); res.json({ unread: await unreadCount(req.user.id) }); } catch (e) { next(e); }
});
