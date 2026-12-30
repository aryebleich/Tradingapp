// Accounts, sessions, TOTP two-factor, lockout, rate limits, CSRF guard.
import { pendingView } from '../billing/bankpay.js'; // PAY-03
import { tableCache } from './memo.js';
import express from 'express';
import crypto from 'node:crypto';
import { one, all, run, now, audit, tx } from './db.js';
import { hashSecret, verifySecret, needsRehash, noPassword, randomToken, sha256, newTotpSecret, verifyTotp } from './crypto.js';
import { sendEmail, emailEnabled, sendSms, twilioEnabled as smsEnabled } from '../messaging/notify.js';
import { PLANS } from '../trading/fees.js';
import { sectionsOff } from '../admin/sections.js'; // SECT-01
import { pagesHidden } from '../admin/brokertools.js'; // BTOOL-01
import { questionGate } from '../admin/adminquestions.js'; // SEC-27
import { fromReq, noteUse } from './signupfrom.js'; // ACCT-02, ACCT-04
import { betaNotice, betaLine } from '../admin/beta.js'; // BETA-01
import { confirmOn, mustConfirm, stillMust, sendCode, confirmRouter } from './email-confirm.js'; // EMAIL-01
import { isOwner, ownerFingerprint, RETIRED_OWNER, removedAdmins, markRemoved, siteGet, addedAdminEmails, isAdminPhone, normalizePhone, freshSite, siteSet } from '../admin/site.js';
// The last email the service refused (wrong sender, unverified domain), shown in Admin → Setup.
const noteEmailError = msg => siteSet('emailError', { msg: String(msg).slice(0, 300), at: now() }).catch(() => {});

// Signed-in sessions last a year and renew themselves every day they are used, so someone who uses
// the site stays signed in (until they sign out, change their password or lock the account).
const SESSION_MS = 365 * 86400e3;
const RENEW_MS = 86400e3;
const MFA_MS = 5 * 60e3;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60e3;
const COOKIE = 'qp_sid';
const secure = process.env.NODE_ENV === 'production';

// Fixed-window limiter keyed by caller-supplied string.
const hits = new Map();
export function rateLimit(key, max, windowMs) {
  const t = now(), h = hits.get(key);
  if (!h || t - h.start > windowMs) { hits.set(key, { start: t, n: 1 }); return true; }
  h.n++;
  return h.n <= max;
}
setInterval(() => { const t = now(); for (const [k, h] of hits) if (t - h.start > 3600e3) hits.delete(k); }, 600e3).unref();

