// UX-03 (registry S-19): the market map on the Market Overview.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const TM = await import('../public/treemap.js');
const { groupCompanies } = await import('../src/market/categories.js');

test('squarify fills the box exactly, each area in proportion to its value, nothing outside', () => {
  const items = [6, 6, 4, 3, 2, 2, 1].map((value, i) => ({ id: i, value }));
  const r = TM.squarify(items, 0, 0, 600, 400), total = 24;
  assert.equal(r.length, 7);
  const area = r.reduce((a, x) => a + x.w * x.h, 0);
  assert.ok(Math.abs(area - 600 * 400) < 1e-6, 'the whole box is used');
  for (const x of r) {
    assert.ok(Math.abs(x.w * x.h - (x.value / total) * 240000) < 1e-6, 'area in proportion');
    assert.ok(x.x >= -1e-9 && x.y >= -1e-9 && x.x + x.w <= 600 + 1e-6 && x.y + x.h <= 400 + 1e-6, 'inside the box');
  }
  // Squarified: no sliver much worse than the values force.
  assert.ok(Math.max(...r.map(x => Math.max(x.w / x.h, x.h / x.w))) < 4);
  assert.deepEqual(TM.squarify([], 0, 0, 10, 10), []); assert.deepEqual(TM.squarify([{ value: 0 }], 0, 0, 10, 10), []);
  assert.deepEqual(TM.squarify([{ value: 1 }], 0, 0, 0, 10), []);
});

test('colour steps from today\'s move, with a step for no price', () => {
  assert.equal(TM.tone(-5), 'd3'); assert.equal(TM.tone(-2), 'd2'); assert.equal(TM.tone(-0.7), 'd1'); assert.equal(TM.tone(0), 'z');
  assert.equal(TM.tone(0.49), 'z'); assert.equal(TM.tone(1), 'u1'); assert.equal(TM.tone(2), 'u2'); assert.equal(TM.tone(3), 'u3'); assert.equal(TM.tone(null), 'na');
  assert.equal(TM.money(3.4e12), '$3.40T'); assert.equal(TM.money(250e9), '$250B');
});

test('market value from SEC shares × price; sectors weighted by it; nothing invented without both', () => {
  const cats = groupCompanies({ universe: ['AAA', 'BBB', 'CCC'], sectorOf: s => (s === 'CCC' ? 'Energy' : 'Technology'),
    snaps: { AAA: { price: 100, changePct: 2 }, BBB: { price: 50, changePct: -1 }, CCC: { price: 10, changePct: 1 } }, shares: { AAA: 1e9, BBB: 2e9 } });
  const tech = cats.find(c => c.name === 'Technology');
  assert.deepEqual(tech.companies.map(c => c.marketCap), [1e11, 1e11]);
  assert.equal(cats.find(c => c.name === 'Energy').companies[0].marketCap, null, 'no shares: no market value');
  const secs = TM.sectorsFor(cats);
  assert.equal(secs.length, 1, 'a sector with no market value is left out of the map');
  assert.equal(secs[0].changePct, 0.5, 'value-weighted: (2 × 100B − 1 × 100B) / 200B');
});

