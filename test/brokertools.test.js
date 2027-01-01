// BTOOL-01: the tools across brokers (Every broker, Bright Cash) and the review of a list of orders.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, all, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { F, fake, snapKeys, linkFor } from './snapfake.js';
import { planSales, settles, runLowCash } from '../src/trading/brightcash.js';
import { combine, visible, idleRows, coin } from '../src/ext/brokertools.js';
import { makePlan, sendPlan } from '../src/trading/orderplan.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`; snapKeys();
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('bt-owner@example.com');
const jane = srv.client(); await jane.signup('bt-jane@example.com');
const bob = srv.client(); await bob.signup('bt-bob@example.com');
const idOf = async e => (await one('SELECT id FROM users WHERE email = ?', e)).id, J = await idOf('bt-jane@example.com'), B = await idOf('bt-bob@example.com');
await siteSet('legalGates', { snapTrade: { on: true } });
await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", J);
const uid = u => async () => (await one('SELECT uid FROM snap_users WHERE user_id = ?', u)).uid;
const sw = (id, on = true) => admin('/admin/broker-tools/' + id, { on }, 'PUT');
const A = await linkFor(jane, uid(J));

test('every tool starts off: hidden from members, open to admins, changed only by admins', async () => {
  const t = (await admin('/admin/broker-tools')).body; assert.ok(t.tools.length >= 5); assert.deepEqual(t.tools.filter(x => x.on).map(x => x.id), ['brokerNotes', 'moreLetfs'], 'only what the owner approved is on'); // BROK-03, LETF-02
  assert.equal((await jane('/broker-tools/all')).status, 403); assert.equal((await jane('/broker-tools/cash')).status, 403);
  assert.deepEqual((await jane('/auth/me')).body.user.hide.filter(x => ['allbrokers', 'brightcash'].includes(x)), ['allbrokers', 'brightcash']);
  assert.equal((await admin('/broker-tools/all')).status, 200); assert.ok(!(await admin('/auth/me')).body.user.hide.includes('allbrokers'));
  assert.equal((await jane('/admin/broker-tools/brightCash', { on: true }, 'PUT')).status, 403); assert.equal((await sw('nothing')).status, 400);
  for (const k of ['oneScreen', 'crypto', 'calendar', 'idleCash', 'brightCash']) assert.equal((await sw(k)).status, 200);
  assert.ok(!(await jane('/auth/me')).body.user.hide.includes('brightcash'));
});
test('one screen: one total, a coin has one name, foreign and repeated accounts stay out, free sees one broker', async () => {
  const d = (await jane('/broker-tools/all')).body;
  assert.equal(d.accounts.length, 1); assert.equal(d.total.equity, 5000); assert.equal(d.idle.rows[0].cash, 1000); assert.ok(d.total.holdings.some(h => h.symbol === 'AAPL' && h.type === 'stocks')); assert.equal(d.note, undefined);
  assert.ok(d.calendar.missing.length); // no data keys in the tests: it says so instead of "nothing scheduled"
  const acc = (id, live, equity, positions = [], more = {}) => ({ id, name: id, live, equity, cash: 0, positions, counted: true, ...more });
  const rows = [acc('a', true, 100, [{ symbol: 'BTC/USD', qty: 1, value: 60, pnl: 5 }]), acc('b', true, 50, [{ symbol: 'BTC', kind: 'cryptocurrency', qty: 2, value: 40, pnl: 1 }]), acc('c', true, 9e9, [], { counted: false }), acc('p', false, 1e6)];
  const v = visible(rows, true), t = combine(v.shown); assert.equal(v.mode, 'live'); assert.equal(t.equity, 150); assert.equal(t.crypto, 100); assert.deepEqual(t.holdings.map(h => [h.symbol, h.qty, h.at.length]), [['BTC', 3, 2]]);
  assert.equal(coin({ symbol: 'BTCUSD' }), 'BTC'); assert.equal(coin({ symbol: 'AAPL' }), null); assert.equal(coin({ symbol: 'MUSD' }), null);
  const f = visible(rows, false, 'b'); assert.deepEqual(f.shown.map(r => r.id), ['b']); assert.deepEqual(f.locked.map(r => r.id), ['a', 'c']); assert.ok(!('equity' in f.locked[0]));
  assert.deepEqual(idleRows([acc('x', true, 1e5, [], { cash: 600 }), acc('y', true, 1000, [], { cash: 600 })]).map(r => r.id), ['y']);
});
test('one move alert on everything held, once', async () => {
  const r = await jane('/broker-tools/alerts', { pct: 5 }); assert.deepEqual(r.body, { added: 2, left: 0 }); assert.equal((await jane('/broker-tools/alerts', { pct: 5 })).body.added, 0);
  assert.equal((await all("SELECT * FROM alerts WHERE user_id = ? AND kind = 'pct_close'", J)).length, 2); assert.equal((await jane('/broker-tools/alerts', { pct: 90 })).status, 400);
});
test('Bright Cash works down the list, rounds whole shares up, and says when it falls short', () => {
  const rows = [{ account: 'snap:1', symbol: 'AAPL', qty: 5, price: 200, pnl: 250 }, { account: 'alpaca', symbol: 'VTI', qty: 1.5, price: 100, pnl: null }];
  assert.deepEqual(planSales(rows, 300).orders, [{ account: 'snap:1', symbol: 'AAPL', qty: 2, price: 200, gain: 100 }]);
  const all = planSales(rows, 1050); assert.deepEqual(all.orders.map(o => o.qty), [5, 0.5]); assert.equal(all.raised, 1050); assert.equal(all.short, 0);
  assert.equal(planSales(rows, 5000).short, 3850); assert.deepEqual(planSales([{ account: 'snap:1', symbol: 'X', qty: 0.4, price: 10 }], 5).orders, []);
  assert.equal(settles(Date.parse('2026-12-28T15:00:00Z')), '2026-12-29'); assert.equal(settles(Date.parse('2026-12-24T23:00:00Z')), '2026-12-29'); // after the Christmas Eve close: trades Monday, settles Tuesday
});
test('Bright Cash: list, review with the broker\'s estimate, one confirm, one sale', async () => {
  assert.equal((await jane('/broker-tools/cash', { list: [{ account: 'snap:999', symbol: 'AAPL' }] }, 'PUT')).status, 400);
  assert.equal((await jane('/broker-tools/cash/review', { amount: 100 })).status, 409);
  const v = (await jane('/broker-tools/cash', { list: [{ account: A, symbol: 'aapl' }], floor: 2000, account: A }, 'PUT')).body; assert.equal(v.list[0].value, 1000);
  assert.ok(!v.accounts.find(a => a.id === A).positions.some(p => /C0/.test(p.symbol)), 'options are never offered');
  const placed = F.placed, p = (await jane('/broker-tools/cash/review', { amount: 300 })).body;
  assert.equal(p.orders.length, 1); assert.equal(p.orders[0].qty, Math.ceil(300 / (p.orders[0].amount / p.orders[0].qty))); assert.equal(p.orders[0].fees, 1.5); assert.equal(p.live, true); assert.equal(F.placed, placed, 'a review sends nothing'); assert.doesNotMatch(JSON.stringify(p), /token/);
  assert.equal((await jane(`/order-plans/${p.id}/send`, {})).status, 400); assert.equal((await bob(`/order-plans/${p.id}/send`, { confirmed: true })).status, 404);
  const both = await Promise.all([1, 2].map(() => jane(`/order-plans/${p.id}/send`, { confirmed: true }))); assert.deepEqual(both.map(r => r.status).sort(), [200, 409]); assert.equal(F.placed, placed + 1);
  assert.equal(both.find(r => r.status === 200).body.sent, 1); assert.equal((await jane('/broker-tools/cash')).body.history.length, 1);
  await run('UPDATE order_plans SET state = ?, exp = ? WHERE id = ?', 'ready', now() - 1, p.id); assert.match((await jane(`/order-plans/${p.id}/send`, { confirmed: true })).body.error, /out of date/);
});
test('real accounts need Pro, the practice account does not, and the two never mix', async () => {
  await bob('/orders', { symbol: 'AAPL', side: 'buy', qty: 3 });
  const pos = (await bob('/broker-tools/cash')).body.accounts.find(a => a.id === 'paper').positions; assert.equal(pos.length, 1);
  await bob('/broker-tools/cash', { list: [{ account: 'paper', symbol: 'AAPL' }] }, 'PUT');
  const p = (await bob('/broker-tools/cash/review', { amount: 50 })).body; assert.equal(p.live, false); assert.equal((await bob(`/order-plans/${p.id}/send`, { confirmed: true })).body.sent, 1);
  assert.ok((await one("SELECT qty FROM positions WHERE user_id = ? AND account = 'paper'", B)).qty < 3);
  await assert.rejects(makePlan(J, 'cash', 't', [{ account: A, symbol: 'AAPL', side: 'sell', qty: 1 }, { account: 'paper', symbol: 'AAPL', side: 'sell', qty: 1 }]), /can't share/);
  await run("UPDATE users SET plan = 'free' WHERE id = ?", J); assert.equal((await jane('/broker-tools/cash/review', { amount: 50 })).status !== 200, true); await run("UPDATE users SET plan = 'pro' WHERE id = ?", J);
});
test('a buy is left out when a sale in its account failed; a refused order says why', async () => {
  const p = await makePlan(J, 'x', 't', [{ account: A, symbol: 'MSFT', side: 'buy', qty: 1, price: 10 }, { account: A, symbol: 'AAPL', side: 'sell', qty: 1, price: 10 }, { account: A, symbol: 'AAPL', side: 'sell', qty: 99, price: 10 }]);
  assert.match(p.orders[2].error, /sell up to 5/);
  const seen = [], r = await sendPlan(J, p.id, { place: async (u, a, o) => { seen.push(o); throw Object.assign(new Error('halted'), { status: 409 }); } });
  assert.equal(seen.length, 1); assert.equal(r.sent, 0); assert.ok(r.results.some(x => /because a sale/.test(x.error)) && r.results.some(x => x.error === 'halted'));
});
test('the low-cash notice comes once and sells nothing', async () => {
  const placed = F.placed, n = async () => (await one("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND body LIKE '%Bright Cash%'", J).catch(() => ({ n: null }))).n;
  assert.equal(await runLowCash(now(), () => true), 1); assert.equal(await runLowCash(now(), () => true), 0); assert.equal(F.placed, placed); void n;
});
