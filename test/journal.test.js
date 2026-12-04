// The trade journal (src/wealth/insights.js, JRN-01; registry J-04 and J-08): a private mood and plan per trade,
// P/L by hour opened and weekday in calendar order, and a by-mood breakdown from the noted moods.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const { tripStats, MOODS } = await import('../src/wealth/insights.js');
let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());
// New York = UTC-5 in November.
const ny = (d, h) => Date.UTC(2026, 10, d, h + 5);
const trip = (o, c, pnl, mood) => ({ openedAt: o, closedAt: c, pnl, holdDays: 0.1, mood });

test('stats: by hour opened and by weekday in order, and by mood', () => {
  const s = tripStats([trip(ny(25, 14), ny(25, 15), 50, 'calm'), trip(ny(23, 10), ny(23, 11), -20, 'fomo'), trip(ny(24, 10), ny(24, 12), 30, 'calm')]);
  assert.deepEqual(s.byHour.map(r => [r.key, r.trades, r.pnl]), [['10:00', 2, 10], ['14:00', 1, 50]]);
  assert.deepEqual(s.byWeekday.map(r => r.key), ['Mon', 'Tue', 'Wed']);
  assert.deepEqual(s.byMood.map(r => [r.key, r.trades, r.winRate]), [['calm', 2, 100], ['fomo', 1, 0]]);
  assert.equal(tripStats([trip(ny(25, 10), ny(25, 11), 5)]).byMood.length, 0, 'no mood noted, no mood row');
});

test('journal: mood and plan are saved per trade, private to the member, and an unknown mood is dropped', async () => {
  const c = srv.client(); await c.signup('journal-mood@example.com');
  await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty: 5 });
  await c('/orders', { account: 'paper', symbol: 'SPY', side: 'sell', qty: 5 });
  const j = (await c('/insights/journal?account=paper')).body;
  assert.deepEqual(j.moods, MOODS);
  const id = j.trips[0].exitFill;
  assert.equal((await c(`/insights/journal/${id}`, { note: 'chased it', tags: 'fomo', mood: 'fomo', plan: 'entry 500, stop 495, target 510' }, 'PUT')).status, 200);
  const t = (await c('/insights/journal?account=paper')).body;
  assert.equal(t.trips[0].mood, 'fomo'); assert.equal(t.trips[0].plan, 'entry 500, stop 495, target 510');
  assert.deepEqual(t.stats.byMood.map(r => r.key), ['fomo']);
  await c(`/insights/journal/${id}`, { note: 'x', mood: 'not-a-mood' }, 'PUT');
  assert.equal((await c('/insights/journal?account=paper')).body.trips[0].mood, '');
  const other = srv.client(); await other.signup('journal-other@example.com');
  assert.equal((await other(`/insights/journal/${id}`, { note: 'mine now', mood: 'calm' }, 'PUT')).status, 404, 'another member can\'t write on this trade');
});
