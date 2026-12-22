// PAUSE-01: on a paused day no automation opens anything; closing sells and orders by hand still go through.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const P = await import('../src/trading/pausedays.js');
const { run, one, all, now } = await import('../src/core/db.js');
const { nyTime } = await import('../src/core/time.js');
const { placeOrder, accountSummary } = await import('../src/trading/brokers.js');
const { checkOrder } = await import('../src/trading/risk.js');

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());
const today = () => nyTime().day;

test('dates are checked, cleaned and matched', () => {
  const s = P.cleanPause({ dates: [{ from: '2027-03-05', to: '2027-03-09', note: '  a   trip ' }, { from: '2026-01-01' }, { from: '2027-01-04' }], fomc: true, earnings: 'x' }, '2026-12-22');
  assert.deepEqual(s, { dates: [{ from: '2027-01-04', to: '2027-01-04', note: '' }, { from: '2027-03-05', to: '2027-03-09', note: 'a trip' }], fomc: true, earnings: 'off' });
  assert.match(P.dayReason(s, '2027-03-07'), /a trip/); assert.equal(P.dayReason(s, '2027-03-10'), null);
  assert.match(P.dayReason(s, '2027-01-27'), /Federal Reserve/); assert.equal(P.dayReason(s, '2027-10-27'), null);
  for (const dates of [[{ from: '2027-02-30' }], [{ from: '2027-03-09', to: '2027-03-01' }], [{ from: '2031-01-01' }], 'x', [null]]) assert.throws(() => P.cleanPause({ dates }, '2026-12-22'));
  assert.throws(() => P.cleanPause({ dates: Array.from({ length: 41 }, (_, i) => ({ from: new Date(Date.parse('2027-01-01') + i * 864e5).toISOString().slice(0, 10) })) }, '2026-12-22'), /Up to 40/);
});

test('every kind of automation is stopped from opening; closing and hand orders go through', async () => {
  const c = srv.client(), u = await c.signup('pause@example.com');
  assert.equal((await srv.client()('/risk/pause')).status, 401);
  assert.equal((await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', notional: 2000 })).status, 200);
  const r = await c('/risk/pause', { dates: [{ from: today(), note: 'Rest' }] }, 'PUT');
  assert.equal(r.status, 200); assert.match(r.body.today, /Rest/);
  assert.equal((await c('/risk/pause', { dates: [{ from: 'soon' }] }, 'PUT')).status, 400);
  assert.equal((await c('/risk/pause')).body.settings.dates.length, 1); // the bad save changed nothing
  for (const source of ['bot', 'scanner:1', 'strategy:1', 'basket:1', 'agent:1', 'agent', 'aibot', 'aisignal', 'aifund', 'webhook', 'schedule', 'fleet:1', 'momentum', 'intraday', 'newspicks', 'drip', 'roundup', 'family', 'livepair:1', 'something-new'])
    await assert.rejects(placeOrder(u.id, 'paper', { symbol: 'AAPL', side: 'buy', notional: 50 }, source), e => e.paused === true && /Automation is paused today/.test(e.message), source);
  assert.ok(await placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'sell', qty: 0.1 }, 'bot'));
  assert.ok(await placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'sell', qty: 0.1 }, 'guard'));
  assert.equal((await c('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', notional: 50 })).status, 200);
  assert.ok(await placeOrder(u.id, 'paper', { symbol: 'AAPL', side: 'buy', notional: 50, byHand: true }, 'equalize')); // approved by the member
  // Shorts: opening one is stopped, buying one back is not (up to its size); unreadable positions let only sells through.
  const at = qty => async () => ({ equity: 1e5, positions: [{ symbol: 'XYZ', qty, value: qty * 10 }] }), chk = (o, summarize) => checkOrder(u.id, 'paper', { symbol: 'XYZ', ...o }, 'livepair:1', { summarize, price: async () => 10 });
  await chk({ side: 'buy', qty: 5 }, at(-5)); await assert.rejects(chk({ side: 'buy', qty: 6 }, at(-5)), /paused/); await assert.rejects(chk({ side: 'sell', qty: 5 }, at(0)), /paused/);
  const down = async () => { throw new Error('down'); };
  await chk({ side: 'sell', qty: 5 }, down); await assert.rejects(chk({ side: 'buy', qty: 5 }, down), /paused/);
  assert.equal((await c('/risk/pause', { dates: [] }, 'PUT')).body.today, null);
  assert.ok(await placeOrder(u.id, 'paper', { symbol: 'AAPL', side: 'buy', notional: 50 }, 'bot'));
});

