// The page gate pins the futures calendar to its browser's fixed day (GATE_FIXED_DAY); a real production server never does.
import test from 'node:test';
import assert from 'node:assert/strict';

test('the futures calendar day: fixed only for the page gate, never on a real production server', async () => {
  const { calendarDay } = await import('../src/trading/instruments.js');
  assert.equal(calendarDay({ GATE_FIXED_DAY: '2026-11-16T16:00:00Z', NODE_ENV: 'test' }).toISOString(), '2026-11-16T16:00:00.000Z');
  assert.equal(calendarDay({ GATE_FIXED_DAY: '2026-11-16T16:00:00Z', NODE_ENV: 'production', GATE_STAGING: '1' }).toISOString(), '2026-11-16T16:00:00.000Z');
  assert.ok(Math.abs(calendarDay({ GATE_FIXED_DAY: '2026-11-16T16:00:00Z', NODE_ENV: 'production' }) - Date.now()) < 5000, 'production ignores it');
  assert.ok(Math.abs(calendarDay({ GATE_FIXED_DAY: 'nonsense', NODE_ENV: 'test' }) - Date.now()) < 5000);
});
