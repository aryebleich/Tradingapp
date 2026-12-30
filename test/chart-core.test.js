// PRO-04 (docs/PRO_SPEC.md): the chart's rules, its price store, its drawings and its indicator alerts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from '../public/chart-core.js';
import * as SH from '../public/chart-shapes.js';
import * as CS from '../public/chartsync.js';
import { compute, cleanParams, crossings, INDICATORS } from '../public/indicators.js';
import { mergeBars, history } from '../public/chart-data.js';
import { Drawings, withIds } from '../public/chart-store.js';
import { firedAt } from '../src/market/ind-alerts.js';
import { serve } from './client.js';

const DAY = 864e5, H = 36e5;
const mk = (closes, t0 = Date.UTC(2026, 0, 5), step = DAY) => closes.map((c, i) => ({ t: t0 + i * step, o: closes[i - 1] ?? c, h: Math.max(c, closes[i - 1] ?? c) + 1, l: Math.min(c, closes[i - 1] ?? c) - 1, c, v: 1000 }));
const wave = n => Array.from({ length: n }, (_, i) => 100 + 10 * Math.sin(i / 7) + 3 * Math.sin(i * 1.3));
let srv; before(async () => { srv = await serve(); }); after(() => srv?.close());

test('C-08: own timeframes are read from what a person types, and refused in plain words', () => {
  assert.equal(K.parseTf('3m'), '3Min'); assert.equal(K.parseTf('2h'), '2Hour'); assert.equal(K.parseTf('120 min'), '2Hour'); assert.equal(K.parseTf('1M'), '1Month'); assert.equal(K.parseTf('m'), '1Min'); assert.equal(K.parseTf('W'), '1Week');
  assert.throws(() => K.parseTf('90m'), /1 to 59/); assert.throws(() => K.parseTf('30h'), /1 to 23/); assert.throws(() => K.parseTf('5s'), /shortest bar is 1m/); assert.throws(() => K.parseTf('3d'), /one at a time/); assert.throws(() => K.parseTf('5x'), /number and a letter/);
  for (const t of ['60Min', '24Hour', '2Day', '0Min', '1min; x', '', null]) assert.equal(K.tfOk(t), false, String(t));
});

test('C-08: a new timeframe keeps the dates on screen when they make a readable number of bars', () => {
  const b = mk(wave(500)); assert.deepEqual(K.keepRange(b, { from: b[100].t, to: b[199].t }), { end: 200, n: 100 });
  assert.deepEqual(K.keepRange(b, { from: b[190].t, to: b[199].t }), { end: 200, n: 140 }, 'ten bars are too few: the same right edge');
  assert.equal(K.keepRange(b, { from: b[300].t, to: b[310].t, live: true }).end, 500); assert.deepEqual(K.keepRange([], null), { end: 0, n: 140 });
});

test('C-01: hours before and after the session, half days, crypto; gaps by the clock', () => {
  const h1 = K.tfInfo('1Hour'), m5 = K.tfInfo('5Min'), at = (h, m = 0, d = 10) => Date.UTC(2026, 11, d, h + 5, m); // New York, winter
  assert.equal(K.session(at(8), h1, 'SPY'), 'pre'); assert.equal(K.session(at(9), h1, 'SPY'), '', 'the 9:00 hour holds the open'); assert.equal(K.session(at(16), h1, 'SPY'), 'post'); assert.equal(K.session(at(3), h1, 'BTC/USD'), '');
  assert.equal(K.session(at(13, 0, 24), m5, 'SPY'), 'post', 'December 24 closes at 1 PM'); assert.equal(K.session(Date.UTC(2026, 6, 6, 13, 30), m5, 'SPY'), '', '9:30 in summer time');
  const b = mk([1, 2, 3]); b[2].t += 2 * DAY; assert.equal(K.slots(b, K.tfInfo('1Day'), false), null); assert.deepEqual(K.slots(b, K.tfInfo('1Day'), true), [0, 1, 4]);
});

