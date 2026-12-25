// "Continue with Google": OpenID Connect authorization-code flow for sign-in and sign-up.
// Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET; the redirect URI is <each app address>/auth/google/callback.
import express from 'express';
import crypto from 'node:crypto';
import { one, run, now, audit } from './db.js';
import { hashSecret, randomToken, safeEqual, hmac } from './crypto.js';
import { fromReq } from './signupfrom.js';
import { createSession, createUser, rateLimit, sessionMiddleware } from './auth.js';

export const googleEnabled = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const AUTH_URL = () => process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
import { ownBase, publicUrl as appUrl } from './origin.js';
// Finishes on the address the user is on when it is one of ours (each one is listed in Google's
// "Authorized redirect URIs"), otherwise on PUBLIC_URL.
const redirectUri = req => (ownBase(req) || appUrl()) + '/auth/google/callback';
const STATE_COOKIE = 'qp_gstate';
// A sign-in may take up to an hour at Google (choosing an account, 2-step verification).
const STATE_MS = 60 * 60e3;

// The state is signed by the server (no server memory), so a restart or a deploy while the user is
// at Google does not break the sign-in. It is also kept in a cookie on this browser, so a callback
// started in someone else's browser (login CSRF) is rejected.
// `extra.a` marks an admin re-confirm for that user id (Admin → Keys), `extra.w` the page to go back to.
export function makeState(ref, t = now(), extra = {}) {
  const body = Buffer.from(JSON.stringify({ n: crypto.randomBytes(16).toString('base64url'), r: ref || null, t, ...(extra.a ? { a: extra.a, w: extra.w || null } : {}) })).toString('base64url');
  return `${body}.${hmac('gstate:' + body)}`;
}
export function readState(state, t = now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig || !safeEqual(sig, hmac('gstate:' + body))) return null;
  let d; try { d = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (!(t - d.t < STATE_MS) || d.t > t + 60e3) return null;
  return { nonce: d.n, ref: d.r, at: d.t, reauth: d.a || null, back: d.w || null };
}
function stateCookie(res, value, ms) {
  res.append('Set-Cookie', `${STATE_COOKIE}=${value}; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ms / 1000)}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}
const cookie = (req, name) => (req.headers.cookie || '').split(';').map(c => c.trim().split('=')).find(([k]) => k === name)?.[1] || '';
const fail = (res, msg) => res.redirect('/app#/login?error=' + encodeURIComponent(msg));

// Google's id_token comes straight from Google's token endpoint over TLS, authenticated with our
// client secret, so its claims can be read without checking the signature (Google's OIDC guide).
function claims(idToken, nonce) {
  let c;
  try { c = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString()); } catch { throw new Error('Google sent an unreadable sign-in token.'); }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss)) throw new Error('Sign-in token was not issued by Google.');
  if (c.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error('Sign-in token is for a different app.');
  if (!(c.exp * 1000 > now())) throw new Error('Google sign-in expired. Please try again.');
  if (!c.nonce || !safeEqual(c.nonce, nonce)) throw new Error('Google sign-in could not be verified. Please try again.');
  if (!c.sub || !c.email) throw new Error('Google did not share an email address.');
  if (c.email_verified !== true && c.email_verified !== 'true') throw new Error('Verify your Google email address first.');
  return { sub: String(c.sub), email: String(c.email).trim().toLowerCase(), authTime: Number(c.auth_time) || null };
}

// Finds the account for this Google identity, links it to an existing account with the same
// email, or creates a new one. Returns { user, created }.
async function accountFor({ sub, email }, ref, ip, from) {
  let u = await one('SELECT * FROM users WHERE google_sub = ?', sub);
  if (u) return { user: u, created: false };
  u = await one('SELECT * FROM users WHERE email = ?', email);
  if (u) {
    // Someone could have registered this email with a password before its owner arrived. Google has
    // now proven ownership, so an unconfirmed account's password and sessions are discarded.
    if (!u.email_verified) {
      await run('UPDATE users SET pass_hash = ?, password_set = 0 WHERE id = ?', hashSecret(randomToken()), u.id);
      await run('DELETE FROM sessions WHERE user_id = ?', u.id);
    }
    await run('UPDATE users SET google_sub = ?, email_verified = 1, verify_hash = NULL WHERE id = ?', sub, u.id);
    await audit(u.id, 'google_linked', null, ip);
    return { user: await one('SELECT * FROM users WHERE id = ?', u.id), created: false };
  }
  const id = await createUser({ email, ref, googleSub: sub, verified: true });
  await audit(id, 'register', { google: true, ...from }, ip);
  return { user: await one('SELECT * FROM users WHERE id = ?', id), created: true };
}

export const router = express.Router();

router.get('/', (req, res) => {
  if (!googleEnabled()) return fail(res, 'Google sign-in is not set up yet. Use your email instead.');
  if (!rateLimit('google:' + req.ip, 30, 15 * 60e3)) return fail(res, 'Too many attempts, try again in a few minutes.');
  // An address that is not ours starts again on PUBLIC_URL, where Google sends the user back.
  if (!ownBase(req) && process.env.PUBLIC_URL && req.get('host') !== new URL(appUrl()).host) return res.redirect(appUrl() + req.originalUrl);
  const ref = /^[a-z0-9]{6,12}$/.test(String(req.query.ref || '')) ? String(req.query.ref) : null;
  const state = makeState(ref), nonce = readState(state).nonce;
  stateCookie(res, state, STATE_MS);
  const p = new URLSearchParams({ response_type: 'code', client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(req), scope: 'openid email profile', state, nonce, prompt: 'select_account' });
  res.redirect(`${AUTH_URL()}?${p}`);
});

// Admin re-confirm with Google (Admin → Keys, Database, Hosting) for an admin whose account is linked
// to Google: a fresh Google sign-in to the same Google account (prompt=login, max_age=0) opens the
// server settings for this session, the same 15 minutes as the password. It never signs anyone in.
const ADMIN_PAGE = /^#\/admin(-[a-z]+)?$/;
const backTo = (w, q = '') => '/app' + (ADMIN_PAGE.test(String(w || '')) ? w : '#/admin-keys') + q;
router.get('/reauth', sessionMiddleware, (req, res) => {
  const w = String(req.query.to || '');
  if (!req.user) return fail(res, 'Sign in first.');
  if (req.user.role !== 'admin') return res.redirect('/app#/dashboard');
  if (!googleEnabled() || !req.user.google_sub) return res.redirect(backTo(w, '?unlock=' + encodeURIComponent('This account is not linked to Google.')));
  if (!rateLimit('greauth:' + req.user.id, 8, 15 * 60e3)) return res.redirect(backTo(w, '?unlock=' + encodeURIComponent('Too many attempts, try again in a few minutes.')));
  const state = makeState(null, now(), { a: req.user.id, w: ADMIN_PAGE.test(w) ? w : null }), nonce = readState(state).nonce;
  stateCookie(res, state, STATE_MS);
  const p = new URLSearchParams({ response_type: 'code', client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(req), scope: 'openid email', state, nonce, prompt: 'login', max_age: '0', login_hint: req.user.email });
  res.redirect(`${AUTH_URL()}?${p}`);
});
async function finishReauth(req, res, saved, idToken) {
  const back = q => res.redirect(backTo(saved.back, '?unlock=' + encodeURIComponent(q)));
  if (!req.user || req.user.id !== saved.reauth || !req.sessionHash) return back('Sign in again, then confirm with Google.');
  const c = claims(idToken, saved.nonce);
  if (!req.user.google_sub || c.sub !== req.user.google_sub) { await audit(req.user.id, 'admin_server_unlock_failed', { google: true }, req.ip); return back('That Google account is not the one linked to this sign-in.'); }
  if (!c.authTime || now() - c.authTime * 1000 > 10 * 60e3) return back('Google did not ask you to sign in again. Please try once more.');
  // SEC-27: the way back in for an admin who forgot a security answer.
  if (req.user.role === 'admin') await (await import('../admin/adminquestions.js')).passQuestions(req, 'google');
  const { googleConfirmed } = await import('../admin/server-admin.js');
  const r = await googleConfirmed(req);
  return back(r === 'code' ? 'code' : 'ok');
}

router.get('/callback', sessionMiddleware, async (req, res) => {
  const state = String(req.query.state || ''), saved = readState(state);
  stateCookie(res, '', 0);
  // This address opened again in a browser that is already signed in: Chrome's "Desktop site" on a
  // phone reloads the page's first address (this one, from before the move to /app), and so do Back
  // and a restored tab. The sign-in already happened, so it goes to the app, never back to Google.
  if (!safeEqual(cookie(req, STATE_COOKIE), state) && (req.user || req.pending)) return res.redirect(req.user ? '/app#/dashboard' : '/app#/mfa');
  if (req.query.error) return fail(res, req.query.error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed. Please try again.');
  // A sign-in that ran out (or lost its cookie) starts again by itself once; Google remembers the
  // account, so this is one quick hop instead of an error.
  if (!saved || !safeEqual(cookie(req, STATE_COOKIE), state)) {
    if (cookie(req, 'qp_gretry') !== '1') { res.append('Set-Cookie', `qp_gretry=1; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=120${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`); return res.redirect('/auth/google'); }
    return fail(res, 'Google sign-in could not be completed. Please try again.');
  }
  try {
    const r = await fetch(TOKEN_URL(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: String(req.query.code || ''), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(req) }),
      signal: AbortSignal.timeout(15000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.id_token) throw new Error('Google did not accept the sign-in. Please try again.');
    if (saved.reauth) { res.append('Set-Cookie', 'qp_gretry=; Path=/auth/google; Max-Age=0'); return await finishReauth(req, res, saved, d.id_token); }
    const { user, created } = await accountFor(claims(d.id_token, saved.nonce), saved.ref, req.ip, fromReq(req));
    await createSession(res, req, user.id, !!user.totp_enabled);
    res.append('Set-Cookie', 'qp_gretry=; Path=/auth/google; Max-Age=0');
    await audit(user.id, user.totp_enabled ? 'login_google_ok' : 'login', { google: true }, req.ip);
    res.redirect(user.totp_enabled ? '/app#/mfa' : created ? '/app#/dashboard?welcome=1' : '/app#/dashboard');
  } catch (e) { saved.reauth ? res.redirect(backTo(saved.back, '?unlock=' + encodeURIComponent(e.message))) : fail(res, e.message); }
});

// Native "Continue with Google" in the Android app (Credential Manager), with no browser:
//   GET  /api/auth/google-app/nonce  → a nonce signed by this server (10 minutes)
//   POST /api/auth/google-app        { idToken, nonce } → the app's own session, like a sign-in
// The token comes from the phone, not from Google's token endpoint, so Google checks it here
// (tokeninfo: signature and expiry), then the same rules as the web flow apply (claims()).
const TOKENINFO_URL = () => process.env.GOOGLE_TOKENINFO_URL || 'https://oauth2.googleapis.com/tokeninfo';
export const appRouter = express.Router();
appRouter.get('/nonce', (req, res) => {
  if (!googleEnabled()) return res.status(503).json({ error: 'Google sign-in is not set up yet. Use your email instead.' });
  res.set('Cache-Control', 'no-store').json({ nonce: makeState(null), clientId: process.env.GOOGLE_CLIENT_ID });
});
appRouter.post('/', async (req, res) => {
  if (!googleEnabled()) return res.status(503).json({ error: 'Google sign-in is not set up yet. Use your email instead.' });
  if (!rateLimit('google:' + req.ip, 30, 15 * 60e3)) return res.status(429).json({ error: 'Too many attempts, try again in a few minutes.' });
  const nonce = String(req.body?.nonce || ''), idToken = String(req.body?.idToken || '');
  const st = readState(nonce);
  if (!st || now() - st.at > 10 * 60e3) return res.status(400).json({ error: 'Google sign-in expired. Please try again.' });
  try {
    const r = await fetch(`${TOKENINFO_URL()}?id_token=${encodeURIComponent(idToken)}`, { signal: AbortSignal.timeout(10e3) });
    if (!r.ok) throw new Error('Google did not accept the sign-in. Please try again.');
    // The nonce inside the token is the signed one the app asked for.
    const { user, created } = await accountFor(claims(idToken, nonce), null, req.ip, fromReq(req));
    if (user.locked_until > now()) return res.status(423).json({ error: 'Account temporarily locked after failed attempts' });
    await createSession(res, req, user.id, !!user.totp_enabled);
    await audit(user.id, user.totp_enabled ? 'login_google_ok' : 'login', { google: true, via: 'android', created }, req.ip);
    res.json(user.totp_enabled ? { mfaRequired: true, token: res.locals.sessionToken } : { token: res.locals.sessionToken, user: { id: user.id, email: user.email }, created });
  } catch (e) {
    res.status(401).json({ error: e.message || 'Google sign-in failed. Please try again.' });
  }
});
