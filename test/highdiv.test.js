// HOME-02E: the high-dividend paper strategy. The rules (safety before yield, sector limit, who leaves and why),
// the book (equal parts, costs, dividends, splits, no price = no trade), the monthly run and the daily value on
// a mock data server, each done once, and the page and copy routes.
import http from 'node:http';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
let px = {}, corp = {}, down = false;
const mock = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), send = (c, b) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(b)); };
  if (down) return send(500, {});
  const syms = (u.searchParams.get('symbols') || '').split(',');
  if (u.pathname === '/v2/stocks/snapshots') return send(200, Object.fromEntries(syms.filter(s => px[s]).map(s => [s, { latestTrade: { p: px[s] }, dailyBar: { c: px[s] }, prevDailyBar: { c: px[s] } }])));
  if (u.pathname === '/v1/corporate-actions') return send(200, { corporate_actions: Object.fromEntries(Object.entries(corp).map(([k, v]) => [k, v.filter(x => syms.includes(x.symbol))])) });
  send(404, {});
});
await new Promise(r => mock.listen(0, r)); after(() => mock.close());
Object.assign(process.env, { ALPACA_DATA_URL: `http://localhost:${mock.address().port}`, ALPACA_KEY_ID: 'PKTEST', ALPACA_SECRET: 'x'.repeat(20) });
const { run, one, all } = await import('../src/core/db.js');
const { serve } = await import('./client.js');
const M = await import('../src/trading/highdiv.js');

const row = (symbol, o = {}) => ({ symbol, name: symbol + ' Inc', kind: 'stock', price: 50, yield: 4, growth: 3, payout: 50, profitable: 1, market_cap: 1e10, freq: 'quarterly', safety: 90, ...o });
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('only safe, covered dividends qualify, and unknown figures never pass', () => {
  assert.equal(M.whyNot(row('A')), null);
  for (const [o, why] of [[{ kind: 'fund' }, /Not a company/], [{ payout: null }, /Not enough/], [{ safety: null }, /Not enough/], [{ growth: -30 }, /cut 30%/], [{ profitable: 0 }, /profit/], [{ safety: 65 }, /score 65/], [{ payout: 95 }, /95%/], [{ yield: 2 }, /too low/], [{ yield: 14 }, /warning/], [{ market_cap: null }, /small/], [{ price: 3 }, /\$5/], [{ freq: 'annual' }, /monthly or quarterly/]]) assert.match(M.whyNot(row('A', o)), why);
  assert.equal(M.whyNot(row('A', { safety: 65, payout: 85 }), true), null, 'a held stock gets a little room');
  assert.match(M.whyNot(row('A', { safety: 55 }), true), /55/); assert.match(M.whyNot(undefined, true), /No longer/);
});

test('safety comes before yield, a sector is limited, and held stocks keep their place', () => {
  const rows = [row('HIGH', { yield: 9, safety: 75 }), row('SAFE', { yield: 3.1, safety: 100 }), ...['B1', 'B2', 'B3', 'B4'].map(s => row(s, { safety: 95 }))];
  const bank = { B1: 'Financials', B2: 'Financials', B3: 'Financials', B4: 'Financials' };
  assert.deepEqual(M.choose(rows, [], bank).map(p => p.symbol), ['SAFE', 'B1', 'B2', 'B3', 'HIGH']);
  const many = Array.from({ length: 20 }, (_, i) => row('S' + String(i).padStart(2, '0')));
  assert.equal(M.choose(many).length, 15);
  assert.ok(M.choose([...many, row('OLD', { safety: 62 })], ['OLD']).some(p => p.symbol === 'OLD'), 'held and still fine: stays');
  assert.equal(M.choose([row('X', { name: 'Same Co' }), row('Y', { name: 'Same Co' })]).length, 1, 'one share class of a company');
});

