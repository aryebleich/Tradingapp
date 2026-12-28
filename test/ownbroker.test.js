// BTOOL-01 part 2: rebalancing, the tax-loss finder and strategies on a broker the member linked. Every one of them
// ends in a review the member confirms.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { F, fake, snapKeys, linkFor } from './snapfake.js';
import { fitCash } from '../src/trading/orderplan.js';
import { washBlock } from '../src/wealth/taxpilot.js';
import { stopWaits } from '../src/rotation/ownbroker.js';
import { execute, mine, nyNow } from '../src/rotation/runner.js';
import { tickOwn } from '../src/trading/levtrio-own.js';
import { setSetting } from '../src/core/settings.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`; snapKeys();
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('ob-owner@example.com');
const jane = srv.client(); await jane.signup('ob-jane@example.com');
const J = (await one("SELECT id FROM users WHERE email = 'ob-jane@example.com'")).id;
await siteSet('legalGates', { snapTrade: { on: true } });
await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", J);
const A = await linkFor(jane, async () => (await one('SELECT uid FROM snap_users WHERE user_id = ?', J)).uid);
const sw = id => admin('/admin/broker-tools/' + id, { on: true }, 'PUT'), send = p => jane(`/order-plans/${p.id}/send`, { confirmed: true });

test('buys only use cash that is there now', () => {
  const o = (side, symbol, qty, price) => ({ account: 'a', side, symbol, qty, price });
  const r = fitCash([o('sell', 'X', 5, 10), o('buy', 'Y', 10, 10), o('buy', 'Z', 3, 10)], { a: 52 });
  assert.deepEqual(r.orders.map(x => [x.symbol, x.qty]), [['X', 5], ['Y', 5]]); assert.deepEqual(r.later.map(x => [x.symbol, x.qty]), [['Y', 5], ['Z', 3]]);
  assert.deepEqual(fitCash([o('buy', 'Y', 1, 0)], { a: 99 }).orders, []);
});
test('switched off: rules, the tax finder and strategies refuse a linked broker', async () => {
  assert.deepEqual((await jane('/rules')).body.own, []);
  assert.equal((await jane('/rules', { targets: [{ symbol: 'VTI', pct: 100 }], accounts: [A] })).status, 400);
  assert.equal((await jane('/taxpilot/review', { keys: [`${A}|AAPL`] })).status, 403);
  const s = (await jane('/library', { blueprintId: 'bp_blank', fillExamples: true })).body;
  assert.equal((await jane('/library/' + s.id, { account: A }, 'PUT')).status, 400); await jane('/library/' + s.id, undefined, 'DELETE');
  assert.equal((await jane('/levtrio')).body.own, null);
  for (const k of ['rebalance', 'taxLoss', 'ownStrategies']) assert.equal((await sw(k)).status, 200);
});
test('rebalance: one review across the rule, confirmed once', async () => {
  assert.match((await jane('/rules', { targets: [{ symbol: 'AAPL', pct: 100 }], accounts: [A, 'paper'] })).body.error, /practice account/);
  const { id } = (await jane('/rules', { name: 'Mix', targets: [{ symbol: 'AAPL', pct: 20 }, { symbol: 'KO', pct: 80 }], accounts: [A], schedule: 'manual' })).body;
  const placed = F.placed, p = (await jane(`/rules/${id}/review`, {})).body;
  assert.equal(p.orders[0].side, 'sell'); assert.equal(p.orders[0].symbol, 'AAPL'); assert.ok(p.orders.some(o => o.side === 'buy' && o.symbol === 'KO')); assert.match(p.meta.note, /Come back for the rest/); assert.equal(F.placed, placed);
  assert.equal((await jane(`/rules/${id}/prepare`, {})).body.prepared, true); assert.equal((await jane(`/rules/${id}/approve`, {})).status, 409, 'the old one-tap approve never sends to a linked broker');
  assert.equal((await send(p)).body.refused, 0); assert.equal((await jane('/rules')).body.rules[0].pending, null);
});
test('tax-loss finder: the member picks, sees the loss, and the wash-sale guard follows', async () => {
  F.hold = [['NKE', 10.5, 60, 100], ['AAPL', 5, 200, 150]]; F.cash = '10.00';
  await send((await jane('/rules/' + (await jane('/rules')).body.rules[0].id + '/review', {})).body).catch(() => {}); // clears the 20-second balance cache
  const d = (await jane('/taxpilot')).body, c = d.candidates.find(x => x.symbol === 'NKE'); assert.ok(d.review); assert.equal(c.termKnown, false); assert.ok(!d.candidates.some(x => x.symbol === 'AAPL'));
  assert.equal((await jane('/taxpilot/prepare', {})).body.trades.length, 0, 'a linked broker is never in the one-tap list');
  assert.equal((await jane('/taxpilot/review', { keys: ['paper|NKE', `${A}|AAPL`] })).status, 409);
  const p = (await jane('/taxpilot/review', { keys: [`${A}|NKE`] })).body; assert.deepEqual(p.orders.map(o => [o.side, o.symbol, o.qty]), [['sell', 'NKE', 10]]); assert.match(p.meta.note, /not tax advice/); assert.match(p.meta.facts[0][1], /400/);
  assert.equal((await send(p)).body.sent, 1); F.hold = []; F.cash = '5000.00'; // read again only after a sale, or 20 seconds
  assert.ok(await washBlock(J, A, 'NKE', 'buy') > now() + 30 * 864e5); assert.equal((await jane('/taxpilot')).body.harvested, 400);
});
test('a strategy on a linked broker never trades by itself: review, confirm, holdings kept', async () => {
  const s = (await jane('/library', { blueprintId: 'bp_blank', fillExamples: true })).body, at = '/library/' + s.id;
  assert.match((await jane(at, { account: A, mode: 'auto' }, 'PUT')).body.error, /confirm every order/);
  const on = (await jane(at, { account: A, mode: 'approve', leverage: 1 }, 'PUT')).body; assert.equal(on.account, A); assert.equal(on.wholeShares, true); assert.equal(on.leverage, 1);
  const placed = F.placed; await assert.rejects(execute(await mine(s.id, J), J, { kind: 'auto' }), /Review these orders/); assert.equal((await jane(at + '/execute', {})).status, 409); assert.equal(F.placed, placed);
  const r = await jane(at + '/review', {}); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.orders.every(o => o.side === 'buy' && Number.isInteger(o.qty)));
  const out = (await send(r.body)).body; assert.equal(out.refused, 0, JSON.stringify(out)); const st = (await mine(s.id, J)).state; assert.equal(st.holdings[r.body.orders[0].symbol], r.body.orders[0].qty); assert.ok(st.sentAt);
  assert.equal((await jane(at + '/review', {})).status, 409, 'the broker does not show the shares yet: no second buy');
  const x = await mine(s.id, J), t = r.body.orders[0].symbol; assert.equal(stopWaits(x, t, 1, 5, nyNow().day), true); assert.equal(stopWaits(x, t, 1, 5, nyNow().day), false); assert.equal(x.state.pending.stop, true);
  assert.equal((await jane(at, { account: 'paper' }, 'PUT')).body.state.holdings, undefined);
});
test('the trio on a linked broker: paper days first, notices at the stop and at 3:30, never a sale by itself', async () => {
  assert.match((await jane('/levtrio-own/buy', { account: A, dollars: 500 })).body.error, /understand the risk/); assert.match((await jane('/levtrio-own/buy', { account: A, dollars: 500, understood: true })).body.error, /paper first: 0 of 20/);
  assert.equal((await admin('/levtrio-own/buy', { account: A, dollars: 500, understood: true })).status, 409, 'someone else\'s account');
  await setSetting(J, 'levtrio_own', { day: '2026-12-28', out: [], positions: [{ account: A, symbol: 'TQQQ', qty: 2, entry: 100, high: 100, trail: 7, at: now() }] });
  const said = [], tick = (px, iso) => tickOwn(Date.parse(iso), { price: async () => px, notify: async (u, m) => said.push(m) }), placed = F.placed;
  await tick(110, '2026-12-28T16:00:00Z'); assert.equal(said.length, 0); await tick(102, '2026-12-28T16:01:00Z'); await tick(101, '2026-12-28T16:02:00Z'); assert.equal(said.length, 1); assert.match(said[0], /Nothing is sold until you confirm/);
  await tick(101, '2026-12-28T20:31:00Z'); await tick(101, '2026-12-28T20:32:00Z'); assert.equal(said.length, 2); assert.equal(F.placed, placed);
  const p = (await jane('/levtrio-own/sell', {})).body; assert.equal(p.orders[0].qty, 2);
});
