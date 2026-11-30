// UX-02: the page gate checks colour contrast on a device set to dark mode too (it checked the light theme only), and
// the solid fills keep white text at 4.5:1 or more in both themes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);

test('the page gate runs the contrast rule in dark mode and fails on a new failure', () => {
  const run = fs.readFileSync('test/layout/run.mjs', 'utf8'), cmp = fs.readFileSync('test/layout/compare.mjs', 'utf8');
  assert.match(run, /emulateMedia\(\{ colorScheme: 'dark' \}\)[\s\S]*m\.axeDark = [\s\S]*runOnly: \['color-contrast'\][\s\S]*emulateMedia\(\{ colorScheme: 'light' \}\)/);
  assert.match(run, /transition: none !important/, 'colours are measured after transitions, not during');
  assert.match(cmp, /if \(n\.axeDark\)[\s\S]*fail\.axe\.push\(`\$\{at\} \(dark theme\)/);
});

test('solid fills and light-theme text colours meet 4.5:1', () => {
  const css = fs.readFileSync('public/theme.css', 'utf8');
  const tok = k => css.match(new RegExp(`--${k}: (#[0-9a-f]{6})`))[1];
  for (const k of ['gr-fill', 'rd-fill', 'ac-fill']) assert.ok(ratio(tok(k), '#ffffff') >= 4.5, `${k} with white text`);
  for (const k of ['gr', 'rd', 'mu']) assert.ok(ratio(tok(k), '#ffffff') >= 4.5 && ratio(tok(k), '#f4f6fb') >= 4.5, `light --${k} as text`);
  assert.doesNotMatch(css, /[^-]color: var\(--ink,/, 'no text colour from an undefined token with a black fallback');
});