test('the book buys equal parts, pays costs, never spends more than it has, and skips a missing price', () => {
  const many = Array.from({ length: 15 }, (_, i) => row('S' + i)), p = Object.fromEntries([...many.map(r => [r.symbol, 50]), ['SPY', 500], ['SCHD', 25]]);
  const x = M.rebalance(M.newBook(), many, p, '2026-12-01');
  assert.equal(x.trades.length, 15); assert.ok(x.book.cash > 0); near(x.trades[0].value, 10000 * 0.995 / 15); near(M.equity(x.book), 10000 - x.costs); near(x.costs, 9950 * 0.0005);
  near(x.book.bench.SPY.qty, 20); near(x.book.bench.SCHD.qty, 400);
  const p2 = { ...p, S0: 60 }; delete p2.S1;
  const y = M.rebalance(x.book, many.filter(r => r.symbol !== 'S2' && r.symbol !== 'S1'), p2, '2027-01-04', { S2: 'Dividend cut 40%' });
  assert.ok(!y.book.hold.S2); assert.equal(y.trades.find(t => t.symbol === 'S2').why, 'Dividend cut 40%');
  near(y.book.hold.S1.qty, x.book.hold.S1.qty, 1e-9); assert.ok(!y.trades.some(t => t.symbol === 'S1'), 'no price: left alone');
  assert.ok(y.trades.some(t => t.symbol === 'S0' && t.side === 'sell'), 'the winner goes back to its part'); assert.ok(y.book.cash >= 0);
  near(y.book.bench.SPY.qty, 20, 1e-9);
});

test('dividends are paid once to the shares held, and a split changes the count, not the value', () => {
  const b = { cash: 100, hold: { A: { qty: 10, px: 100, cost: 80, divs: 0 } }, bench: { SPY: { qty: 20, px: 500 } } }, seen = new Set();
  const ca = { cash_dividends: [{ symbol: 'A', rate: 0.5, ex_date: '2026-12-10' }, { symbol: 'A', rate: 9, ex_date: '2026-12-01' }, { symbol: 'A', rate: 9, ex_date: '2026-12-20' }, { symbol: 'Z', rate: 1, ex_date: '2026-12-10' }, { symbol: 'SPY', rate: 5, ex_date: '2026-12-10' }], forward_splits: [{ symbol: 'A', new_rate: 2, old_rate: 1, ex_date: '2026-12-10' }] };
  const x = M.applyEvents(b, ca, '2026-12-01', '2026-12-15', seen);
  near(x.book.hold.A.qty, 20); near(x.book.hold.A.px, 50); near(x.book.hold.A.cost, 40); near(x.book.cash, 110); near(x.book.hold.A.divs, 10);
  near(x.book.bench.SPY.qty, 20.2); assert.equal(x.events.length, 3);
  assert.equal(M.applyEvents(x.book, ca, '2026-12-01', '2026-12-15', seen).events.length, 0, 'counted once');
  assert.equal(b.hold.A.qty, 10, 'the input is not changed');
});

test('monthly results count from the start value, and the largest fall is from a high', () => {
  const nav = [{ day: '2026-12-24', equity: 10100, spy: 10000, schd: null, divs: 5 }, { day: '2026-12-31', equity: 9900, spy: 10200, schd: null, divs: 0 }, { day: '2027-01-29', equity: 10395, spy: 10098, schd: null, divs: 30 }];
  assert.deepEqual(M.monthly(nav), [{ month: '2026-12', ret: -1, spy: 2, schd: null, divs: 5, value: 9900 }, { month: '2027-01', ret: 5, spy: -1, schd: null, divs: 30, value: 10395 }]);
  const r = M.record(nav); assert.equal(r.fall, -1.98); assert.equal(r.divs, 35); assert.equal(r.ret, 3.95); assert.equal(M.record([]), null);
});

