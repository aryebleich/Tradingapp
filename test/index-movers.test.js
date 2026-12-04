// MOVE-01: why the market moved: the large companies whose market value changed most today, with their news,
// from public facts (shares from SEC filings × price), not licensed index weights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const M = await import('../src/market/index-movers.js');

test('drivers: ranked by change in market value, not by percent', () => {
  const d = M.drivers([
    { symbol: 'AAPL', changePct: 2, price: 200, shares: 15e9 },   // +$58.8B
    { symbol: 'SMOL', changePct: 20, price: 10, shares: 1e8 },    // +$0.17B: a big percent, a small company
    { symbol: 'MSFT', changePct: -1, price: 400, shares: 7.4e9 },  // -$29.9B
    { symbol: 'NOPX', changePct: null, price: 10, shares: 1e9 },
  ]);
  assert.deepEqual(d.ranked.map(x => x.symbol), ['AAPL', 'MSFT', 'SMOL']);
  assert.equal(d.counted, 3, 'a company without a move today is left out');
  assert.ok(Math.abs(d.ranked[0].valueChange - 58.8e9) < 0.1e9);
  assert.equal(Math.round(d.ranked.reduce((a, x) => a + x.share, 0)), 100);
});

test('whyMoved: the index move, the leaders, their news, and "not known" without a headline', async () => {
  const deps = {
    snapshots: async () => ({ SPY: { price: 500, changePct: 0.8 }, QQQ: { price: 400, changePct: 1.2 }, AAPL: { price: 200, changePct: 2 }, MSFT: { price: 400, changePct: 1 } }),
    companies: async () => ({ AAPL: { name: 'Apple', shares: 15e9 }, MSFT: { name: 'Microsoft', shares: 7.4e9 } }),
    news: async () => [{ symbols: ['AAPL'], headline: 'Apple shows a new phone', source: 'Benzinga', url: 'https://example.com/a' }],
  };
  const w = await M.whyMoved(deps, ['AAPL', 'MSFT']);
  assert.match(w.headline, /^The S&P 500 is up 0\.80%, led by AAPL \(\+2\.00%\), MSFT \(\+1\.00%\)$/);
  assert.match(w.lines[0].text, /^Apple gained 2\.00%, about \+\$58\.8B of market value .*In the news: "Apple shows a new phone"$/);
  assert.match(w.lines[1].text, /no headline about it was found, so the reason isn't known/i);
  assert.match(w.note, /index weights are licensed/); assert.match(w.note, /not advice/i);
  assert.equal(w.nasdaq, 1.2);
});

test('the route and the #/markets card are wired', () => {
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.get\('\/market\/why', U,/);
  const t = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(t, /H\.api\('\/market\/why'\)/); assert.match(t, /<h2>Why the market moved today<\/h2>/);
  assert.match(fs.readFileSync('public/app.js', 'utf8'), /^registerTrading\(routes, \{ paid: \(\) => isPaid\(ME\), safeUrl, evidenceHtml,/m, 'the trade pages get safeUrl and the evidence line');
});

test('without company data it says so, instead of "0 companies"', async () => {
  const w = await M.whyMoved({ snapshots: async () => ({ SPY: { price: 500, changePct: -0.5 } }), companies: async () => ({}), news: async () => [] }, ['AAPL']);
  assert.equal(w.lines.length, 0); assert.doesNotMatch(w.summary, /Among the 0/); assert.match(w.summary, /not available right now/);
  assert.equal(w.headline, 'The S&P 500 is down 0.50%');
});
