// AITOOLS-03 (registry A-08): daily risk checks in plain words on #/riskview.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const RC = await import('../src/wealth/riskchecks.js');

test('one holding over the member\'s own limit', () => {
  const rows = [{ symbol: 'NVDA', value: 3000 }, { symbol: 'SPY', value: 1500 }];
  let c = RC.positionCheck(rows, 10000);
  assert.equal(c.status, 'look'); assert.deepEqual(c.items, [{ symbol: 'NVDA', pct: 30 }]); assert.match(c.text, /NVDA is 30% of the account, over your limit of 20%/);
  c = RC.positionCheck(rows, 10000, 35); assert.equal(c.status, 'ok'); assert.match(c.text, /limit of 35%/);
});

test('holdings that move together (correlation over 90 days), small ones left out', () => {
  const base = Array.from({ length: 120 }, (_, i) => Math.sin(i * 1.7) / 100);
  const series = { AAA: base, BBB: base.map(x => x * 1.2 + 0.0001), CCC: base.map((x, i) => (i % 2 ? x : -x)), TINY: base };
  const rows = [{ symbol: 'AAA', value: 3000 }, { symbol: 'BBB', value: 3000 }, { symbol: 'CCC', value: 3000 }, { symbol: 'TINY', value: 100 }];
  const c = RC.togetherCheck(rows, series, 10000);
  assert.equal(c.status, 'look'); assert.deepEqual(c.items.map(p => [p.a, p.b, p.corr, p.pct]), [['AAA', 'BBB', 1, 60]]);
  assert.equal(RC.corr([1, 2], [1, 2]), null, 'too few days say nothing');
  assert.equal(RC.togetherCheck([{ symbol: 'AAA', value: 5000 }], series, 10000).status, 'ok');
});

test('earnings before an option expires', () => {
  const opts = ['AAPL261218C00200000', 'MSFT261120P00400000'];
  const c = RC.earningsCheck(opts, [{ symbol: 'AAPL', date: '2026-12-10' }, { symbol: 'MSFT', date: '2027-01-25' }], '2026-12-07');
  assert.equal(c.status, 'look'); assert.deepEqual(c.items, [{ symbol: 'AAPL261218C00200000', underlying: 'AAPL', expiration: '2026-12-18', earnings: '2026-12-10' }]);
  assert.match(c.text, /AAPL reports on 2026-12-10, before your option expires on 2026-12-18/);
  assert.equal(RC.earningsCheck([], [], '2026-12-07').text, 'No options held.');
});

test('distance to a margin call when the account borrows', () => {
  assert.equal(RC.marginCheck({ cash: 500, longValue: 10000 }).status, 'ok');
  // Borrow $5,000 against $10,000 of stock: a call when (V - 5000) / V = 25%, so V = 6,667, a fall of 33.3%.
  const c = RC.marginCheck({ cash: -5000, longValue: 10000 });
  assert.equal(c.items[0].fallPct, 33.3); assert.equal(c.status, 'ok'); assert.match(c.text, /fell about 33\.3% together/);
  assert.equal(RC.marginCheck({ cash: -7000, longValue: 10000 }).status, 'look', 'a fall under 25% to a call needs a look');
});

test('settings: a limit from 5 to 100, and the alert off unless turned on', () => {
  assert.deepEqual(RC.DEFAULTS, { limitPct: 20, alert: false });
  assert.deepEqual(RC.cleanSettings({ limitPct: '30', alert: true }), { limitPct: 30, alert: true });
  assert.deepEqual(RC.cleanSettings({ limitPct: 2 }), { limitPct: 20, alert: false });
  assert.deepEqual(RC.cleanSettings({}, { limitPct: 40, alert: true }), { limitPct: 40, alert: true });
  const all = RC.runChecks({ rows: [], equity: 1000, cash: 1000, today: '2026-12-07' });
  assert.deepEqual(all.map(c => [c.key, c.status]), [['position', 'ok'], ['together', 'ok'], ['earnings', 'ok'], ['margin', 'ok']]);
  assert.match(RC.NOTE, /not advice/);
});

test('the routes, the after-close job and the page card', () => {
  const pr = fs.readFileSync('src/wealth/portfoliorisk.js', 'utf8');
  assert.match(pr, /r\.get\('\/checks'/); assert.match(pr, /r\.put\('\/checks\/settings'/);
  assert.match(pr, /Object\.defineProperty\(out, 'series', \{ value: series, enumerable: false \}\)/, 'the returns never go out with the answer');
  assert.match(fs.readFileSync('src/core/scheduler.js', 'utf8'), /claimOnce\('riskalerts:' \+ n\.day\)/);
  const pg = fs.readFileSync('public/pages/riskpages.js', 'utf8');
  assert.match(pg, /view\.append\(pfSlot, rcSlot\)/); assert.match(pg, /rcSlot\.replaceWith\(el\)/); assert.match(pg, /pfSlot\.replaceWith\(el\)/);
  assert.match(pg, /The message is off until you turn it on\./);
});
