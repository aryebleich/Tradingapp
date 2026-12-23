// RISK-02, LEV-11, EXPORT-01 and TVPACK-01: one message when a rule stops an automation, one when a leveraged fund
// was held too long, files on a schedule, and TradingView messages that really parse and test on paper only.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const { all, one, run } = await import('../src/core/db.js'), { placeOrder } = await import('../src/trading/brokers.js');
const { noticeBlocked } = await import('../src/trading/blocked.js'), { runHoldReminders } = await import('../src/trading/levhold.js');
const { build, lastPeriod, runExports } = await import('../src/wealth/exports.js'), { nyAt } = await import('../src/core/time.js');
const { PACK, messages, filled } = await import('../public/tv-setup.js'), { parseSignal } = await import('../src/trading/signals.js');

let srv, c, id, other; before(async () => { srv = await serve(); await srv.client().signup('an-first@example.com'); c = srv.client(); id = (await c.signup('an@example.com')).id; other = srv.client(); await other.signup('an-other@example.com'); }); after(() => srv.close());
const inbox = async re => (await all('SELECT * FROM inbox WHERE user_id = ?', id)).filter(x => re.test(x.title + ' ' + x.body)).length;
const fill = (at, side, symbol, qty, price, account = 'paper') => run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?,?,?,?,?,?,'bot',?)", id, account, symbol, side, qty, price, at);

test('a rule that stops a bot sends one message a day; orders by hand send none', async () => {
  await c('/risk', { denySymbols: 'GME, TSLA', maxOrderUsd: 100 }, 'PUT');
  assert.notEqual((await c('/orders', { account: 'paper', side: 'buy', symbol: 'GME', notional: 50 })).status, 200); assert.equal(await inbox(/Never-buy/), 0, 'by hand');
  for (const symbol of ['GME', 'GME', 'TSLA']) await assert.rejects(placeOrder(id, 'paper', { symbol, side: 'buy', notional: 50 }, 'bot'), /blocked list/);
  assert.equal(await inbox(/Never-buy/), 1); await assert.rejects(placeOrder(id, 'paper', { symbol: 'AAPL', side: 'buy', notional: 500 }, 'webhook'), /limit per order/); assert.equal(await inbox(/Largest single buy.*webhook alert/), 1, 'another rule has its own');
  const e = Object.assign(new Error('x'), { risk: true, rule: 'deny' }), o = { account: 'paper', symbol: 'GME', side: 'buy', source: 'bot' }; assert.equal(await noticeBlocked(id, o, e), false); assert.equal(await noticeBlocked(id, o, e, Date.now() + 864e5), true, 'the next day');
  assert.equal(await noticeBlocked(id, o, new Error('broker down')), false, 'only rules');
  const b = (await c('/risk')).body.blocked; assert.ok(b.some(x => x.rule === 'Largest single buy' && x.symbol === 'AAPL')); assert.equal((await other('/risk')).body.blocked.length, 0);
  await c('/risk', { denySymbols: '', maxOrderUsd: 0 }, 'PUT');
});

test('a leveraged fund held past the chosen days: one message, again only for a new hold, never a sale', async () => {
  const day = 864e5, t = Date.now(); await fill(t - 12 * day, 'buy', 'TQQQ', 5, 50); await fill(t - 3 * day, 'buy', 'SOXL', 5, 20);
  assert.equal(await runHoldReminders(t), 0, 'off by default'); for (const days of [-1, 366, 1.5, 'x']) assert.equal((await c('/tools/decay/remind', { days }, 'PUT')).status, 400);
  assert.equal((await c('/tools/decay/remind', { days: 10 }, 'PUT')).body.days, 10); assert.equal((await c('/tools/decay')).body.remind, 10);
  assert.equal(await runHoldReminders(t), 1); assert.equal(await runHoldReminders(t), 0); assert.equal(await inbox(/TQQQ: held 12 days/), 1); assert.equal(await runHoldReminders(t + 8 * day), 1, 'then SOXL');
  await fill(t + 9 * day, 'sell', 'TQQQ', 5, 50); await runHoldReminders(t + 9 * day); await fill(t + 10 * day, 'buy', 'TQQQ', 1, 50); assert.equal(await runHoldReminders(t + 21 * day), 1, 'a new hold');
  assert.equal((await all("SELECT 1 FROM fills WHERE user_id = ? AND side = 'sell'", id)).length, 1); await c('/tools/decay/remind', { days: 0 }, 'PUT'); await run('DELETE FROM fills WHERE user_id = ?', id);
});

