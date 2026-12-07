// UX-01: companies by category. Every large company has its usual sector (none left as "Other"), each sector
// has a plain description and its sector fund, and the page and route are wired.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const C = await import('../src/market/categories.js');
const { sectorOf } = await import('../src/wealth/portfoliorisk.js');
const { UNIVERSE } = await import('../src/market/fundamentals.js');
const { SECTORS } = await import('../src/market/overview.js');

test('every large company sits in a named sector, each with a description and its fund', () => {
  assert.deepEqual(UNIVERSE.filter(s => sectorOf(s) === 'Other'), [], 'no company left as "Other"');
  const g = C.groupCompanies({ universe: UNIVERSE, sectorOf, etfs: SECTORS, snaps: { XLV: { changePct: -1.234 }, LLY: { price: 800, changePct: 2.5 } }, names: { LLY: 'Eli Lilly' } });
  assert.equal(g.reduce((a, c) => a + c.companies.length, 0), UNIVERSE.length, 'each company once');
  for (const c of g) { assert.ok(c.about.length > 10, c.name); assert.ok(c.etf, `${c.name}: a sector fund`); }
  const hc = g.find(c => c.name === 'Health care');
  assert.equal(hc.etf, 'XLV'); assert.equal(hc.etfChangePct, -1.23);
  assert.deepEqual(hc.companies.find(x => x.symbol === 'LLY'), { symbol: 'LLY', name: 'Eli Lilly', price: 800, changePct: 2.5, marketCap: null });
  assert.ok(g[0].companies.length >= g.at(-1).companies.length, 'largest categories first');
});

test('the route, the Research tab, the page and its help text', () => {
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.get\('\/market\/categories', U,/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /\['categories', 'Companies by category'\]/); assert.match(app, /import\('\.\/pages\/categories\.js'\), 'registerCategories'/);
  assert.match(fs.readFileSync('public/pages/categories.js', 'utf8'), /href="#\/analyze\?symbol=/, 'each company links to its overview');
  assert.match(fs.readFileSync('public/pages/guides.js', 'utf8'), /categories: \['Companies by category'/);
});
