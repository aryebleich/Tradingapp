// EMAIL-01: new members confirm their email at sign-up, with a 6-digit code (Admin → Users; off by default).
// Only accounts made with an email and a password while the switch is on. Google and GitHub sign-ins are already
// confirmed by those services; existing members and admins are never asked. Until the code is entered the member can
// look but not act: the server refuses every change (orders, deposits, linking a broker, keys), whatever the page shows.
// A code and not a link: someone who signed up with another person's address can't have that person confirm it by a click.
import crypto from 'node:crypto';
import express from 'express';
import { one, run, now, audit } from './db.js';
import { sha256 } from './crypto.js';
import { siteGet, siteSet } from '../admin/site.js';
import { sendEmail, emailEnabled } from '../messaging/notify.js';

const KEY = 'email_confirm', LIFE = 60 * 60e3, TRIES = 6, SENDS = 6, DAY = 864e5;
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
/** New sign-ups are asked. Needs a working email service, so a missing key never locks anyone out. */
export const confirmOn = () => siteGet(KEY, false) === true && emailEnabled();
/** This member still has to enter the code (no database call: used on every request). */
export const mustConfirm = u => !!u && !!u.email_needed && !u.email_verified && !u.google_sub && !u.github_id && u.role !== 'admin' && confirmOn();
/** The same, read fresh: another server process may have just confirmed it. */
export const stillMust = async u => mustConfirm(u) && mustConfirm(await one('SELECT id, role, email_needed, email_verified, google_sub, github_id FROM users WHERE id = ?', u.id));
export const MESSAGE = 'Confirm your email first: enter the 6-digit code we sent you. It is on app.brightolio.com after you sign in.';
const refuse = () => Object.assign(bad(MESSAGE, 403), { confirmEmail: true });
export async function needConfirmed(userId) { if (confirmOn() && await stillMust(await one('SELECT * FROM users WHERE id = ?', userId))) throw refuse(); }

// The address is part of the hash (SEC-31): a code confirms only the address it was sent to, whatever happens at the same moment.
const hash = (id, email, code) => sha256(`email:${id}:${email}:${code}`);
/** Sends a new code; the one before it stops working. At most six a day per account. */
export async function sendCode(u) {
  const t = now(), code = String(crypto.randomInt(100000, 1000000));
  await run('INSERT OR IGNORE INTO email_codes (user_id, sends, day_at) VALUES (?, 0, ?)', u.id, t);
  await run('UPDATE email_codes SET sends = 0, day_at = ? WHERE user_id = ? AND day_at < ?', t, u.id, t - DAY);
  const r = await run('UPDATE email_codes SET code_hash = ?, expires = ?, tries = 0, sends = sends + 1 WHERE user_id = ? AND sends < ?', hash(u.id, u.email, code), t + LIFE, u.id, SENDS);
  if (!r.changes) throw bad('We sent several codes today already. Use the newest one, or try again tomorrow.', 429);
  try {
    await sendEmail(u.email, `Your Brightolio code: ${code}`, `Welcome to Brightolio. Your code is ${code}\n\nEnter it on the sign-up screen to finish. It works for one hour.\n\nWe never ask for this code by phone or message. If you did not sign up, ignore this email: nobody can use the account without the code.`, { kind: 'code', userId: u.id, code });
  } catch (e) {
    console.warn('confirm email', e.message); await siteSet('emailError', { msg: e.message.slice(0, 300), at: t }).catch(() => {});
    throw bad('We could not send the email. Check the address, or try again in a few minutes.', 502);
  }
}
const mask = e => { const [a, b] = String(e).split('@'); return `${a.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, a.length - 2)))}@${b}`; };

