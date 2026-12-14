// News and volume-spike alerts (src/market/event-alerts.js, ALERT-01): a new headline is sent once, a spike once a
// day and only during the session, an alert that is off sends nothing, and members manage their own only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const E = await import('../src/market/event-alerts.js');
const { run } = await import('../src/core/db.js');
let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());
// Wednesday 2026-11-25, New York = UTC-5.
const at = (h, m = 0) => Date.UTC(2026, 10, 25, h + 5, m);

test('spike: volume so far against the 20-day average for the same share of the day', () => {
  assert.equal(E.sessionShare(at(9, 30)), 0); assert.equal(E.sessionShare(at(12, 45)), 0.5); assert.equal(E.sessionShare(at(17)), 1);
  assert.equal(E.isSpike(1500, 1000, 0.5, 3), 3); // 1,500 by midday against an expected 500
  assert.equal(E.isSpike(1000, 1000, 0.5, 3), null);
  assert.equal(E.isSpike(500, 1000, 0.01, 3), null, 'the first minutes are too noisy');
});

test('the job: news once per headline, a volume spike once a day, nothing for an alert that is off', async () => {
  const c = srv.client(); const u = await c.signup('events@example.com');
  assert.equal((await c('/event-alerts', { symbol: 'aapl', kind: 'news' })).status, 200);
  assert.equal((await c('/event-alerts', { symbol: 'MSFT', kind: 'volume', factor: 3 })).status, 200);
  assert.equal((await c('/event-alerts', { symbol: 'bad sym', kind: 'news' })).status, 400);
  assert.equal((await c('/event-alerts', { symbol: 'AAPL', kind: 'nope' })).status, 400);
  await run('UPDATE event_alerts SET created_at = ? WHERE user_id = ?', at(8), u.id);
  let news = [{ id: 101, symbols: ['AAPL'], headline: 'Apple announces something', created_at: new Date(at(10)).toISOString() }];
  const D = {
    dataEnabled: () => true, news: async () => news,
    snapshots: async () => ({ MSFT: { dailyBar: { v: 3_000_000 } } }),
    bars: async () => ({ MSFT: Array.from({ length: 20 }, (_, i) => ({ t: `2026-10-${String(i + 1).padStart(2, '0')}T04:00:00Z`, v: 2_000_000 })) }),
  };
  const sent = []; const send = async (userId, msg) => sent.push({ userId, msg });
  assert.equal(await E.runEventAlerts(at(12, 45), { D, send }), 2, 'one headline and one spike (3M by midday against an expected 1M)');
  assert.match(sent[0].msg, /^AAPL news: Apple announces something.*not advice/);
  assert.match(sent[1].msg, /^MSFT volume spike: about 3x/);
  assert.equal(await E.runEventAlerts(at(13), { D, send }), 0, 'nothing new: the same headline and the same day');
  news = [...news, { id: 102, symbols: ['AAPL'], headline: 'A second story', created_at: new Date(at(13)).toISOString() }];
  assert.equal(await E.runEventAlerts(at(13, 10), { D, send }), 1);
  // Turned off: nothing is sent.
  const list = (await c('/event-alerts')).body.alerts;
  for (const a of list) assert.equal((await c('/event-alerts/' + a.id, { active: false }, 'PUT')).status, 200);
  news = [...news, { id: 103, symbols: ['AAPL'], headline: 'A third story', created_at: new Date(at(14)).toISOString() }];
  assert.equal(await E.runEventAlerts(at(14, 10), { D, send }), 0);
  assert.ok(sent.every(s => s.userId === u.id));
  // Someone else can't change these alerts.
  const other = srv.client(); await other.signup('events-other@example.com');
  await other('/event-alerts/' + list[0].id, { active: true }, 'PUT');
  assert.ok((await c('/event-alerts')).body.alerts.every(a => !a.active));
});

test('the job: outside the session no volume alert is sent', async () => {
  const sent = [];
  const D = { dataEnabled: () => true, news: async () => [], snapshots: async () => ({ MSFT: { dailyBar: { v: 9e9 } } }), bars: async () => ({}) };
  await run("UPDATE event_alerts SET active = 1, last_key = NULL WHERE kind = 'volume'");
  assert.equal(await E.runEventAlerts(at(18), { D, send: async (u, m) => sent.push(m) }), 0);
  assert.equal(sent.length, 0);
});

test('LEV-06: a volume spike on a leveraged fund carries its risk note', async () => {
  const c = srv.client(); const u = await c.signup('levalert@example.com');
  assert.equal((await c('/event-alerts', { symbol: 'TQQQ', kind: 'volume', factor: 3 })).status, 200);
  await run('UPDATE event_alerts SET created_at = ? WHERE user_id = ?', at(8), u.id);
  const D = { dataEnabled: () => true, news: async () => [], snapshots: async () => ({ TQQQ: { dailyBar: { v: 3_000_000 } } }),
    bars: async () => ({ TQQQ: Array.from({ length: 20 }, (_, i) => ({ t: `2026-10-${String(i + 1).padStart(2, '0')}T04:00:00Z`, v: 2_000_000 })) }) };
  const sent = []; await E.runEventAlerts(at(12, 45), { D, send: async (userId, msg) => { if (userId === u.id) sent.push(msg); } });
  assert.equal(sent.length, 1); assert.match(sent[0], /TQQQ volume spike.*Leveraged fund: it resets daily.*never a safe holding/);
});
