// MOMO-01: momentum ranking and managed practice positions. The ranking combines the 12-1 month
// return, the 3-month return and the distance from the 52-week high; the plan buys the top N in an
// uptrend on the practice account only, trails the stop, and sells at the stop, the target or when a
// name leaves the top 2N.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { serve } = await import('./client.js');
const { nyAt } = await import('../src/core/time.js');
const D = await import('../src/core/db.js');
const M = await import('../src/market/momentum.js');

const grow = (n, g) => Array.from({ length: n }, (_, i) => 100 * Math.pow(1 + g, i) * (1 + 0.003 * Math.sin(i)));

test('measures: returns, distance from the high, trend; too little history', () => {
  const m = M.measures(grow(300, 0.002));
  assert.ok(m.r12_1 > 50 && m.r3 > 10); assert.ok(m.offHigh <= 0 && m.offHigh > -2); assert.equal(m.uptrend, true); assert.ok(m.vol > 0);
  const d = M.measures(grow(300, -0.002));
  assert.ok(d.r12_1 < 0); assert.equal(d.uptrend, false);
  assert.equal(M.measures(grow(200, 0.01)), null);
});

test('rank: the strongest first, unranked rows last', () => {
  const rows = [['A', 0.003], ['B', 0.001], ['C', -0.001], ['D', 0.002]].map(([s, g]) => ({ symbol: s, ...M.measures(grow(300, g)) }));
  const r = M.rank([...rows, { symbol: 'X', r12_1: null, why: 'No market prices' }]);
  assert.deepEqual(r.map(x => x.symbol), ['A', 'D', 'B', 'C', 'X']);
  assert.deepEqual(r.map(x => x.rank), [1, 2, 3, 4, null]);
  assert.ok(r[0].score > r[3].score && r[0].score <= 100);
});

test('cleanPlan clamps every number and the list', () => {
  assert.deepEqual(M.cleanPlan({ enabled: 'yes', universe: 'nope', topN: 50, perUsd: 5, stopPct: 90, targetPct: 1 }),
    { enabled: false, universe: 'mega', topN: 10, perUsd: 100, stopPct: 30, targetPct: 5 });
  assert.equal(M.cleanPlan({ enabled: true }).enabled, true);
});

test('decide: trailing stop, target, rank exit', () => {
  const plan = { topN: 3, stopPct: 10 }, tr = { entry: 100, high: 100, stop: 90, target: 120 };
  let d = M.decide(tr, 110, { rank: 1, uptrend: true }, plan);
  assert.equal(d.why, null); assert.equal(d.high, 110); assert.equal(d.stop, 99);
  assert.equal(M.decide({ ...tr, high: 110, stop: 99 }, 98, { rank: 1, uptrend: true }, plan).why, 'stop');
  assert.equal(M.decide(tr, 121, { rank: 1, uptrend: true }, plan).why, 'target');
  assert.equal(M.decide(tr, 101, { rank: 7, uptrend: true }, plan).why, 'rank');
  assert.equal(M.decide(tr, 101, { rank: 2, uptrend: false }, plan).why, 'rank');
  assert.equal(M.decide(tr, 101, null, plan).why, null); // plan off: only the stop and the target
});

