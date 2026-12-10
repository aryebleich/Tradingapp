// The owner moved the light/dark switch from the header to Settings: a Theme card (Automatic, Light, Dark) saved
// on the device, and no theme button in the header.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { appSource } from './app-source.js';

test('the theme lives in Settings, not in the header', () => {
  assert.doesNotMatch(fs.readFileSync('public/app.html', 'utf8'), /id="themeBtn"/);
  const a = appSource();
  assert.match(a, /<div class="card" id="themeCard"><h2>Theme<\/h2>/);
  assert.match(a, /\[\['auto', 'Automatic'\], \['light', 'Light'\], \['dark', 'Dark'\]\]/);
  assert.match(a, /const setTheme = t => \{ theme = THEMES\.includes\(t\) \? t : 'auto'; try \{ localStorage\.setItem\('qp_theme', theme\); \} catch \{\} applyTheme\(theme\); \};/);
});
