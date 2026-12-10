// FUND-01: the DCF, the Piotroski F-score and the Altman Z-score (public/valuation-models.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
const M = await import('../public/valuation-models.js');

const row = (year, o = {}) => ({ year, revenue: 1000, grossProfit: 400, operatingIncome: 150, netIncome: 100, ocf: 160, capex: 40, fcf: 120, assets: 2000, liabilities: 900, equity: 1100, currentAssets: 600, currentLiabilities: 300, cash: 200, debt: 400, shares: 100, ...o });

test('DCF: the arithmetic of a hand-checked case', () => {
  const r = M.dcf({ fcf: 100, growth: 10, years: 3, terminalGrowth: 2, discount: 10, cash: 50, debt: 150, shares: 10 });
  // Each year is worth 100 today (110 / 1.1, 121 / 1.21, 133.1 / 1.331); terminal: 133.1 × 1.02 / 0.08 = 1697.03, / 1.331 = 1275
  assert.equal(r.ok, true); assert.deepEqual(r.flows.map(x => x.pv), [100, 100, 100]);
  assert.equal(r.pvTerminal, 1275); assert.equal(r.ev, 1575); assert.equal(r.equity, 1475); assert.equal(r.perShare, 147.5);
  assert.equal(r.terminalShare, 81);
});

test('DCF: inputs outside the limits are refused with a plain reason', () => {
  assert.match(M.dcf({ fcf: 100, shares: 10, discount: 3 }).error, /Discount must be between 4 and 20/);
  assert.match(M.dcf({ fcf: 100, shares: 10, discount: 4, terminalGrowth: 3.5 }).error, /at least 1 point above/);
  assert.match(M.dcf({ fcf: -5, shares: 10 }).error, /above zero/);
  assert.match(M.dcf({ fcf: 100, shares: 10, growth: 'x' }).error, /Growth/);
});

test('DCF defaults come from the filings and say where growth came from', () => {
  const d = M.dcfDefaults([row(2021, { revenue: 500 }), row(2025)]);
  assert.equal(d.enough, true); assert.equal(d.fcf, 120); assert.equal(d.shares, 100);
  assert.equal(d.growth, 15, 'revenue doubled in 4 years (18.9%) and is capped at 15%'); assert.match(d.growthFrom, /4 years/);
  assert.deepEqual([d.years, d.terminalGrowth, d.discount], [5, 2.5, 9]);
  assert.equal(M.dcfDefaults([row(2025, { fcf: -10 })]).enough, false);
  assert.match(M.dcfDefaults([row(2025, { fcf: -10 })]).reason, /not positive/);
  assert.equal(M.dcfDefaults([]).enough, false);
  assert.match(M.DCF_NOTE, /not a price target/);
});

test('Piotroski: nine tests, a perfect year scores 9 and a bad one 0', () => {
  const good = M.piotroski([row(2024), row(2025, { netIncome: 150, ocf: 200, debt: 300, currentAssets: 700, grossProfit: 450, revenue: 1100, shares: 99 })]);
  assert.equal(good.enough, true); assert.equal(good.score, 9); assert.equal(good.band, 'strong'); assert.equal(good.tests.length, 9);
  const bad = M.piotroski([row(2024), row(2025, { netIncome: -50, ocf: -60, debt: 500, currentAssets: 500, grossProfit: 300, revenue: 900, shares: 120 })]);
  assert.equal(bad.score, 0); assert.equal(bad.band, 'weak');
  assert.equal(M.piotroski([row(2025)]).enough, false);
  const gaps = M.piotroski([row(2024, { currentAssets: null, grossProfit: null }), row(2025, { currentAssets: null, grossProfit: null })]);
  assert.equal(gaps.known, 7); assert.equal(gaps.tests.find(t => t.key === 'liquidity').pass, null);
});

test('Altman Z: the five ratios, the zones, and no score for banks or missing figures', () => {
  const z = M.altman(row(2025), { marketCap: 1800, retained: 500 });
  // 1.2×0.15 + 1.4×0.25 + 3.3×0.075 + 0.6×2 + 1.0×0.5 = 0.18 + 0.35 + 0.2475 + 1.2 + 0.5 = 2.4775
  assert.equal(z.enough, true); assert.equal(z.z, 2.48); assert.equal(z.zone, 'grey'); assert.equal(z.parts.length, 5);
  assert.equal(M.altman(row(2025), { marketCap: 9000, retained: 900 }).zone, 'safe');
  assert.equal(M.altman(row(2025, { operatingIncome: -300 }), { marketCap: 100, retained: -800 }).zone, 'distress');
  assert.match(M.altman(row(2025), { marketCap: 1800, retained: 500, financial: true }).reason, /financial companies/);
  assert.match(M.altman(row(2025), { marketCap: 1800 }).reason, /retained earnings/);
});

test('FUND-02: fair value from P/E multiples, with the member\'s own P/E', () => {
  const r = M.multiplesRange({ eps: 5, ownPE: 20, sectorPE: 25, myPE: 15, price: 110 });
  assert.equal(r.ok, true); assert.deepEqual(r.rows.map(x => x.value), [100, 125, 75]);
  assert.equal(r.low, 75); assert.equal(r.high, 125); assert.equal(r.where, 'inside');
  assert.equal(M.multiplesRange({ eps: 5, ownPE: 20, price: 50 }).where, 'below');
  assert.match(M.multiplesRange({ eps: 0, ownPE: 20 }).error, /above zero/);
  assert.match(M.multiplesRange({ eps: 2, myPE: 500 }).error, /between 0 and 200/);
});