test('C-01: a live price moves the last bar or starts a new one; bad and out-of-hours prints are ignored', () => {
  const m5 = K.tfInfo('5Min'), t0 = Date.UTC(2026, 11, 10, 15), b = [{ t: t0, o: 100, h: 101, l: 99, c: 100, v: 5 }];
  assert.equal(K.putPrice(b, 102, t0 + 60e3, m5, 'SPY'), 'last'); assert.equal(b[0].h, 102); assert.equal(K.putPrice(b, 103, t0 + 11 * 60e3, m5, 'SPY'), 'new'); assert.equal(b[1].t, t0 + 10 * 60e3);
  assert.equal(K.putPrice(b, 1, t0 + 12 * 60e3, m5, 'SPY'), '', 'a 99% drop in one print'); assert.equal(K.putPrice(b, 103, Date.UTC(2026, 11, 12, 15), m5, 'SPY'), '', 'a Saturday');
  assert.equal(K.putPrice(b, 104, Date.UTC(2026, 11, 10, 22), m5, 'SPY', { ext: false }), ''); assert.equal(K.forming(b[1], m5, 'SPY', t0 + 12 * 60e3), true);
  const d = [{ t: Date.UTC(2026, 11, 9, 5), o: 1, h: 1, l: 1, c: 100, v: 1 }]; assert.equal(K.putPrice(d, 101, t0, K.tfInfo('1Day'), 'SPY'), 'new'); assert.equal(d[1].t, Date.UTC(2026, 11, 10, 5), 'the same stamp as the other daily bars');
  assert.equal(K.forming(d[1], K.tfInfo('1Day'), 'SPY', t0), true); assert.equal(K.forming(d[1], K.tfInfo('1Day'), 'SPY', Date.UTC(2026, 11, 10, 22)), false);
});

test('CH-01, CH-04: a saved look, template or layout is checked: bad colors, names and sizes fall back', () => {
  const L = K.cleanLook({ type: 'x', up: 'red;}', down: '#AABBCC', scale: 'log', ext: false, font: 99 }); assert.equal(L.type, 'candles'); assert.equal(L.up, null); assert.equal(L.down, '#aabbcc'); assert.equal(L.scale, 'log'); assert.equal(L.font, 4);
  const c = K.cleanCharts({ tpl: [{ name: '<b>Swing</b>', studies: [{ id: 'rsi' }, { id: 'nope' }], tf: '2Hour' }, { name: '' }], lay: [{ name: 'Six', layout: 6, symbols: ['AAPL', '<x>'], tfs: ['1Day'], groups: [2] }], def: { all: 'zzz' } });
  assert.equal(c.tpl.length, 1); assert.doesNotMatch(c.tpl[0].name, /[<>]/); assert.equal(c.tpl[0].studies.length, 1); assert.equal(c.lay[0].symbols.length, 6); assert.equal(c.lay[0].symbols[1], 'SPY'); assert.deepEqual(c.def, {});
  assert.equal(K.cleanCharts({ tpl: Array.from({ length: 99 }, (_, i) => ({ name: 'T' + i })) }).tpl.length, K.MAX_SAVED);
  assert.deepEqual(K.fromOldInd({ sma20: true, rsi: true, bb: false }).map(s => s.id), ['sma', 'rsi']);
});

test('C-11 to C-14: price source, levels, smoothing, divergence, crossings, squeeze, weekly and anchored VWAP', () => {
  const b = mk(wave(300)), val = (id, p) => compute(id, b, p);
  assert.notEqual(val('sma', { length: 10, source: 'high' }).lines[0].values.at(-1), val('sma', { length: 10 }).lines[0].values.at(-1)); assert.equal(cleanParams('sma', { length: -5, source: 'evil' }).length, 1); assert.equal(cleanParams('sma', { source: 'evil' }).source, 'close');
  assert.deepEqual(val('rsi', { upper: 80, lower: 20 }).levels, [20, 80]); assert.equal(val('rsi', { smooth: 9 }).lines.length, 2); assert.deepEqual([cleanParams('rsi', { upper: 20, lower: 80 }).upper, cleanParams('rsi', { upper: 20, lower: 80 }).lower], [70, 30]);
  const m = val('macd'); assert.ok(m.marks.some(x => x.zero) && m.marks.some(x => !x.zero)); assert.ok(val('bb').zones.some(Boolean)); assert.equal(val('bb', { squeeze: 0 }).zones, undefined);
  assert.equal(val('ribbon', { l1: 5, l2: 10, l3: 0, l4: 0 }).lines.length, 2); assert.equal(val('ribbon', { average: 'SMA' }).lines[0].name, 'SMA 20');
  const an = val('vwap', { from: 'anchor', anchor: b[100].t }).lines[0].values; assert.equal(an[99], null); assert.ok(Math.abs(an[100] - (b[100].h + b[100].l + b[100].c) / 3) < 1e-9); assert.ok(val('vwap', { from: 'week' }).lines[0].values.every(Number.isFinite));
  // Price makes a lower low while RSI makes a higher one.
  const c = [...Array(20).fill(0).map((_, i) => 120 - i * 0.2), 112, 106, 100, 95, 99, 103, 106, 108, 107, 105, 103, 101, 99, 97, 95.8, 94.8, 96, 98, 100, 102, 104, 106, 107], dv = compute('rsi', mk(c), { divergence: 1 }).marks; assert.ok(dv.some(x => x.up), 'a bullish divergence is found'); assert.ok(dv.every(x => x.seen === x.i + 5), 'and only known five bars later');
  assert.deepEqual(crossings([1, 3, 3, 1], 2), [{ i: 1, up: true }, { i: 3, up: false }]); assert.equal(INDICATORS.length >= 129, true);
});

