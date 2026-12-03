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
  assert.match(app, /OD\.priceLine\(src\.priceInfo\)/); assert.match(fs.readFileSync('public/pages/trading.js', 'utf8'), /OD\.priceLine\(ac\?\.priceInfo\)/);
  assert.match(app, /real \? 'Live' : broker \? 'Test<span class="long"> money<\/span>' : 'Paper'/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /priceInfo: priceInfo\(a\)/);
});

test('the order review shows the costs, fees and the price with its source and time before "Place order"', async () => {
  const OD = await import('../public/pages/orderdesk.js');
  const h = OD.reviewCosts({ price: 101.5, source: 'Alpaca IEX', at: Date.UTC(2026, 11, 3, 15), costs: { value: 1015, commission: 0, regulatory: 0.03, total: 1015.4, halfSpread: 0.2, slippage: 0.2 } }, 'sell');
  for (const s of ['Costs and fees', 'Commission', 'SEC + FINRA fees', 'Estimated total cost', 'Alpaca IEX', 'as of', 'fill price can differ']) assert.ok(h.includes(s), s);
  assert.match(OD.reviewCosts(null, 'buy'), /could not be estimated/);
  assert.ok(!OD.reviewCosts({ price: 1, source: '<img src=x onerror=1>', costs: { value: 1, total: 1 } }, 'buy').includes('<img'), 'the source is escaped');
  const app = fs.readFileSync('public/app.js', 'utf8'), tr = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.doesNotMatch(app, /Place this order\?/, 'the dashboard ticket uses the review dialog, not the browser confirm');
  assert.match(app, /html: OD\.reviewCosts\(/); assert.match(tr, /OD\.reviewCosts\(st\.desk, st\.side\)/);
});

test('the price line names the source, its freshness and the time, escaped', async () => {
  const OD = await import('../public/pages/orderdesk.js');
  const h = OD.priceLine({ source: 'Alpaca', label: 'Valued by your brokerage', at: Date.now() });
  assert.match(h, /Prices: Alpaca · Valued by your brokerage · as of /);
  assert.equal(OD.priceLine(null), '');
  assert.ok(!OD.priceLine({ source: '<b>', label: 'x' }).includes('<b>'));
});
