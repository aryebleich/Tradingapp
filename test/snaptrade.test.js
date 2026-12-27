// SNAP-01: more brokers through SnapTrade, against a fake SnapTrade that checks every request's signature.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { one, all, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import * as S from '../src/ext/snaptrade.js';

const KEY = 'consumer-key-very-secret', mac = t => crypto.createHmac('sha256', KEY).update(t).digest('base64');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const F = { users: {}, conns: {}, accounts: {}, calls: [], placed: 0, impact: 200, bad: 0, place: 'EXECUTED', down: false };
const fake = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const u = new URL(req.url, 'http://x'), q = u.searchParams, body = raw ? JSON.parse(raw) : null, say = (s, d) => res.writeHead(s, { 'Content-Type': 'application/json' }).end(JSON.stringify(d));
  F.calls.push([req.method, u.pathname, body]);
  if (req.headers.signature !== S.signature(body, u.pathname, u.search.slice(1), KEY) || q.get('clientId') !== 'CID') { F.bad++; return say(401, { detail: 'Invalid signature' }); }
  if (F.down) return say(503, {});
  const me = q.get('userId'), acct = u.pathname.match(/^\/accounts\/([^/]+)\/(.*)$/);
  if (u.pathname === '/brokerages') return say(200, [['VANGUARD', 'Vanguard', false], ['ALPACA', 'Alpaca', true], ['WEBULL', 'Webull', true], ['FIDELITY', 'Fidelity', false], ['OLD', 'Old', true, false]].map(([slug, name, t, on = true]) => ({ slug, name, allows_trading: t, enabled: on })));
  if (u.pathname === '/snapTrade/partners') return say(200, { name: 'Test partner' });
  if (u.pathname === '/snapTrade/registerUser') { F.users[body.userId] = 'sec-' + body.userId; return say(200, { userId: body.userId, userSecret: F.users[body.userId] }); }
  if (u.pathname === '/snapTrade/deleteUser') { delete F.users[me]; return say(200, { status: 'deleted' }); }
  if (!F.users[me] || q.get('userSecret') !== F.users[me]) return say(401, { detail: 'no such user' });
  if (u.pathname === '/snapTrade/login') return say(200, { redirectURI: 'https://app.snaptrade.com/portal?x=1' });
  if (u.pathname === '/authorizations') return say(200, F.conns[me] || []);
  if (u.pathname === '/accounts/all') return say(200, { results: F.accounts[me] || [] });
  if (u.pathname.startsWith('/connection/')) { F.conns[me] = F.conns[me].filter(c => !u.pathname.endsWith(c.id)); return say(200, {}); }
  if (u.pathname === '/trade/impact') return F.impact === 200 ? say(200, { trade: { id: id(900) }, trade_impacts: [{ estimated_commission: 1.5, remaining_cash: 700 }], combined_remaining_balance: { cash: 700 } }) : say(F.impact, { detail: 'Impact is not supported' });
  if (u.pathname.startsWith('/trade/')) { F.placed++; return F.place ? say(200, { brokerage_order_id: 'ord-' + F.placed, status: F.place, execution_price: '101.25' }) : say(504, {}); }
  if (acct?.[2] === 'balances/v2') return say(200, { net_value: { amount: '5000.00', currency: 'USD' }, cash: [{ currency: 'USD', amount: '1000.00' }], buying_power: [{ currency: 'USD', amount: '900.00' }] });
  if (acct?.[2] === 'positions/all') return say(200, { results: [{ instrument: { kind: 'stock', symbol: 'AAPL' }, units: '5', price: '200', cost_basis: '150' }, { instrument: { kind: 'option', symbol: 'AAPL  270115C00200000', multiplier: '100' }, units: '1', price: '2', cost_basis: '1' }] });
  if (acct?.[2] === 'orders/all') return say(200, { results: [{ brokerage_order_id: 'o1', status: 'PENDING', order_type: { kind: 'limit', limit_price: '90' }, total_quantity: '2', legs: [{ action: 'BUY', instrument: { kind: 'stock', symbol: 'MSFT' } }] }] });
  if (acct?.[2] === 'symbols') return say(200, [{ id: id(501), symbol: body.substring + 'X' }, ...(body.substring === 'ZZZZ' ? [] : [{ id: id(500), symbol: body.substring, currency: { code: 'USD' } }])]);
  if (acct?.[2] === 'trading/cancel') return say(200, { brokerage_order_id: body.brokerage_order_id });
  say(404, {});
}).listen(0); await new Promise(r => fake.once('listening', r));
process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`;
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('snap-owner@example.com');
const member = srv.client(); await member.signup('snap-member@example.com');
const other = srv.client(); await other.signup('snap-other@example.com');
const user = e => one('SELECT * FROM users WHERE email = ?', e), jane = await user('snap-member@example.com'), bob = await user('snap-other@example.com');
const plan = (u, p) => run("UPDATE users SET plan = ?, plan_status = 'active' WHERE id = ?", p, u.id);
const keys = () => Object.assign(process.env, { SNAPTRADE_CLIENT_ID: 'CID', SNAPTRADE_CONSUMER_KEY: KEY });
const uidOf = async u => (await one('SELECT uid FROM snap_users WHERE user_id = ?', u.id)).uid;
const conn = (n, slug = 'WEBULL', type = 'trade', disabled = false) => ({ id: id(n), type, disabled, brokerage: { slug, name: slug === 'WEBULL' ? 'Webull' : 'Fidelity' } });
const acc = (n, c) => ({ kind: 'investment', id: id(n), connection_id: id(c), display_name: 'Individual', masked_account_number: '****1234', is_paper: false });
const start = async (c, broker = 'WEBULL', access = 'trade') => { const r = await c('/snaptrade/start', { broker, access }); assert.equal(r.status, 200, JSON.stringify(r.body)); return new URL(F.calls.at(-1)[2].customRedirect).searchParams.get('snap'); };
const finish = (c, state, n, status = 'SUCCESS') => c('/snaptrade/finish', { state, status, connection: n ? id(n) : '' });
let A; // the member's linked account

test('off: nothing without keys, admins only with keys, and the switch needs the keys', async () => {
  await plan(jane, 'pro'); await plan(bob, 'pro');
  assert.deepEqual((await admin('/snaptrade')).body, { on: false });
  assert.match((await admin('/admin/security/legal-gates/snapTrade', { on: true }, 'PUT')).body.error, /keys/i);
  keys();
  assert.deepEqual((await member('/snaptrade')).body, { on: false }); assert.equal((await member('/snaptrade/start', { broker: 'WEBULL' })).status, 403);
  const a = (await admin('/snaptrade')).body; assert.equal(a.on, true); assert.match(a.note, /Only admins/);
  assert.equal((await member('/admin/snaptrade')).status, 403);
  const t = (await admin('/admin/snaptrade/test', {})).body; assert.equal(t.test.ok, true); assert.match(t.test.text, /3 brokers can be linked, 1 of them/); assert.doesNotMatch(JSON.stringify(t), /very-secret/);
});
test('Pro only; brokers with a direct link are left out; view-only brokers cannot be linked to trade', async () => {
  await siteSet('legalGates', { snapTrade: { on: true } });
  await plan(jane, 'free'); const r = await member('/snaptrade/start', { broker: 'WEBULL' }); assert.equal(r.status, 402); assert.equal(r.body.upgrade, true); assert.equal((await member('/snaptrade')).body.paid, false);
  await plan(jane, 'pro');
  const v = (await member('/snaptrade')).body; assert.deepEqual(v.brokers.map(b => b.slug), ['FIDELITY', 'WEBULL', 'VANGUARD']); assert.equal(v.note, undefined); assert.doesNotMatch(JSON.stringify(v), /SNAPTRADE|secret|CID/);
  assert.equal((await member('/snaptrade/start', { broker: 'ALPACA' })).status, 400); assert.equal((await member('/snaptrade/start', { broker: 'FIDELITY', access: 'trade' })).status, 400);
});
test('linking counts only in the browser of the member who started it', async () => {
  const state = await start(member), uid = await uidOf(jane), login = F.calls.at(-1)[2];
  assert.equal(login.connectionType, 'trade'); assert.match(uid, /^[0-9a-f-]{36}$/); assert.doesNotMatch(JSON.stringify(F.calls), /@example/);
  assert.doesNotMatch((await one('SELECT secret FROM snap_users WHERE user_id = ?', jane.id)).secret, /sec-/);
  assert.equal((await finish(member, state, 1)).body.wait, true, 'not listed at SnapTrade yet: ask again');
  F.conns[uid] = [conn(1)]; F.accounts[uid] = [acc(11, 1)];
  await S.sync(jane.id); // the webhook arrives first
  assert.deepEqual((await member('/snaptrade')).body.links, []); assert.ok(!(await member('/accounts?all=1')).body.some(a => a.manual));
  assert.equal((await finish(other, state, 1)).body.wait, true); assert.equal((await finish(member, state, 0)).status, 409); // used up without a connection
  const again = await start(member); assert.equal((await finish(member, again, 1)).body.ok, true);
  assert.equal((await finish(member, again, 1)).status, 409, 'a state works once');
  const l = (await member('/accounts?all=1')).body.find(a => a.manual); A = l.id;
  assert.equal(l.name, 'Webull …1234'); assert.ok(!(await member('/accounts')).body.some(a => a.manual), 'automation pickers never list it');
  // A sign-in that never came back is removed after half an hour, also at SnapTrade.
  F.conns[uid].push(conn(2)); await S.sync(jane.id); await run('UPDATE snap_conns SET created_at = 1 WHERE id = ?', id(2)); await S.snapUpkeep(); assert.deepEqual(F.conns[uid].map(c => c.id), [id(1)]);
});
test('balances and holdings; nobody else can read or trade the account', async () => {
  const s = (await member('/account?account=' + A)).body; assert.equal(s.equity, 5000); assert.equal(s.buyingPower, 900);
  assert.deepEqual(s.positions.map(p => [p.symbol, p.value, p.pnl]), [['AAPL', 1000, 250], ['AAPL270115C00200000', 200, 100]]);
  assert.equal((await member('/orders?account=' + A)).body[0].canCancel, true);
  assert.equal((await other('/account?account=' + A)).status, 409); assert.equal((await other('/orders', { account: A, symbol: 'AAPL', side: 'buy', qty: 1 })).status, 409);
  assert.equal((await other('/snaptrade/cancel', { account: A, id: 'o1' })).status, 409); assert.equal((await other('/snaptrade/' + id(1), undefined, 'DELETE')).status, 404);
  assert.equal((await member('/snaptrade/cancel', { account: A, id: 'o1' })).body.ok, true);
});
const buy = (o = {}) => member('/orders', { account: A, symbol: 'AAPL', side: 'buy', qty: 2, type: 'limit', limit_price: 100, ...o });
test('an order is reviewed first and sent once, exactly as confirmed', async () => {
  const r = await buy(); assert.equal(r.status, 409); assert.equal(F.placed, 0);
  const v = r.body.snapReview; assert.deepEqual([v.amount, v.fees, v.total, v.cash, v.live], ['$200.00', '$1.50', '$201.50', '$700.00', true]);
  assert.equal((await other('/orders', { account: A, snapConfirm: v.token })).status, 409);
  const sent = (await Promise.all([1, 2].map(() => buy({ symbol: 'TSLA', qty: 999, snapConfirm: v.token })))); assert.deepEqual(sent.map(x => x.status).sort(), [200, 409]); assert.equal(F.placed, 1);
  const ok = sent.find(x => x.status === 200).body; assert.deepEqual([ok.symbol, ok.qty, ok.status, ok.price], ['AAPL', 2, 'filled', 101.25]); assert.equal(F.calls.findLast(c => c[1].startsWith('/trade/'))[1], '/trade/' + id(900));
  assert.equal((await buy({ snapPreview: { id: 'x', body: '{}' }, snapConfirm: undefined })).body.snapReview?.symbol, 'AAPL', 'a made-up preview is ignored'); assert.equal(F.placed, 1);
  const old = (await buy()).body.snapReview.token; await run('UPDATE snap_previews SET exp = 1'); assert.match((await buy({ snapConfirm: old })).body.error, /out of date/);
});
test('refused: more than held, unknown symbols, fractions, stops, a locked account and every automation', async () => {
  assert.match((await buy({ side: 'sell', qty: 6 })).body.error, /up to 5/); assert.match((await buy({ side: 'sell', symbol: 'MSFT', qty: 1 })).body.error, /do not own/);
  assert.equal((await buy({ symbol: 'ZZZZ' })).status, 404); assert.match((await buy({ qty: 1.5 })).body.error, /whole shares/); assert.equal((await buy({ type: 'stop', stop_price: 5 })).status, 400);
  const { placeOrder } = await import('../src/trading/brokers.js');
  for (const src of ['library', 'agent', 'sms', 'manual', 'close-all']) await assert.rejects(placeOrder(jane.id, A, { symbol: 'AAPL', side: 'buy', qty: 1 }, src), /confirm every order/);
  assert.equal((await member('/positions/close-all', { account: A, confirmWord: 'CLOSE' })).status, 409);
  const v = (await buy()).body.snapReview; const { setSetting } = await import('../src/core/settings.js');
  await setSetting(jane.id, 'lock', { on: true }); assert.match((await buy({ snapConfirm: v.token })).body.error, /locked/, 'guardrails run again at the confirm'); await setSetting(jane.id, 'lock', { on: false });
  assert.equal(F.placed, 1);
});
test('no estimate from the broker is said plainly; no answer is never sent twice', async () => {
  F.impact = 400; const v = (await buy()).body.snapReview; assert.equal(v.fees, null); assert.match(v.note, /no estimate.*not known/);
  assert.equal((await buy({ snapConfirm: v.token })).status, 200); const c = F.calls.findLast(x => x[1] === '/trade/place'); assert.equal(c[2].units, 2); assert.match(c[2].client_order_id, /-/);
  F.impact = 200; F.place = null; const n = F.placed, w = (await buy()).body.snapReview, r = await buy({ snapConfirm: w.token }); assert.equal(r.status, 502); assert.match(r.body.error, /may or may not/);
  assert.equal((await buy({ snapConfirm: w.token })).status, 409); assert.equal(F.placed, n + 1); F.place = 'REJECTED';
  const x = (await buy()).body.snapReview; assert.match((await buy({ snapConfirm: x.token })).body.error, /refused/); F.place = 'EXECUTED';
});
test('webhooks: only signed, fresh messages, each once; a broken link asks for a new sign-in', async () => {
  const uid = await uidOf(jane), hook = (d, sig) => fetch(srv.base + '/webhooks/snaptrade', { method: 'POST', headers: { 'Content-Type': 'application/json', Signature: sig ?? mac(JSON.stringify(d)) }, body: JSON.stringify(d) }).then(r => r.status);
  const d = { webhookId: 'w1', clientId: 'CID', userId: uid, eventType: 'CONNECTION_BROKEN', eventTimestamp: new Date().toISOString() };
  assert.equal(await hook(d, 'nope'), 401); assert.equal(await hook({ ...d, eventTimestamp: '2020-01-01T00:00:00Z' }), 401); assert.equal(await hook({ ...d, clientId: 'X' }), 401);
  F.conns[uid] = [conn(1, 'WEBULL', 'trade', true)]; assert.equal(await hook(d), 200);
  for (let i = 0; i < 40 && !(await one('SELECT disabled d FROM snap_conns WHERE id = ?', id(1))).d; i++) await new Promise(r => setTimeout(r, 25));
  assert.equal((await member('/snaptrade')).body.links[0].broken, true); assert.match((await buy()).body.error, /sign in again/);
  const n = F.calls.length; assert.equal(await hook(d), 200); await new Promise(r => setTimeout(r, 60)); assert.equal(F.calls.length, n, 'a repeat does nothing');
  // Signing in again makes a new link and the broken one goes.
  const st = await start(member); F.conns[uid].push(conn(3)); F.accounts[uid] = [acc(13, 3)]; assert.equal((await finish(member, st, 3)).body.ok, true);
  assert.deepEqual((await member('/snaptrade')).body.links.map(l => [l.id, l.broken]), [[id(3), false]]); assert.deepEqual(F.conns[uid].map(c => c.id), [id(3)]);
});
test('leaving: Pro ends, the account is deleted, and what SnapTrade did not delete is tried again', async () => {
  const uid = await uidOf(jane); await plan(jane, 'free'); await S.snapUpkeep(); assert.ok(F.users[uid], 'a few days to renew');
  assert.ok(!(await member('/accounts?all=1')).body.some(a => a.manual));
  F.down = true; await S.snapUpkeep(now() + 4 * 864e5); assert.ok(F.users[uid]); assert.equal((await all('SELECT * FROM snap_gone')).length, 1);
  F.down = false; await S.snapUpkeep(); assert.ok(!F.users[uid]); assert.equal((await all('SELECT * FROM snap_gone')).length, 0); assert.equal((await all('SELECT * FROM snap_accounts')).length, 0);
  await start(other); const bid = await uidOf(bob); const { deleteUserData } = await import('../src/core/auth.js'); await deleteUserData(bob.id); assert.ok(!F.users[bid]);
  assert.equal(F.bad, 0, 'every request was signed');
});
