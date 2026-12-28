// CARD-01: the test debit card. Test keys only, off by default, one answer per purchase, money counted once.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, all, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { nyTime } from '../src/core/time.js';
import { balance, decide, runCards } from '../src/ext/debitcard.js';
import { C, cardFake, cardKeys, event, send } from './cardfake.js';

await new Promise(r => cardFake.listen(0, '127.0.0.1', r)); process.env.STRIPE_API_URL = `http://127.0.0.1:${cardFake.address().port}`;
delete process.env.STRIPE_SECRET_KEY;
const srv = await serve(); after(() => { srv.close(); cardFake.close(); }); C.hook = srv.base + '/webhooks/stripe-issuing';
const admin = srv.client(); await admin.signup('cd-owner@example.com'); const jane = srv.client(); await jane.signup('cd-jane@example.com'); const bob = srv.client(); await bob.signup('cd-bob@example.com');
const idOf = async e => (await one('SELECT id FROM users WHERE email = ?', e)).id, J = await idOf('cd-jane@example.com'), B = await idOf('cd-bob@example.com');
const V = async c => (await c('/debit-card')).body, on = v => siteSet('legalGates', { debitCard: { on: v } }), req = (card, amount, more = {}) => event('issuing_authorization.request', { id: 'iauth_x' + ++C.n, card: { id: card }, livemode: false, merchant_data: { name: 'Shop' }, pending_request: { amount, currency: 'usd' }, ...more });
let card;

