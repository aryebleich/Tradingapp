// Which Alpaca account a user trades through, and the OAuth2 flow for linking an existing one.
import { credRow } from '../core/memo.js';
import { one, all, run, now } from '../core/db.js';
import { encrypt, decrypt, randomToken, sha256 } from '../core/crypto.js';
import { URLS, oauthClientId } from './http.js';
import { Trading, isPaperAccountNumber } from './trading.js';

async function cred(userId, provider) {
  const r = await credRow(userId, provider);
  if (!r) return null;
  try { return decrypt(r.blob); } catch { return null; }
}
export const saveCred = (userId, provider, value) =>
  run('INSERT INTO credentials (user_id, provider, blob) VALUES (?,?,?) ON CONFLICT DO UPDATE SET blob = excluded.blob', userId, provider, encrypt(value));

// All connections the user has, keyed by type.
export async function connections(userId) {
  const out = {};
  const b = await one('SELECT * FROM broker_accounts WHERE user_id = ?', userId);
  if (b) out.broker = { type: 'broker', accountId: b.account_id, accountNumber: b.account_number, status: b.status };
  const o = await cred(userId, 'alpaca_oauth');
  if (o) out.oauth = { type: 'oauth', token: o.token, live: !!o.live, last4: o.last4 || null, at: o.at || null };
  const k = await cred(userId, 'alpaca');
  if (k) out.keys = { type: 'keys', k: k.k, s: k.s, live: !!k.live };
  return out;
}

// The connection used for trading: the user's choice if still available, otherwise the first
// available of broker account, OAuth, API keys. Returns a Trading client or null.
export async function tradingFor(userId) {
  const all = await connections(userId);
  const pref = (await one('SELECT alpaca_conn FROM users WHERE id = ?', userId))?.alpaca_conn;
  const c = all[pref] || all.broker || all.oauth || all.keys;
  return c ? new Trading(c) : null;
}
export async function requireTrading(userId) {
  const t = await tradingFor(userId);
  if (!t) throw Object.assign(new Error('Connect an Alpaca account first (Account page).'), { status: 409 });
  if (t.type === 'broker' && !['ACTIVE'].includes(t.conn.status)) {
    const fresh = await one('SELECT status FROM broker_accounts WHERE user_id = ?', userId);
    if (fresh?.status !== 'ACTIVE') throw Object.assign(new Error(`Your brokerage account is ${fresh?.status || 'pending'}; trading opens once it is ACTIVE.`), { status: 409 });
  }
  return t;
}

// ---------- OAuth2 (authorization code flow) ----------

export { ALPACA_CONNECT_CLIENT_ID, oauthClientId } from './http.js';
// Connect logins are real-money (live) by default, owner's choice Dec 22, 2026; ALPACA_OAUTH_ENV=paper in
// Admin → Keys or the .env makes them practice logins.
export const oauthEnv = () => (String(process.env.ALPACA_OAUTH_ENV || '').trim().toLowerCase() === 'paper' ? 'paper' : 'live');
export const oauthEnabled = () => !!(oauthClientId() && process.env.ALPACA_OAUTH_CLIENT_SECRET);
const redirectUri = () => (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '') + '/oauth/alpaca/callback';
export const connectRedirectUri = redirectUri;
const STATE_MS = 10 * 60e3;

// Why a Connect sign-in did not finish. Only the code goes into the address bar; the page has the words
// (public/alpaca-ui.js CONNECT_ERRORS), so a made-up link can't put its own text on our page.
export class ConnectError extends Error {
  constructor(code, detail) { super('Alpaca Connect: ' + code); this.code = code; this.detail = detail || null; }
}
// Alpaca's own error word, safe to log: letters, digits and underscores only, never a description or a token.
const word = v => String(v || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40) || null;
export function connectErrorFrom(error, text = '') {
  const e = word(error), t = `${e || ''} ${String(text)}`.toLowerCase().replace(/_/g, ' ');
  if (e === 'access_denied') return new ConnectError('denied', e);
  if (/unknown client|invalid client|unauthorized client|client authentication/.test(t)) return new ConnectError('app', e);
  if (e === 'invalid_grant') return new ConnectError('expired', e);
  if (e === 'temporarily_unavailable' || e === 'server_error') return new ConnectError('busy', e);
  return new ConnectError('failed', e);
}

export async function oauthStartUrl(userId) {
  const state = randomToken(24), env = oauthEnv();
  await run('DELETE FROM connect_states WHERE created_at < ?', now() - STATE_MS);
  await run('INSERT INTO connect_states (state_hash, user_id, env, created_at) VALUES (?,?,?,?)', sha256(state), userId, env, now());
  const p = new URLSearchParams({ response_type: 'code', client_id: oauthClientId(), redirect_uri: redirectUri(), state, scope: 'account:write trading data', env });
  return `${URLS.oauthAuthorize()}?${p}`;
}

