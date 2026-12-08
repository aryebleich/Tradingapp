// FEAT-01: the market-wide dividend scanner. Payments are summarized per symbol (regular vs special,
// this year vs last), joined with prices and SEC figures, scored, stored, and read back with checked
// filters; free members see the first 25 rows.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { serve } = await import('./client.js');
const { run } = await import('../src/core/db.js');
const S = await import('../src/market/divscan.js');

const TODAY = '2026-12-08';
const divs = [
  // KO: four regular payments this year, four last year (5% growth), one announced ahead.
  ...['2026-03-01', '2026-06-01', '2026-09-01', '2026-11-28'].map(ex => ({ symbol: 'KO', rate: 0.525, ex_date: ex })),
  ...['2025-03-01', '2025-06-01', '2025-09-01', '2025-11-28'].map(ex => ({ symbol: 'KO', rate: 0.5, ex_date: ex })),
  { symbol: 'KO', rate: 0.53, ex_date: '2027-03-01', payable_date: '2027-04-01' },
  // O: monthly; a special dividend is kept apart from the yearly amount.
  ...Array.from({ length: 12 }, (_, i) => ({ symbol: 'O', rate: 0.26, ex_date: `2026-${String(i + 1).padStart(2, '0')}-01`.replace('2026-12-01', '2025-12-10') })),
  { symbol: 'O', rate: 1, ex_date: '2026-05-05', special: true },
  // CUT: paid twice as much last year.
  { symbol: 'CUT', rate: 0.5, ex_date: '2026-06-01' }, { symbol: 'CUT', rate: 1, ex_date: '2025-06-01' },
  // Ignored: foreign, zero rate, bad symbol, and one that paid only before last year.
  { symbol: 'FOR', rate: 1, ex_date: '2026-06-01', foreign: true }, { symbol: 'ZERO', rate: 0, ex_date: '2026-06-01' }, { symbol: '<x>', rate: 1, ex_date: '2026-06-01' }, { symbol: 'OLD', rate: 1, ex_date: '2025-01-01' },
];

test('summarize: yearly amount, frequency, growth, specials and the next ex-date', () => {
  const s = Object.fromEntries(S.summarize([...divs, divs[0]], TODAY).map(x => [x.symbol, x])); // one payment twice: counted once
  assert.deepEqual(Object.keys(s).sort(), ['CUT', 'KO', 'O']);
  assert.equal(s.KO.dps, 2.1); assert.equal(s.KO.dpsPrev, 2); assert.equal(s.KO.growth, 5); assert.equal(s.KO.freq, 'quarterly');
  assert.deepEqual(s.KO.next, { ex_date: '2027-03-01', payable_date: '2027-04-01', rate: 0.53 });
  assert.equal(s.O.freq, 'monthly'); assert.equal(s.O.special, 1); assert.equal(s.O.dps, 3.12);
  assert.equal(s.CUT.growth, -50); assert.equal(s.CUT.freq, 'annual');
  assert.equal(S.frequency(2), 'semiannual'); assert.equal(S.frequency(7), 'irregular'); assert.equal(S.frequency(0), null);
});

test('quick safety and rows: payout, cuts, losses, funds, penny stocks and the high-yield flag', () => {
  const good = S.quickSafety({ payout: 50, growth: 5, bothYears: true, netIncome: 1 });
  assert.equal(good.score, 100); assert.equal(good.label, 'Looks well covered'); assert.equal(good.parts.length, 4);
  const bad = S.quickSafety({ payout: 140, growth: -50, bothYears: true, netIncome: -1 });
  assert.equal(bad.label, 'At risk of a cut'); assert.match(bad.parts[1].detail, /Cut 50%/);
  assert.equal(S.quickSafety({ payout: null, growth: null, bothYears: false, netIncome: 1 }).label, 'Not enough data', 'no verdict without the figures');
  const summary = S.summarize(divs, TODAY);
  const rows = S.buildRows(summary, {
    listed: { KO: { name: 'Coca-Cola Co' }, CUT: { name: 'Cutting Corp' } }, ciks: { KO: { cik: 1 }, CUT: { cik: 2 } },
    f: { eps: { 1: 2.8, 2: -1 }, ni: { 1: 1e10, 2: -5e6 }, sh: { 1: 4.3e9, 2: 1e6 } }, prices: { KO: 70, O: 25, CUT: 0.5 },
  });
  const by = Object.fromEntries(rows.map(r => [r.symbol, r]));
  assert.ok(!by.CUT, 'under $1: left out');
  assert.equal(by.KO.kind, 'stock'); assert.equal(by.KO.payout, 75); assert.equal(by.KO.yieldPct, 3); assert.equal(by.KO.cap, 'mega'); assert.equal(by.KO.warn, 0);
  assert.equal(by.KO.safety, 22 + 25 + 20 + 20);
  assert.equal(by.O.kind, 'fund'); assert.equal(by.O.safety, null); assert.equal(by.O.yieldPct, 12.48); assert.equal(by.O.warn, 1, 'over 10%: flagged');
});

