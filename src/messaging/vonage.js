// The owner's updates by text and picture message through Vonage (VON-01). The same updates that go to the app's
// inbox, texted to an admin's own verified phone (Settings → Phone); a price alert comes with a chart.
// The switch is on by default (the owner's choice, 2026-12-23), but nothing is sent until a sign-in and the sending
// number are saved. The only number it writes to by itself is the admin's own
// verified one, and, when the owner turns it on, a member who asked for payment updates (paytexts.js). Someone who texts the Vonage number STOP, START or HELP gets the one answer carriers require. With
// automatic replies on (VON-02), a member's verified phone also gets the same commands as the other text line
// (textline.js, commands.js): orders need the PIN and stay on the practice account unless the owner's legal gate is on.
// Each text costs money, so there is a daily limit, counted in the database (two server processes share it).
import crypto from 'node:crypto';
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { secret, setSecret } from '../core/keystore.js';
import { rateLimit } from '../core/auth.js';
import { siteGet, siteSet, normalizePhone } from '../admin/site.js';
import { publicUrl } from '../core/origin.js';
import { hmac } from '../core/crypto.js';
import { alertChart, chartOf } from './telegram.js';
import { linePng } from './png-chart.js';

const KEY = 'vonage', E164 = /^\+[1-9]\d{7,14}$/, PICTURE_MS = 3600e3;
export const PER_DAY = 40, REPLIES_PER_DAY = 300;
const fail = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 3) + '...' : s; };
const digits = p => p.replace(/\D/g, '');
export const isOn = () => siteGet(KEY, null)?.on !== false;
export const autoReply = () => isOn() && siteGet(KEY, null)?.replies !== false;
// Sign-in: Vonage recommends an application (its ID and private key, which sign a short-lived token); the account's
// API key and secret also work. The application is used when both of its values are saved.
// A private key pasted into a one-line box loses its line breaks (or holds a typed \n): put them back.
export function readPem(raw) {
  const m = String(raw || '').replace(/\\n/g, '\n').match(/-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]+?)-----END \1-----/); if (!m) return null;
  try { const k = crypto.createPrivateKey(`-----BEGIN ${m[1]}-----\n${m[2].replace(/\s+/g, '').replace(/(.{64})/g, '$1\n').trimEnd()}\n-----END ${m[1]}-----\n`); return k.asymmetricKeyType === 'rsa' ? k : null; } catch { return null; }
}
export function appToken(id, key, t = now()) {
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), s = Math.floor(t / 1000), head = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ application_id: id, iat: s, exp: s + 300, jti: crypto.randomUUID() })}`;
  return `${head}.${crypto.sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
}
const keys = () => ({ app: secret('VONAGE_APPLICATION_ID').trim(), pem: secret('VONAGE_PRIVATE_KEY'), key: secret('VONAGE_API_KEY').trim(), pass: secret('VONAGE_API_SECRET').trim(), from: normalizePhone(secret('VONAGE_FROM_NUMBER') || secret('VONAGE_NUMBER')) });
export const inboundUrl = () => publicUrl().replace(/\/$/, '') + '/api/vonage/inbound';
/** The sign-in for a picture's address when the application is used (Enhanced Inbound Media Security needs it). */
export const mediaAuth = () => { const k = keys(); return k.app && k.pem.trim() ? signIn(k) : null; };
export const missing = () => {
  const k = keys(), pair = k.key && k.pass, app = k.app && k.pem.trim();
  return [...(pair || app ? [] : [!k.app && 'VONAGE_APPLICATION_ID', !k.pem.trim() && 'VONAGE_PRIVATE_KEY']), !E164.test(k.from) && 'VONAGE_FROM_NUMBER'].filter(Boolean);
};
function signIn(k) {
  if (!(k.app && k.pem.trim())) return 'Basic ' + Buffer.from(`${k.key}:${k.pass}`).toString('base64');
  const key = readPem(k.pem); if (!key) throw fail('VONAGE_PRIVATE_KEY can\'t be read. Paste the whole private.key file into Keys again, from BEGIN to END.', 409);
  return 'Bearer ' + appToken(k.app, key);
}
export const ready = () => isOn() && !missing().length;

