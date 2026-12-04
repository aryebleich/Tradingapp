// UX-02: one design system. The tokens live in src/core/design-tokens.js only; theme.css (app) and site.css
// (public pages) carry the generated copy; no other stylesheet defines a colour token again; text
// colours reach WCAG AA in both themes; and the home page uses the tokens instead of one-off values.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COLORS, SITE, CONTRAST, COLOR_NAMES, contrast, tokensCss } from '../src/core/design-tokens.js';
import { TARGETS, render } from '../scripts/tokens.mjs';

test('theme.css and site.css carry the current generated tokens (run npm run tokens after an edit)', () => {
  for (const [file, kind] of TARGETS) {
    assert.equal(render(file, kind), fs.readFileSync(file, 'utf8'), `${file} is out of date`);
    assert.equal(fs.readFileSync(file, 'utf8').split('/* tokens:start').length, 2, `${file}: one token block`);
  }
  assert.match(tokensCss('app'), /:root\[data-theme="dark"\]/); assert.match(tokensCss('site'), /prefers-color-scheme: dark/);
});

test('no other stylesheet defines a colour token again', () => {
  const strip = s => s.replace(/\/\* tokens:start[\s\S]*?\/\* tokens:end \*\//, '');
  for (const f of ['public/styles.css', 'public/layout.css', 'public/theme.css', 'public/site.css']) {
    const css = strip(fs.readFileSync(f, 'utf8'));
    for (const n of COLOR_NAMES) assert.doesNotMatch(css, new RegExp(`--${n}\\s*:`), `${f} redefines --${n}`);
    for (const n of ['s1', 't-xs', 'focus', 'r', 'r-sm']) assert.doesNotMatch(css, new RegExp(`--${n}\\s*:`), `${f} redefines --${n}`);
  }
});

test('text colours reach WCAG AA (4.5:1) on their surfaces, in light and dark, app and public pages', () => {
  for (const theme of ['light', 'dark']) for (const site of [false, true]) {
    const c = { ...COLORS[theme], ...(site ? SITE[theme] : {}) };
    for (const [fg, bg] of CONTRAST) assert.ok(contrast(c[fg], c[bg]) >= 4.5, `${theme}${site ? ' site' : ''}: --${fg} on --${bg} is ${contrast(c[fg], c[bg]).toFixed(2)}:1`);
  }
  // White button text on both ends of the gradient.
  for (const end of ['#1d4ed8', '#0e7490']) assert.ok(contrast('#ffffff', end) >= 4.5, end);
});
