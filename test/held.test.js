// POS-08: a closed position leaves every positions list right away, however it was closed.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import { goneFrom, changedSince, nextIn, watchHeld, wrote } from '../public/held-watch.js';

const B = { up: true, positions: [] };
const broker = http.createServer((q, s) => {
  const say = (c, o) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  if (q.url.startsWith('/v2/account')) return say(200, { account_number: 'PA1', equity: '1000', cash: '1000', buying_power: '1000', status: 'ACTIVE' });
  if (q.url.startsWith('/v2/positions')) return B.up ? say(200, B.positions) : say(500, { message: 'down' });
  say(200, []);
}); await new Promise(r => broker.listen(0, r));
process.env.ALPACA_TRADING_URL = `http://127.0.0.1:${broker.address().port}`;
const srv = await serve(); after(() => { srv.close(); broker.close(); });
const ann = srv.client(), bob = srv.client(); await ann.signup('held-ann@example.com'); await bob.signup('held-bob@example.com');
const id = async e => (await one('SELECT id FROM users WHERE email = ?', e)).id, A = await id('held-ann@example.com');
const pos = (symbol, qty) => run("INSERT INTO positions (user_id, account, symbol, qty, avg_price) VALUES (?, 'paper', ?, ?, 10) ON CONFLICT(user_id, account, symbol) DO UPDATE SET qty = excluded.qty", A, symbol, qty);
const wait = async (ok, ms = 3000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) assert.fail('waited too long'); await new Promise(r => setTimeout(r, 10)); } };

test('the server says what is held now: only your own, nothing closed, and never a guess when a broker is silent', async () => {
  assert.equal((await srv.client()('/positions/held')).status, 401);
  await pos('AAPL', 5); await pos('MSFT', -2); await pos('BTC/USD', 0.5);
  let r = await ann('/positions/held?accounts=paper'); assert.equal(r.status, 200);
  assert.deepEqual(r.body.accounts, { paper: { held: { AAPL: 5, MSFT: -2, 'BTC/USD': 0.5 } } }); assert.ok(r.body.every <= 5000);
  assert.deepEqual((await bob('/positions/held')).body.accounts.paper.held, {}, "never another member's");
  await pos('AAPL', 0); r = await ann('/positions/held'); assert.equal('AAPL' in r.body.accounts.paper.held, false);
  assert.deepEqual((await ann('/positions/held?accounts=alpaca')).body.accounts.alpaca, { error: true }, 'not connected: no answer, not "nothing held"');
  assert.equal((await ann('/alpaca/keys', { keyId: 'PKTEST', secret: 'secret' })).status, 200);
  B.positions = [{ symbol: 'KO', qty: '3' }, { symbol: 'BTCUSD', qty: '0.1' }];
  r = await ann('/positions/held?accounts=paper,alpaca'); assert.deepEqual(r.body.accounts.alpaca.held, { KO: 3, BTCUSD: 0.1 });
  B.positions = []; assert.deepEqual((await ann('/positions/held?accounts=alpaca')).body.accounts.alpaca, { held: {} }, 'closed at the broker: gone in the next answer');
  B.up = false; assert.deepEqual((await ann('/positions/held?accounts=alpaca')).body.accounts.alpaca, { error: true }); B.up = true;
  for (const bad of ['a b', '../x', 'alpaca:1;', Array.from({ length: 13 }, (_, i) => 'alpaca:' + (i + 1)).join()]) assert.equal((await ann('/positions/held?accounts=' + encodeURIComponent(bad))).status, 400, bad);
});

