// O-08C: the open-interest levels drawn on the price chart behind the "Options levels" toggle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { oiLevelLines, OI_LINE_NOTE } = await import('../public/chartai.js');

test('levels become labelled lines; a shared strike is drawn once with both names', () => {
  const lines = oiLevelLines({ enough: true, callWall: 120, putWall: 100, maxPain: 110, gammaFlip: 110 });
  assert.deepEqual(lines.map(l => [l.price, l.label]), [[120, 'Call wall'], [100, 'Put wall'], [110, 'Max pain · Gamma flip (est.)']]);
  assert.ok(lines.every(l => /^#[0-9a-f]{6}$/.test(l.color)));
});

test('nothing is drawn without enough open interest or without a level', () => {
  assert.deepEqual(oiLevelLines(null), []);
  assert.deepEqual(oiLevelLines({ enough: false, callWall: 120 }), []);
  assert.deepEqual(oiLevelLines({ enough: true, callWall: null, putWall: 0, maxPain: 'x', gammaFlip: undefined }), []);
  assert.match(OI_LINE_NOTE, /estimate/); assert.match(OI_LINE_NOTE, /not predictions/);
});

test('the chart has the toggle, fetches /optdesk/levels and draws dashed lines', () => {
  const src = fs.readFileSync(new URL('../public/chart.js', import.meta.url), 'utf8');
  assert.match(src, /oil: 'Options levels/);
  assert.match(src, /if \(ind\.oil\) drawOiLines/);
  assert.match(src, /\/optdesk\/levels\//);
  assert.match(src, /function drawOiLines[\s\S]{0,200}setLineDash\(\[6, 4\]\)/);
});
