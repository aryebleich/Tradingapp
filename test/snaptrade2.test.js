// SNAP-02: stop orders, AI bots and end-of-order notices on linked brokers; view-only accounts are marked and can't trade.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { F, fake, snapKeys, linkFor, id } from './snapfake.js';
import { stepOwn, reviewBot, settle } from '../src/ai/ownbots.js';
import { runAiBots } from '../src/ai/aibots.js';
import { watchOrders } from '../src/ext/snaptrade.js';
import { lastPrice } from '../src/trading/brokers.js';
import { nyAt } from '../src/core/time.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`; snapKeys();
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('s2-owner@example.com'); const jane = srv.client(); await jane.signup('s2-jane@example.com');
const J = (await one("SELECT id FROM users WHERE email = 's2-jane@example.com'")).id, uid = async () => (await one('SELECT uid FROM snap_users WHERE user_id = ?', J)).uid;
await siteSet('legalGates', { snapTrade: { on: true } }); await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", J);
const A = await linkFor(jane, uid), sw = (k, on = true) => admin('/admin/broker-tools/' + k, { on }, 'PUT');
const order = (b, c = jane) => c('/orders', { account: A, symbol: 'AAPL', side: 'sell', qty: 2, ...b }), send = p => jane(`/order-plans/${p.id}/send`, { confirmed: true });
const P = await lastPrice('AAPL', J), OPEN = nyAt('2026-12-22', 700), deps = { lastPrice }, bot = async n => one('SELECT * FROM ai_bots WHERE id = ?', n), state = async n => JSON.parse((await bot(n)).state || '{}');
const make = (kind, config, symbol = 'AAPL') => jane('/aibots', { kind, symbol, account: A, config }), start = n => jane('/aibots/' + n, { active: true }, 'PUT');