// ---------- Vonage's Messages API ----------
const REASONS = { 401: 'Vonage does not accept the saved sign-in. Copy the application ID and its private key (or the API key and secret) from the Vonage dashboard into Keys again.', 402: 'The Vonage account is out of credit. Add credit in the Vonage dashboard.', 403: 'Vonage does not allow this number to send yet. Check that the campaign is approved and the number is linked to it.', 422: 'Vonage refused the message. Check that VONAGE_FROM_NUMBER is your Vonage number, that it can send pictures, and that its campaign is approved.', 429: 'Vonage asks for a short pause. Try again in a minute.' };
// VON-03: every text names the address for its own delivery result, so nothing has to be set in the Vonage dashboard.
// The address ends in a code only this server can make: good for one message and one week, and for a delivery result
// only. Incoming texts always need Vonage's signature.
const CODE_MS = 7 * 864e5;
export function statusCode(t = now()) { const p = `${Math.floor(t / 1000).toString(36)}.${crypto.randomBytes(12).toString('hex')}`; return `${p}.${hmac('vonage-status:' + p)}`; }
export function readCode(code, t = now()) {
  const m = String(code || '').match(/^(([0-9a-z]{5,9})\.([0-9a-f]{24}))\.([\w-]{32})$/); if (!m) return null;
  const want = Buffer.from(hmac('vonage-status:' + m[1])), age = t - parseInt(m[2], 36) * 1000;
  return crypto.timingSafeEqual(want, Buffer.from(m[4])) && age > -60e3 && age < CODE_MS ? m[3] : null;
}
const statusTo = () => (/^https:/.test(publicUrl()) ? { webhook_url: `${publicUrl()}/api/vonage/status/${statusCode()}`, webhook_version: 'v1' } : {});
async function send(to, message) {
  const k = keys(), Authorization = signIn(k); let r, j;
  try {
    r = await fetch(`${(process.env.VONAGE_API_URL || 'https://api.nexmo.com').replace(/\/$/, '')}/v1/messages`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ to: digits(to), from: digits(k.from), ...message, ...statusTo() }) });
    j = await r.json().catch(() => null);
  } catch { throw fail('Vonage did not answer. Try again in a moment.', 502); } // it may have been sent: never retried
  if (r.ok) return { id: String(j?.message_uuid || '') };
  throw fail(/out-of-credit|low-balance/i.test(j?.type || '') ? REASONS[402] : REASONS[r.status] || `Vonage refused the request (${r.status}).`, 502, { vonage: r.status });
}
const text = (to, body, max = 600) => send(to, { message_type: 'text', channel: 'sms', text: cut(body, max) });
// Vonage fetches the picture from an address, so it is kept for an hour under a random name nobody can guess. It only
// ever holds a price line with no words or names on it.
async function picture(to, png, caption) {
  const id = crypto.randomBytes(24).toString('hex');
  await run('DELETE FROM vonage_pictures WHERE exp < ?', now());
  await run('INSERT INTO vonage_pictures (id, png, exp) VALUES (?,?,?)', id, png.toString('base64'), now() + PICTURE_MS);
  return send(to, { message_type: 'image', channel: 'mms', image: { url: `${publicUrl()}/media/chart/${id}.png`, caption: cut(caption, 600) } });
}
export async function pictureRoute(req, res) {
  const id = String(req.params.file || '').match(/^([0-9a-f]{48})\.png$/)?.[1], row = id && await one('SELECT png FROM vonage_pictures WHERE id = ? AND exp > ?', id, now());
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' });
  if (!row) return res.status(404).type('text/plain').send('Not found');
  res.type('png').send(Buffer.from(row.png, 'base64'));
}

