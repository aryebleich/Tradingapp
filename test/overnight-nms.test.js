// NMS exchanges 23/5 overnight (since 2026-12-06): overnight orders are limit orders with DAY or GTC
// and extended_hours; an overnight order is refused for a stock that is not overnight_tradable or is
// overnight_halted (the asset list is synced at 7:55 PM ET); 8 to 9 PM ET is the ATS-only window; and
// with ALPACA_OVERNIGHT_FEED=sip the overnight data merges SIP with the ATS feed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrder } from '../src/alpaca/trading.js';
import * as O from '../src/market/overnight.js';
import { tradingSession, isAtsOnly, ATS_ONLY_NOTE } from '../public/market-calendar.js';
import { stockFeeds, mergeQuotes, mergeTrades } from '../src/alpaca/data.js';

// New York times (December: UTC-5).
const TUE_2030 = Date.parse('2026-12-09T01:30:00Z'), TUE_2200 = Date.parse('2026-12-09T03:00:00Z'), TUE_1950 = Date.parse('2026-12-09T00:50:00Z'),
  TUE_1956 = Date.parse('2026-12-09T00:56:00Z'), WED_1100 = Date.parse('2026-12-09T16:00:00Z'), FRI_1956 = Date.parse('2026-12-12T00:56:00Z');

test('task 1: extended hours takes limit orders with DAY or GTC only', () => {
  const base = { symbol: 'AAPL', qty: 1, type: 'limit', limit_price: 200, extended_hours: true };
  for (const tif of ['day', 'gtc']) { const o = buildOrder({ ...base, time_in_force: tif }); assert.equal(o.extended_hours, true); assert.equal(o.time_in_force, tif); }
  for (const tif of ['ioc', 'fok', 'opg', 'cls']) assert.throws(() => buildOrder({ ...base, time_in_force: tif }), /limit order with time in force DAY or GTC/);
  assert.throws(() => buildOrder({ ...base, type: 'market', time_in_force: 'day' }), /limit order/);
  assert.throws(() => buildOrder({ ...base, type: 'stop_limit', stop_price: 190, time_in_force: 'day' }), /limit order/);
});

test('task 2: overnight_tradable and overnight_halted, as attributes or as booleans', () => {
  assert.deepEqual(O.overnightInfo({ symbol: 'A', class: 'us_equity', tradable: true, attributes: ['overnight_tradable', 'overnight_halted'] }), { symbol: 'A', overnight: true, halted: true, source: 'broker' });
  assert.deepEqual(O.overnightInfo({ symbol: 'B', class: 'us_equity', tradable: true, overnight_tradable: true, overnight_halted: false }), { symbol: 'B', overnight: true, halted: false, source: 'broker' });
  assert.equal(O.overnightInfo({ symbol: 'C', class: 'us_equity', tradable: true, overnight_tradable: false }).overnight, false);
  assert.equal(O.overnightInfo({ symbol: 'D', class: 'us_equity', tradable: true }).source, 'unknown');
});

test('task 2: the guard refuses non-tradable and halted stocks overnight; unknown, daytime and crypto pass', async () => {
  const assets = { NOPE: { symbol: 'NOPE', class: 'us_equity', tradable: true, attributes: [] }, HALT: { symbol: 'HALT', class: 'us_equity', tradable: true, attributes: ['overnight_tradable', 'overnight_halted'] },
    GOOD: { symbol: 'GOOD', class: 'us_equity', tradable: true, attributes: ['overnight_tradable'] } };
  let calls = 0; const fetchAsset = async s => { calls++; if (s === 'FAIL') throw new Error('down'); return assets[s] || { symbol: s, class: 'us_equity', tradable: true }; };
  const ord = symbol => ({ symbol, side: 'buy', type: 'limit', limit_price: '10', time_in_force: 'day', qty: '1', extended_hours: true });
  await assert.rejects(O.overnightGuard(ord('NOPE'), fetchAsset, TUE_2200), /not offered in the overnight session/);
  await assert.rejects(O.overnightGuard(ord('HALT'), fetchAsset, TUE_2200), /halted tonight/);
  assert.equal((await O.overnightGuard(ord('GOOD'), fetchAsset, TUE_2200)).overnight, true);
  assert.equal((await O.overnightGuard(ord('MYST'), fetchAsset, TUE_2200)).source, 'unknown', 'no data: Alpaca decides');
  assert.equal((await O.overnightGuard(ord('FAIL'), fetchAsset, TUE_2200)).source, 'unknown');
  assert.equal(await O.overnightGuard(ord('NOPE'), fetchAsset, WED_1100), null, 'regular hours: no check');
  assert.equal(await O.overnightGuard({ ...ord('NOPE'), extended_hours: undefined }, fetchAsset, TUE_2200), null, 'not an extended-hours order');
  assert.equal(await O.overnightGuard(ord('BTC/USD'), fetchAsset, TUE_2200), null, 'crypto');
  const before = calls; await O.overnightGuard(ord('GOOD'), fetchAsset, TUE_2200 + 60e3);
  assert.equal(calls, before, 'cached within the night');
});