test('runMomentum: buys the top N in an uptrend on the practice account, then manages them', async () => {
  await D.ready;
  const t = nyAt('2026-11-24', 600); // a Tuesday, 10:00 New York time
  const uid = Number((await D.run("INSERT INTO users (email, pass_hash, created_at, role) VALUES ('momo-run@example.com', 'x', ?, 'admin')", t)).lastInsertRowid);
  await D.run('INSERT INTO momo_plans (user_id, json) VALUES (?, ?)', uid, JSON.stringify({ enabled: true, universe: 'mega', topN: 2, perUsd: 1000, stopPct: 10, targetPct: 20 }));
  let list = [{ symbol: 'AAA', rank: 1, uptrend: true }, { symbol: 'BBB', rank: 2, uptrend: false }, { symbol: 'CCC', rank: 3, uptrend: true }];
  const prices = { AAA: 100, BBB: 50, CCC: 40 }, orders = [];
  const deps = { ranking: async () => list, lastPrice: async s => prices[s], placeOrder: async (u, acct, o, src) => { orders.push({ u, acct, ...o, src }); return {}; } };
  assert.equal(await M.runMomentum(nyAt('2026-11-21', 600), deps), 0, 'nothing on a Saturday');
  await M.runMomentum(t, deps);
  // Only AAA: BBB is not in an uptrend, CCC is outside the top 2.
  assert.deepEqual(orders.map(o => [o.symbol, o.side, o.qty, o.acct, o.src]), [['AAA', 'buy', 10, 'paper', 'momentum']]);
  const [tr] = await D.all("SELECT * FROM momo_trades WHERE user_id = ? AND status = 'open'", uid);
  assert.equal(tr.stop, 90); assert.equal(tr.target, 120);
  // The price rises: the stop follows. Then it drops out of the top 4: sold.
  prices.AAA = 110; await M.runMomentum(t + 300e3, deps);
  assert.equal((await D.one('SELECT stop FROM momo_trades WHERE id = ?', tr.id)).stop, 99);
  list = [{ symbol: 'CCC', rank: 1, uptrend: true }, { symbol: 'AAA', rank: 6, uptrend: true }];
  await M.runMomentum(t + 600e3, deps);
  const after = await D.one('SELECT status, note, exit_price FROM momo_trades WHERE id = ?', tr.id);
  assert.deepEqual([after.status, after.note, after.exit_price], ['closed', 'rank', 110]);
  assert.ok(orders.some(o => o.symbol === 'AAA' && o.side === 'sell' && o.acct === 'paper'));
  assert.ok(orders.some(o => o.symbol === 'CCC' && o.side === 'buy' && o.qty === 25), 'the new leader is bought');
  // Switched off: no new buys, but stops still work.
  await D.run('UPDATE momo_plans SET json = ? WHERE user_id = ?', JSON.stringify({ enabled: false, topN: 2, stopPct: 10, targetPct: 20 }), uid);
  const n = orders.length; prices.CCC = 30; await M.runMomentum(t + 900e3, deps);
  assert.deepEqual(orders.slice(n).map(o => [o.symbol, o.side]), [['CCC', 'sell']]);
});

test('routes: ranking for everyone, managed positions for paid plans only', async () => {
  const s = await serve();
  try {
    assert.equal((await s.client()('/momentum')).status, 401);
    const admin = s.client(); await admin.signup('momo-owner@example.com');
    await D.run("UPDATE users SET role = 'admin' WHERE email = 'momo-owner@example.com'"); // paid (another test in this file made the first account)
    const free = s.client(); await free.signup('momo-free@example.com');
    const r = await free('/momentum?universe=etfs');
    assert.equal(r.status, 200); assert.equal(r.body.universe, 'etfs'); assert.equal(r.body.lists.length, 4);
    assert.ok(r.body.rows.every(x => x.rank == null), 'sample prices are never ranked'); assert.match(r.body.note, /not what will/);
    const p = await free('/momentum/plan');
    assert.equal(p.body.paid, false); assert.equal(p.body.account, 'paper'); assert.equal(p.body.plan.enabled, false);
    assert.equal((await free('/momentum/plan', { enabled: true })).status, 402);
    assert.equal((await free('/momentum/plan', { enabled: false, topN: 3 })).status, 200);
    const on = await admin('/momentum/plan', { enabled: true, topN: 99, universe: 'dow30' });
    assert.equal(on.status, 200); assert.equal(on.body.plan.topN, 10); assert.equal(on.body.plan.universe, 'dow30');
    assert.equal((await admin('/momentum/trades/999999/close', {})).status, 404);
  } finally { s.close(); }
});
