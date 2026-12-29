// FREEZE-01: the stuck-page bar and the freeze reports (public/freeze-guard.js, src/core/client-perf.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';

let srv, a, b;
before(async () => { srv = await serve(); a = srv.client(); b = srv.client(); await a.signup('fg-a@example.com'); await b.signup('fg-b@example.com'); });
after(() => srv?.close());

test('browser side: only real freezes and slow loads are kept, and taking empties the store', async () => {
  const G = await import('../public/freeze-guard.js');
  const s = G.emptyStore();
  G.noteTask(s, 'chart', 120); G.noteTask(s, 'chart', 30); G.noteTask(s, 'chart', 450); G.noteStuck(s, 'scanner'); G.noteSlow(s, 'scanner', 1200); G.noteSlow(s, 'scanner', 9100);
  assert.deepEqual(G.take(s), { pages: { chart: { tasks: [450], hitches: 1, stuck: 0, slow: [] }, scanner: { tasks: [], hitches: 0, stuck: 1, slow: [9100] } } });
  assert.equal(G.take(s), null);
  const sent = []; G.noteStuck(s, 'x'); // flush uses the module's own store; a signed-out flush sends nothing
  G.flush(() => false, body => sent.push(body)); await new Promise(r => setTimeout(r, 5)); assert.equal(sent.length, 0);
});

test('server side: reports are checked, summed by page and worst first; members only; admin only to read', async () => {
  const C = await import('../src/core/client-perf.js');
  const m = new Map();
  assert.equal(C.record({ pages: { chart: { tasks: [250, 1500, 50, 'x', -3], hitches: 7, stuck: 0, slow: [4000, 100] }, 'bad page!': { stuck: 3 }, scanner: { stuck: 99 } } }, m), 2);
  const sum = C.summary(m).pages;
  assert.deepEqual(sum.map(p => p.route), ['scanner', 'chart'], 'stuck first');
  assert.equal(sum[0].stuck, 10, 'one report counts at most 10 stuck loads');
  assert.deepEqual([sum[1].tasks, sum[1].over1s, sum[1].worstTask, sum[1].slow, sum[1].worstLoad], [2, 1, 1500, 1, 4000]);
  assert.equal(sum[1].hitches, 7); assert.equal(sum[0].hitches, 0);
  C.reset();
  assert.equal((await b('/client-perf', { pages: { dashboard: { tasks: [300] } } })).status, 200);
  assert.equal((await b('/client-perf', { pages: { dashboard: { tasks: Array(2000).fill(1234567) } } })).status, 413);
  assert.equal((await b('/client-perf/admin')).status, 403, 'a member cannot read the reports');
  assert.equal((await srv.client()('/client-perf', { pages: {} })).status, 401, 'signed out: refused');
  assert.equal(C.summary().pages[0].route, 'dashboard');
});

test('the app guards every fresh page and Admin → Hosting shows the reports', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("guardRender(view, { retry: () => render() })") && app.includes('startFreezeGuard({ signedIn'));
  assert.ok(fs.readFileSync(new URL('../public/pages/admin-ops.js', import.meta.url), 'utf8').includes("H.api('/client-perf/admin')"));
});
