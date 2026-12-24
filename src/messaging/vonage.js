// The owner's updates by text and picture message through Vonage (VON-01). The same updates that go to the app's
// inbox, texted to an admin's own verified phone (Settings → Phone); a price alert comes with a chart.
// The switch is on by default (the owner's choice, 2026-12-23), but nothing is sent until a sign-in and the sending
// number are saved. It can never text anyone else: the only number ever used is the admin's own verified one.
// Each text costs money, so there is a daily limit, counted in the database (two server processes share it).
import crypto from 'node:crypto';
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { secret } from '../core/keystore.js';
import { rateLimit } from '../core/auth.js';
import { siteGet, siteSet, normalizePhone } from '../admin/site.js';
import { publicUrl } from '../core/origin.js';
import { alertChart } from './telegram.js';
import { linePng } from './png-chart.js';

const KEY = 'vonage', E164 = /^\+[1-9]\d{7,14}$/, PICTURE_MS = 3600e3;
export const PER_DAY = 40;
const fail = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 3) + '...' : s; };
const digits = p => p.replace(/\D/g, '');
export const isOn = () => siteGet(KEY, null)?.on !== false;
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
const keys = () => ({ app: secret('VONAGE_APPLICATION_ID').trim(), pem: secret('VONAGE_PRIVATE_KEY'), key: secret('VONAGE_API_KEY').trim(), pass: secret('VONAGE_API_SECRET').trim(), from: normalizePhone(secret('VONAGE_FROM_NUMBER')) });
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
async function send(to, message) {
  const k = keys(), Authorization = signIn(k); let r, j;
  try {
    r = await fetch(`${(process.env.VONAGE_API_URL || 'https://api.nexmo.com').replace(/\/$/, '')}/v1/messages`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ to: digits(to), from: digits(k.from), ...message }) });
    j = await r.json().catch(() => null);
  } catch { throw fail('Vonage did not answer. Try again in a moment.', 502); } // it may have been sent: never retried
  if (r.ok) return { id: String(j?.message_uuid || '') };
  throw fail(/out-of-credit|low-balance/i.test(j?.type || '') ? REASONS[402] : REASONS[r.status] || `Vonage refused the request (${r.status}).`, 502, { vonage: r.status });
}
const text = (to, body) => send(to, { message_type: 'text', channel: 'sms', text: cut(body, 600) });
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

// ---------- who gets it ----------
async function phoneOf(userId) {
  const u = await one('SELECT phone, phone_verified, role FROM users WHERE id = ?', userId), p = normalizePhone(u?.phone);
  if (u?.role !== 'admin' || !u.phone_verified || !E164.test(p)) return null;
  return (await (await import('./textline.js')).optedOut(p)) ? null : p; // STOP covers every Brightolio number
}
// True when this member's updates go by Vonage, so notify-user.js doesn't text the same alert a second time.
export const covers = async userId => ready() && !!(await phoneOf(userId));
const takeOne = async (userId, t = now()) => (await run('INSERT INTO vonage_sent (user_id, day, n) VALUES (?,?,1) ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1 WHERE n < ?', userId, nyTime(t).day, PER_DAY)).changes > 0;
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
  if (!png) { await text(to, words); return; }
  // A number that can't send pictures still sends the words.
  try { await picture(to, png, words + '\nPicture: recent daily closes.'); } catch (e) { if (![400, 403, 422].includes(e.vonage)) throw e; await text(to, words); }
}
// Notices for the owner that go by email to every admin address (a payment dispute).
export async function vonageAdmins(title, body) { if (ready()) for (const u of await all("SELECT id FROM users WHERE role = 'admin' AND phone_verified = 1")) vonageNotice(u.id, { title, body, kind: 'account' }); }

export async function sendTest(userId, withPicture) {
  if (missing().length) throw fail(`Save ${missing().join(', ')} in Keys first.`, 409);
  const to = await phoneOf(userId); if (!to) throw fail('Verify your own phone in Settings → Phone first. If you texted STOP before, text START.', 409);
  if (!(await takeOne(userId))) throw fail(`Today's limit of ${PER_DAY} texts is reached. Try again tomorrow.`, 429);
  const words = 'Brightolio test: messages reach this phone.' + (withPicture ? ' The chart is a made-up example.' : '') + ' Reply STOP to opt out.';
  await (withPicture ? picture(to, linePng(Array.from({ length: 60 }, (_, i) => 100 + i * 0.4 + Math.sin(i / 4) * 5)), words) : text(to, words));
  return 'Vonage accepted it. If it doesn\'t arrive in a few minutes, the campaign may not be approved yet.';
}

// ---------- Admin ----------
// The words and buttons come from here, so no file a member's browser can load describes the set-up.
export async function card(userId) {
  const miss = missing(), on = isOn(), phone = await phoneOf(userId), n = await today(userId);
  return { title: 'Vonage texts and pictures', on,
    pills: [[on, on ? 'On' : 'Off'], [!miss.length, miss.length ? 'Keys missing' : `Keys saved (${keys().app && keys().pem.trim() ? 'application' : 'API key'})`], [!!phone, phone ? `To your phone ending ${phone.slice(-4)}` : 'Your phone is not verified'], [n < PER_DAY, `${n} of ${PER_DAY} texts today`]],
    about: `Your alerts, trades and account updates are also texted to your own verified phone. Price alerts come with a chart. Only admins get them, and Vonage charges your account for each one, so there is a limit of ${PER_DAY} a day. Replies are not read here.`,
    todo: miss.length ? `Nothing is sent yet. Save ${miss.join(', ')} in Keys.${miss.includes('VONAGE_APPLICATION_ID') ? ' In the Vonage dashboard, Applications: create one with Messages turned on, link your number to it, and generate its keys.' : ''}` : !phone ? 'Verify your own phone in Settings → Phone.' : on ? '' : 'Texts are off.',
    buttons: [...(miss.length || !phone ? [] : [{ id: 'text', label: 'Send a test text', method: 'POST', path: '/admin/vonage/test', body: {} }, { id: 'pic', label: 'Send a test picture', method: 'POST', path: '/admin/vonage/test', body: { picture: true } }]),
      { id: 'sw', label: on ? 'Turn off' : 'Turn on', method: 'PUT', path: '/admin/vonage', body: { on: !on } }] };
}
export const vonageAdminRouter = express.Router(); // mounted under /api/admin (signed-in admins only)
const go = f => async (req, res) => { if (!rateLimit('vonage:' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Too many tries. Wait a minute.' }); try { res.json(await f(req)); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' }); } };
vonageAdminRouter.get('/', go(req => card(req.user.id)));
vonageAdminRouter.put('/', go(async req => { if (typeof req.body?.on !== 'boolean') throw fail('Say on or off'); await siteSet(KEY, { on: req.body.on }); await audit(req.user.id, 'vonage_switch', req.body.on ? 'on' : 'off'); return card(req.user.id); }));
vonageAdminRouter.post('/test', go(async req => { const note = await sendTest(req.user.id, req.body?.picture === true); return { ...(await card(req.user.id)), note }; }));
