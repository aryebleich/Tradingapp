// UX-01: the "how to earn" path (#/earn). Each way says what can go wrong and links to a real page to try it;
// nothing promises a return or quotes a return figure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { WAYS } = await import('../public/pages/earn.js');
const R = await import('../scripts/registry.mjs');

test('every way has its risk and links to pages that exist', () => {
  const routes = R.appRoutes();
  assert.ok(WAYS.length >= 5);
  for (const w of WAYS) { assert.ok(w.risk.length > 20, w.id); assert.ok(w.try.length, w.id); for (const [r] of w.try) assert.ok(routes.has(r), `${w.id}: #/${r}`); }
});

test('no promised returns, no return figures; paper first; in the Account menu (NAV-01)', () => {
  const s = fs.readFileSync('public/pages/earn.js', 'utf8');
  assert.doesNotMatch(s, /\d+(\.\d+)?\s?%|guarantee[ds]? (a )?return|will earn|you('ll| will) make/i, 'no percentages or promises');
  assert.match(s, /nothing here promises a return/i); assert.match(s, /practice account/);
  assert.match(fs.readFileSync('public/app.js', 'utf8'), /\['learn', 'Learning center'\], \['earn', 'How to earn'\]/);
});
