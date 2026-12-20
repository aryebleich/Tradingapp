// The leveraged ETF trio (LEV-08): the picker, the trailing stop, and a whole day with fake market data:
// 9:35 buys three, a 7% trailing stop sells one, cancels its 15:30 close, bans it and buys a different fund with
// the full buying power; at 15:30 each stop is cancelled first, then the position closes. Plus the routes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const T3 = await import('../src/trading/levtrio.js');
const { nyAt } = await import('../src/core/time.js');

const row = (symbol, u, o = {}) => ({ symbol, u, lev: 3, price: 50, changePct: 2, dollarVol: 50e6, pace: 1.5, vwap: 49, gap: 0.1, ...o });
const ROWS = [
  row('TQQQ', 'QQQ', { dollarVol: 900e6, changePct: 3 }), row('QLD', 'QQQ', { dollarVol: 100e6 }), row('SOXL', 'SOXX', { dollarVol: 700e6, changePct: 5, pace: 3 }),
  row('UPRO', 'SPY', { dollarVol: 300e6 }), row('TNA', 'IWM', { dollarVol: 80e6 }), row('LABU', 'XBI', { dollarVol: 60e6 }),
  row('SQQQ', 'QQQ', { changePct: -3 }), row('FAS', 'XLF', { price: 40, vwap: 45 }), row('TINY', 'X', { dollarVol: 1e5 }), row('ODD', 'Y', { gap: 6 }),
];

test('picker: up on the day, above VWAP, liquid, tracks its index; one per underlying; banned funds skipped', () => {
  const p = T3.pickTrio(ROWS);
  assert.equal(p.length, 3);
  assert.deepEqual(new Set(p.map(x => x.u)).size, 3);
  for (const x of p) assert.ok(!['SQQQ', 'FAS', 'TINY', 'ODD'].includes(x.symbol), x.symbol);
  assert.ok(p.some(x => x.symbol === 'SOXL'));
  assert.match(p[0].why, /today/);
  const q = T3.pickTrio(ROWS, { exclude: ['SOXL', 'TQQQ'], held: ['UPRO'], n: 1 });
  assert.equal(q.length, 1);
  assert.ok(!['SOXL', 'TQQQ', 'UPRO', 'QLD'].includes(q[0].symbol) || q[0].symbol === 'QLD');
  assert.deepEqual(T3.pickTrio([]), []);
});

test('trailing stop: follows the high, sells at 7% below it', () => {
  let t = T3.trail({ entry: 100, peak: 100 }, 110);
  assert.equal(t.peak, 110); assert.equal(t.stop, 102.3); assert.equal(t.hit, false);
  t = T3.trail({ entry: 100, peak: 110 }, 102.3);
  assert.equal(t.hit, true);
  assert.equal(T3.trail({ entry: 100, peak: 100 }, 94).hit, false);
  assert.equal(T3.trail({ entry: 100, peak: 100 }, 93).hit, true);
});

// ---------- a day with fake data ----------
const { app } = await import('../server.js');
const { one } = await import('../src/core/db.js');
let server, base, cookie = '', uid;
const call = async (path, body, method) => {
  const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
};
before(async () => {
  await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); });
  await call('/auth/register', { email: 'lev-trio@example.com', password: 'Str0ngPassword1', agree: true });
  uid = (await one('SELECT id FROM users WHERE email = ?', 'lev-trio@example.com')).id;
});
after(() => server?.close());

function fakeWorld() {
  const prices = new Map(ROWS.map(r => [r.symbol, r.price])), held = new Map(), orders = [];
  let cash = 30000;
  return {
    prices, orders,
    deps: {
      scan: async () => ({ rows: ROWS.map(r => ({ ...r, price: prices.get(r.symbol) })), session: 'open', at: Date.now() }),
      price: async s => prices.get(s),
      place: async o => { orders.push(o); const px = prices.get(o.symbol), v = o.qty * px; if (o.side === 'buy') { cash -= v; held.set(o.symbol, (held.get(o.symbol) || 0) + o.qty); } else { cash += v; held.set(o.symbol, (held.get(o.symbol) || 0) - o.qty); } return { id: 'x' + orders.length }; },
      summary: async () => ({ cash, equity: cash, positions: [...held].filter(([, q]) => q > 0).map(([symbol, qty]) => ({ symbol, qty })) }),
      notify: async () => {},
    },
    cash: () => cash,
  };
}

