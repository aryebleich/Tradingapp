// Email through Resend (MAIL-01): one place that sends, with the branded template, each member's choices, a working one-click
// unsubscribe, a list of addresses that bounced or complained, a record of what arrived, and Admin → Calls, texts & email.
// New kinds of email start off until the owner turns them on. Marketing goes only to members who asked for it, behind its legal gate.
// Resend: https://resend.com/docs (field names checked against its Node SDK 6.51, 2026-12-29).
import express from 'express';
import crypto from 'node:crypto';
import { all, one, run, now, audit, onAudit } from '../core/db.js';
import { requireUser, requireAdmin, rateLimit } from '../core/auth.js';
import { hmac, safeEqual, sha256 } from '../core/crypto.js';
import { getSetting, setSetting } from '../core/settings.js';
import { siteGet, siteSet } from '../admin/site.js';
import { legalGate } from '../core/legal-gates.js';
import { emailHtml, esc } from './email-html.js';

const env = k => process.env[k] || '', DAY = 864e5, bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const baseUrl = () => (env('PUBLIC_URL') || 'https://app.brightolio.com').replace(/\/$/, '');
const api = () => (env('RESEND_API_URL') || 'https://api.resend.com').replace(/\/$/, '');
const usable = to => /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(String(to)) && !/\.invalid$/i.test(to);
const low = s => String(s || '').trim().toLowerCase();
export const maskEmail = e => String(e).replace(/^(.)[^@]*/, '$1***');

// What a member may turn off. on: the starting choice. sw: the owner's switch that has to be on first.
export const CHOICES = {
  alerts: { name: 'Alerts', about: 'Price, scan, news and automation alerts that come by email.', on: true },
  orders: { name: 'Real-money orders', about: 'A message for every real-money order: sent, filled or rejected. The practice account sends none.', on: true, sw: 'orders' },
  reports: { name: 'Weekly brief and monthly books', about: 'Only the ones you turned on in Weekly brief and Taxes.', on: true },
  digest: { name: 'Portfolio summary', about: 'Your account values, the day\'s orders and what is coming up, after the market closes.', on: false, sw: 'digest', often: true },
  news: { name: 'News and tips from Brightolio', about: 'New features and guides. At most a few a month.', on: false, sw: 'news' },
};
// Email kinds the owner switches on (Admin → Calls, texts & email).
export const SWITCHES = {
  signin: { name: 'New sign-in', about: 'Tells a member when their account is opened from a browser or place not seen before.' },
  changes: { name: 'Security changes', about: 'Confirms a new password, two-factor on or off, a new passkey or a verified phone.' },
  receipts: { name: 'Payment receipts', about: 'A receipt after each real payment for the plan or credits. If Stripe also emails receipts, turn one of the two off.' },
  orders: { name: 'Real-money order updates', about: 'Sent, filled or rejected. Members can turn them off.' },
  digest: { name: 'Portfolio summary', about: 'Daily or weekly, only for members who choose it in Settings.' },
};
export const switchOn = k => (k === 'news' ? legalGate('newsletter') && !!siteGet('mailAddress', '') : siteGet('mailSwitches', {})?.[k] === true);
export const offered = k => !CHOICES[k].sw || switchOn(CHOICES[k].sw);
export function cleanChoices(v = {}) { const o = {}; for (const [k, c] of Object.entries(CHOICES)) o[k] = typeof v?.[k] === 'boolean' ? v[k] : c.on; o.often = v?.often === 'weekly' ? 'weekly' : 'daily'; return o; }
export const choices = async uid => cleanChoices(await getSetting(uid, 'emailChoices', {}));
export async function saveChoices(uid, v) {
  const was = await choices(uid), next = cleanChoices({ ...was, ...v }); await setSetting(uid, 'emailChoices', next);
  if (next.news !== was.news) await audit(uid, next.news ? 'email_news_on' : 'email_news_off'); return next; // the record of consent
}

