// AKO-01: firms linked through Akoya, against a stand-in for Akoya's sign-in and data servers.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';
import { all, one, run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import * as K from '../src/wealth/akoya.js';

const jwt = (n, sec) => `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + sec, n })).toString('base64url')}.s`;
const F = { life: 900, n: 0, refresh: null, seen: [], dead: false, next: null, data: 200 };
const ACCOUNTS = [
  { investmentAccount: { accountId: 'inv-1', accountNumber: '123456789', accountNumberDisplay: '*****6789', accountType: 'IRA', nickname: 'My IRA', currentValue: 1500.5, balanceAsOf: '2026-12-24T00:00:00Z', holdings: [{ symbol: 'vti', units: 4, marketValue: 1200, currentUnitPrice: 300 }, { description: 'Stable Value Fund', units: 300.5, marketValue: 300.5 }] } },
  { depositAccount: { accountId: 'dep-1', accountNumberDisplay: '...7054', productName: 'Checking Plus', accountType: 'CHECKING', currentBalance: 250 } },
];
const fake = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c; const q = new URLSearchParams(body), u = new URL(req.url, 'http://x');
  const say = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); }; F.seen.push({ path: u.pathname, q, auth: req.headers.authorization, search: u.search });
  if (u.pathname === '/token') {
    if (q.get('grant_type') === 'authorization_code' ? q.get('code') !== 'good' : F.dead || q.get('refresh_token') !== F.refresh) return say(400, { error: 'invalid_grant' });
    await new Promise(r => setTimeout(r, 30));
    F.refresh = 'refresh-' + ++F.n; F.id = jwt(F.n, F.life); return say(200, { id_token: F.id, refresh_token: F.refresh });
  }
  if (u.pathname === '/revoke') return say(200, {});
  if (req.headers.authorization !== `Bearer ${F.id}`) return say(401, { code: 602 });
  if (F.data !== 200) return say(F.data, {});
  if (u.searchParams.get('page')) return say(200, { accounts: [ACCOUNTS[1]] });
  say(200, F.next ? { accounts: [ACCOUNTS[0]], links: { next: { href: F.next } } } : { accounts: ACCOUNTS });
}).listen(0); await new Promise(r => fake.once('listening', r));
const base = `http://127.0.0.1:${fake.address().port}`;
Object.assign(process.env, { AKOYA_IDP_URL: base, AKOYA_DATA_URL: base });
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('ako-owner@example.com');
const member = srv.client(); await member.signup('ako-member@example.com');
const other = srv.client(); await other.signup('ako-other@example.com');
const user = async e => one('SELECT * FROM users WHERE email = ?', e);
const jane = await user('ako-member@example.com'), owner = await user('ako-owner@example.com');
const start = async c => new URL((await c('/akoya/start', { provider: 'fid' })).body.url).searchParams.get('state');
const prod = () => Object.assign(process.env, { AKOYA_CLIENT_ID: 'cid', AKOYA_CLIENT_SECRET: 'top-secret', AKOYA_ENV: 'production', AKOYA_PROVIDERS: 'fid=Fidelity, bad id=No, x=, <b>=Y' });

