// Telegram updates for the owner (TG-01): the same activity updates the app already sends by push, text or email,
// in a Telegram chat, with a picture for price alerts. Free: Brightolio's server calls Telegram's Bot API itself.
// Off until an admin turns it on (Admin → Calls, texts & email). Only admins can link a chat.
//
// Linking: an admin gets a one-time link (t.me/<bot>?start=<code>, 15 minutes). After Start is tapped there, the
// admin page asks Telegram for new messages and matches the code. So there is no public address to protect, and
// nobody can link a chat without a code made by a signed-in admin.
// The bot's token is part of every address called, so no address or raw error is ever logged or returned.
import crypto from 'node:crypto';
import express from 'express';
import { one, all, now, audit } from '../core/db.js';
import { secret } from '../core/keystore.js';
import { setSetting } from '../core/settings.js';
import { rateLimit } from '../core/auth.js';
import { siteGet, siteSet } from '../admin/site.js';
import { publicUrl } from '../core/origin.js';
import { linePng } from './png-chart.js';

const KEY = 'telegram', CODE_MS = 15 * 60e3;
const token = () => secret('TELEGRAM_BOT_TOKEN').trim();
const hash = c => crypto.createHash('sha256').update('telegram:' + c).digest('hex');
const fail = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, ...extra });
export const isOn = () => siteGet(KEY, null)?.on === true;