test('C-08: a longer timeframe on a shorter chart uses finished bars only, so nothing repaints', () => {
  const lo = mk(Array(12).fill(1), 0, H), hi = [{ t: 0 }, { t: 4 * H }, { t: 8 * H }]; assert.deepEqual(K.onLower(lo, hi, [10, 20, 30]), [null, null, null, null, 10, 10, 10, 10, 20, 20, 20, 20]);
});

test('CH-05: new bars join the kept ones; a split makes the kept copy invalid; charts share one request', async () => {
  const a = mk([1, 2, 3, 4]), more = mk([3, 4.5, 5], a[2].t); assert.deepEqual(mergeBars(a, more).map(b => b.c), [1, 2, 3, 4.5, 5]); assert.equal(mergeBars(a, mk([1.5, 2, 2.5], a[2].t)), null);
  let calls = []; const rows = mk(wave(60), Date.now() - 60 * DAY).map(b => ({ ...b, t: new Date(b.t).toISOString() })), api = async u => { calls.push(u); return { ZZZ: rows }; };
  const [x, y] = await Promise.all([history(api, 'ZZZ', '1Day'), history(api, 'ZZZ', '1Day')]); assert.equal(calls.length, 1); assert.equal(x, y); assert.equal(x.bars.length, 60);
  let kept = 0; await history(api, 'ZZZ', '1Day', { onKept: e => { kept = e.bars.length; } }); assert.equal(kept, 60); assert.equal(calls.length, 1, 'a fresh copy is not asked for again');
  await assert.rejects(history(async () => { throw Object.assign(new Error('x'), { status: 503 }); }, 'QQQQ', '5Min'), /Intraday charts/);
});

test('C-18, CH-03: shapes on their prices and times: hits, moving a point, magnet, alerts', () => {
  const S = { x: t => t, y: p => 100 - p, t: x => x, p: y => 100 - y, left: 0, right: 200, top: 0, bottom: 100, first: 0, last: 200, at: (l, t) => l.a.p + (l.b.p - l.a.p) * (t - l.a.t) / (l.b.t - l.a.t) };
  const d = { id: 'aaaaaaaa', type: 'trend', a: { t: 10, p: 10 }, b: { t: 50, p: 50 } }, ray = { ...d, id: 'bbbbbbbb', type: 'ray' }; assert.equal(SH.onShape(d, 80, 20, S), false, 'a trend line ends'); assert.equal(SH.onShape(ray, 80, 20, S), true, 'a ray goes on');
  assert.equal(SH.under([d], 50, 50, S, { sel: d.id }).k, 'b'); assert.deepEqual(SH.moved(d, 'b', 10, -10, S).b, { t: 60, p: 60 }); assert.deepEqual(SH.moved(d, null, 5, 0, S).a, { t: 15, p: 10 });
  assert.equal(SH.snap({ o: 10, h: 20, l: 5, c: 15 }, 19, S), 20); assert.deepEqual(SH.pieces({ type: 'channel', a: { t: -20, p: 1 }, b: { t: -5, p: 2 }, c: { t: -10, p: 9 } }, S), [], 'a channel that ended before the first bar is not stretched over the chart');
  assert.deepEqual(SH.alertOf(ray, 5).line, { a: d.a, b: d.b }); assert.equal(SH.alertOf({ type: 'hline', a: { t: 1, p: 7 } }, 5).price, 7); assert.equal(SH.alertOf({ type: 'text', a: d.a }, 5), null);
  const clean = CS.cleanDrawings([{ type: 'channel', a: d.a, b: d.b }, { type: 'text', a: { t: 1e12, p: 5 }, txt: '  hi\n' }, { id: '<script>', type: 'hline', a: { t: 1e12, p: 5 }, col: 'javascript:1', w: 9, lock: 1 }]); assert.deepEqual(clean, [{ type: 'text', a: { t: 1e12, p: 5 }, txt: 'hi' }, { type: 'hline', a: { t: 1e12, p: 5 } }]);
});