test('stop orders: off until the switch, on the right side of the price, reviewed, and sent as confirmed', async () => {
  assert.match((await order({ type: 'stop', stop_price: P * 0.9 })).body.error, /market and limit/); assert.equal((await jane('/account?account=' + A)).body.stops, false);
  await sw('stopOrders'); assert.equal((await jane('/account?account=' + A)).body.stops, true);
  assert.match((await order({ type: 'stop', stop_price: +(P * 1.1).toFixed(2) })).body.error, /below the price/); assert.match((await order({ type: 'stop', side: 'buy', stop_price: +(P * 0.9).toFixed(2) })).body.error, /above the price/);
  assert.match((await order({ type: 'stop_limit', stop_price: +(P * 0.9).toFixed(2), limit_price: +(P * 0.95).toFixed(2) })).body.error, /at or below the stop/); assert.match((await order({ type: 'stop' })).body.error, /stop price/); assert.equal((await order({ type: 'trailing_stop', trail_percent: 5 })).status, 400);
  const stop = +(P * 0.9).toFixed(2), b = { type: 'stop', stop_price: stop, time_in_force: 'gtc' }, r = (await order(b)).body.snapReview, n = F.placed; assert.equal(r.type, 'stop'); assert.equal(r.tif, 'Good till canceled');
  const sent = F.calls.findLast(c => c[1] === '/trade/impact')[2]; assert.deepEqual([sent.order_type, sent.stop, sent.price, sent.time_in_force], ['Stop', stop, null, 'GTC']);
  F.place = 'PENDING'; await sw('fillNotice'); const ok = await order({ ...b, snapConfirm: r.token }); assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.status, 'open'); assert.equal(ok.body.stopPrice, stop); assert.equal(F.placed, n + 1);
  assert.equal((await order({ ...b, snapConfirm: r.token })).status, 409); F.place = 'EXECUTED';
  const l = +(P * 0.89).toFixed(2); await order({ type: 'stop_limit', stop_price: stop, limit_price: l }); const x = F.calls.findLast(c => c[1] === '/trade/impact')[2]; assert.deepEqual([x.order_type, x.stop, x.price], ['StopLimit', stop, l]);
});
test('a waiting order that ends is told once', async () => {
  const w = await one('SELECT * FROM snap_watch WHERE user_id = ?', J), got = [], notify = async (u, m) => got.push(m); assert.equal(w.symbol, 'AAPL');
  await watchOrders({ notify }); assert.equal(got.length, 0);
  F.orders = [{ brokerage_order_id: w.order_id, status: 'EXECUTED', execution_price: '180.5', total_quantity: '2', legs: [{ action: 'SELL', instrument: { kind: 'stock', symbol: 'AAPL' } }] }];
  await Promise.all([watchOrders({ notify }), watchOrders({ notify })]); await watchOrders({ notify }); assert.equal(got.length, 1); assert.match(got[0].body, /sell 2 AAPL at Webull …1234 was filled at \$180\.50/); F.orders = null;
});
test('bots: off until the switch; no scalping, whole shares; nobody else\'s account', async () => {
  assert.equal((await make('dca', { amountUsd: P * 2.5, everyDays: 7 })).status, 409); assert.deepEqual((await jane('/aibots')).body.own, []); await sw('ownBots'); assert.equal((await jane('/aibots')).body.own.length, 1);
  assert.match((await make('scalp', { amountUsd: 100, dropPct: 1, takePct: 1, stopPct: 1, window: 20 })).body.error, /Scalping/); assert.match((await make('grid', { lower: P * 0.8, upper: P * 1.2, levels: 5, qtyPerLevel: 0.5 })).body.error, /whole shares/);
  assert.equal((await make('dca', { amountUsd: 50, everyDays: 7 }, 'BTC/USD')).status, 400); assert.equal((await admin('/aibots', { kind: 'dca', symbol: 'AAPL', account: A, config: { amountUsd: 500, everyDays: 7 } })).status, 409);
});
test('a bot prepares, the member confirms, and only then does it count', async () => {
  const r = await make('dca', { amountUsd: +(P * 2.5).toFixed(2), everyDays: 7 }); assert.equal(r.status, 200, JSON.stringify(r.body)); const n = r.body.id, placed = F.placed, got = [], notify = async (u, m) => got.push(m); await start(n);
  assert.match(await stepOwn(await bot(n), deps, OPEN, { notify }), /waiting for your review: buy 2 AAPL/); await stepOwn(await bot(n), deps, OPEN + 60e3, { notify }); assert.equal(got.length, 1, 'one notice a day'); assert.equal(F.placed, placed);
  let st = await state(n); assert.equal(st.lastBuy, undefined); assert.equal(st.ask.orders[0].qty, 2);
  const b = await bot(n), old = await reviewBot(b, J, deps, OPEN), p = await reviewBot(b, J, deps, OPEN); assert.equal(p.orders[0].qty, 2);
  assert.equal((await send(old)).status, 409, 'only the newest review can be confirmed'); assert.equal((await send(p)).body.sent, 1); assert.equal(F.placed, placed + 1);
  st = await state(n); assert.equal(st.ask, undefined); assert.equal(st.units, 2); assert.equal(st.lastBuy, OPEN); assert.match(await stepOwn(await bot(n), deps, OPEN + 120e3, { notify }), /no trade/);
  await assert.rejects(reviewBot(await bot(n), J, deps, OPEN + 120e3), /Nothing to trade/); assert.equal((await admin(`/aibots/${n}/review`, {})).status, 404);
});
test('a refused order is not counted; a switched-off tool stops the bot; too little money says so', async () => {
  const n = (await make('dca', { amountUsd: +(P * 1.5).toFixed(2), everyDays: 7 })).body.id; await start(n); const p = await reviewBot(await bot(n), J, deps, OPEN);
  F.place = 'REJECTED'; assert.equal((await send(p)).body.refused, 1); F.place = 'EXECUTED'; assert.equal((await state(n)).lastBuy, undefined);
  await run('UPDATE ai_bots SET last_run = NULL WHERE id = ?', n); await runAiBots(OPEN, { lastPrice, placeOrder: () => { throw new Error('must not be called'); } }); assert.match((await bot(n)).last_result, /waiting for your review/);
  const m = (await make('dca', { amountUsd: Math.max(1, Math.floor(P / 2)), everyDays: 7 })).body.id; await start(m); assert.match(await stepOwn(await bot(m), deps, OPEN), /one share costs more/);
  await sw('ownBots', false); assert.match(await stepOwn(await bot(n), deps, OPEN), /paused/); await assert.rejects(reviewBot(await bot(n), J, deps, OPEN), /can't run bots/); await sw('ownBots');
});
test('what a bot remembers when only some orders went through', () => {
  assert.deepEqual(settle('grid', { open: [1, 2] }, { open: [2, 3], level: 3 }, ['AAPL|buy']).open, [2]); assert.deepEqual(settle('grid', { open: [1, 2] }, { open: [2], level: 2 }, ['AAPL|sell']).open.sort(), [1, 2]);
  assert.deepEqual(settle('dca', { u: { A: 1 } }, { u: { A: 2, B: 5 } }, ['B|buy']).u, { A: 2, B: 0 });
});
test('view-only accounts are marked everywhere and refuse orders', async () => {
  const u = await uid(); F.conns[u].push({ id: id(2), type: 'read', disabled: false, brokerage: { slug: 'FIDELITY', name: 'Fidelity' } }); F.accounts[u].push({ kind: 'investment', id: id(12), connection_id: id(2), display_name: 'IRA', masked_account_number: '****7777', is_paper: false });
  const s = await jane('/snaptrade/start', { broker: 'FIDELITY', access: 'read' }); assert.equal(s.status, 200); const st = new URL(F.calls.findLast(c => c[1] === '/snapTrade/login')[2].customRedirect).searchParams.get('snap'); await jane('/snaptrade/finish', { state: st, status: 'SUCCESS', connection: id(2) });
  const v = (await jane('/accounts?all=1')).body.find(a => a.viewOnly); assert.ok(v); const a = (await jane('/account?account=' + v.id)).body; assert.equal(a.viewOnly, true); assert.equal(a.stops, false);
  assert.equal((await jane('/orders', { account: v.id, symbol: 'AAPL', side: 'sell', qty: 1 })).status, 409); assert.ok(!(await jane('/aibots')).body.own.some(x => x.id === v.id));
  await sw('oneScreen'); const d = (await jane('/broker-tools/all')).body, h = d.total.holdings.find(x => x.symbol === 'AAPL'); assert.ok(h.can > 0 && h.view > 0, JSON.stringify(h));
});
