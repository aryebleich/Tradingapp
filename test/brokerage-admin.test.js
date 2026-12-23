// ACCT-01: Admin → Brokerage accounts. Admins only; the list holds no token, key, balance or identity detail;
// a test application is a made-up person, goes to Alpaca's sandbox only, and never becomes a member's account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startMock } from './mock-alpaca.js';

const mock = await startMock();
Object.assign(process.env, { BROKER_API_KEY: 'BKEY', BROKER_API_SECRET: 'BSECRET', BROKER_BASE_URL: mock.url, ALPACA_TRADING_URL: mock.url, ALPACA_LIVE_URL: mock.liveUrl, ALPACA_OAUTH_CLIENT_ID: 'cid', ALPACA_OAUTH_CLIENT_SECRET: 'csecret', ALPACA_OAUTH_TOKEN_URL: mock.url + '/oauth/token', ALPACA_OAUTH_AUTHORIZE_URL: mock.url + '/oauth/authorize' });
const { serve } = await import('./client.js');
const A = await import('../src/admin/brokerage.js');
const { saveCred } = await import('../src/alpaca/connections.js');
const { one, all, run } = await import('../src/core/db.js');
let srv, admin, member, mid; const realFetch = globalThis.fetch;
before(async () => {
  srv = await serve();
  admin = srv.client(); await admin.signup('ba-admin@example.com'); await run("UPDATE users SET role = 'admin' WHERE email = 'ba-admin@example.com'");
  member = srv.client(); await member.signup('ba-member@example.com'); mid = (await one("SELECT id FROM users WHERE email = 'ba-member@example.com'")).id;
  (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
});
after(() => { globalThis.fetch = realFetch; srv.close(); mock.close(); });
const posts = () => mock.log.filter(r => r.path === '/v1/accounts' && r.method === 'POST');

test('members get nothing: every address is for admins', async () => {
  for (const [p, b, m] of [['', undefined, 'GET'], ['/checks', {}, 'POST'], ['/test', {}, 'POST'], ['/test/1/check', {}, 'POST'], [`/linked/${mid}/check`, {}, 'POST'], [`/linked/${mid}`, undefined, 'DELETE']]) {
    assert.equal((await member('/admin/brokerage' + p, b, m)).status, 403, p);
    assert.equal((await srv.client()('/admin/brokerage' + p, b, m)).status, 401, p);
  }
});

test('the list shows opened and linked accounts, and no secret', async () => {
  await run('INSERT INTO broker_accounts (user_id, account_id, account_number, status, created_at, updated_at) VALUES (?,?,?,?,1,1)', mid, 'acc-x', '912345678', 'ACTION_REQUIRED');
  await saveCred(mid, 'alpaca_oauth', { token: 'oauth-token-123', live: true, last4: '1950', at: 5 });
  const r = (await admin('/admin/brokerage')).body, txt = JSON.stringify(r);
  assert.deepEqual([r.totals.opened, r.totals.linked, r.totals.action], [1, 1, 1]);
  assert.equal(r.accounts.find(a => a.kind === 'opened').last4, '5678'); assert.equal(r.mode, 'sandbox');
  assert.doesNotMatch(txt, /oauth-token|912345678|csecret|BSECRET|equity|acc-x/);
});

test('check says whether Alpaca still accepts a link; unlink removes it and is in the log', async () => {
  assert.equal((await admin(`/admin/brokerage/linked/${mid}/check`, {})).body.info.title, 'Working');
  await saveCred(mid, 'alpaca_oauth', { token: 'gone', live: true });
  assert.equal((await admin(`/admin/brokerage/linked/${mid}/check`, {})).body.status, 'REFUSED');
  assert.equal((await admin(`/admin/brokerage/linked/${mid}`, undefined, 'DELETE')).status, 200);
  assert.equal(await one("SELECT 1 FROM credentials WHERE user_id = ? AND provider = 'alpaca_oauth'", mid), undefined);
  assert.ok(await one("SELECT 1 FROM audit_log WHERE event = 'admin_alpaca_unlinked'"));
  assert.equal((await admin(`/admin/brokerage/linked/${mid}`, undefined, 'DELETE')).status, 404);
  assert.equal((await admin(`/admin/brokerage/other/${mid}/check`, {})).status, 404);
});

test('a test goes to the sandbox as a made-up person, is followed to active, and belongs to no member', async () => {
  const before = (await all('SELECT user_id FROM broker_accounts')).length;
  const r = (await admin('/admin/brokerage/test', { givenName: 'Real', familyName: 'Person', ssn: '123-45-6789', email: 'real@gmail.com', phone: '+17185551234', street: '1 Real St', documents: [{ content: 'AAAA', mimeType: 'image/png' }], agreeCustomer: true, margin: true })).body;
  assert.equal(r.sent, true);
  const sent = posts().at(-1).body, s = JSON.stringify(sent);
  assert.match(sent.identity.tax_id, /^666-/); assert.match(sent.contact.email_address, /@example\.com$/); assert.equal(sent.identity.given_name, 'Test');
  assert.doesNotMatch(s, /Real|123-45|gmail|7185551234/); assert.equal(sent.documents, undefined); assert.ok(sent.agreements.some(a => a.agreement === 'margin_agreement'));
  let t; for (let i = 0; i < 4 && !t?.done; i++) t = (await admin(`/admin/brokerage/test/${r.test.id}/check`, {})).body.test;
  assert.equal(t.status, 'ACTIVE'); assert.ok(t.track.length >= 2);
  assert.equal((await all('SELECT user_id FROM broker_accounts')).length, before);
  assert.equal((await admin('/admin/brokerage/test', { agreeCustomer: false })).status, 400, 'the form rules still apply');
});

test('a test never leaves for the real Broker API, nor without keys', async () => {
  const n = posts().length, url = process.env.BROKER_BASE_URL, key = process.env.BROKER_API_KEY; let called = 0;
  for (const u of ['https://broker-api.alpaca.markets', 'https://broker-api.sandbox.alpaca.markets.evil.example', 'https://example.com']) { process.env.BROKER_BASE_URL = u; assert.equal(A.brokerMode(), 'live', u); }
  try {
    process.env.BROKER_BASE_URL = 'https://broker-api.alpaca.markets';
    globalThis.fetch = (u, o) => { if (/broker-api/.test(String(u))) called++; return realFetch(u, o); };
    const r = (await admin('/admin/brokerage/test', {})).body; assert.equal(r.sent, false); assert.match(r.message, /Nothing was sent/);
    assert.equal((await admin('/admin/brokerage/test/1/check', {})).status, 409);
    delete process.env.BROKER_API_KEY; assert.equal((await admin('/admin/brokerage/test', {})).body.mode, 'off');
  } finally { globalThis.fetch = realFetch; process.env.BROKER_BASE_URL = url; process.env.BROKER_API_KEY = key; }
  assert.equal(called, 0); assert.equal(posts().length, n);
});

test('the checks say what works, what to fix and what only a person can see', async () => {
  const answer = (signup, auth) => { globalThis.fetch = (u, o) => (/app\.alpaca\.markets\/signup/.test(String(u)) ? Promise.resolve(new Response('x', { status: signup })) : /oauth\/authorize/.test(String(u)) ? Promise.resolve(new Response(auth)) : realFetch(u, o)); };
  const run1 = async () => Object.fromEntries((await admin('/admin/brokerage/checks', {})).body.checks.map(c => [c.name, c.ok]));
  try {
    answer(200, 'Client authentication failed due to unknown client'); let c = await run1();
    assert.equal(c["Alpaca's sign-up page"], true); assert.equal(c["Connect: Alpaca's authorize page"], false);
    answer(403, '<div id=app></div>'); c = await run1();
    assert.equal(c["Alpaca's sign-up page"], null, 'a refusal to our server proves nothing'); assert.equal(c["Connect: Alpaca's authorize page"], null);
  } finally { globalThis.fetch = realFetch; }
});
