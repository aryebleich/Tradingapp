// AITOOLS-02 (registry A-12): the journal coach on #/insights → Coach.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const C = await import('../src/wealth/coach.js');
const H = 3600e3, D = 864e5;
// A Tuesday, 10:30 New York (15:30 UTC in winter).
const T0 = Date.parse('2026-12-01T15:30:00Z');
const trip = (o) => ({ symbol: 'AAA', qty: 10, entry: 100, exit: 100, pnl: 0, source: 'manual', openedAt: T0, closedAt: T0 + H, ...o });

test('this week against last week, in New York weeks', () => {
  const now = Date.parse('2026-12-09T18:00:00Z'); // Wednesday of the week starting Monday 7 December
  const trips = [trip({ closedAt: Date.parse('2026-12-08T16:00:00Z'), pnl: 50 }), trip({ closedAt: Date.parse('2026-12-09T16:00:00Z'), pnl: -20 }), trip({ closedAt: Date.parse('2026-12-02T16:00:00Z'), pnl: -5 })];
  const w = C.weekSummary(trips, now);
  assert.equal(w.week, '2026-12-07');
  assert.deepEqual(w.thisWeek, { trades: 2, pnl: 30, wins: 1, losses: 1 });
  assert.deepEqual(w.lastWeek, { trades: 1, pnl: -5, wins: 0, losses: 1 });
});

test('bigger size after a loss, and trading again within an hour of one', () => {
  const trips = [];
  // Usual size $1,000; after each of 3 losses, a $2,000 trade opened 30 minutes later.
  for (let i = 0; i < 6; i++) trips.push(trip({ openedAt: T0 + i * 3 * D, closedAt: T0 + i * 3 * D + H, pnl: 10 }));
  for (let i = 0; i < 3; i++) {
    const t = T0 + (20 + i * 3) * D;
    trips.push(trip({ openedAt: t, closedAt: t + H, pnl: -30 }));
    trips.push(trip({ openedAt: t + 1.5 * H, closedAt: t + 3 * H, qty: 20, pnl: -15 }));
  }
  const { findings } = C.coachFindings(trips);
  const size = findings.find(f => f.key === 'sizeAfterLoss'); assert.ok(size, 'size after a loss found'); assert.match(size.text, /2\.0× your usual size \(3 trades\)/);
  const rev = findings.find(f => f.key === 'revenge'); assert.equal(rev.tone, 'warn'); assert.match(rev.text, /3 trades were opened within an hour of a loss, and only 0% of them gained/);
});

test('outside regular hours (stocks only), setups from tags or strategy, moods', () => {
  const pre = Date.parse('2026-12-01T13:00:00Z'); // 8:00 New York
  const trips = [
    ...[1, 2, 3].map(i => trip({ openedAt: pre + i * D, closedAt: pre + i * D + 2 * H, pnl: -10, tags: 'gap-and-go', mood: 'fomo' })),
    ...[1, 2, 3].map(i => trip({ openedAt: T0 + i * D, closedAt: T0 + i * D + H, pnl: 25, source: 'bot:7' })),
    ...[1, 2, 3].map(i => trip({ symbol: 'BTC/USD', openedAt: pre + i * D + 600, closedAt: pre + i * D + H, pnl: 5, source: 'bot:7' })),
  ];
  const { findings, setups } = C.coachFindings(trips);
  const off = findings.find(f => f.key === 'offHours'); assert.equal(off.n, 3, 'crypto is never "outside hours"'); assert.match(off.text, /for -\$30 in total \(0% gained/);
  assert.deepEqual(setups.map(s => [s.setup, s.trades, s.pnl]), [['bot', 6, 90], ['gap-and-go', 3, -30]]);
  assert.match(findings.find(f => f.key === 'bestSetup').text, /"bot": \$90 over 6 trades/);
  assert.match(findings.find(f => f.key === 'worstSetup').text, /"gap-and-go" has lost \$30/);
  assert.match(findings.find(f => f.key === 'mood').text, /"fomo" lost \$30 over 3 trades/);
});

test('too few trades say nothing; existing habits are passed through; the note says it is not advice', () => {
  assert.deepEqual(C.coachFindings([trip({ pnl: -5 })]).findings, []);
  const r = C.coachFindings([], [{ key: 'earlyWinners', text: 'You hold losing trades 9 days.' }]);
  assert.deepEqual(r.findings, [{ key: 'earlyWinners', tone: 'warn', n: null, text: 'You hold losing trades 9 days.' }]);
  assert.match(C.COACH_NOTE, /not advice on what to trade/);
});

test('the route and the tab', () => {
  assert.match(fs.readFileSync('src/wealth/insights.js', 'utf8'), /r\.get\('\/coach'/);
  const pg = fs.readFileSync('public/pages/analytics.js', 'utf8');
  assert.match(pg, /\['coach', 'Coach'\]/); assert.match(pg, /if \(tab === 'coach'\) return coachTab\(view, head, account\);/);
  assert.match(pg, /H\.api\('\/insights\/coach\?account='/);
});
