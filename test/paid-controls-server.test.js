// REV-02B: every paid control the pages label (public/paid-controls.js, display only) has a check on the
// server, so a label never promises a lock the API doesn't keep, and a lock never goes unlabelled for long.
// Each entry names the file and the code that enforces it; a new entry fails here until it is mapped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { requiredPlan } = await import('../public/paid-controls.js');
const src = f => fs.readFileSync(f, 'utf8');

const SERVER = {
  'Sub-hourly scanners': ['src/market/scanner.js', /const every = Math\.max\(paid \? 5 : 60,/],
  'More scanners': ['src/market/scanner.js', /feature: 'More scanners'/],
  'Brokerage automation': ['src/market/scanner.js', /b\.account !== 'paper' && !paid\) throw/],
  'Saved scanner filters and alerts': ['src/market/stock.js', /feature: 'Saved scanner filters and alerts'/],
  'Automatic dividend reinvestment': ['src/wealth/wealth.js', /throw upgrade\('Automatic dividend reinvestment'\)/],
  'Linking your bank card': ['src/wealth/roundup.js', /feature: 'Linking your bank card/],
  '5-year valuation history': ['src/market/stock.js', /valuation: \{ \.\.\.s\.valuation, history: s\.valuation\.history\.slice\(-2\) \}/],
  'DCF calculator': ['src/market/stock.js', /dcf: \{ enough: false, locked: true \}/],
  'AI company summary': ['src/market/stock.js', /paid \? await cached\(`ai:\$\{s\}`/],
  '5-year financial statements': ['src/market/stock.js', /statements: \{ \.\.\.s\.statements, rows: s\.statements\.rows\.slice\(-2\) \}/],
  'Volume profile': ['src/market/stock.js', /supply: paid \|\| !sd\.available \? sd : \{ \.\.\.sd, profile: null, locked: true \}/],
  'All diversification suggestions': ['src/wealth/diversify.js', /suggestions: paid \? all : all\.slice\(0, 1\)/],
  'AI morning picks': ['src/market/newspicks.js', /feature: 'AI morning picks'/],
  'AI morning picks with real money': ['src/market/newspicks.js', /s\.account !== 'paper' && !\(s\.live && ELITE\(u\)\)/],
  'AI intraday trading': ['src/market/intraday.js', /const ELITE = u => /],
  'Dividend safety scores': ['src/wealth/income.js', /if \(!paid\) rows\.forEach\(\(r, i\) => \{ if \(i >= 3 && r\.safety\) \{ r\.safety = null/],
  'Live statistical arbitrage refresh': ['src/trading/statarb.js', /export const LIMITS = \{ free: \{ symbols: \d+, refresh: \d+ \}/],
  'Full premarket and after-hours lists': ['src/market/scanner.js', /rows: paid \? d\.rows : d\.rows\.slice\(0, 5\)/],
  'Full scanner results': ['src/market/scanner.js', /matches: paid \? matches : matches\.slice\(0, 5\)/],
  'Scheduled trades': ['server.js', /api\.post\('\/schedule', U, needPlan\('Scheduled trades'\)/],
  'Trading by text and phone': ['server.js', /api\.post\('\/pin', U, needPlan\('Trading by text and phone'\)/],
  'More than one webhook': ['src/trading/signals.js', /upgrade\('More than one webhook'\)/],
};

test('every paid control on the pages has a server check (REV-02B)', () => {
  for (const label of Object.keys(requiredPlan)) {
    assert.ok(SERVER[label], `"${label}" is labelled on the pages but has no server check mapped here`);
    const [file, re] = SERVER[label];
    assert.match(src(file), re, `${label}: the check in ${file} moved or is gone`);
  }
  for (const label of Object.keys(SERVER)) assert.ok(requiredPlan[label], `"${label}" is mapped here but no longer labelled`);
});

test('the Elite labels sit on Elite checks, and every plan gets at least what the free plan gets', async () => {
  for (const [label, plan] of Object.entries(requiredPlan)) if (plan === 'Elite') assert.match(SERVER[label][1].source, /ELITE/, label);
  const { LIMITS } = await import('../src/trading/statarb.js');
  for (const p of ['pro', 'elite', 'ultimate']) {
    assert.ok(LIMITS[p].symbols >= LIMITS.free.symbols, `${p} baskets hold at least as many stocks as free`);
    assert.ok(LIMITS[p].refresh > 0 && LIMITS[p].refresh <= LIMITS.free.refresh, `${p} refreshes at least as often as free`);
  }
});
