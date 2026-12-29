// PRO-06: the mobile pass (docs/PRO_SPEC.md MB-01, MB-02, MB-03, MB-06, MB-08), its pure parts and the server's side of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pack, unpack } from '../public/bars-pack.js';
import { isWeak } from '../public/net.js';
import { TABS, symbolOf, tabOf, step, swipeDir } from '../public/tabbar.js';
import { under, handles, snap } from '../public/chart-shapes.js';
import { firstDays } from '../public/chart-data.js';
import { tfInfo } from '../public/chart-core.js';
import { createHub } from '../public/live-prices.js';
import { serve } from './client.js';

const day = 864e5, iso = t => new Date(t).toISOString().replace('.000Z', 'Z');
const series = (n, start, stepOf) => Array.from({ length: n }, (_, i) => { const o = start + stepOf(i), c = start + stepOf(i + 1); return { t: iso(Date.UTC(2025, 0, 1) + i * day), o, h: Math.max(o, c) + 0.31, l: Math.min(o, c) - 0.27, c, v: 1000 + i, n: 5, vw: o }; }).map(r => ({ ...r, o: +r.o.toFixed(4), h: +r.h.toFixed(4), l: +r.l.toFixed(4), c: +r.c.toFixed(4) }));

test('MB-06: packed bars come back exactly, and are much smaller', () => {
  for (const rows of [series(800, 100, i => Math.sin(i / 7) * 9), series(50, 64000.5, i => i * 13.25)]) {
    const p = pack(rows), back = unpack(JSON.parse(JSON.stringify(p)));
    assert.ok(!Array.isArray(p)); assert.deepEqual(back, unpack(rows));
    assert.ok(JSON.stringify(p).length < JSON.stringify(rows).length * 0.45, `${JSON.stringify(p).length} of ${JSON.stringify(rows).length}`);
  }
});
test('MB-06: what cannot be kept exactly is sent as it is', () => {
  const odd = [{ t: '2026-01-02T05:00:00Z', o: 1.5e-9, h: 2e-9, l: 1e-9, c: 1.2e-9, v: 1 }, { t: '2026-01-03T05:00:00Z', o: 1e-9, h: 2e-9, l: 1e-9, c: 1e-9, v: 1 }];
  assert.equal(pack(odd), odd); assert.deepEqual(unpack(pack([])), []); assert.deepEqual(unpack(undefined), []);
  const half = series(3, 5, () => 0).map((r, i) => ({ ...r, t: `2026-01-0${i + 1}T05:00:00.250Z` })); assert.equal(pack(half), half);
});
test('MB-06: weak means the phone says so, or the last answers were slow', () => {
  assert.equal(isWeak(null, []), false); assert.equal(isWeak({ saveData: true }), true); assert.equal(isWeak({ effectiveType: '2g' }), true);
  assert.equal(isWeak({ effectiveType: '3g', downlink: 0.4 }), true); assert.equal(isWeak({ effectiveType: '3g', downlink: 3 }), false); assert.equal(isWeak({ effectiveType: '4g' }), false);
  assert.equal(isWeak(null, [3000, 2500]), false, 'two slow answers prove nothing'); assert.equal(isWeak(null, [100, 2500, 2600, 3000]), true); assert.equal(isWeak(null, [3000, 3000, 3000, 90, 80, 100]), false);
});
test('MB-06: a weak connection loads less first, but always a 200-day average', () => {
  for (const tf of ['5Min', '1Hour', '1Day', '1Week']) { const i = tfInfo(tf); assert.equal(firstDays(i, false), i.days); assert.ok(firstDays(i, true) <= i.days); assert.ok(firstDays(i, true) >= Math.min(i.days, 5)); }
  assert.ok(firstDays(tfInfo('1Day'), true) >= 300);
});
test('MB-06: the live stream asks for the slow pace on a weak connection and goes back', () => {
  const opened = [], timers = []; let weak = true, tell = null;
  class ES { constructor(url) { opened.push(url); } addEventListener() {} close() {} }
  const hub = createHub({ ES, doc: null, frame: f => f(), later: f => { timers.push(f); return timers.length; }, cancel() {}, weak: () => weak, onWeak: f => { tell = f; } });
  hub.subscribe(['AAPL'], () => {}); timers.shift()(); assert.match(opened[0], /symbols=AAPL&pace=slow$/);
  weak = false; tell(false); timers.shift()(); assert.equal(opened.length, 2); assert.doesNotMatch(opened[1], /pace/);
});
test('MB-08: the symbol goes along, options give their stock, anything else is dropped', () => {
  assert.equal(symbolOf('aapl'), 'AAPL'); assert.equal(symbolOf('BRK.B'), 'BRK.B'); assert.equal(symbolOf('BTC/USD'), 'BTC/USD'); assert.equal(symbolOf('AAPL270115C00200000'), 'AAPL');
  for (const x of ['', null, '<img src=x>', 'A B', 'AAPL"onclick', '../x']) assert.equal(symbolOf(x), '');
});
test('MB-08: which tab is lit, and which is next', () => {
  assert.equal(tabOf('watchlists', 'workspace', TABS), 'watchlists'); assert.equal(tabOf('marketreplay', 'chart', TABS), 'chart'); assert.equal(tabOf('settings', 'settings', TABS), null); assert.equal(tabOf('', '', ['dashboard']), 'dashboard');
  assert.equal(step(TABS, 'chart', 1), 'trade'); assert.equal(step(TABS, 'watchlists', -1), null); assert.equal(step(TABS, 'orders', 1), null); assert.equal(step(TABS, 'nowhere', 1), null);
});
test('MB-08: a swipe is long, level and quick, and never the phone\'s own back gesture', () => {
  const s = { x0: 300, y0: 200, x1: 150, y1: 205, ms: 200, width: 390 };
  assert.equal(swipeDir(s), 1); assert.equal(swipeDir({ ...s, x0: 100, x1: 260 }), -1);
  assert.equal(swipeDir({ ...s, x0: 380 }), 0); assert.equal(swipeDir({ ...s, y1: 300 }), 0); assert.equal(swipeDir({ ...s, ms: 900 }), 0); assert.equal(swipeDir({ ...s, x1: 240 }), 0);
  assert.equal(swipeDir({ ...s, x1: 240, bar: true }), 1);
});
test('MB-02: a finger finds a point within 24 px, a mouse within 11, and points snap to the candle', () => {
  const S = { x: t => t, y: p => p, left: 0, right: 400, top: 0, bottom: 300, first: 0, last: 400 }, d = { id: 'x', type: 'trend', a: { t: 100, p: 100 }, b: { t: 300, p: 100 } };
  assert.equal(handles(d, S).length, 2);
  assert.equal(under([d], 100, 122, S, { sel: 'x', px: 14, grip: 24 })?.k, 'a'); assert.equal(under([d], 100, 122, S, { sel: 'x', px: 6 }), null);
  assert.equal(snap({ o: 10, h: 40, l: 5, c: 30 }, 60, { y: p => p }, 24), 40); assert.equal(snap({ o: 10, h: 40, l: 5, c: 30 }, 60, { y: p => p }), 60);
});
test('MB-08: the bar in the page is the one the code knows, with Menu always last', () => {
  const html = fs.readFileSync(new URL('../public/app.html', import.meta.url), 'utf8'), nav = html.slice(html.indexOf('<nav id="tabs"'), html.indexOf('</nav>', html.indexOf('<nav id="tabs"')));
  assert.deepEqual([...nav.matchAll(/data-r="(\w+)"/g)].map(m => m[1]), ['dashboard', ...TABS]); assert.ok(nav.lastIndexOf('id="moreTab"') > nav.lastIndexOf('data-r='));
});
test('MB-08: the choice of the bar is kept with the other display settings', async () => {
  const srv = await serve();
  try {
    const c = srv.client(); await c.signup('bar@example.com');
    assert.equal((await c('/prefs/display', { value: { bar: 'home' } }, 'PUT')).body.value.bar, 'home');
    assert.equal((await c('/prefs/display', { value: { bar: '<b>' } }, 'PUT')).body.value.bar, 'trade');
  } finally { await srv.close(); }
});
