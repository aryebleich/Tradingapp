// The day trading hub (DAY-01): the tilt meter, the day-trade counter, the plan check, achievements for
// discipline only, and the routes (sign-in, validation, a plan the member asked to be held to blocks buys).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const D = await import('../src/trading/daycoach.js');
const { nyAt, nyTime } = await import('../src/core/time.js');
const { app } = await import('../server.js');

// A fixed weekday at 10:00 New York time, and fills around it.
const DAY = '2026-12-16', at = m => nyAt(DAY, 9 * 60 + 30 + m), T = at(60);
let id = 0;
const fill = (side, sym, qty, price, t, account = 'paper') => ({ id: ++id, side, symbol: sym, qty, price, at: t, account, source: 'web' });

test('tilt: calm with no trades; hot after quick, bigger re-entries and a loss streak', () => {
  assert.equal(D.tilt([], { t: T }).level, 'calm');
  const f = [
    fill('buy', 'AAA', 10, 10, nyAt('2026-12-15', 600)), fill('sell', 'AAA', 10, 10.1, nyAt('2026-12-15', 610)), // yesterday, usual size $100
    fill('buy', 'BBB', 10, 10, at(0)), fill('sell', 'BBB', 10, 9, at(5)),
    fill('buy', 'BBB', 10, 9, at(7)), fill('sell', 'BBB', 10, 8, at(9)),
    fill('buy', 'CCC', 40, 8, at(11)), fill('sell', 'CCC', 40, 7, at(14)),
    fill('buy', 'CCC', 50, 7, at(16)),
  ];
  const r = D.tilt(f, { t: T, lossLimit: 100 });
  assert.equal(r.level, 'hot');
  assert.ok(r.signs.some(s => s.key === 'soon'));
  assert.ok(r.signs.some(s => s.key === 'bigger'));
  assert.ok(r.signs.some(s => s.key === 'streak'));
  assert.ok(r.signs.some(s => s.key === 'limit'));
  assert.equal(r.today.losses, 3);
  assert.ok(r.score <= 100);
});

test('day trades: counted per real account over the last 5 trading days', () => {
  const f = [fill('buy', 'X', 1, 1, at(0), 'alpaca'), fill('sell', 'X', 1, 1, at(1), 'alpaca'), fill('buy', 'Y', 1, 1, at(2), 'alpaca'), fill('buy', 'Z', 1, 1, at(0), 'paper'), fill('sell', 'Z', 1, 1, at(3), 'paper'),
    fill('buy', 'W', 1, 1, nyAt('2026-12-01', 600), 'alpaca'), fill('sell', 'W', 1, 1, nyAt('2026-12-01', 610), 'alpaca')];
  assert.equal(D.dayTrades(f, 'alpaca', T), 1);
  assert.equal(D.dayTrades(f, 'paper', T), 1);
});

test('plan: validated; blocks only when held, never selling', () => {
  assert.throws(() => D.cleanPlan({ stopAt: '25:00' }), /HH:MM/);
  assert.throws(() => D.cleanPlan({ maxTrades: -1 }), /0 to 200/);
  const p = D.cleanPlan({ maxTrades: 2, maxLosers: 2, stopAt: '11:30', rule: ' stop  first ', hold: true });
  assert.equal(p.rule, 'stop first');
  assert.equal(D.planBlock({ ...p, hold: false }, { buysToday: 9 }), null);
  assert.match(D.planBlock(p, { buysToday: 2, t: T }), /at most 2 trades/);
  assert.match(D.planBlock(p, { buysToday: 0, losersToday: 2, t: T }), /losing trades/);
  assert.match(D.planBlock(p, { t: nyAt(DAY, 12 * 60) }), /after 11:30/);
  assert.equal(D.planBlock(p, { buysToday: 1, t: T }), null);
  assert.throws(() => D.cleanReview({ score: 9 }), /1 to 5/);
});

test('achievements reward discipline, never trade counts or profit', () => {
  const none = D.badges({});
  assert.equal(none.earned, 0);
  for (const b of D.BADGES) assert.doesNotMatch(`${b.name} ${b.how}`, /profit|\bwin\b|\bmoney\b|most trades/i);
  const days = ['2026-12-14', '2026-12-15', '2026-12-16'].map(day => ({ day, plan: { hold: true }, review: { score: 4, kept: true } }));
  const r = D.badges({ days, fills: [], notes: 12 });
  const got = new Set(r.list.filter(b => b.earned).map(b => b.key));
  for (const k of ['first-plan', 'held', 'review-1', 'journal-10']) assert.ok(got.has(k), k);
  assert.ok(!got.has('plans-5'));
});

// ---------- the routes ----------
let server, base, cookie = '';
const call = async (path, body, method) => {
  const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
};
before(async () => {
  await (await import('./prices-fixture.js')).seedPrices();
  await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); });
});
after(() => server?.close());

test('routes: sign-in needed; plan and review saved; a held plan blocks buys', async () => {
  assert.equal((await call('/daycoach')).status, 401);
  await call('/auth/register', { email: 'day-coach@example.com', password: 'Str0ngPassword1', agree: true });
  let r = await call('/daycoach');
  assert.equal(r.status, 200);
  assert.equal(r.body.tilt.level, 'calm');
  assert.equal(r.body.planSaved, false);
  assert.equal((await call('/daycoach/plan', { stopAt: 'soon' }, 'PUT')).status, 400);
  r = await call('/daycoach/plan', { maxTrades: 0, stopAt: '00:00', rule: '<b>stop</b>', hold: true }, 'PUT');
  assert.equal(r.status, 200);
  r = await call('/daycoach');
  assert.equal(r.body.plan.rule, '<b>stop</b>'); // stored as text; the page escapes it
  assert.match(r.body.block, /no new buys after 00:00/);
  assert.ok(r.body.badges.list.find(b => b.key === 'held').earned);
  // The order check refuses a buy (every source) and lets a sell through to the next checks.
  const risk = await import('../src/trading/risk.js');
  const { one } = await import('../src/core/db.js');
  const uid = (await one('SELECT id FROM users WHERE email = ?', 'day-coach@example.com')).id;
  const deps = { summarize: async () => ({ equity: 100000, positions: [] }), price: async () => 10 };
  await assert.rejects(risk.checkOrder(uid, 'paper', { symbol: 'AAPL', side: 'buy', qty: 1 }, 'bot', deps), /day plan/);
  await risk.checkOrder(uid, 'paper', { symbol: 'AAPL', side: 'sell', qty: 1 }, 'web', deps);
  assert.equal((await call('/daycoach/review', { score: 6 }, 'PUT')).status, 400);
  r = await call('/daycoach/review', { score: 4, kept: true, lesson: 'waited for my setup' }, 'PUT');
  assert.equal(r.status, 200);
  r = await call('/daycoach');
  assert.equal(r.body.review.score, 4);
  assert.equal(r.body.badges.streak, 1);
  assert.equal(nyTime().day, r.body.day);
  // The chip's light answer (DAY-02): level, day trades left, the held plan's refusal.
  r = await call('/daycoach?lite=1');
  assert.equal(r.status, 200);
  assert.equal(r.body.level, 'calm');
  assert.ok(Array.isArray(r.body.pdt));
  assert.match(r.body.block, /day plan/);
  assert.equal(r.body.badges, undefined);
});