// ---------- Telegram's Bot API ----------
const REASONS = { 401: 'Telegram does not accept the bot token. Copy it again from BotFather and save it in Keys.', 404: 'Telegram does not accept the bot token. Copy it again from BotFather and save it in Keys.', 403: 'Telegram says this chat blocked the bot. Open the bot in Telegram, tap Start, and link again.', 429: 'Telegram asks for a short pause. Try again in a minute.' };
export const hasToken = () => !!token();
export const tokenMark = () => hash(token()).slice(0, 24);
export async function call(method, body = {}, { retry = true } = {}) {
  const t = token(); if (!t) throw fail('Save TELEGRAM_BOT_TOKEN in Keys first.', 409);
  const form = body instanceof FormData; let r, j;
  try {
    r = await fetch(`${(process.env.TELEGRAM_API_URL || 'https://api.telegram.org').replace(/\/$/, '')}/bot${t}/${method}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000), ...(form ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    j = await r.json().catch(() => null);
  } catch { throw fail('Telegram did not answer. Try again in a moment.', 502); } // the raw error could hold the address
  if (r.ok && j?.ok) return j.result;
  const wait = +j?.parameters?.retry_after;
  if (r.status === 429 && retry && wait > 0 && wait <= 5) { await new Promise(x => setTimeout(x, wait * 1000)); return call(method, body, { retry: false }); }
  const hook = r.status === 409 && /webhook/i.test(j?.description || '');
  throw fail(hook ? 'Another service already receives this bot\'s messages. Disconnect it there, or make a new bot for Brightolio.' : REASONS[r.status] || `Telegram refused the request (${r.status}).`, 502, { telegram: r.status });
}
const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const sendText = (chat, text) => call('sendMessage', { chat_id: chat, text: cut(text, 4000), link_preview_options: { is_disabled: true } });
function sendPhoto(chat, png, caption) {
  const f = new FormData(); f.set('chat_id', String(chat)); f.set('caption', cut(caption, 1000)); f.set('photo', new Blob([png], { type: 'image/png' }), 'chart.png');
  return call('sendPhoto', f);
}

// ---------- linking a chat ----------
// { chat: { id, name, at, blocked? }, pending: { h, exp } } in the admin's own settings, read fresh: two server processes share it.
const load = async userId => { const r = await one('SELECT v FROM user_settings WHERE user_id = ? AND k = ?', userId, KEY); try { return r ? JSON.parse(r.v) : {}; } catch { return {}; } };
const save = (userId, v) => setSetting(userId, KEY, v);
export async function startLink(userId) {
  const me = await call('getMe'), code = crypto.randomBytes(18).toString('base64url');
  await save(userId, { ...(await load(userId)), pending: { h: hash(code), exp: now() + CODE_MS } });
  return { url: `https://t.me/${encodeURIComponent(me.username)}?start=${code}`, bot: me.username, minutes: CODE_MS / 60e3 };
}
export const chatOf = async userId => (await load(userId)).chat || null;
export const unlink = userId => save(userId, {});
/** One "/start <code>" message: links the chat to the account that made the code. A chat belongs to one account. */
export async function linkFrom(m) {
  const code = String(m?.text || '').match(/^\/start ([\w-]{20,64})$/)?.[1]; if (!code || m.chat?.type !== 'private' || m.from?.is_bot) return null;
  const rows = (await all("SELECT s.user_id, s.v, u.role FROM user_settings s JOIN users u ON u.id = s.user_id WHERE s.k = ?", KEY)).map(r => { try { return { id: r.user_id, role: r.role, v: JSON.parse(r.v) }; } catch { return null; } }).filter(Boolean);
  const w = rows.find(x => x.v.pending?.exp > now() && x.v.pending.h === hash(code)); if (!w) return null;
  for (const x of rows) if (x.id !== w.id && x.v.chat?.id === m.chat.id) await save(x.id, {});
  await save(w.id, { chat: { id: m.chat.id, name: cut([m.chat.first_name, m.chat.last_name].filter(Boolean).join(' ') || m.chat.username || 'Telegram', 60), at: now() } }); // the code is used up
  await audit(w.id, 'telegram_linked');
  await sendText(m.chat.id, w.role === 'admin' ? 'This chat is linked to Brightolio. Your updates will arrive here once they are turned on in Admin.' : 'This chat is linked to your Brightolio account. Send HELP for the list of commands. Not you? Unlink it in Settings.').catch(() => {});
  return w.id;
}
export async function checkLink(userId) {
  if ((await import('../admin/brokertools.js')).toolOn('telegramTrade')) return !!(await load(userId)).chat; // messages arrive by themselves (telegram-members.js)
  const updates = await call('getUpdates', { timeout: 0, limit: 100, allowed_updates: ['message'] });
  for (const u of updates) await linkFrom(u.message);
  if (updates.length) await call('getUpdates', { offset: updates.at(-1).update_id + 1, timeout: 0, limit: 1, allowed_updates: ['message'] }).catch(() => {}); // read and done
  return !!(await load(userId)).chat;
}

// ---------- sending ----------
// The chart for a price alert, or null (also used by src/messaging/vonage.js).
export async function alertChart(body, kind) {
  const sym = kind === 'alerts' && String(body).match(/^Alert: ([A-Z][A-Z0-9.]{0,9}(?:\/[A-Z]{3,4})?) /)?.[1]; return sym ? chartOf(sym) : null;
}
// Recent daily closes of one symbol as a picture, or null.
export async function chartOf(sym) {
  const D = await import('../alpaca/data.js'); if (!D.dataEnabled()) return null; // real prices or no picture
  const bars = (await D.bars(sym, { timeframe: '1Day', start: new Date(now() - 100 * 864e5).toISOString(), limit: 200 }))[sym] || [];
  return linePng(bars.slice(-60).map(b => b.c));
}
const busy = new Set();
export const idle = () => Promise.all([...busy]);
// Called for every notification (src/messaging/webpush.js). Never throws, and never holds up the caller.
export function telegramNotice(userId, msg) {
  if (!isOn() || !token()) return;
  const p = deliver(userId, msg).catch(e => console.warn(JSON.stringify({ src: 'telegram', event: 'send_failed', reason: e.telegram || e.status || e.name, userId }))).finally(() => busy.delete(p)); busy.add(p);
}
async function deliver(userId, { title = '', body = '', url = '', kind = 'alerts' }) {
  const v = await load(userId); if (!v.chat || v.chat.blocked) return;
  if ((await one('SELECT role FROM users WHERE id = ?', userId))?.role !== 'admin') return; // a former admin gets nothing
  const head = title && title !== 'Brightolio' && !String(body).startsWith(title) ? title + '\n' : '', link = /^\/[^/]/.test(url) && url !== '/app' ? '\n' + publicUrl() + url : '', text = cut(head + body, 850) + link;
  try {
    const png = await alertChart(body, kind).catch(() => null);
    if (png) await sendPhoto(v.chat.id, png, text + '\nPicture: recent daily closes.'); else await sendText(v.chat.id, text);
  } catch (e) { if (e.telegram === 403) await save(userId, { ...v, chat: { ...v.chat, blocked: true } }); throw e; }
}
// Notices for the owner that go by email to every admin address (a payment dispute).
export async function telegramAdmins(title, body) {
  if (!isOn() || !token()) return;
  for (const u of await all("SELECT s.user_id FROM user_settings s JOIN users u ON u.id = s.user_id WHERE s.k = ? AND u.role = 'admin'", KEY)) telegramNotice(u.user_id, { title, body, kind: 'account' });
}
export async function sendTest(userId) {
  const v = await load(userId); if (!v.chat) throw fail('Link your Telegram chat first.', 409);
  const png = linePng(Array.from({ length: 60 }, (_, i) => 100 + i * 0.4 + Math.sin(i / 4) * 5));
  await sendPhoto(v.chat.id, png, 'Brightolio test: messages and pictures reach this chat. The chart is a made-up example.');
  if (v.chat.blocked) await save(userId, { chat: { ...v.chat, blocked: undefined } });
}

// ---------- Admin ----------
// The words come from here, so no file a member's browser can load describes the set-up.
export async function card(userId) {
  const v = await load(userId), has = !!token(), on = isOn();
  return { title: 'Telegram updates', on, has, linked: !!v.chat, pending: v.pending?.exp > now(),
    pills: [[has, has ? 'Bot token saved' : 'Bot token missing'], [!!v.chat && !v.chat.blocked, v.chat ? (v.chat.blocked ? 'Chat blocked the bot' : `Linked to ${v.chat.name}`) : 'No chat linked'], [on, on ? 'On' : 'Off']],
    about: 'Your alerts, trades and account updates also arrive in your own Telegram chat, free. Price alerts come with a chart. Sign-in codes are never sent there. Telegram bot chats are not end-to-end encrypted, so Telegram can technically read these updates.',
    todo: !has ? 'Save the token BotFather gave you in Keys as TELEGRAM_BOT_TOKEN.' : !v.chat ? 'Tap "Link my Telegram", open the bot, tap Start, then come back and tap "I tapped Start".' : v.chat.blocked ? 'Open the bot in Telegram, tap Start or Unblock, then send a test.' : !on ? 'Send a test, then turn the updates on.' : '',
    labels: { link: v.chat ? 'Link another chat' : 'Link my Telegram', open: 'Open the bot in Telegram', check: 'I tapped Start', test: 'Send a test message with a picture', on: 'Turn updates on', off: 'Turn updates off', unlink: 'Unlink', waiting: 'No Start yet. Open the bot with the button above and tap Start, then try again.' } };
}
export const telegramAdminRouter = express.Router(); // mounted under /api/admin (signed-in admins only)
const go = f => async (req, res) => { if (!rateLimit('telegram:' + req.user.id, 40, 60e3)) return res.status(429).json({ error: 'Too many tries. Wait a minute.' }); try { res.json(await f(req)); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' }); } };
telegramAdminRouter.get('/', go(req => card(req.user.id)));
telegramAdminRouter.put('/', go(async req => { if (typeof req.body?.on !== 'boolean') throw fail('Say on or off'); await siteSet(KEY, { on: req.body.on }); await audit(req.user.id, 'telegram_switch', req.body.on ? 'on' : 'off'); return card(req.user.id); }));
telegramAdminRouter.post('/link', go(req => startLink(req.user.id)));
telegramAdminRouter.post('/check', go(async req => { await checkLink(req.user.id); return card(req.user.id); }));
telegramAdminRouter.post('/test', go(async req => { await sendTest(req.user.id); return { ok: true }; }));
telegramAdminRouter.delete('/link', go(async req => { await save(req.user.id, {}); await audit(req.user.id, 'telegram_unlinked'); return card(req.user.id); }));
