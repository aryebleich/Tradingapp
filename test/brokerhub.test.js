// BROK-01: the Brokers section: states, balances, the account that opens first, all brokers in one list, and Net Worth.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { fake, snapKeys, linkFor } from './snapfake.js';
import { isOcc } from '../src/ext/brokers.js';

const T = { up: true, posts: 0 };
const tradier = http.createServer((q, s) => {
  const u = q.url, say = (c, o) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  if (q.method === 'POST') { T.posts++; return say(400, { errors: [{ message: 'Buying power is too low' }] }); }
  if (!T.up) return say(T.up === null ? 401 : 500, {});
  if (u.includes('/user/profile')) return say(200, { profile: { account: { account_number: 'VA9876' } } });
  if (u.includes('/balances')) return say(200, { balances: { total_equity: 12000, total_cash: 2000 } });
  if (u.includes('/positions')) return say(200, { positions: { position: [{ symbol: 'KO', quantity: 100, cost_basis: 6000 }, { symbol: 'AAPL270115C00200000', quantity: 2, cost_basis: 1000 }] } });
  if (u.includes('/quotes')) return say(200, { quotes: { quote: [{ symbol: 'KO', last: 65 }, { symbol: 'AAPL270115C00200000', last: 7 }] } });
  if (u.includes('/orders')) return say(200, { orders: { order: [{ id: 5, symbol: 'KO', side: 'buy', quantity: 1, status: 'open', create_date: '2026-12-28T15:00:00Z' }, { id: 4, symbol: 'PEP', side: 'sell', quantity: 3, status: 'filled', avg_fill_price: 170, create_date: '2026-12-27T15:00:00Z' }] } });
  say(404, {});
}); await new Promise(r => tradier.listen(0, r));
process.env.TRADIER_BASE_URL = `http://127.0.0.1:${tradier.address().port}/v1`; process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`; snapKeys();
const srv = await serve(); after(() => { srv.close(); fake.close(); tradier.close(); });
const admin = srv.client(); await admin.signup('bh-owner@example.com'); const jane = srv.client(); await jane.signup('bh-jane@example.com');
const J = (await one("SELECT id FROM users WHERE email = 'bh-jane@example.com'")).id, broker = async (id, c = jane) => (await c('/broker-hub')).body.brokers.find(b => b.id === id);

test('sign-in is needed; with nothing linked every broker says so, and no setup words reach a member', async () => {
  assert.equal((await srv.client()('/broker-hub')).status, 401); const r = await jane('/broker-hub'); assert.equal(r.status, 200);
  assert.deepEqual(r.body.accounts.map(a => a.id), ['paper']); assert.equal((await broker('tradier')).status, 'ready'); assert.equal((await broker('schwab')).status, 'soon');
  assert.doesNotMatch(JSON.stringify(r.body), /server|developer app|SCHWAB_|owner|Admin/i);
  assert.deepEqual((await jane('/broker-hub/positions')).body.groups, []); assert.equal((await jane('/broker-hub/balances')).body.total, null);
});
test('a linked broker: balance, options counted as 100 shares, sync time, and a broker that stops answering', async () => {
  await jane('/brokerages/tradier/connect', { token: 't' }); assert.equal((await broker('tradier')).status, 'connected'); assert.equal((await broker('tradier')).last4, '9876');
  const b = (await jane('/broker-hub/balances?fresh=1')).body; assert.equal(b.total.equity, 12000); assert.equal(b.accounts[0].error, undefined); assert.ok(b.accounts[0].syncedAt);
  const p = (await jane('/broker-hub/positions')).body.groups[0].positions, o = p.find(x => isOcc(x.symbol)); assert.deepEqual([o.avg, o.price, o.value, o.pnl], [5, 7, 1400, 400]); assert.equal(p[0].symbol, 'KO'); assert.equal(p[0].value, 6500);
  T.up = false; const d = (await jane('/broker-hub/balances?fresh=1')).body; assert.equal(d.accounts[0].equity, null); assert.match(d.accounts[0].error, /did not answer/); assert.equal(d.accounts[0].syncedAt, b.at, 'the last good answer');
  assert.match((await jane('/money')).body.brokerage[0].error, /did not answer/);
  T.up = null; assert.match((await jane('/broker-hub/balances?fresh=1')).body.accounts[0].error, /Tradier asks you to connect again/); assert.equal((await broker('tradier')).status, 'action');
  T.up = true; await jane('/broker-hub/balances?fresh=1'); assert.equal((await broker('tradier')).status, 'connected');
});
test('a refused order names the broker', async () => {
  const r = await jane('/orders', { account: 'tradier', symbol: 'KO', side: 'buy', qty: 1 }); assert.equal(T.posts, 1); assert.match(r.body.error, /^Tradier: Buying power is too low/);
});
test('the account that opens first: only a connected one, and it goes when the broker does', async () => {
  assert.equal((await jane('/broker-hub/default', { account: 'schwab' }, 'PUT')).status, 409); assert.equal((await jane('/broker-hub/default', {}, 'PUT')).status, 400);
  assert.equal((await jane('/broker-hub/default', { account: 'tradier' }, 'PUT')).status, 200);
  assert.equal((await jane('/accounts?all=1')).body.find(a => a.isDefault).id, 'tradier'); assert.ok(!(await admin('/accounts?all=1')).body.some(a => a.isDefault));
});
test('all brokers: the free plan shows one, Pro adds them up; orders say where they are', async () => {
  await siteSet('legalGates', { snapTrade: { on: true } }); await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", J);
  const A = await linkFor(jane, async () => (await one('SELECT uid FROM snap_users WHERE user_id = ?', J)).uid);
  const p = (await jane('/broker-hub/positions?fresh=1')).body; assert.equal(p.locked.length, 0); assert.ok(p.groups.length >= 2); assert.ok(p.groups.some(g => g.id === A));
  assert.equal(p.total.equity, Math.round(p.groups.filter(g => g.counted).reduce((s, g) => s + g.equity, 0) * 100) / 100);
  const o = (await jane('/broker-hub/orders')).body, ko = o.orders.find(x => x.symbol === 'KO'); assert.equal(ko.broker, 'Tradier'); assert.equal(ko.open, true); assert.equal(o.orders.find(x => x.symbol === 'PEP').open, false);
  assert.equal((await admin('/broker-hub/orders')).body.orders.length, 0, "never another member's");
});
test('Net Worth: test money never counts', async () => {
  const real = (await jane('/money')).body; assert.ok(real.parts.brokerage >= 12000); await jane('/brokerages/tradier/connect', { token: 't', sandbox: true });
  const d = (await jane('/money')).body; assert.ok(!d.brokerage.some(a => a.id === 'tradier')); assert.equal(d.parts.brokerage, Math.round((real.parts.brokerage - 12000) * 100) / 100);
  await jane('/brokerages/tradier', null, 'DELETE'); assert.ok(!(await jane('/accounts?all=1')).body.some(a => a.isDefault)); assert.equal((await broker('tradier')).status, 'ready');
});
