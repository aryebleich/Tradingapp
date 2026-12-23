// ALERT-04: a trend line's price moves by trading day, alerts fire on the cross, and a price alert can be moved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { lineAt, cleanLine, sameLine } from '../public/trendline.js';

const P = await import('../src/market/price-alerts.js'), ST = await import('../src/market/streams.js'), DB = await import('../src/core/db.js');
let srv, A, B, me; before(async () => { srv = await serve(); A = srv.client(); B = srv.client(); me = await A.signup('a@test.com'); await B.signup('b@test.com'); }); after(() => srv?.close());
const ny = (m, d, h = 0, mi = 0) => Date.UTC(2026, m - 1, d, h + 5, mi), near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} is not ${y}`); // winter time

test('the line skips weekends and holidays, like the chart', () => {
  // Mon 23 and Wed 25 November 2026; Thursday 26 is Thanksgiving.
  const l = { a: { t: ny(11, 23), p: 100 }, b: { t: ny(11, 25), p: 102 } };
  near(lineAt(l, ny(11, 24), 'AAPL'), 101); near(lineAt(l, ny(11, 27, 11), 'AAPL'), 103); near(lineAt(l, ny(11, 28, 12), 'AAPL'), 103); near(lineAt(l, ny(11, 30, 15, 59), 'AAPL'), 104);
  const utc = { a: { t: Date.UTC(2026, 10, 23), p: 100 }, b: { t: Date.UTC(2026, 10, 25), p: 102 } }; near(lineAt(utc, ny(11, 27, 11), 'AAPL'), 103);
  const intraday = { a: { t: ny(11, 23, 9, 30), p: 100 }, b: { t: ny(11, 24, 9, 30), p: 110 } }; near(lineAt(intraday, ny(11, 24, 12, 45), 'AAPL'), 115); near(lineAt(intraday, ny(11, 24, 20), 'AAPL'), 120);
  near(lineAt({ a: { t: 0, p: 10 }, b: { t: 100, p: 20 } }, 150, 'BTC/USD'), 25);
  assert.equal(lineAt({ a: { t: ny(11, 23), p: 2 }, b: { t: ny(11, 24), p: 1 } }, ny(11, 30), 'AAPL'), null, 'never below zero');
});
test('only a readable line across two trading days is accepted', () => {
  const now = ny(12, 1, 12), ok = { a: { t: ny(11, 23), p: 100 }, b: { t: ny(11, 25), p: 102 } };
  assert.deepEqual(cleanLine({ a: ok.b, b: ok.a, x: 1 }, 'AAPL', now), ok, 'points are put in order, extras dropped'); assert.ok(sameLine(ok, { a: ok.b, b: ok.a }));
  for (const bad of [null, {}, { a: ok.a }, { a: ok.a, b: { t: 'x', p: 1 } }, { a: ok.a, b: { t: ny(11, 25), p: -1 } }, { a: ok.a, b: { t: now + 9 * 864e5, p: 1 } }, { a: { t: 5, p: 1 }, b: ok.b }]) assert.throws(() => cleanLine(bad, 'AAPL', now), e => e.status === 400 && /can't be read/.test(e.message));
  assert.throws(() => cleanLine({ a: ok.a, b: { t: ny(11, 23, 15), p: 1 } }, 'AAPL', now), /two trading days/); assert.throws(() => cleanLine({ a: { t: ny(11, 28), p: 1 }, b: { t: ny(11, 29), p: 2 } }, 'AAPL', now), /two trading days/, 'a weekend has none');
});
test('a trend alert is saved, fires once on the live price, and stays private', async () => {
  const day = 864e5, t0 = Math.floor(Date.now() / day) * day, line = { a: { t: t0 - 40 * day, p: 100 }, b: { t: t0 - 20 * day, p: 100 } };
  assert.equal((await A('/alerts', { symbol: 'AAPL', kind: 'trend', op: 'above' })).status, 400); assert.equal((await A('/alerts', { symbol: 'AAPL', kind: 'trend', op: 'above', line })).status, 200);
  const row = (await A('/alerts')).body[0]; assert.deepEqual([row.kind, row.price, JSON.parse(row.line)], ['trend', 100, line]); assert.equal((await B('/alerts')).body.length, 0);
  const sent = [], say = async (u, m) => sent.push([u, m]); await DB.run("UPDATE alerts SET active = active"); ST.resetAlertCache();
  await ST.checkTick('AAPL', 99.9, say); assert.equal(sent.length, 0); await ST.checkTick('AAPL', 100.5, say); await ST.checkTick('AAPL', 101, say);
  assert.equal(sent.length, 1); assert.equal(sent[0][0], me.id); assert.match(sent[0][1], /AAPL is 100\.50, above your trend line \(100\.00 now\)/);
  assert.equal(P.evaluate({ ...row, line: '{' }, { px: 500 }), null);
});
test('moving a price alert: the owner only, checked, and never fired at the old price', async () => {
  await A('/alerts', { symbol: 'MSFT', op: 'above', price: 400 }); const a = (await A('/alerts')).body[0];
  assert.equal((await B(`/alerts/${a.id}`, { price: 1, op: 'above' }, 'PUT')).status, 404);
  for (const b of [{ price: -5, op: 'above' }, { price: 'x', op: 'above' }, { price: 5, op: 'no' }]) assert.equal((await A(`/alerts/${a.id}`, b, 'PUT')).status, 400);
  assert.deepEqual((await A(`/alerts/${a.id}`, { price: 420.5, op: 'above' }, 'PUT')).body, { ok: true, id: a.id, price: 420.5, op: 'above' });
  assert.equal(await P.claim(a), false, 'another server still holding 400 cannot fire it'); const b = (await A('/alerts')).body[0]; assert.deepEqual([b.price, b.active], [420.5, 1]); assert.equal(await P.claim(b), true);
  assert.equal((await A(`/alerts/${a.id}`, { price: 430, op: 'above' }, 'PUT')).status, 404, 'an alert that went off stays off'); assert.equal((await A(`/alerts/${a.id}`, { active: true }, 'PUT')).status, 200); assert.equal((await A('/alerts')).body[0].active, 1, 'turning on still works');
  const trend = (await A('/alerts')).body.find(x => x.kind === 'trend'); await A(`/alerts/${trend.id}`, { active: true }, 'PUT'); assert.equal((await A(`/alerts/${trend.id}`, { price: 5, op: 'above' }, 'PUT')).status, 400);
});
