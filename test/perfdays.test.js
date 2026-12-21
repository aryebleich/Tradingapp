// FREEZE-02: freeze reports and route times are saved per day, so a week survives deploys; the week view
// adds the days, ranks pages (stuck first) and routes (p95 from bands), and names the one to fix first.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const C = await import('../src/core/client-perf.js');
const R = await import('../src/core/reliability.js');
const { all, run } = await import('../src/core/db.js');

test('band p95: the upper edge of the band holding the 95th call, never above the worst', () => {
  const B = R.ROUTE_BANDS;
  assert.equal(C.bandP95({ n: 100, max: 250, b: [50, 50, 0, 0, 0, 0] }, B), 250);
  assert.equal(C.bandP95({ n: 100, max: 9000, b: [90, 4, 0, 5, 0, 1] }, B), 3000);
  assert.equal(C.bandP95({ n: 20, max: 12000, b: [0, 0, 0, 0, 0, 20] }, B), 12000);
});

test('saved per day and added up across saves (as if the server restarted between them)', async () => {
  await run('DELETE FROM perf_days');
  const day1 = Date.UTC(2026, 11, 18, 15), day2 = Date.UTC(2026, 11, 20, 15);
  C.record({ pages: { scanner: { tasks: [1500, 250], stuck: 1, slow: [9000] }, chart: { tasks: [300] } } });
  for (let i = 0; i < 30; i++) R.recordRoute('GET', '/api/stock/scan?x=1', i < 2 ? 5000 : 200);
  assert.ok(await C.flush(day1) >= 3);
  C.reset(); // a deploy: memory empty
  C.record({ pages: { scanner: { tasks: [1200], stuck: 2 } } });
  for (let i = 0; i < 10; i++) R.recordRoute('GET', '/api/stock/scan', 4000);
  await C.flush(day2);
  assert.equal((await all("SELECT * FROM perf_days WHERE kind = 'page' AND key = 'scanner'")).length, 2);
  const w = await C.week(7, day2);
  const sc = w.pages.find(p => p.route === 'scanner');
  assert.deepEqual({ stuck: sc.stuck, over1s: sc.over1s, tasks: sc.tasks, slow: sc.slow, worstLoad: sc.worstLoad }, { stuck: 3, over1s: 2, tasks: 3, slow: 1, worstLoad: 9000 });
  assert.equal(w.pages[0].route, 'scanner');
  const r = w.routes.find(x => x.route === 'GET /api/stock/:x');
  assert.equal(r.count, 40);
  assert.equal(r.over3s, 12);
  assert.equal(r.p95, 5000);
  assert.deepEqual(w.fixFirst, { page: 'scanner', why: '3 stuck loads' });
  // Older than the window: left out; older than 30 days: deleted at the next save.
  assert.equal((await C.week(1, day2)).pages.find(p => p.route === 'scanner').stuck, 2);
  await C.flush(day2 + 40 * 864e5);
  assert.equal((await all('SELECT * FROM perf_days')).length, 0);
});
