// PNL-02: the Home AI box explains each holding's move today: its own news when the stock moved on its own,
// or the market or its sector when that was most of the move; never a reason that isn't in the data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { attribute, holdingLines } = await import('../src/wealth/pnlwhy.js');
const snap = (price, pct) => ({ price, changePct: pct, prevDailyBar: { c: price / (1 + pct / 100) } });
const a = attribute({
  positions: [{ symbol: 'AAPL', qty: 10, price: 101, value: 1010 }, { symbol: 'XOM', qty: 10, price: 110, value: 1100 }, { symbol: 'NVDA', qty: 5, price: 90, value: 450 }, { symbol: 'KO', qty: 10, price: 66, value: 660 }],
  snaps: { SPY: snap(500, 1), AAPL: snap(101, 1), XOM: snap(110, 10), XLE: snap(90, 9), NVDA: snap(90, -10), KO: snap(66, 5) },
  sectorOf: s => ({ XOM: 'Energy' })[s] || 'Other',
});

test('each holding: the market, its sector, or its own news, and "not known" when there is none', () => {
  const lines = holdingLines(a, { NVDA: [{ headline: 'Chip export rules tightened', source: 'Benzinga', url: 'https://example.com/n' }] });
  const by = Object.fromEntries(lines.map(l => [l.symbol, l]));
  assert.equal(by.AAPL.kind, 'market'); assert.match(by.AAPL.text, /mostly with the market \(S&P 500 \+1\.00%/);
  assert.equal(by.XOM.kind, 'sector'); assert.match(by.XOM.text, /mostly with Energy stocks/);
  assert.equal(by.NVDA.kind, 'news'); assert.match(by.NVDA.text, /In the news: "Chip export rules tightened"/); assert.equal(by.NVDA.news.source, 'Benzinga');
  assert.equal(by.KO.kind, 'stock'); assert.match(by.KO.text, /no headline about it was found, so the reason isn't known/);
  assert.deepEqual(lines.map(l => l.symbol), [...lines].sort((x, y) => Math.abs(y.pnl) - Math.abs(x.pnl)).map(l => l.symbol), 'biggest P&L first');
  for (const l of lines) assert.ok(Math.abs(l.market + l.sector + l.own - l.pnl) < 0.05, `${l.symbol}: the parts add up to its P&L`);
});

test('the analysis returns the lines and the market headlines, and Home shows them folded', () => {
  const s = fs.readFileSync('src/wealth/pnlwhy.js', 'utf8');
  assert.match(s, /news, holdings, marketNews \};/);
  assert.match(s, /user: JSON\.stringify\(\{ holdings: holdings\.map/, 'the AI gets each holding\'s line too');
  const p = fs.readFileSync('public/pages/pnlwhy.js', 'utf8');
  assert.match(p, /<details class="pw-holdings"><summary>Each holding/); assert.match(p, /<summary>The market today<\/summary>/);
});