// Finishes a Connect sign-in. The browser must be signed in to Brightolio as the member who started it:
// otherwise someone could send their own sign-in link to another person and get that person's account.
export async function oauthCallback({ state, code, error, errorText }, sessionUserId) {
  const hash = sha256(String(state || ''));
  const s = await one('SELECT * FROM connect_states WHERE state_hash = ?', hash);
  if (!s || now() - s.created_at > STATE_MS) throw new ConnectError('expired');
  if (!sessionUserId) throw new ConnectError('signin');
  if (s.user_id !== sessionUserId) throw new ConnectError('other');
  if (!(await run('DELETE FROM connect_states WHERE state_hash = ?', hash)).changes) throw new ConnectError('expired'); // used once
  if (error) throw connectErrorFrom(error, errorText);
  if (!code) throw new ConnectError('failed', 'no_code');
  let r, d;
  try {
    r = await fetch(URLS.oauthToken(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: oauthClientId(), client_secret: process.env.ALPACA_OAUTH_CLIENT_SECRET, redirect_uri: redirectUri() }),
      signal: AbortSignal.timeout(15000),
    });
    d = await r.json().catch(() => ({}));
  } catch { throw new ConnectError('busy', 'no_answer'); }
  if (r.status >= 500 || r.status === 429) throw new ConnectError('busy', 'http_' + r.status);
  if (!r.ok || typeof d?.access_token !== 'string' || !d.access_token) throw r.ok ? new ConnectError('failed', 'no_token') : connectErrorFrom(d?.error || 'http_' + r.status, d?.message || d?.error_description);
  // The account is read once before anything is saved: a sign-in that can't open it, or opens the other
  // kind (practice instead of real money), never becomes the member's trading connection.
  const live = s.env === 'live';
  let a = null;
  try { a = await new Trading({ type: 'oauth', token: d.access_token, live }).account(); }
  catch (e) { if (e.alpacaStatus === 401 || e.alpacaStatus === 403) throw new ConnectError('noaccess', 'account_' + e.alpacaStatus); throw new ConnectError('busy', 'account'); }
  if (a?.account_number && isPaperAccountNumber(a.account_number) === live) throw new ConnectError('kind');
  await saveCred(s.user_id, 'alpaca_oauth', { token: d.access_token, live, scope: d.scope, last4: String(a?.account_number || '').slice(-4), at: now() });
  await run("UPDATE users SET alpaca_conn = 'oauth' WHERE id = ?", s.user_id);
  return { userId: s.user_id, live };
}

// Forgets the member's Alpaca token here. Alpaca documents no way for an app to cancel a token itself.
export async function oauthDisconnect(userId) {
  const gone = (await run("DELETE FROM credentials WHERE user_id = ? AND provider = 'alpaca_oauth'", userId)).changes > 0;
  await run("UPDATE users SET alpaca_conn = NULL WHERE id = ? AND alpaca_conn = 'oauth'", userId);
  return gone;
}

// Extra Alpaca accounts (a main account plus sub accounts, each with its own API keys), stored as
// credentials "alpaca:2", "alpaca:3", ... next to the primary connection "alpaca".
export const isExtraAlpaca = a => /^alpaca:\d{1,3}$/.test(String(a));
export async function extraAlpaca(userId) {
  const rows = await all("SELECT provider, blob FROM credentials WHERE user_id = ? AND provider LIKE 'alpaca:%' ORDER BY provider", userId);
  return rows.map(r => { try { const c = decrypt(r.blob); return { id: r.provider, label: c.label || r.provider, role: c.role || 'separate', live: !!c.live, k: c.k, s: c.s }; } catch { return null; } }).filter(Boolean);
}
export async function setExtraRole(userId, id, role) {
  const c = await cred(userId, id);
  if (!c) return false;
  await saveCred(userId, id, { ...c, role });
  return true;
}
export async function tradingForAccount(userId, account) {
  if (!account || account === 'alpaca') return tradingFor(userId);
  if (!isExtraAlpaca(account)) return null;
  const c = await cred(userId, account);
  return c ? new Trading({ type: 'keys', k: c.k, s: c.s, live: !!c.live }) : null;
}
export async function requireTradingFor(userId, account) {
  if (!account || account === 'alpaca') return requireTrading(userId);
  const t = await tradingForAccount(userId, account);
  if (!t) throw Object.assign(new Error('That Alpaca account is not connected any more.'), { status: 409 });
  return t;
}