test('CH-02: undo, redo, and two devices drawing at once', () => {
  const s = SH.steps(); s.mark([1]); assert.deepEqual(s.undo([1, 2]), [1]); assert.deepEqual(s.redo([1]), [1, 2]); assert.equal(s.canRedo, false);
  const A = { id: 'a', v: 1 }, B2 = { id: 'b', v: 1 }, C2 = { id: 'c', v: 1 }; assert.deepEqual(SH.merge3([A, B2], [{ ...A, v: 2 }, B2], [A, C2]), [{ ...A, v: 2 }, C2], 'my change stays, their new one comes, what they deleted is gone');
  assert.deepEqual(SH.merge3([A, B2], [B2], [A, B2]), [B2], 'what I deleted stays deleted');
});

test('CH-02, CH-03: saved on the account, shown on every timeframe or one, merged after a conflict, kept when offline', async () => {
  const c = srv.client(); await c.signup(`shapes-${Date.now()}@example.com`); let down = false; globalThis.localStorage ??= { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); } };
  const api = async (p, o = {}) => { if (down) throw new Error('offline'); const r = await c(p, o.body, o.method || 'GET'), j = r.body; if (r.status >= 400) throw Object.assign(new Error(j.error), { status: r.status }); return j; };
  const mkS = tf => new Drawings({ api, on: true, sym: 'AAPL', tf, changed() {}, note() {} }), wait = async s => { for (let i = 0; i < 100 && (s.dirty || s.busy); i++) await new Promise(r => setTimeout(r, 20)); }, line = (id, x) => ({ id, type: 'hline', a: { t: 1e12, p: 5 }, ...x });
  const one = mkS('1Day'); await one.load(); one.set([line('aaaaaaaa'), line('bbbbbbbb', { only: true })]); await wait(one); assert.equal(one.dirty, false);
  const hour = await api('/chart/drawings?symbol=AAPL&tf=1Hour'); assert.deepEqual(hour.drawings.map(d => d.id), ['aaaaaaaa']); assert.equal((await api('/chart/drawings?symbol=AAPL&tf=2Hour')).drawings.length, 1, 'own timeframes too');
  const r = await c('/chart/drawings', { symbol: 'AAPL', tf: '1Day', drawings: [], base: 5 }, 'PUT'); assert.equal(r.status, 409); assert.equal(r.body.latest.drawings.length, 2);
  // Another device adds one; this one, which has not seen it, adds another. Both stay.
  await c('/chart/drawings', { symbol: 'AAPL', tf: '1Day', drawings: [...(await api('/chart/drawings?symbol=AAPL&tf=1Day')).drawings, line('cccccccc')] }, 'PUT'); one.set([...one.list, line('dddddddd')]); await wait(one); await wait(one);
  assert.deepEqual((await api('/chart/drawings?symbol=AAPL&tf=1Day')).drawings.map(d => d.id).sort(), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd']);
  down = true; one.set(one.list.filter(d => d.id !== 'aaaaaaaa')); await new Promise(r2 => setTimeout(r2, 350)); one.stop(); clearTimeout(one.t); down = false; const again = mkS('1Day'); assert.equal(again.dirty, true, 'kept on this device'); await again.load(); await wait(again); assert.equal((await api('/chart/drawings?symbol=AAPL&tf=1Day')).drawings.length, 3);
  assert.equal(withIds([{ type: 'hline', a: { t: 1e12, p: 5 } }])[0].id, withIds([{ type: 'hline', a: { t: 1e12, p: 5 } }])[0].id, 'an old drawing gets the same id everywhere');
  assert.equal((await srv.client()('/chart/drawings?symbol=AAPL&tf=1Day')).status, 401);
});

test('CH-06: colored groups: links work inside a group only', () => {
  const cfg = { layout: 4, tf: '1Day', symbols: ['SPY', 'QQQ', 'AAPL', 'MSFT'], link: { symbol: true, tf: true, crosshair: true } };
  CS.setGroup(cfg, 2, 2); CS.setGroup(cfg, 3, 2); assert.equal(cfg.symbols[3], cfg.symbols[2], 'joining a group takes its symbol'); CS.setSymbol(cfg, 0, 'NVDA'); assert.deepEqual(cfg.symbols, ['NVDA', 'NVDA', 'AAPL', 'AAPL']);
  CS.setTf(cfg, 2, '5Min'); assert.deepEqual([0, 1, 2, 3].map(i => CS.paneTf(cfg, i)), ['1Day', '1Day', '5Min', '5Min']); CS.setGroup(cfg, 1, 0); assert.deepEqual(CS.peers(cfg, 1), [1]); assert.deepEqual(CS.peers(cfg, 0), [0]);
});

