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
  const pages = [CORE, ...NAV.map(([, items]) => items)].flatMap(items => items.flatMap(([k, t]) => (HUBS[k] ? HUBS[k][1] : [[k, t]])));
  assert.ok(pages.length > 50);
  const missing = pages.filter(([k]) => !inApp.has(k)).map(([k]) => k);
  assert.deepEqual(missing, [], `add these website pages to Catalog.GROUPS in CatalogScreen.kt: ${missing.join(', ')}`);
  for (const [k, t] of pages) assert.equal(inApp.get(k), t, `the app names ${k} the way the website's menu does`);
});

// MOBILE-30: the app's dictionary (Glossary.kt) has every term of the website's (public/pages/glossary.js), word for word.
test('the Android dictionary has every term the website explains', () => {
  const js = fs.readFileSync('public/pages/glossary.js', 'utf8');
  const i = js.indexOf('export const TERMS'), j = js.indexOf('{', i); let d = 0, k = j;
  for (; k < js.length; k++) { if (js[k] === '{') d++; else if (js[k] === '}' && !--d) break; }
  const TERMS = Function(`return (${js.slice(j, k + 1)})`)();
  const kt = fs.readFileSync('android/app/src/main/java/com/brightolio/app/Glossary.kt', 'utf8');
  const inApp = new Map([...kt.matchAll(/^\s*"((?:[^"\\]|\\.)*)" to "((?:[^"\\]|\\.)*)",$/gm)].map(m => [m[1].replace(/\\(.)/g, '$1'), m[2].replace(/\\(.)/g, '$1')]));
  assert.ok(Object.keys(TERMS).length > 50);
  for (const [t, def] of Object.entries(TERMS)) assert.equal(inApp.get(t), def, `Glossary.kt: "${t}" as the website words it`);
});

// MOBILE-37: the app's Admin (AdminScreen.kt) lists every page of the website's Admin and "My business" menus.
test('the Android Admin lists every page of the website Admin menu', () => {
  const kt = fs.readFileSync('android/app/src/main/java/com/brightolio/app/AdminScreen.kt', 'utf8');
  const inApp = new Set([...kt.matchAll(/Page\("([a-z0-9-]+)", "/g)].map(m => m[1]));
  const pages = [...literal('ADMIN_GROUPS').flatMap(([, items]) => items), ...literal('BIZ_NAV')[1]].map(([k]) => k);
  assert.ok(pages.length > 30);
  const missing = pages.filter(k => !inApp.has(k));
  assert.deepEqual(missing, [], `add these Admin pages to Admin.GROUPS in AdminScreen.kt: ${missing.join(', ')}`);
});

test('the Android How to earn screen has the website wording, word for word', async () => {
  const { WAYS } = await import('../public/pages/earn.js');
  const kt = fs.readFileSync(new URL('../android/app/src/main/java/com/brightolio/app/EarnScreen.kt', import.meta.url), 'utf8');
  const has = s => kt.includes(JSON.stringify(s));
  for (const w of WAYS) {
    for (const s of [w.id, w.title, w.how, w.risk]) assert.ok(has(s), `EarnScreen.kt is missing: ${s}`);
    for (const [r, t] of w.try) assert.ok(kt.includes(`${JSON.stringify(r)} to ${JSON.stringify(t)}`), `EarnScreen.kt is missing the link ${r}`);
  }
  assert.equal((kt.match(/^\s+Way\("/gm) || []).length, WAYS.length, 'the app lists the same number of ways');
  const web = fs.readFileSync(new URL('../public/pages/earn.js', import.meta.url), 'utf8').replace(/\\'/g, "'");
  for (const m of [...kt.matchAll(/^\s+"([^"]+)",$/gm), ...kt.matchAll(/const val (?:INTRO|FINE) = "([^"]+)"/g)]) assert.ok(web.includes(m[1]), `the website no longer says: ${m[1]}`);
});