// ---------- the job and the routes ----------
const at = (d, hm) => Date.parse(`${d}T${hm}:00-05:00`);
const put = (r, t) => run('INSERT OR REPLACE INTO div_scan (symbol, name, kind, price, dps, yield, growth, payments, freq, payout, profitable, market_cap, safety, warn, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)', r.symbol, r.name, r.kind, r.price, 2, r.yield, r.growth, 4, r.freq, r.payout, r.profitable, r.market_cap, r.safety, t);
test('the month runs once in the session, the day is valued once after the close, and bad data means no trade', async () => {
  const D1 = '2026-12-01', rows = [row('KO', { safety: 100 }), row('PG', { safety: 95 }), row('JNJ')];
  for (const r of rows) await put(r, at(D1, '05:00'));
  px = { KO: 50, PG: 100, JNJ: 200 };
  assert.equal(await M.tick(at(D1, '09:45')), 0, 'before 10:30');
  await M.tick(at(D1, '10:45')); assert.equal((await all('SELECT * FROM hdiv_runs')).length, 0, 'no benchmark prices: no trade');
  px.SPY = 500; px.SCHD = 25;
  assert.equal(await M.tick(at('2026-12-08', '11:00')), 0, 'a stale list: no trade');
  down = true; await assert.rejects(M.tick(at(D1, '11:00'))); down = false; assert.equal((await all('SELECT * FROM hdiv_runs')).length, 0);
  assert.equal(await M.tick(at(D1, '11:15')), 3);
  assert.equal(await M.tick(at(D1, '11:45')), 0, 'once a month');
  assert.equal(await M.tick(at(D1, '16:20')), 1); assert.equal(await M.tick(at(D1, '16:50')), 0, 'once a day');
  px.KO = 55; corp = { cash_dividends: [{ symbol: 'KO', rate: 0.5, ex_date: '2026-12-02' }] };
  assert.equal(await M.tick(at('2026-12-02', '16:20')), 1); assert.equal(await M.tick(at('2026-12-03', '16:20')), 1);
  const nav = await all('SELECT * FROM hdiv_nav ORDER BY day'), q = 9950 / 15 / 50;
  assert.equal(nav.length, 3); near(nav[1].divs, q * 0.5); near(nav[2].divs, 0); near(nav[1].equity - nav[0].equity, q * 5 + q * 0.5, 0.02);
  // Two processes at once: one book, one row.
  await Promise.allSettled([M.runMark('2026-12-04', at('2026-12-04', '16:20')), M.runMark('2026-12-04', at('2026-12-04', '16:20'))]);
  assert.equal((await all("SELECT * FROM hdiv_nav WHERE day = '2026-12-04'")).length, 1);
  // Next month: KO cut its dividend, so it is sold, with the reason.
  await put(row('KO', { growth: -40, safety: 62 }), at('2027-01-04', '05:00')); for (const r of rows.slice(1)) await put(r, at('2027-01-04', '05:00'));
  await M.tick(at('2027-01-04', '10:45'));
  const r2 = await one("SELECT * FROM hdiv_runs WHERE month = '2027-01'"), sold = JSON.parse(r2.trades).find(t => t.symbol === 'KO');
  assert.equal(sold.side, 'sell'); assert.equal(sold.why, 'Dividend cut 40%'); assert.match(r2.note, /Sold: KO \(dividend cut 40%\)/); assert.equal(r2.ai, 0);
});

test('the page needs a sign-in, and a copy goes only to the practice account within its limits', async () => {
  const s = await serve();
  try {
    assert.equal((await fetch(s.base + '/api/highdiv')).status, 401);
    const c = s.client(), u = await c.signup('hdiv@example.com'), d = (await c('/highdiv')).body;
    assert.deepEqual(d.holdings.map(h => h.symbol).sort(), ['JNJ', 'PG']); assert.equal(d.months.length, 1); assert.equal(d.runs.length, 2); assert.ok(d.rules.length >= 5); assert.match(d.note, /not investment advice/);
    for (const dollars of [undefined, 'x', 100, 1e9]) assert.equal((await c('/highdiv/copy', { dollars })).status, 400);
    const r = await c('/highdiv/copy', { dollars: 1500, account: 'alpaca' }); assert.equal(r.status, 200); assert.equal(r.body.each, 100); assert.equal(r.body.placed.length + r.body.failed.length, 2);
    assert.equal((await all("SELECT * FROM fills WHERE user_id = ? AND account <> 'paper'", u.id)).length, 0);
  } finally { s.close(); }
});
