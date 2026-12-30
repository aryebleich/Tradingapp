// CH-08, C-10 (docs/PRO_SPEC.md): indicators made without code, kept on the account and shared by link.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../public/builder-core.js';
import * as K from '../public/chart-core.js';
import { INDICATORS } from '../public/indicators.js';
import { run, firing } from '../public/script.js';
import { serve } from './client.js';

const bars = Array.from({ length: 300 }, (_, i) => { const c = 100 + 10 * Math.sin(i / 9); return { t: i * 864e5, o: c, h: c + 1, l: c - 1, c, v: 1000 * (i % 40 === 0 ? 5 : 1) }; });
let s, a, b;
before(async () => { s = await serve(); a = s.client(); b = s.client(); await a.signup('builder@example.com'); await b.signup('other@example.com'); });
after(() => s.close());

test('CH-08: what is built becomes a script that gives the same numbers', () => {
  const S = { name: 'Gap', lines: [{ n: 'Gap', t: [{ k: 'i', id: 'ema', p: { length: 9 } }, { k: 'i', id: 'sma', p: { length: 50 }, op: '/' }, { k: 'n', v: 1, op: '-' }, { k: 'n', v: 100, op: '*' }] }], conds: [{ a: { k: 'l', i: 0 }, op: 'up', b: { k: 'n', v: 0 } }] };
  const r = run(B.toScript(S), bars), fast = run('plot(ta.ema(close, 9))', bars).plots[0].values, slow = run('plot(ta.sma(close, 50))', bars).plots[0].values;
  assert.ok(Math.abs(r.plots[0].values[200] - (fast[200] / slow[200] - 1) * 100) < 1e-9, 'worked out from left to right'); assert.equal(r.overlay, false);
  const hits = r.shapes[0].when.map((v, i) => (v ? i : -1)).filter(i => i >= 0); assert.ok(hits.length > 2); for (const i of hits) assert.ok(r.plots[0].values[i] > 0 && r.plots[0].values[i - 1] <= 0);
});
test('CH-08: "over 2x average volume" marks only the bar on which it becomes true', () => {
  const r = run(B.toScript({ name: 'Busy', lines: [], conds: [{ a: { k: 'p', s: 'volume' }, op: '>', b: { k: 'i', id: 'volma', p: { length: 20 }, l: 1, x: 2 } }] }), bars), hits = r.shapes[0].when.map((v, i) => (v ? i : -1)).filter(i => i > 0);
  assert.deepEqual(hits, [40, 80, 120, 160, 200, 240, 280]); assert.deepEqual(firing(run(B.toScript({ name: 'Busy', lines: [], conds: [{ a: { k: 'p', s: 'volume' }, op: '>', b: { k: 'n', v: 4000 } }] }), bars.slice(0, 41))), ['Busy']);
});
test('CH-08: every indicator and every line of it can be a part; nothing typed can leave its place in the script', () => {
  for (const d of INDICATORS) for (let l = 0; l < 4; l++) run(B.toScript({ lines: [{ t: [{ k: 'i', id: d.id, l, x: -1.5, ago: 2 }] }] }), bars);
  const S = B.cleanSpec({ name: 'x"\nplot(close) <b>', pane: 'zz', join: 'x', lines: [{ n: '"); alertcondition(1, "a', t: [{ k: 'p', s: 'constructor' }, { k: 'p', s: 'close' }, { k: 'n', v: 'abc', op: '+' }, { k: 'n', v: 2, op: 'toString' }] }, { t: [{ k: 'l', i: 1 }] }, { t: [{ k: 'l', i: 0, ago: 9999 }] }], conds: [{ a: { k: 'p', s: 'close' }, op: 'constructor', b: { k: 'n', v: 1 } }] });
  assert.equal(S.name, 'xplot(close) b'); assert.equal(S.lines.length, 2, 'a line can only use lines above it'); assert.equal(S.lines[0].t[1].op, '+'); assert.equal(S.lines[1].t[0].ago, 500); assert.equal(S.conds.length, 0);
  const r = run(B.toScript(S), bars); assert.equal(r.plots.length, 2); assert.equal(r.alerts.length, 0);
  assert.equal(B.cleanSpec({ lines: Array(9).fill({ t: Array(9).fill({ k: 'n', v: 1 }) }) }).lines.length, B.MAX.lines);
});
test('CH-08: moving and deleting lines keeps every use of them right; a line names itself until the member does', () => {
  const S = B.cleanSpec({ lines: [{ auto: true, t: [{ k: 'i', id: 'ema', p: { length: 9 } }] }, { n: 'Two', t: [{ k: 'p', s: 'open' }] }, { n: 'Three', t: [{ k: 'l', i: 1 }] }], conds: [{ a: { k: 'l', i: 2 }, op: '>', b: { k: 'l', i: 0 } }] });
  assert.equal(S.lines[0].n, 'EMA 9'); const m = B.move(S, 'lines', 0, 1); assert.deepEqual([m.lines[0].n, m.lines[2].t[0].i, m.conds[0].b.i], ['Two', 0, 1]); assert.equal(B.move(S, 'lines', 2, 0), null, 'it would use a line below it');
  const d = B.cleanSpec(B.dropLine(S, 1)); assert.equal(d.lines.length, 2); assert.equal(d.lines[1].t[0].s, 'close'); assert.equal(d.conds[0].a.i, 1); for (const [, x] of Object.values(B.STARTS)) run(B.toScript(x), bars);
});
test('C-10: saved with its builder parts; changed by hand it is a script; other members never reach it', async () => {
  const spec = B.cleanSpec(B.STARTS.trend[1]), source = B.toScript(spec), r = await a('/scripts', { name: 'Mine <b>', symbol: 'SPY', source, spec, alert: true }); assert.equal(r.status, 200);
  let l = (await a('/scripts')).body; assert.equal(l[0].name, 'Mine b'); assert.deepEqual(l[0].spec, spec); assert.equal(l[0].share, null);
  assert.equal((await b('/scripts', { id: r.body.id, name: 'Taken', symbol: 'SPY', source })).status, 404); assert.equal((await b(`/scripts/${r.body.id}/share`, {})).status, 404); assert.equal((await b('/scripts')).body.length, 0);
  await a('/scripts', { id: r.body.id, name: 'Mine', symbol: 'SPY', source: source + '\nplot(close)', spec }); l = (await a('/scripts')).body; assert.equal(l[0].spec, null); assert.equal(l[0].name, 'Mine');
});
test('C-10: a link shows a read-only copy as it was, without who made it, until sharing stops', async () => {
  const spec = B.cleanSpec(B.STARTS.dip[1]), source = B.toScript(spec), id = (await a('/scripts', { name: 'Dip', symbol: 'QQQ', source, spec })).body.id, { code } = (await a(`/scripts/${id}/share`, {})).body; assert.match(code, /^[\w-]{22}$/);
  const out = s.client(); let x = await out('/scripts/shared/' + code); assert.equal(x.status, 200); assert.deepEqual(Object.keys(x.body).sort(), ['name', 'source', 'spec']); assert.equal(x.body.source, source);
  await a('/scripts', { id, name: 'Secret now', symbol: 'QQQ', source: 'plot(open)' }); x = await out('/scripts/shared/' + code); assert.equal(x.body.name, 'Dip', 'later changes are not shared'); assert.equal(x.body.source, source);
  assert.equal((await a(`/scripts/${id}/share`, {})).body.code, code, 'the same link, with the newest copy'); assert.equal((await out('/scripts/shared/' + code)).body.name, 'Secret now');
  await a(`/scripts/${id}/share`, { on: false }); assert.equal((await out('/scripts/shared/' + code)).status, 404); assert.equal((await out('/scripts/shared/null')).status, 404); assert.equal((await out('/scripts')).status, 401);
});
test('C-10: the chart keeps up to four of the member’s own, on the account and in templates', () => {
  assert.deepEqual(K.cleanOwn([3, 3, '4', -1, 1.5, 9, 10, 11, 12]), [3, 9, 10, 11]); assert.deepEqual(K.cleanCharts({ tpl: [{ name: 'T', own: [5] }], last: { at: 1, own: [7, 'x'] } }).last.own, [7]); assert.deepEqual(K.cleanCharts({ tpl: [{ name: 'T', own: [5] }] }).tpl[0].own, [5]);
});
