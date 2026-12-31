// PRO-01 (docs/PRO_SPEC.md, W-01 to W-07): the public website and the sign-in pages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

Object.assign(process.env, { PUBLIC_URL: 'https://brightolio.example', SEC_DATA_URL: 'http://127.0.0.1:1', SEC_WWW_URL: 'http://127.0.0.1:1' });
for (const k of ['SCHWAB_APP_KEY', 'SCHWAB_APP_SECRET', 'TRADESTATION_CLIENT_ID', 'TRADESTATION_CLIENT_SECRET']) delete process.env[k];
const { app } = await import('../server.js');
const SEO = await import('../src/admin/seo.js');
const SP = await import('../src/market/stockpage.js');
const read = f => fs.readFileSync(f, 'utf8');
let server, base; const page = p => fetch(base + p).then(r => r.text());
before(async () => { await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }); });
after(() => server?.close());

test('W-02: a credit pack without a price is hidden, never a dash', () => {
  for (const f of ['public/index.html', 'public/yi.html']) {
    const h = read(f); assert.match(h, /<div class="credits" hidden>/, f);
    assert.equal(h.match(/data-pack=/g).length, h.match(/<li hidden [^>]*data-pack=/g).length, f);
  }
});

test('W-03: every public page has the phone menu; the home page links stay on the page', async () => {
  for (const f of ['index', 'yi', 'contact', 'about', 'features', 'terms']) { const h = read(`public/${f}.html`); assert.match(h, /class="mnav"[^>]*aria-expanded="false" aria-controls="siteMenu"/, f); assert.match(h, /id="siteMenu"/, f); }
  for (const f of ['index', 'yi']) assert.doesNotMatch(read(`public/${f}.html`), new RegExp(`href="${f}\\.html#`));
  assert.match(read('public/contact.html'), /href="index\.html#pricing"/);
  assert.match(await page('/stocks'), /class="mnav"/);
});

test('W-04: nothing on the site waits for a scroll to appear', () => {
  for (const f of ['public/site.css', 'public/site.js', 'public/layout.css']) assert.doesNotMatch(read(f), /\.reveal\b|'reveal'/, f);
});

test('W-05: About and Contact show the address, and who runs it once the owner wrote it (escaped)', async () => {
  let h = await page('/about');
  assert.match(h, /mailto:info@brightolio\.com/); assert.doesNotMatch(h, /Who runs|data-about/); assert.match(await page('/contact'), /mailto:info@brightolio\.com/);
  await SEO.saveSettings({ about: { who: 'Run by <b>Sample Person</b>', company: 'Sample LLC', email: 'hello@brightolio.example' } });
  h = await page('/about');
  assert.match(h, /Who runs Brightolio/); assert.match(h, /&lt;b&gt;Sample Person/); assert.match(h, /Sample LLC/); assert.match(h, /mailto:hello@brightolio\.example/);
  await assert.rejects(SEO.saveSettings({ about: { email: 'x"onmouseover=1@a.b' } }));
  assert.match(await page('/sitemap.xml'), /\/about</);
});

test('W-06: a broker that can\'t be linked yet says coming soon; the owner can choose', async () => {
  let h = await page('/');
  assert.match(h, /<b>Alpaca<\/b> · /); assert.match(h, /<em class="soon">Not open yet: Schwab, TradeStation<\/em>/); assert.match(h, /Linking is not open yet for Charles Schwab and TradeStation/);
  assert.doesNotMatch(h, /Automated trading on Alpaca, Schwab/);
  await SEO.saveSettings({ brokers: { schwab: 'live', tradier: 'soon', evil: 'live' } });
  h = await page('/');
  assert.match(h, /<b>Schwab<\/b> · /); assert.match(h, /<em class="soon">Not open yet: Tradier, TradeStation<\/em>/); assert.match(h, /not open yet for Tradier and TradeStation/);
  assert.equal(SEO.settings().brokers.evil, undefined);
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  await SEO.saveSettings({ brokers: {} });
});

test('W-07: every ticker has a name and a description without the SEC; charts only with the owner\'s switch', async () => {
  const idx = SP.renderIndex('');
  for (const m of idx.matchAll(/<b>([^<]+)<\/b> ([^<]*)<\/a>/g)) assert.ok(m[2].trim().length > 2, m[1]);
  assert.match(idx, /id="stockFind"/);
  const closes = Array.from({ length: 60 }, (_, i) => 100 + i), bars = async () => ({ closes, dates: closes.map((_, i) => `2026-0${1 + Math.floor(i / 28)}-${String(1 + i % 28).padStart(2, '0')}`), source: 'x' });
  const sec = async () => null;
  for (const t of SP.TICKERS) { const f = await SP.facts(t, { sec }); const h = SP.renderStock(f); assert.doesNotMatch(h, /files annual reports with the SEC\. The figures/, t); assert.doesNotMatch(h, /<svg viewBox="0 0 720/); }
  const on = SP.renderStock(await SP.facts('CAT', { sec, chart: true, bars }));
  assert.match(on, /Price over the last year/); assert.match(on, /Not live/); assert.match(on, /name="symbol" value="CAT"/); assert.match(on, /data-wait/);
  assert.doesNotMatch(SP.renderStock(await SP.facts('CAT', { sec, chart: true, bars: async () => ({ ...(await bars()), source: 'synthetic' }) })), /Price over the last year/, 'made-up prices are never drawn');
  assert.equal(SEO.settings().stockChart, false); assert.doesNotMatch(await page('/stock/CAT'), /Price over the last year/);
});

test('W-01: sign-in pages stand alone, and signing out leaves no email in the page', () => {
  const js = read('public/app.js');
  assert.match(js, /const solo = !ME \|\| AUTH_PAGES\.has\(route\)/); assert.match(js, /\$\('#nav'\)\.replaceChildren\(\)/); assert.match(js, /knownId && !AUTH_PAGES\.has/);
});

test('MEMBER-02: the plans and the home page say "coming soon" beside trading by text and phone until it opens', async () => {
  const line = 'Trading and alerts by text and phone', get = async () => ({ h: await (await fetch(base + '/')).text(), c: await (await fetch(base + '/api/config')).json() });
  const had = process.env.TWILIO_FROM; delete process.env.TWILIO_FROM;
  try {
    let { h, c } = await get(); assert.ok(h.includes(`${line} (coming soon)`)); assert.equal(h.split(line).length, h.split(`${line} (coming soon)`).length, 'every mention'); assert.match(h, /Trading by text is not open yet/);
    assert.ok(c.plans.pro.features.some(f => f.startsWith(`${line} (coming soon)`))); assert.ok(c.compare.some(r => r[0] === `${line} (coming soon)`));
    process.env.TWILIO_FROM = '+15550100'; ({ h, c } = await get());
    assert.ok(c.compare.some(r => r[0] === line)); assert.ok(!h.includes(`${line} (`), 'open: no note'); assert.doesNotMatch(h, /Trading by text is not open yet/);
  } finally { if (had === undefined) delete process.env.TWILIO_FROM; else process.env.TWILIO_FROM = had; }
});
test('MEMBER-02: the stock card tells "not known" from "none"', async () => {
  const { buildCard } = await import('../src/market/stock.js'); const c = buildCard({ symbol: 'A', name: 'A' });
  assert.equal(c.dividendYield, null); assert.equal(buildCard({ symbol: 'A', name: 'A', div: { pays: false } }).dividendYield, 0);
});
