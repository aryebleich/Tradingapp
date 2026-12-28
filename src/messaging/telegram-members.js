// BTOOL-01: members use the Brightolio bot in Telegram: prices, alerts, balances and their own orders, with the same
// commands, PIN and limits as by text. Messages come to one signed address (/webhooks/telegram) while the switch is on.
// A chat is linked with a one-time link the member opens from Settings. The message that held a PIN is deleted.
import express from 'express';
import { all, one, run, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { hmac, safeEqual } from '../core/crypto.js';
import { publicUrl } from '../core/origin.js';
import { legalGate } from '../core/legal-gates.js';
import { toolOn, toolFor, needTool } from '../admin/brokertools.js';
import { call, sendText, startLink, linkFrom, hasToken, chatOf, unlink, tokenMark } from './telegram.js';
import { memberReply } from './member-text.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const secretOf = () => hmac('telegram-hook:' + tokenMark()).replace(/[^\w-]/g, '_');
/** Members, or an admin trying it out: the address is set once anyone may use it. */
export async function setHook(on = toolOn('telegramTrade')) {
  if (!hasToken()) return false;
  if (on) await call('setWebhook', { url: publicUrl() + '/webhooks/telegram', secret_token: secretOf(), allowed_updates: ['message'], max_connections: 10 });
  else await call('deleteWebhook', {});
  return on;
}
export const hookOk = header => hasToken() && toolOn('telegramTrade') && safeEqual(String(header || ''), secretOf());
export async function onUpdate(u, { reply = memberReply } = {}) {
  const m = u?.message, chat = m?.chat, text = String(m?.text || '').slice(0, 600);
  if (!Number.isSafeInteger(u?.update_id) || !Number.isSafeInteger(chat?.id) || chat.type !== 'private' || m.from?.is_bot || !text) return 'ignored';
  if (!(await run('INSERT OR IGNORE INTO job_runs (k, at) VALUES (?, ?)', 'tg:' + u.update_id, Date.now())).changes) return 'seen'; // Telegram sends a message again after a slow answer
  if (/^\/start\b/.test(text)) return (await linkFrom(m)) ? 'linked' : 'ignored';
  const owner = await ownerOf(chat.id);
  if (!owner) { if (rateLimit('tgstranger:' + chat.id, 2, 3600e3)) await sendText(chat.id, 'To use this bot, open Brightolio, go to Settings and tap Link Telegram.').catch(() => {}); return 'stranger'; }
  if (/\b\d{4,8}\s*$/.test(text)) await call('deleteMessage', { chat_id: chat.id, message_id: m.message_id }).catch(() => {}); // it may hold a PIN
  const out = await reply(owner, text.replace(/^\//, ''), { via: 'telegram', liveAllowed: legalGate('liveByText') });
  await sendText(chat.id, out).catch(e => console.warn(JSON.stringify({ src: 'telegram', event: 'reply_failed', reason: e.telegram || e.status || e.name })));
  return 'answered';
}
async function ownerOf(id) {
  for (const r of await all("SELECT user_id, v FROM user_settings WHERE k = 'telegram' AND v LIKE ?", `%"id":${id},%`)) {
    let v; try { v = JSON.parse(r.v); } catch { continue; }
    if (v.chat?.id !== id) continue;
    const u = await one('SELECT * FROM users WHERE id = ?', r.user_id); return u && toolFor('telegramTrade', u) ? u : null;
  }
  return null;
}
export async function telegramHook(req, res) {
  if (!hookOk(req.get('X-Telegram-Bot-Api-Secret-Token'))) return res.status(401).json({ error: 'Unauthorized' });
  let u; try { u = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad request' }); }
  res.json({ ok: true }); onUpdate(u).catch(e => console.warn(JSON.stringify({ src: 'telegram', event: 'update_failed', reason: e.name })));
}
export const telegramRouter = (() => { // mounted under /api/telegram
  const r = express.Router(); r.use(requireUser);
  const view = async u => { const c = hasToken() && toolOn('telegramTrade') ? await chatOf(u.id) : null; return { available: hasToken() && toolOn('telegramTrade'), linked: !!c, name: c?.name || null, hasPin: !!u.pin_hash }; };
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.post('/link', async (req, res) => { needTool('telegramTrade', req.user); if (!toolOn('telegramTrade')) throw bad('Turn the switch on first.', 409); if (!rateLimit('tglink:' + req.user.id, 10, 3600e3)) throw bad('Too many tries. Wait an hour.', 429); const l = await startLink(req.user.id); res.json({ url: l.url, minutes: l.minutes }); });
  r.delete('/link', async (req, res) => { await unlink(req.user.id); await audit(req.user.id, 'telegram_unlinked', null, req.ip); res.json(await view(req.user)); });
  return r;
})();
