// M-10 (INVEST-01): what a fund holds, from its latest SEC N-PORT report, with a stand-in EDGAR.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { startSecMock, NPORT_XML, NPORT_ATOM } from './mock-sec.js';

const F = await import('../src/market/fundholdings.js');
let srv, sec;
before(async () => { sec = await startSecMock(); process.env.SEC_DATA_URL = sec.url; process.env.SEC_WWW_URL = sec.url; srv = await serve(); });
after(() => { srv?.close(); sec?.close(); delete process.env.SEC_DATA_URL; delete process.env.SEC_WWW_URL; });

test('parseNport: top holdings by share, the top-10 share, kinds and countries, names unescaped', () => {
  const d = F.parseNport(NPORT_XML, 5);
  assert.equal(d.fund, 'Vanguard Total Stock Market Index Fund'); assert.equal(d.reportDate, '2025-09-30'); assert.equal(d.netAssets, 1.85e12);
  assert.equal(d.count, 27);
  assert.deepEqual(d.top.map(h => h.ticker), ['NVDA', 'AAPL', 'MSFT', null, null]);
  assert.equal(d.top[0].pct, 6.4); assert.equal(d.top10Pct, 6.4 + 6.1 + 5.9 + 3.9 * 7);
  assert.equal(d.kinds[0].name, 'Stocks'); assert.ok(d.kinds.some(k => k.name === 'Other funds' && k.pct === 1.2)); assert.ok(d.kinds.some(k => k.name === 'Derivatives' && k.pct === -0.1));
  assert.ok(d.countries.some(c => c.name === 'Other countries' && c.pct === 0.3));
  assert.ok(F.parseNport(NPORT_XML, 30).top.some(h => h.name === 'AT&T Inc'));
  assert.throws(() => F.parseNport('<edgarSubmission/>'), /No holdings/);
});

test('latestFilingPath: the newest NPORT-P, only an EDGAR archive path', () => {
  assert.equal(F.latestFilingPath(NPORT_ATOM), '/Archives/edgar/data/36405/000003640525000123/');
  assert.equal(F.latestFilingPath('<entry><filing-type>NPORT-P/A</filing-type><filing-href>https://www.sec.gov/Archives/edgar/data/1/000000000125000001/x-index.htm</filing-href></entry>'), null);
  assert.equal(F.latestFilingPath('<entry><filing-type>NPORT-P</filing-type><filing-href>https://evil.example/../../etc/passwd</filing-href></entry>'), null);
});

test('route: signed in only, only funds on the page, holdings from the stand-in SEC', async () => {
  assert.equal((await srv.client()('/fundholdings/VTI')).status, 401);
  const c = srv.client(); await c.signup('fundholdings@example.com');
  const r = await c('/fundholdings/vtsax');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.symbol, 'VTSAX'); assert.equal(r.body.top[0].ticker, 'NVDA'); assert.equal(r.body.source.url, null, 'no link to a stand-in host');
  assert.equal((await c('/fundholdings/AAPL')).status, 404, 'not a fund on the page');
  const voo = await c('/fundholdings/VOO');
  assert.equal(voo.status, 404); assert.match(voo.body.error, /no fund series/);
});

test('overlap: the smaller share of each common holding, matched by id; share classes of one fund are the same', async () => {
  const a = [['C1', 6, 'Apple', 'AAPL'], ['C2', 4, 'Microsoft', 'MSFT'], ['C3', 1, 'Small Co', null]];
  const b = [['C1', 10, 'Apple Inc', 'AAPL'], ['C3', 0.5, 'Small Co', null], ['C9', 30, 'Bond', null]];
  const o = F.overlapOf(a, b);
  assert.equal(o.pct, 6.5); assert.equal(o.shared, 2); assert.equal(o.aCount, 3); assert.equal(o.bCount, 3);
  assert.deepEqual(o.top[0], { name: 'Apple', ticker: 'AAPL', a: 6, b: 10, both: 6 });
  assert.equal(F.overlapOf(a, []).pct, 0);
  const w = F.parseNport(NPORT_XML).weights;
  assert.equal(w.length, F.parseNport(NPORT_XML).count - 1, 'every long holding, the short derivative left out');
  assert.equal(F.overlapOf(w, w).pct, Math.min(100, Math.round(w.reduce((t, x) => t + x[1], 0) * 10) / 10));
  const c = srv.client(); await c.signup('fundoverlap@example.com');
  const r = await c('/fundholdings/overlap?a=VTI&b=vtsax');
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.same, true); assert.ok(r.body.pct > 0);
  assert.equal((await c('/fundholdings/overlap?a=VTI&b=VTI')).status, 400);
  assert.equal((await c('/fundholdings/VTI')).body.weights, undefined, 'the holdings route stays small');
});

