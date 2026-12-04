// UX-02 trust: Home says where the prices of an account's positions come from, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { priceInfo } from '../src/trading/brokers.js';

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
  assert.match(app, /real \? 'Live' : broker \? 'Test<span class="long"> money<\/span>' : 'Paper'\)/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /priceInfo: priceInfo\(a, true, /);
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

test('Max: buying power less 0.5% when buying (margin said out loud), everything you can sell when selling', async () => {
  const OD = await import('../public/pages/orderdesk.js');
  assert.equal(OD.maxDollars({ side: 'buy', cash: 10000 }).value, 9950);
  assert.equal(OD.maxDollars({ side: 'buy', cash: 1234.567 }).value, 1228.39);
  assert.match(OD.maxDollars({ side: 'buy', cash: 100 }).note, /buying power/);
  assert.equal(OD.maxDollars({ side: 'buy', cash: 100 }).margin, false);
  const m = OD.maxDollars({ side: 'buy', cash: 1000, buyingPower: 4000 });
  assert.equal(m.value, 3980); assert.equal(m.margin, true); assert.match(m.note, /margin.*interest/);
  assert.equal(OD.maxDollars({ side: 'buy', cash: 5000, buyingPower: 0 }).value, 0);
  assert.equal(OD.maxDollars({ side: 'buy', cash: 0 }).value, 0);
  assert.equal(OD.maxDollars({ side: 'buy' }).value, 0);
  assert.equal(OD.maxDollars({ side: 'sell', hold: { qty: 3, available: 2 }, price: 100.005 }).value, 200.01);
  assert.equal(OD.maxDollars({ side: 'sell', hold: { qty: 0 }, price: 10 }).value, 0);
  const h = OD.amountField();
  assert.match(h, /name="notional"/); assert.match(h, /data-max/); assert.match(h, /aria-label="Max: /);
  const app = fs.readFileSync('public/app.js', 'utf8'), tr = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(app, /OD\.amountField\(/); assert.match(app, /OD\.wireMax\(t,/); assert.match(tr, /OD\.amountField\(/); assert.match(tr, /OD\.wireMax\(box,/);
});

test('Trade page: quick amounts and the Trade tools card', async () => {
  const OD = await import('../public/pages/orderdesk.js');
  const c = OD.fracChips();
  for (const f of ['0.25', '0.5', '0.75']) assert.match(c, new RegExp(`data-frac="${f}"`));
  const t = OD.toolsCard('BRK.B<x>');
  for (const h of ['#/active', '#/chart?symbol=', '#/options?symbol=', '#/short', '#/tradetools', '#/schedule', '#/signals']) assert.ok(t.includes(`href="${h}`), h);
  assert.doesNotMatch(t, /<x>/); // the symbol is escaped
});

test('a practice fill keeps where its price came from (Orders "Price source")', async () => {
  const { serve } = await import('./client.js');
  const s = await serve();
  try {
    const u = s.client(); await u.signup('fillsource@example.com');
    const o = await u('/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1 });
    assert.equal(o.status, 200, JSON.stringify(o.body));
    const list = (await u('/orders?account=paper')).body;
    const f = list.find(x => x.symbol === 'AAPL' && x.status === 'filled');
    assert.ok(f, JSON.stringify(list));
    assert.ok(typeof f.priceSource === 'string' && f.priceSource.length > 2, JSON.stringify(f));
  } finally { await s.close(); }
});

test('the practice account labels what really priced its holdings, never a sample as live', async () => {
  const B = await import('../src/trading/brokers.js');
  const p = await B.lastPrice('ZZTEST').catch(() => null);
  if (p == null) return; // no sample prices allowed in this environment
  if (/^Sample/.test(B.priceSourceOf('ZZTEST'))) {
    const i = B.priceInfo('paper', true, ['ZZTEST']);
    assert.match(i.label, /Sample prices/); assert.doesNotMatch(i.label, /Real-time|Delayed/);
  } else assert.ok(B.priceInfo('paper', true, ['ZZTEST']).source);
  assert.equal(B.priceInfo('paper', true, []).at > 0, true);
});

test('Home and both Trade tickets carry the trade tools strip and Max (shares too); the side panel stays flat', async () => {
  const OD = await import('../public/pages/orderdesk.js');
  const s = OD.toolsStrip('AAPL');
  for (const h of ['#/active', '#/chart?symbol=AAPL', '#/options?symbol=AAPL', '#/tradetools', '#/schedule']) assert.ok(s.includes(`href="${h}"`), h);
  assert.match(s, /data-base="#\/chart\?symbol="/);
  assert.match(OD.qtyField(), /name="qty"[^>]*>.*data-max/);
  assert.equal(OD.maxShares(995, 100), 9); assert.equal(OD.maxShares(995, 100, { fractional: true }), 9.95);
  assert.equal(OD.maxShares(500, 0), 0); assert.equal(OD.maxShares(0, 1, { side: 'sell', hold: { qty: 3, available: 2 } }), 2);
  const app = fs.readFileSync('public/app.js', 'utf8'), tr = fs.readFileSync('public/pages/trading.js', 'utf8'), sp = fs.readFileSync('public/pages/simple.js', 'utf8');
  assert.ok(app.includes("ticketHtml(a, 'SPY', { tools: true })"));
  assert.ok(sp.includes('H.ticketHtml(a, symbol, { tools: true })'));
  assert.match(tr, /OD\.toolsStrip\(symbol\)/); assert.match(tr, /OD\.qtyField\(/); assert.match(tr, /OD\.maxShares\(/);
  assert.ok(!app.includes('class="navhead"'), 'the side panel is the plain list again (owner request)');
});