test('periods, gains, open lots and safe cells', () => {
  assert.deepEqual(lastPeriod('weekly', '2026-12-26'), { from: '2026-12-19', to: '2026-12-25' }); assert.deepEqual(lastPeriod('weekly', '2026-12-25'), { from: '2026-12-12', to: '2026-12-18' }); assert.deepEqual(lastPeriod('monthly', '2027-01-01'), { from: '2026-12-01', to: '2026-12-31' });
  const at = (d, m = 600) => nyAt(d, m), f = (d, side, qty, price, symbol = 'AAPL', m) => ({ account: 'paper', symbol, side, qty, price, source: '=cmd()', at: at(d, m) });
  const r = build([f('2025-11-03', 'buy', 10, 100), f('2026-12-21', 'sell', 4, 150), f('2026-12-25', 'buy', 1, 90, 'MSFT', 1430), f('2026-12-26', 'sell', 6, 1, 'AAPL', 5)], [{ account: 'paper', day: '2026-12-18', equity: 1000 }, { account: 'paper', day: '2026-12-24', equity: 1200 }], { from: '2026-12-19', to: '2026-12-25' });
  assert.equal(r.trades.trim().split('\n').length, 3, 'late Friday in, Saturday out'); assert.match(r.trades, /2026-12-25,paper,MSFT/); assert.match(r.trades, /'=cmd\(\)/);
  assert.match(r.pnl, /paper,AAPL,200,0,200,1,/); assert.match(r.pnl, /value on 2026-12-18,1000/); assert.match(r.pnl, /value on 2026-12-24,1200/);
  assert.match(r.lots, /paper,AAPL,long,6,2025-11-03,100,600,long-term/); assert.match(r.lots, /MSFT,long,1,2026-12-25,90,90,short-term/);
});

test('a scheduled file is made once and only its owner can download it', async () => {
  const sat = nyAt('2026-12-26', 480); await fill(nyAt('2026-12-22', 600), 'buy', 'AAPL', 2, 100);
  assert.equal(await runExports(sat), 0, 'off by default'); assert.equal((await c('/exports', { every: 'daily' }, 'PUT')).status, 400); assert.equal((await c('/exports', { every: 'weekly' }, 'PUT')).body.every, 'weekly');
  assert.equal(await runExports(nyAt('2026-12-26', 300)), 0, 'not before 7'); assert.equal(await runExports(sat), 1); assert.equal(await runExports(sat + 3600e3), 0); assert.equal(await inbox(/export is ready/), 1);
  const files = (await c('/exports')).body.files; assert.equal(files.length, 3); const f = files.find(x => x.kind === 'trades');
  const r = await fetch(`${srv.base}/api/exports/${f.id}`, { headers: { cookie: c.cookie() } }); assert.match(r.headers.get('content-disposition'), /brightolio-trades-2026-12-19-to-2026-12-25\.csv/); assert.match(await r.text(), /2026-12-22,paper,AAPL,buy,2,100,200/);
  assert.equal((await other('/exports/' + f.id)).status, 404); assert.equal((await srv.client()('/exports')).status, 401); assert.equal((await c('/exports/now', { every: 'monthly' })).status, 200);
});

test('every TradingView message is understood, and the test order goes to the practice account only', async () => {
  for (const p of PACK) for (const [, m] of messages(p)) { const s = parseSignal(filled(m)); assert.equal(s.symbol, 'AAPL'); assert.ok(['buy', 'exit'].includes(s.action)); JSON.parse(m); }
  await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", id); (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
  const h = (await c('/signals/hooks', { name: 'tv', accounts: ['alpaca'], sizeMode: 'dollars', size: 100 })).body; const hid = h.id || (await one('SELECT id FROM signal_hooks WHERE user_id = ?', id)).id;
  const r = (await c(`/signals/hooks/${hid}/test`, { message: filled(messages(PACK[1])[0][1]), paper: true })).body; assert.equal(r.status, 'ok', JSON.stringify(r)); assert.deepEqual(r.results.map(x => x.account), ['paper']);
  assert.equal(JSON.parse((await one('SELECT accounts FROM signal_hooks WHERE id = ?', hid)).accounts)[0], 'alpaca', 'the webhook is unchanged');
});