test('task 2: the 7:55 PM ET sync; answers from before tonight\'s sync are read again', async () => {
  assert.equal(new Date(O.syncPoint(TUE_2200)).toISOString(), '2026-12-09T00:55:00.000Z');
  assert.equal(new Date(O.syncPoint(TUE_1950)).toISOString(), '2026-12-08T00:55:00.000Z', 'before 7:55: last night\'s');
  let listed = 0; const lister = async () => { listed++; return [{ symbol: 'LST1', class: 'us_equity', tradable: true, attributes: ['overnight_tradable'] }, { symbol: 'LST2', class: 'us_equity', tradable: true, attributes: ['overnight_tradable', 'overnight_halted'] }, { symbol: 'LST3', class: 'us_equity', tradable: true, attributes: [] }]; };
  assert.equal(await O.overnightSyncTick(TUE_1950, lister), 0, 'too early');
  assert.equal(await O.overnightSyncTick(FRI_1956, lister), 0, 'Friday night: no session');
  assert.equal(await O.overnightSyncTick(TUE_1956, lister), 2);
  assert.equal(await O.overnightSyncTick(TUE_1956 + 5 * 60e3, lister), 0, 'once a night'); assert.equal(listed, 1);
  const none = async () => { throw new Error('should come from the list'); };
  assert.equal((await O.overnightFor('LST1', none, TUE_2200)).overnight, true);
  assert.equal((await O.overnightFor('LST2', none, TUE_2200)).halted, true);
  assert.equal((await O.overnightFor('ZZZZ', none, TUE_2200)).overnight, false, 'not in tonight\'s list');
});

test('task 4: 8 to 9 PM ET is the ATS-only window, with its own note', () => {
  const s = tradingSession(TUE_2030);
  assert.equal(s.session, 'overnight'); assert.equal(s.atsOnly, true); assert.equal(s.limitOnly, true);
  assert.ok(s.note.endsWith(ATS_ONLY_NOTE)); assert.match(s.label, /alternative trading systems only/);
  const n = tradingSession(TUE_2200);
  assert.equal(n.atsOnly, false); assert.doesNotMatch(n.note, /maintenance/);
  assert.equal(isAtsOnly(FRI_1956 + 40 * 60e3), false, 'Friday 8:36 PM: no session at all');
  assert.equal(tradingSession(WED_1100).atsOnly, false);
});

test('task 3: SIP from 9 PM to 4 AM merged with the ATS feed; ATS only from 8 to 9 PM; off by default', () => {
  const keep = { o: process.env.ALPACA_OVERNIGHT_FEED, a: process.env.ALPACA_ATS_FEED, s: process.env.ALPACA_STOCK_FEED };
  try {
    delete process.env.ALPACA_OVERNIGHT_FEED; delete process.env.ALPACA_STOCK_FEED;
    assert.deepEqual(stockFeeds(TUE_2200), ['iex'], 'unset: unchanged');
    process.env.ALPACA_OVERNIGHT_FEED = 'sip';
    assert.deepEqual(stockFeeds(TUE_2200), ['sip', 'boats']);
    assert.deepEqual(stockFeeds(TUE_2030), ['boats'], 'exchanges paused: ATS only');
    assert.deepEqual(stockFeeds(WED_1100), ['iex'], 'regular hours: ALPACA_STOCK_FEED');
    process.env.ALPACA_ATS_FEED = 'overnight'; assert.deepEqual(stockFeeds(TUE_2200), ['sip', 'overnight']);
    process.env.ALPACA_ATS_FEED = 'nonsense'; assert.deepEqual(stockFeeds(TUE_2200), ['sip', 'boats']);
  } finally { for (const [k, v] of [['ALPACA_OVERNIGHT_FEED', keep.o], ['ALPACA_ATS_FEED', keep.a], ['ALPACA_STOCK_FEED', keep.s]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

test('task 3: merging: best bid and ask across feeds, the newest trade; crossed books fall back', () => {
  const sip = { bp: 100.1, bs: 2, ap: 100.4, as: 1, t: '2026-12-09T03:00:01Z' }, ats = { bp: 100.2, bs: 5, ap: 100.5, as: 3, t: '2026-12-09T03:00:02Z' };
  const q = mergeQuotes([sip, ats], ['sip', 'boats']);
  assert.deepEqual([q.bp, q.bs, q.ap, q.as, q.feed], [100.2, 5, 100.4, 1, 'sip+boats']);
  const crossed = mergeQuotes([{ bp: 101, ap: 101.2, t: '2026-12-09T03:00:01Z' }, { bp: 99, ap: 100.5, t: '2026-12-09T03:00:05Z' }], ['sip', 'boats']);
  assert.deepEqual([crossed.bp, crossed.ap], [99, 100.5], 'crossed: the newest quote');
  assert.equal(mergeQuotes([null, { bp: 0, ap: 0 }], ['sip', 'boats']), null);
  const t = mergeTrades([{ p: 100.3, t: '2026-12-09T03:00:01Z' }, { p: 100.25, t: '2026-12-09T03:00:04Z' }, null], ['sip', 'boats']);
  assert.deepEqual([t.p, t.feed], [100.25, 'sip+boats']);
});

test('ON-23: extended-hours and overnight orders must be limit orders with DAY or GTC (the API did not change on 2026-12-06)', async () => {
  const { buildOrder } = await import('../src/alpaca/trading.js');
  const ok = buildOrder({ symbol: 'AAPL', qty: 1, side: 'buy', type: 'limit', limit_price: 150, time_in_force: 'gtc', extended_hours: true });
  assert.equal(ok.extended_hours, true);
  assert.equal(buildOrder({ symbol: 'AAPL', qty: 1, side: 'buy', type: 'limit', limit_price: 150, time_in_force: 'day', extended_hours: true }).time_in_force, 'day');
  assert.throws(() => buildOrder({ symbol: 'AAPL', qty: 1, side: 'buy', type: 'market', time_in_force: 'day', extended_hours: true }), /limit order/);
  assert.throws(() => buildOrder({ symbol: 'AAPL', qty: 1, side: 'buy', type: 'limit', limit_price: 150, time_in_force: 'ioc', extended_hours: true }), /DAY or GTC/);
});
