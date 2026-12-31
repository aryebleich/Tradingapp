// OWN-23: Google Play payments: the app's config, checking a purchase with Google, renewals and endings (a made-up Google).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { all, one, run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { legalGate, setLegalGate } from '../src/core/legal-gates.js';
import * as P from '../src/billing/play.js';
import { startCheckout } from '../src/billing/checkout.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), G = { subs: {}, acks: [], cancels: [], ackFails: false, down: false, signIns: 0 };
const fake = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c; const say = (s, d) => res.writeHead(s, { 'Content-Type': 'application/json' }).end(JSON.stringify(d));
  if (req.url === '/token') { const [h, b, s] = new URLSearchParams(raw).get('assertion').split('.'); assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url'))); assert.match(JSON.parse(Buffer.from(b, 'base64url')).scope, /androidpublisher$/); G.signIns++; return say(200, { access_token: 'at', expires_in: 3600 }); }
  if (G.down) return say(503, {}); assert.equal(req.headers.authorization, 'Bearer at');
  const m = req.url.match(/^\/androidpublisher\/v3\/applications\/com\.brightolio\.app\/purchases\/(subscriptionsv2|subscriptions\/(\w+))\/tokens\/([^:/]+)(:\w+)?$/); if (!m) return say(404, {});
  const s = G.subs[m[3]]; if (!s) return say(404, {});
  if (m[4] === ':acknowledge') { if (G.ackFails) return say(500, {}); G.acks.push([m[2], m[3]]); s.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'; return say(200, {}); }
  if (m[4] === ':cancel') { G.cancels.push(m[3]); return say(200, {}); }
  say(200, s);
}).listen(0); await new Promise(r => fake.once('listening', r));
const at = `http://127.0.0.1:${fake.address().port}`; Object.assign(process.env, { PLAY_API_URL: at, PLAY_TOKEN_URL: at + '/token' });
await (await import('../src/billing/prices.js')).setPrice({ email: 'test' }, { item: 'plan:pro:month', amount: 9 });
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const mk = async n => { const c = srv.client(); await c.signup(`play-${n}@example.com`); return [c, (await one('SELECT id FROM users WHERE email = ?', `play-${n}@example.com`)).id]; };
const [owner] = await mk('owner'), [jane, J] = await mk('jane'), [bob, B] = await mk('bob');
const cfg = async c => (await c('/billing/play/config')).body, plan = id => one('SELECT plan, plan_status, plan_interval, plan_renews FROM users WHERE id = ?', id), DAY = 864e5, T = n => `token-${n}-`.padEnd(40, 'x');
const buy = (n, account, more = {}) => { G.subs[T(n)] = { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', externalAccountIdentifiers: { obfuscatedExternalAccountId: account }, lineItems: [{ productId: 'pro_month', expiryTime: new Date(Date.now() + 30 * DAY).toISOString() }], ...more }; return T(n); };
const send = (c, purchaseToken, productId = 'pro_month') => c('/billing/play/verify', { productId, purchaseToken, orderId: 'GPA.1' });
const ends = (n, ms, state = 'ACTIVE') => { G.subs[T(n)].lineItems[0].expiryTime = new Date(Date.now() + ms).toISOString(); G.subs[T(n)].subscriptionState = 'SUBSCRIPTION_STATE_' + state; };

test('off by default: signed out is refused, the app gets off, a purchase is not taken', async () => {
  assert.equal((await srv.client()('/billing/play/config')).status, 401); assert.equal((await srv.client()('/billing/play/verify', {})).status, 401);
  assert.equal(legalGate('playBilling'), false); assert.deepEqual(await cfg(jane), { on: false, account: '', products: [] }); assert.deepEqual((await cfg(owner)).on, false, 'no key yet');
  assert.equal((await send(jane, T('early'))).status, 403); await assert.rejects(setLegalGate({ email: 'play-owner@example.com' }, 'playBilling', true), /PLAY_SERVICE_ACCOUNT_KEY/);
});
test('with the key saved admins can try it; members only with the switch on', async () => {
  process.env.PLAY_SERVICE_ACCOUNT_KEY = JSON.stringify({ type: 'service_account', client_email: 'play@x.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  assert.equal((await cfg(jane)).on, false); assert.equal((await cfg(owner)).on, true); assert.equal((await send(jane, T('early'))).status, 403);
  await siteSet('legalGates', { playBilling: { on: true } }); const c = await cfg(jane); assert.equal(c.on, true); assert.ok(c.products.some(p => p.id === 'pro_month' && p.plan === 'pro' && p.interval === 'month' && p.name)); assert.ok(!c.products.some(p => p.id === 'pro_year'), 'no yearly price in Admin → Prices');
  assert.ok(c.account.length <= 64); assert.equal((await cfg(jane)).account, c.account); assert.notEqual((await cfg(bob)).account, c.account); assert.doesNotMatch(JSON.stringify(c), /example\.com|gserviceaccount|PRIVATE/);
});
test('a purchase is checked with Google, turns the plan on once and is acknowledged', async () => {
  const a = (await cfg(jane)).account, t = buy('j1', a); let r = await send(bob, t); assert.equal(r.status, 403); assert.equal((await plan(B)).plan, 'free');
  r = await send(jane, t); assert.deepEqual([r.status, r.body], [200, { plan: 'pro' }]); assert.deepEqual(G.acks, [['pro_month', t]]);
  const p = await plan(J); assert.equal(p.plan, 'pro'); assert.equal(p.plan_status, 'active'); assert.equal(p.plan_interval, 'month'); assert.ok(p.plan_renews > Date.now() + 29 * DAY);
  assert.equal((await send(jane, t)).body.plan, 'pro'); assert.equal(G.acks.length, 1); assert.equal((await all('SELECT * FROM play_subs')).length, 1); assert.equal((await all('SELECT * FROM plan_changes WHERE user_id = ?', J)).length, 1); assert.deepEqual(await plan(J), p);
  assert.equal((await send(bob, t)).status, 403); assert.doesNotMatch(JSON.stringify(await all('SELECT * FROM play_subs')), /token-j1/); assert.equal(G.signIns, 1);
});
test('what is refused: made-up, unfinished, ended, nobody\'s, another product; Google down says try again', async () => {
  const b = (await cfg(bob)).account; assert.equal((await send(bob, T('nope'))).status, 400); assert.equal((await send(bob, 'x')).status, 400); assert.equal((await send(bob, { a: 1 })).status, 400); assert.equal((await send(bob, T('b0'), 'gold')).status, 400);
  assert.equal((await send(bob, buy('b1', b, { subscriptionState: 'SUBSCRIPTION_STATE_PENDING' }))).status, 409); assert.equal((await send(bob, buy('b2', b, { subscriptionState: 'SUBSCRIPTION_STATE_ON_HOLD' }))).status, 409); buy('b3', b); ends('b3', -DAY, 'CANCELED'); assert.equal((await send(bob, T('b3'))).status, 409);
  assert.equal((await send(bob, buy('b4', undefined))).status, 403); assert.equal((await send(bob, buy('b5', b), 'pro_year')).status, 400);
  G.down = true; const r = await send(bob, T('b5')); G.down = false; assert.equal(r.status, 503); assert.doesNotMatch(r.body.error, /token|http/i); assert.equal((await plan(B)).plan, 'free'); assert.equal(G.acks.length, 1);
});
test('never charged twice: Stripe is closed to a Play payer, and Play to a Stripe payer', async () => {
  await assert.rejects(startCheckout(await one('SELECT * FROM users WHERE id = ?', J), { plan: 'pro' }), /Google Play/); const m = (await jane('/billing/manage')).body; assert.equal(m.play.name, 'Pro'); assert.equal(m.play.renews, true);
  const b = (await cfg(bob)).account; await run("UPDATE users SET plan = 'pro', plan_status = 'active', stripe_customer = 'cus_b' WHERE id = ?", B);
  assert.equal((await cfg(bob)).on, false); const r = await send(bob, buy('b6', b)); assert.equal(r.status, 409); assert.match(r.body.error, /refunds/); assert.equal(G.acks.length, 1); assert.equal((await one('SELECT COUNT(*) n FROM play_subs WHERE user_id = ?', B)).n, 0);
  await run("UPDATE users SET plan = 'free', plan_status = 'canceled' WHERE id = ?", B); G.ackFails = true; assert.equal((await send(bob, T('b6'))).status, 200); G.ackFails = false; assert.equal(await P.runPlay(Date.now() + 20 * 60e3), 1); assert.deepEqual(G.acks.at(-1), ['pro_month', T('b6')]);
});
test('renewed, canceled, ended: read from Google; an outage does not take the plan away', async () => {
  const due = () => run('UPDATE play_subs SET next_at = 0, checked_at = 0'); ends('j1', 60 * DAY); await due(); await P.runPlay(); assert.ok((await plan(J)).plan_renews > Date.now() + 59 * DAY);
  ends('j1', 5 * DAY, 'CANCELED'); await due(); await P.runPlay(); assert.equal((await plan(J)).plan, 'pro'); assert.equal((await jane('/billing/manage')).body.play.renews, false);
  G.down = true; await due(); await P.runPlay(Date.now() + 6 * DAY); assert.equal((await plan(J)).plan, 'pro'); await due(); await P.runPlay(Date.now() + 13 * DAY); assert.equal((await plan(J)).plan, 'free'); G.down = false;
  await due(); await P.runPlay(); assert.equal((await plan(J)).plan, 'pro', 'back when Google answers'); ends('j1', -1000, 'EXPIRED'); await due(); await P.runPlay(); assert.deepEqual([(await plan(J)).plan, (await plan(J)).plan_status], ['free', 'canceled']);
  assert.equal((await one('SELECT ended FROM play_subs WHERE user_id = ?', J)).ended, 1);
});
test('a changed purchase replaces the old one; deleting the account cancels at Google', async () => {
  const a = (await jane('/billing/play/config?trial=1')).body.account; await send(jane, buy('j2', a)); await send(jane, buy('j3', a, { linkedPurchaseToken: T('j2') })); ends('j2', -1000, 'EXPIRED'); await run('UPDATE play_subs SET next_at = 0, checked_at = 0'); await P.runPlay(); assert.equal((await plan(J)).plan, 'pro');
  await (await import('../src/core/auth.js')).deleteUserData(J); assert.deepEqual(G.cancels, [T('j3')]); assert.equal((await one('SELECT COUNT(*) n FROM play_subs WHERE user_id = ?', J)).n, 0);
});
test('a broken or wrong key file is no key', () => { for (const k of ['', 'x', '{}', JSON.stringify({ type: 'service_account', client_email: 'a@evil.com', private_key: 'x' })]) assert.equal(P.account(k), null); });
