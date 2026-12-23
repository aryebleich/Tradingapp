// ASSIST-01: Brightolio Assist. The script for Alpaca's pages can't press, tick, submit, send or read out; every
// word is explained; questions lose personal numbers; typing in the app is a separate switch, off by default.
// (What the script does on a page is tested in a real browser: test/e2e/run.mjs, "Assist on a stand-in for Alpaca".)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';
import { STEPS, TERMS, LABELS, JUMPS, valuesOf, forStep, lookUp, scrub } from '../public/assist-core.js';
import { saveSettings } from '../src/alpaca/signup.js';
import { run } from '../src/core/db.js';

let srv, m; const code = f => fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
before(async () => { srv = await serve(); await srv.client().signup('as-first@example.com'); m = srv.client(); await m.signup('as@example.com'); });
after(() => srv.close());

test('the page script can only look and type', () => {
  const s = code('public/assist-page.js');
  assert.doesNotMatch(s, /\.click\(|\.submit\(|requestSubmit|\.checked|MouseEvent|PointerEvent|KeyboardEvent|\.focus\(/, 'presses and ticks nothing');
  assert.doesNotMatch(s, /fetch|XMLHttpRequest|WebSocket|sendBeacon|import|postMessage|localStorage|sessionStorage|cookie|window\.[a-z]\w* ?=(?!=)|innerHTML/, 'sends and leaves nothing');
  assert.match(s, /location\.hostname !== 'app\.alpaca\.markets'/); assert.match(s, /window\.top !== window/);
  assert.equal((s.match(/e\.value\b/g) || []).length, 1, 'a value is looked at once, only to see that a field is empty');
  assert.equal(typeof (0, eval)(fs.readFileSync('public/assist-page.js', 'utf8')), 'function', 'one function, called by the app');
});

test('only listed details can be handed over', () => {
  const v = valuesOf({ givenName: 'Ann', dob: '1990-01-15', job: 'Nurse', ssn: '123456789', password: 'x', q: { job: 'Employed', income: '$50k to $100k', ssn: '1' } }, 500);
  assert.deepEqual(Object.keys(v).sort(), ['amount', 'dob', 'employment', 'givenName', 'income', 'jobTitle']); assert.equal(v.jobTitle, 'Nurse'); assert.equal(v.employment, 'Employed');
  assert.equal(forStep('basic', v).find(x => x.k === 'dob').value, '01/15/1990'); assert.deepEqual(valuesOf(null), {}); assert.deepEqual(forStep('nope', v), []);
  for (const s of STEPS) { for (const k of s.mine) assert.ok(LABELS[k], k); for (const t of s.terms) assert.ok(TERMS[t], t); }
  assert.ok(JUMPS.every(j => j.route || j.url.startsWith('https://app.alpaca.markets/')));
  assert.doesNotMatch(JSON.stringify([STEPS, TERMS]) + code('public/assist.js'), /\bAdmin\b|unknown client|client secret/);
});

test('words are explained from the list, whole words only', () => {
  assert.equal(lookUp('what does liquid assets mean?').term, 'liquid assets'); assert.equal(lookUp('Why do they want my social security number').term, 'SSN'); assert.equal(lookUp('is a paper account real').term, 'practice account');
  assert.equal(lookUp('how do I get rich each day'), null); assert.equal(lookUp(''), null);
});

test('questions lose personal numbers; without AI the answer says so plainly', async () => {
  assert.equal(scrub('my ssn is 123-45-6789 and a@b.co'), 'my ssn is [number] and [email]'); assert.equal(scrub('is $500 ok'), 'is $500 ok');
  assert.equal((await m('/open-assistant/explain', { q: 'net worth' })).status, 404, 'off by default');
  await saveSettings({ assistant: true });
  assert.equal((await m('/open-assistant/explain', { q: 'what is net worth' })).body.term, 'net worth');
  const r = (await m('/open-assistant/explain', { q: 'zebra stripes' })).body; assert.match(r.text, /support/); assert.ok(!r.ai);
  assert.equal((await m('/open-assistant/explain', { q: ' ' })).status, 400);
});

test('typing in the app is its own switch', async () => {
  assert.equal((await m('/open-assistant')).body.fill, false); await saveSettings({ assistFill: true }); assert.equal((await m('/open-assistant')).body.fill, true);
  await saveSettings({ assistFill: false }); await run("UPDATE users SET role = 'admin' WHERE email = 'as@example.com'"); (await import('../src/core/auth.js')).AUTH_CACHE?.clear?.();
  assert.equal((await m('/open-assistant')).body.fill, true, 'admins can try it'); await saveSettings({ assistant: false });
});
