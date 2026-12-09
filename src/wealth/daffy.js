// Daffy (https://docs.daffy.org), the donor-advised fund, with the owner's own API key from Admin → Keys.
// Base https://public.daffy.org/v1, the key in the X-Api-Key header. What this reads: the profile (/users/me), the
// fund balance (/users/me/balance), donations (/donations), contributions (/contributions, only those of this key),
// gifts (/gifts) and charities (/non_profits?query=, /non_profits/:ein). The one thing that moves money, a donation
// (POST /donations, at least $10), runs only with the Admin switch "Giving through Daffy from the site" on (off by
// default), the Admin unlock, and an explicit confirm; it is never called by a test or an AI.
// The key goes only to public.daffy.org; it is never logged, returned or put in an error message.
import { secret, storedNames } from '../core/keystore.js';
import { isSecret } from '../core/keys-catalog.js';
import crypto from 'node:crypto';

export const BASE = 'https://public.daffy.org/v1';
export const MIN_DONATION = 10;

// The key: DAFFY_API_KEY, or a Daffy secret saved by hand under another DAFFY name. The username: DAFFY_USERNAME or
// DAFFY_NAME, as typed.
export function daffyKey() {
  const k = secret('DAFFY_API_KEY').trim();
  if (k) return k;
  for (const n of storedNames().filter(n => /DAFFY/.test(n) && isSecret(n)).sort()) { const v = secret(n).trim(); if (v) return v; }
  return '';
}
export const daffyUsername = () => (secret('DAFFY_USERNAME') || secret('DAFFY_NAME')).trim();
export const configured = () => !!daffyKey();

const scrub = (s, key) => String(s || '').split(key || '\u0000').join('•••').replace(/[\w-]{24,}/g, '•••').slice(0, 200);
const cache = new Map();
export function clearCache() { cache.clear(); }

// One call. Returns { ok, status, data } or { ok: false, status, error } (never throws, never includes the key).
export async function call(path, { method = 'GET', body, fetchImpl = fetch, ttl = 60e3, key: own = null } = {}) {
  const key = own || daffyKey();
  if (!key) return { ok: false, status: 0, error: own === null ? 'No Daffy key yet: add DAFFY_API_KEY in Admin → Keys.' : 'No Daffy key.' };
  // The cache is per key (a member's key never answers for another member or the owner).
  const id = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16) + ' ' + method + ' ' + path;
  if (method === 'GET' && ttl && cache.has(id) && Date.now() - cache.get(id).at < ttl) return cache.get(id).r;
  let r;
  try {
    const res = await fetchImpl(BASE + path, { method, headers: { 'X-Api-Key': key, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000) });
    const j = await res.json().catch(() => null);
    r = res.ok ? { ok: true, status: res.status, data: j } : { ok: false, status: res.status, error: scrub(j?.error?.message || j?.message || j?.error || `Daffy answered ${res.status}`, key) };
  } catch (e) { r = { ok: false, status: 0, error: scrub(e.name === 'TimeoutError' ? 'Daffy did not answer in time' : e.message, key) }; }
  if (method === 'GET' && r.ok) cache.set(id, { at: Date.now(), r });
  return r;
}

const list = d => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : Array.isArray(d?.data) ? d.data : []);
const num = x => (x == null || x === '' || !isFinite(+x) ? null : +x);

// The fund balance, from GET /users/me/balance (field names as documented: amount, pending deposit, portfolio, available).
export function shapeBalance(d) {
  if (!d || typeof d !== 'object') return null;
  return { amount: num(d.amount), available: num(d.available_balance ?? d.available), pending: num(d.pending_deposit_balance ?? d.pending_balance ?? d.pending), portfolio: num(d.portfolio_balance ?? d.portfolio) };
}
const shapeCharity = n => (n ? { ein: n.ein ?? null, name: n.name ?? null, city: n.city ?? null, state: n.state ?? null, website: n.website ?? null, logo: n.logo ?? null } : null);
export const shapeDonation = d => ({ id: d.id ?? null, amount: num(d.amount), status: d.status ?? null, at: d.created_at ?? d.date ?? null, note: d.note ?? null, visibility: d.visibility ?? null, charity: shapeCharity(d.non_profit || d.nonprofit) });

// Everything Admin → Giving shows, in one go (each part can fail on its own).
export async function summary(opts = {}) {
  if (!configured()) return { configured: false, username: daffyUsername() || null };
  const [me, bal, don, con, gif] = await Promise.all(['/users/me', '/users/me/balance', '/donations', '/contributions', '/gifts'].map(p => call(p, opts)));
  return {
    configured: true, username: daffyUsername() || me.data?.username || null,
    profile: me.ok ? { name: me.data?.name ?? null, username: me.data?.username ?? null, causes: list(me.data?.causes).map(c => c.name || c).slice(0, 12) } : null,
    balance: bal.ok ? shapeBalance(bal.data) : null,
    donations: don.ok ? list(don.data).slice(0, 25).map(shapeDonation) : null,
    contributions: con.ok ? list(con.data).slice(0, 25).map(c => ({ id: c.id ?? null, amount: num(c.amount), type: c.type ?? c.asset_type ?? null, status: c.status ?? null, at: c.created_at ?? null })) : null,
    gifts: gif.ok ? list(gif.data).slice(0, 25).map(g => ({ id: g.id ?? null, amount: num(g.amount), status: g.status ?? null, name: g.name ?? null, at: g.created_at ?? null })) : null,
    errors: Object.fromEntries([['profile', me], ['balance', bal], ['donations', don], ['contributions', con], ['gifts', gif]].filter(([, r]) => !r.ok).map(([k, r]) => [k, r.error])),
  };
}