// ---------- unsubscribe links ----------
const sign = (uid, k) => hmac(`mail-off:${uid}:${k}`);
export const offToken = (uid, k) => `${uid}.${k}.${sign(uid, k)}`;
export function readToken(t) { const m = /^(\d{1,12})\.([a-z]{2,12})\.([\w-]{32})$/.exec(String(t || '')); return m && Object.hasOwn(CHOICES, m[2]) && safeEqual(m[3], sign(m[1], m[2])) ? { userId: +m[1], kind: m[2] } : null; }
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title><style>body{font:17px/1.55 system-ui,sans-serif;margin:0;background:#f1f5fb;color:#0f172a}main{max-width:460px;margin:12vh auto;padding:28px;background:#fff;border:1px solid #dfe6f1;border-radius:16px}h1{font-size:22px;margin-top:0}button{font:inherit;font-weight:600;min-height:48px;padding:0 22px;border:0;border-radius:10px;background:#1d4ed8;color:#fff}a{color:#1d4ed8}@media(prefers-color-scheme:dark){body{background:#0b1220;color:#e8edf6}main{background:#131c2e;border-color:#263349}a{color:#8fb4ff}}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
export const unsubRouter = express.Router(); // /email/off
unsubRouter.use((req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); if (!rateLimit('mailoff:' + req.ip, 60, 60e3)) return res.status(429).send(page('Too many tries', '<p>Please try again in a minute.</p>')); next(); });
// Opening the link changes nothing (mail scanners open links); the button, or the mail app's own Unsubscribe, does.
unsubRouter.get('/', (req, res) => { const t = readToken(req.query.t); if (!t) return res.status(400).send(page('This link does not work', `<p>Choose your emails in <a href="${esc(baseUrl())}/app#/settings">Settings</a>.</p>`)); res.send(page(`Stop "${esc(CHOICES[t.kind].name)}" emails?`, `<form method="post" action="?t=${encodeURIComponent(String(req.query.t))}"><button>Stop these emails</button></form><p>Emails about your account and its security still come.</p>`)); });
unsubRouter.post('/', async (req, res) => {
  const t = readToken(req.query.t); if (!t) return res.status(400).send(page('This link does not work', '<p>Choose your emails in Settings.</p>'));
  if (await one('SELECT 1 FROM users WHERE id = ?', t.userId)) { await saveChoices(t.userId, { [t.kind]: false }); await audit(t.userId, 'email_unsubscribed', { kind: t.kind }, req.ip); }
  res.send(page('Done', `<p>You won't get "${esc(CHOICES[t.kind].name)}" emails any more. Changed your mind? Turn them on again in <a href="${esc(baseUrl())}/app#/settings">Settings</a>.</p>`));
});

