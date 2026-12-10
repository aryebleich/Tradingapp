// UX-01: the company overview shown before a buy says the company's category and why it moved today
// (the market, its sector, or its own news), from the same attribution as the Home P&L box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { whyToday } = await import('../src/wealth/pnlwhy.js');
const snap = (price, pct) => ({ price, changePct: pct, prevDailyBar: { c: price / (1 + pct / 100) } });

test('why one stock moved today: its news when it moved on its own, the market when that was most of it', async () => {
  const own = await whyToday('NVDA', { sectorOf: () => 'Technology', snapshots: async () => ({ NVDA: snap(90, -8), SPY: snap(500, 0.2), XLK: snap(200, 0.3) }), news: async () => [{ headline: 'Chip export rules tightened', source: 'Benzinga', url: 'https://example.com/n' }] });
  assert.equal(own.kind, 'news'); assert.match(own.text, /In the news: "Chip export rules tightened"/); assert.equal(own.sector, 'Technology');
  const mkt = await whyToday('AAPL', { sectorOf: () => 'Technology', snapshots: async () => ({ AAPL: snap(200, 1), SPY: snap(500, 1), XLK: snap(200, 1) }), news: async () => [] });
  assert.equal(mkt.kind, 'market'); assert.match(mkt.text, /mostly with the market/);
  assert.equal(await whyToday('ZZZ', { sectorOf: () => 'Other', snapshots: async () => ({}), news: async () => [] }), null, 'no price today: nothing claimed');
});

test('the card route adds the category and today; the card shows them', () => {
  const s = fs.readFileSync('src/market/stock.js', 'utf8');
  assert.match(s, /res\.json\(\{ \.\.\.card, category: category === 'Other' \? null : category, today(, rates)? \}\);/);
  const a = fs.readFileSync('public/app.js', 'utf8');
  assert.match(a, /class="pc-today"/); assert.match(a, /href="#\/categories\?c=\$\{encodeURIComponent\(c\.category\)\}"/);
});
