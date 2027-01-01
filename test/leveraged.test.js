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

// LETF-02: 50 more funds in numbered pages, behind the switch "More leveraged ETFs" (on for members since 2026-12-31).
test('the longer list: 71 funds, each once, every one in a group; a symbol added twice keeps its first entry', () => {
  assert.equal(L.MORE.length, 50); assert.equal(L.ALL.length, 71); assert.equal(new Set([...L.LEVERAGED, ...L.MORE].map(x => x[0])).size, 71, 'no duplicates');
  for (const [s, name, lev, und, g] of L.MORE) { assert.ok([2, 3, -2, -3].includes(lev), s); assert.ok(und.length > 3 && name.length > 8, s); assert.ok(L.GROUPS.includes(g), s); assert.equal(lev < 0, /Bear|Short/.test(name), `${s}: the name and the sign agree`); }
  for (const [g, n] of [['Bonds', 4], ['Commodities', 11], ['International', 4], ['Other sectors', 4], ['Single stocks', 5]]) assert.equal(L.ALL.filter(x => x[4] === g).length, n, g);
  const twice = L.firstOnly([...L.ALL, ['TSLL', 'Another name', 3, 'x', 'Bonds']]).filter(x => x[0] === 'TSLL'); assert.equal(twice.length, 1); assert.equal(twice[0][2], 2);
  assert.match(L.RISK_NOTE, /single stock/); assert.doesNotMatch(L.RISK_NOTE_INDEX, /single stock/);
});

test('the switch: off is the card as it was; on gives every fund in order of the move, with prices for the first page', async () => {
  const m = srv.client(); await m.signup('letf-member@example.com');
  assert.equal((await m('/market/overview/leveraged')).body.groups.flatMap(g => g.funds).length, 71, 'on for members until the owner turns it off');
  assert.equal((await c('/admin/broker-tools/moreLetfs', { on: false }, 'PUT')).status, 200);
  const off = (await m('/market/overview/leveraged')).body; assert.equal(off.groups.flatMap(g => g.funds).length, 21); assert.equal(off.order, undefined); assert.equal(off.risk, L.RISK_NOTE_INDEX);
  assert.ok((await c('/market/overview/leveraged')).body.order, 'the owner can try it first');
  assert.equal((await m('/admin/broker-tools/moreLetfs', { on: true }, 'PUT')).status, 403);
  assert.equal((await c('/admin/broker-tools/moreLetfs', { on: true }, 'PUT')).status, 200);
  const on = (await m('/market/overview/leveraged')).body, funds = on.groups.flatMap(g => g.funds);
  assert.equal(funds.length, 71); assert.deepEqual([...on.order].sort(), L.ALL.map(x => x[0]).sort()); assert.equal(on.page, 20); assert.equal(on.risk, L.RISK_NOTE);
  assert.ok(funds.filter(f => f.price != null).every(f => on.order.indexOf(f.symbol) < 20), 'prices only for the first page');
  await c('/admin/broker-tools/moreLetfs', { on: false }, 'PUT'); assert.equal((await m('/market/overview/leveraged')).body.order, undefined);
  assert.equal((await import('../src/trading/riskpreview.js')).leverageOf('TSLL'), 2, 'the order review counts a new fund at its multiple');
});
