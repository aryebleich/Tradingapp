// ASSET-01 (docs/ASSET_PROFILES_FEATURE.md): the seed profiles are complete and well formed, leveraged funds carry their
// risk badge, the position context warns above 15%, and the drawer opens from the logo button next to any ticker.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PROFILES, SEED_TICKERS, ASSET_TYPES, profileFor, positionContext, CONCENTRATION } from '../src/market/asset-profiles.js';

const SPEC = {
  equities: 'ANT CRWV AAON NVDA INTC TSLA LLYVA GOOGL SPCX AAPL GM V META AMZN AVGO VRT NUE CVX EXP BRK.B AMD CB DAL KR DVA NVR KHC KO LEN',
  etfs: 'TQQQ AIPO XLE XLB AIQ ROBT XLK IDGT XLV DTCR VTI SOXL XLP',
  bonds: 'BND BIL AGG IEF',
};

test('every seed ticker in the spec has a profile, and no ticker twice', () => {
  const want = Object.values(SPEC).join(' ').split(' ');
  assert.equal(want.length, 46);
  for (const t of want) assert.ok(PROFILES[t], 'missing ' + t);
  assert.equal(new Set(SEED_TICKERS).size, SEED_TICKERS.length);
  for (const t of SPEC.bonds.split(' ')) assert.equal(PROFILES[t].assetType, 'Fixed Income ETF', t);
});

test('each profile has the required fields in the documented shape', () => {
  for (const p of Object.values(PROFILES)) {
    assert.ok(ASSET_TYPES.includes(p.assetType), p.ticker);
    for (const k of ['ticker', 'name', 'sector', 'headquarters', 'overview']) assert.ok(typeof p[k] === 'string' && p[k].length >= 1, `${p.ticker} ${k}`);
    if (!p.needsReview) {
      assert.ok(p.keyProductsOrHoldings.length >= 1 && p.keyProductsOrHoldings.length <= 5, `${p.ticker}: 1 to 5 items`);
      const sentences = p.overview.split(/(?<=[.!?])\s+/).length;
      assert.ok(sentences >= 1 && sentences <= 3, `${p.ticker}: a short overview (${sentences} sentences)`);
    }
    assert.doesNotMatch(p.overview, /guarantee|safe investment|will (rise|go up)|buy now/i, `${p.ticker}: no promises or advice`);
  }
});

test('no profile carries another one\'s text: overviews are unique, and a company\'s names the company; none is left unchecked', () => {
  const seen = new Map();
  for (const p of Object.values(PROFILES)) {
    assert.ok(!seen.has(p.overview), `${p.ticker} repeats ${seen.get(p.overview)}`); seen.set(p.overview, p.ticker);
    if (p.assetType === 'Equity') { const w = p.name.replace(/^The /, '').split(/[ ,.]/)[0]; assert.ok(p.overview.includes(w) || p.overview.includes(p.ticker), `${p.ticker}: the overview names ${w}`); }
  }
  for (const t of ['ANT', 'SPCX', 'AIPO', 'LLYVA', 'IDGT', 'DTCR']) assert.ok(!PROFILES[t].needsReview && !/to be confirmed/i.test(PROFILES[t].name), t + ' confirmed (RES-06)');
});

test('leveraged funds carry the decay-risk badge; nothing else does', () => {
  for (const t of ['TQQQ', 'SOXL']) { assert.equal(PROFILES[t].assetType, 'Leveraged ETF'); assert.match(PROFILES[t].riskBadge, /3x Daily Leveraged - Decay Risk/); }
  for (const p of Object.values(PROFILES)) if (p.assetType !== 'Leveraged ETF') assert.equal(p.riskBadge, null, p.ticker);
});

test('lookup is case-insensitive and knows BRK-B and BRK/B as BRK.B; unknown tickers return null', () => {
  assert.equal(profileFor('nvda').ticker, 'NVDA'); assert.equal(profileFor('BRK-B').ticker, 'BRK.B'); assert.equal(profileFor('brk/b').ticker, 'BRK.B');
  assert.equal(profileFor('ZZZZ'), null);
});

test('position context: value, share of the account, and a warning above 15%', () => {
  const ps = [{ symbol: 'NVDA', qty: 10, value: 2000 }, { symbol: 'KO', qty: 5, value: 300 }];
  assert.deepEqual(positionContext('nvda', ps, 10000), { value: 2000, qty: 10, weight: 20, concentrated: true });
  assert.equal(positionContext('KO', ps, 10000).concentrated, false);
  assert.equal(positionContext('KO', [{ symbol: 'KO', qty: 1, value: 1500 }], 10000).concentrated, false, 'exactly 15% is not above it');
  assert.equal(positionContext('AAPL', ps, 10000), null);
  assert.equal(CONCENTRATION, 15);
  // The drawer's copy of the rule matches.
  const page = fs.readFileSync('public/pages/assetprofile.js', 'utf8');
  assert.match(page, /const CONCENTRATION = 15;/); assert.match(page, /weight > CONCENTRATION/);
});

test('the route checks the ticker, adds the leveraged risk note, and falls back to the stock card name', () => {
  const s = fs.readFileSync('server.js', 'utf8'), i = s.indexOf("api.get('/asset-profile/:sym', U,"), b = s.slice(i, i + 1200);
  assert.ok(i > 0, 'signed-in route');
  assert.ok(b.includes(String.raw`/^[A-Z][A-Z0-9.\-]{0,11}$/.test(sym)`), 'the ticker pattern');
  assert.match(b, /RISK_NOTE/); assert.match(b, /cardFor\(sym, req\.user\.id\)/);
});

test('the drawer opens from the logo button next to any ticker, closes with Esc, and is not advice', () => {
  const app = fs.readFileSync('public/app.js', 'utf8'), page = fs.readFileSync('public/pages/assetprofile.js', 'utf8');
  assert.match(app, /btn\.className = 'tlogo-btn'; btn\.dataset\.profile = t; btn\.setAttribute\('aria-label', `About \$\{t\}`\)/);
  assert.match(app, /if \(el\.tagName === 'A'\) el\.before\(btn\); else el\.prepend\(btn\);/, 'never a button inside a link');
  assert.match(app, /import\('\.\/pages\/assetprofile\.js'\)\.then\(m => m\.openAssetProfile\(shared, b\.dataset\.profile, b\)\)/);
  assert.match(page, /e\.key === 'Escape'/); assert.match(page, /setAttribute\('aria-modal', 'true'\)/); assert.match(page, /prevFocus\.focus\(\)/);
  assert.match(page, /Information, not advice\./); assert.match(page, /Profile coming soon/);
});

