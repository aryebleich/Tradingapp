// UX-02 trust: Home says where the prices of an account's positions come from, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { priceInfo } from '../src/brokers.js';

test('a brokerage account is valued by the brokerage; paper by the first data source, or says it has none', () => {
  const b = priceInfo('alpaca');
  assert.equal(b.source, 'Alpaca'); assert.match(b.label, /brokerage/); assert.ok(Math.abs(b.at - Date.now()) < 5000);
  assert.equal(priceInfo('tradier').source, 'Tradier');
  const p = priceInfo('paper');
  assert.ok(typeof p.label === 'string' && p.label.length > 3);
  if (!p.source) assert.match(p.label, /no live source/);
});

test('Home shows the source and time under the positions, and the header calls only real money "Live"', () => {
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /class="mu small-print pos-src">Prices: /);
  assert.match(app, /real \? 'Live' : broker \? 'Test<span class="long"> money<\/span>' : 'Paper'/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /priceInfo: priceInfo\(a\)/);
});
