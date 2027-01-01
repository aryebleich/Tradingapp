// AIM-02: a member's own AI provider for the AI Portfolio Manager. The key is encrypted (src/core/crypto.js), never sent back
// to any page (only its last four characters), never logged, used only for that member, and deleted at once on request.
// Each key goes only to its own provider's address below: there is no address a member can choose.
// Sign-in instead of a key (OAuth): OpenRouter offers it to other sites. Claude, ChatGPT, Gemini, Groq and Grok do not offer
// a sign-in that lets another site use a person's AI account, so they need an API key.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt, hmac } from '../core/crypto.js';
import { startState, finishState } from '../core/connect-state.js';
import { aimFor } from '../aim/gate.js';
import { jsonWith, geminiModels, FREE, XAI, OPENAI } from './llm.js';
import crypto from 'node:crypto';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const PROVIDERS = {
  anthropic: { name: 'Claude (Anthropic)', format: /^sk-ant-[\w-]{20,200}$/, looks: 'sk-ant-…', url: 'https://platform.claude.com/settings/keys', base: 'https://api.anthropic.com' },
  openai: { name: OPENAI.name, format: /^sk-(?!ant-|or-)[\w-]{20,250}$/, looks: 'sk-…', url: 'https://platform.openai.com/api-keys', base: OPENAI.base },
  gemini: { name: 'Gemini (Google)', format: /^[\w.-]{30,120}$/, looks: 'AIza…', url: FREE.gemini.signup, base: FREE.gemini.base, model: FREE.gemini.model },
  openrouter: { name: 'OpenRouter', format: /^sk-or-[\w-]{20,200}$/, looks: 'sk-or-…', url: FREE.openrouter.signup, base: FREE.openrouter.base, model: FREE.openrouter.model, signIn: true },
  groq: { name: 'Groq', format: /^gsk_\w{20,200}$/, looks: 'gsk_…', url: FREE.groq.signup, base: FREE.groq.base, model: FREE.groq.model },
  xai: { name: XAI.name, format: /^xai-[\w-]{20,200}$/, looks: 'xai-…', url: 'https://console.x.ai', base: XAI.base, model: XAI.model },
};
export const deps = { fetch: (...a) => fetch(...a), json: jsonWith, gemini: geminiModels }; // tests replace these
const REFUSED = name => `${name} refused this key. Copy it again, or make a new one.`;

/** Reads the provider's own list with the key (free of charge), so a wrong key is never saved. */
export async function check(id, key) {
  const P = PROVIDERS[id]; try {
    if (id === 'gemini') { await deps.gemini(key); return; }
    const r = await deps.fetch(id === 'anthropic' ? P.base + '/v1/models' : P.base + (id === 'openrouter' ? '/key' : '/models'), { headers: id === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Object.assign(new Error('refused'), { status: r.status });
  } catch (e) { if ([400, 401, 403].includes(e.status)) throw bad(REFUSED(P.name)); throw bad(`${P.name} did not answer, so the key could not be checked. Nothing was saved. Try again in a minute.`, 502); }
}
async function store(userId, id, key, via) {
  const t = now(); await run('INSERT INTO member_ai_keys (user_id, provider, blob, hint, via, created_at, chosen_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id, provider) DO UPDATE SET blob = excluded.blob, hint = excluded.hint, via = excluded.via, error = NULL, created_at = excluded.created_at, chosen_at = excluded.chosen_at, used_at = NULL', userId, id, encrypt({ key }), key.slice(-4), via, t, t);
}
export async function saveKey(userId, id, value) {
  if (!Object.hasOwn(PROVIDERS, id)) throw bad('Choose a provider from the list.'); const key = String(value ?? '').trim(), P = PROVIDERS[id];
  if (!P.format.test(key)) throw bad(`That doesn't look like a key from ${P.name}. It starts like this: ${P.looks}`);
  await check(id, key); await store(userId, id, key, 'key');
}
/** What a page may see: never the key. */
export async function listKeys(userId) {
  const rows = await all('SELECT provider, hint, via, error, created_at, used_at FROM member_ai_keys WHERE user_id = ? ORDER BY chosen_at DESC', userId);
  return { keys: rows.map((r, i) => ({ id: r.provider, name: PROVIDERS[r.provider]?.name || r.provider, hint: r.hint, signedIn: r.via === 'oauth', error: r.error, addedAt: r.created_at, usedAt: r.used_at, chosen: i === 0 })), providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, looks: p.looks, url: p.url, signIn: !!p.signIn })) };
}
export const removeKey = async (userId, id) => { await run('DELETE FROM member_ai_keys WHERE user_id = ? AND provider = ?', userId, id); await run("DELETE FROM cache WHERE k LIKE ?", `aim:own:${+userId}:${Object.hasOwn(PROVIDERS, id) ? id : '-'}:%`); };
/** The provider the member chose, for llm.js, or null. Server side only. */
export async function providerOf(userId) {
  const r = await one('SELECT provider, blob FROM member_ai_keys WHERE user_id = ? ORDER BY chosen_at DESC LIMIT 1', userId), key = r && tryDecrypt(r.blob, 'AI key')?.key, P = r && PROVIDERS[r.provider];
  return key && P ? { id: r.provider, name: P.name, base: P.base, apiKey: key, model: P.model || null, own: true } : null;
}
export const DAY_MAX = 20; // readings a day with one member's key, whatever happens
export async function ownJson(args, p, userId) {
  if (!rateLimit('ownai:' + userId, DAY_MAX, 864e5)) throw bad('Enough for today', 429);
  try { const v = await deps.json(args, p); await run('UPDATE member_ai_keys SET used_at = ?, error = NULL WHERE user_id = ? AND provider = ?', now(), userId, p.id); return v; } catch (e) {
    const why = [401, 403].includes(e.status) || (e.status === 502 && /check the API key/.test(e.message)) ? 'It refused the key.' : e.status === 402 || e.quota ? 'It is out of credit.' : e.status === 429 ? 'Its limit was reached.' : 'It did not answer.';
    await run('UPDATE member_ai_keys SET error = ? WHERE user_id = ? AND provider = ?', why, userId, p.id); throw bad(why, 502); // never the provider's own words: they can repeat the key
  }
}

