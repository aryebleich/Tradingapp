// ALERT-02: price, percent-move and moving-average alerts; once, or repeating with a quiet period.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const P = await import('../src/market/price-alerts.js');
const { one, run } = await import('../src/core/db.js');
let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());

// 2026-12-10 15:00 UTC = 10:00 in New York; daily bars for the 250 sessions before it, closing at 100,
// then today's bar opening at 102.
const T = Date.UTC(2026, 11, 10, 15), DAY = 864e5;
const bars = [...Array(250)].map((_, i) => ({ t: T - (250 - i) * DAY, o: 100, h: 100, l: 100, c: i < 200 ? 90 : 100 })).concat([{ t: T - 30 * 60e3, o: 102, h: 103, l: 101, c: 102 }]);

test('parseAlert: plain messages for bad input; sensible limits', () => {
  assert.throws(() => P.parseAlert({ symbol: '<x>', op: 'above', price: 1 }), /ticker/);
  assert.throws(() => P.parseAlert({ symbol: 'AAPL', op: 'sideways', price: 1 }), /above or below/);
  assert.throws(() => P.parseAlert({ symbol: 'AAPL', kind: 'pct_close', op: 'above', price: 500 }), /0\.1% and 100%/);
  assert.throws(() => P.parseAlert({ symbol: 'AAPL', kind: 'sma', op: 'above', price: 33 }), /20, 50, 200/);
  assert.throws(() => P.parseAlert({ symbol: 'AAPL', kind: 'magic', op: 'above', price: 1 }), /what the alert watches/);
  assert.deepEqual(P.parseAlert({ symbol: 'aapl', op: 'below', price: '180' }), { symbol: 'AAPL', kind: 'price', op: 'below', price: 180, repeat: 0, quiet_min: null });
  assert.equal(P.parseAlert({ symbol: 'AAPL', kind: 'pct_open', op: 'above', price: 2, repeat: true, quiet_min: 1 }).quiet_min, 15, 'never quieter than 15 minutes');
});

test('evaluate: price, moves from the close and the open, moving-average crosses', () => {
  const ctx = P.contextFrom(bars, 104, T);
  assert.equal(ctx.prevClose, 100); assert.equal(ctx.open, 102); assert.equal(ctx.sma[20], 100); assert.equal(ctx.sma[200], (150 * 90 + 50 * 100) / 200);
  assert.match(P.evaluate({ symbol: 'X', kind: 'price', op: 'above', price: 103 }, ctx), /X is 104\.00 \(above 103\)/);
  assert.equal(P.evaluate({ symbol: 'X', kind: 'price', op: 'below', price: 103 }, ctx), null);
  assert.match(P.evaluate({ symbol: 'X', kind: 'pct_close', op: 'above', price: 4 }, ctx), /up 4\.00% from yesterday's close/);
  assert.equal(P.evaluate({ symbol: 'X', kind: 'pct_close', op: 'below', price: 4 }, ctx), null, 'down 4% needs a fall');
  assert.match(P.evaluate({ symbol: 'X', kind: 'pct_open', op: 'above', price: 1.5 }, ctx), /up 1\.96% from today's open/);
  assert.equal(P.evaluate({ symbol: 'X', kind: 'pct_open', op: 'above', price: 3 }, ctx), null);
  assert.match(P.evaluate({ symbol: 'X', kind: 'sma', op: 'above', price: 200 }, ctx), /above its 200-day average \(92\.50\)/);
  assert.equal(P.evaluate({ symbol: 'X', kind: 'sma', op: 'above', price: 50 }, P.contextFrom(bars.slice(-10), 104, T)), null, 'not enough days: never fires');
});

test('runPriceAlerts: a one-time alert turns off; a repeating one waits out its quiet period', async () => {
  const c = srv.client(), u = await c.signup('alerts-two@example.com');
  assert.equal((await c('/alerts', { symbol: 'ZZZ', kind: 'pct_close', op: 'above', price: 3 })).status, 200);
  assert.equal((await c('/alerts', { symbol: 'ZZZ', kind: 'sma', op: 'above', price: 20, repeat: true, quiet_min: 60 })).status, 200);
  assert.equal((await c('/alerts', { symbol: 'ZZZ', kind: 'sma', op: 'above', price: 7 })).status, 400);
  const sent = [], deps = t => ({ t, lastPrice: async () => 104, dailyBars: async () => bars, notify: async (id, m) => { if (id === u.id) sent.push(m); } });
  await P.runPriceAlerts(deps(T));
  assert.equal(sent.length, 2); assert.match(sent.join('\n'), /This alert is now off/);
  await P.runPriceAlerts(deps(T + 30 * 60e3));
  assert.equal(sent.length, 2, 'quiet for an hour, and the one-time alert is off');
  await P.runPriceAlerts(deps(T + 61 * 60e3));
  assert.equal(sent.length, 3, 'the repeating alert fires again after its quiet hour');
  const list = (await c('/alerts')).body.filter(a => a.symbol === 'ZZZ');
  assert.deepEqual(list.map(a => [a.kind, a.active, a.fire_count]).sort(), [['pct_close', 0, 1], ['sma', 1, 2]]);
  // Turned back on by its owner only.
  const off = list.find(a => !a.active);
  assert.equal((await srv.client()('/alerts/' + off.id, { active: true }, 'PUT')).status, 401);
  const other = srv.client(); await other.signup('alerts-other@example.com');
  await other('/alerts/' + off.id, { active: true }, 'PUT');
  assert.equal((await one('SELECT active FROM alerts WHERE id = ?', off.id)).active, 0, 'another member changes nothing');
  await c('/alerts/' + off.id, { active: true }, 'PUT');
  assert.equal((await one('SELECT active FROM alerts WHERE id = ?', off.id)).active, 1);
  await run('DELETE FROM alerts WHERE user_id = ?', u.id);
});
