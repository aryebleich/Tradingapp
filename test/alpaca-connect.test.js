// ALP-CONNECT-02: a Connect sign-in can finish on any server process, only in the browser of the member who
// started it, once; every failure ends in a plain message, and nothing secret is logged or shown.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startMock } from './mock-alpaca.js';

const mock = await startMock();
Object.assign(process.env, { ALPACA_TRADING_URL: mock.url, ALPACA_LIVE_URL: mock.liveUrl, ALPACA_DATA_URL: mock.url, ALPACA_OAUTH_CLIENT_ID: 'cid', ALPACA_OAUTH_CLIENT_SECRET: 'csecret-never-shown', ALPACA_OAUTH_TOKEN_URL: mock.url + '/oauth/token' });
const { serve } = await import('./client.js');
const C = await import('../src/alpaca/connections.js');
const { one, all, run } = await import('../src/core/db.js');
const UI = await import('../public/alpaca-ui.js');
const { CATALOG } = await import('../src/core/keys-catalog.js');
let srv; const realFetch = globalThis.fetch;
before(async () => { srv = await serve(); await (await import('../src/alpaca/signup.js')).saveSettings({ connect: true }); });
after(() => { globalThis.fetch = realFetch; srv.close(); mock.close(); });

const member = async email => { const c = srv.client(); await c.signup(email); const u = await one('SELECT id FROM users WHERE email = ?', email); return { c, id: u.id }; };
const start = async m => new URL((await m.c('/alpaca/oauth/start')).body.url).searchParams.get('state');
const reason = async p => { try { await p; return 'ok'; } catch (e) { return e.code; } };
const saved = id => one("SELECT blob FROM credentials WHERE user_id = ? AND provider = 'alpaca_oauth'", id);

test('the state is in the database (any process can finish it), hashed, used once and gone after 10 minutes', async () => {
  const m = await member('cn-state@example.com'), state = await start(m);
  const rows = await all('SELECT * FROM connect_states WHERE user_id = ?', m.id);
  assert.equal(rows.length, 1); assert.equal(rows[0].env, 'live'); assert.ok(!JSON.stringify(rows).includes(state));
  assert.deepEqual(await C.oauthCallback({ state, code: 'good-code' }, m.id), { userId: m.id, live: true });
  assert.equal(await reason(C.oauthCallback({ state, code: 'good-code' }, m.id)), 'expired');
  const old = await start(m); await run('UPDATE connect_states SET created_at = created_at - 700000 WHERE user_id = ?', m.id);
  assert.equal(await reason(C.oauthCallback({ state: old, code: 'good-code' }, m.id)), 'expired');
});

