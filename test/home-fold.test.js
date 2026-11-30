// UX-02 Home: the key numbers come before the chart, an empty chart is short, and "Today" on a new account falls back
// to the holdings' change against the previous close (the header's figure) instead of "-".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('public/app.js', 'utf8'), css = fs.readFileSync('public/layout.css', 'utf8');

test('Home shows the key numbers above the chart', () => {
  const tiles = app.indexOf('<div class="stats dash-kpis"'), chart = app.indexOf('<section class="card dash-chart"');
  assert.ok(tiles > 0 && chart > 0 && tiles < chart, 'the tiles come first');
});

test('an empty chart is a short box', () => {
  assert.match(app, /classList\.toggle\('nodata', \(hist\.values \|\| \[\]\)\.length < 2\)/);
  assert.match(css, /\.dash-chart\.nodata canvas \{ height: 72px; \}/);
});

test("Today falls back to the holdings' change when there is no saved value from yesterday", () => {
  assert.match(app, /if \(day == null\) \{ const t = pnlTotals\(b\.positions \|\| \[\], \+b\.equity \|\| 0\); if \(t\.today != null\) \{ day = cent\(t\.today\); prev = b\.equity - t\.today; \} \}/);
});
