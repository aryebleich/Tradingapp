// Admin → Brokerage accounts (ACCT-01): every Alpaca account opened or linked through Brightolio, with where
// each one stands, and a test of the account-opening flow. Mounted under /api/admin (admins only).
//   opened   applications sent from Brightolio's own form or by text (broker_accounts)
//   linked   accounts linked with Alpaca Connect (credentials, alpaca_oauth)
//   keys     accounts linked with API keys (credentials, alpaca)
// No Social Security number, ID, address, balance, token or key is ever sent to this page.
// The test sends a made-up person to Alpaca's sandbox only. It refuses any other Broker API address, and a
// test account belongs to nobody: it is kept in broker_tests, never in broker_accounts.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { tryDecrypt } from '../core/crypto.js';
import { URLS } from '../alpaca/http.js';
import * as B from '../alpaca/broker.js';
import { applyStatus, history } from '../alpaca/kyc.js';
import { Trading } from '../alpaca/trading.js';
import { oauthDisconnect, oauthEnabled, oauthEnv, oauthClientId, connectRedirectUri } from '../alpaca/connections.js';
import { adminSettings, settings as signupSettings, ALPACA_SIGNUP_URL } from '../alpaca/signup.js';
import { testSecret } from '../core/keystore.js';

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const SANDBOX_HOST = 'broker-api.sandbox.alpaca.markets';
// off: no Broker API keys. sandbox: Alpaca's test system. live: real applications.
export function brokerMode() {
  if (!B.brokerEnabled()) return 'off';
  const h = new URL(URLS.broker()).hostname;
  return h === SANDBOX_HOST || (process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(h)) ? 'sandbox' : 'live';
}
const last4 = v => String(v || '').slice(-4) || null;
const needsAction = s => ['bad', 'warn'].includes(B.statusInfo(s).tone);

export async function brokerageAccounts() {
  const opened = await all(`SELECT b.user_id, u.email, b.account_number, b.status, b.created_at, b.updated_at FROM broker_accounts b JOIN users u ON u.id = b.user_id ORDER BY b.created_at DESC LIMIT 1000`);
  const creds = await all(`SELECT c.user_id, c.provider, c.blob, u.email FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.provider IN ('alpaca_oauth', 'alpaca') ORDER BY c.user_id DESC LIMIT 2000`);
  const rows = opened.map(r => ({ kind: 'opened', userId: r.user_id, email: r.email, last4: last4(r.account_number), status: r.status, title: B.statusInfo(r.status).title, action: needsAction(r.status), live: brokerMode() === 'live', at: r.created_at, updatedAt: r.updated_at }));
  for (const c of creds) {
    const v = tryDecrypt(c.blob, 'Alpaca link'), kind = c.provider === 'alpaca' ? 'keys' : 'linked';
    rows.push({ kind, userId: c.user_id, email: c.email, last4: v?.last4 || null, status: v ? 'LINKED' : 'UNREADABLE', title: v ? 'Linked' : 'Cannot be read; the member must link it again', action: !v, live: !!v?.live, at: v?.at || null, updatedAt: null });
  }
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0));
}

// ---------- the test ----------
// A made-up person. Numbers that start with 666 are never issued as Social Security numbers, 555-01xx phone
// numbers and example.com addresses belong to nobody. These always replace whatever the form sends.
export const TEST_PERSON = { givenName: 'Test', familyName: 'Applicant', dateOfBirth: '1990-01-15', street: '20 N San Mateo Dr', city: 'San Mateo', state: 'CA', postalCode: '94401', citizenship: 'USA', countryOfBirth: 'USA', taxResidence: 'USA', fundingSource: 'employment_income', employmentStatus: 'EMPLOYED' };
export function testRequest(f = {}, ip) {
  const n = Math.floor(Math.random() * 1e6);
  const extra = Object.fromEntries(['margin', 'options', 'crypto', 'isControlPerson', 'isAffiliated', 'isPoliticallyExposed', 'familyExposed', 'fundingSource', 'employmentStatus', 'agreeCustomer'].filter(k => f[k] !== undefined).map(k => [k, f[k]]));
  return B.buildAccountRequest({ ...TEST_PERSON, ...extra, ssn: `666${String(10 + n % 89).padStart(2, '0')}${String(1000 + n % 9000)}`, email: `brightolio-test-${Date.now()}-${n}@example.com`, phone: `+1415555${String(100 + n % 100).padStart(4, '0')}` }, ip);
}
const parse = v => { try { return JSON.parse(v || '[]'); } catch { return []; } };
const testRow = t => ({ id: t.id, last4: last4(t.account_number), status: t.status, info: B.statusInfo(t.status), track: parse(t.track), at: t.created_at, done: B.FINAL_STATUSES.includes(t.status) });

