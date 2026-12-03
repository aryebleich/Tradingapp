// LETF-01: leveraged ETFs on Market Overview: grouped by type, one row per symbol, the multiple and underlying
// index on every fund, each price with its source and time, and a risk note that never calls them safe.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';

const L = await import('../src/trading/leveraged.js');
let srv, c;
before(async () => { srv = await serve(); c = srv.client(); await c.signup('letf@example.com'); });
after(() => srv?.close());

test('the list: each symbol once, a multiple, an underlying index, a known group', () => {
  const syms = L.LEVERAGED.map(x => x[0]);
  assert.equal(new Set(syms).size, syms.length, 'no duplicates');
  for (const [s, , lev, und, g] of L.LEVERAGED) { assert.ok([2, 3, -2, -3].includes(lev), s); assert.ok(und.length > 3, s); assert.ok(L.GROUPS.includes(g), s); }
  for (const g of ['Broad market', 'Technology', 'Semiconductors', 'Financials', 'Health care', 'Energy']) assert.ok(L.LEVERAGED.some(x => x[4] === g), g);
  const dup = L.grouped([{ symbol: 'TQQQ', price: 50, changePct: 3, source: 'Alpaca', at: 1 }]);
  assert.equal(dup.flatMap(g => g.funds).filter(f => f.symbol === 'TQQQ').length, 1);
});

test('the risk note: high risk, daily reset, prospectus; never safe or guaranteed', () => {
  assert.match(L.RISK_NOTE, /high-risk/); assert.match(L.RISK_NOTE, /reset daily/); assert.match(L.RISK_NOTE, /prospectus/); assert.match(L.RISK_NOTE, /experienced investors/);
  assert.doesNotMatch(L.RISK_NOTE + fs.readFileSync('src/trading/leveraged.js', 'utf8').replace(/never described as safe/, ''), /\b(safe|guaranteed?)\b/i);
});

test('the route: groups with each price\'s source and time; the card on #/markets shows the risk note', async () => {
  const r = await c('/market/overview/leveraged');
  assert.equal(r.status, 200); assert.ok(r.body.groups.length >= 6); assert.match(r.body.risk, /high-risk/);
  const f = r.body.groups.flatMap(g => g.funds).find(x => x.price != null);
  if (f) { assert.ok(f.source); assert.ok(f.at > 0); assert.ok(f.freshness); }
  const t = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(t, /H\.api\('\/market\/overview\/leveraged'\)/); assert.match(t, /<p class="banner warn" role="note"><b>High risk\.<\/b>/); assert.match(t, /<ul class="letflist"/);
  assert.match(t, /const ranked = \(\) => L\.groups\.flatMap\(.*\)\.sort\(byMove\);/, "ranked by today's move");
  assert.match(t, /const byMove = \(a, b\) => \(b\.changePct \?\? -1e9\) - \(a\.changePct \?\? -1e9\);/, 'biggest gain first, no price last');
  assert.match(t, /let mode = 'move';/, 'ranked is the default');
});