// ---------- what Vonage tells us (webhooks) ----------
// Vonage signs each webhook: a token in the Authorization header, HS256 with the account's signature secret, holding
// the time and a hash of the body. Without the saved secret, or with a bad signature, everything is refused.
export function verifyHook(raw, header, t = now()) {
  const key = secret('VONAGE_SIGNATURE_SECRET').trim(), p = String(header || '').match(/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/i); if (!key || !p) return null;
  const want = crypto.createHmac('sha256', key).update(`${p[1]}.${p[2]}`).digest(), got = Buffer.from(p[3], 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(p[2], 'base64url')), alg = JSON.parse(Buffer.from(p[1], 'base64url')).alg;
    const fresh = Math.abs(t / 1000 - c.iat) < 600, same = String(c.payload_hash || '').toLowerCase() === crypto.createHash('sha256').update(raw).digest('hex');
    return alg === 'HS256' && fresh && same ? c : null;
  } catch { return null; }
}
const FINAL = new Set(['delivered', 'read', 'rejected', 'undeliverable']);
async function noteStatus(id, status, reason = null, userId = null) {
  if (!/^[\w-]{4,80}$/.test(id)) return;
  await run('DELETE FROM vonage_status WHERE at < ?', now() - 7 * 864e5);
  // The webhook can come before the send returns, and "submitted" after "delivered": a final state stays.
  await run(`INSERT INTO vonage_status (id, user_id, status, reason, at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id = COALESCE(vonage_status.user_id, excluded.user_id),
    status = CASE WHEN vonage_status.status IN ('delivered','read','rejected','undeliverable') OR excluded.status = 'accepted' THEN vonage_status.status ELSE excluded.status END, reason = COALESCE(excluded.reason, vonage_status.reason)`, id, userId, status, reason, now());
}
const REPLIES = { stop: 'Brightolio: you will get no more texts from us. Reply START to turn them back on.', start: 'Brightolio: texts are back on. Msg & data rates may apply. Reply HELP for help, STOP to opt out.', help: () => `Brightolio account updates by text. Message frequency varies. Msg & data rates may apply. Help: ${publicUrl()}/contact. Reply STOP to opt out.` };
async function inbound(b) {
  const from = '+' + digits(String(b.from || '')); if (!E164.test(from) || from === keys().from) return;
  if (await (await import('../business/textbooks.js')).take(from, b)) return; // the owner's receipts and book commands (QBO-01)
  if (b.message_type !== 'text') return;
  const word = (await import('../sms-voice/core.js')).keywordOf(b.text); const L = await import('./textline.js');
  if (!word || word === 'help') { if (autoReply() && !missing().length) { answer(L, from, b); return; } if (!word) return; } // replies off: anything else is not read
  if (word === 'help' && await L.optedOut(from)) return; // after STOP, silence until START
  if (word !== 'help') await L.setOptOut(from, word === 'stop');
  if (!isOn() || missing().length || !rateLimit('vonage:reply:' + L.phoneKey(from), 3, 3600e3) || !rateLimit('vonage:replies', 60, 3600e3)) return;
  const r = REPLIES[word]; await text(from, typeof r === 'function' ? r() : r).catch(e => console.warn(JSON.stringify({ src: 'vonage', event: 'reply_failed', reason: e.vonage || e.status || e.name })));
}
// ---------- automatic replies ----------
// Runs after Vonage has its answer, so a slow reply is never asked for twice and an order can't be placed twice. The
// words of a text, and the PIN in it, are never logged or kept here.
const takeReply = async () => (await run('INSERT INTO vonage_replies (day, n) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET n = n + 1 WHERE n < ?', nyTime(now()).day, REPLIES_PER_DAY)).changes > 0;
// Symbols like these make carriers count a text as more than twice as many parts, so they become plain ones.
const simple = s => String(s).replace(/ ?· ?/g, ' | ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...');
const chartAsk = t => { const m = String(t || '').trim().toUpperCase().match(/^(?:([A-Z][A-Z0-9.]{0,5}) CHART|CHART ([A-Z][A-Z0-9.]{0,5}))$/); return m ? m[1] || m[2] : null; };
function answer(L, from, b) {
  const p = reply(L, from, b).catch(e => console.warn(JSON.stringify({ src: 'vonage', event: 'reply_failed', reason: e.vonage || e.status || e.name }))).finally(() => busy.delete(p)); busy.add(p);
}
async function reply(L, from, b) {
  let userId = null;
  const line = { name: 'vonage', sendSms: async ({ to, text: words }) => {
    if (!(await takeReply())) return;
    // Alerts set by text reach members in the app; only the owner's also come from this number.
    words = simple(words); if (!userId || !(await covers(userId))) words = words.replace("we'll text you when", "we'll alert you in the app when").replace('text me when', 'alert me when');
    const sym = userId && chartAsk(b.text), png = sym ? await chartOf(sym).catch(() => null) : null;
    if (png) try { return await picture(to, png, words + '\nPicture: recent daily closes.'); } catch (e) { if (![400, 403, 422].includes(e.vonage)) throw e; }
    return text(to, words, 1000);
  } };
  const r = await L.receiveLineSms({ from, to: keys().from, text: String(b.text || '').slice(0, 500) }, line);
  userId = r.userId || null; for (const f of r.after) await f();
}
/** One answer to the owner's phone about their books (QBO-01). False when it can't go out: switched off, STOP, or the daily limit. */
export async function ownerText(words) {
  const to = normalizePhone(secret('OWNER_PHONE')); if (!isOn() || missing().length || !E164.test(to) || (await (await import('./textline.js')).optedOut(to)) || !(await takeReply())) return false;
  await text(to, simple(words), 1000); return true;
}
export function mountVonageHooks(app) { // before the JSON parser: the signature covers the exact bytes
  const raw = express.raw({ type: () => true, limit: '64kb' });
  for (const kind of ['inbound', 'status']) app.post(kind === 'status' ? ['/api/vonage/status', '/api/vonage/status/:code'] : '/api/vonage/inbound', raw, async (req, res) => {
    if (!rateLimit('vonage:hook:' + req.ip, 600, 60e3)) return res.status(429).end();
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), code = kind === 'status' ? readCode(req.params.code) : null;
    if (!code && !verifyHook(body, req.headers.authorization)) return res.status(401).json({ error: 'bad signature' });
    let b; try { b = JSON.parse(body); } catch { return res.status(400).json({ error: 'bad payload' }); }
    const id = `vonage:${kind}:${String(b?.message_uuid || '').slice(0, 80)}:${String(b?.status || '').slice(0, 20)}`;
    if (code) { // one code, one message
      const uuid = String(b?.message_uuid || ''); if (!/^[\w-]{4,80}$/.test(uuid)) return res.status(400).json({ error: 'bad payload' });
      const mine = `vonage:code:${code}:`; await run('INSERT OR IGNORE INTO comms_webhook_events (id, kind, at) VALUES (?,?,?)', mine + uuid, 'vonage', now());
      const first = await one('SELECT id FROM comms_webhook_events WHERE id >= ? AND id < ? ORDER BY at, rowid LIMIT 1', mine, mine + '~');
      if (first?.id !== mine + uuid) return res.status(401).json({ error: 'bad signature' });
    }
    try {
      if (!(await run('INSERT OR IGNORE INTO comms_webhook_events (id, kind, at) VALUES (?,?,?)', id, 'vonage', now())).changes) return res.json({ received: true });
      if (kind === 'inbound') await inbound(b);
      else if (/^[a-z_]{2,20}$/.test(b.status || '')) await noteStatus(String(b.message_uuid), b.status, b.error ? cut([b.error.title, b.error.detail].filter(x => typeof x === 'string').join(': ').replace(/\+?\d{7,}/g, '(number)'), 200) : null);
      res.json({ received: true });
    } catch { await run('DELETE FROM comms_webhook_events WHERE id = ?', id).catch(() => {}); res.status(500).json({ error: 'error' }); } // Vonage tries again
  });
}

