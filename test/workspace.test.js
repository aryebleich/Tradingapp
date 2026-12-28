// WS-01: the Workspace: panels push, swap and float up on the board; the chart math; and what the server keeps.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import * as W from '../public/ws-core.js';

let srv, c; before(async () => { srv = await serve(); c = srv.client(); await c('/auth/register', { email: 'ws@example.com', password: 'Str0ngPassword', agree: true }); }); after(() => srv?.close());
const at = l => Object.fromEntries(l.map(p => [p.id, [p.x, p.y, p.w, p.h]])), clear = l => l.every(a => !l.some(b => W.hit(a, b)) && a.x >= 0 && a.x + a.w <= W.COLS);
const day = (i, c, o = c, h = Math.max(c, o), l = Math.min(c, o), v = 0) => ({ t: Date.UTC(2026, 0, 5) + i * 864e5, o, h, l, c, v }), closes = a => a.map((x, i) => day(i, x));

test('board: panels never overlap; they swap sideways and up, and float to the top', () => {
  const two = [{ id: 'a', x: 0, y: 0, w: 9, h: 9 }, { id: 'b', x: 9, y: 0, w: 3, h: 9 }];
  assert.deepEqual(at(W.settle(two.map(p => (p.id === 'b' ? { ...p, x: 0 } : p)), 'b', two[1])), { a: [3, 0, 9, 9], b: [0, 0, 3, 9] }, 'side by side: they swap');
  const col = [{ id: 'a', x: 0, y: 0, w: 6, h: 5 }, { id: 'b', x: 0, y: 5, w: 6, h: 5 }];
  assert.deepEqual(at(W.settle(col.map(p => (p.id === 'a' ? { ...p, y: 5 } : p)), 'a', col[0])), { a: [0, 5, 6, 5], b: [0, 0, 6, 5] }, 'one above the other: they swap');
  assert.deepEqual(at(W.settle([{ id: 'a', x: 0, y: 40, w: 4, h: 4 }])).a, [0, 0, 4, 4], 'floats up');
  let l = W.fromTemplate('day').panels, seed = 7; const r = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 400; i++) { const o = l[r(l.length)], id = o.id; l = W.settle(l.map(p => (p.id === id ? { ...p, x: r(12), y: r(30), w: 1 + r(14), h: 1 + r(28) } : p)), id, o); assert.ok(clear(l), `step ${i}`); }
  for (const k of Object.keys(W.TEMPLATES)) { const p = W.fromTemplate(k).panels; assert.ok(clear(p), k); assert.deepEqual(at(W.settle(p)), at(p), `${k} is already settled`); }
});

test('charts without time: Renko, line break, Kagi, point and figure', () => {
  const b = closes([100, 101, 103.5, 102, 99.9, 100.2]);
  assert.deepEqual(W.renko(b, 1).map(x => [x.o, x.c]), [[100, 101], [101, 102], [102, 103], [102, 101], [101, 100]]);
  assert.deepEqual(W.lineBreak(closes([10, 11, 12, 13, 11.5, 9])).map(x => [x.o, x.c]), [[10, 11], [11, 12], [12, 13], [12, 9]], 'a turn needs a break of the last three lines');
  assert.deepEqual(W.kagi(closes([10, 12, 11.5, 9, 13]), 2).map(x => [x.from, x.to, x.thick]), [[10, 12, true], [12, 9, false], [9, 13, true]]);
  assert.deepEqual(W.pnf(closes([10, 14, 12, 11, 15]), 1).map(x => [x.up, x.lo, x.hi]), [[true, 11, 14], [false, 11, 13], [true, 12, 15]]);
  assert.deepEqual([W.renko([], 1), W.kagi([]), W.pnf([], 1), W.lineBreak([])], [[], [], [], []]);
});