test('which rows go: only with a clear answer', () => {
  const rows = [{ symbol: 'AAPL', account: 'a' }, { symbol: 'KO', account: 'b' }], names = l => l.map(r => r.symbol);
  assert.deepEqual(names(goneFrom(rows, { a: { held: {} }, b: { held: { KO: 1 } } })), ['AAPL']);
  assert.deepEqual(goneFrom(rows, { a: { error: true }, b: { held: { KO: 1 } } }), []); assert.deepEqual(goneFrom(rows, {}), []); assert.deepEqual(goneFrom(rows, null), []);
  const merged = [{ symbol: 'AAPL' }, { symbol: 'BTC/USD' }];
  assert.deepEqual(goneFrom(merged, { a: { held: {} }, b: { held: { AAPL: 1, BTCUSD: 1 } } }), [], 'still in another account; BTCUSD is BTC/USD');
  assert.deepEqual(goneFrom(merged, { a: { held: {} }, b: { error: true } }), [], 'one account silent: nothing goes');
  assert.deepEqual(names(goneFrom(merged, { a: { held: {} }, b: { held: {} } })), ['AAPL', 'BTC/USD']);
  assert.deepEqual(changedSince(null, { a: { held: { X: 1 } } }), []); assert.deepEqual(changedSince({ a: { held: { X: 1, Y: 2 } } }, { a: { held: { Y: 2, X: 1 } } }), []);
  assert.deepEqual(changedSince({ a: { held: { X: 2 } } }, { a: { held: { X: 1 } } }), ['a']); assert.deepEqual(changedSince({ a: { held: { X: 2 } } }, { a: { error: true } }), []);
  assert.ok(nextIn(4000, 100, 0) < 1000); assert.equal(nextIn(4000, 1e6, 0), 4000); assert.equal(nextIn(4000, 100, 2), 16000); assert.equal(nextIn(4000, 100, 9), 60000);
});

test('the watcher: rows leave once, a purchase made meanwhile stays, and it stops with the page', async () => {
  globalThis.document ??= { hidden: false }; const el = { isConnected: false, querySelectorAll: () => [] };
  let rows = [{ symbol: 'AAPL' }, { symbol: 'KO' }], held = { AAPL: 1, KO: 1 }, asks = 0, hold = null; const gone = [];
  const api = async p => { asks++; assert.equal(p, '/positions/held?accounts=paper'); const h = { ...held }; if (hold) await hold; if (held === null) throw new Error('down'); return { accounts: { paper: { held: h } }, every: 1000 }; };
  watchHeld({ api, el, accounts: ['paper'], shown: () => rows, onGone: g => { gone.push(...g.map(r => r.symbol)); rows = rows.filter(r => !g.includes(r)); } });
  await new Promise(r => setTimeout(r, 60)); assert.equal(asks, 0, 'not before the list is on the page');
  el.isConnected = true; await wait(() => asks === 1); assert.deepEqual(gone, []);
  delete held.AAPL; wrote(); await wait(() => gone.length === 1); assert.deepEqual(gone, ['AAPL']); assert.deepEqual(rows.map(r => r.symbol), ['KO']);
  let go; hold = new Promise(r => { go = r; }); const n = asks; wrote(); await wait(() => asks > n);
  rows.push({ symbol: 'NEW' }); hold = null; go(); await new Promise(r => setTimeout(r, 50)); assert.ok(rows.some(r => r.symbol === 'NEW'), 'bought after the question was sent');
  held.NEW = 1; el.isConnected = false; wrote(); await new Promise(r => setTimeout(r, 50)); const end = asks; await new Promise(r => setTimeout(r, 1200)); assert.equal(asks, end, 'the page is gone, so nothing asks any more');
});

test('POSCL-01: after an order every copy is read again, in this process and the others, and the screens are told', async () => {
  const HC = await import('../src/trading/holdings-changed.js'), got = []; HC.onHoldings((u, a) => got.push(u + a));
  const t0 = (await ann('/positions/held?accounts=paper')).body.every; assert.equal(t0, 3000);
  assert.equal(HC.isHot(A, 'snap:9'), false);
  process.emit('message', { qpBus: 1, type: 'holdings', data: { userId: A, account: 'snap:9' } }); // what a helper hears from the leader
  assert.equal(HC.isHot(A, 'snap:9'), true); assert.deepEqual(got, [A + 'snap:9']); assert.equal(HC.isHot(A + 1, 'snap:9'), false, 'only this member');
  assert.equal((await ann('/positions/held?accounts=snap:9')).body.every, 4000, 'asked more often for a minute');
  const ac = new AbortController(), r = await fetch(srv.base + '/api/sync/stream?screen=abcdef123456', { headers: { cookie: ann.cookie() }, signal: ac.signal }), rd = r.body.getReader(); let text = '';
  await run("UPDATE paper_accounts SET cash = 100000 WHERE user_id = ?", A); await ann('/orders', { account: 'paper', symbol: 'MSFT', side: 'buy', qty: 1 });
  for (let i = 0; i < 20 && !/"topic":"holdings"/.test(text); i++) text += new TextDecoder().decode((await rd.read()).value);
  assert.match(text, /"topic":"holdings"/); ac.abort();
});