async function probe(url, redirect = 'follow') {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect }); return { status: r.status, text: (await r.text()).slice(0, 20000) }; }
  catch { return { status: 0, text: '' }; }
}
// Each step a new customer goes through, checked from this server. ok: true, false, or null (can't be told from here).
export async function flowChecks() {
  const mode = brokerMode(), s = signupSettings(), out = [];
  const add = (name, ok, detail, link) => out.push({ name, ok, detail, ...(link ? { link } : {}) });
  const authorize = `${URLS.oauthAuthorize()}?${new URLSearchParams({ response_type: 'code', client_id: oauthClientId(), redirect_uri: connectRedirectUri(), state: 'brightolio-check', scope: 'account:write trading data', env: oauthEnv() })}`;
  const [su, au, tk] = await Promise.all([probe(ALPACA_SIGNUP_URL), probe(authorize, 'manual'), testSecret('ALPACA_OAUTH_CLIENT_SECRET')]);
  add("Alpaca's sign-up page", su.status >= 200 && su.status < 400 ? true : su.status >= 500 || su.status === 404 ? false : null,
    su.status >= 200 && su.status < 400 ? 'Alpaca answers. New customers can open an account there.' : su.status ? `Alpaca answered ${su.status} to our server. Open the page yourself to be sure.` : 'Our server got no answer. Open the page yourself to be sure.', ALPACA_SIGNUP_URL);
  add('Connect: client ID and secret', oauthEnabled() ? tk.ok : false, oauthEnabled() ? tk.message : 'ALPACA_OAUTH_CLIENT_SECRET is not in Admin → Keys.');
  const unknown = /unknown.client/i.test(au.text) || /does not know this app/.test(tk.message);
  add("Connect: Alpaca's authorize page", unknown ? false : null, unknown ? 'Alpaca does not know the app: turn on "Publish app" at Alpaca.' : 'Our server cannot see what this page shows. Open it: "Authorize Brightolio" is right, "unknown client" means "Publish app" is off at Alpaca.', authorize);
  add('Members can link their account', s.connect && oauthEnabled(), s.connect ? 'On.' : 'Off: only admins see Authorize. Turn it on below when Alpaca has approved the app.');
  add("Brightolio's own application form", mode === 'off' ? null : true, mode === 'sandbox' ? "Connected to Alpaca's sandbox: the test below can run." : mode === 'live' ? 'Connected to the real Broker API. The test never sends anything there.' : 'No Broker API keys (BROKER_API_KEY, BROKER_API_SECRET). The test checks the form but sends nothing.');
  return out;
}

export const brokerageRouter = express.Router();
brokerageRouter.get('/', async (req, res) => {
  const accounts = await brokerageAccounts(), n = k => accounts.filter(a => a.kind === k).length;
  res.json({
    accounts, totals: { opened: n('opened'), active: accounts.filter(a => a.kind === 'opened' && a.status === 'ACTIVE').length, linked: n('linked'), keys: n('keys'), action: accounts.filter(a => a.action).length },
    mode: brokerMode(), signup: await adminSettings(), funnel: await (await import('../alpaca/assistant.js')).funnel(), tests: (await all('SELECT * FROM broker_tests ORDER BY id DESC LIMIT 5')).map(testRow),
  });
});
// Removes a member's Connect link from Brightolio. Nothing changes at Alpaca.
brokerageRouter.delete('/linked/:userId', async (req, res) => {
  const id = +req.params.userId;
  if (!(await oauthDisconnect(id))) throw bad('This account is not linked any more', 404);
  await audit(id, 'alpaca_oauth_disconnected', { byAdmin: true }, null);
  await audit(req.user.id, 'admin_alpaca_unlinked', { user: id }, req.ip);
  res.json({ ok: true });
});