test('off: members see nothing; test accounts are for admins only and never in the net worth', async () => {
  assert.equal((await member('/money')).body.firms, null); assert.equal((await member('/akoya/start', { provider: 'mikomo' })).status, 403);
  Object.assign(process.env, { AKOYA_CLIENT_ID: 'cid', AKOYA_CLIENT_SECRET: 'top-secret', AKOYA_ENV: 'sandbox' });
  await siteSet('legalGates', { linkedInvestments: { on: true } });
  assert.equal((await member('/money')).body.firms, null, 'made-up accounts never reach a member');
  const r = await admin('/akoya/start', { provider: 'mikomo' }); assert.equal(r.status, 200);
  await K.finish(owner, { code: 'good', state: new URL(r.body.url).searchParams.get('state') });
  const m = (await admin('/money')).body; assert.equal(m.firms.test, true); assert.equal(m.firms.links[0].accounts.length, 2); assert.equal(m.parts.investmentsElsewhere, 0);
  await siteSet('legalGates', {}); prod();
  assert.equal((await member('/money')).body.firms, null, 'the switch is needed in production too');
});
test('linking: the firm\'s own page, a state tied to the member, and accounts in the net worth', async () => {
  await siteSet('legalGates', { linkedInvestments: { on: true } });
  const v = (await member('/money')).body.firms; assert.deepEqual(v.providers, [{ id: 'fid', name: 'Fidelity' }]); assert.doesNotMatch(JSON.stringify(v), /secret|AKOYA|cid/i);
  assert.equal((await member('/akoya/start', { provider: 'mikomo' })).status, 400);
  const u = new URL((await member('/akoya/start', { provider: 'fid' })).body.url), q = u.searchParams;
  assert.deepEqual([u.pathname, q.get('connector'), q.get('response_type'), q.get('scope')], ['/auth', 'fid', 'code', 'openid offline_access profile']); assert.doesNotMatch(u.href, /top-secret/);
  const state = q.get('state');
  await assert.rejects(K.finish(owner, { code: 'good', state }), /expired/, "another person's sign-in is refused");
  await assert.rejects(K.finish(jane, { code: 'good', state: state.slice(0, -2) + (state.endsWith('xx') ? 'yy' : 'xx') }), /expired/);
  await assert.rejects(K.finish(jane, { code: 'wrong', state }), /did not accept/);
  assert.equal(await K.finish(jane, { code: 'good', state }), 'Fidelity');
  const t = F.seen.filter(x => x.path === '/token').at(-1); assert.match(t.auth, /^Basic /); assert.match(t.q.get('redirect_uri'), /\/oauth\/akoya\/callback$/);
  assert.match(F.seen.at(-1).search, /mode=standard/); assert.equal(F.seen.at(-1).path, '/accounts/v3/fid');
  const m = (await member('/money')).body; assert.equal(m.parts.investmentsElsewhere, 1500.5); assert.equal(m.parts.cash, 250);
  const a = m.firms.links[0].accounts[0]; assert.equal(a.mask, '6789'); assert.equal(a.holdings[0].symbol, 'VTI'); assert.equal(a.holdings[1].name, 'Stable Value Fund');
  const row = await one('SELECT * FROM akoya_links WHERE user_id = ?', jane.id); assert.doesNotMatch(row.token + row.accounts, /refresh-|"VTI"|6789"/); assert.doesNotMatch(JSON.stringify(m), /123456789|refresh-/);
  assert.equal((await other('/money')).body.firms.links.length, 0); assert.equal((await other('/akoya/' + row.id, undefined, 'DELETE')).status, 404);
  await K.finish(jane, { code: 'good', state: await start(member) }); assert.equal((await all('SELECT id FROM akoya_links WHERE user_id = ?', jane.id)).length, 1, 'the same accounts are not counted twice');
});
test('refresh: a token is used once even with two runs at a time; pages stay on Akoya\'s address; an ended access asks to reconnect', async () => {
  const { id } = await one('SELECT id FROM akoya_links WHERE user_id = ?', jane.id);
  F.life = 5; await K.finish(jane, { code: 'good', state: await start(member) }); const cur = (await one('SELECT id FROM akoya_links WHERE user_id = ?', jane.id)).id; assert.notEqual(cur, id);
  const used = () => F.seen.filter(x => x.q.get('grant_type') === 'refresh_token').length, n = used();
  const both = await Promise.all([K.refreshLink(cur, true), K.refreshLink(cur, true)]); assert.deepEqual(both.sort(), [false, true]); assert.equal(used() - n, 1);
  F.next = '/accounts/v3/fid?page=2'; assert.equal(await K.refreshLink(cur, true), true); assert.equal((await K.akoyaView(jane)).links[0].accounts.length, 2);
  F.next = 'https://evil.example/steal'; assert.equal(await K.refreshLink(cur, true), true); assert.equal((await K.akoyaView(jane)).links[0].accounts.length, 1); F.next = null;
  F.data = 500; assert.equal(await K.refreshLink(cur, true), false); assert.equal((await K.akoyaView(jane)).links[0].status, 'ok', 'an outage keeps the last numbers'); F.data = 200;
  F.dead = true; assert.equal(await K.refreshLink(cur, true), false); assert.equal((await K.akoyaView(jane)).links[0].status, 'reconnect'); F.dead = false;
  F.life = 900; await K.finish(jane, { code: 'good', state: await start(member) }); const l = (await K.akoyaView(jane)).links; assert.equal(l.length, 1); assert.equal(l[0].status, 'ok');
  assert.equal((await member('/akoya/' + l[0].id, undefined, 'DELETE')).body.ended, true); assert.equal(F.seen.at(-1).path, '/revoke'); assert.equal(F.seen.at(-1).q.get('token'), F.refresh);
  assert.equal((await member('/money')).body.parts.investmentsElsewhere, 0);
});
test('deleting an account ends the access at the firm first', async () => {
  await K.finish(jane, { code: 'good', state: await start(member) });
  await (await import('../src/core/auth.js')).deleteUserData(jane.id);
  assert.equal(F.seen.at(-1).path, '/revoke'); assert.equal((await all('SELECT id FROM akoya_links WHERE user_id = ?', jane.id)).length, 0);
});
test('coming back from another site keeps the sign-in: the callback pages read the session themselves', async () => {
  const at = (path, cookie) => fetch(srv.base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  assert.match(decodeURIComponent((await at('/oauth/akoya/callback?code=x&state=y')).headers.get('location')), /Please sign in/);
  const cookie = other.cookie();
  assert.match(decodeURIComponent((await at('/oauth/akoya/callback?error=access_denied', cookie)).headers.get('location')), /not allowed/);
  const q = await at('/oauth/quickbooks/callback?error=access_denied', cookie); assert.equal(q.status, 302); assert.match(q.headers.get('location'), /#\/tax/);
});
test('missing numbers stay missing, never zero or a partial total', () => {
  const [a, b] = K.normalize({ accounts: [{ investmentAccount: { accountId: '1', holdings: [{ symbol: 'A', units: 1, marketValue: 5 }, { symbol: 'B', units: 2 }] } }, { loanAccount: { accountId: '2', accountType: 'MORTGAGE', principalBalance: 9 } }, { odd: {} }, null] });
  assert.equal(a.balance, null); assert.equal(a.holdings[1].value, null); assert.deepEqual([b.type, b.subtype, b.balance], ['loan', 'mortgage', 9]);
  assert.deepEqual(K.normalize(null), []);
});