test("another person's browser can't finish the sign-in, signed out or as someone else", async () => {
  const a = await member('cn-a@example.com'), b = await member('cn-b@example.com'), state = await start(a);
  const r = await realFetch(`${srv.base}/oauth/alpaca/callback?state=${state}&code=good-code`, { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/app#/account?error=signin'); assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(await reason(C.oauthCallback({ state, code: 'good-code' }, b.id)), 'other');
  assert.equal(await saved(a.id), undefined); assert.equal(await saved(b.id), undefined);
  assert.equal(await reason(C.oauthCallback({ state, code: 'good-code' }, a.id)), 'ok', 'the member can still finish');
});

test('what Alpaca refuses becomes a plain message; nothing is saved', async () => {
  const m = await member('cn-err@example.com');
  for (const [q, want] of [[{ error: 'access_denied' }, 'denied'], [{ error: 'invalid_client' }, 'app'], [{ error: 'x', errorText: 'Client authentication failed due to unknown client' }, 'app'], [{ error: 'server_error' }, 'busy'], [{ error: '<b>odd</b>' }, 'failed'], [{}, 'failed'], [{ code: 'bad-code' }, null]]) {
    const got = await reason(C.oauthCallback({ state: await start(m), ...q }, m.id));
    if (want) assert.equal(got, want, JSON.stringify(q)); assert.ok(Object.hasOwn(UI.CONNECT_ERRORS, got), got);
  }
  assert.equal(await saved(m.id), undefined);
});

test('a sign-in that cannot open the account, or opens the wrong kind, is not saved', async () => {
  const m = await member('cn-kind@example.com');
  const answer = (status, body) => { globalThis.fetch = (u, o) => (String(u).startsWith(mock.liveUrl) ? Promise.resolve(new Response(JSON.stringify(body), { status })) : realFetch(u, o)); };
  try {
    for (const [st, body, want] of [[401, {}, 'noaccess'], [403, {}, 'noaccess'], [200, { account_number: 'PA123' }, 'kind'], [500, {}, 'busy']]) {
      globalThis.fetch = realFetch; const state = await start(m); answer(st, body);
      assert.equal(await reason(C.oauthCallback({ state, code: 'good-code' }, m.id)), want);
    }
  } finally { globalThis.fetch = realFetch; }
  assert.equal(await saved(m.id), undefined);
});

test('a token Alpaca stops accepting asks for a new sign-in and never signs the member out of Brightolio', async () => {
  const m = await member('cn-revoked@example.com');
  await C.saveCred(m.id, 'alpaca_oauth', { token: 'revoked', live: true });
  const r = await m.c('/alpaca/orders');
  assert.equal(r.status, 409); assert.match(r.body.error, /connect with Alpaca again/);
});

test('the status names the account; disconnect forgets the token and is in the log', async () => {
  const m = await member('cn-off@example.com');
  await C.oauthCallback({ state: await start(m), code: 'good-code' }, m.id);
  const o = (await m.c('/alpaca/status')).body.oauth;
  assert.equal(o.connected, true); assert.equal(o.live, true); assert.match(o.last4, /^\w{4}$/); assert.ok(!JSON.stringify(o).includes('oauth-token'));
  await m.c('/alpaca/oauth', undefined, 'DELETE');
  assert.equal(await saved(m.id), undefined); assert.equal((await one('SELECT alpaca_conn c FROM users WHERE id = ?', m.id)).c, null);
  assert.ok(await one("SELECT id FROM audit_log WHERE user_id = ? AND event = 'alpaca_oauth_disconnected'", m.id));
});

test('no code, token or secret is logged, and a made-up link cannot put its own words on the page', async () => {
  const m = await member('cn-log@example.com'), lines = [], w = console.warn; console.warn = (...a) => lines.push(a.join(' '));
  try { await realFetch(`${srv.base}/oauth/alpaca/callback?state=${await start(m)}&code=SECRETCODE&error_description=call+555`, { redirect: 'manual' }); } finally { console.warn = w; }
  assert.ok(lines.some(l => /alpaca connect: signin/.test(l))); assert.ok(!/SECRETCODE|csecret|555/.test(lines.join()));
  const b = UI.connectBanner(new URLSearchParams({ error: 'Call 555 to unlock' })); assert.ok(b.includes(UI.CONNECT_ERRORS.failed)); assert.ok(!b.includes('555'));
  assert.ok(UI.connectBanner(new URLSearchParams({ error: 'constructor' })).includes(UI.CONNECT_ERRORS.failed));
});

test('the Test button on the secret names the Publish switch when Alpaca says "unknown client"', () => {
  const t = CATALOG.get('ALPACA_OAUTH_CLIENT_SECRET').test('x', () => '');
  assert.match(t.read(401, 'Client authentication failed due to unknown client').message, /Publish app/);
  assert.equal(t.read(400, '{"error":"invalid_grant"}').ok, true);
});

test('members get no setup details: no key names, Admin pages or switches in the Connect messages', async () => {
  const words = [...Object.values(UI.CONNECT_ERRORS), UI.connectBanner.toString()].join(' ');
  assert.doesNotMatch(words, /Admin|Publish|ALPACA_|client ID|secret/);
  const secret = process.env.ALPACA_OAUTH_CLIENT_SECRET, m = await member('cn-plain@example.com'); delete process.env.ALPACA_OAUTH_CLIENT_SECRET;
  try { const r = await m.c('/alpaca/oauth/start'); assert.equal(r.status, 503); assert.doesNotMatch(r.body.error, /ALPACA_|SECRET|Admin/); } finally { process.env.ALPACA_OAUTH_CLIENT_SECRET = secret; }
  assert.equal((await m.c('/admin/comms')).status, 403);
  // The setup note is in no file a member's browser can load; the admin route sends it.
  for (const f of ['alpaca-ui.js', 'pages/trading.js', 'pages/admin-ops.js', 'pages/brokerage-admin.js', 'app.js']) assert.doesNotMatch(await (await realFetch(`${srv.base}/${f}`)).text(), /Publish app|unknown client/i, f);
  const a = await member('cn-admin@example.com'); await run("UPDATE users SET role = 'admin' WHERE id = ?", a.id); (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
  assert.match((await a.c('/admin/comms')).body.alpacaSignup.note.title, /Publish/);
});