// ---------- sending ----------
// kind → why the person gets it. Kinds in CHOICES can be turned off; the others are about the account itself.
const WHY = { code: 'You get this because someone used this address to sign up or sign in.', security: 'You get this because it is about the safety of your account.', account: 'You get this because you have a Brightolio account.', alerts: 'You get this because you turned on an alert.', orders: 'You get this because an order was placed on your account.', reports: 'You get this because you turned on this report.', digest: 'You get this because you chose the portfolio summary.', news: 'You get this because you asked for news from Brightolio.', reply: '' };
let quota = null, last = 0; // quota: on the free plan Resend answers how many emails were used today (a UTC day); paid plans get nothing
export const quotaNow = (t = Date.now()) => (quota && Math.floor(t / DAY) === Math.floor(quota.at / DAY) ? quota : null);
const FREE_DAY = 100, STOP = { news: 60, digest: 70, reports: 85, alerts: 90 }; // the rest of the day's emails is kept for codes and security
const noteQuota = r => { const n = parseInt(r.headers.get('x-resend-daily-quota'), 10); quota = Number.isFinite(n) ? { used: n, at: Date.now() } : null; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(path, body, { method = 'POST', key = null, tries = 3 } = {}) {
  for (let i = 1; ; i++) {
    const at = Math.max(Date.now(), last + 210); last = at; await sleep(at - Date.now()); // two processes, ten a second allowed
    let r; try { r = await fetch(api() + path, { method, headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json', 'User-Agent': 'app/1.0', ...(key ? { 'Idempotency-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) }); } catch (e) { if (i < tries && key) { await sleep(400 * i); continue; } throw new Error('The email service did not answer'); }
    if (path.startsWith('/emails')) noteQuota(r); if (r.ok) return r.json().catch(() => ({})); const txt = (await r.text()).slice(0, 300);
    // The same key on a retry: Resend never sends one email twice.
    if (i < tries && key && (r.status >= 500 || (r.status === 429 && !/quota/i.test(txt)))) { await sleep(Math.min(5000, (+r.headers.get('retry-after') || i) * 1000)); continue; }
    throw Object.assign(new Error('Email ' + r.status + ' ' + txt), { mail: r.status, restricted: /restricted_api_key/.test(txt) });
  }
}
export const suppressed = async to => one('SELECT * FROM email_blocked WHERE email = ?', low(to));
/** Why this email isn't sent, or null. */
async function skipReason(to, kind, userId) {
  if (!usable(to)) return 'address'; if (kind === 'code') return null; // someone waiting for a code can always try
  const b = await suppressed(to); if (b && (b.reason === 'bounced' || Object.hasOwn(CHOICES, kind))) return b.reason;
  if (Object.hasOwn(CHOICES, kind)) { if (!offered(kind)) return 'off'; if (userId && !(await choices(userId))[kind]) return 'choice'; }
  const q = quotaNow(); if (q && STOP[kind] && q.used >= STOP[kind]) return 'quota'; return null;
}
const replyTo = async () => { const from = env('EMAIL_FROM'), d = /@([^>\s]+)>?\s*$/.exec(from)?.[1]?.toLowerCase(); if (env('EMAIL_REPLY_TO')) return env('EMAIL_REPLY_TO'); if (!d) return null; const a = await import('../admin/seo.js').then(m => m.aboutEmail()).catch(() => null); return a && low(a).endsWith('@' + d) && !low(from).includes(low(a)) ? a : null; };
export async function build(to, subject, text, o = {}) {
  const kind = Object.hasOwn(WHY, o.kind || '') ? o.kind : 'account', opt = Object.hasOwn(CHOICES, kind) && o.userId, off = opt ? `${baseUrl()}/email/off?t=${offToken(o.userId, kind)}` : '', subj = String(subject).replace(/[\r\n]+/g, ' ').trim().slice(0, 200), rt = await replyTo();
  const manage = opt ? baseUrl() + '/app#/settings' : '', address = siteGet('mailAddress', '') || '', table = o.table?.length ? '\n\n' + o.table.map(r => r.join(': ')).join('\n') : '', b = o.button ? `\n\n${o.button.label}: ${o.button.url}` : '';
  return { from: env('EMAIL_FROM') || 'Brightolio <onboarding@resend.dev>', to: [to], ...(rt ? { reply_to: rt } : {}), subject: subj, text: `${text}${table}${b}${off ? `\n\nStop these emails: ${off}` : ''}${kind === 'news' && address ? '\n' + address : ''}`,
    html: emailHtml({ subject: subj, text, code: o.code, button: o.button, table: o.table, why: WHY[kind], manage, unsub: off, address: kind === 'news' ? address : '', base: baseUrl() }),
    ...(off ? { headers: { 'List-Unsubscribe': `<${off}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}), tags: [{ name: 'kind', value: kind }] };
}
const log = (id, kind, userId, to, status = 'sent') => (id ? run('INSERT INTO email_log (id, user_id, kind, to_mask, status, at, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id = excluded.user_id, kind = excluded.kind, to_mask = excluded.to_mask', String(id).slice(0, 80), userId || null, kind, maskEmail(to), status, now(), now()).catch(() => {}) : null);
/** One email. o: { kind, userId, code, button: { url, label }, table }. Throws when the service refuses it. */
export async function send(to, subject, text, o = {}) {
  const kind = o.kind || 'account', why = await skipReason(to, kind, o.userId); if (why) return { skipped: true, why };
  const m = await build(to, subject, text, o), r = await post('/emails', m, { key: o.key || crypto.randomUUID() }); await log(r.id, m.tags[0].value, o.userId, to); return r;
}

// ---------- what Resend reports back ----------
/** Svix signature: base64 HMAC-SHA256 over "id.timestamp.body" with the decoded secret; five minutes at most. */
export function webhookOk(raw, h, secret = env('RESEND_WEBHOOK_SECRET'), t = Date.now()) {
  const id = String(h['svix-id'] || ''), ts = String(h['svix-timestamp'] || ''), sigs = String(h['svix-signature'] || ''); if (!Buffer.isBuffer(raw) || !/^whsec_.{16,}/.test(secret) || !id || !/^\d{9,11}$/.test(ts) || Math.abs(t / 1000 - +ts) > 300) return null;
  const want = crypto.createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${ts}.`).update(raw).digest('base64'); if (!sigs.split(' ').some(s => s.startsWith('v1,') && safeEqual(s.slice(3), want))) return null;
  try { return JSON.parse(raw.toString('utf8')); } catch { return null; }
}
const RANK = { sent: 0, delayed: 1, delivered: 2, failed: 3, blocked: 3, bounced: 3, complained: 4 }, STATE = { 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed', 'email.bounced': 'bounced', 'email.complained': 'complained', 'email.failed': 'failed', 'email.suppressed': 'blocked' };
export async function onEvent(ev, t = now()) {
  const st = STATE[ev?.type], d = ev?.data || {}; if (!st) return false; const id = String(d.email_id || '').slice(0, 80), to = [].concat(d.to || []).map(low).filter(usable).slice(0, 5), hard = st === 'complained' || st === 'blocked' || (st === 'bounced' && /permanent/i.test(d.bounce?.type || ''));
  const note = String(d.bounce?.message || d.failed?.reason || d.suppressed?.message || '').replace(/\S+@\S+/g, '(address)').slice(0, 200);
  if (id) { const old = await one('SELECT status FROM email_log WHERE id = ?', id); if (!old) await run('INSERT OR IGNORE INTO email_log (id, kind, to_mask, status, note, at, updated_at) VALUES (?,?,?,?,?,?,?)', id, 'other', maskEmail(to[0] || ''), st, note, t, t); if (!old || RANK[st] >= RANK[old.status]) await run('UPDATE email_log SET status = ?, note = ?, updated_at = ? WHERE id = ?', st, note || null, t, id); }
  if (hard) for (const e of to) await run('INSERT INTO email_blocked (email, reason, note, at) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET reason = excluded.reason, note = excluded.note, at = excluded.at', e, st === 'complained' ? 'complained' : 'bounced', note, t);
  if (st === 'complained') for (const e of to) { const u = await one('SELECT id FROM users WHERE email = ?', e); if (u) await saveChoices(u.id, { digest: false, news: false }); }
  return true;
}
export async function resendWebhook(req, res) {
  const ev = webhookOk(req.body, req.headers); if (!ev) return res.status(401).send('bad signature'); await onEvent(ev); siteSet('mailHookAt', now()).catch(() => {}); res.send('ok');
}
export async function unblock(email) { await run('DELETE FROM email_blocked WHERE email = ?', low(email)); await post('/suppressions/' + encodeURIComponent(low(email)), null, { method: 'DELETE', tries: 1 }).catch(() => {}); } // Resend keeps its own list too

// ---------- security notices ----------
const uaName = ua => { const s = String(ua || ''), app = /BrightolioAndroid|BrightolioApp/.test(s) ? 'the Brightolio app' : /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : 'a browser', os = /Android/.test(s) ? 'Android' : /iPhone|iPad/.test(s) ? 'iPhone or iPad' : /Windows/.test(s) ? 'Windows' : /Mac OS/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : ''; return `${app}${os ? ' on ' + os : ''}`; };
const netOf = ip => { const s = String(ip || '').replace(/^::ffff:/, ''); return s.includes(':') ? s.split(':').slice(0, 3).join(':') : s.split('.').slice(0, 2).join('.'); };
const when = t => new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' New York time';
/** After a finished sign-in. Remembers one-way marks of the browser and network, and tells the member about one not seen before. */
export async function signedIn(userId, { ip, ua } = {}, t = now()) {
  const marks = ['b:' + uaName(ua), 'n:' + netOf(ip)].map(x => sha256(`${userId}|${hmac('signin:' + x)}`)), had = await all('SELECT mark FROM signin_marks WHERE user_id = ?', userId), seen = new Set(had.map(r => r.mark)), fresh = marks.filter(m => !seen.has(m));
  for (const m of marks) await run('INSERT INTO signin_marks (user_id, mark, at) VALUES (?,?,?) ON CONFLICT(user_id, mark) DO UPDATE SET at = excluded.at', userId, m, t);
  if (!had.length || !fresh.length || !switchOn('signin')) return false; const u = await one('SELECT email FROM users WHERE id = ?', userId); if (!u) return false; // the first one is the sign-up itself
  if (!fresh.includes(marks[0])) { if (t - await getSetting(userId, 'signinNetAt', 0) < DAY) return false; await setSetting(userId, 'signinNetAt', t); } // a known browser on a new network: phones change networks often, so once a day
  await deliver(u.email, 'New sign-in to your account', `Your Brightolio account was just opened from ${uaName(ua)}.\n\nIf this was you, there is nothing to do. If not, lock your account and change your password now.`, { kind: 'security', userId, table: [['When', when(t)], ['Browser', uaName(ua)], ['Internet address', String(ip || 'unknown').replace(/^::ffff:/, '')]], button: { url: baseUrl() + '/app#/security', label: 'Check my account' } }); return true;
}
const CHANGES = { password_changed: 'Your password was changed', password_reset: 'Your password was changed', totp_enabled: 'Two-factor sign-in was turned on', totp_disabled: 'Two-factor sign-in was turned off', passkey_added: 'A passkey was added to your account', passkey_removed: 'A passkey was removed from your account', phone_verified: 'A phone number was added to your account', mfa_recovery_used: 'A recovery code was used to sign in' };
export async function changed(userId, event, t = now()) {
  if (!userId || !Object.hasOwn(CHANGES, event) || !switchOn('changes')) return false; const u = await one('SELECT email FROM users WHERE id = ?', userId); if (!u) return false;
  await deliver(u.email, CHANGES[event], `${CHANGES[event]} on ${when(t)}.\n\nIf this was you, there is nothing to do. If not, lock your account now, then set a new password.`, { kind: 'security', userId, button: { url: baseUrl() + '/app#/security', label: 'Check my account' } }); return true;
}
// Through notify.js, so a server without a key only notes it. Never throws: a notice must not stop the thing it is about.
async function deliver(to, subject, text, o) { try { return await (await import('./notify.js')).sendEmail(to, subject, text, o); } catch (e) { console.warn(JSON.stringify({ src: 'email', event: 'failed', kind: o.kind, reason: e.message.slice(0, 80) })); return null; } }
onAudit((userId, event) => { if (Object.hasOwn(CHANGES, event)) changed(userId, event).catch(() => {}); });

// ---------- receipts and orders ----------
/** After a Stripe event was applied: a receipt for a real payment. A failed one already has its own message. */
export async function payReceipt(ev, t = now()) {
  if (!ev?.livemode || !switchOn('receipts')) return false; const x = await (await import('./paytexts.js')).readEvent(ev); if (x?.state !== 'paid') return false;
  if (!(await run('INSERT OR IGNORE INTO email_once (id, user_id, at) VALUES (?,?,?)', 'pay:' + x.id, x.userId, t)).changes) return false; const u = await one('SELECT email FROM users WHERE id = ?', x.userId); if (!u) return false;
  await deliver(u.email, `Receipt: ${x.amount} for ${x.what}`, 'We received your payment. Thank you.\n\nInvoices, your card and canceling are all in Plans & billing.', { kind: 'account', userId: x.userId, table: [['Paid', x.amount], ['For', x.what], ['Date', new Date(t).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'America/New_York' })], ['Payment number', x.id]], button: { url: baseUrl() + '/app#/funding', label: 'Plans & billing' } }); return true;
}
export async function orderEmail(userId, msg) {
  if (!switchOn('orders')) return false; const u = await one('SELECT email FROM users WHERE id = ?', userId); if (!u) return false;
  await deliver(u.email, msg.title, msg.body.replace(/ Not you\?.*$/, '') + '\n\nYour broker\'s own confirmation is the official record. If you did not place this order, lock your account.', { kind: 'orders', userId, button: { url: baseUrl() + '/app#/orders', label: 'See my orders' } }); return true;
}

// ---------- the portfolio summary ----------
const usd = v => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Pure: the words and rows of a summary. accounts: [{ name, equity, before }], coming: ["AAPL earnings Thursday"…]. */
export function digestText({ often, accounts, orders, coming }) {
  const since = often === 'weekly' ? 'since last week' : 'since the day before', table = accounts.map(a => { const c = a.before > 0 ? a.equity - a.before : null; return [a.name, `${usd(a.equity)}${c == null ? '' : ` (${c >= 0 ? 'up' : 'down'} ${usd(Math.abs(c))}, ${(Math.abs(c) / a.before * 100).toFixed(2)}%)`}`]; });
  return { subject: often === 'weekly' ? 'Your week on Brightolio' : 'Your day on Brightolio', table, text: `Your accounts after the market closed. Changes are ${since} and include deposits and withdrawals.${orders ? `\n\n${orders} ${orders === 1 ? 'order was' : 'orders were'} filled ${often === 'weekly' ? 'this week' : 'today'}.` : ''}${coming.length ? `\n\nComing up:\n${coming.map(x => '- ' + x).join('\n')}` : ''}\n\nFacts from your own accounts, not investment advice.` };
}
async function digestFor(uid, often, t) {
  const { accountSummary } = await import('../trading/brokers.js'), { accountsFor } = await import('../ext/routes.js'), { nyParts, addDays } = await import('../market/market-calendar.js'), day = nyParts(t).day, from = addDays(day, often === 'weekly' ? -7 : -1), accounts = [];
  for (const { id, name } of (await accountsFor(uid).catch(() => [])).filter(a => a.connected || a.id === 'paper').slice(0, 8)) { const s = await accountSummary(uid, id).catch(() => null); if (!s || !(s.equity > 0)) continue; const b = await one('SELECT equity FROM equity_history WHERE user_id = ? AND account = ? AND day <= ? ORDER BY day DESC LIMIT 1', uid, id, from); accounts.push({ name: id === 'paper' ? 'Practice account' : name, equity: s.equity, before: b?.equity ?? null }); }
  const orders = (await one('SELECT COUNT(*) n FROM fills WHERE user_id = ? AND at > ?', uid, t - (often === 'weekly' ? 7 : 1) * DAY)).n, M = await import('../market/mydates.js'), end = addDays(day, 7), wk = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const e = (await M.earningsList(uid, { scope: 'held', days: 7 }, t).catch(() => ({ rows: [] }))).rows.filter(r => !r.estimated && r.date > day && r.date <= end), d = (await M.dividendList(uid, { scope: 'held' }, t).catch(() => ({ rows: [] }))).rows.filter(r => r.ex > day && r.ex <= end);
  return { often, accounts, orders, coming: [...e.map(r => `${r.symbol} reports earnings ${wk(r.date)}`), ...d.map(r => `${r.symbol} goes ex-dividend ${wk(r.ex)} (${usd(r.rate)} a share)`)].slice(0, 8) };
}
/** Every 15 minutes: from half an hour after the close, once per member and day (weekly: on the week's last trading day). */
export async function runDigests(t = now(), { gather = digestFor, max = 60 } = {}) {
  if (!switchOn('digest')) return 0; const { nyParts, sessionOf, nextTradingDay } = await import('../market/market-calendar.js'), n = nyParts(t), s = sessionOf(n.day); if (!s || n.minutes < s.close + 30 || n.minutes > 1380) return 0;
  const lastOfWeek = Date.parse(nextTradingDay(n.day)) - Date.parse(n.day) > 2 * DAY || new Date(n.day + 'T12:00:00Z').getUTCDay() === 5; let sent = 0;
  for (const u of await all("SELECT u.id, u.email FROM users u JOIN user_settings s ON s.user_id = u.id WHERE s.k = 'emailChoices' AND s.v LIKE '%\"digest\":true%'")) {
    if (sent >= max) break; const c = await choices(u.id); if (!c.digest || (c.often === 'weekly' && !lastOfWeek) || (await getSetting(u.id, 'digestDay', '')) === n.day || await skipReason(u.email, 'digest', u.id)) continue;
    await setSetting(u.id, 'digestDay', n.day); const d = await gather(u.id, c.often, t).catch(() => null); if (!d?.accounts.length) continue; const m = digestText(d); if (await deliver(u.email, m.subject, m.text, { kind: 'digest', userId: u.id, table: m.table, button: { url: baseUrl() + '/app#/positions', label: 'Open my positions' } })) sent++;
  }
  return sent;
}

// ---------- news from Brightolio ----------
const NEWS_WHERE = "s.k = 'emailChoices' AND s.v LIKE '%\"news\":true%' AND (u.email_verified = 1 OR u.google_sub IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM email_blocked b WHERE b.email = u.email)";
export const newsReaders = async () => (await one(`SELECT COUNT(*) n FROM users u JOIN user_settings s ON s.user_id = u.id WHERE ${NEWS_WHERE}`)).n;
/** Every 2 minutes: the next readers of a message being sent. The place is moved forward first, so nobody gets it twice. */
export async function runNews(t = now(), { chunk } = {}) {
  const c = await one("SELECT * FROM email_news WHERE status = 'sending' ORDER BY id LIMIT 1"); if (!c || !switchOn('news')) return 0; const q = quotaNow(); if (q && q.used >= STOP.news) return 0;
  const list = await all(`SELECT u.id, u.email FROM users u JOIN user_settings s ON s.user_id = u.id WHERE ${NEWS_WHERE} AND u.id > ? ORDER BY u.id LIMIT ?`, c.last_user, chunk || (q ? Math.min(20, STOP.news - q.used) : 20));
  if (!list.length) { await run("UPDATE email_news SET status = 'sent', done_at = ? WHERE id = ? AND status = 'sending'", t, c.id); return 0; }
  if (!(await run('UPDATE email_news SET last_user = ?, sent = sent + ? WHERE id = ? AND last_user = ? AND status = ?', list.at(-1).id, list.length, c.id, c.last_user, 'sending')).changes) return 0;
  const good = []; for (const u of list) if (usable(u.email) && (await choices(u.id)).news) good.push(u); if (!good.length) return 0;
  const mails = await Promise.all(good.map(u => build(u.email, c.subject, c.body, { kind: 'news', userId: u.id })));
  try { const r = await post('/emails/batch', mails, { key: `news-${c.id}-${c.last_user}` }); await Promise.all((r.data || []).map((x, i) => log(x.id, 'news', good[i]?.id, good[i]?.email || ''))); return good.length; }
  catch (e) { await run("UPDATE email_news SET status = 'stopped', note = ? WHERE id = ?", e.message.slice(0, 200), c.id); await siteSet('emailError', { msg: e.message.slice(0, 300), at: t }).catch(() => {}); return 0; }
}
/** Daily tidy-up: the delivery record is kept 60 days. */
export async function tidy(t = now()) { await run('DELETE FROM email_log WHERE at < ?', t - 60 * DAY); await run('DELETE FROM signin_marks WHERE at < ?', t - 400 * DAY); await run('DELETE FROM email_once WHERE at < ?', t - 400 * DAY); }

// ---------- the member's page (Settings) ----------
export const mailPrefsRouter = express.Router(); mailPrefsRouter.use(requireUser); // /api/email-choices
const forMember = async u => { const v = await choices(u.id), b = await suppressed(u.email); return { choices: Object.entries(CHOICES).filter(([k]) => offered(k)).map(([k, c]) => ({ k, name: c.name, about: c.about, on: v[k], ...(c.often ? { often: v.often } : {}) })), blocked: b ? b.reason : null }; };
mailPrefsRouter.get('/', async (req, res) => res.json(await forMember(req.user)));
mailPrefsRouter.put('/', async (req, res) => {
  if (!rateLimit('mailprefs:' + req.user.id, 40, 60e3)) throw bad('Too many changes. Wait a minute.', 429); const v = {}; for (const k of Object.keys(CHOICES)) if (typeof req.body?.[k] === 'boolean' && offered(k)) v[k] = req.body[k]; if (['daily', 'weekly'].includes(req.body?.often)) v.often = req.body.often;
  await saveChoices(req.user.id, v); res.json(await forMember(req.user));
});
mailPrefsRouter.post('/retry', async (req, res) => {
  if (!rateLimit('mailretry:' + req.user.id, 2, DAY)) throw bad('You can try this twice a day.', 429); if (!await suppressed(req.user.email)) return res.json(await forMember(req.user));
  await unblock(req.user.email); await deliver(req.user.email, 'Your emails work again', 'This is a test. If you can read it, emails from Brightolio reach you again.', { kind: 'account', userId: req.user.id }); res.json(await forMember(req.user));
});

// ---------- Admin ----------
export const SAMPLES = {
  welcome: ['Welcome to Brightolio', `Your account is ready, with a $100,000 paper account to practice.\n\nGet started: {base}/app#/dashboard`, { kind: 'account' }], code: ['Your Brightolio code: 123456', 'Enter this code on the sign-up screen to finish. It works for one hour.', { kind: 'code', code: '123456' }],
  reset: ['Reset your Brightolio password', 'Someone asked to reset your password. The link works for one hour.\n\nChoose a new password: {base}/app#/reset\n\nIf this was not you, ignore this message.', { kind: 'code' }], signin: ['New sign-in to your account', 'Your Brightolio account was just opened from Chrome on Windows.\n\nIf this was you, there is nothing to do.', { kind: 'security', table: [['When', 'Example'], ['Browser', 'Chrome on Windows']], button: { url: '{base}/app#/security', label: 'Check my account' } }],
  alert: ['Brightolio: AAPL is above $300', 'AAPL is above $300. This is an example alert.', { kind: 'alerts' }], order: ['Real-money order filled', 'BUY 10 AAPL at Alpaca, placed by you: filled at $300.00. This is an example.', { kind: 'orders', button: { url: '{base}/app#/orders', label: 'See my orders' } }],
  receipt: ['Receipt: an example payment', 'We received your payment. Thank you. This is an example, nothing was charged.', { kind: 'account', table: [['Paid', 'Example'], ['For', 'Brightolio plan']], button: { url: '{base}/app#/funding', label: 'Plans & billing' } }], digest: ['Your day on Brightolio', 'Your accounts after the market closed. The numbers are examples.', { kind: 'digest', table: [['Practice account', '$100,250.00 (up $250.00, 0.25%)']], button: { url: '{base}/app#/positions', label: 'Open my positions' } }],
};
const HOOK_EVENTS = Object.keys(STATE), hookUrl = () => baseUrl() + '/webhooks/resend';
// Admin's words come from here, so no file a member can load holds them.
const WORDS = { title: 'Email', about: 'Sent through Resend with the Brightolio look. Members choose what they get in Settings, and every optional email has a one-click unsubscribe.', hookTodo: 'Connect the delivery reports, so you see which emails arrived and addresses that bounce are no longer written to.', connect: 'Connect delivery reports', manual: ['In Resend, open Webhooks → Add webhook.', 'Paste this address and choose the email events (delivered, delayed, bounced, complained, failed, suppressed):', 'Copy the signing secret into Admin → Keys → RESEND_WEBHOOK_SECRET.'], manualTitle: 'Or set it up by hand', kinds: 'Emails to members', kindsAbout: 'Off until you turn them on. Emails that worked before (codes, password links, alerts, reports, failed payments) are always on.', allOn: 'Turn all on', look: 'See the emails', send: 'Send me this one', day: 'Last 24 hours', month: 'Last 30 days', recent: 'Latest emails', blocked: 'Addresses not written to', blockedAbout: 'These bounced or marked an email as spam. A member who fixes their mailbox can also try again in Settings.', unblock: 'Try again', news: 'News to members', newsAbout: 'Goes only to members who asked for it in Settings.', newsTodo: 'To use this: turn on "News emails to members" in Admin → Security → Legal gates and save your postal address (the law requires one in every such email).', address: 'Postal address', saveAddress: 'Save address', subject: 'Subject', body: 'Message', newsTest: 'Send me a test', newsSend: 'Send to members', newsStop: 'Stop sending', noKey: 'Emails are not going out: save RESEND_API_KEY and EMAIL_FROM in Admin → Keys.' };
async function view() {
  const t = now(), sum = async since => Object.fromEntries((await all('SELECT status, COUNT(*) n FROM email_log WHERE at > ? GROUP BY status', since)).map(r => [r.status, r.n])), q = quotaNow();
  return { words: WORDS, ready: !!env('RESEND_API_KEY'), sender: !!env('EMAIL_FROM') && !/resend\.dev/i.test(env('EMAIL_FROM')), hook: !!env('RESEND_WEBHOOK_SECRET'), hookUrl: hookUrl(), hookAt: siteGet('mailHookAt', null), quota: q ? { used: q.used, of: FREE_DAY } : null,
    switches: Object.entries(SWITCHES).map(([k, s]) => ({ k, ...s, on: switchOn(k) })), day: await sum(t - DAY), month: await sum(t - 30 * DAY), kinds: await all('SELECT kind, COUNT(*) n, SUM(status = \'delivered\') ok, SUM(status IN (\'bounced\', \'complained\', \'failed\', \'blocked\')) bad FROM email_log WHERE at > ? GROUP BY kind ORDER BY n DESC', t - 30 * DAY),
    recent: await all('SELECT kind, to_mask, status, note, at FROM email_log ORDER BY at DESC LIMIT 30'), blocked: await all('SELECT email, reason, note, at FROM email_blocked ORDER BY at DESC LIMIT 100'), samples: Object.keys(SAMPLES),
    news: { gate: legalGate('newsletter'), address: siteGet('mailAddress', '') || '', readers: await newsReaders(), list: await all('SELECT id, subject, status, sent, note, created_at FROM email_news ORDER BY id DESC LIMIT 10') } };
}
export const mailAdminRouter = express.Router(); mailAdminRouter.use(requireUser, requireAdmin); // /api/admin/email
mailAdminRouter.use((req, res, next) => (rateLimit('mailadmin:' + req.user.id, 60, 60e3) ? next() : res.status(429).json({ error: 'Too many requests. Wait a minute.' })));
mailAdminRouter.get('/', async (req, res) => res.json(await view()));
mailAdminRouter.put('/switch', async (req, res) => {
  const { k, on } = req.body || {}; if (typeof on !== 'boolean' || (k !== 'all' && !Object.hasOwn(SWITCHES, k))) throw bad('Unknown choice'); if (on && (!env('RESEND_API_KEY') || !env('EMAIL_FROM'))) throw bad('Save RESEND_API_KEY and EMAIL_FROM in Admin → Keys first.', 409);
  await siteSet('mailSwitches', { ...siteGet('mailSwitches', {}), ...(k === 'all' ? Object.fromEntries(Object.keys(SWITCHES).map(x => [x, on])) : { [k]: on }) }); await audit(req.user.id, 'email_switch', { k, on }, req.ip); res.json(await view());
});
const fill = (v, b) => JSON.parse(JSON.stringify(v).replaceAll('{base}', b));
mailAdminRouter.get('/sample/:k', async (req, res) => { if (!Object.hasOwn(SAMPLES, req.params.k)) throw bad('Unknown email', 404); const [s, t, o] = fill(SAMPLES[req.params.k], baseUrl()); res.json({ html: (await build('you@example.com', s, t, { ...o, userId: req.user.id })).html }); });
mailAdminRouter.post('/test', async (req, res) => {
  const k = String(req.body?.k || 'welcome'); if (!Object.hasOwn(SAMPLES, k)) throw bad('Unknown email'); if (!env('RESEND_API_KEY')) throw bad('RESEND_API_KEY is not set (Admin → Keys).', 409); if (!rateLimit('mailtest:' + req.user.id, 20, 3600e3)) throw bad('Twenty tests an hour is the most.', 429);
  const [s, t, o] = fill(SAMPLES[k], baseUrl()), m = await build(req.user.email, 'Test: ' + s, t, { ...o, userId: req.user.id }); // straight out: a test shows the email even while its switch is off
  try { const r = await post('/emails', m, { key: crypto.randomUUID() }); await log(r.id, 'test', req.user.id, req.user.email); await siteSet('emailError', null); } catch (e) { await siteSet('emailError', { msg: e.message.slice(0, 300), at: now() }); throw bad('The email service refused it: ' + e.message, 502); } res.json({ ok: true, to: req.user.email });
});
/** Makes the delivery reports work: creates the webhook at Resend, or takes the one that is there, and keeps its secret in Keys. */
mailAdminRouter.post('/connect', async (req, res) => {
  if (!env('RESEND_API_KEY')) throw bad('RESEND_API_KEY is not set (Admin → Keys).', 409); let secret;
  try { const have = (await post('/webhooks', null, { method: 'GET', tries: 1 })).data?.find(w => w.endpoint === hookUrl()); secret = have ? (await post('/webhooks/' + encodeURIComponent(have.id), null, { method: 'GET', tries: 1 })).signing_secret : (await post('/webhooks', { endpoint: hookUrl(), events: HOOK_EVENTS }, { tries: 1 })).signing_secret; }
  catch (e) { throw bad(e.restricted || e.mail === 401 || e.mail === 403 ? 'Your Resend key may only send emails, so it can\'t set this up. Use the steps below, or save a key with full access.' : 'Resend did not accept it: ' + e.message, 409); }
  if (!/^whsec_/.test(secret || '')) throw bad('Resend gave no signing secret. Use the steps below.', 409); await (await import('../core/keystore.js')).setSecret('RESEND_WEBHOOK_SECRET', secret, req.user); await audit(req.user.id, 'email_reports_connected', null, req.ip); res.json(await view());
});
mailAdminRouter.post('/unblock', async (req, res) => { const e = low(req.body?.email); if (!usable(e)) throw bad('Check the address'); await unblock(e); await audit(req.user.id, 'email_unblocked', { email: maskEmail(e) }, req.ip); res.json(await view()); });
mailAdminRouter.put('/address', async (req, res) => { const a = String(req.body?.address || '').replace(/\s+/g, ' ').trim(); if (a.length > 160 || (a && a.length < 10)) throw bad('Enter the full postal address, up to 160 letters.'); await siteSet('mailAddress', a || null); await audit(req.user.id, 'email_address_set', null, req.ip); res.json(await view()); });
const draft = b => { const subject = String(b?.subject || '').replace(/[\r\n]+/g, ' ').trim(), body = String(b?.body || '').trim(); if (subject.length < 4 || subject.length > 120) throw bad('The subject needs 4 to 120 letters.'); if (body.length < 20 || body.length > 8000) throw bad('The message needs 20 to 8,000 letters.'); return { subject, body }; };
mailAdminRouter.post('/news/test', async (req, res) => { const d = draft(req.body); if (!env('RESEND_API_KEY')) throw bad('RESEND_API_KEY is not set (Admin → Keys).', 409); if (!rateLimit('mailtest:' + req.user.id, 20, 3600e3)) throw bad('Twenty tests an hour is the most.', 429); await post('/emails', await build(req.user.email, d.subject, d.body, { kind: 'news', userId: req.user.id }), { key: crypto.randomUUID() }); res.json({ ok: true, to: req.user.email }); });
mailAdminRouter.post('/news', async (req, res) => {
  const d = draft(req.body); if (!switchOn('news')) throw bad('Turn on "News emails to members" in Admin → Security → Legal gates and save the postal address first.', 409); if (await one("SELECT 1 FROM email_news WHERE status = 'sending'")) throw bad('One is still being sent.', 409); if (!await newsReaders()) throw bad('Nobody has asked for news yet.', 409);
  await run("INSERT INTO email_news (subject, body, status, last_user, sent, created_by, created_at) VALUES (?,?,'sending',0,0,?,?)", d.subject, d.body, req.user.id, now()); await audit(req.user.id, 'email_news_sent', { subject: d.subject }, req.ip); res.json(await view());
});
mailAdminRouter.post('/news/stop', async (req, res) => { await run("UPDATE email_news SET status = 'stopped' WHERE status = 'sending'"); res.json(await view()); });