test('chart math: Heikin-Ashi, volume by price, falls, volatility, months, pairs', () => {
  const h = W.heikin([day(0, 12, 10, 13, 9), day(1, 14, 12, 15, 11)]); assert.deepEqual([h[0].o, h[0].c, h[1].o, h[1].c], [11, 11, 11, 13]);
  const v = W.volumeProfile([day(0, 11, 10, 12, 10, 100), day(1, 11, 11, 11.5, 11, 900)], 4); assert.equal(v.poc, 2); assert.ok(Math.abs(v.v.reduce((a, x) => a + x, 0) - 1000) < 1e-9); assert.equal(W.volumeProfile(closes([1, 2, 3])), null, 'no volume, no profile');
  assert.deepEqual(W.drawdown([10, 20, 15, 20, 10]), [0, 0, -25, 0, -50]);
  assert.ok(Math.abs(W.volatility(Array.from({ length: 60 }, (_, i) => 100 * (i % 2 ? 1.01 : 1)), 252).at(-1) - 16.2) < 0.3);
  const m = W.months([[2025, 11, 100], [2026, 0, 110], [2026, 1, 99]].map(([y, k, c]) => ({ t: Date.UTC(y, k, 20), c })), Date.UTC(2026, 1, 21)); assert.equal(m.years[0].m[0].toFixed(1), '10.0'); assert.equal(m.years[0].m[1].toFixed(1), '-10.0'); assert.equal(m.avg[1], null, 'the month still running is not in the average');
  const f = W.fit([1, 2, 3, 4], [2, 4, 6, 8]); assert.ok(Math.abs(f.beta - 2) < 1e-9 && Math.abs(f.r - 1) < 1e-9); assert.equal(W.align([{ t: 1 }, { t: 2 }], [{ t: 2 }]).length, 1);
  const w = W.group(closes([1, 2, 3, 4, 5]).concat(day(7, 9)), '1Week'); assert.deepEqual(w.map(x => x.c), [5, 9], 'Monday starts a week');
});

test('the server keeps only what a board can hold', async () => {
  const bad = { on: 'zz', lock: 'yes', boards: [{ id: '<b>', name: '  My   board ', panels: [{ id: 'a1', t: 'chart', k: '__proto__', tf: 'x', s: '"><img', c: ['qqq', 'QQQ', '<x>'], i: ['rsi', 'nope', 'constructor'], x: 99, y: -5, w: 99, h: 1, evil: 1 }, { id: 'a1', t: 'watch', l: '../x', w: 3, h: 9 }, { t: 'constructor' }, { t: 'notes', n: 'x'.repeat(9000) }, null] }] };
  const r = (await c('/prefs/boards', { value: bad }, 'PUT')).body.value, [b] = r.boards, [p, l, n] = b.panels;
  assert.deepEqual([r.boards.length, r.on, r.lock, b.name, b.panels.length], [1, b.id, false, 'My board', 3]); assert.match(b.id, /^[a-z0-9]+$/);
  assert.deepEqual([p.k, p.tf, p.s, p.c, p.i, p.w, p.h, p.x, 'evil' in p], ['candles', '1Day', 'SPY', ['QQQ'], ['rsi'], 12, W.MIN_H, 0, false]);
  assert.equal(l.l, 'x'); assert.notEqual(l.id, p.id); assert.equal(n.n.length, 4000); assert.ok(clear(b.panels));
  assert.deepEqual((await c('/prefs/boards')).body.value, r, 'read back');
  const many = W.cleanBoards({ boards: Array.from({ length: 30 }, () => ({ panels: Array.from({ length: 90 }, () => ({ t: 'notes', n: 'y'.repeat(4000) })) })) }); assert.deepEqual([many.boards.length, many.boards[0].panels.length], [W.MAX_BOARDS, W.MAX_PANELS]); assert.ok(JSON.stringify(many).length < 150e3, 'fits in one request');
  assert.equal((await srv.client()('/prefs/boards')).status, 401);
});

test('the earlier layout becomes a board, and stays stored as it was', async () => {
  const old = [{ w: 'chart', size: 2, sym: 'QQQ' }, { w: 'ticket', size: 1, sym: 'AAPL' }, { w: 'gone' }];
  await c('/prefs/workspace', { value: old }, 'PUT'); assert.equal((await c('/prefs/workspace')).body.value.length, 3);
  const b = W.fromOld(old); assert.deepEqual(b.panels.map(p => [p.t, p.s]), [['chart', 'QQQ'], ['ticket', 'AAPL']]); assert.ok(clear(b.panels)); assert.equal(W.fromOld([]), null);
});
