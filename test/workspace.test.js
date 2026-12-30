// WS-01: the Workspace: panels push, swap and float up on the board; the chart math; and what the server keeps.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import * as W from '../public/ws-core.js';
import * as M from '../public/ws-panels.js';
import { applyEdits, cleanWindows, content } from '../public/ws-windows.js';
import { cleanCharts } from '../public/chart-core.js';
import { parseCommand } from '../public/pages/commands.js';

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
  const many = W.cleanBoards({ boards: Array.from({ length: 300 }, (_, i) => ({ name: 'B' + i, panels: [{ t: 'notes', n: 'y'.repeat(900) }, { t: 'chart' }] })) }); assert.equal(many.boards.length, 300, 'no limit on boards');
  const kept = await c('/prefs/boards', { value: many }, 'PUT'); assert.equal(kept.status, 200, 'a request larger than the usual limit is taken here'); assert.equal((await c('/prefs/boards')).body.value.boards.at(-1).name, 'B299');
  const big = W.cleanBoards({ boards: Array.from({ length: 9999 }, () => ({ panels: Array.from({ length: 90 }, () => ({ t: 'notes', n: 'y'.repeat(4000) })) })) }); assert.deepEqual([big.boards.length, big.boards[0].panels.length], [W.MAX_BOARDS, W.MAX_PANELS]); assert.ok(JSON.stringify(big).length < 5e6, 'fits in one request');
  assert.equal((await srv.client()('/prefs/boards')).status, 401);
});

test('the earlier layout becomes a board, and stays stored as it was', async () => {
  const old = [{ w: 'chart', size: 2, sym: 'QQQ' }, { w: 'ticket', size: 1, sym: 'AAPL' }, { w: 'gone' }];
  await c('/prefs/workspace', { value: old }, 'PUT'); assert.equal((await c('/prefs/workspace')).body.value.length, 3);
  const b = W.fromOld(old); assert.deepEqual(b.panels.map(p => [p.t, p.s]), [['chart', 'QQQ'], ['ticket', 'AAPL']]); assert.ok(clear(b.panels)); assert.equal(W.fromOld([]), null);
});

test('the position map: size is market value, color is the move of the price today', () => {
  const l = [{ symbol: 'AAPL', qty: 10, price: 110, value: 1100, pnl: 50, dayPl: 100 }, { symbol: 'TSLA', qty: -5, price: 90, value: -450, pnl: -5, dayPl: 50 }, { symbol: 'X<', qty: 1, price: 50, value: 50, pnl: 0, dayPl: null }].map(M.holding);
  assert.deepEqual(l.map(x => [x.s, x.value, x.short, x.move == null ? null : +x.move.toFixed(4)]), [['AAPL', 1100, false, 10], ['TSLA', 450, true, -10], ['X<', 50, false, null]], 'a short position is sized by its value and colored by the price');
  assert.deepEqual([M.today(l).day, +M.today(l).pct.toFixed(2), M.today(l).missing], [150, 10, 1]); assert.equal(M.today([l[2]]), null);
  const h = M.mapHtml(l, 400, 300), area = [...h.matchAll(/width:([\d.]+)%;height:([\d.]+)%/g)].map(m => m[1] * m[2] / 100); assert.ok(Math.abs(area[0] - 68.75) < 0.1 && Math.abs(area[1] - 28.125) < 0.1, area.join()); assert.match(h, /tm-u3[^>]*data-pick="AAPL"/); assert.match(h, /tm-d3[^>]*data-pick="TSLA"/); assert.match(h, /tm-na[^>]*data-pick="X&lt;"/); assert.ok(!h.includes('X<"'));
  assert.equal(M.mapHtml([], 400, 300), '');
  const s = M.shares(Array.from({ length: 9 }, (_, i) => ({ s: 'S' + i, value: 100 - i })), 100); assert.deepEqual([s.length, s[6].name, s[7].name], [8, '3 others', 'Cash']); assert.ok(Math.abs(s.reduce((a, x) => a + x.pct, 0) - 100) < 1e-9); assert.deepEqual(M.shares([], 0), []);
  assert.deepEqual(M.gainRows(l, 'day').map(x => x.text), ['+$100', '+$50', '-']); assert.deepEqual(M.moveRows([{ s: 'A', c: 1 }, { s: 'B', c: -3 }, { s: 'C', c: null }]).map(x => x.s), ['B', 'A']);
  for (const t of Object.keys(W.TYPES)) assert.ok(t === 'chart' || (M.PICTURES[t] && W.TYPE_GROUPS.includes(W.TYPES[t].group)), t);
});