test('earnings: only the stock that reports, or everything when a held stock reports; no data pauses nothing', async () => {
  const c = srv.client(), u = await c.signup('pause2@example.com');
  const deps = { reports: async () => [{ symbol: 'NVDA' }], held: async () => new Set(['SPY']) }, ask = (o = {}) => P.pausedFor(u.id, { deps, ...o });
  await c('/risk/pause', { earnings: 'stock' }, 'PUT');
  assert.match((await ask({ symbol: 'NVDA' })).why, /NVDA reports/); assert.equal(await ask({ symbol: 'AAPL' }), null); assert.equal(await ask(), null);
  await c('/risk/pause', { earnings: 'all' }, 'PUT');
  assert.equal(await ask({ symbol: 'AAPL' }), null); deps.held = async () => new Set(['NVDA']); assert.match((await ask()).why, /which you hold/);
  deps.reports = async () => { throw new Error('down'); }; assert.equal(await ask(), null);
});

test('the runners: a scheduled buy is skipped with the reason, a scheduled close runs, a rebalance is left whole', async () => {
  const c = srv.client(), u = await c.signup('pause3@example.com');
  await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', notional: 1000 });
  await c('/risk/pause', { dates: [{ from: today() }] }, 'PUT');
  const { runScheduledOrders } = await import('../src/core/scheduler.js'), t = Date.parse('2026-10-23T15:00:00Z'); // a Friday, 11:00 in New York
  const ins = (side, extra = {}) => run('INSERT INTO scheduled_orders (user_id, account, symbol, side, qty, notional, repeat, next_run, active, created_at, close_mode) VALUES (?,?,?,?,?,?,?,?,1,?,?)', u.id, 'paper', 'SPY', side, extra.qty ?? null, extra.notional ?? null, 'once', t - 1000, t, extra.close ?? null);
  await ins('buy', { notional: 100 }); await ins('sell', { close: 'all' });
  await runScheduledOrders(t);
  const [buy, close] = await all('SELECT last_result FROM scheduled_orders WHERE user_id = ? ORDER BY id', u.id);
  assert.match(buy.last_result, /^skipped: .*Automation is paused today/); assert.match(close.last_result, /^sent/);
  assert.equal((await accountSummary(u.id, 'paper')).positions.length, 0);
  // Rebalances: refused before any order when automatic.
  const { execute } = await import('../src/rotation/runner.js');
  await assert.rejects(execute({ id: 1, account: 'paper' }, u.id, { kind: 'auto' }), e => e.paused);
  // A DCA bot waits: its turn is not used up.
  const { stepBot } = await import('../src/ai/aibots.js');
  const id = Number((await run("INSERT INTO ai_bots (user_id, name, kind, symbol, account, config, state, every_min, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)", u.id, 'D', 'dca', 'BTC/USD', 'paper', JSON.stringify({ amountUsd: 10, everyDays: 7 }), '{}', 5, t)).lastInsertRowid);
  assert.match(await stepBot(await one('SELECT * FROM ai_bots WHERE id = ?', id), { lastPrice: async () => 1, placeOrder: () => assert.fail('no order') }), /^paused today/);
  assert.equal((await one('SELECT state FROM ai_bots WHERE id = ?', id)).state, '{}');
});
