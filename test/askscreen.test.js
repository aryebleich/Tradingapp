// AITOOLS-01, first tool (registry A-15): ask the stock screener in plain words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const A = await import('../src/market/askscreen.js');
const S = ['Technology', 'Financials', 'Health care', 'Energy', 'Utilities'];

test('numbers in plain words become the screen\'s own filters', () => {
  let r = A.parseScreen('profitable tech companies under 20 times earnings with sales growing over 10%', S);
  assert.deepEqual(r.filters, { pe: [null, 20], revenueGrowth: [10, null], netMargin: [0.01, null] }); assert.equal(r.sector, 'Technology');
  r = A.parseScreen('banks with a P/E below 12 and margins above 25%', S);
  assert.deepEqual(r.filters, { pe: [null, 12], netMargin: [25, null] }); assert.equal(r.sector, 'Financials');
  assert.deepEqual(A.parseScreen('companies worth more than $500B').filters, { marketCap: [500, null] });
  assert.deepEqual(A.parseScreen('market cap between 10 and 50 billion').filters, { marketCap: [10, 50] });
  assert.deepEqual(A.parseScreen('worth over 1.5 trillion').filters, { marketCap: [1500, null] });
  assert.deepEqual(A.parseScreen('p/e under 30, earnings growth at least 20%').filters, { pe: [null, 30], epsGrowth: [20, null] });
  assert.deepEqual(A.parseScreen('price to sales under 3').filters, { ps: [null, 3] });
  assert.deepEqual(A.parseScreen('pharma with revenue growth of 5%', S).filters, { revenueGrowth: [5, null] });
});

test('common words, said back in "understood as"; numbers win over a word for the same filter', () => {
  const r = A.parseScreen('very profitable giants');
  assert.deepEqual(r.filters, { marketCap: [200, null], netMargin: [20, null] });
  assert.deepEqual(r.understood, ['The giants: worth $200B or more', 'Very profitable: margin 20% or more'], '"profitable" adds no second meaning');
  assert.deepEqual(A.parseScreen('cheap stocks with a P/E under 10').filters, { pe: [null, 10] });
  assert.deepEqual(A.parseScreen('small caps').filters, { marketCap: [null, 2] });
  assert.ok(A.parseScreen('something nice').empty);
  assert.equal(A.parseScreen('banks', ['Technology']).sector, null, 'only a sector the screen offers');
});

test('the AI answer keeps only real filters with numbers and an offered sector', () => {
  const r = A.cleanAnswer({ filters: [{ id: 'pe', min: null, max: 15 }, { id: 'dividendYield', min: 3, max: null }, { id: 'netMargin', min: null, max: null }, { id: 'marketCap', min: '5', max: null }], sector: 'Crypto', unsupported: ['dividend over 3%'] }, S);
  assert.deepEqual(r.filters, { pe: [null, 15], marketCap: [5, null] });
  assert.equal(r.sector, null); assert.deepEqual(r.unsupported, ['dividend over 3%']);
  assert.ok(A.cleanAnswer(null, S).empty);
  assert.deepEqual(A.SCHEMA.properties.filters.items.properties.id.enum, ['marketCap', 'pe', 'pb', 'ps', 'netMargin', 'revenueGrowth', 'epsGrowth']);
});

test('the route tries the rules first and the page fills the visible form', () => {
  const src = fs.readFileSync('src/market/plainresearch.js', 'utf8');
  assert.match(src, /r\.post\('\/ask'/); assert.match(src, /let out = A\.parseScreen\(text, sectors\), engine = 'rules';\n {4}if \(out\.empty\) \{/);
  assert.match(src, /useQuota\(req\.user, 'aitools'/); assert.match(src, /A stock passing a screen is not a recommendation\./);
  const pg = fs.readFileSync('public/pages/riskpages.js', 'utf8');
  assert.match(pg, /H\.api\('\/plain-research\/ask'/); assert.match(pg, /Understood as:/); assert.match(pg, /cf\.reset\(\);/);
  assert.match(fs.readFileSync('docs/research/ai-tools.md', 'utf8'), /## Ranked shortlist/);
});
