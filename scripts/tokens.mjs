#!/usr/bin/env node
// Writes the design tokens (src/core/design-tokens.js) into public/theme.css and public/site.css between
// the tokens:start and tokens:end markers. `node scripts/tokens.mjs --check` exits 1 when a copy is out
// of date (the test runs the same check).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokensCss } from '../src/core/design-tokens.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TARGETS = [['public/theme.css', 'app'], ['public/site.css', 'site']];
const RE = /\/\* tokens:start[\s\S]*?\/\* tokens:end \*\//;

export function render(file, kind) {
  const s = fs.readFileSync(path.join(root, file), 'utf8');
  if (!RE.test(s)) throw new Error(`${file}: no tokens:start / tokens:end markers`);
  return s.replace(RE, () => tokensCss(kind));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [file, kind] of TARGETS) {
    const next = render(file, kind), cur = fs.readFileSync(path.join(root, file), 'utf8');
    if (next === cur) continue;
    if (check) { console.error(`${file}: tokens are out of date; run npm run tokens`); stale++; } else { fs.writeFileSync(path.join(root, file), next); console.log(`${file}: tokens written`); }
  }
  process.exit(stale ? 1 : 0);
}
