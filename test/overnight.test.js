// TREND-04: the overnight label per symbol (broker data or "check with your broker").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overnightInfo } from '../src/market/overnight.js';
import { overnightLabel, overnightHtml, SESSION_NOTES } from '../public/market-calendar.js';

test('overnightInfo reads the broker attributes', () => {
  assert.equal(overnightInfo({ symbol: 'AAPL', class: 'us_equity', tradable: true, attributes: ['overnight_tradable'] }).overnight, true);
  assert.equal(overnightInfo({ symbol: 'AMZN', class: 'us_equity', tradable: true, attributes: [] }).overnight, false);
  assert.equal(overnightInfo({ symbol: 'X', class: 'us_equity', tradable: false, attributes: ['overnight_tradable'] }).overnight, false);
  assert.equal(overnightInfo({ symbol: 'Y', class: 'us_equity' }).source, 'unknown');
  assert.equal(overnightInfo(null, 'zz').symbol, 'ZZ');
  assert.equal(overnightInfo({ symbol: 'BTC/USD', class: 'crypto' }).source, 'not-a-stock');
  assert.equal(overnightInfo({ symbol: 'G', attributes: ['overnight_tradable', 'overnight_halted'] }).halted, true);
});

test('labels for an overnight, a non-overnight, a paused and an unknown symbol', () => {
  assert.match(overnightLabel({ overnight: true }).text, /Trades overnight/);
  assert.match(overnightLabel({ overnight: false }).text, /Not offered overnight/);
  assert.match(overnightLabel({ overnight: true, halted: true }).text, /paused/);
  assert.match(overnightLabel({ overnight: null, source: 'unknown' }).text, /check with your broker/);
  assert.equal(overnightLabel(null), null);
  assert.equal(overnightHtml({ source: 'not-a-stock' }), '');
  assert.match(overnightHtml({ overnight: true }), /class="pill ok ovnpill"/);
  assert.match(SESSION_NOTES.overnight, /2026-12-06/);
});