test('filters are checked; only whitelisted columns and sorts reach the SQL', () => {
  assert.deepEqual(S.where({}), { sql: '', args: [] });
  const w = S.where({ q: "ko'; DROP TABLE users;--", kind: 'stock', freq: 'weekly', cap: 'huge', minYield: '3', maxYield: 'abc', minSafety: '500', hideWarn: '1' });
  assert.match(w.sql, /symbol LIKE \? OR UPPER\(name\) LIKE \?/);
  assert.ok(!w.sql.includes('DROP') && !w.sql.includes('weekly') && !w.sql.includes('huge'));
  assert.deepEqual(w.args, ["KO'; DROP TABLE USERS;--%", "%KO'; DROP TABLE USERS;--%", 'stock', 3]);
  assert.match(w.sql, /warn = 0/); assert.doesNotMatch(w.sql, /safety >=/, 'out-of-range numbers are dropped');
});

test('GET /api/divscan: sign-in required, filters and sorts, free members see 25 rows, paid see all', async () => {
  const s = await serve();
  try {
    const at = Date.now();
    for (let i = 0; i < 40; i++) {
      await run('INSERT INTO div_scan (symbol, name, kind, price, dps, yield, growth, payments, freq, payout, safety, safety_label, parts, warn, next_ex, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        `D${String(i).padStart(2, '0')}`, `Payer ${i}`, i % 4 ? 'stock' : 'fund', 50, 1 + i / 10, 2 + i / 4, i - 10, 4, i % 10 ? 'quarterly' : 'monthly', 40 + i, i % 4 ? 30 + i : null, 'Watch it', i % 4 ? JSON.stringify([{ name: 'Payout ratio', points: 35, detail: '40% of earnings' }]) : null, i > 32 ? 1 : 0, i === 5 ? '2027-01-02' : null, at);
    }
    assert.equal((await fetch(s.base + '/api/divscan')).status, 401);
    await s.client().signup('owner-first@example.com'); // the first account is the admin
    const c = s.client(); const u = await c.signup('divscan@example.com');
    const free = (await c('/divscan')).body;
    assert.equal(free.total, 40); assert.equal(free.rows.length, 25); assert.equal(free.limited, true); assert.equal(free.universe, 40);
    assert.equal(free.rows[0].symbol, 'D39', 'sorted by safety by default');
    assert.deepEqual(free.rows[0].parts, [{ name: 'Payout ratio', points: 35, detail: '40% of earnings' }]);
    const monthly = (await c('/divscan?freq=monthly&sort=yield')).body;
    assert.deepEqual(monthly.rows.map(r => r.symbol), ['D30', 'D20', 'D10', 'D00']);
    assert.equal((await c('/divscan?upcoming=1')).body.rows[0].symbol, 'D05');
    assert.equal((await c('/divscan?hideWarn=1')).body.total, 33);
    assert.equal((await c('/divscan?q=payer 3')).body.total, 11, 'name search');
    assert.equal((await c('/divscan?sort=yield;DROP TABLE div_scan')).body.total, 40, 'an unknown sort falls back');
    await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", u.id);
    const paid = (await c('/divscan?sort=symbol')).body;
    assert.equal(paid.rows.length, 40); assert.equal(paid.limited, false); assert.equal(paid.rows[0].symbol, 'D00');
    assert.equal((await c('/divscan/refresh', {})).status, 403, 'rebuilding is admin only');
  } finally { s.close(); }
});
