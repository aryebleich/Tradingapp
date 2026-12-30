// C-09 (docs/PRO_SPEC.md): the indicator library.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INDICATORS, byId } from '../public/indicators.js';
import { NOTES, TOP } from '../public/indicator-notes.js';
import * as K from '../public/chart-core.js';

test('C-09: over 100 indicators, each with one plain sentence that promises nothing', () => {
  assert.ok(INDICATORS.length >= 100); assert.deepEqual(Object.keys(NOTES).sort(), INDICATORS.map(x => x.id).sort());
  for (const [id, n] of Object.entries(NOTES)) { assert.ok(n.length > 15 && n.length < 150 && n.endsWith('.'), id); assert.doesNotMatch(n, /will (rise|fall|go)|guarantee|buy now|best time|profit/i, id); }
  assert.ok(TOP.length >= 15 && TOP.every(byId)); assert.equal(new Set(TOP).size, TOP.length);
});
test('C-09: an indicator can be kept to some kinds of bars, and favorites are cleaned', () => {
  const s = K.cleanStudy({ id: 'rsi', on: 'dmx' }); assert.equal(s.on, 'md');
  assert.equal(K.shown(s, '5Min'), true); assert.equal(K.shown(s, '1Hour'), false); assert.equal(K.shown(s, '1Day'), true); assert.equal(K.shown(s, '1Week'), false); assert.equal(K.shown({ ...s, hide: true }, '1Day'), false);
  assert.equal(K.cleanStudy({ id: 'rsi', on: 'mhdw' }).on, undefined); assert.equal(K.cleanStudy({ id: 'rsi', on: 'zz' }).on, undefined); assert.equal(K.shown(K.cleanStudy({ id: 'rsi' }), '1Month'), true);
  assert.deepEqual(K.cleanCharts({ fav: ['rsi', 'rsi', 'nope', 4, 'bb', '__proto__'] }).fav, ['rsi', 'bb']); assert.equal(K.cleanCharts({}).fav, undefined);
});
test('C-09: every indicator offers alerts that the server accepts, on every line that matters', () => {
  for (const d of INDICATORS) for (const c of K.alertChoices(K.cleanStudy({ id: d.id }))) { const x = K.cleanCond(c.cond); assert.ok(K.condText(x).length > 10, d.id); }
  const kc = K.alertChoices(K.cleanStudy({ id: 'keltner' })); assert.equal(kc.length, 6); assert.match(kc[5].label, /“Lower” line below|below/);
  assert.match(K.condText(kc[4].cond), /the Lower line of/); assert.ok(K.alertChoices(K.cleanStudy({ id: 'stoch' })).some(x => /“%K” crosses above “%D”/.test(x.label)));
  assert.equal(K.alertChoices(K.cleanStudy({ id: 'atr' })).length, 0, 'the average true range never crosses zero');
});
