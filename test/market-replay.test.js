// REPLAY-01 and WATCH-01: replaying a past day or a closed trade, and the account alerts with the daily report.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { nyAt, nyTime, addDays } from '../src/core/time.js';
import { isTradingDay, earlyClose } from '../src/market/market-calendar.js';

// A full session (78 five-minute bars): a half day such as Dec 24 or the day after Thanksgiving is skipped.
const back = (d, n) => { do d = addDays(d, -1); while (!isTradingDay(d) || earlyClose(d) != null || --n > 0); return d; };
const DAY = back(nyTime().day, 4), OPEN = nyAt(DAY, 570); let down = false, asked = 0;
const five = Array.from({ length: 78 }, (_, i) => ({ t: new Date(OPEN + i * 300e3).toISOString(), o: 100 + i * 0.1, h: 100.3 + i * 0.1, l: 99.8 + i * 0.1, c: 100.1 + i * 0.1, v: 1000 }));
const mock = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); r.setHeader('content-type', 'application/json'); asked++;
  if (down) return r.writeHead(500).end('{}');
  if (!u.pathname.endsWith('/bars')) return r.end('{}');
  const s = u.searchParams.get('symbols'), daily = u.searchParams.get('timeframe') === '1Day', from = Date.parse(u.searchParams.get('start')), to = Date.parse(u.searchParams.get('end'));
  const bars = daily ? Array.from({ length: 80 }, (_, i) => ({ t: new Date(Date.parse(DAY + 'T05:00:00Z') - (79 - i) * 864e5).toISOString(), o: 90, h: 96, l: 88, c: 95, v: 9 })) : five;
  r.end(JSON.stringify({ bars: s === 'NONE' ? {} : { [s]: bars.filter(b => Date.parse(b.t) >= from && Date.parse(b.t) <= to + 864e5) }, next_page_token: null }));
}).listen(0); await new Promise(r => mock.once('listening', r));
Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: `http://127.0.0.1:${mock.address().port}` });
const { serve } = await import('./client.js'), M = await import('../src/trading/marketreplay.js'), W = await import('../src/wealth/accountwatch.js'), R = await import('../public/replay-core.js');
const { run, one } = await import('../src/core/db.js');
let srv, admin, c, other, me; before(async () => { srv = await serve(); admin = srv.client(); await admin.signup('mr-a@example.com'); c = srv.client(); me = await c.signup('mr@example.com'); other = srv.client(); await other.signup('mr-o@example.com'); });
after(() => { srv.close(); mock.close(); mock.closeAllConnections(); });

test('a past day loads with the close before it, and other days are refused in plain words', async () => {
  const d = (await c(`/market-replay?symbol=aapl&day=${DAY}`)).body; assert.equal(d.symbol, 'AAPL'); assert.equal(d.bars.length, 78); assert.equal(d.prevClose, 95);
  const n = asked; await other(`/market-replay?symbol=AAPL&day=${DAY}`); assert.equal(asked, n, 'a past day is read once for everyone');
  for (const [day, re] of [[nyTime().day, /before today/], ['2001-01-02', /last two years/], ['x', /Pick a day/]]) { const r = await c(`/market-replay?symbol=AAPL&day=${day}`); assert.equal(r.status, 400); assert.match(r.body.error, re); }
  assert.equal((await c(`/market-replay?symbol=%3Cb%3E&day=${DAY}`)).status, 400); assert.equal((await c(`/market-replay?symbol=NONE&day=${DAY}`)).status, 404);
  assert.equal((await srv.client()(`/market-replay?symbol=AAPL&day=${DAY}`)).status, 401);
  const s = await M.surprise(nyAt(addDays(DAY, 5), 600), () => 0); assert.equal(s.mystery, true); assert.equal(s.symbol, 'SPY');
  down = true; const r = await c(`/market-replay?symbol=MSFT&day=${DAY}`); down = false; assert.equal(r.status, 503); assert.match(r.body.error, /Try again in a minute/);
});

test('practice trades add up, and nothing is spent that is not there', () => {
  const bars = [100, 110, 99, 121].map(x => ({ c: x })); let s = R.buy(R.fresh(), 100, 0.5, 0); assert.equal(s.qty, 50); assert.equal(s.cash, 5000);
  s = R.buy(s, 110, 1, 1); assert.ok(Math.abs(s.cash) < 1e-9); assert.equal(R.buy(s, 110, 1, 1), s, 'no cash, no buy');
  s = R.sell(s, 121, 3); assert.equal(s.qty, 0); assert.equal(R.sell(s, 121, 3), s); const r = R.score(s, bars, 0, 3);
  assert.equal(r.value, 11550); assert.equal(r.hold, 21); assert.equal(r.buys, 2); assert.equal(s.trades.at(-1).pnl, 1550);
});