test('the map: one labelled link per company, escaped, every box with its full text', () => {
  const cats = [{ name: 'Tech <&>', companies: [{ symbol: 'AAA', name: 'A "quoted" co', marketCap: 3e12, changePct: 1.2 }, { symbol: 'BBB', name: 'BBB', marketCap: 1e12, changePct: null }] }];
  const html = TM.treemapHtml(cats, 800, 500);
  assert.equal((html.match(/class="tm-t /g) || []).length, 2);
  assert.match(html, /href="#\/trade\?symbol=AAA"/);
  assert.match(html, /aria-label="A &quot;quoted&quot; co \(AAA\): \+1\.20% today, market value \$3\.00T"/);
  assert.match(html, /aria-label="BBB: no move yet today/);
  assert.doesNotMatch(html, /Tech <&>/); assert.match(html, /Tech &lt;&amp;&gt;/);
  assert.match(html, /tm-u1/); assert.match(html, /tm-na/);
  assert.equal(TM.treemapHtml([], 800, 500), '');
  assert.match(TM.legendHtml(), /no price/);
});

test('on the Market Overview, from the categories answer, after the disclosures; styles for both themes', () => {
  const page = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(page, /import \* as TM from '\.\.\/treemap\.js';/);
  assert.match(page, /id = 'tmapCard'/); assert.match(page, /Not the S&amp;P 500 itself: its exact weights are licensed/);
  assert.match(page, /view\.append\(whySlot, letfSlot, sectSlot, mapSlot, worldSlot\)/, 'last, after every card with a note, so no note moves while they load');
  assert.match(fs.readFileSync('server.js', 'utf8'), /groupCompanies\(\{ universe: F\.UNIVERSE, sectorOf: P\.sectorOf, snaps, names, etfs, shares \}\)/);
  const css = fs.readFileSync('public/theme.css', 'utf8');
  for (const k of ['u3', 'u2', 'u1', 'z', 'd1', 'd2', 'd3', 'na']) assert.match(css, new RegExp(`\\.tm-${k} \\{`), k);
});

test('FIX-10: the background loader never opens the pages behind the owner\'s password', () => {
  const app = fs.readFileSync('public/app.js', 'utf8'), skip = /const PF_SKIP = new Set\(\[([^\]]*)\]\)/.exec(app)[1];
  for (const r of ['admin-keys', 'admin-prices', 'admin-security', 'admin-database']) assert.ok(skip.includes(`'${r}'`), r);
  assert.match(app, /if \(PREFETCH\) throw e; \/\/ never a password dialog/);
  // Every page that loads through adminUnlocked is in the list (a new one must be added).
  const owner = fs.readFileSync('public/pages/owner.js', 'utf8'), ops = fs.readFileSync('public/pages/admin-ops.js', 'utf8');
  assert.match(owner, /async function keys\(view\) \{\n  const d = await H\.adminUnlocked/); assert.match(owner, /async function prices\(view\) \{\n  const d = await H\.adminUnlocked/);
  assert.match(owner, /async function security\(view\) \{\n  const d = await H\.adminUnlocked/); assert.match(ops, /'admin-database': guard\(databasePage\)/);
});

test('a sector box too small for its heading still shows its companies', () => {
  const cats = [{ name: 'Big', companies: [{ symbol: 'AAA', marketCap: 99e11, changePct: 1 }] }, { name: 'Tiny', companies: [{ symbol: 'KO', marketCap: 1e11, changePct: 1 }] }];
  const html = TM.treemapHtml(cats, 360, 450);
  assert.match(html, /class="tm-sec nohead"[^>]*aria-label="Tiny:/);
  assert.match(html, /symbol=KO/);
});

test('world markets, rates and commodities: funds named as stand-ins, the futures funds flagged, a late card', async () => {
  const O = await import('../src/market/overview.js');
  const names = O.WORLD.map(([n]) => n);
  assert.deepEqual(names, ['World markets', 'Rates and the dollar', 'Commodities']);
  for (const [, l] of O.WORLD) for (const [s, n] of l) { assert.match(s, /^[A-Z]{2,5}$/); assert.ok(n.length > 2); }
  for (const s of ['USO', 'UNG', 'CPER', 'DBA']) assert.match(O.WORLD[2][1].find(x => x[0] === s)[1], /futures fund/, s);
  assert.match(O.WORLD_NOTE, /standing in for the index or the commodity price, which are licensed/);
  assert.match(O.WORLD_NOTE, /can drift from the price of the commodity/);
  assert.match(fs.readFileSync('src/market/overview.js', 'utf8'), /r\.get\('\/world'/);
  const page = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(page, /H\.api\('\/market\/overview\/world'\)/); assert.match(page, /id = 'worldCard'/);
});

test('UX-03: compact, left-aligned index tiles on phones, beating the tap-size rule', () => {
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /@media \(max-width: 600px\) \{\n  html\.lv2 #view \.mtiles \{ gap: 8px; \}\n  html\.lv2 #view \.mtile \{ align-items: flex-start; text-align: start;/);
});