export async function searchCharities(q, opts = {}) {
  const s = String(q || '').trim().slice(0, 80);
  if (s.length < 2) return { ok: true, items: [] };
  const r = await call('/non_profits?query=' + encodeURIComponent(s), opts);
  return r.ok ? { ok: true, items: list(r.data).slice(0, 20).map(shapeCharity) } : { ok: false, error: r.error };
}
export const validEin = e => /^\d{2}-?\d{7}$/.test(String(e || '').trim());
export async function charity(ein, opts = {}) {
  if (!validEin(ein)) return { ok: false, error: 'An EIN is 9 digits (12-3456789).' };
  const r = await call('/non_profits/' + encodeURIComponent(String(ein).replace('-', '')), opts);
  return r.ok ? { ok: true, charity: shapeCharity(r.data) } : { ok: false, error: r.error };
}

// A donation from the owner's fund. Checks first; the caller (server.js) has already checked the Admin switch, the
// Admin unlock and confirm === true. The request body fields follow the docs' donation page (ein, amount, note,
// visibility); docs/research/daffy.md lists what to check against the live docs before switching it on.
export function donationBody({ ein, amount, note, visibility } = {}) {
  const a = Math.round(+amount * 100) / 100;
  if (!validEin(ein)) throw Object.assign(new Error('An EIN is 9 digits (12-3456789).'), { status: 400 });
  if (!(a >= MIN_DONATION)) throw Object.assign(new Error(`The smallest Daffy donation is $${MIN_DONATION}.`), { status: 400 });
  if (a > 100000) throw Object.assign(new Error('Over $100,000: give on daffy.org instead.'), { status: 400 });
  return { ein: String(ein).replace('-', ''), amount: a, ...(note ? { note: String(note).slice(0, 280) } : {}), visibility: visibility === 'public' ? 'public' : 'private' };
}
export async function donate(input, opts = {}) {
  const body = donationBody(input);
  const r = await call('/donations', { ...opts, method: 'POST', body, ttl: 0 });
  clearCache();
  return r.ok ? { ok: true, donation: shapeDonation(r.data || {}) } : { ok: false, error: r.error };
}

// ---------- members' own Daffy keys (GIVE-02) ----------
// A member connects their own Daffy key to see their fund next to their portfolio. Read only: only GET calls are made
// with a member's key, whatever the giving switch says. The key is stored encrypted (AES-256-GCM, src/core/crypto.js)
// in the member's settings, is never sent back (only its last 4 characters), and is removed with one click.
export const MEMBER_NOTE = 'Read only: Brightolio shows your Daffy fund and donations but cannot give, move or withdraw money with your key. Revoke the key at daffy.org → Settings → Developers at any time.';
const KEY_SHAPE = /^[\x21-\x7e]{16,200}$/;
export function cleanMemberKey(k) {
  const v = String(k || '').trim();
  if (!KEY_SHAPE.test(v)) throw Object.assign(new Error('That does not look like a Daffy API key (make one at daffy.org → Settings → Developers).'), { status: 400 });
  return v;
}
export async function memberKey(userId, deps) {
  const { getSetting } = deps; const s = await getSetting(userId, 'daffy:member', null);
  if (!s?.enc) return null;
  const { tryDecrypt } = await import('../core/crypto.js'); return tryDecrypt(s.enc, 'Daffy key')?.k || null;
}
export async function connectMember(userId, rawKey, { getSetting, setSetting, fetchImpl } = {}) {
  const key = cleanMemberKey(rawKey);
  const me = await call('/users/me', { key, fetchImpl, ttl: 0 });
  if (!me.ok) throw Object.assign(new Error(me.status === 401 || me.status === 403 ? 'Daffy did not accept that key.' : me.status === 0 ? 'Daffy did not answer. Try again in a minute.' : me.error || 'Daffy did not answer.'), { status: 400 });
  const { encrypt } = await import('../core/crypto.js');
  await setSetting(userId, 'daffy:member', { enc: encrypt({ k: key }), last4: key.slice(-4), username: me.data?.username ?? null, at: Date.now() });
  return memberSummary(userId, { getSetting, fetchImpl });
}
export async function disconnectMember(userId, { setSetting }) { await setSetting(userId, 'daffy:member', null); return { connected: false, note: MEMBER_NOTE }; }
export async function memberSummary(userId, { getSetting, fetchImpl } = {}) {
  const s = await getSetting(userId, 'daffy:member', null);
  if (!s?.enc) return { connected: false, note: MEMBER_NOTE };
  const key = await memberKey(userId, { getSetting });
  if (!key) return { connected: true, unreadable: true, last4: s.last4 || null, note: MEMBER_NOTE, error: 'Your saved key can no longer be read. Disconnect and connect it again.' };
  const [me, bal, don] = await Promise.all(['/users/me', '/users/me/balance', '/donations'].map(p => call(p, { key, fetchImpl })));
  return { connected: true, last4: s.last4 || null, since: s.at || null, note: MEMBER_NOTE,
    profile: me.ok ? { name: me.data?.name ?? null, username: me.data?.username ?? null } : null,
    balance: bal.ok ? shapeBalance(bal.data) : null,
    donations: don.ok ? list(don.data).slice(0, 10).map(shapeDonation) : null,
    errors: Object.fromEntries([['profile', me], ['balance', bal], ['donations', don]].filter(([, r]) => !r.ok).map(([k, r]) => [k, r.error])) };
}
