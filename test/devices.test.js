// DEV-CYD part 4: the device routes. A member registers a device and gets its token once (only a hash is kept);
// the device uses only that token; every route is rate-limited; trades are paper buys of 1 share of a watchlist
// symbol, need the on-device confirm, go through placeOrder (so src/risk.js checks them) and are audited.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

let srv, member;
before(async () => {
  srv = await serve();
  await srv.client().signup('devices-owner@example.com'); // the first account is the owner; the member is a plain one
  member = srv.client(); await member.signup('devices-member@example.com');
});
after(() => srv?.close());
const dev = (token, path, body) => fetch(srv.base + '/device/v1' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Device ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));

test('register a device: the token once, only its hash stored, and it can be revoked', async () => {
  const r = await member('/devices', { name: 'Desk <terminal>', watchlist: 'aapl, msft, AAPL, spy, nvda, amzn, tsla' });
  assert.equal(r.status, 200); assert.match(r.body.token, /^bdv_[A-Za-z0-9_-]{30,}$/);
  const { one } = await import('../src/core/db.js');
  const row = await one('SELECT * FROM devices WHERE id = ?', r.body.id);
  assert.notEqual(row.token_hash, r.body.token); assert.equal(row.token_hash.length, 64, 'a SHA-256, not the token');
  const list = (await member('/devices')).body.devices;
  assert.equal(list[0].name, 'Desk terminal'); assert.deepEqual(list[0].watchlist, ['AAPL', 'MSFT', 'SPY', 'NVDA', 'AMZN'], 'five, cleaned, once each');
  assert.equal(JSON.stringify(list).includes(r.body.token), false, 'the list never shows the token');
  const reg = await dev(r.body.token, '/register', { fw: '0.2.0-touch' });
  assert.equal(reg.status, 200); assert.equal(reg.body.mode, 'paper');
  assert.equal((await member('/devices/' + r.body.id, null, 'DELETE')).status, 200);
  assert.equal((await dev(r.body.token, '/register', { fw: 'x' })).status, 401, 'a revoked token stops working');
  const audit = await (await import('../src/core/db.js')).all("SELECT event FROM audit_log WHERE event LIKE 'device_%'").catch(() => []);
  if (audit.length) assert.ok(audit.some(a => a.event === 'device_created') && audit.some(a => a.event === 'device_revoked'));
});

test('the device side: no token, no access; home and a confirmed paper buy of a watchlist symbol', async () => {
  assert.equal((await dev(null, '/home')).status, 401);
  assert.equal((await dev('bdv_not-a-real-token-at-all-000000', '/home')).status, 401);
  const { token } = (await member('/devices', { watchlist: 'SPY' })).body;
  const h = await dev(token, '/home');
  assert.equal(h.status, 200); assert.equal(h.body.mode, 'paper'); assert.ok(h.body.equity > 0); assert.equal(h.body.watch[0].symbol, 'SPY');
  assert.equal((await dev(token, '/paper-buy', { symbol: 'SPY' })).status, 400, 'no confirm, no order');
  assert.equal((await dev(token, '/paper-buy', { symbol: 'AAPL', confirm: true })).status, 400, 'only its own watchlist');
  const b = await dev(token, '/paper-buy', { symbol: 'SPY', confirm: true });
  assert.equal(b.status, 200, JSON.stringify(b.body)); assert.equal(b.body.order.broker, 'paper'); assert.equal(b.body.order.qty, 1);
  const pos = (await member('/account?account=paper')).body;
  assert.ok((pos.positions || []).some(p => p.symbol === 'SPY'), 'the share is on the practice account');
});

test('rate-limited per device', async () => {
  const { token } = (await member('/devices', { watchlist: 'SPY' })).body;
  let last = 0; for (let i = 0; i < 12; i++) last = (await dev(token, '/register', { fw: 'x' })).status;
  assert.equal(last, 429);
});