test('chart math: trend line, periods, weekdays, moving averages, rolling correlation', () => {
  const k = W.channel([1, 2, 3, 4, 5]); assert.ok(Math.abs(k.sd) < 1e-9 && Math.abs(k.mid[4] - 5) < 1e-9 && Math.abs(k.slope - 100 / 3) < 1e-9); assert.equal(W.channel([7, 7, 7]).slope, 0);
  const t = (m, d, c) => ({ t: Date.UTC(2026, m, d), c }), P = W.periods([t(0, 1, 50), t(1, 28, 80), t(2, 24, 90), t(2, 31, 100)]); assert.deepEqual(P.map(x => x.v == null ? null : +x.v.toFixed(2)), [11.11, 25, null, null, null, null], 'the end of February, and nothing beyond the history');
  const w = W.weekdays([day(0, 100), day(1, 110), day(4, 99), day(14, 200)]); assert.deepEqual(w.map(x => [x.name, +x.v.toFixed(2), x.n]), [['Tue', 10, 1], ['Fri', -10, 1]], 'a long gap is left out');
  assert.deepEqual(W.ema([1, 2, 3], 2).map(x => x == null ? null : +x.toFixed(3)), [null, 1.667, 2.556]); assert.deepEqual(W.rolling([2, 4, 6], 2), [null, 3, 5]);
  const a = Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i) * 5), r = W.rollCorr(a, a.map(x => 1 / x), 30); assert.equal(r[29], null); assert.ok(r[39] < -0.99);
});