export function validPassword(p) {
  return typeof p === 'string' && p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function setCookie(res, token, ms) {
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ms / 1000)}${secure ? '; Secure' : ''}`);
}
export async function createSession(res, req, userId, mfaPending) {
  const token = randomToken();
  const ttl = mfaPending ? MFA_MS : SESSION_MS;
  await run('INSERT INTO sessions (token_hash, user_id, mfa_pending, ip, ua, created_at, expires_at) VALUES (?,?,?,?,?,?,?)',
    sha256(token), userId, mfaPending ? 1 : 0, req.ip, (req.headers['user-agent'] || '').slice(0, 200), now(), now() + ttl);
  setCookie(res, token, ttl);
  res.locals.sessionToken = token; // the Android app keeps the session token itself
  if (!mfaPending) import('../messaging/email.js').then(M => M.signedIn(userId, { ip: req.ip, ua: req.headers['user-agent'] })).catch(() => {}); // MAIL-01
  return sha256(token);
}

// Attaches req.user for fully-authenticated sessions and req.pending for sessions awaiting 2FA.
// AUTH_CACHE_MS: how long (default 60 s); 0 turns it off (the end-to-end run changes plans straight
// in its database, past the app, so it runs without it).
const AUTH_TTL = Number.isFinite(+process.env.AUTH_CACHE_MS) && process.env.AUTH_CACHE_MS !== '' ? Math.max(0, +process.env.AUTH_CACHE_MS) : 60e3;
export const AUTH_CACHE = tableCache({ tables: ['sessions', 'users'], ttl: AUTH_TTL });
export async function sessionMiddleware(req, res, next) {
  const token = parseCookies(req)[COOKIE];
  if (token) {
    // The session and its user, cached 60 seconds per session: every API call needs them. Logout,
    // a password change or any change to the user drops the entry at once (src/core/memo.js).
    const hash = sha256(token);
    const row = await AUTH_CACHE.get(hash, v => v.s?.user_id, async () => { const s0 = await one('SELECT * FROM sessions WHERE token_hash = ?', hash); return { s: s0 || null, u: s0 ? (await one('SELECT * FROM users WHERE id = ?', s0.user_id)) || null : null }; });
    const s = row.s && { ...row.s };
    if (s && s.expires_at > now()) {
      req.sessionHash = s.token_hash;
      if (!s.mfa_pending && s.expires_at - now() < SESSION_MS - RENEW_MS) {
        await run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', now() + SESSION_MS, s.token_hash);
        setCookie(res, token, SESSION_MS);
      }
      const u = row.u && { ...row.u }; // a copy: the "view as plan" preview changes it per request
      // ADMIN_EMAIL counts on every visit, so an account made before it was set becomes admin too.
      await freshSite();
      if (u && u.role !== 'admin' && (adminByEmail(u) || (u.phone_verified && isAdminPhone(u.phone) && !removedAdmins().includes(canonicalEmail(u.email))))) { await run("UPDATE users SET role = 'admin' WHERE id = ?", u.id); u.role = 'admin'; }
      // "View as plan": the owner sees the app (menus, limits, upgrade prompts) exactly as a user on that plan would.
      // A stale or damaged saved value (or a plan that no longer exists) is ignored, never an error.
      if (u?.role === 'admin') {
        const plan = await savedPreviewPlan(u.id); if (typeof plan === 'string' && Object.hasOwn(PLANS, plan)) { u.previewPlan = plan; u.plan = plan; u.plan_status = plan === 'free' ? null : 'active'; }
        const adv = await savedPreviewPlan(u.id, 'previewAdviser'); if (typeof adv === 'boolean') u.previewAdviser = adv;
      }
      if (s.mfa_pending) req.pending = u; else { req.user = u; if (u) noteUse(req, u); }
    }
  }
  next();
}

// The owner's "view as plan" choice; anything unreadable counts as none.
async function savedPreviewPlan(userId, k = 'previewPlan') {
  const r = await one('SELECT v FROM user_settings WHERE user_id = ? AND k = ?', userId, k).catch(() => null);
  try { return r ? JSON.parse(r.v) : null; } catch { return null; }
}

// State-changing API calls must carry a custom header, which cross-site forms cannot set.
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'qp') return res.status(403).json({ error: 'Missing CSRF header' });
  next();
}

// ADMIN_EMAIL may list several addresses, separated by commas; case and spaces do not matter.
// Gmail ignores dots and anything after "+" in the name, and Google may report the address with
// dots (arye.b@gmail.com) even when ADMIN_EMAIL is written without them, so Gmail is compared canonically.
export const canonicalEmail = e => {
  const [name, domain] = String(e || '').trim().toLowerCase().split('@');
  if (!domain) return String(e || '').trim().toLowerCase();
  return ['gmail.com', 'googlemail.com'].includes(domain) ? `${name.split('+')[0].replace(/\./g, '')}@gmail.com` : `${name}@${domain}`;
};
export const adminEmails = () => String(process.env.ADMIN_EMAIL || '').split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(e => e && !removedAdmins().includes(canonicalEmail(e)));
// Admins: the owner's built-in addresses (kept only as fingerprints), ADMIN_EMAIL, and addresses
// added in Admin → Admins.
export const allAdminEmails = () => [...new Set([...adminEmails(), ...addedAdminEmails()].map(e => e.trim().toLowerCase()))];
export const isAdminEmail = email => !!email && !removedAdmins().includes(canonicalEmail(email)) && (isOwner(canonicalEmail(email)) || allAdminEmails().map(canonicalEmail).includes(canonicalEmail(email)));

// An address counts for admin access only once it is proven to be that person's: a Google or GitHub sign-in,
// or a password-reset link opened from the mailbox. Sign-up doesn't confirm addresses, so without this anyone
// could type an admin's address (Gmail also has many spellings of one address). Tests and local copies skip it.
export const adminByEmail = u => !!u && isAdminEmail(u.email) && (!!u.email_verified || !!u.google_sub || process.env.NODE_ENV !== 'production');
/** One admin takes another's access away: off every list, and it stays off. Never your own; an owner's address only by another owner. */
export async function removeAdmin(by, u) {
  const e = canonicalEmail(u.email), no = m => { throw Object.assign(new Error(m), { status: 400 }); };
  if (u.id === by.id) no('You cannot remove your own admin access');
  const owns = x => isOwner(canonicalEmail(x.email)) || (!!x.phone_verified && isOwner(normalizePhone(x.phone || '')));
  if (owns(u) && !owns(by)) no('Only an owner can remove an owner');
  await markRemoved(e, true);
  if (addedAdminEmails().some(x => canonicalEmail(x) === e)) await siteSet('adminEmails', addedAdminEmails().filter(x => canonicalEmail(x) !== e));
  for (const x of await all("SELECT id, email FROM users WHERE role = 'admin'")) if (x.id !== by.id && canonicalEmail(x.email) === e) await run("UPDATE users SET role = 'user' WHERE id = ?", x.id);
}
/** Once (2026-12-30, the owner's request): one former owner address stops being admin. It waits until a proven owner account is there. */
export async function retireOwner(print = RETIRED_OWNER) {
  if (siteGet('ownerRetired')) return false;
  const admins = await all("SELECT id, email, email_verified, google_sub, phone, phone_verified FROM users WHERE role = 'admin'");
  const gone = admins.find(u => ownerFingerprint(canonicalEmail(u.email)) === print), by = admins.find(u => u.id !== gone?.id && isOwner(canonicalEmail(u.email)) && adminByEmail(u));
  if (!gone || !by) return false;
  await removeAdmin(by, gone); await siteSet('ownerRetired', now()); await audit(by.id, 'admin_removed', { user: gone.id, how: 'owner request' });
  return true;
}
// An account that is already an admin is never demoted by itself (the owner, 2026-12-25: never locked out);
// Admin → Users → Account check points out the ones to look at.

/** Google or GitHub just proved who owns the address of an account nobody had proven. Someone else may have opened it
 *  first, so every way in they could have left behind goes (SEC-28). An account that is already an admin only loses
 *  its password and sessions, as before. */
export async function claimAccount(u) {
  await run('UPDATE users SET pass_hash = ?, password_set = 0 WHERE id = ?', noPassword(), u.id);
  await run('DELETE FROM sessions WHERE user_id = ?', u.id);
  await run('DELETE FROM app_handoffs WHERE user_id = ?', u.id);
  if (u.role === 'admin') return;
  await run('UPDATE users SET totp_enabled = 0, totp_secret = NULL, phone = NULL, phone_verified = 0, phone_code = NULL, pin_hash = NULL, reset_hash = NULL, reset_expires = NULL WHERE id = ?', u.id);
  await run('DELETE FROM passkeys WHERE user_id = ?', u.id);
  await run('DELETE FROM api_tokens WHERE user_id = ?', u.id);
  await run("DELETE FROM user_settings WHERE user_id = ? AND k IN ('passkeyOnly', 'recoveryCodes')", u.id);
}

export const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Not signed in' });
// An admin with saved security questions answers one first (SEC-27); without them this is the plain check.
export const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? questionGate(req, res, next) : res.status(403).json({ error: 'Admin only' });

export const publicUser = u => u && ({
  id: u.id, email: u.email, role: u.role, hide: [...sectionsOff(), ...pagesHidden(u)], beta: betaNotice(), totpEnabled: !!u.totp_enabled, phone: u.phone, phoneVerified: !!u.phone_verified,
  previewPlan: u.previewPlan || null, previewAdviser: typeof u.previewAdviser === 'boolean' ? u.previewAdviser : null, hasPin: !!u.pin_hash, hasPassword: u.password_set !== 0, google: !!u.google_sub, github: !!u.github_id, emailVerified: !!u.email_verified, ...(mustConfirm(u) ? { confirmEmail: true } : {}), planStatus: u.plan_status, pendingPlan: pendingView(u), planInterval: u.plan_interval, trialUsed: !!u.trial_used, refCode: u.ref_code, plan: u.plan, planRenews: u.plan_renews, taxBracket: u.tax_bracket, stateTax: u.state_tax,
});

export const router = express.Router();
const newRefCode = () => randomToken(9).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8).padEnd(8, '7');
const DUMMY_HASH = noPassword();

// Creates a user with a $100,000 paper account. Without a password (Google sign-up) the stored
// hash is of a random secret nobody knows, so password sign-in stays impossible until one is set.
export async function createUser({ email, password, ref, googleSub = null, verified = false, from = null }) {
  const passHash = password ? await hashSecret(password) : noPassword(); // first: nothing below may wait on it
  // Admin is whoever matches ADMIN_EMAIL; outside production the first account also qualifies.
  const admin = adminByEmail({ email, email_verified: verified, google_sub: googleSub }) || (!adminEmails().length && process.env.NODE_ENV !== 'production' && !await one('SELECT id FROM users LIMIT 1'));
  // Referral: ?ref=CODE on the sign-up link credits whoever invited this user once they pay.
  const referrer = /^[a-z0-9]{6,12}$/.test(String(ref || '')) ? await one('SELECT id FROM users WHERE ref_code = ?', ref) : null;
  const r = await run('INSERT INTO users (email, pass_hash, password_set, google_sub, email_verified, role, created_at, ref_code, referred_by, signup_from, web_at, app_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    email, passHash, password ? 1 : 0, googleSub, verified ? 1 : 0, admin ? 'admin' : 'user', now(), newRefCode(), referrer?.id ?? null, from, from === 'web' ? now() : null, from === 'app' ? now() : null);
  const id = Number(r.lastInsertRowid);
  await run('INSERT INTO paper_accounts (user_id, cash, start_cash) VALUES (?,?,?)', id, 100000, 100000);
  await run('INSERT INTO fee_state (user_id, account, high_water, net_contrib) VALUES (?,?,?,?)', id, 'paper', 100000, 100000);
  return id;
}
// Sensitive actions re-check the password. Accounts without one (Google or GitHub sign-in) are not asked
// to type their email address (removed at the owner's request, 2026-12-13); the signed-in session and the
// step-up check still apply.
// ADMIN-OPEN (the owner's choice, 2026-12-22): a signed-in admin is not asked for the password or Google again in
// Admin. Only a real sign-in session counts (never an API key).
export const adminSession = req => req.user?.role === 'admin' && !!req.sessionHash;
export const confirmsAdmin = async (req, body) => adminSession(req) || await confirmsIdentity(req.user, body);
// Async like verifySecret: ALWAYS await both, a promise counts as true.
export const confirmsIdentity = async (u, body) => u.password_set === 0 || await verifySecret(String(body.password || ''), u.pass_hash);

router.post('/register', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  if (!rateLimit('reg:' + req.ip, 10, 3600e3)) return res.status(429).json({ error: 'Too many sign-ups from this address' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
  if (!validPassword(password)) return res.status(400).json({ error: 'Password needs 10+ characters with upper, lower and a digit' });
  if (await one('SELECT id FROM users WHERE email = ?', email)) return res.status(409).json({ error: 'Email already registered' });
  const id = await createUser({ email, password, ref: req.body.ref, ...fromReq(req) }).catch(e => { if (/UNIQUE/i.test(e.message)) return null; throw e; });
  if (!id) return res.status(409).json({ error: 'Email already registered' }); // the same form sent twice
  await audit(id, 'register', fromReq(req), req.ip);
  // EMAIL-01: with the Admin switch on, a code confirms the address before the account can act (admins aside).
  const confirm = confirmOn() && (await one('SELECT role FROM users WHERE id = ?', id)).role !== 'admin';
  if (confirm) { await run('UPDATE users SET email_needed = 1 WHERE id = ?', id); await sendCode({ id, email }).catch(() => {}); } // not sent: the next screen can send it again
  // Without it the account works at once. A welcome email points to the first steps.
  else sendEmail(email, 'Welcome to Brightolio', `Your account is ready, with a $100,000 paper account to practice.\n\nGet started: ${appUrl(req)}/app#/dashboard${betaLine()}\n\nIf you did not sign up, reply to this email and we will remove the account.`).catch(e => console.warn('welcome email', e.message));
  await createSession(res, req, id, false);
  res.json({ user: publicUser(await one('SELECT * FROM users WHERE id = ?', id)) });
});