test('C-11 to C-14: indicator alerts are checked, worded plainly, and fire once per finished bar', () => {
  const x = K.cleanCond({ tf: '1Day', a: { price: true }, op: 'up', b: { id: 'sma', params: { length: 5 } } }); assert.equal(K.condText(x), 'the price crosses above SMA 5 on 1D bars');
  assert.throws(() => K.cleanCond({ tf: '1Min', a: { price: true }, op: 'up', b: { v: 1 } }), /5 minutes or longer/); assert.throws(() => K.cleanCond({ tf: '1Day', a: { price: true }, op: 'up', b: { price: true } }), /compared/); assert.throws(() => K.cleanCond({ tf: '1Day', a: { id: 'evil' }, op: 'up', b: { v: 1 } }), /watches/); assert.throws(() => K.cleanCond({ tf: '1Day', a: { id: 'sma' }, div: 'bull' }), /RSI/);
  for (const id of ['sma', 'bb', 'rsi', 'macd', 'vwap', 'adx']) for (const c of K.alertChoices(K.cleanStudy({ id }), [K.cleanStudy({ id: 'ema' })])) assert.doesNotThrow(() => K.cleanCond(c.cond), c.label);
  // Five-minute bars: below the average, then above on the last finished one.
  const m5 = 5 * 60e3, t0 = Date.UTC(2026, 11, 10, 15), b = mk([10, 10, 10, 10, 9, 9, 9, 12, 12.5], t0, m5), c = K.cleanCond({ ...x, tf: '5Min' }), a = { symbol: 'SPY', created_at: t0 }, now = b[8].t + 60e3;
  assert.equal(firedAt(a, c, b.slice(0, 8), b[7].t + 60e3), null, 'not while the bar is open'); const hit = firedAt(a, c, b, now); assert.equal(hit.t, b[7].t); assert.equal(firedAt(a, { ...c, seen: hit.t }, b, now), null); assert.equal(firedAt({ ...a, created_at: now }, c, b, now), null, 'nothing from before it was set'); assert.equal(firedAt(a, { ...c, op: 'down' }, b, now), null);
});

test('C-11: an indicator alert is set through the API, sent once, then off; a member can only see their own', async () => {
  const c = srv.client(); await c.signup(`ind-${Date.now()}@example.com`); const cond = { tf: '1Day', a: { price: true }, op: 'up', b: { id: 'sma', params: { length: 5 } } }, post = b => c('/alerts', b, 'POST');
  assert.equal((await post({ symbol: 'KO', kind: 'ind', cond: { ...cond, tf: '1Min' } })).status, 400); assert.equal((await post({ symbol: 'KO', kind: 'ind', cond })).status, 200);
  const { runPriceAlerts } = await import('../src/market/price-alerts.js'), { run, one } = await import('../src/core/db.js'), row = await one("SELECT * FROM alerts WHERE symbol = 'KO' AND kind = 'ind'"); assert.equal(row.price, 0);
  const T = Date.UTC(2026, 11, 10, 21, 30), bars = mk([10, 10, 10, 10, 9, 9, 9, 12], Date.UTC(2026, 11, 3, 5)); await run('UPDATE alerts SET created_at = ? WHERE id = ?', T - 3 * H, row.id); const sent = [], go = () => runPriceAlerts({ lastPrice: async () => null, dailyBars: async () => [], tfBars: async () => bars, notify: async (u, m) => sent.push([u, m]), t: T, closed: true });
  await go(); await go(); const mine = sent.filter(s => /KO/.test(s[1])); assert.equal(mine.length, 1); assert.equal(mine[0][0], row.user_id); assert.match(mine[0][1], /KO: the price crosses above SMA 5 on 1D bars \(12\.00 at that close\)\. This alert is now off/);
});

test('CH-01: templates are saved on the account and cleaned on the way in; the plan shows up to eight charts', async () => {
  const c = srv.client(); await c.signup(`tpl-${Date.now()}@example.com`); const r = await c('/prefs/charts', { value: { tpl: [{ name: 'My look', look: { type: 'area', up: 'url(x)' } }] } }, 'PUT'); assert.equal(r.status, 200);
  const v = (await c('/prefs/charts')).body.value; assert.equal(v.tpl[0].look.type, 'area'); assert.equal(v.tpl[0].look.up, null);
  const { PLANS } = await import('../src/trading/fees.js'); assert.ok(PLANS.pro.features.some(f => f.startsWith('8-chart layouts'))); const src = fs.readFileSync('public/chart.js', 'utf8'); assert.match(src, /H\.paid\(\) \? 8 : 1/); assert.match(src, /H\.reviewOrder\(\{ account: f\.account/, 'the ticket is reviewed before it is sent');
});
