// Password hashing (scrypt), AES-256-GCM for broker keys at rest, TOTP (RFC 6238).
import crypto from 'node:crypto';

// Passwords, PINs and codes: scrypt at OWASP's minimum (N=2^15, r=8, p=3; SEC-33), off the main thread, so a sign-in
// never holds up the other requests. Stored as scrypt$N,r,p$salt$key. Hashes from before SEC-33 (scrypt$salt$key, p=1)
// still work and are renewed at the next password sign-in.
// Both functions are async: ALWAYS await them, because a promise counts as true (test/password-hash.test.js checks).
const COST = { N: 1 << 15, r: 8, p: 3 }, MEM = 64 * 1024 * 1024;
const TAG = `${COST.N},${COST.r},${COST.p}`;
const scrypt = (secret, salt, { N, r, p }) => new Promise((ok, no) => crypto.scrypt(String(secret), salt, 32, { N, r, p, maxmem: MEM }, (e, k) => (e ? no(e) : ok(k))));

export async function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${TAG}$${salt.toString('base64')}$${(await scrypt(secret, salt, COST)).toString('base64')}`;
}
export async function verifySecret(secret, stored) {
  if (!stored) return false;
  const x = String(stored).split('$'), old = x.length === 3;
  const [N, r, p] = old ? [COST.N, COST.r, 1] : String(x[1]).split(',').map(Number), [s, k] = x.slice(-2);
  if (x[0] !== 'scrypt' || x.length < 3 || !(N && r && p)) { await scrypt(secret, 'no-password', COST); return false; }
  const key = await scrypt(secret, Buffer.from(s, 'base64'), { N, r, p }), want = Buffer.from(k, 'base64');
  // The rest of today's work, so an old hash doesn't answer faster than an unknown address does.
  if (p < COST.p) await scrypt(secret, 'same-time', { ...COST, p: COST.p - p });
  return want.length === key.length && crypto.timingSafeEqual(key, want);
}
export const needsRehash = stored => /^scrypt\$/.test(stored || '') && String(stored).split('$')[1] !== TAG;
// For accounts without a password (Google, GitHub, phone): random bytes in place of a hash, so no password fits.
export const noPassword = () => `scrypt$${TAG}$${crypto.randomBytes(16).toString('base64')}$${crypto.randomBytes(32).toString('base64')}`;

// ENCRYPTION_KEY: 64 hex chars, or any random string of 32+ characters (hashed to 256 bits).
function masterKey() {
  const k = process.env.ENCRYPTION_KEY || '';
  if (/^[0-9a-f]{64}$/i.test(k)) return Buffer.from(k, 'hex');
  if (k.length >= 32) return crypto.createHash('sha256').update(k).digest();
  if (process.env.NODE_ENV === 'production') throw new Error('ENCRYPTION_KEY must be set (32+ random characters) in production');
  return crypto.createHash('sha256').update('dev-only-insecure-key').digest();
}
export function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', masterKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}
export function decrypt(blob) {
  const [iv, tag, data] = blob.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', masterKey(), iv, { authTagLength: 16 }); // never a shortened tag
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
}

// The same, but a value that cannot be read (damaged, or saved under another ENCRYPTION_KEY) gives
// null instead of an error, so one bad row never breaks a page; the caller asks to reconnect.
export function tryDecrypt(blob, what = 'value') {
  if (!blob) return null;
  try { return decrypt(blob); } catch { console.warn(`An encrypted ${what} cannot be read (damaged, or ENCRYPTION_KEY changed)`); return null; }
}

// Constant-time string comparison for secrets.
export function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// Short keyed signature for values that pass through a third party (the phone line's call steps).
export const hmac = data => crypto.createHmac('sha256', masterKey()).update('qp:' + data).digest('base64url').slice(0, 32);
// The name shown for a user on public pages (marketplace, channels): a stable nickname that reveals
// nothing about who they are.
export const publicName = id => 'Trader ' + crypto.createHmac('sha256', masterKey()).update('public-name:' + id).digest('hex').slice(0, 6).toUpperCase();
export const randomToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function base32Decode(str) {
  let bits = 0, val = 0; const out = [];
  for (const ch of str.replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(ch); if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));
export function totp(secret, t = Date.now(), step = 30) {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t / 1000 / step)));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(ctr).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export function verifyTotp(secret, code, t = Date.now()) {
  if (!secret || !/^\d{6}$/.test(String(code))) return false;
  return [-1, 0, 1].some(w => crypto.timingSafeEqual(Buffer.from(totp(secret, t + w * 30000)), Buffer.from(String(code))));
}