const knownAddress = async (id, ip) => !!await one("SELECT 1 FROM audit_log WHERE user_id = ? AND ip = ? AND event IN ('login', 'register') LIMIT 1", id, ip)
  && (await one("SELECT COUNT(*) n FROM audit_log WHERE user_id = ? AND ip = ? AND event = 'login_failed' AND at > ?", id, ip, now() - LOCK_MS)).n < MAX_FAILS;
router.post('/login', async (req, res) => {
  if (!rateLimit('login:' + req.ip, 20, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts, try later' });
  let u = await userByEmail(req.body.email);
  // Wrong passwords pause password sign-in only, and not from an address this account has signed in from before,
  // unless the wrong ones came from there too. A stranger's guesses can't keep the owner out (SEC-28).
  if (u && u.locked_until > now() && !await knownAddress(u.id, req.ip)) return res.status(423).json({ error: 'Too many wrong passwords. Wait 15 minutes, or sign in with Google or a passkey.' });
  // Hash against a dummy when the email is unknown so response time does not reveal registered emails.
  const password = String(req.body.password || ''), tried = u;
  let ok = await verifySecret(password, u?.pass_hash || DUMMY_HASH) && !!u;
  // A hash from before SEC-33 is renewed now that the password is known.
  if (ok && needsRehash(u.pass_hash)) await run('UPDATE users SET pass_hash = ? WHERE id = ? AND pass_hash = ?', await hashSecret(password), u.id, u.pass_hash);
  // Checking takes a moment: if the password was changed meanwhile, it has to be the new one.
  for (let i = 0; ok; i++) {
    const cur = await one('SELECT * FROM users WHERE id = ?', u.id), same = cur?.pass_hash === u.pass_hash; u = cur;
    if (same) break;
    ok = !!cur && i < 3 && await verifySecret(password, cur.pass_hash);
  }
  if (!ok) {
    if (tried) {
      // Counted in the database, so guesses sent together all count.
      await run('UPDATE users SET locked_until = CASE WHEN failed_logins + 1 >= ? THEN ? ELSE locked_until END, failed_logins = CASE WHEN failed_logins + 1 >= ? THEN 0 ELSE failed_logins + 1 END WHERE id = ?', MAX_FAILS, now() + LOCK_MS, MAX_FAILS, tried.id);
      await audit(tried.id, 'login_failed', null, req.ip);
    }
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  await run('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?', u.id);
  const { getSetting } = await import('./settings.js');
  if (await getSetting(u.id, 'passkeyOnly')) return res.status(403).json({ error: 'This account signs in with a passkey only. Use "Sign in with a passkey".', passkeyRequired: true });
  await createSession(res, req, u.id, !!u.totp_enabled);
  await audit(u.id, u.totp_enabled ? 'login_password_ok' : 'login', null, req.ip);
  res.json(u.totp_enabled ? { mfaRequired: true } : { user: publicUser(u) });
});

router.post('/mfa', async (req, res) => {
  const u = req.pending;
  if (!u) return res.status(401).json({ error: 'Sign in first' });
  if (!rateLimit('mfa:' + u.id, 6, 5 * 60e3)) return res.status(429).json({ error: 'Too many codes' });
  // A one-time recovery code (src/core/mfa-policy.js) works when the authenticator app is lost.
  const P = await import('./mfa-policy.js');
  const byRecovery = !verifyTotp(u.totp_secret, req.body.code) && await P.useRecoveryCode(u.id, req.body.code);
  if (!byRecovery && !verifyTotp(u.totp_secret, req.body.code)) { await audit(u.id, 'mfa_failed', null, req.ip); return res.status(401).json({ error: 'Invalid code' }); }
  if (byRecovery) await audit(u.id, 'mfa_recovery_used', { left: await P.recoveryCodesLeft(u.id) }, req.ip);
  await run('DELETE FROM sessions WHERE token_hash = ?', req.sessionHash);
  await createSession(res, req, u.id, false);
  await audit(u.id, 'login', { mfa: true }, req.ip);
  res.json({ user: publicUser(u) });
});

// Sign in with a text-message code, for accounts with a verified phone. The owner's phone numbers
// (Admin → Admins) sign in to the owner account even before the number is linked to it.
const phoneCodes = new Map(); // phone -> { userId, hash, exp, tries }
router.post('/phone/start', async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!/^\+\d{10,15}$/.test(phone)) return res.status(400).json({ error: 'Enter your phone number, e.g. 845 555 1234' });
  if (!rateLimit('plogin:' + req.ip, 10, 3600e3) || !rateLimit('plogin:' + phone, 5, 3600e3)) return res.status(429).json({ error: 'Too many codes requested, try later' });
  let u = await one('SELECT id FROM users WHERE phone = ? AND phone_verified = 1', phone);
  if (!u && isAdminPhone(phone)) {
    // The owner's account: the first admin, or an account with an admin address (made admin on its
    // next visit), or a new one the owner adds an email to later.
    const emails = allAdminEmails();
    u = await one("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")
      || (emails.length ? await one(`SELECT id FROM users WHERE email_verified = 1 AND email IN (${emails.map(() => '?').join(',')}) ORDER BY id LIMIT 1`, ...emails) : null)
      || (await all('SELECT id, email, email_verified, google_sub FROM users ORDER BY id LIMIT 500')).find(adminByEmail);
    if (!u) { const id = await createUser({ email: `owner.${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, '')}@phone.invalid`, verified: true, ...fromReq(req) }); await run("UPDATE users SET role = 'admin' WHERE id = ?", id); u = { id }; }
  }
  // Same answer whether or not the number has an account, so the form cannot reveal who signed up.
  let devCode;
  if (u) {
    const code = String(crypto.randomInt(100000, 1000000));
    phoneCodes.set(phone, { userId: u.id, hash: sha256(code), exp: now() + 10 * 60e3, tries: 0 });
    const sent = await sendSms(phone, `Brightolio sign-in code: ${code}`).catch(e => { console.warn('sms', e.message); return {}; });
    if (sent.simulated && process.env.NODE_ENV !== 'production') devCode = code;
  }
  res.json({ ok: true, devCode });
});
router.post('/phone/verify', async (req, res) => {
  const phone = normalizePhone(req.body.phone), p = phoneCodes.get(phone);
  if (!p || p.exp < now()) return res.status(400).json({ error: 'This code expired. Request a new one.' });
  if (++p.tries > 5) { phoneCodes.delete(phone); return res.status(429).json({ error: 'Too many attempts. Request a new code.' }); }
  if (sha256(String(req.body.code || '').trim()) !== p.hash) return res.status(401).json({ error: 'Wrong code' });
  phoneCodes.delete(phone);
  const u = await one('SELECT * FROM users WHERE id = ?', p.userId);
  if (!u) return res.status(400).json({ error: 'Account not found' });
  // The code proved the number belongs to this person: link it if the account has none yet.
  if (!u.phone || u.phone === phone) {
    await run('UPDATE users SET phone = NULL WHERE phone = ? AND id != ? AND phone_verified = 0', phone, u.id);
    await run('UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?', phone, u.id);
  }
  await createSession(res, req, u.id, !!u.totp_enabled);
  await audit(u.id, u.totp_enabled ? 'login_phone_ok' : 'login', { phone: true }, req.ip);
  res.json(u.totp_enabled ? { mfaRequired: true } : { user: publicUser(await one('SELECT * FROM users WHERE id = ?', u.id)) });
});

router.post('/logout', async (req, res) => {
  if (req.sessionHash) await run('DELETE FROM sessions WHERE token_hash = ?', req.sessionHash);
  setCookie(res, '', 0);
  res.json({ ok: true });
});

// The Android app signs in with any method the site has (Google, GitHub, passkeys...) in the phone's
// browser: once signed in there, this hands the app a one-time code (2 minutes) through its own
// link (brightolio://signin), and the app swaps the code for its own session.
router.get('/app-handoff', async (req, res) => {
  if (!req.user) return res.redirect(302, '/app?next=handoff#/login');
  const code = randomToken(24);
  await run('DELETE FROM app_handoffs WHERE expires_at < ?', now());
  await run('INSERT INTO app_handoffs (code_hash, user_id, expires_at) VALUES (?,?,?)', sha256(code), req.user.id, now() + 120e3);
  await audit(req.user.id, 'app_handoff', null, req.ip);
  res.append('Set-Cookie', 'qp_from=; Path=/; Max-Age=0'); // from here on, this browser counts as the website again
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer')
    .set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
  res.type('html').send(handoffPage(code));
});
// Chrome on Android often blocks a page from opening an app without a tap, which left the browser
// "loading" and the app signed out. This page tries once by itself and always offers a button (a tap
// is always allowed). The intent link names the app, and falls back to the website if it isn't there.
function handoffPage(code) {
  const c = encodeURIComponent(code);
  const link = `brightolio://signin?code=${c}`;
  const intent = `intent://signin?code=${c}#Intent;scheme=brightolio;package=com.brightolio.app;S.browser_fallback_url=${encodeURIComponent('https://app.brightolio.com/app')};end`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${link}"><title>Back to the Brightolio app</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070B16;color:#E8ECF6;font:16px/1.5 system-ui,sans-serif;text-align:center}
main{padding:24px;max-width:420px}a.b{display:block;margin:24px 0 12px;padding:16px;border-radius:16px;background:linear-gradient(90deg,#2F6BFF,#13B5D6);color:#fff;font-weight:700;text-decoration:none;font-size:18px}p{color:#9AA4BD}</style></head>
<body><main><h1>You're signed in</h1><p>Tap the button to go back to the Brightolio app.</p>
<a class="b" href="${intent}">Open the Brightolio app</a><p>The button works for 2 minutes. If nothing happens, close this page and sign in again in the app.</p></main></body></html>`;
}
router.post('/app-exchange', async (req, res) => {
  if (!rateLimit('appx:' + req.ip, 20, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts, try later' });
  const h = sha256(String(req.body?.code || ''));
  const row = await one('SELECT * FROM app_handoffs WHERE code_hash = ?', h);
  await run('DELETE FROM app_handoffs WHERE code_hash = ?', h);
  if (!row || row.expires_at < now()) return res.status(401).json({ error: 'That sign-in link expired. Please sign in again.' });
  const u = await one('SELECT * FROM users WHERE id = ?', row.user_id);
  if (!u) return res.status(401).json({ error: 'Account not found' });
  await createSession(res, req, u.id, false);
  await audit(u.id, 'login', { via: 'android' }, req.ip);
  res.json({ token: res.locals.sessionToken, user: publicUser(u) });
});

// In-app notices shown as a banner to a signed-in user (never sent by email or text): a notice saved
// for this user.
async function noticesFor(u) {
  const out = [];
  const { getSetting } = await import('./settings.js');
  const n = await getSetting(u.id, 'notice').catch(() => null);
  if (n?.text) out.push({ id: 'notice', text: String(n.text).slice(0, 300), at: n.at || null });
  return out;
}
router.get('/me', async (req, res) => res.json({ user: req.user ? { ...publicUser(req.user), ...(mustConfirm(req.user) && !(await stillMust(req.user)) ? { confirmEmail: false, emailVerified: true } : {}), addons: await (await import('../billing/addons.js')).addonsFor(req.user.id), notices: await noticesFor(req.user), trialNotice: (await import('../billing/trial-notice.js')).trialNotice(req.user), trialEmails: (await (await import('./settings.js')).getSetting(req.user.id, 'trialEmails', false)) === true, mfa: await (await import('./mfa-policy.js')).mfaStatus(req.user) } : null, mfaPending: !!req.pending }));
router.delete('/notice', requireUser, async (req, res) => {
  const { setSetting } = await import('./settings.js');
  await setSetting(req.user.id, 'notice', null);
  res.json({ ok: true });
});

router.post('/totp/setup', requireUser, async (req, res) => {
  // Setting it up again would switch it off without the password (SEC-28): turn it off first, which asks for it.
  if (req.user.totp_enabled) return res.status(409).json({ error: 'Two-factor sign-in is already on. Turn it off first to set up a new device.' });
  const secret = newTotpSecret();
  await run('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?', secret, req.user.id);
  const uri = `otpauth://totp/Brightolio:${encodeURIComponent(req.user.email)}?secret=${secret}&issuer=Brightolio`;
  res.json({ secret, uri });
});
router.post('/totp/enable', requireUser, async (req, res) => {
  if (!verifyTotp(req.user.totp_secret, req.body.code)) return res.status(400).json({ error: 'Code does not match' });
  await run('UPDATE users SET totp_enabled = 1 WHERE id = ?', req.user.id);
  await audit(req.user.id, 'totp_enabled', null, req.ip);
  // Ten one-time recovery codes, shown once, when the member has none yet.
  const recoveryCodes = await (await import('./mfa-policy.js')).ensureRecoveryCodes(req.user.id);
  res.json({ ok: true, ...(recoveryCodes ? { recoveryCodes } : {}) });
});
router.post('/totp/disable', requireUser, async (req, res) => {
  if (!await confirmsIdentity(req.user, req.body)) return res.status(401).json({ error: req.user.password_set === 0 ? 'Type your email address to confirm' : 'Wrong password' });
  await run('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?', req.user.id);
  await audit(req.user.id, 'totp_disabled', null, req.ip);
  res.json({ ok: true });
});

router.post('/password', requireUser, async (req, res) => {
  // Google-only accounts have no current password to check; they are adding their first one.
  if (req.user.password_set !== 0 && !await verifySecret(String(req.body.current || ''), req.user.pass_hash)) return res.status(401).json({ error: 'Wrong current password' });
  if (!validPassword(req.body.next)) return res.status(400).json({ error: 'Password needs 10+ characters with upper, lower and a digit' });
  await run('UPDATE users SET pass_hash = ?, password_set = 1 WHERE id = ?', await hashSecret(req.body.next), req.user.id);
  await run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', req.user.id, req.sessionHash);
  await audit(req.user.id, 'password_changed', null, req.ip);
  res.json({ ok: true });
});

router.get('/sessions', requireUser, async (req, res) => {
  res.json((await all('SELECT token_hash, ip, ua, created_at, expires_at FROM sessions WHERE user_id = ? AND mfa_pending = 0 AND expires_at > ? ORDER BY created_at DESC', req.user.id, now()))
    .map(s => ({ id: s.token_hash.slice(0, 16), current: s.token_hash === req.sessionHash, ip: s.ip, ua: s.ua, createdAt: s.created_at })));
});
// Sign out on every device, this one included. Scheduled orders, alerts and automations keep running:
// they run on the server and never depend on a signed-in browser (owner, 2026-12-09).
router.post('/sessions/signout-all', requireUser, async (req, res) => {
  const n = (await run('DELETE FROM sessions WHERE user_id = ?', req.user.id)).changes;
  await audit(req.user.id, 'signout_all', { sessions: n }, req.ip);
  setCookie(res, '', 0);
  res.json({ ok: true, sessions: n });
});
router.delete('/sessions/:id', requireUser, async (req, res) => {
  await run("DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ?", req.user.id, req.params.id);
  res.json({ ok: true });
});
router.get('/audit', requireUser, async (req, res) => {
  res.json(await all('SELECT event, detail, ip, at FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user.id));
});

// Links in emails point at PUBLIC_URL; without it, at the address the request came in on (never localhost on a real host).
const appUrl = req => (process.env.PUBLIC_URL || (req ? `${req.protocol}://${req.get('host')}` : 'http://localhost:3000')).replace(/\/$/, '');
// Finds an account by email the way people type it: any case, and for Gmail with or without dots or +tags.
export async function userByEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  const exact = await one('SELECT * FROM users WHERE email = ?', e);
  if (exact || !/@(gmail|googlemail)\.com$/.test(e)) return exact;
  const want = canonicalEmail(e);
  for (const u of await all("SELECT * FROM users WHERE email LIKE '%@gmail.com' OR email LIKE '%@googlemail.com'")) if (canonicalEmail(u.email) === want) return u;
  return null;
}

// Confirming the address at sign-up is a code (src/core/email-confirm.js, the owner's switch). /verify stays only so a
// link sent before 2026-12-13 still opens.
router.use('/confirm-email', confirmRouter({ rateLimit }));
router.post('/verify', async (req, res) => {
  const u = await one('SELECT id FROM users WHERE verify_hash = ?', sha256(String(req.body.token || '')));
  if (!u) return res.status(400).json({ error: 'This link is invalid or was already used' });
  await run('UPDATE users SET email_verified = 1, verify_hash = NULL WHERE id = ?', u.id);
  await audit(u.id, 'email_verified', null, req.ip);
  res.json({ ok: true });
});

// Always answers the same way so the form cannot be used to discover registered emails.
// Always answers the same way, so the form cannot reveal who has an account. By email: a link
// valid for an hour. By phone (an account's verified number): a 6-digit code valid for 15 minutes.
router.post('/forgot', async (req, res) => {
  if (!rateLimit('forgot:' + req.ip, 5, 3600e3)) return res.status(429).json({ error: 'Too many requests, try later' });
  if (req.body.phone) {
    const phone = normalizePhone(req.body.phone);
    if (!/^\+\d{10,15}$/.test(phone)) return res.status(400).json({ error: 'Enter your phone number, e.g. 845 555 1234' });
    if (!smsEnabled()) return res.json({ ok: true, unavailable: true });
    const u = await one('SELECT id FROM users WHERE phone = ? AND phone_verified = 1', phone);
    let devCode;
    if (u && rateLimit('forgotsms:' + phone, 3, 3600e3)) {
      const code = String(crypto.randomInt(100000, 1000000));
      await run('UPDATE users SET reset_hash = ?, reset_expires = ?, reset_to = NULL WHERE id = ?', sha256('sms:' + code), now() + 15 * 60e3, u.id);
      const sent = await sendSms(phone, `Brightolio password reset code: ${code} (valid 15 minutes)`).catch(e => { console.warn('reset sms', e.message); return {}; });
      if (sent.simulated && process.env.NODE_ENV !== 'production') devCode = code;
      await audit(u.id, 'password_reset_requested', { by: 'sms' }, req.ip);
    }
    return res.json({ ok: true, devCode });
  }
  // Without an email service nothing could arrive: say so (the same for every address).
  if (!emailEnabled()) { console.warn('Password reset requested but RESEND_API_KEY is not set'); return res.json({ ok: true, unavailable: true }); }
  const u = await userByEmail(req.body.email);
  if (u) {
    const token = randomToken();
    await run('UPDATE users SET reset_hash = ?, reset_expires = ?, reset_to = ? WHERE id = ?', sha256(token), now() + 3600e3, u.email, u.id);
    await sendEmail(u.email, 'Reset your Brightolio password',
      `Someone asked to reset your password.\n\nThe link works for one hour.\n\nChoose a new password: ${appUrl(req)}/app#/reset?token=${token}\n\nIf this was not you, ignore this message.`, { kind: 'code', userId: u.id })
      .catch(e => { console.warn('reset email', e.message); noteEmailError(e.message); });
    await audit(u.id, 'password_reset_requested', null, req.ip);
  }
  res.json({ ok: true });
});
router.post('/reset', async (req, res) => {
  // A link token, or a texted code together with the phone number it was sent to.
  let u;
  if (req.body.phone) {
    if (!rateLimit('resetcode:' + req.ip, 10, 15 * 60e3) || !rateLimit('resetphone:' + normalizePhone(req.body.phone), 5, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts, try later' });
    u = await one('SELECT * FROM users WHERE phone = ? AND phone_verified = 1 AND reset_hash = ? AND reset_expires > ?', normalizePhone(req.body.phone), sha256('sms:' + String(req.body.code || '').trim()), now());
    if (!u) return res.status(400).json({ error: 'Wrong or expired code' });
  } else {
    if (!rateLimit('resetlink:' + req.ip, 20, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts, try later' });
    // A texted code is stored as "sms:<code>" and only counts together with its phone number, above.
    const token = String(req.body.token || '');
    u = token.startsWith('sms:') ? null : await one('SELECT * FROM users WHERE reset_hash = ? AND reset_expires > ?', sha256(token), now());
    // SEC-31: a link works only while the account still has the address it was sent to.
    if (!u || (u.reset_to && u.reset_to !== u.email)) return res.status(400).json({ error: 'This link is invalid or expired' });
  }
  if (!validPassword(req.body.password)) return res.status(400).json({ error: 'Password needs 10+ characters with upper, lower and a digit' });
  const done = await run('UPDATE users SET pass_hash = ?, password_set = 1, reset_hash = NULL, reset_expires = NULL, reset_to = NULL, failed_logins = 0, locked_until = 0, email_verified = CASE WHEN email = ? THEN 1 ELSE email_verified END WHERE id = ? AND reset_hash = ?', await hashSecret(req.body.password), req.body.phone ? null : u.reset_to, u.id, u.reset_hash); // a text proves the phone, never the email (SEC-28); a link proves only the address it went to (SEC-31)
  if (!done.changes) return res.status(400).json({ error: 'This link is invalid or expired' }); // used a moment ago
  await run('DELETE FROM sessions WHERE user_id = ?', u.id);
  await audit(u.id, 'password_reset', null, req.ip);
  res.json({ ok: true });
});

// Privacy: download everything stored about the account, or delete it.
router.get('/export', requireUser, async (req, res) => {
  const id = req.user.id, t = sql => all(sql, id);
  const data = {
    profile: { ...publicUser(req.user), hide: undefined },
    strategies: await t('SELECT * FROM strategies WHERE user_id = ?'),
    fills: await t('SELECT * FROM fills WHERE user_id = ?'),
    positions: await t('SELECT * FROM positions WHERE user_id = ?'),
    scheduled: await t('SELECT * FROM scheduled_orders WHERE user_id = ?'),
    alerts: await t('SELECT * FROM alerts WHERE user_id = ?'),
    webhooks: await t('SELECT id, name, accounts, size_mode, size, max_position, max_trades_day, symbols, enabled, created_at FROM signal_hooks WHERE user_id = ?'),
    signals: await t('SELECT * FROM signals WHERE user_id = ?'),
    libraryStrategies: await t('SELECT id, name, template_id, spec, account, allocation, cash_buffer, mode, stop_pct, created_at FROM user_strategies WHERE user_id = ?'),
    ledger: await t('SELECT * FROM ledger WHERE user_id = ?'),
    securityLog: await t('SELECT event, ip, at FROM audit_log WHERE user_id = ?'),
  };
  res.attachment('brightolio-export.json').json(data);
});
// Everything of one user, in one transaction (also used by Admin → Users → Delete).
export const KEEP_ON_DELETE = ['audit_log', 'exec_audit']; // security log and the hash-chained order log
export async function deleteUserData(userId) {
  await import('../wealth/akoya.js').then(m => m.revokeAll(userId)).catch(() => {}); // AKO-01: linked firms stop sharing
  await import('../billing/play.js').then(m => m.stopFor(userId)).catch(() => {}); // OWN-23: Google Play stops charging
  await import('../ext/snaptrade.js').then(m => m.forget(userId)).catch(() => {}); // SNAP-01: the member is deleted at SnapTrade too
  // Every table that holds a user_id, found at run time so new features are never left behind
  // (hosted libSQL does not always enforce ON DELETE CASCADE). The security audit log and the
  // order audit chain are kept, as records the law can require.
  const names = (await all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).map(r => r.name);
  const cols = {}, fks = {};
  for (const n of names) { cols[n] = (await all(`PRAGMA table_info(${n})`)).map(c => c.name); fks[n] = await all(`PRAGMA foreign_key_list(${n})`); }
  const owned = names.filter(n => n !== 'users' && !KEEP_ON_DELETE.includes(n) && cols[n].includes('user_id'));
  // Rows that belong to the user through a parent row (a channel's signals, a fill's tax lot...),
  // deepest first; then the user's own rows, tables that point at other ones first.
  const childSql = [];
  const walk = (parent, where, depth) => {
    if (depth > 3) return;
    for (const n of names) for (const f of fks[n]) {
      if (f.table !== parent || KEEP_ON_DELETE.includes(n) || n === 'users') continue;
      const sub = `${f.from} IN (SELECT ${f.to || 'id'} FROM ${parent} WHERE ${where})`;
      walk(n, sub, depth + 1);
      childSql.push(`DELETE FROM ${n} WHERE ${sub}`);
    }
  };
  for (const n of owned) walk(n, 'user_id = ?', 0);
  const refs = n => fks[n].filter(f => owned.includes(f.table) && f.table !== n).length;
  const order = [...owned].sort((x, y) => refs(y) - refs(x));
  await tx(async ({ run }) => {
    for (const q of childSql) await run(q, userId);
    for (const t of order) await run(`DELETE FROM ${t} WHERE user_id = ?`, userId);
    await run('DELETE FROM email_blocked WHERE email = (SELECT email FROM users WHERE id = ?)', userId); // MAIL-01
    await run('DELETE FROM users WHERE id = ?', userId);
  });
  const tables = owned;
  return { tables: tables.length };
}
router.post('/delete', requireUser, async (req, res) => {
  if (!await confirmsIdentity(req.user, req.body)) return res.status(401).json({ error: req.user.password_set === 0 ? 'Type your email address to confirm' : 'Wrong password' });
  await audit(null, 'account_deleted', { id: req.user.id }, req.ip);
  await deleteUserData(req.user.id);
  setCookie(res, '', 0);
  res.json({ ok: true });
});