test('PRO-09: a folded panel keeps its height for later; the scanner and ladder panels are kept', () => {
  const f = W.cleanPanel({ id: 'a', t: 'chart', w: 6, h: 9, f: true, u: 9 }); assert.deepEqual([f.f, f.h, f.u], [true, W.FOLD_H, 9]); const [x, y] = W.settle([f, W.cleanPanel({ id: 'b', t: 'news', w: 6, h: 5, y: 9 })]); assert.deepEqual([x.h, y.y], [W.FOLD_H, W.FOLD_H], 'the next panel moves up');
  assert.equal(W.cleanPanel({ t: 'scan', q: '<b>' }).q, 'unusual'); assert.equal(W.cleanPanel({ t: 'scan', q: 'gap' }).q, 'gap'); assert.equal(W.cleanPanel({ t: 'ladder', s: 'aapl' }).s, 'AAPL'); assert.ok(M.PICTURES.scan && M.PICTURES.ladder);
});
test('U-08: another window changes what a panel shows, never its place or its kind', () => {
  const b = W.fromTemplate('everyday'), [c0, w] = b.panels, clean = z => W.cleanPanel(z); assert.deepEqual(applyEdits(b, [{ ...c0, s: 'msft', x: 4, w: 3, f: true }, { ...w, t: 'chart' }, { id: 'nope', t: 'chart' }, null], clean), [c0]); assert.deepEqual([c0.s, c0.x, c0.w, c0.f, w.t], ['MSFT', 0, 9, undefined, 'watch']);
  assert.equal(applyEdits(b, [{ ...c0 }], clean).length, 0, 'no change, nothing to draw'); assert.equal(content({ ...c0, y: 7 }), content(c0));
  assert.deepEqual(cleanWindows([{ p: 'a1', b: 'b1', x: -1500, y: '20', w: 5 }, { p: '<x>', b: 'b' }, null]), [{ p: 'a1', b: 'b1', x: -1500, y: 20, w: 260, h: 460, open: false }]);
});
test('A-10, A-08: the chart settings used last travel with the account; "watch NVDA" is a command', () => {
  assert.equal(cleanCharts({}).last, undefined); const l = cleanCharts({ last: { at: 5, look: { type: 'line' }, studies: [{ id: 'rsi' }, { id: 'nope' }] } }).last; assert.deepEqual([l.at, l.look.type, l.studies.length], [5, 'line', 1]);
  assert.deepEqual(parseCommand('watch nvda').map(x => [x.kind, x.symbol]), [['watch', 'NVDA']]);
});
test('WS-02: a shared board carries its layout and symbols, never notes, lists, panels or the account', () => {
  const b = { id: 'b1', name: 'Mañana <b>', panels: W.settle([W.cleanPanel({ id: 'a', t: 'chart', s: 'NVDA', k: 'compare', c: ['QQQ'], i: ['rsi'], w: 8, h: 9, g: 2, my: false }), W.cleanPanel({ id: 'n', t: 'notes', n: 'my secret plan', y: 9 }), W.cleanPanel({ id: 'l', t: 'watch', l: 'mylist7', y: 20 }), W.cleanPanel({ id: 's', t: 'saved', sp: 'ab12cd34', y: 30 }), W.cleanPanel({ id: 'f', t: 'news', s: 'AMD', f: true, u: 7, y: 40 })]) }, code = W.shareCode(b), raw = Buffer.from(code, 'base64url').toString();
  assert.doesNotMatch(raw, /secret|mylist7|ab12cd34|"id"/); const g = W.fromShare(code), by = t => g.panels.find(p => p.t === t); assert.equal(g.name, 'Mañana <b>'); assert.notEqual(g.id, 'b1'); assert.equal(g.panels.length, 5); assert.deepEqual([by('chart').s, by('chart').k, by('chart').c, by('chart').w, by('notes').n, by('watch').l, by('saved').sp, by('news').h], ['NVDA', 'compare', ['QQQ'], 8, '', 'main', '', 7]); assert.ok(clear(g.panels));
  for (const bad of ['', 'x', '%%%%%%%%%%', 'A'.repeat(20000), Buffer.from('{"p":[{"t":"__proto__"}]}').toString('base64url'), Buffer.from('null____').toString('base64url'), null]) assert.equal(W.fromShare(bad), null); const evil = W.fromShare(Buffer.from(JSON.stringify({ n: 'x', p: [{ t: 'notes', n: 'buy this now' }, { t: 'chart', s: '"><img', y: 9 }] })).toString('base64url')); assert.deepEqual([evil.panels[0].n, evil.panels[1].s], ['', 'SPY'], 'a link cannot bring its own text');
  const full = W.shareCode({ name: 'y'.repeat(40), panels: Array.from({ length: W.MAX_PANELS }, () => W.cleanPanel({ t: 'chart', s: 'BRK.B', c: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOG'], i: ['sma', 'rsi', 'vwap'], log: true })) }); assert.ok(full.length < 12000 && W.fromShare(full).panels.length === W.MAX_PANELS, String(full.length));
});
test('WS-02: average price and working orders as lines', () => {
  const l = W.linesOf({ position: { qty: -3, avgPrice: 41.5 }, orders: [{ side: 'buy', qty: 2, type: 'stop_limit', stopPrice: 44, limitPrice: 45 }, { side: 'sell', qty: 1.5, limitPrice: 50, role: 'target', waiting: true }] }); assert.deepEqual(l.map(x => [x.kind, x.price, x.text]), [['avg', 41.5, 'Sold short, 3'], ['buy', 44, 'Buy 2, stop'], ['buy', 45, 'Buy 2, limit'], ['sell', 50, 'Sell 1.5, target (waits for the entry)']]); assert.deepEqual(W.linesOf(null), []);
  assert.equal(W.cleanPanel({ t: 'chart', my: false }).my, false); assert.equal('my' in W.cleanPanel({ t: 'chart', my: 1 }), false); assert.equal(W.cleanPanel({ t: 'saved', sp: '<b>' }).sp, '');
});