test('a member replays their own closed trade, never someone else\'s', async () => {
  const f = (side, qty, price, min) => run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'AAPL', ?, ?, ?, 'manual', ?)", me.id, side, qty, price, OPEN + min * 60e3);
  await f('buy', 10, 101, 60); await f('buy', 10, 102, 90); const id = Number((await f('sell', 20, 104, 240)).lastInsertRowid);
  const r = (await c('/market-replay/trade/' + id)).body; assert.equal(r.trade.qty, 20); assert.equal(r.trade.entry, 101.5); assert.equal(r.trade.pnl, 50); assert.equal(r.minutes, 5);
  assert.equal(Date.parse(five[12].t), r.bars[r.entryBar].t); assert.ok(r.exitBar > r.entryBar); assert.ok(r.during.bestPnl >= r.trade.pnl); assert.equal(r.adjusted, false);
  assert.equal((await other('/market-replay/trade/' + id)).status, 404); assert.equal((await c('/market-replay/trade/abc')).status, 404);
});

test('alerts come once when a level is crossed, and again only after the account recovered', () => {
  const s = { ...W.DEFAULTS, on: true }, sum = (equity, value, extra = {}) => ({ equity, positions: [{ symbol: 'AAPL', value }], ...extra }), o = { day: '2026-01-05', limit: 1000, name: 'Main' };
  let r = W.check(s, sum(10000, 1000), null, o); assert.deepEqual(r.alerts, []);
  r = W.check(s, sum(9150, 2600), r.state, o); assert.deepEqual(r.alerts.map(a => a.kind), ['position', 'loss']); assert.match(r.alerts[1].text, /down \$850 today. Your daily loss limit is \$1,000/);
  r = W.check(s, sum(8900, 2600), r.state, o); assert.deepEqual(r.alerts.map(a => a.kind), ['drop']); r = W.check(s, sum(8900, 2600), r.state, o); assert.equal(r.alerts.length, 0);
  r = W.check(s, sum(9900, 500), r.state, { ...o, day: '2026-01-06' }); assert.equal(r.state.start, 8900); r = W.check(s, sum(8950, 500), r.state, { ...o, day: '2026-01-06' }); assert.deepEqual(r.alerts.map(a => a.kind), ['drop']);
  assert.equal(W.check(s, sum(9000, 0, { lastEquity: 10000 }), null, o).alerts[0].kind, 'loss', 'the broker\'s own value of the day before is used when it gives one');
});

test('off until switched on; the report goes out once after the close and is part of Pro', async () => {
  const open = nyAt(DAY, 700), closed = nyAt(DAY, 1000), sent = [], send = async (id, m) => { sent.push({ id, ...m }); };
  const v = (await c('/account-watch')).body; assert.equal(v.settings.on, false); assert.equal(v.settings.report, false); assert.deepEqual(v.accounts.map(a => a.id), ['paper']);
  assert.equal(await W.runWatch(open, { send }), 0);
  assert.equal((await c('/account-watch', { on: true, accounts: ['alpaca:other'] }, 'PUT')).status, 400); assert.equal((await c('/account-watch', { on: true, report: true, accounts: ['paper'] }, 'PUT')).status, 402);
  assert.equal((await c('/account-watch', { on: true, posPct: 5, accounts: ['paper'] }, 'PUT')).status, 200);
  await run("INSERT INTO positions (user_id, account, symbol, qty, avg_price) VALUES (?, 'paper', 'AAPL', 200, 100)", me.id);
  await W.runWatch(open, { send }); assert.equal(sent.length, 1); assert.equal(sent[0].id, me.id); assert.match(sent[0].body, /AAPL is now \d+% of Your practice account/); await W.runWatch(open + 9e5, { send }); assert.equal(sent.length, 1);
  await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", me.id); assert.equal((await c('/account-watch', { on: true, report: true, accounts: ['paper'] }, 'PUT')).status, 200);
  await W.runWatch(closed, { send }); await W.runWatch(closed + 9e5, { send }); const rep = sent.filter(m => m.kind === 'reports'); assert.equal(rep.length, 1); assert.match(rep[0].body, /Your practice account: \$/); assert.match(rep[0].body, /Closed 2 trades for \$50\.00/);
  assert.equal((await one('SELECT COUNT(*) n FROM fills WHERE user_id = ?', me.id)).n, 3, 'no order was placed');
});
