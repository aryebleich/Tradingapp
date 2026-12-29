// WATCH-01: watchlists that work with every account, practice money included; and members see the useful part of a
// paragraph that also holds a setup note.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { app } = await import('../server.js');
const server = app.listen(0); await new Promise(r => server.once('listening', r));
const base = `http://localhost:${server.address().port}/api`;
const client = () => { let cookie = ''; return async (p, body, method) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, body: await r.json().catch(() => null) }; }; };
test.after(() => server.close());

test('a practice-money member has a watchlist, shared with Market overview, and can add more', async () => {
  const c = client(), other = client();
  assert.equal((await client()('/watchlists')).status, 401, 'signed out');
  await c('/auth/register', { email: 'wl1@example.com', password: 'Str0ngPassword1', agree: true }); await other('/auth/register', { email: 'wl2@example.com', password: 'Str0ngPassword1', agree: true });
  let l = (await c('/watchlists')).body; assert.deepEqual([l.length, l[0].id, l[0].assets.map(a => a.symbol)], [1, 'main', ['AAPL', 'MSFT', 'NVDA']]);
  assert.deepEqual((await c('/watchlists/main/assets', { symbol: 'tqqq' })).body.assets.at(-1), { symbol: 'TQQQ' });
  assert.equal((await c('/watchlists/main/assets', { symbol: 'TQQQ' })).body.assets.length, 4, 'no doubles');
  await c('/watchlists/main/assets/MSFT', null, 'DELETE');
  assert.deepEqual((await c('/market/overview')).body.watch.map(w => w.symbol), ['AAPL', 'NVDA', 'TQQQ'], 'the same list on Market overview');
  const w = (await c('/watchlists', { name: 'Crypto', symbols: ['btc/usd'] })).body; assert.deepEqual(w.assets, [{ symbol: 'BTC/USD' }]);
  assert.equal((await c('/watchlists/' + w.id, { name: 'Coins' }, 'PUT')).body.name, 'Coins');
  assert.equal((await other('/watchlists/' + w.id)).status, 404, "another member's list is not found");
  assert.equal((await other('/watchlists/' + w.id, null, 'DELETE')).status, 404); assert.equal((await c('/watchlists/' + w.id)).status, 200);
  assert.equal((await c('/watchlists/' + w.id, null, 'DELETE')).status, 200); assert.equal((await c('/watchlists')).body.length, 1);
});

test('limits: names, symbols, sizes, and My watchlist stays', async () => {
  const c = client(); await c('/auth/register', { email: 'wl3@example.com', password: 'Str0ngPassword1', agree: true });
  assert.equal((await c('/watchlists', { name: ' ' })).status, 400);
  for (const symbol of ['', '<b>', 'TOO LONG NAME']) assert.equal((await c('/watchlists/main/assets', { symbol })).status, 400, symbol);
  assert.equal((await c('/watchlists/main', null, 'DELETE')).status, 400);
  const many = Array.from({ length: 201 }, (_, i) => 'A' + String.fromCharCode(65 + i % 26) + String.fromCharCode(65 + Math.floor(i / 26)));
  assert.equal((await c('/watchlists', { name: 'Big', symbols: many })).status, 400);
  assert.equal((await c('/watchlists', { name: 'Big', symbols: many.slice(0, 200) })).status, 200);
});

test('prices come with their source, or say there is none', async () => {
  const c = client(); await c('/auth/register', { email: 'wl4@example.com', password: 'Str0ngPassword1', agree: true });
  const p = (await c('/watchlists/main/prices')).body; assert.equal(p.length, 3);
  for (const r of p) { assert.ok(Array.isArray(r.closes)); assert.ok(r.price == null || r.freshness?.label, r.symbol); }
});

test('members keep the useful sentences next to a setup note', () => {
  const s = fs.readFileSync('public/app.js', 'utf8'), re = new RegExp(s.match(/const SETUP_NOTE = \/(.+)\/;/)[1]);
  assert.ok(!re.test('Your code runs in your browser (Pyodide), not on the server.'));
  assert.ok(re.test('Bank linking is not set up on this server yet.')); assert.ok(re.test('Add a key in Admin → Keys.'));
  assert.match(s, /split\(\/\(\?<=\[\.!\?\]\)\\s\+\/\)\.filter\(x => !SETUP_NOTE\.test\(x\)\)/);
});
