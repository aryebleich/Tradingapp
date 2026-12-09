// REGIME-01: market regime and volatility analytics. Trend from the 50/200-day averages, the
// volatility phase from where today's 20-day range sits in the past year, support and resistance from
// repeated swing points, and a risk-on / risk-off read from SPY and sector breadth.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { serve } = await import('./client.js');
const R = await import('../src/market/regime.js');

// A steady climb with small, regular wiggles; then a flat, very quiet stretch; then wild swings.
const climb = n => Array.from({ length: n }, (_, i) => 100 * Math.pow(1.002, i) * (1 + 0.01 * Math.sin(i * 1.3)));
const fall = n => Array.from({ length: n }, (_, i) => 200 * Math.pow(0.998, i) * (1 + 0.01 * Math.sin(i * 1.3)));
const dates = n => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10));

test('pctRank and labelOf', () => {
  assert.equal(R.pctRank([1, 2, 3, 4], 2), 50);
  assert.equal(R.pctRank([], 1), null);
  assert.equal(R.labelOf('uptrend', 'compression', 50), 'Quiet uptrend');
  assert.equal(R.labelOf('downtrend', 'expansion', 50), 'Volatile downtrend');
  assert.equal(R.labelOf('sideways', 'normal', 20), 'Calm sideways market');
  assert.equal(R.labelOf('uptrend', 'normal', 60), 'Steady uptrend');
  assert.equal(R.labelOf('unknown', 'normal', 60), 'Not enough history');
});

test('regimeOf: uptrend, downtrend and too little history', () => {
  const up = R.regimeOf(climb(400), dates(400));
  assert.equal(up.enough, true); assert.equal(up.trend, 'uptrend'); assert.match(up.label, /uptrend$/);
  assert.ok(up.price > up.sma50 && up.sma50 > up.sma200);
  assert.match(up.explain, /above a rising 50-day average/);
  assert.match(up.note, /does not predict/);
  const down = R.regimeOf(fall(400), dates(400));
  assert.equal(down.trend, 'downtrend'); assert.ok(down.drawdown < -20);
  assert.deepEqual(R.regimeOf([1, 2, 3]), { enough: false, label: 'Not enough history', note: R.NOTE });
  assert.equal(R.regimeOf([...climb(50), NaN, -1, 0]).enough, false); // bad values are dropped
});

test('volatility phase: a quiet stretch is compression, a wild one expansion', () => {
  const base = climb(330);
  const quiet = [...base, ...Array.from({ length: 30 }, () => base[base.length - 1] * 1.0001)];
  assert.equal(R.volPhaseAt(quiet, quiet.length - 1).phase, 'compression');
  const wild = [...base, ...Array.from({ length: 25 }, (_, i) => base[base.length - 1] * (1 + (i % 2 ? 0.08 : -0.08) * (1 + i / 10)))];
  const v = R.volPhaseAt(wild, wild.length - 1);
  assert.equal(v.phase, 'expansion'); assert.ok(v.rvRank >= 90);
  const rq = R.regimeOf(quiet, dates(quiet.length));
  assert.equal(rq.phase, 'compression'); assert.match(rq.label, /^Quiet/);
  assert.ok(rq.since, 'the date the regime changed'); assert.ok(rq.from && rq.from !== rq.label);
});

test('levels: repeated turning points become support and resistance', () => {
  // Oscillates between about 90 and 110 for a year, ending at 100.
  const c = Array.from({ length: 300 }, (_, i) => 100 + 10 * Math.sin(i * Math.PI / 15));
  c.push(100);
  const L = R.levels(c);
  assert.ok(L.resistance.length >= 1 && L.support.length >= 1);
  assert.ok(Math.abs(L.resistance[0].price - 110) < 1.5); assert.ok(Math.abs(L.support[0].price - 90) < 1.5);
  assert.ok(L.resistance[0].touches >= 2 && L.resistance[0].distPct > 0 && L.support[0].distPct < 0);
  assert.deepEqual(R.levels(climb(30)), { support: [], resistance: [] });
});