// Signed in but not confirmed: reading works, changes wait. Sign-in, support and page counts always answer.
const OPEN = [/^\/auth(\/|$)/, /^\/public\//, /^\/a(\/|$)/, /^\/client-perf/, /^\/prefs(\/|$)/, /^\/security\/(support|passkeys|recovery)/];
export async function emailGate(req, res, next) {
  try {
    const read = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !/\/(start|connect|callback)$/.test(req.path); // a GET that starts a broker link counts as a change
    if (read || !mustConfirm(req.user) || OPEN.some(r => r.test(req.path)) || !(await stillMust(req.user))) return next();
    res.status(403).json({ error: MESSAGE, confirmEmail: true });
  } catch (e) { next(e); }
}

/** Mounted at /api/auth/confirm-email. */
export function confirmRouter({ rateLimit }) {
  const r = express.Router();
  r.use((req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Not signed in' })));
  const waiting = async (req, res) => { const u = await one('SELECT * FROM users WHERE id = ?', req.user.id); if (mustConfirm(u)) return u; res.status(409).json({ error: 'Your email is already confirmed.', done: true }); return null; };
  r.get('/', async (req, res) => { const need = await stillMust(req.user); res.json({ needed: need, email: need ? req.user.email : null }); });
  r.post('/', async (req, res) => {
    if (!rateLimit('emailcode:' + req.user.id, 20, 3600e3)) throw bad('Too many tries. Wait a little and try again.', 429);
    const u = await waiting(req, res); if (!u) return; const code = String(req.body?.code || '').replace(/\D/g, ''); if (code.length !== 6) throw bad('Enter the 6 digits from the email');
    // The try is counted before the code is compared, so tries sent together can't get past the limit.
    const t = await run('UPDATE email_codes SET tries = tries + 1 WHERE user_id = ? AND expires > ? AND tries < ? AND code_hash IS NOT NULL', u.id, now(), TRIES);
    if (!t.changes) throw bad('This code no longer works. Ask for a new one.', 410);
    const ok = await run('UPDATE email_codes SET code_hash = NULL WHERE user_id = ? AND code_hash = ?', u.id, hash(u.id, u.email, code)); if (!ok.changes) throw bad('That code is not right. Check the newest email.');
    await run('UPDATE users SET email_verified = 1, email_needed = 0, verify_hash = NULL WHERE id = ? AND email = ?', u.id, u.email);
    await audit(u.id, 'email_verified', null, req.ip); res.json({ ok: true });
  });
  r.post('/resend', async (req, res) => { const u = await waiting(req, res); if (!u) return; await sendCode(u); res.json({ ok: true, email: u.email }); });
  // A typing mistake at sign-up: the address can be changed until it is confirmed.
  r.post('/email', async (req, res) => {
    const u = await waiting(req, res); if (!u) return; const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120 || /\.invalid$/.test(email)) throw bad('Enter a valid email');
    if (!rateLimit('emailchange:' + u.id, 5, DAY)) throw bad('The address was changed several times today. Try again tomorrow.', 429);
    if (email !== u.email) {
      if (await one('SELECT id FROM users WHERE email = ?', email)) throw bad('Email already registered', 409);
      await run('UPDATE email_codes SET code_hash = NULL WHERE user_id = ?', u.id); // the old address's code can't confirm the new one
      // A link sent to the old address ends too: used later, it would have confirmed the new one (SEC-31).
      await run('UPDATE users SET email = ?, reset_hash = NULL, reset_expires = NULL, reset_to = NULL, verify_hash = NULL WHERE id = ? AND email_verified = 0', email, u.id); await audit(u.id, 'signup_email_changed', { from: mask(u.email), to: mask(email) }, req.ip);
    }
    await sendCode({ ...u, email }); res.json({ ok: true, email });
  });
  return r;
}

// ---------- Admin → Users ----------
const missing = () => { const from = process.env.EMAIL_FROM || ''; return !emailEnabled() ? 'Save RESEND_API_KEY in Admin → Keys first.' : !from || /resend\.dev/i.test(from) ? 'Save EMAIL_FROM in Admin → Keys first, on a domain you verified at resend.com. Without it, emails reach only your own address.' : null; };
export async function confirmAdmin() {
  const n = await one('SELECT COUNT(*) n FROM users WHERE email_needed = 1 AND email_verified = 0 AND google_sub IS NULL AND github_id IS NULL');
  return { on: siteGet(KEY, false) === true, working: confirmOn(), missing: missing(), waiting: n.n, title: 'Confirm email at sign-up', name: 'New members must confirm their email',
    about: 'After signing up with an email and password, the member enters a 6-digit code we email. Until then they can\'t trade, deposit or link a broker. Google and GitHub sign-ins count as confirmed. Members who already have an account are not asked. Turning this on sends you a test email first.' };
}
export async function setConfirm(on, admin) {
  if (typeof on !== 'boolean') throw bad('Unknown choice');
  if (on) {
    const m = missing(); if (m) throw bad(m, 409);
    try { await sendEmail(admin.email, 'Brightolio test email', 'Emails work, so new members can now be asked to confirm their address at sign-up.'); }
    catch (e) { await siteSet('emailError', { msg: e.message.slice(0, 300), at: now() }).catch(() => {}); throw bad(`Not turned on: the email service refused the test email. ${e.message}`, 409); }
  }
  await siteSet(KEY, on); await audit(admin.id, 'email_confirm_switch', JSON.stringify({ on })); return confirmAdmin();
}
