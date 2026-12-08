// Two regressions found by the end-to-end run (2026-12-08):
// - #/scanner was 331px wide on a 320px phone: the one-tap scans' list picker (a select in an inline label)
//   could not shrink below its longest option with the CI fonts.
// - The AI chat could lose a question just sent: a background cache refresh redrew the page because focus
//   had moved to Send, so the page did not look busy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('a select or input in an inline label can shrink to a narrow screen', () => {
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /label\.inline \{ max-width: 100%; \}/);
  assert.match(css, /label\.inline select, label\.inline input \{ min-width: 0; max-width: 100%;/);
});

test('a page the user typed on counts as busy, so no background redraw replaces it', () => {
  const app = fs.readFileSync('public/app.js', 'utf8');
  const busy = app.match(/const userBusySince = t => (.*);/)[1];
  assert.match(busy, /#view > div\[data-dirty\]/);
  assert.match(app, /addEventListener\('input', e => \{ const v = e\.target\?\.closest\?\.\('#view > div'\); if \(v\) v\.dataset\.dirty = '1'; \}, true\);/);
  assert.match(app, /!userBusySince\(render\.startedAt\) && render\(\{ quiet: true \}\)/, 'the cache refresh asks first');
});
