// OWN-23, second part: Google's signed notifications, one free trial per person, the key as a file, and the yearly suggestion.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { checkFormat } from '../src/core/key-format.js';
import { amountOf, setPrice } from '../src/billing/prices.js';
import * as P from '../src/billing/play.js';
import * as N from '../src/billing/playpush.js';

const pair = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), play = pair(), goog = pair(), evil = pair(), DAY = 864e5;
const G = { subs: {}, reads: 0, down: false, certsDown: false, certReads: 0 };
const fake = http.createServer(async (req, res) => {
  for await (const c of req) void c; const say = (s, d) => res.writeHead(s, { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=100' }).end(JSON.stringify(d));
  if (req.url === '/certs') { G.certReads++; return G.certsDown ? say(500, {}) : say(200, { keys: [{ ...goog.publicKey.export({ format: 'jwk' }), kid: 'g1', use: 'sig' }] }); }
  if (req.url === '/token') return say(200, { access_token: 'at', expires_in: 3600 });
  if (G.down) return say(503, {});
  if (/\/applications\/[^/]+\/subscriptions$/.test(req.url)) return say(200, { subscriptions: G.products || [] });
  if (G.denied) return say(403, {});
  if (/:acknowledge$/.test(req.url)) return say(200, {});
  G.reads++; const s = G.subs[req.url.split('/').at(-1)]; return s ? say(200, s) : say(404, {});
}).listen(0); await new Promise(r => fake.once('listening', r));
const at = `http://127.0.0.1:${fake.address().port}`, EMAIL = 'play@x.iam.gserviceaccount.com', file = JSON.stringify({ type: 'service_account', client_email: EMAIL, private_key: play.privateKey.export({ type: 'pkcs8', format: 'pem' }) }, null, 2);
Object.assign(process.env, { PLAY_API_URL: at, PLAY_TOKEN_URL: at + '/token', GOOGLE_CERTS_URL: at + '/certs' });
await setPrice({ email: 'test' }, { item: 'plan:pro:month', amount: 9 });
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const mk = async n => { const c = srv.client(); await c.signup(`pp-${n}@example.com`); return [c, (await one('SELECT id FROM users WHERE email = ?', `pp-${n}@example.com`)).id]; };
const [owner, O] = await mk('owner'), [amy, A] = await mk('amy'), [ben, B] = await mk('ben');
const T = n => `tok-${n}-`.padEnd(40, 'x'), plan = async id => (await one('SELECT plan FROM users WHERE id = ?', id)).plan;
const buy = (n, account, { base = 'monthly', product = 'pro_month', trial = true, ...more } = {}) => { G.subs[T(n)] = { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', externalAccountIdentifiers: { obfuscatedExternalAccountId: account }, lineItems: [{ productId: product, expiryTime: new Date(Date.now() + 14 * DAY).toISOString(), offerDetails: { basePlanId: base, ...(trial ? { offerId: 'free-trial' } : {}) }, offerPhase: trial ? { freeTrial: {} } : { basePrice: {} } }], ...more }; return T(n); };
const send = (c, purchaseToken, productId = 'pro_month') => c('/billing/play/verify', { productId, purchaseToken });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims = {}, { key = goog.privateKey, kid = 'g1', alg = 'RS256' } = {}) => { const s = Math.floor(Date.now() / 1000), h = `${b64({ alg, kid, typ: 'JWT' })}.${b64({ iss: 'https://accounts.google.com', aud: N.pushUrl(), email: EMAIL, email_verified: true, iat: s, exp: s + 3600, ...claims })}`; return `${h}.${crypto.sign('RSA-SHA256', Buffer.from(h), key).toString('base64url')}`; };
const note = d => JSON.stringify({ message: { data: Buffer.from(JSON.stringify({ version: '1.0', packageName: P.PACKAGE, ...d })).toString('base64'), messageId: '1' }, subscription: 'projects/x/subscriptions/y' });
const push = (body, token = jwt()) => fetch(srv.base.replace(/\/api$/, '') + N.PATH, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body }).then(r => r.status);

test('the key is a file: checked when saved, kept on one line, never shown', async () => {
  assert.equal(checkFormat('PLAY_SERVICE_ACCOUNT_KEY', '{"type":"x"}').ok, false); assert.equal(checkFormat('PLAY_SERVICE_ACCOUNT_KEY', file).ok, true);
  assert.equal(await push(note({ testNotification: {} })), 401, 'nothing is taken before the key is saved');
  await owner('/admin/unlock', { password: 'Str0ngPassword' }).catch(() => null); const K = await import('../src/core/keystore.js'); await assert.rejects(K.setSecret('PLAY_SERVICE_ACCOUNT_KEY', 'hello'), /service account key file/);
  await K.setSecret('PLAY_SERVICE_ACCOUNT_KEY', file); assert.equal(process.env.PLAY_SERVICE_ACCOUNT_KEY.includes('\n'), false); assert.equal(P.account().email, EMAIL);
  const r = K.report(), k = r.groups.flatMap(g => g.keys).find(x => x.name === 'PLAY_SERVICE_ACCOUNT_KEY'); assert.ok(k.file); assert.ok(k.testable); assert.equal(k.value, null); assert.doesNotMatch(JSON.stringify(r), /PRIVATE KEY|gserviceaccount/);
  let sent; const ok = await K.testSecret('PLAY_SERVICE_ACCOUNT_KEY', { fetchImpl: async (url, o) => { sent = [url, o]; return new Response(JSON.stringify({ access_token: 'secret-at' }), { status: 200 }); } }); assert.equal(ok.ok, true); assert.doesNotMatch(ok.message, /secret-at/); assert.equal(sent[0], 'https://oauth2.googleapis.com/token'); assert.match(sent[1].body, /assertion=/);
});
test('only a push signed by Google for our address and our account is taken', async () => {
  const t = note({ testNotification: { version: '1.0' } }); assert.equal(await push(t), 204); assert.equal(N.lastPush().test, true); const s = Math.floor(Date.now() / 1000);
  for (const [why, tok] of [['no token', null], ['junk', 'a.b.c'], ['another signer', jwt({}, { key: evil.privateKey })], ['unknown key', jwt({}, { key: evil.privateKey, kid: 'e1' })], ['no signature type', jwt({}, { alg: 'none' })], ['another address', jwt({ aud: 'https://evil.example/x' })], ['someone else\'s Google account', jwt({ email: 'evil@y.iam.gserviceaccount.com' })], ['email not checked', jwt({ email_verified: false })], ['another issuer', jwt({ iss: 'https://evil.example' })], ['old', jwt({ iat: s - 9000, exp: s - 5400 })], ['from the future', jwt({ iat: s + 900, exp: s + 4500 })]]) assert.equal(await push(t, tok), 401, why);
  const n = G.certReads; for (let i = 0; i < 5; i++) await push(t, jwt({}, { kid: 'nope' + i })); assert.ok(G.certReads - n <= 1, 'unknown keys do not make us ask Google over and over');
  N._resetPush(); G.certsDown = true; assert.equal(await push(t), 503, 'sent again later'); G.certsDown = false; assert.equal(await push(t), 204);
});
test('a notification makes us read the purchase from Google at once; what it says itself changes nothing', async () => {
  await siteSet('legalGates', { playBilling: { on: true } }); const cfg = (await amy('/billing/play/config')).body; assert.deepEqual(cfg.products, [{ id: 'pro_month', plan: 'pro', interval: 'month', basePlan: 'monthly', name: 'Pro', trial: 14 }], 'no yearly price, no yearly product');
  assert.equal((await send(amy, buy('a1', cfg.account))).status, 200); assert.equal(await plan(A), 'pro');
  assert.equal(await push(note({ subscriptionNotification: { notificationType: 13, purchaseToken: T('a1') } })), 204); assert.equal(await plan(A), 'pro', 'it says expired, Google says active');
  G.subs[T('a1')].subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED'; G.subs[T('a1')].lineItems[0].expiryTime = new Date(Date.now() - 1000).toISOString();
  assert.equal(await push(note({ subscriptionNotification: { notificationType: 2, purchaseToken: T('a1') } }), jwt({ aud: 'x' })), 401); assert.equal(await plan(A), 'pro');
  G.down = true; assert.equal(await push(note({ voidedPurchaseNotification: { purchaseToken: T('a1') } })), 204); assert.equal(await plan(A), 'pro'); G.down = false; await P.runPlay(); assert.equal(await plan(A), 'free', 'the job finished what the notification asked');
  const n = G.reads; for (const b of [note({ subscriptionNotification: { purchaseToken: T('unknown') } }), note({ packageName: 'com.other.app', subscriptionNotification: { purchaseToken: T('a1') } }), note({ subscriptionNotification: { purchaseToken: { a: 1 } } }), 'not json', '{}']) assert.equal(await push(b), 204); assert.equal(G.reads, n);
});
test('one free trial: used on the website, none through Google Play', async () => {
  const account = await P.accountFor(B); await run('UPDATE users SET trial_used = 1 WHERE id = ?', B); (await import('../src/core/auth.js')).forgetUser?.(B);
  assert.equal((await ben('/billing/play/config')).body.on, false, 'an app that always shows the trial opens the website instead'); const c = (await ben('/billing/play/config?trial=1')).body; assert.equal(c.on, true); assert.equal(c.products[0].trial, 0);
  const r = await send(ben, buy('b1', account)); assert.equal(r.status, 409); assert.match(r.body.error, /already had your free trial/); assert.equal(await plan(B), 'free'); assert.equal((await one('SELECT COUNT(*) n FROM play_subs WHERE user_id = ?', B)).n, 0);
  assert.equal((await send(ben, buy('b2', account, { offerPhase: undefined, base: 'weekly', trial: false }))).status, 400, 'another base plan'); assert.equal((await send(ben, buy('b3', account, { trial: false }))).status, 200); assert.equal(await plan(B), 'pro');
  await run("UPDATE users SET trial_used = 1 WHERE id = ?", O); assert.equal((await owner('/billing/play/config')).body.on, true); const own = await P.accountFor(O); assert.equal((await send(owner, buy('o1', own))).status, 409); assert.equal((await send(owner, buy('o2', own, { testPurchase: {} }))).status, 200, 'an admin can try the trial with a test purchase');
});
test('Pro yearly is only suggested: no price is set by itself; once saved, the app gets it', async () => {
  assert.equal(amountOf('plan:pro:year'), null); const d = (await owner('/admin/prices')).body; assert.deepEqual(d.suggested, { 'plan:pro:year': { amount: 90, currency: 'USD' } }); assert.equal(d.prices.find(p => p.item === 'plan:pro:month').current.amount, 9); assert.equal(d.prices.find(p => p.item === 'plan:pro:year').current, null);
  await setPrice({ email: 'test' }, { item: 'plan:pro:year', amount: 90 }); assert.deepEqual((await ben('/billing/play/config?trial=1')).body.products.map(p => [p.id, p.basePlan]), [['pro_month', 'monthly'], ['pro_year', 'yearly']]);
});
test('Check Google Play: admins only; says what is missing, changes nothing', async () => {
  assert.equal((await ben('/admin/security/play-check')).status, 403);
  const look = async () => { const r = (await owner('/admin/security/play-check')).body; return { ready: r.ready, all: JSON.stringify(r), ...Object.fromEntries(r.steps.map(s => [s.name, s])) }; }, P2 = 'Products in Google Play';
  let r = await look(); assert.equal(r.Prices.ok, true); assert.equal(r['Google key'].ok, true); assert.equal(r['Reading purchases'].ok, true); assert.equal(r['Notifications from Google'].ok, true); assert.equal(r[P2].ok, false); assert.match(r[P2].text, /pro_month with the base plan monthly is missing/); assert.equal(r.ready, false);
  const base = (id, basePlanId, units, state = 'ACTIVE') => ({ productId: id, basePlans: [{ basePlanId, state, regionalConfigs: [{ regionCode: 'US', price: { currencyCode: 'USD', units: String(units) } }] }] });
  G.products = [base('pro_month', 'monthly', 9), base('pro_year', 'yearly', 80)]; assert.match((await look())[P2].text, /pro_year costs \$80\.00 in Google Play and \$90\.00 here/);
  G.products[1] = base('pro_year', 'yearly', 90); r = await look(); assert.equal(r[P2].ok, true); assert.equal(r.ready, true, r.all); assert.ok(!/PRIVATE KEY|iam\.gserviceaccount|"at"/.test(r.all));
  G.denied = true; r = await look(); assert.equal(r['Reading purchases'].ok, false); assert.match(r['Reading purchases'].text, /Users and permissions/); assert.equal(r.ready, false); G.denied = false;
  await run("DELETE FROM site_settings WHERE k = 'playPush'"); r = await look(); assert.equal(r['Notifications from Google'].ok, null); assert.equal(r.ready, false);
  await run('DELETE FROM prices WHERE item = ?', 'plan:pro:year'); await (await import('../src/billing/prices.js')).loadPrices(true); assert.match((await look()).Prices.text, /pro_year/); assert.equal(amountOf('plan:pro:year'), null, 'the check saves no price');
});
