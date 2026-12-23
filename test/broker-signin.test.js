// BRK-STATE-01: a Schwab or TradeStation sign-in can finish on any server process, once, only in the browser of
// the member who started it; failures come back as short codes, never as text from the address or the brokerage.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let mode = 'ok'; const seen = [];
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', d => (b += d)).on('end', () => {
    seen.push(req.url); res.setHeader('content-type', 'application/json');
    if (mode === 'down') { res.statusCode = 503; return res.end('{}'); }
    if (mode === 'bad') { res.statusCode = 400; return res.end('{"error_description":"secret text from the brokerage"}'); }
    if (req.url.endsWith('/token')) return res.end('{"access_token":"a","refresh_token":"r","expires_in":1800}');
    if (req.url.endsWith('/accountNumbers')) return res.end(mode === 'none' ? '[]' : '[{"accountNumber":"12345678","hashValue":"HASH"}]');
    res.end('{"Accounts":[{"AccountType":"Margin","AccountID":"TS1"}]}');
  });
});
await new Promise(r => mock.listen(0, r)); const at = `http://127.0.0.1:${mock.address().port}`;
Object.assign(process.env, { SCHWAB_APP_KEY: 'k', SCHWAB_APP_SECRET: 's', SCHWAB_AUTH_URL: at, SCHWAB_BASE_URL: at, TRADESTATION_CLIENT_ID: 'c', TRADESTATION_CLIENT_SECRET: 's', TRADESTATION_AUTH_URL: at, TRADESTATION_BASE_URL: at });
const { serve } = await import('./client.js');
const { one, all, run } = await import('../src/core/db.js');
const { getExtCred } = await import('../src/ext/brokers.js');
const { oauthCallback } = await import('../src/ext/routes.js');
const { WHY } = await import('../public/pages/brokers.js');
let srv; before(async () => { srv = await serve(); await srv.client().signup('bs-first@example.com'); }); after(() => { srv.close(); mock.close(); });
const member = async e => { const c = srv.client(); await c.signup(e); return { c, id: (await one('SELECT id FROM users WHERE email = ?', e)).id }; };
const start = async (m, id, body = {}) => new URL((await m.c(`/brokerages/${id}/start`, body)).body.url).searchParams.get('state');
const finish = async (id, query, user) => { let to; await oauthCallback({ path: `/oauth/${id}/callback`, query, user: user && { id: user.id }, ip: '::1' }, { set() { return this; }, redirect: u => { to = u; } }); return to.split('?')[1]; };

test('the state is in the database, hashed, for one brokerage, used once and gone after 10 minutes', async () => {
  const m = await member('bs-a@example.com'), state = await start(m, 'schwab'), rows = await all('SELECT * FROM connect_states WHERE user_id = ?', m.id);
  assert.equal(rows[0].env, 'schwab'); assert.ok(!JSON.stringify(rows).includes(state));
  assert.equal(await finish('tradestation', { state, code: 'x' }, m), 'error=expired', "another brokerage's state");
  assert.equal(await finish('schwab', { state, code: 'x' }, m), 'connected=schwab'); assert.equal((await getExtCred(m.id, 'schwab')).account, 'HASH');
  assert.equal(await finish('schwab', { state, code: 'x' }, m), 'error=expired');
  const old = await start(m, 'schwab'); await run('UPDATE connect_states SET created_at = created_at - 700000 WHERE user_id = ?', m.id);
  assert.equal(await finish('schwab', { state: old, code: 'x' }, m), 'error=expired');
  const { oauthCallback: alpaca } = await import('../src/alpaca/connections.js');
  await assert.rejects(alpaca({ state: await start(m, 'schwab'), code: 'x' }, m.id), e => e.code === 'expired', "Alpaca can't use it either");
});

test("a signed-out browser or someone else can't finish it; the member still can; the simulator choice is kept", async () => {
  const a = await member('bs-b@example.com'), b = await member('bs-c@example.com'), state = await start(a, 'tradestation', { sim: true }), n = seen.length;
  const r = await fetch(`${srv.base}/oauth/tradestation/callback?state=${state}&code=x`, { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/app#/brokers?error=signin'); assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(await finish('tradestation', { state, code: 'x' }, b), 'error=other'); assert.equal(seen.length, n, 'the brokerage was never asked');
  assert.equal(await getExtCred(b.id, 'tradestation'), null);
  assert.equal(await finish('tradestation', { state, code: 'x' }, a), 'connected=tradestation');
  const c = await getExtCred(a.id, 'tradestation'); assert.equal(c.sim, true); assert.equal(c.live, false);
});

test('every failure is a known code with plain words, and nothing is saved', async () => {
  const m = await member('bs-d@example.com'), go = async (q, how = 'ok') => { mode = how; try { return (await finish('schwab', { state: await start(m, 'schwab'), ...q }, m)).slice(6); } finally { mode = 'ok'; } };
  assert.equal(await go({ error: 'access_denied', error_description: '<b>call this number</b>' }), 'denied'); assert.equal(await go({ error: 'zzz' }), 'failed'); assert.equal(await go({}), 'failed'); assert.equal(await go({ code: ['a', 'b'] }), 'failed');
  assert.equal(await go({ code: 'x' }, 'bad'), 'failed'); assert.equal(await go({ code: 'x' }, 'down'), 'busy'); assert.equal(await go({ code: 'x' }, 'none'), 'noaccess');
  assert.equal(await getExtCred(m.id, 'schwab'), null);
  for (const k of ['denied', 'expired', 'signin', 'other', 'busy', 'noaccess', 'failed']) assert.ok(WHY[k], k);
});

test('an account linked by another process shows within seconds, not a minute', async () => {
  const { tableCache } = await import('../src/core/memo.js'); let row, loads = 0; const c = tableCache({ tables: ['t'], ttl: 60e3, missTtl: 40 }), get = () => c.get('k', 1, async () => { loads++; return row; });
  assert.equal(await get(), undefined); row = { blob: 'x' }; assert.equal(await get(), undefined, 'remembered for a moment'); await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(await get(), { blob: 'x' }); await new Promise(r => setTimeout(r, 60)); await get(); assert.equal(loads, 2, 'a found row keeps the full time');
});
