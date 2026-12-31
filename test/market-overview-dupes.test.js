// SECT-01 and the owner's rule: no symbol shown twice on Market Overview. The page's lists (indexes, sector funds,
// crypto, the sector companies and the leveraged ETFs) never overlap, each list has each symbol once, and the
// sector companies skip what the watchlist tiles already show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const O = await import('../src/market/overview.js'), L = await import('../src/trading/leveraged.js'), F = await import('../src/market/fundamentals.js');
const C = await import('../src/market/categories.js'), P = await import('../src/wealth/portfoliorisk.js');

test('every list on the page has each symbol once, and the lists do not overlap', () => {
  const lists = { indexes: O.INDEXES.map(x => x[0]), sectorFunds: O.SECTORS.map(x => x[0]), crypto: O.CRYPTO.map(x => x[0]), companies: F.UNIVERSE, leveraged: L.symbols(L.ALL), world: O.WORLD.flatMap(([, l]) => l.map(x => x[0])) };
  for (const [k, v] of Object.entries(lists)) assert.equal(new Set(v).size, v.length, `${k}: a symbol twice`);
  const all = Object.values(lists).flat();
  assert.equal(new Set(all).size, all.length, 'a symbol in two lists');
  const g = C.groupCompanies({ universe: F.UNIVERSE, sectorOf: P.sectorOf, etfs: O.SECTORS });
  const syms = g.flatMap(c => c.companies.map(x => x.symbol));
  assert.equal(new Set(syms).size, syms.length, 'a company in two sectors');
});

test('the sector card skips the watchlist symbols and comes last, after the leveraged ETFs (so it never moves their risk note)', () => {
  const t = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(t, /c\.companies\.filter\(x => !shown\.has\(x\.symbol\)\)\.slice\(0, 6\)/);
  assert.match(t, /view\.append\(whySlot, letfSlot, sectSlot, mapSlot, worldSlot\)/);
});
