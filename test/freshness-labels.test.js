// DATA-01 (registry SEC-16, T-01): every delayed or end-of-day price says so, with its source, from one
// helper (public/fresh.js) on the trade, chart, scanner and stock pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { freshBadge, freshText, freshLevel, FRESH_WORDS } = await import('../public/fresh.js');
const DS = await import('../src/market/datasources.js');

test('the helper: "Delayed" or "End of day" with the source, and an unknown freshness counts as delayed', () => {
  assert.equal(freshText('delayed', 'Yahoo'), 'Delayed up to 15 min · Yahoo');
  assert.equal(freshText('close', 'Stooq'), 'End of day · Stooq');
  assert.equal(freshText({ level: 'realtime', label: 'Real-time' }, 'Finnhub'), 'Real-time · Finnhub');
  assert.match(freshText(undefined), /^Delayed/, 'no freshness known: never shown as live');
  assert.equal(freshLevel({ level: 'made-up' }), 'unknown');
  const b = freshBadge('close', '<b>x</b>');
  assert.match(b, /^<span class="fresh close" data-fresh title="[^"]+">End of day · &lt;b&gt;x&lt;\/b&gt;<\/span>$/);
});

test('every freshness level the server sends has words on the pages', () => {
  const levels = new Set(Object.values(DS.FRESH).map(f => (typeof f === 'function' ? f() : f)));
  for (const l of [...levels, ...Object.keys(DS.FRESH_LABELS)]) assert.ok(Object.hasOwn(FRESH_WORDS, l), l);
  for (const id of Object.keys(DS.PROVIDERS)) {
    const f = DS.freshness(id, true).level;
    if (f !== 'realtime' && f !== 'realtime-iex') assert.match(FRESH_WORDS[f], /Delayed|End of day|closed|last/i, id);
  }
});

test('the trade, chart, scanner and stock pages label prices through the one helper', () => {
  const pages = { 'public/pages/trading.js': 2, 'public/chart.js': 2, 'public/pages/build.js': 1, 'public/pages/stock.js': 1 };
  for (const [f, n] of Object.entries(pages)) {
    const s = fs.readFileSync(f, 'utf8');
    assert.match(s, /import \{ freshBadge \} from '\.\.?\/(\.\.\/)?fresh\.js';/, f);
    assert.ok((s.match(/freshBadge\(/g) || []).length >= n, `${f}: at least ${n} labelled price`);
    assert.doesNotMatch(s, /class="fresh \$\{/, `${f}: no hand-built freshness badge left`);
  }
  // The chart never claims real time for intraday bars it can't vouch for.
  assert.match(fs.readFileSync('public/chart.js', 'utf8'), /freshBadge\(\['1Day', '1Week', '1Month'\]\.includes\(this\.tf\) \|\| !d\.ohlc \? 'close' : 'delayed'/);
});

test('a market tile without a price shows no freshness label', () => {
  assert.match(fs.readFileSync('public/pages/trading.js', 'utf8'), /const badge = r => \(r\.price == null \? '' : freshBadge\(r\.freshness, r\.source \|\| ''\)\);/);
});