brokerageRouter.post('/checks', async (req, res) => {
  if (!rateLimit('acct-checks:' + req.user.id, 20, 3600e3)) throw bad('Too many checks. Please wait a little.', 429);
  res.json({ checks: await flowChecks() });
});
brokerageRouter.post('/test', async (req, res) => {
  if (!rateLimit('acct-test:' + req.user.id, 20, 3600e3)) throw bad('Too many tests. Please wait a little.', 429);
  const body = testRequest({ agreeCustomer: true, ...(req.body || {}) }, req.ip), mode = brokerMode();
  if (mode !== 'sandbox') return res.json({ sent: false, mode, message: mode === 'live' ? "The form works. Nothing was sent, because Brightolio is connected to the real Broker API and a test never goes there." : "The form works. Nothing was sent, because there are no Broker API sandbox keys in Admin → Keys (BROKER_API_KEY, BROKER_API_SECRET)." });
  const a = await B.createAccount(body), t = now();
  const id = (await run('INSERT INTO broker_tests (user_id, account_id, account_number, status, track, created_at) VALUES (?,?,?,?,?,?)', req.user.id, a.id, a.account_number || null, a.status, JSON.stringify([{ status: a.status, at: t }]), t)).lastInsertRowid;
  await audit(req.user.id, 'broker_test_opened', { status: a.status }, req.ip);
  res.json({ sent: true, mode, test: testRow(await one('SELECT * FROM broker_tests WHERE id = ?', id)) });
});
brokerageRouter.post('/test/:id/check', async (req, res) => {
  const t = await one('SELECT * FROM broker_tests WHERE id = ?', +req.params.id); if (!t) throw bad('No such test', 404);
  if (brokerMode() !== 'sandbox') throw bad('The sandbox is not connected any more, so this test cannot be checked.', 409);
  const a = await B.getAccount(t.account_id);
  if (a.status !== t.status) await run('UPDATE broker_tests SET status = ?, account_number = ?, track = ? WHERE id = ?', a.status, a.account_number || t.account_number, JSON.stringify([...parse(t.track), { status: a.status, at: now() }].slice(-20)), t.id);
  res.json({ test: testRow(await one('SELECT * FROM broker_tests WHERE id = ?', t.id)) });
});
// Asks Alpaca now. For an opened account the status is saved the same way as the hourly check does it.
brokerageRouter.post('/:kind/:userId/check', async (req, res) => {
  const id = +req.params.userId, kind = req.params.kind;
  if (kind === 'opened') {
    const b = await one('SELECT * FROM broker_accounts WHERE user_id = ?', id); if (!b) throw bad('No such account', 404);
    const a = await B.getAccount(b.account_id);
    await applyStatus(b.account_id, { to: a.status, source: 'poll', accountNumber: a.account_number, cryptoStatus: a.crypto_status });
    return res.json({ status: a.status, info: B.statusInfo(a.status), assets: a.enabled_assets || [], history: await history(id) });
  }
  const provider = { linked: 'alpaca_oauth', keys: 'alpaca' }[kind]; if (!provider) throw bad('No such account', 404);
  const row = await one('SELECT blob FROM credentials WHERE user_id = ? AND provider = ?', id, provider), v = row && tryDecrypt(row.blob, 'Alpaca link');
  if (!row) throw bad('No such account', 404);
  if (!v) return res.json({ status: 'UNREADABLE', info: { tone: 'bad', title: 'Cannot be read', detail: 'The member must link the account again.' } });
  try {
    const a = await new Trading(kind === 'linked' ? { type: 'oauth', token: v.token, live: !!v.live } : { type: 'keys', k: v.k, s: v.s, live: !!v.live }).account();
    res.json({ status: a.status || 'OK', last4: last4(a.account_number), info: { tone: a.trading_blocked || a.account_blocked ? 'warn' : 'ok', title: a.trading_blocked || a.account_blocked ? 'Linked, but Alpaca blocks trading on it' : 'Working', detail: 'Alpaca accepts this link.' } });
  } catch (e) {
    const gone = [401, 403].includes(e.alpacaStatus);
    res.json({ status: gone ? 'REFUSED' : 'NO ANSWER', info: { tone: gone ? 'bad' : 'wait', title: gone ? 'Alpaca no longer accepts this link' : 'Alpaca did not answer', detail: gone ? 'The member must link the account again.' : 'Try again in a few minutes.' } });
  }
});