test('marketRead: risk-on, risk-off, mixed and unknown', () => {
  const sec = (above, n = 11) => Object.keys(R.SECTORS).slice(0, n).map((s, i) => ({ symbol: s, enough: true, price: 100, sma50: i < above ? 90 : 110 }));
  const spy = (trend, phase = 'normal', drawdown = -2) => ({ symbol: 'SPY', enough: true, trend, phase, drawdown });
  let m = R.marketRead([spy('uptrend'), ...sec(9)]);
  assert.equal(m.risk, 'risk-on'); assert.equal(m.sectorsAbove, 9); assert.equal(m.sectors, 11); assert.equal(m.breadth, 82);
  assert.equal(R.marketRead([spy('downtrend'), ...sec(9)]).risk, 'risk-off');
  assert.equal(R.marketRead([spy('uptrend'), ...sec(2)]).risk, 'risk-off');
  assert.equal(R.marketRead([spy('uptrend', 'expansion', -12), ...sec(6)]).risk, 'risk-off');
  assert.equal(R.marketRead([spy('sideways'), ...sec(6)]).risk, 'mixed');
  m = R.marketRead([{ symbol: 'SPY', enough: false }]);
  assert.equal(m.risk, 'unknown'); assert.equal(m.breadth, null);
});

test('sector rotation: relative returns and the quadrant', () => {
  const spy = Array.from({ length: 300 }, (_, i) => 100 * Math.pow(1.001, i));
  // Outperforms the whole time and faster lately: leading. Underperforms, then recovers: improving.
  const lead = spy.map((x, i) => x * Math.pow(1.002, i) * (i > 280 ? Math.pow(1.004, i - 280) : 1));
  const lag = spy.map((x, i) => x * Math.pow(0.998, i));
  const fade = spy.map((x, i) => x * (i < 290 ? Math.pow(1.003, i) : Math.pow(1.003, 290) * Math.pow(0.999, i - 290)));
  const rec = spy.map((x, i) => x * (i < 290 ? Math.pow(0.997, i) : Math.pow(0.997, 290) * Math.pow(1.004, i - 290)));
  const L = R.rotationOf(lead, spy);
  assert.equal(L.quadrant, 'leading'); assert.ok(L.rel1m > 0 && L.rel3m > 0 && L.rel6m > 0); assert.ok(L.rsRatio > 100 && L.rsMomentum > 100);
  assert.equal(R.rotationOf(lag, spy).quadrant, 'lagging'); assert.ok(R.rotationOf(lag, spy).rel3m < 0);
  assert.equal(R.rotationOf(fade, spy).quadrant, 'weakening');
  assert.equal(R.rotationOf(rec, spy).quadrant, 'improving');
  assert.equal(R.rotationOf(lead.slice(0, 100), spy), null);
  assert.deepEqual(Object.keys(R.QUADRANTS), ['leading', 'weakening', 'lagging', 'improving']);
});

test('routes: sign-in, symbol check, and no history', async () => {
  const s = await serve();
  try {
    assert.equal((await s.client()('/regime')).status, 401);
    const c = s.client(); await c.signup('regime@example.com');
    const bad = await c('/regime/' + encodeURIComponent('<x>'));
    assert.equal(bad.status, 400);
    const none = await c('/regime/ZZZZ');
    assert.equal(none.status, 404); assert.match(none.body.error, /No market prices|Not enough price history/); // sample prices are never read as a regime
    const m = await c('/regime');
    assert.equal(m.status, 200);
    assert.equal(m.body.rows.length, R.MARKET.length + Object.keys(R.SECTORS).length);
    assert.ok(m.body.rows.every(r => !r.enough && r.label === 'No market data')); assert.equal(m.body.market.risk, 'unknown'); assert.match(m.body.note, /Not investment advice/);
    assert.ok(m.body.evidence);
    const rot = await c('/regime/rotation');
    assert.equal(rot.status, 200); assert.equal(rot.body.rows.length, Object.keys(R.SECTORS).length);
    assert.equal(rot.body.enough, false, 'sample prices are never read as rotation');
  } finally { s.close(); }
});
