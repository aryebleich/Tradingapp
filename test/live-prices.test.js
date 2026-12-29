// PRO-02 (docs/PRO_SPEC.md): one live connection per tab (P-03, P-05) and the kept indicators (P-10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHub, wantedOf, waitMs, MAX } from '../public/live-prices.js';
import * as I from '../public/indicators.js';

function bench() {
  const made = [], timers = new Map(), frames = []; let n = 0, vis = null;
  class ES { constructor(url) { this.url = url; this.readyState = 0; this.on = {}; made.push(this); } addEventListener(t, f) { this.on[t] = f; } close() { this.readyState = 2; this.closed = true; }
    hello(live = true) { this.on.hello({ data: JSON.stringify({ live }) }); } send(l) { this.onmessage?.({ data: JSON.stringify(l) }); } get syms() { return decodeURIComponent(this.url.split('symbols=')[1]).split(',').sort(); } }
  const doc = { hidden: false, addEventListener: (t, f) => (vis = f) };
  const hub = createHub({ ES, doc, frame: f => frames.push(f), later: (f, ms) => { timers.set(++n, { f, ms }); return n; }, cancel: t => timers.delete(t) });
  const run = () => { const l = [...timers.values()]; timers.clear(); l.forEach(t => t.f()); };
  return { hub, made, frames, timers, run, paint: () => frames.splice(0).forEach(f => f()), hide: h => { doc.hidden = h; vis(); }, open: () => made.filter(x => !x.closed) };
}

test('parts of a page share one connection, and each gets only its own symbols', () => {
  const b = bench(), a = [], c = [];
  b.hub.subscribe(['AAPL', 'SPY'], u => a.push(u)); b.hub.subscribe(['SPY', 'BTC/USD'], u => c.push(u));
  b.run(); assert.equal(b.made.length, 1); assert.deepEqual(b.made[0].syms, ['AAPL', 'BTC/USD', 'SPY']);
  b.made[0].hello(); b.made[0].send([{ symbol: 'AAPL', price: 1 }, { symbol: 'SPY', bid: 9 }]); b.made[0].send([{ symbol: 'AAPL', price: 2 }, { symbol: 'SPY', price: 10 }]);
  assert.equal(a.length, 0, 'drawn on the next screen refresh, not before'); assert.equal(b.frames.length, 1);
  b.paint(); assert.deepEqual(a, [{ symbol: 'AAPL', price: 2 }, { symbol: 'SPY', bid: 9, price: 10 }]); assert.deepEqual(c, [{ symbol: 'SPY', bid: 9, price: 10 }]);
});

test('changed symbols: the old connection goes on until the new one answers; leaving closes everything', () => {
  const b = bench(), got = [], s = b.hub.subscribe(['AAPL'], u => got.push(u.symbol));
  b.run(); b.made[0].hello(); s.set(['MSFT']); b.run();
  assert.equal(b.open().length, 2); b.made[1].hello(); assert.deepEqual(b.open().map(x => x.syms[0]), ['MSFT']);
  s.set(['MSFT']); assert.equal(b.timers.size, 0, 'nothing changed: nothing to do');
  s.stop(); b.run(); assert.equal(b.open().length, 0);
});

test('a hidden tab lets the connection go and takes it back; a refused one waits longer each time', () => {
  const b = bench(), st = []; b.hub.subscribe(['AAPL'], () => {}, x => st.push(x)); b.run(); b.made[0].hello();
  b.hide(true); assert.equal(b.open().length, 1, 'a quick look away keeps it'); b.run(); assert.equal(b.open().length, 0); b.hide(false); b.run(); assert.equal(b.open().length, 1);
  const es = b.made.at(-1); es.hello(); es.readyState = 2; es.onerror(); assert.deepEqual(st.at(-1), false); assert.equal(b.timers.size, 1); b.run(); assert.equal(b.open().length, 1);
  assert.deepEqual([0, 1, 5, 20].map(n => waitMs(n, () => 0.5)), [1000, 2000, 32000, 60000]);
});

test('no live feed on the server: the page is told, and nothing stays open', () => {
  const b = bench(), st = []; b.hub.subscribe(['AAPL'], () => {}, x => st.push(x)); b.run(); b.made[0].hello(false);
  assert.deepEqual(st, [false]); assert.equal(b.open().length, 0); assert.equal(b.timers.size, 0);
});

test('at most what the server takes; the newest part of the page comes first', () => {
  const l = wantedOf([{ symbols: Array.from({ length: 40 }, (_, i) => 'A' + i) }, { symbols: ['NEW'] }]); assert.equal(l.length, MAX); assert.equal(l[0], 'NEW');
  for (const f of ['public/fx.js', 'public/pages/trading.js']) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /alpaca\/stream/, f);
});

test('P-10: an indicator is worked out once per set of bars and again when the last bar moves', () => {
  const bars = Array.from({ length: 300 }, (_, i) => ({ t: i, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + (i % 7), v: 10 }));
  const a = I.computeKept('sma', bars), z = I.computeKept('sma', bars); assert.equal(a, z); assert.deepEqual(a.lines, I.compute('sma', bars).lines);
  bars.at(-1).c += 5; const n = I.computeKept('sma', bars); assert.notEqual(n, a); assert.deepEqual(n.lines, I.compute('sma', bars).lines);
  const s = [3, 1, null, 5, 2, 2, 9, 0], win = (f, none) => s.map((_, i) => (i < 2 ? null : f(...s.slice(i - 2, i + 1).map(x => x ?? none))));
  assert.deepEqual(I.highest(s, 3), win(Math.max, -Infinity)); assert.deepEqual(I.lowest(s, 3), win(Math.min, Infinity));
});

test('P-01: counting a visit keeps what the app remembers; saved numbers carry their own time', () => {
  const js = fs.readFileSync('public/app.js', 'utf8'), LIGHT = new RegExp(/const LIGHT = \/(.+)\/;/.exec(js)[1]);
  assert.ok(LIGHT.test('/a/track')); assert.ok(LIGHT.test('/prefs/seen')); assert.ok(!LIGHT.test('/orders')); assert.ok(!LIGHT.test('/alerts'));
  assert.match(js, /map\(\(\[k, v\]\) => \[k, v\.data, v\.at, v\.used \|\| 0\]\)/); assert.match(js, /if \(keepTimer \|\| PREFETCH\) return;/);
  assert.match(js, /localStorage\.removeItem\('qp_me'\); localStorage\.removeItem\(LAST_KEY\)/, 'signing out forgets the last page');
});