test('fund against an account: covered share, overlap with the mix, signed in and own accounts only', async () => {
  const w = [['C1', 6, 'Apple', 'AAPL'], ['C2', 5, 'Microsoft', 'MSFT'], ['C3', 2, 'Coca-Cola', 'KO'], ['C4', 1, 'No ticker', null]];
  const o = F.overlapWithPositions(w, [{ symbol: 'AAPL', value: 5000 }, { symbol: 'TSLA', value: 5000 }, { symbol: 'CASH', value: 0 }]);
  assert.equal(o.held, 2); assert.equal(o.shared, 1); assert.equal(o.covered, 6); assert.equal(o.overlap, 6);
  assert.deepEqual(o.top[0], { ticker: 'AAPL', name: 'Apple', you: 50, fund: 6 });
  assert.equal(F.overlapWithPositions(w, []).held, 0);
  assert.equal((await srv.client()('/fundholdings/vsaccount/VTI?account=paper')).status, 401);
  const c = srv.client(); await c.signup('fundvsacct@example.com');
  const r = await c('/fundholdings/vsaccount/VTI?account=paper');
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.held, 0); assert.equal(r.body.symbol, 'VTI');
  assert.equal((await c('/fundholdings/vsaccount/VTI?account=')).status, 400);
  assert.equal((await c('/fundholdings/vsaccount/AAPL?account=paper')).status, 404, 'only funds on the page');
});

test('portfolio X-ray: looks through funds, adds direct stocks, finds doubles; signed in only', async () => {
  const funds = { VTI: { weights: [['C1', 10, 'Apple Inc', 'AAPL'], ['C2', 5, 'Microsoft', 'MSFT'], ['C9', 1, 'A bond', null]], kinds: [{ name: 'Stocks', pct: 99 }], countries: [{ name: 'United States', pct: 100 }] },
    QQQ: { weights: [['C1', 12, 'Apple Inc', 'AAPL']], kinds: [{ name: 'Stocks', pct: 100 }], countries: [{ name: 'United States', pct: 100 }] } };
  const x = F.xrayOf([{ symbol: 'VTI', value: 10000 }, { symbol: 'QQQ', value: 5000 }, { symbol: 'AAPL', value: 5000 }, { symbol: 'XYZ', value: 0 }], funds);
  assert.equal(x.total, 20000); assert.equal(x.throughPct, 75);
  const aapl = x.top[0];
  assert.equal(aapl.ticker, 'AAPL'); assert.equal(aapl.direct, 5000); assert.equal(aapl.via, 1000 + 600); assert.equal(aapl.pct, 33);
  assert.deepEqual(x.doubled[0].from, ['you hold it directly', 'VTI', 'QQQ']);
  assert.ok(x.kinds.some(k => k.name === 'Stocks and other direct holdings' && k.pct === 25));
  assert.equal(F.xrayOf([], {}).total, 0);
  assert.equal((await srv.client()('/fundholdings/xray?account=paper')).status, 401);
  const c = srv.client(); await c.signup('xray@example.com');
  const r = await c('/fundholdings/xray?account=paper');
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.total, 0);
  assert.equal((await c('/fundholdings/xray?account=bad%20name')).status, 400);
});

test('sectors: SEC industry codes to broad sectors, the rest not classified', async () => {
  assert.equal(F.sectorOf('3571'), 'Information Technology'); assert.equal(F.sectorOf('3674'), 'Information Technology');
  assert.equal(F.sectorOf('2834'), 'Health Care'); assert.equal(F.sectorOf('2080'), 'Consumer Staples'); assert.equal(F.sectorOf('6798'), 'Real Estate');
  assert.equal(F.sectorOf('6022'), 'Financials'); assert.equal(F.sectorOf('4911'), 'Utilities'); assert.equal(F.sectorOf('1311'), 'Energy');
  assert.equal(F.sectorOf('3711'), 'Consumer Discretionary'); assert.equal(F.sectorOf('4813'), 'Communication Services'); assert.equal(F.sectorOf(''), null);
  const b = F.sectorBreakdown([{ ticker: 'AAPL', pct: 30 }, { ticker: 'KO', pct: 10 }, { ticker: 'ZZZ', pct: 5 }, { ticker: null, pct: 5 }], { AAPL: '3571', KO: '2080' });
  assert.equal(b.classifiedPct, 40);
  assert.deepEqual(b.sectors.map(s => s.name), ['Information Technology', 'Consumer Staples', 'Not classified']);
  assert.equal(b.sectors.at(-1).pct, 10);
});
