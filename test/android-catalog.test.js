// MOBILE-28: every page in the website's menu is in the Android app's "Everything on Brightolio" catalog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('public/app.js', 'utf8');
// A top-level literal (const NAME = [...] or {...}) of public/app.js, read as data.
const literal = name => {
  const i = src.indexOf(`const ${name} = `); assert.ok(i >= 0, `public/app.js has ${name}`);
  const j = src.indexOf('=', i) + 1; let d = 0, k = j;
  for (; k < src.length; k++) { const c = src[k]; if ('[{'.includes(c)) d++; else if (']}'.includes(c) && !--d) break; }
  return Function(`return (${src.slice(j, k + 1)})`)();
};

test('the Android catalog lists every page of the website menu, with the same names', () => {
  const kt = fs.readFileSync('android/app/src/main/java/com/brightolio/app/CatalogScreen.kt', 'utf8');
  const inApp = new Map([...kt.matchAll(/P\("([a-z0-9-]+)", "((?:[^"\\]|\\.)*)"\)/g)].map(m => [m[1], m[2].replace(/\\(.)/g, '$1')]));
  const CORE = literal('CORE'), NAV = literal('NAV'), HUBS = literal('HUBS');
  const pages = [...CORE, ...NAV.flatMap(([, items]) => items.flatMap(([k, t]) => (HUBS[k] ? HUBS[k][1] : [[k, t]])))];
  assert.ok(pages.length > 50);
  const missing = pages.filter(([k]) => !inApp.has(k)).map(([k]) => k);
  assert.deepEqual(missing, [], `add these website pages to Catalog.GROUPS in CatalogScreen.kt: ${missing.join(', ')}`);
  for (const [k, t] of pages) assert.equal(inApp.get(k), t, `the app names ${k} the way the website's menu does`);
});
