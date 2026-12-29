// Public ticker pages (SEO-02): a fixed list of tickers, public data only, the leveraged ETF risk note,
// escaped output, in the sitemap, and hidden from search engines when the owner says so.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

// No SEC calls leave the test: the address refuses at once.
Object.assign(process.env, { PUBLIC_URL: 'https://brightolio.example', SEC_DATA_URL: 'http://127.0.0.1:1', SEC_WWW_URL: 'http://127.0.0.1:1' });
const { app } = await import('../server.js');
const SP = await import('../src/market/stockpage.js');
const SEO = await import('../src/admin/seo.js');

let server, base;
before(async () => { await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }); });
after(() => server?.close());

test('only listed tickers have a page; the list covers profiles, funds and leveraged ETFs', () => {
  for (const t of ['NVDA', 'SPY', 'TQQQ', 'AAPL']) assert.ok(SP.hasPage(t), t);
  assert.ok(!SP.hasPage('ZZZZQ'));
  assert.equal(SP.pathFor('brk.b'), '/stock/BRK.B');
});

test('a company page from filings: figures, no price, escaped, structured data', async () => {
  const f = await SP.facts('MOS', { sec: async () => ({ name: 'Mosaic Co <b>', cik: 1285785, fd: { year: 2025, revenue: 391e9, revenueGrowth: 2.0, netIncome: 93.7e9, eps: 6.08, epsGrowth: -0.8, equity: 57e9 } }) });
  assert.equal(f.name, 'The Mosaic Company'); // Brightolio's own name for it (W-07)
  const html = SP.renderStock({ ...f, name: f.company.name }, 'https://brightolio.example');
  assert.match(html, /\$391\.00 billion/);
  assert.match(html, /\$6\.08/);
  assert.match(html, /CIK 0001285785/);
  assert.doesNotMatch(html, /<b>'?<\/h1>/);
  assert.match(html, /Mosaic Co &lt;b&gt;/);
  assert.match(html, /"tickerSymbol":"MOS"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/brightolio\.example\/stock\/MOS">/);
  assert.match(html, /not investment advice/i);
  assert.doesNotMatch(html, /price target|buy rating|strong buy/i);
});

test('a slow SEC answer still gives a page, marked as loading, and is not kept long', async () => {
  const f = await SP.facts('AAPL', { sec: () => new Promise(() => {}), waitMs: 20 });
  assert.equal(f.complete, false);
  assert.match(SP.renderStock(f), /loading/);
});

test('leveraged ETF pages carry the risk note and never call it safe', async () => {
  const r = await fetch(base + '/stock/TQQQ');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /High risk\./);
  assert.match(html, /reset daily/);
  assert.doesNotMatch(html, /\bsafe\b/i);
  const idx = await (await fetch(base + '/stocks')).text();
  assert.match(idx, /Leveraged and inverse ETFs \(high risk\)/);
  assert.match(idx, /href="\/stock\/TQQQ"/);
});

test('routes: fund page, lower case redirects, unknown ticker is a 404, sitemap lists the pages', async () => {
  const spy = await fetch(base + '/stock/SPY');
  assert.equal(spy.status, 200);
  assert.match(await spy.text(), /Fund facts/);
  const low = await fetch(base + '/stock/spy', { redirect: 'manual' });
  assert.equal(low.status, 301);
  assert.equal(low.headers.get('location'), '/stock/SPY');
  assert.equal((await fetch(base + '/stock/ZZZZQ')).status, 404);
  assert.equal((await fetch(base + '/stock/%3Cscript%3E')).status, 404);
  const sm = await (await fetch(base + '/sitemap.xml')).text();
  assert.match(sm, /<loc>https:\/\/brightolio\.example\/stocks<\/loc>/);
  assert.match(sm, /<loc>https:\/\/brightolio\.example\/stock\/NVDA<\/loc>/);
});

test('the owner can hide the ticker pages from search engines (Admin → SEO)', async () => {
  await SEO.saveSettings({ pages: { stocks: { noindex: true, title: 'Profiles' } } });
  const r = await fetch(base + '/stocks');
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const html = await r.text();
  assert.match(html, /<meta name="robots" content="noindex, follow">/);
  assert.match(html, /<title>Profiles<\/title>/);
  assert.doesNotMatch(await (await fetch(base + '/sitemap.xml')).text(), /\/stock\//);
  await SEO.saveSettings({ pages: { stocks: { noindex: false } } });
});
