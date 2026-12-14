// POS-06: Positions grouped by asset type: stocks vs bonds, then single companies vs funds, then sector or a
// fund's category; every level adds up exactly to the level above and to the combined total; the setting is
// kept with the other Positions settings; the classifier needs no SEC call for the funds it knows.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { groupByAsset, combined, cleanPrefs } from '../public/pages/posgroup.js';
import { classes } from '../src/market/assetclass.js';
import { serve } from './client.js';

let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());

const C = {
  AAPL: { asset: 'Stocks', vehicle: 'single', sector: 'Technology' }, MSFT: { asset: 'Stocks', vehicle: 'single', sector: 'Technology' },
  JPM: { asset: 'Stocks', vehicle: 'single', sector: 'Financials' }, VOO: { asset: 'Stocks', vehicle: 'fund', sector: 'Broad US market' },
  BND: { asset: 'Bonds', vehicle: 'fund', sector: 'Total bond market' }, SGOV: { asset: 'Bonds', vehicle: 'fund', sector: 'Cash & T-bills' },
  'BTC/USD': { asset: 'Crypto', vehicle: 'single', sector: 'Crypto' },
};
const rows = [
  { symbol: 'AAPL', value: 1000.10, day: 5.01, pl: 100.33 }, { symbol: 'MSFT', value: 2000.20, day: -3.3, pl: -50.01 },
  { symbol: 'JPM', value: 500.05, day: null, pl: 10 }, { symbol: 'VOO', value: 3000, day: 12.12, pl: 300.3 },
  { symbol: 'BND', value: 1500.5, day: 1.1, pl: -20.2 }, { symbol: 'SGOV', value: 700, day: 0.07, pl: 2.2 },
  { symbol: 'BTC/USD', value: 333.33, day: -9.99, pl: 44.44 }, { symbol: 'MYST', value: 10, day: 0, pl: 0 },
];

test('grouping by asset: stocks, then bonds, then crypto, then other; singles before funds; sectors by value', () => {
  const t = groupByAsset(rows, C);
  assert.deepEqual(t.map(n => n.name), ['Stocks', 'Bonds', 'Crypto', 'Other']);
  const st = t[0];
  assert.deepEqual(st.children.map(n => n.name), ['Individual stocks', 'Stock ETFs & funds']);
  assert.deepEqual(st.children[0].children.map(n => [n.name, n.count]), [['Technology', 2], ['Financials', 1]]);
  assert.deepEqual(t[1].children.map(n => n.name), ['Bond ETFs & funds']);
  assert.deepEqual(t[1].children[0].children.map(n => n.name), ['Total bond market', 'Cash & T-bills']);
  assert.equal(t[3].rows[0].symbol, 'MYST', 'an unclassified symbol goes under Other, never dropped');
});

test('every level adds up exactly (whole cents) to its parent and to the combined total', () => {
  const t = groupByAsset(rows, C), all = combined(rows), c = x => Math.round(x * 100);
  assert.equal(t.reduce((a, n) => a + c(n.value), 0), c(all.value));
  assert.equal(t.reduce((a, n) => a + c(n.pl), 0), c(all.pl));
  for (const a of t) {
    assert.equal(a.children.reduce((s, n) => s + c(n.value), 0), c(a.value));
    for (const v of a.children) assert.equal(v.children.reduce((s, n) => s + c(n.value), 0), c(v.value));
  }
  assert.equal(t.reduce((a, n) => a + n.count, 0), rows.length);
  assert.equal(t[0].children[0].children[1].day, null, 'a section with no day change shows none');
});

test('the setting: groupBy none, strategy or asset; old "grouped" settings still work', () => {
  assert.equal(cleanPrefs({}).groupBy, 'none');
  assert.equal(cleanPrefs({ grouped: true }).groupBy, 'strategy');
  const a = cleanPrefs({ groupBy: 'asset' });
  assert.equal(a.groupBy, 'asset'); assert.equal(a.grouped, false);
  assert.equal(cleanPrefs({ groupBy: 'weird' }).groupBy, 'none');
  assert.equal(cleanPrefs({ groupBy: 'strategy' }).grouped, true);
});

test('classifier: known funds and crypto without the SEC; companies by the SEC list and industry', async () => {
  const deps = { tickerCiks: async () => ({ ACME: { name: 'Acme Corp' }, XFND: { name: 'Example Select ETF Trust' } }), classify: async () => ['Industrials', 'United States'], fresh: true };
  const c = await classes(['BND', 'VGSH', 'SGOV', 'VOO', 'TQQQ', 'GLD', 'BTC/USD', 'VWELX', 'ACME', 'XFND', '<script>'], deps);
  assert.deepEqual(c.BND, { asset: 'Bonds', vehicle: 'fund', sector: 'Total bond market' });
  assert.equal(c.VGSH.sector, 'Short-term bonds'); assert.equal(c.SGOV.sector, 'Cash & T-bills');
  assert.equal(c.VOO.vehicle, 'fund'); assert.equal(c.TQQQ.sector, 'Leveraged funds'); assert.equal(c.GLD.asset, 'Commodities');
  assert.equal(c['BTC/USD'].asset, 'Crypto'); assert.equal(c.VWELX.sector, 'Stocks and bonds mixed');
  assert.deepEqual(c.ACME, { asset: 'Stocks', vehicle: 'single', sector: 'Industrials' });
  assert.equal(c.XFND.vehicle, 'fund');
  assert.equal(c['<SCRIPT>'], undefined, 'a malformed symbol is dropped');
});

test('route: GET /api/posstrategy/classes needs a session', async () => {
  assert.equal((await srv.client()('/posstrategy/classes?symbols=BND')).status, 401);
  const u = srv.client(); await u.signup('posasset@example.com');
  const r = await u('/posstrategy/classes?symbols=BND,VOO,SGOV');
  assert.equal(r.status, 200); assert.equal(r.body.classes.BND.asset, 'Bonds'); assert.equal(r.body.classes.VOO.asset, 'Stocks');
});
