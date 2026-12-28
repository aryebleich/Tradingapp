// TREND-05: panels made from a sentence.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { parsePanel, cleanSpec, runSpec, describe, FIELDS } from '../src/market/panels.js';
import { serve } from './client.js';
const srv = await serve(); after(() => srv.close());
const P = t => { const s = parsePanel(t); return { list: s.list, c: s.conds.map(c => c.f + c.op + c.v), unused: s.unused }; };

test('sentences become the exact rule', () => {
  const T = [
    ['Stocks up over 3% on twice their usual volume', 'actives', ['relVol>=2', 'change>=3']], ['Nasdaq stocks within 2% of their 52-week high', 'nasdaq', ['offHigh>=-2']],
    ['Dow stocks below their 200-day average with RSI under 35', 'dow30', ['sma200<=0', 'rsi<=35']], ['My watchlist down today', 'watch', ['change<=0']],
    ['mega caps down 10% this month', 'mega', ['change1m<=-10']], ['stocks between $5 and $20 trading over $50 million a day', 'actives', ['dollars>=50', 'price>=5', 'price<=20']],
    ['leveraged ETFs up more than 5% this week', 'leveraged', ['change1w>=5']], ['crypto oversold', 'crypto', ['rsi<=30']], ['stocks under $10 with 3x normal volume', 'actives', ['relVol>=3', 'price<=10']],
    ['etfs 20% below their 52-week high but above the 50 day average', 'etfs', ['offHigh<=-20', 'sma50>=0']], ['up between 2 and 5% today', 'actives', ['change>=2', 'change<=5']],
  ];
  for (const [t, list, c] of T) { const p = P(t); assert.equal(p.list, list, t); assert.deepEqual(p.c, c, t); assert.deepEqual(p.unused, [], t); }
});
test('what a panel cannot check is said, never guessed', () => {
  assert.deepEqual(P('stocks up 3% with good news about earnings').unused, ['good', 'news', 'about', 'earnings']); assert.deepEqual(P('best stocks to buy').c, []);
  assert.deepEqual(P('stocks up $5').c, ['change>=0'], 'dollars are not percent'); assert.ok(P('stocks up $5').unused.length);
  const t = Date.now(); parsePanel('up over between $1 and '.repeat(400)); assert.ok(Date.now() - t < 200, 'a long text is quick');
});
test('a spec from outside keeps only known figures and numbers', () => {
  const s = cleanSpec({ list: '__proto__', sort: 'x', conds: [{ f: 'constructor', op: '>=', v: 1 }, { f: 'price', op: '==', v: 1 }, { f: 'price', op: '>=', v: '1' }, { f: 'price', op: '>=', v: Infinity }, { f: 'rsi', op: '<=', v: 30 }] });
  assert.equal(s.list, 'actives'); assert.deepEqual(s.conds, [{ f: 'rsi', op: '<=', v: 30 }]); assert.equal(describe(s).rule[0], 'RSI (14) at most 30');  assert.equal(describe(parsePanel('dow stocks below the 50 day average')).rule[0], 'Below its 50-day average, or level'); assert.equal(cleanSpec(null).conds.length, 0);
});
test('the figures and the list', () => {
  const mk = (last, vol) => [...Array.from({ length: 130 }, () => ({ c: 100, v: 1000 })), { c: last, v: vol }], bars = { UP: mk(105, 3000), FLAT: mk(100, 1000), DOWN: mk(90, 5000), NOVOL: mk(110, NaN), NEW: [{ c: 5, v: 1 }] };
  const r = runSpec(parsePanel('up over 3% on twice their usual volume'), bars); assert.deepEqual(r.rows.map(x => x.symbol), ['UP']); assert.deepEqual(r.rows[0].at, { price: 105, change: 5, relVol: 3 }); assert.equal(r.noData, 2);
  assert.equal(runSpec(parsePanel('stocks down'), bars).rows[0].symbol, 'DOWN', 'the biggest fall first'); assert.equal(Math.round(FIELDS.offHigh.of({ c: mk(90, 1).map(x => x.c) })), -10); assert.equal(FIELDS.relVol.of({ c: [1], v: [1] }), null);
});
test('make, keep, rename, move and remove; other members never see them', async () => {
  const a = srv.client(), b = srv.client(); await a.signup('pa@example.com'); await b.signup('pb@example.com');
  const t = await a('/scanners/panels/try', { text: 'mega caps above their 50-day average' }); assert.equal(t.status, 200, t.body.error); assert.equal(t.body.engine, 'rules'); assert.ok(t.body.result.looked > 0); assert.equal((await a('/scanners/panels')).body.panels.length, 0, 'trying saves nothing');
  const one = (await a('/scanners/panels', { text: t.body.text, spec: t.body.spec })).body, two = (await a('/scanners/panels', { name: '<b>x</b>', spec: t.body.spec })).body;
  assert.equal((await a(`/scanners/panels/${one.id}/list`)).body.result.at > 0, true);
  assert.deepEqual((await a('/scanners/panels/' + two.id, { move: -1 }, 'PATCH')).body.panels.map(p => p.id), [two.id, one.id]); assert.equal((await a('/scanners/panels/' + one.id, { name: 'Strong' }, 'PATCH')).body.panels[1].name, 'Strong');
  for (const [u, o, m] of [[`/scanners/panels/${one.id}/list`], ['/scanners/panels/' + one.id, { name: 'z' }, 'PATCH'], ['/scanners/panels/' + one.id, null, 'DELETE']]) assert.equal((await b(u, o, m)).status, 404);
  assert.equal((await a('/scanners/panels/' + one.id, null, 'DELETE')).status, 200); assert.equal((await a('/scanners/panels')).body.panels.length, 1);
  assert.equal((await a('/scanners/panels', { spec: { conds: [] } })).status, 400); assert.equal((await a('/scanners/panels/try', { text: 'best stocks to buy' })).status, 400); assert.equal((await srv.client()('/scanners/panels')).status, 401);
  for (let i = 0; i < 11; i++) await a('/scanners/panels', { spec: t.body.spec }); assert.equal((await a('/scanners/panels', { spec: t.body.spec })).status, 400, 'twelve at most');
});
test('TREND-06: a notice when a stock enters a panel, once a day, never from old or sample prices', async () => {
  const { entered, noticeText, runPanelAlerts, DAY_NOTICES } = await import('../src/market/panels.js'), { one } = await import('../src/core/db.js');
  let e = entered(undefined, ['A'], 'd1'); assert.deepEqual(e.fresh, [], 'the first look only remembers'); e = entered(e.state, ['A', 'B'], 'd1'); assert.deepEqual(e.fresh, ['B']);
  e = entered(entered(e.state, ['A'], 'd1').state, ['A', 'B'], 'd1'); assert.deepEqual(e.fresh, [], 'once a day'); e = entered(entered(e.state, [], 'd2').state, ['B'], 'd2'); assert.deepEqual(e.fresh, ['B'], 'again the next day');
  assert.deepEqual(entered({ day: 'd2', in: [], told: [], sent: DAY_NOTICES }, ['Z'], 'd2').fresh, []); assert.match(noticeText('x', ['A', 'B', 'C', 'D', 'E', 'F'], 'r'), /and 1 more now meet .*lose value/);
  const c = srv.client(); await c.signup('pc@example.com'); const uid = (await one("SELECT id FROM users WHERE email = 'pc@example.com'")).id, spec = parsePanel('mega caps up 3%'), ids = [];
  for (let i = 0; i < 4; i++) ids.push((await c('/scanners/panels', { spec, name: 'P' + i })).body.id);
  const inbox = async () => (await one("SELECT COUNT(*) n FROM inbox WHERE user_id = ? AND title = 'Panel alert'", uid)).n;
  let calls = 0; const look = (syms, more) => ({ run: async () => { calls++; return { rows: syms.map(symbol => ({ symbol })), source: 'alpaca', ...more }; } }), T = Date.UTC(2026, 5, 10, 15);
  await runPanelAlerts(T, look(['A'])); assert.equal(calls, 0, 'off until switched on');
  assert.equal((await c('/scanners/panels/' + ids[0], { alert: true }, 'PATCH')).body.panels[0].alert, true); await runPanelAlerts(T, look(['A'])); assert.equal(await inbox(), 0);
  for (const bad of [{ late: true }, { instead: 'x' }, { source: 'synthetic' }, { source: null }]) await runPanelAlerts(T, look(['A', 'Q'], bad)); assert.equal(await inbox(), 0);
  assert.equal(await runPanelAlerts(T, look(['A', 'B'])), 1); assert.equal(await runPanelAlerts(T, look(['A', 'B'])), 0); assert.equal(await inbox(), 1);
  for (const i of [1, 2]) await c('/scanners/panels/' + ids[i], { alert: true }, 'PATCH'); assert.equal((await c('/scanners/panels/' + ids[3], { alert: true }, 'PATCH')).status, 400, 'three at most');
  await c('/scanners/panels/' + ids[0], { alert: false }, 'PATCH'); assert.equal(await runPanelAlerts(T, look(['A', 'B', 'C'])), 0, 'switched off, and the two new ones only remember');
});