test('a whole day: 9:35 buy, a trailing stop with its replacement, the 15:30 close with stops cancelled first', async () => {
  const DAY = '2026-12-16', at = (h, m) => nyAt(DAY, h * 60 + m), W = fakeWorld();
  await call('/levtrio', { enabled: true }, 'PUT');
  // Before 9:35 nothing happens.
  let S = await T3.step(uid, at(9, 31), { deps: W.deps });
  assert.equal(S.phase, 'idle');
  S = await T3.step(uid, at(9, 35), { deps: W.deps });
  assert.equal(S.phase, 'bought');
  const first = S.positions.map(p => p.symbol);
  assert.equal(first.length, 3);
  assert.equal(S.account, 'paper');
  assert.ok(S.positions.every(p => p.closeScheduled && p.stopActive));
  // The first fund rises to 60, then falls 7% from there: stopped, close cancelled, banned, replaced with all the cash.
  const victim = first[0];
  W.prices.set(victim, 60); await T3.step(uid, at(10, 0), { deps: W.deps });
  W.prices.set(victim, 55.7);
  S = await T3.step(uid, at(10, 30), { deps: W.deps });
  const v = S.positions.find(p => p.symbol === victim);
  assert.equal(v.status, 'stopped');
  assert.equal(v.closeScheduled, false);
  assert.equal(v.peak, 60);
  assert.ok(S.banned.includes(victim));
  const open = S.positions.filter(p => p.status === 'open');
  assert.equal(open.length, 3);
  const repl = open.at(-1);
  assert.ok(!first.includes(repl.symbol), 'a different fund');
  assert.ok(W.cash() < 60, 'the full buying power went into the replacement');
  // The stopped fund never comes back the same day.
  assert.ok(!S.positions.slice(3).some(p => p.symbol === victim));
  // 15:30: each stop is cancelled, then the position closes.
  S = await T3.step(uid, at(15, 30), { deps: W.deps });
  assert.equal(S.phase, 'closed');
  assert.ok(S.positions.every(p => p.status !== 'open' && !p.stopActive));
  const logs = S.log.map(x => x.msg).join('\n');
  for (const sym of open.map(p => p.symbol)) assert.ok(logs.indexOf(`${sym}: trailing stop cancelled for the close`) < logs.indexOf(`${sym}: closed at`), sym);
  const sells = W.orders.filter(o => o.side === 'sell').map(o => o.symbol);
  assert.equal(sells.length, 4);
  // A tick after the close changes nothing.
  const n = W.orders.length; await T3.step(uid, at(15, 34), { deps: W.deps }); assert.equal(W.orders.length, n);
});

test('routes: sign-in, settings validated, real money needs the site gate, a run by hand and close', async () => {
  const r0 = await fetch(base + '/api/levtrio'); assert.equal(r0.status, 401);
  let r = await call('/levtrio');
  assert.equal(r.status, 200);
  assert.equal(r.body.account, 'paper');
  assert.match(r.body.risk, /reset daily/);
  assert.equal((await call('/levtrio', { trailPct: 3 }, 'PUT')).status, 400);
  assert.equal((await call('/levtrio', { trailPct: 10 }, 'PUT')).body.config.trailPct, 10);
  await call('/levtrio', { trailPct: 7 }, 'PUT');
  r = await call('/levtrio/live', { account: 'alpaca', password: 'Str0ngPassword1' });
  assert.ok([409, 403].includes(r.status), String(r.status)); // the site gate is off by default
  // Close with nothing open.
  assert.equal((await call('/levtrio/close', {})).status, 409);
});
