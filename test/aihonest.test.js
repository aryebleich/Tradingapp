// AIP-01 (docs/research/ai-picks-review.md): every AI picks page shows the not-advice line, a record with the
// losses counted (never a win rate alone) and a short methodology note, above the picks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const A = await import('../public/aihonest.js');

test('the record line always counts the losses, and says so before there is any record', () => {
  const s = A.recordLine({ count: 12, unit: 'day', hitRate: 55, losses: 16, lossUnit: 'pick', avg: 0.12, worst: -2.4 });
  assert.match(s, /^Record so far: 12 days · 55% of picks gained · 16 losing picks · average \+0\.12% · worst day -2\.40%\. Includes every loss\.$/);
  assert.match(A.recordLine({ count: 1, unit: 'week', losses: 1, avg: -1, worst: -1 }), /1 week · 1 losing week · average -1\.00%/);
  assert.match(A.recordLine({ count: 0, unit: 'week' }), /No completed weeks yet\. Every week, losses included/);
  assert.match(A.recordLine(null), /No completed days yet/);
});

test('the block: the note, the record and the method, escaped, as a note landmark', () => {
  const h = A.honestyHtml({ note: 'Not advice <b>', method: 'Rules & more', record: { count: 0, unit: 'day' } });
  assert.match(h, /role="note"/); assert.match(h, /Not advice &lt;b&gt;/); assert.match(h, /Rules &amp; more/); assert.match(h, /How this list is made/);
});

test('fund record from the weekly values: losing weeks counted, worst week shown', async () => {
  const F = await import('../src/ai/aifunds.js');
  const r = F.fundRecord([{ nav: 102 }, { nav: 99.96 }, { nav: 101 }]);
  assert.equal(r.count, 3); assert.equal(r.losses, 1); assert.equal(r.worst, -2);
  assert.deepEqual(F.fundRecord([]), { count: 0, unit: 'week' });
  assert.match(F.NOT_ADVICE, /not investment advice\. They can and do lose money/);
  assert.match(F.METHOD, /the rules, not the AI, choose the trades/);
});

test('both pages put the block first, and both answers carry the note and the method', async () => {
  const N = await import('../src/market/newspicks.js');
  assert.match(N.METHOD, /fixed list of 30 large US stocks/); assert.equal(N.UNIVERSE.length, 30, 'the method names the list size');
  assert.match(fs.readFileSync('src/market/newspicks.js', 'utf8'), /note: NOT_ADVICE, method: METHOD \}\);/);
  assert.match(fs.readFileSync('src/ai/aifunds.js', 'utf8'), /note: NOT_ADVICE, method: METHOD \}\);/);
  assert.match(fs.readFileSync('public/pages/growth.js', 'utf8'), /out\.innerHTML = AIH\.honestyHtml\(\{ note: d\.note, method: d\.method, record:/);
  assert.match(fs.readFileSync('public/pages/invest.js', 'utf8'), /\+ AIH\.honestyHtml\(\{ note: d\.note, method: d\.method, how: 'How the portfolios are built', record:[^\n]*\n {2}\+ `<div class="card"><h2>Fees and risks<\/h2>/);
});
