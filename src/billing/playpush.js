// OWN-23: Google Play's real-time developer notifications, sent by Google Cloud Pub/Sub to POST /webhooks/google-play.
// Pub/Sub signs each push with an OIDC token (Authorization: Bearer …). It is taken only when Google signed it, it is made for
// this address, it is in date, and it belongs to our own service account: anyone can point a Pub/Sub push of their own at this
// address and get a real Google signature on it, so the account is what counts. That is the account in PLAY_SERVICE_ACCOUNT_KEY.
// The message only says which purchase to look at. What it means is always read from Google (play.js), so a replay changes nothing.
import crypto from 'node:crypto';
import { now } from '../core/db.js';
import { siteSet } from '../admin/site.js';
import { publicUrl } from '../core/origin.js';
import { account, lookNow, PACKAGE } from './play.js';

export const PATH = '/webhooks/google-play', pushUrl = () => publicUrl().replace(/\/$/, '') + PATH;
const CERTS = () => process.env.GOOGLE_CERTS_URL || 'https://www.googleapis.com/oauth2/v3/certs', SKEW = 60;
let certs = { at: 0, until: 0, keys: new Map() }, loading = null;
async function load() {
  const r = await fetch(CERTS(), { redirect: 'error', signal: AbortSignal.timeout(8e3) }), d = await r.json().catch(() => null); if (!r.ok || !Array.isArray(d?.keys)) throw Object.assign(new Error('Google certificates did not load'), { down: true });
  const age = +/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600; certs = { at: now(), until: now() + Math.min(age, 86400) * 1000, keys: new Map(d.keys.filter(k => k.kty === 'RSA' && k.kid).map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])) };
}
// Google changes its keys now and then: an unknown one is looked up again, at most once a minute.
async function keyOf(kid) {
  if (now() >= certs.until || (!certs.keys.has(kid) && now() - certs.at > 60e3)) await (loading ||= load().finally(() => { loading = null; }));
  return certs.keys.get(kid) || null;
}
/** Is this really Google, for us? Returns { ok } or { ok: false, why }; throws { down } when Google's keys can't be read. */
export async function checkToken(header, { aud = pushUrl(), email = account()?.email, t = now() } = {}) {
  const no = why => ({ ok: false, why }), m = /^Bearer ([\w-]{4,2000})\.([\w-]{4,4000})\.([\w-]{20,2000})$/.exec(String(header || '')); if (!m) return no('no token'); if (!email) return no('no service account saved');
  let h, p; try { h = JSON.parse(Buffer.from(m[1], 'base64url')); p = JSON.parse(Buffer.from(m[2], 'base64url')); } catch { return no('unreadable token'); }
  if (h?.alg !== 'RS256' || typeof h.kid !== 'string') return no('wrong signature type');
  const key = await keyOf(h.kid); if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${m[1]}.${m[2]}`), key, Buffer.from(m[3], 'base64url'))) return no('not signed by Google');
  const s = t / 1000; if (!['https://accounts.google.com', 'accounts.google.com'].includes(p?.iss)) return no('wrong issuer'); if (p.aud !== aud) return no('made for another address');
  if (!(p.exp > s - SKEW) || !(p.iat < s + SKEW)) return no('out of date'); return p.email_verified === true && p.email === email ? { ok: true } : no('another service account');
}
/** What a push is about: { token } a purchase, { test } Play Console's test button, or {} for nothing to do. */
export function readPush(body) {
  try {
    const d = JSON.parse(Buffer.from(String(JSON.parse(body.toString('utf8')).message.data), 'base64').toString('utf8')); if (d.packageName !== PACKAGE) return {}; if (d.testNotification) return { test: true };
    const token = d.subscriptionNotification?.purchaseToken || d.voidedPurchaseNotification?.purchaseToken; return typeof token === 'string' && /^[\w.~:-]{20,2000}$/.test(token) ? { token } : {};
  } catch { return {}; }
}
let seen = null; // the last accepted push, for Admin
export const lastPush = () => seen;
export async function playPush(req, res) {
  let c; try { c = await checkToken(req.headers.authorization); } catch { return res.status(503).end(); } // Pub/Sub sends it again
  if (!c.ok) { console.warn('google play push refused:', c.why); return res.status(401).end(); }
  const p = readPush(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)); seen = { at: now(), test: !!p.test }; if (p.test || p.token) await siteSet('playPush', seen).catch(() => {}); // for "Check Google Play": kept over a restart, whichever process took it
  if (p.token) { const known = await lookNow(p.token).catch(() => null); if (known === null) return res.status(503).end(); } if (p.test) console.log('google play push: the test notification arrived');
  res.status(204).end();
}
export const _resetPush = () => { certs = { at: 0, until: 0, keys: new Map() }; seen = null; };
