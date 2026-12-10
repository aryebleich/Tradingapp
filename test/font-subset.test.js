// PERF-02: the preloaded Inter stays small (scripts/font-subset.py builds it), keeps the 400-800 weights
// site.css declares, and the build script keeps the tabular figures (tabular-nums) and kerning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the Inter files stay small', () => {
  assert.ok(fs.statSync('public/fonts/inter-latin.woff2').size <= 32 * 1024, 'the preloaded file is at most 32 KB');
  assert.ok(fs.statSync('public/fonts/inter-latin-ext.woff2').size <= 60 * 1024);
  // site.css still declares the range the files are built for, and the script exists to rebuild them.
  const css = fs.readFileSync('public/site.css', 'utf8');
  assert.equal((css.match(/font-family:'Inter';font-style:normal;font-weight:400 800;/g) || []).length, 2);
  const py = fs.readFileSync('scripts/font-subset.py', 'utf8');
  assert.match(py, /'wght': \(400, 800\)/); assert.match(py, /'tnum'/); assert.match(py, /'kern'/);
});