// ---------- the application's key pair ----------
// Made here so the private key never leaves the server: it goes straight into the encrypted key store, and only the
// public half is shown, to paste into Vonage. Never replaces a saved key.
export async function makeKeyPair(user) {
  if (secret('VONAGE_PRIVATE_KEY').trim()) throw fail('A private key is already saved. Remove VONAGE_PRIVATE_KEY in Keys first if you want a new pair.', 409);
  const { privateKey } = await new Promise((ok, no) => crypto.generateKeyPair('rsa', { modulusLength: 2048 }, (e, publicKey, privateKey) => (e ? no(e) : ok({ privateKey }))));
  await setSecret('VONAGE_PRIVATE_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }), user); await audit(user.id, 'vonage_keypair');
}
const publicKeyOf = () => { const k = readPem(secret('VONAGE_PRIVATE_KEY')); return k ? crypto.createPublicKey(k).export({ type: 'spki', format: 'pem' }).trim() : null; };

// ---------- who gets it ----------
// PAY-04: a member can also be texted, but only about their own payments and only when they asked (paytexts.js).
async function phoneOf(userId, { member = false } = {}) {
  const u = await one('SELECT phone, phone_verified, role FROM users WHERE id = ?', userId), p = normalizePhone(u?.phone);
  if (!u || (u.role !== 'admin' && !member) || !u.phone_verified || !E164.test(p)) return null;
  return (await (await import('./textline.js')).optedOut(p)) ? null : p; // STOP covers every Brightolio number
}
// True when this member's updates go by Vonage, so notify-user.js doesn't text the same alert a second time.
export const covers = async userId => ready() && !!(await phoneOf(userId));
const takeOne = async (userId, t = now(), max = PER_DAY) => (await run('INSERT INTO vonage_sent (user_id, day, n) VALUES (?,?,1) ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1 WHERE n < ?', userId, nyTime(t).day, max)).changes > 0;
const today = async userId => (await one('SELECT n FROM vonage_sent WHERE user_id = ? AND day = ?', userId, nyTime(now()).day))?.n || 0;

const busy = new Set();
export const idle = () => Promise.all([...busy]);
// Called for every notification (src/messaging/webpush.js). Never throws, and never holds up the caller.
export function vonageNotice(userId, msg) {
  if (!ready()) return;
  const p = deliver(userId, msg).catch(e => console.warn(JSON.stringify({ src: 'vonage', event: 'send_failed', reason: e.vonage || e.status || e.name, userId }))).finally(() => busy.delete(p)); busy.add(p);
}
async function deliver(userId, { title = '', body = '', url = '', kind = 'alerts' }) {
  const to = await phoneOf(userId); if (!to || !(await takeOne(userId))) return;
  const head = title && title !== 'Brightolio' && !String(body).startsWith(title) ? title + ': ' : '', link = /^\/[^/]/.test(url) && url !== '/app' ? '\n' + publicUrl() + url : '';
  const words = cut(`Brightolio: ${head}${body}`, 480) + link, png = await alertChart(body, kind).catch(() => null);
  const sent = async p => noteStatus((await p).id, 'accepted', null, userId);
  if (!png) { await sent(text(to, words)); return; }
  // A number that can't send pictures still sends the words.
  try { await sent(picture(to, png, words + '\nPicture: recent daily closes.')); } catch (e) { if (![400, 403, 422].includes(e.vonage)) throw e; await sent(text(to, words)); }
}
// PAY-04: one payment message with its picture. Counted in the person's daily limit, and a member's also in the number's.
export const MEMBER_PER_DAY = 6;
export async function payText(userId, words, png, { member = false } = {}) {
  if (!ready()) return false;
  const to = await phoneOf(userId, { member }); if (!to || !(await takeOne(userId, now(), member ? MEMBER_PER_DAY : PER_DAY)) || (member && !(await takeReply()))) return false;
  let r; try { r = await picture(to, png, words); } catch (e) { if (![400, 403, 422].includes(e.vonage)) throw e; r = await text(to, words); }
  await noteStatus(r.id, 'accepted', null, userId); return true;
}
// Notices for the owner that go by email to every admin address (a payment dispute).
export async function vonageAdmins(title, body) { if (ready()) for (const u of await all("SELECT id FROM users WHERE role = 'admin' AND phone_verified = 1")) vonageNotice(u.id, { title, body, kind: 'account' }); }

export async function sendTest(userId, withPicture) {
  if (missing().length) throw fail(`Save ${missing().join(', ')} in Keys first.`, 409);
  const to = await phoneOf(userId); if (!to) throw fail('Verify your own phone in Settings → Phone first. If you texted STOP before, text START.', 409);
  if (!(await takeOne(userId))) throw fail(`Today's limit of ${PER_DAY} texts is reached. Try again tomorrow.`, 429);
  const words = 'Brightolio test: messages reach this phone.' + (withPicture ? ' The chart is a made-up example.' : '') + ' Reply STOP to opt out.';
  const r = await (withPicture ? picture(to, linePng(Array.from({ length: 60 }, (_, i) => 100 + i * 0.4 + Math.sin(i / 4) * 5)), words) : text(to, words));
  await noteStatus(r.id, 'accepted', null, userId);
  return 'Vonage accepted it. If it doesn\'t arrive in a few minutes, the campaign may not be approved yet.';
}

// ---------- Admin ----------
// The words and buttons come from here, so no file a member's browser can load describes the set-up.
export async function card(userId) {
  const L = await import('./textline.js'), miss = missing(), on = isOn(), phone = await phoneOf(userId), n = await today(userId);
  const last = await one('SELECT status, reason, at FROM vonage_status WHERE user_id = ? ORDER BY at DESC LIMIT 1', userId), pub = publicKeyOf(), signed = !!secret('VONAGE_SIGNATURE_SECRET').trim(), app = !!keys().app;
  return { title: 'Vonage texts and pictures', on,
    pills: [[on, on ? 'On' : 'Off'], [!miss.length, miss.length ? 'Keys missing' : `Keys saved (${keys().app && keys().pem.trim() ? 'application' : 'API key'})`], [!!phone, phone ? `To your phone ending ${phone.slice(-4)}` : 'Your phone is not verified'], [n < PER_DAY, `${n} of ${PER_DAY} texts today`], [signed, signed ? 'Incoming texts on' : 'Incoming texts wait for the signature secret'], [autoReply() && signed, autoReply() ? (signed ? 'Automatic replies on' : 'Automatic replies wait for the signature secret') : 'Automatic replies off'], ...(last ? [[!FINAL.has(last.status) || ['delivered', 'read'].includes(last.status), `Last text: ${last.status}${last.reason ? ' (' + last.reason + ')' : ''}`]] : [])],
    about: `Your alerts, trades and account updates are also texted to your own verified phone. Price alerts come with a chart. Only admins get them, and Vonage charges your account for each one, so there is a limit of ${PER_DAY} a day. ${autoReply() ? `Automatic replies: members who text this number from their verified phone get prices, charts, news, their watchlist and balance. Orders need their PIN and use the practice account${L.liveByText() ? ' or, with LIVE, a real one' : ''}. Up to ${REPLIES_PER_DAY} replies a day in all.` : 'The number answers STOP, START and HELP; other texts are not read.'}`,
    todo: miss.length ? `Nothing is sent yet. Save ${miss.join(', ')} in Keys.${miss.includes('VONAGE_APPLICATION_ID') ? (pub ? ' In' : ' First tap "Make the key pair". Then, in') + ' the Vonage dashboard, Applications: create one with Messages turned on, paste in the public key and the two addresses below, and link your number to it.' : ''}` : !phone ? 'Verify your own phone in Settings → Phone.' : !on ? 'Texts are off.' : signed ? '' : 'Save VONAGE_SIGNATURE_SECRET in Keys (Vonage dashboard, Settings) so STOP and HELP are answered. Delivery results already show here without it.',
    copy: [...(pub ? [{ label: 'Public key (paste into the Vonage application)', value: pub }] : []), { label: 'Inbound URL', value: publicUrl() + '/api/vonage/inbound' }, { label: 'Status URL (only for a Vonage application: each text already names its own)', value: publicUrl() + '/api/vonage/status' }],
    buttons: [...(!pub && !app ? [{ id: 'pair', label: 'Make the key pair', method: 'POST', path: '/admin/vonage/keypair', body: {} }] : []), ...(miss.length || !phone ? [] : [{ id: 'text', label: 'Send a test text', method: 'POST', path: '/admin/vonage/test', body: {} }, { id: 'pic', label: 'Send a test picture', method: 'POST', path: '/admin/vonage/test', body: { picture: true } }]),
      ...(on ? [{ id: 'auto', label: autoReply() ? 'Turn off automatic replies' : 'Turn on automatic replies', method: 'PUT', path: '/admin/vonage', body: { replies: !autoReply() } }] : []),
      { id: 'sw', label: on ? 'Turn off' : 'Turn on', method: 'PUT', path: '/admin/vonage', body: { on: !on } }] };
}
export const vonageAdminRouter = express.Router(); // mounted under /api/admin (signed-in admins only)
const go = f => async (req, res) => { if (!rateLimit('vonage:' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Too many tries. Wait a minute.' }); try { res.json(await f(req)); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' }); } };
vonageAdminRouter.get('/', go(req => card(req.user.id)));
vonageAdminRouter.put('/', go(async req => { const k = typeof req.body?.replies === 'boolean' ? 'replies' : 'on', v = req.body?.[k]; if (typeof v !== 'boolean') throw fail('Say on or off'); await siteSet(KEY, { ...siteGet(KEY, null), [k]: v }); await audit(req.user.id, k === 'on' ? 'vonage_switch' : 'vonage_replies', v ? 'on' : 'off'); return card(req.user.id); }));
vonageAdminRouter.post('/test', go(async req => { const note = await sendTest(req.user.id, req.body?.picture === true); return { ...(await card(req.user.id)), note }; }));
vonageAdminRouter.post('/keypair', go(async req => { await makeKeyPair(req.user); return { ...(await card(req.user.id)), note: 'The private key is saved on the server. Copy the public key above into Vonage.' }; }));