test('off without a test key, and a live key is refused', async () => {
  for (const k of ['', 'sk_live_abc', 'rk_live_abc']) {
    process.env.STRIPE_ISSUING_TEST_KEY = k; await on(true); assert.equal((await V(admin)).on, false); assert.equal((await admin('/debit-card/open', { agree: true })).status, 403);
  }
  assert.doesNotMatch((await fetch(srv.base + '/app')).headers.get('content-security-policy'), /js\.stripe\.com/); assert.equal(C.calls.length, 0);
  assert.match(JSON.stringify((await admin('/admin/debit-card')).body.next), /not a test key/);
});
test('with keys: admins only until the switch is on; members read no setup words', async () => {
  cardKeys(); await on(false);
  assert.equal((await V(admin)).on, true); assert.equal((await V(jane)).on, false); assert.ok((await jane('/auth/me')).body.user.hide.includes('debitcard')); assert.equal((await jane('/debit-card/open', { agree: true })).status, 403);
  assert.equal((await jane('/admin/debit-card')).status, 403); assert.match((await admin('/admin/debit-card/test', {})).body.test.text, /\$5,000\.00/);
  await on(true); assert.ok(!(await jane('/auth/me')).body.user.hide.includes('debitcard')); assert.doesNotMatch(JSON.stringify(await V(jane)), /admin|switch|STRIPE|sk_/i);
  assert.match((await fetch(srv.base + '/app')).headers.get('content-security-policy'), /frame-src 'self' https:\/\/js\.stripe\.com/);
});
test('opening sends a made-up person; the number never comes here', async () => {
  assert.equal((await jane('/debit-card/open', {})).status, 400);
  const v = (await jane('/debit-card/open', { agree: true })).body; assert.equal(v.cards.length, 1); assert.equal(v.balance.available, 0); card = v.cards[0].id;
  const sent = JSON.stringify(C.calls); assert.doesNotMatch(sent, /cd-jane|@example/); assert.ok(C.calls.every(c => c.key === 'Bearer sk_test_card1'));
  assert.equal((await jane(`/debit-card/cards/${card}/reveal`, { nonce: 'nonce_12345' })).body.secret, 'ek_test_x'); assert.equal((await bob(`/debit-card/cards/${card}/reveal`, { nonce: 'nonce_12345' })).status, 404);
  assert.equal((await bob('/debit-card/cards/' + card, { do: 'lock' }, 'PUT')).status, 404);
});
test('a bank transfer counts when it arrives, once', async () => {
  const v = (await jane('/debit-card/transfer', { amount: 100 })).body; assert.equal(v.balance.total, 0); assert.equal(v.waiting[0].state, 'moving');
  const pi = Object.values(C.pis).at(-1); assert.equal((await send(event('payment_intent.succeeded', { ...pi, status: 'succeeded', amount: 1 }))).status, 200); assert.equal((await balance(J)).total, 0);
  pi.status = 'succeeded'; const ev = event('payment_intent.succeeded', pi); await Promise.all([send(ev), send(ev), send(event('payment_intent.succeeded', pi))]); await V(jane); assert.equal((await balance(J)).total, 10000);
  assert.equal((await jane('/debit-card/transfer', { amount: 5000 })).status, 400);
  C.fail = p => p === '/payment_intents'; assert.equal((await jane('/debit-card/transfer', { amount: 5 })).status, 502); C.fail = null; assert.equal((await V(jane)).waiting.length, 0);
});
test('real-time check: approve, decline, limits, locks, and one answer per request', async () => {
  let r = (await jane('/debit-card/try', { amount: 30, card })).body; assert.equal(r.approved, true); assert.deepEqual(r.view.balance, { total: 7000, held: 0, available: 7000 }); assert.equal(C.last.status, 200); assert.ok(C.last.version); assert.deepEqual(C.last.body, { approved: true });
  r = (await jane('/debit-card/try', { amount: 70.01, card })).body; assert.equal(r.approved, false); assert.match(r.why, /Not enough/); assert.equal(r.view.balance.total, 7000);
  const same = req(card, 1000); assert.deepEqual([(await send(same)).body.approved, (await send(same)).body.approved], [true, true]); assert.equal((await balance(J)).held, 1000);
  const both = await Promise.all([send(req(card, 5000)), send(req(card, 5000))]); assert.equal(both.filter(x => x.body.approved).length, 1); // together they are more than the balance
  await run("UPDATE card_auths SET state = 'released', held = 0 WHERE state = 'pending'");
  await jane('/debit-card/settings', { daily: 40, low: 0 }, 'PUT'); assert.equal((await decide(req(card, 1500))).why, 'limit'); await jane('/debit-card/settings', { daily: 500, low: 0 }, 'PUT');
  await jane('/debit-card/cards/' + card, { do: 'lock' }, 'PUT'); assert.equal((await decide(req(card, 100))).why, 'locked'); await jane('/debit-card/cards/' + card, { do: 'unlock' }, 'PUT');
  await on(false); assert.equal((await decide(req(card, 100))).why, 'off'); await on(true);
  assert.equal((await decide(req('ic_nobody', 100))).approved, false); for (const p of [{ amount: -5, currency: 'usd' }, { amount: 100, currency: 'eur' }, null]) assert.equal((await decide(req(card, 0, { pending_request: p }))).approved, false);
});
test('webhook: signature, age, and live events are refused', async () => {
  assert.equal((await send(req(card, 100), 'whsec_other')).status, 400); assert.equal((await send(req(card, 100), undefined, Math.floor(Date.now() / 1000) - 900)).status, 400);
  assert.equal((await send({ ...req(card, 100), livemode: true })).status, 400); assert.equal((await fetch(C.hook, { method: 'POST', body: '{}' })).status, 400);
});
test('held money, a late "no", a capture, a refund and a bank return', async () => {
  const before = (await balance(J)).total, e = req(card, 2000), a = e.data.object; await send(e); assert.equal((await balance(J)).held, 2000);
  await send(event('issuing_authorization.created', { ...a, amount: 2000, approved: true, status: 'pending' })); assert.equal((await balance(J)).held, 2000);
  const x = { id: 'ipi_1', amount: -1800, authorization: a.id, card }; await send(event('issuing_transaction.created', x)); await send(event('issuing_transaction.created', x)); assert.equal((await balance(J)).total, before - 1800);
  await send(event('issuing_authorization.updated', { ...a, amount: 2000, approved: true, status: 'closed' })); assert.equal((await balance(J)).held, 0);
  await send(event('issuing_authorization.updated', { ...a, amount: 2000, approved: true, status: 'pending' })); assert.equal((await balance(J)).held, 0); // events out of order
  await send(event('issuing_transaction.created', { id: 'ipi_2', amount: 1800, card })); assert.equal((await balance(J)).total, before);
  const l = req(card, 500); await send(l); await send(event('issuing_authorization.created', { ...l.data.object, amount: 500, approved: false, status: 'closed' })); assert.equal((await balance(J)).held, 0);
  const pi = (await one("SELECT pi FROM card_deposits WHERE state = 'arrived'")).pi; for (let i = 0; i < 2; i++) await send(event('charge.dispute.created', { id: 'dp_1', payment_intent: pi })); assert.equal((await balance(J)).total, before - 10000);
});
test('Bright Cash refill: practice positions only, reviewed, moves when the sale settles; low notice sells nothing', async () => {
  assert.equal((await bob('/debit-card/open', { agree: true })).status, 200); assert.equal((await bob('/debit-card/refill/review', { amount: 50 })).status, 403); assert.equal((await V(bob)).refill, false);
  await bob('/orders', { symbol: 'AAPL', side: 'buy', qty: 10 }); assert.equal((await bob('/broker-tools/cash', { list: [{ account: 'paper', symbol: 'AAPL' }] }, 'PUT')).status, 403); // Bright Cash has its own switch
  await admin('/admin/broker-tools/brightCash', { on: true }, 'PUT'); assert.equal((await bob('/broker-tools/cash', { list: [{ account: 'paper', symbol: 'AAPL' }] }, 'PUT')).status, 200);
  await bob('/debit-card/settings', { daily: 500, low: 100 }, 'PUT'); const got = [], notify = async (u, m) => got.push([u, m]);
  await runCards(now(), { notify }); await runCards(now(), { notify }); assert.equal(got.filter(x => x[0] === B).length, 1); assert.equal((await one("SELECT COUNT(*) n FROM fills WHERE user_id = ? AND side = 'sell'", B)).n, 0);
  const p = (await bob('/debit-card/refill/review', { amount: 50 })).body; assert.equal(p.live, false, JSON.stringify(p)); assert.equal((await one('SELECT COUNT(*) n FROM card_deposits WHERE user_id = ?', B)).n, 0);
  assert.equal((await bob(`/order-plans/${p.id}/send`, { confirmed: true })).body.sent, 1); const d = await one('SELECT * FROM card_deposits WHERE user_id = ?', B); assert.equal(d.state, 'waiting'); assert.ok(d.ready > nyTime().day); assert.ok(d.amount <= 5000 && d.amount > 4000);
  await runCards(now(), { notify }); assert.equal((await one('SELECT state FROM card_deposits WHERE id = ?', d.id)).state, 'waiting');
  await Promise.all([runCards(now() + 6 * 864e5, { notify }), runCards(now() + 6 * 864e5, { notify })]); const pi = Object.values(C.pis).at(-1); assert.equal(C.calls.filter(c => c.path === '/payment_intents' && c.p['metadata[deposit]'] === d.id).length, 1);
  pi.status = 'succeeded'; await V(bob); assert.equal((await balance(B)).total, d.amount);
});
test('at most three cards; a live object from Stripe is refused; closing is final', async () => {
  await jane('/debit-card/cards', {}); await jane('/debit-card/cards', {}); assert.equal((await jane('/debit-card/cards', {})).status, 409);
  await jane('/debit-card/cards/' + card, { do: 'close' }, 'PUT'); await send(event('issuing_card.updated', { id: card, status: 'active' })); assert.equal((await one('SELECT state FROM card_cards WHERE id = ?', card)).state, 'closed');
  C.live = true; assert.equal((await jane('/debit-card/cards', {})).status, 503); C.live = false; assert.equal((await all('SELECT id FROM card_cards WHERE user_id = ?', J)).length, 3);
});
