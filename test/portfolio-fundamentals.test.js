// VAL-02: the portfolio's fundamentals next to the market: a value-weighted P/E through earnings yield (losses
// counted apart), growth, margin, the sector mix, and how much of the portfolio the figures cover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const PF = await import('../src/market/portfolio-fundamentals.js');

test('weighted P/E goes through earnings yield, and losses are counted apart', () => {
  const w = PF.weighted([{ weight: 50, pe: 10, epsGrowth: 10 }, { weight: 50, pe: 40, epsGrowth: 30 }, { weight: 0.0001, pe: -5 }]);
  assert.equal(w.pe, 16, '1 / (0.5/10 + 0.5/40), not the plain average 25');
  assert.equal(w.epsGrowth, 20);
  assert.equal(PF.weighted([]).pe, null);
});

test('portfolio vs market, the sector mix and coverage', () => {
  const rows = [
    { symbol: 'AAPL', marketCap: 3000, pe: 30, epsGrowth: 10, revenueGrowth: 5, netMargin: 25 },
    { symbol: 'XOM', marketCap: 500, pe: 12, epsGrowth: -5, revenueGrowth: -2, netMargin: 10 },
    { symbol: 'LOSS', marketCap: 100, pe: -20, epsGrowth: null, revenueGrowth: 40, netMargin: -15 },
  ];
  const sec = s => ({ AAPL: 'Technology', XOM: 'Energy', LOSS: 'Health care', TINY: 'Other' })[s];
  const f = PF.portfolioFundamentals([{ symbol: 'AAPL', value: 600 }, { symbol: 'LOSS', value: 300 }, { symbol: 'TINY', value: 100 }, { symbol: 'XOM', value: -50 }], rows, sec);
  assert.equal(f.coverage, 90); assert.deepEqual(f.notCovered, ['TINY']);
  assert.equal(f.mine.pe, 30, 'only the profitable holding sets the P/E'); assert.equal(f.mine.lossShare, 33.3);
  assert.ok(f.market.pe > 0 && f.market.pe < 30);
  assert.equal(f.mix.find(x => x.sector === 'Technology').mine, 60);
  assert.ok(f.lines.some(l => /lost money/.test(l)));
  for (const l of f.lines) assert.doesNotMatch(l, /\b(buy|sell|should)\b/i, 'information, not advice');
});

test('the route and the card on Portfolio & risk', () => {
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.get\('\/portfolio\/fundamentals', U,/);
  assert.match(fs.readFileSync('public/pages/riskpages.js', 'utf8'), /<h2>Your holdings as businesses<\/h2>/);
});
