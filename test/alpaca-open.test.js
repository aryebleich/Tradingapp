// ACCT-02: the account-opening helper. The customer's details stay in the browser: no request to our server, no
// Social Security number, ID or password asked for, and the encryption key can't be read out of the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { answers, problem } = await import('../public/alpaca-open.js');
const src = fs.readFileSync('public/alpaca-open.js', 'utf8');
const ok = { givenName: 'Ann', familyName: 'Lee', email: 'ann@example.com', phone: '(415) 555-0100', dob: '1990-01-15', street: '1 Main St', city: 'Albany', state: 'NY', zip: '12207' };

test('nothing is sent anywhere, and nothing sensitive is asked for', () => {
  assert.doesNotMatch(src, /\bfetch\(|H\.api|XMLHttpRequest|sendBeacon|localStorage|sessionStorage/);
  assert.doesNotMatch(src, /\['(ssn|password|taxId|idNumber)'/i); assert.doesNotMatch(src, /type="password"/);
  assert.match(src, /generateKey\(\{ name: 'AES-GCM', length: 256 \}, false,/, 'the key is not extractable');
  assert.doesNotMatch(src, /\bAdmin\b|client secret|ALPACA_/);
  assert.match(fs.readFileSync('public/app.js', 'utf8'), /#logout'\)\.onclick = [^\n]*deleteDatabase\('bo-open'\)/, 'signing out deletes them');
});

test('the details are checked before Alpaca opens', () => {
  const at = new Date('2026-12-23T12:00:00Z');
  assert.equal(problem(ok, at), '');
  assert.match(problem({ ...ok, city: '' }, at), /City/); assert.match(problem({ ...ok, email: 'x' }, at), /email/); assert.match(problem({ ...ok, phone: '12' }, at), /phone/);
  assert.match(problem({ ...ok, street: 'P.O. Box 9' }, at), /PO box/);
  assert.match(problem({ ...ok, dob: '2008-12-24' }, at), /18/); assert.equal(problem({ ...ok, dob: '2008-12-23' }, at), '');
});

test('answers are ready to paste, in order, without the empty ones', () => {
  const a = answers(ok);
  assert.equal(a.find(x => x.k === 'dob').value, '01/15/1990'); assert.equal(a[0].value, 'Ann'); assert.ok(!a.some(x => x.k === 'unit')); assert.deepEqual(answers(null), []);
});
