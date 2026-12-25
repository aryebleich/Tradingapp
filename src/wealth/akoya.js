// AKO-01: accounts at other investment firms and banks, linked through Akoya (docs.akoya.com). The member signs in
// on the institution's own page and picks what to share; Brightolio gets a token, never the password, and can
// only read. Shown on All my money (src/wealth/money.js). Off until the switch in Admin → Security → Legal gates is
// on and the keys are saved; with Akoya's test environment only admins see it, because its accounts are made up.
//   sign-in  <idp>/auth?connector=…  → code → <idp>/token → id_token (about 15 minutes) and refresh_token (single use)
//   data     <products>/accounts/v3/<provider>?mode=standard with the id_token as the bearer
//   unlink   <idp>/revoke
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt, hmac, safeEqual, randomToken } from '../core/crypto.js';
import { legalGate } from '../core/legal-gates.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const env = k => String(process.env[k] || '').trim(), live = () => env('AKOYA_ENV') === 'production';
const IDP = () => env('AKOYA_IDP_URL') || `https://${live() ? '' : 'sandbox-'}idp.ddp.akoya.com`;
const DATA = () => env('AKOYA_DATA_URL') || `https://${live() ? '' : 'sandbox-'}products.ddp.akoya.com`;
export const redirectUri = () => (env('PUBLIC_URL') || 'http://localhost:3000').replace(/\/$/, '') + '/oauth/akoya/callback';
const STATE_MS = 15 * 60e3, LOCK_MS = 90e3, MAX_LINKS = 20, OFF = 'Linking other firms is not available yet.';

/** The institutions offered: AKOYA_PROVIDERS is "id=Name, id=Name" with the IDs from Akoya's Data Recipient Hub. */
export function providers() {
  if (!live()) return [{ id: 'mikomo', name: 'Mikomo (test data)' }];
  const out = new Map();
  for (const part of env('AKOYA_PROVIDERS').split(/[,;\n]+/)) {
    const [id, ...name] = part.split('=').map(s => s.trim());
    if (/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(id || '') && name.join('=')) out.set(id, name.join('=').slice(0, 60));
  }
  return [...out].map(([id, name]) => ({ id, name }));
}
export const akoyaReady = () => !!(env('AKOYA_CLIENT_ID') && env('AKOYA_CLIENT_SECRET'));
export const akoyaFor = user => akoyaReady() && (user?.role === 'admin' || (live() && legalGate('linkedInvestments')));

