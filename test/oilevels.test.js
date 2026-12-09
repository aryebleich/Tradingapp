// O-07 / O-08: open-interest levels for one expiration: open interest by strike, the call and put
// walls, max pain, and the estimated dealer gamma by strike with the level where it flips sign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oiLevels, LEVELS_NOTE } from '../src/trading/optionsdesk.js';

const c = (type, strike, openInterest, gamma = 0.02) => ({ type, strike, openInterest, gamma });

test('walls, max pain and put/call ratio', () => {
  const L = oiLevels([c('call', 90, 100), c('call', 100, 500), c('call', 110, 2000), c('call', 120, 800), c('put', 80, 300), c('put', 90, 1500), c('put', 100, 700), c('put', 110, 50)], 104);
  assert.equal(L.enough, true);
  assert.equal(L.callWall, 110); // most call open interest at or above 104
  assert.equal(L.putWall, 90);  // most put open interest at or below 104
  assert.equal(L.maxPain, 100);
  assert.equal(L.totalOI, 5950); assert.equal(L.putCallOI, 0.75);
  assert.deepEqual(L.rows.map(r => r.strike), [80, 90, 100, 110, 120]);
  assert.equal(L.note, LEVELS_NOTE); assert.match(L.note, /estimate/);
});

test('estimated dealer gamma: calls add, puts subtract; the flip level', () => {
  const L = oiLevels([c('put', 90, 1000), c('put', 95, 1000), c('call', 105, 3000), c('call', 110, 1000)], 100);
  // per strike: gamma x OI x 100 x 100^2 x 1% = 0.02 x OI x 10,000
  assert.deepEqual(L.rows.map(r => r.gex), [-200000, -200000, 600000, 200000]);
  assert.equal(L.netGex, 400000); assert.equal(L.gexSign, 'positive'); assert.match(L.gexWords, /damp/);
  assert.equal(L.gammaFlip, 105);
  const N = oiLevels([c('put', 95, 5000), c('call', 105, 100)], 100);
  assert.equal(N.gexSign, 'negative'); assert.match(N.gexWords, /larger/);
});

test('no open interest: not enough, nothing invented', () => {
  assert.equal(oiLevels([c('call', 100, 0), c('put', 100, null)], 100).enough, false);
  assert.equal(oiLevels([], 100).enough, false);
});