// ---------- OpenRouter: sign in instead of a key (OAuth with PKCE) ----------
const site = () => (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''), verifier = state => hmac('or-pkce:1:' + state) + hmac('or-pkce:2:' + state);
export async function signInUrl(userId) {
  const state = await startState(userId, 'openrouter'), challenge = crypto.createHash('sha256').update(verifier(state)).digest('base64url');
  return 'https://openrouter.ai/auth?' + new URLSearchParams({ callback_url: `${site()}/oauth/openrouter/${state}`, code_challenge: challenge, code_challenge_method: 'S256' });
}
export async function signInCallback(req, res) { // GET /oauth/openrouter/:state?code=…
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer'); const back = s => res.redirect('/app#/aimanager?tab=ai&signin=' + s);
  try {
    const state = String(req.params.state || '').slice(0, 200), code = typeof req.query.code === 'string' ? req.query.code.slice(0, 500) : '', s = await finishState(state, req.user?.id, ['openrouter']); if (s.why) return back(s.why); if (!code) return back('canceled'); if (!aimFor(req.user)) return back('failed');
    const r = await deps.fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, code_verifier: verifier(state), code_challenge_method: 'S256' }), signal: AbortSignal.timeout(15000) }), d = await r.json().catch(() => null);
    if (!r.ok || !PROVIDERS.openrouter.format.test(d?.key || '')) return back('failed'); await store(s.userId, 'openrouter', d.key, 'oauth'); await audit(s.userId, 'ai_key_added', { provider: 'openrouter', via: 'sign-in' }, req.ip); back('ok');
  } catch (e) { console.warn('openrouter sign-in', e.name); back('failed'); }
}

export const aiKeysRouter = (() => {
  const r = express.Router(); r.use(requireUser); r.use((req, res, next) => (res.set('Cache-Control', 'no-store'), aimFor(req.user) ? next() : res.status(403).json({ error: 'This is not available yet.' })));
  const limit = (req, n) => { if (!rateLimit('aikeys:' + req.user.id, n, 10 * 60e3)) throw bad('Too many tries. Wait a few minutes.', 429); }, known = id => { if (!Object.hasOwn(PROVIDERS, id)) throw bad('Choose a provider from the list.'); return id; };
  r.get('/', async (req, res) => res.json(await listKeys(req.user.id)));
  r.post('/', async (req, res) => { limit(req, 15); await saveKey(req.user.id, String(req.body?.provider || ''), req.body?.key); await audit(req.user.id, 'ai_key_added', { provider: req.body.provider, via: 'key' }, req.ip); res.json(await listKeys(req.user.id)); });
  r.post('/openrouter/signin', async (req, res) => { limit(req, 15); res.json({ url: await signInUrl(req.user.id) }); });
  r.post('/:id/use', async (req, res) => { const u = await run('UPDATE member_ai_keys SET chosen_at = ? WHERE user_id = ? AND provider = ?', now(), req.user.id, known(req.params.id)); if (!u.changes) throw bad('That key is not saved.', 404); res.json(await listKeys(req.user.id)); });
  r.delete('/:id', async (req, res) => { await removeKey(req.user.id, known(req.params.id)); await audit(req.user.id, 'ai_key_removed', { provider: req.params.id }, req.ip); res.json(await listKeys(req.user.id)); });
  return r;
})();