// ---------- tokens ----------
async function idp(path, body, basic) {
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  if (basic) headers.Authorization = 'Basic ' + Buffer.from(`${env('AKOYA_CLIENT_ID')}:${env('AKOYA_CLIENT_SECRET')}`).toString('base64');
  else Object.assign(body, { client_id: env('AKOYA_CLIENT_ID'), client_secret: env('AKOYA_CLIENT_SECRET') });
  const r = await fetch(IDP() + path, { method: 'POST', headers, body: new URLSearchParams(body), redirect: 'error', signal: AbortSignal.timeout(15000) });
  return { status: r.status, ok: r.ok, d: await r.json().catch(() => ({})) };
}
const expiry = jwt => { try { return +JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url')).exp * 1000 || 0; } catch { return 0; } };
const pack = d => encrypt({ id: d.id_token, refresh: d.refresh_token, exp: expiry(d.id_token) || now() + 10 * 60e3 });
const expired = () => Object.assign(bad('Access ended at the firm.', 401), { reconnect: true });
/** A valid id_token. A refresh token works once, so the new pair is saved before anything else happens. */
async function bearer(link) {
  const t = tryDecrypt(link.token, 'Akoya link');
  if (!t?.id) throw expired();
  if (t.exp - now() > 60e3) return t.id;
  if (!t.refresh) throw expired();
  const r = await idp('/token', { grant_type: 'refresh_token', refresh_token: t.refresh });
  if (r.status === 400 || r.status === 401) throw expired();
  if (!r.ok || !r.d.id_token) throw bad('Akoya is not answering right now.', 502);
  await run('UPDATE akoya_links SET token = ? WHERE id = ?', pack({ ...r.d, refresh_token: r.d.refresh_token || t.refresh }), link.id);
  return r.d.id_token;
}
const revoke = async link => { const t = tryDecrypt(link.token, 'Akoya link'); return t?.refresh && akoyaReady() ? (await idp('/revoke', { token: t.refresh, token_type_hint: 'refresh_token' }).catch(() => ({}))).ok === true : false; };

// ---------- accounts ----------
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +(+v).toFixed(2)), text = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
const TYPES = { investmentAccount: 'investment', annuityAccount: 'investment', depositAccount: 'depository', locAccount: 'credit', loanAccount: 'loan', insuranceAccount: 'insurance' };
/** Akoya's answer in our own shape. Only the last four characters of an account number are kept. */
export function normalize(d) {
  const out = [];
  for (const wrap of Array.isArray(d?.accounts) ? d.accounts.slice(0, 200) : []) {
    const kind = Object.keys(TYPES).find(k => wrap?.[k]), a = kind && wrap[kind]; if (!a || !text(a.accountId, 200)) continue;
    const type = TYPES[kind], sub = text(a.accountType, 40).toLowerCase().replace(/_/g, ' ');
    const holdings = (Array.isArray(a.holdings) ? a.holdings : []).slice(0, 500).map(h => ({
      symbol: /^[A-Z0-9][A-Z0-9./-]{0,14}$/i.test(text(h?.symbol)) ? text(h.symbol).toUpperCase() : null, name: text(h?.holdingName) || text(h?.securityName) || text(h?.description) || null,
      units: Number.isFinite(+h?.units) && h.units !== null ? +h.units : null, price: num(h?.currentUnitPrice), value: num(h?.marketValue), cost: num(h?.costBasis) })).filter(h => h.symbol || h.name);
    // Without a total from the firm, holdings and cash add up to one only when every holding has a value.
    const sum = holdings.length && holdings.every(h => h.value != null) ? num(holdings.reduce((s, h) => s + h.value, num(a.availableCashBalance) || 0)) : null;
    const balance = type === 'investment' ? num(a.currentValue) ?? sum : type === 'depository' ? num(a.currentBalance) ?? num(a.availableBalance) : type === 'loan' ? num(a.principalBalance) ?? num(a.currentBalance) : type === 'credit' ? num(a.currentBalance) ?? num(a.principalBalance) : null;
    const digits = (text(a.accountNumberDisplay) || text(a.accountNumber)).replace(/[^a-z0-9]/gi, '');
    out.push({ id: text(a.accountId, 200), name: text(a.nickname) || text(a.displayName) || text(a.productName) || text(a.description) || 'Account', mask: digits.slice(-4) || null, type,
      subtype: type === 'loan' && /mortgage/.test(sub) ? 'mortgage' : sub || type, balance, currency: text(a.currency?.currencyCode ?? a.currency?.currency ?? a.currency, 8) || 'USD', asOf: text(a.balanceAsOf, 40) || null, holdings });
  }
  return out;
}
async function read(link) {
  const token = await bearer(link), base = DATA(), accounts = [];
  let url = `${base}/accounts/v3/${encodeURIComponent(link.provider)}?mode=standard`;
  for (let page = 0; url && page < 10; page++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (r.status === 401) throw expired();
    if (!r.ok) throw bad(`Akoya answered ${r.status}`, 502);
    const d = await r.json(); if (!Array.isArray(d?.accounts)) throw bad('Akoya sent an answer without accounts', 502);
    accounts.push(...normalize(d));
    // The next page is followed only on Akoya's own address: the request carries the member's token.
    const next = d.links?.next?.href ?? d.links?.next; url = null;
    if (typeof next === 'string' && next) { const u = new URL(next, base + '/'); if (u.origin === new URL(base).origin) url = u.href; }
  }
  return accounts;
}
/** Reads one link again. One process at a time: a second use of the same refresh token would end the link. */
export async function refreshLink(id, force = false) {
  const t = now(), took = await run('UPDATE akoya_links SET lock_at = ? WHERE id = ? AND lock_at < ? AND (? = 1 OR COALESCE(refreshed_at, 0) < ?)', t, id, t - LOCK_MS, force ? 1 : 0, t - 60e3);
  if (!took.changes) return false;
  try {
    const link = await one('SELECT * FROM akoya_links WHERE id = ?', id), accounts = await read(link);
    await run("UPDATE akoya_links SET accounts = ?, status = 'ok', refreshed_at = ? WHERE id = ?", encrypt(accounts), now(), id);
    return true;
  } catch (e) {
    if (e.reconnect) await run("UPDATE akoya_links SET status = 'reconnect' WHERE id = ?", id); else console.warn('akoya refresh', id, e.message);
    return false;
  } finally { await run('UPDATE akoya_links SET lock_at = 0 WHERE id = ?', id); }
}
export async function refreshAkoya(user) { if (akoyaFor(user)) for (const l of await all("SELECT id FROM akoya_links WHERE user_id = ? AND status != 'reconnect'", user.id)) await refreshLink(l.id); }
export const akoyaUsers = () => (akoyaReady() ? all('SELECT DISTINCT u.id, u.role FROM users u JOIN akoya_links l ON l.user_id = u.id') : []);
/** For All my money: null when the feature is off for this member. */
export async function akoyaView(user) {
  if (!akoyaFor(user)) return null;
  const links = await all('SELECT id, provider, name, accounts, status, refreshed_at FROM akoya_links WHERE user_id = ? ORDER BY id', user.id);
  return { test: !live(), providers: providers(), links: links.map(l => ({ id: l.id, provider: l.provider, institution: l.name, status: l.status, refreshedAt: l.refreshed_at, accounts: (l.accounts && tryDecrypt(l.accounts, 'Akoya accounts')) || [] })) };
}
/** Ends every link's access (deleting an account); the rows go with the rest of the member's data. */
export async function revokeAll(userId) { await Promise.all((await all('SELECT * FROM akoya_links WHERE user_id = ?', userId)).map(revoke)); }

// ---------- linking ----------
const makeState = (userId, provider) => { const b = Buffer.from(JSON.stringify({ u: userId, p: provider, t: now(), n: randomToken(12) })).toString('base64url'); return `${b}.${hmac('akoya:' + b)}`; };
function readState(s) { const [b, sig] = String(s || '').split('.'); if (!b || !sig || !safeEqual(sig, hmac('akoya:' + b))) return null; try { return JSON.parse(Buffer.from(b, 'base64url')); } catch { return null; } }
export async function finish(user, { code, state }, ip) {
  if (!akoyaFor(user)) throw bad(OFF, 403);
  const s = readState(state), p = s && providers().find(x => x.id === s.p);
  if (!s || s.u !== user.id || now() - s.t > STATE_MS || !p) throw bad('That link expired. Please try again.');
  if (!code) throw bad('The firm did not finish the sign-in. Please try again.');
  const r = await idp('/token', { grant_type: 'authorization_code', code: String(code).slice(0, 2000), redirect_uri: redirectUri() }, true);
  if (!r.ok || !r.d.id_token) throw bad('Akoya did not accept the sign-in. Please try again.', 502);
  if ((await one('SELECT COUNT(*) n FROM akoya_links WHERE user_id = ?', user.id)).n >= MAX_LINKS) throw bad(`Up to ${MAX_LINKS} linked firms`);
  const id = Number((await run('INSERT INTO akoya_links (user_id, provider, name, token, created_at) VALUES (?,?,?,?,?)', user.id, p.id, p.name, pack(r.d), now())).lastInsertRowid);
  await audit(user.id, 'firm_linked', { provider: p.id }, ip);
  await refreshLink(id, true);
  // Linking the same accounts again replaces the older link, so nothing is counted twice.
  const view = (await akoyaView(user)).links, mine = new Set(view.find(l => l.id === id)?.accounts.map(a => a.id));
  for (const l of view) if (l.id !== id && l.provider === p.id && (l.status === 'reconnect' || l.accounts.some(a => mine.has(a.id)))) await run('DELETE FROM akoya_links WHERE id = ?', l.id);
  return p.name;
}

export const akoyaRouter = (() => { // mounted under /api/akoya
  const r = express.Router(); r.use(requireUser);
  r.post('/start', async (req, res) => {
    if (!akoyaFor(req.user)) throw bad(OFF, 403);
    if (!rateLimit('akoya:' + req.user.id, 15, 3600e3)) throw bad('Too many tries. Wait a little and try again.', 429);
    const p = providers().find(x => x.id === req.body?.provider); if (!p) throw bad('Pick a firm from the list');
    res.json({ url: `${IDP()}/auth?${new URLSearchParams({ connector: p.id, client_id: env('AKOYA_CLIENT_ID'), redirect_uri: redirectUri(), response_type: 'code', scope: 'openid offline_access profile', state: makeState(req.user.id, p.id) })}` });
  });
  r.delete('/:id', async (req, res) => {
    const l = await one('SELECT * FROM akoya_links WHERE id = ? AND user_id = ?', +req.params.id, req.user.id); if (!l) throw bad('Not found', 404);
    const ended = await revoke(l);
    await run('DELETE FROM akoya_links WHERE id = ?', l.id); await audit(req.user.id, 'firm_unlinked', { provider: l.provider, ended }, req.ip);
    res.json({ ok: true, ended });
  });
  return r;
})();
/** GET /oauth/akoya/callback, where the firm sends the member back. */
export async function akoyaCallback(req, res) {
  const back = q => res.redirect('/app#/money?linked=' + encodeURIComponent(q));
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  try {
    if (!req.user) return back('Please sign in to Brightolio in this browser, then link the firm again.');
    if (req.query.error) return back(req.query.error === 'access_denied' ? 'Nothing was linked: access was not allowed.' : 'The firm could not finish the sign-in. Please try again.');
    await finish(req.user, { code: req.query.code, state: req.query.state }, req.ip); back('ok');
  } catch (e) { if (!e.status) console.warn('akoya', e.message); back(e.status ? e.message : 'Linking did not work. Please try again.'); }
}
