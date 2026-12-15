// Momentum Breakout (MB-01 to MB-05): settings, the signal and its checks, fills at the next open with
// costs, stops and exits, the risk module's vetoes, walk-forward, fakeout filter impact and the criteria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../public/breakout-core.js';

const day = i => new Date(Date.UTC(2024, 0, 2) + i * 864e5).toISOString().slice(0, 10);
// Flat around 50 for `flat` bars, then a breakout bar on high volume, then `after` (a function of k).
function series({ flat = 60, after = k => 52 + k * 0.6, n = 40, gap = 0, vol = 3e6 } = {}) {
  const bars = [];
  for (let i = 0; i < flat; i++) { const c = 50 + Math.sin(i) * 0.8; bars.push({ t: day(i), o: c, h: c + 0.5, l: c - 0.5, c, v: 1.5e6 }); }
  bars.push({ t: day(flat), o: 50.5 + gap, h: 52.4 + gap, l: 50.3, c: 52.2 + gap, v: vol });
  for (let k = 1; k <= n; k++) { const c = after(k); bars.push({ t: day(flat + k), o: c - 0.2, h: c + 0.4, l: c - 0.5, c, v: 1.8e6 }); }
  return bars;
}
const up = len => Array.from({ length: len }, (_, i) => { const c = 100 + i * 0.2; return { t: day(i), o: c, h: c + 0.3, l: c - 0.3, c, v: 5e7 }; });
const base = { entry: 'open', minAvgVol: 1e6, fRelStrength: false, fOverhead: false, indexFilter: false, fMarket: false, timeStopBars: 0, targetR: 0, years: 2, minTrades: 1 };

test('settings: cleaned, clamped, defaults kept, needs-data and margin always off', () => {
  const s = B.cleanSettings({ lookback: '50', relVol: 99, minPrice: 20, maxPrice: 10, margin: true, vixMax: 30, marketCap: 5e9, earningsDays: 5, sectorMode: 'include', sectors: 'Software; SEMI-conductor!, x', symbols: 'aapl, msft;bad$ AAPL', universe: 'nope', retest: 'on' });
  assert.equal(s.lookback, 50); assert.equal(s.relVol, 10); assert.equal(s.maxPrice, 20);
  assert.equal(s.margin, false); assert.equal(s.vixMax, 0); assert.equal(s.marketCap, 0); assert.equal(s.earningsDays, 5);
  assert.equal(s.sectorMode, 'include'); assert.deepEqual(s.sectors, ['software', 'semi-conductor']);
  assert.deepEqual(s.symbols, ['AAPL', 'MSFT']); assert.equal(s.universe, 'liquid'); assert.equal(s.retest, true);
  assert.deepEqual(B.cleanSettings({}), { ...B.DEFAULTS, symbols: [], sectors: [] });
  assert.ok(B.GROUPS.length >= 12 && B.FIELDS.length > 60);
  assert.ok(!B.universeOf(B.cleanSettings({ universe: 'watchlist', symbols: ['SPY', 'AAPL'] })).includes('SPY'));
  assert.match(B.NOTE, /cannot promise a profit/);
});

test('the signal: a close above the 20-day high on relative volume, with every check shown', () => {
  const s = B.cleanSettings(base), bars = series(), P = B.prepare(bars), i = 60;
  const e = B.evaluate(P, i, s);
  assert.equal(e.ok, true, JSON.stringify(e.reasons));
  assert.ok(e.relVol > 1.5); assert.ok(e.strength > 0); assert.ok(Math.abs(e.level - 51.3) < 0.01);
  // No breakout on a flat day; too little volume fails the volume check.
  assert.equal(B.evaluate(P, 40, s).ok, false);
  assert.equal(B.evaluate(B.prepare(series({ vol: 1.6e6 })), 60, s).reasons.volume, false);
  // A big gap up is skipped with the gap filter on.
  assert.equal(B.evaluate(B.prepare(series({ gap: 6 })), 60, B.cleanSettings({ ...base, maxGapPct: 5 })).reasons.gap, false);
  // Overhead supply: a 1-year high just above.
  const oh = series(); oh[5] = { ...oh[5], h: 53, c: 52.9 };
  assert.equal(B.evaluate(B.prepare(oh), 60, B.cleanSettings({ ...base, fOverhead: true, overheadPct: 3 })).reasons.overhead, false);
});

test('backtest: fills at the next open plus slippage, never the signal price; costs lower the result', () => {
  const data = { ABC: series() };
  const r = B.backtest(data, null, base);
  assert.equal(r.trades.length, 1);
  const t = r.trades[0], next = data.ABC[61];
  assert.equal(t.entryDay, next.t);
  assert.ok(Math.abs(t.entry - next.o * (1 + 10 / 1e4)) < 1e-3, 'entry = next open + 10 bp');
  assert.ok(t.pnl > 0 && t.r > 0);
  const costly = B.backtest(data, null, { ...base, slipBps: 50, commTrade: 5, commShare: 0.01 }).trades[0];
  assert.ok(costly.pnl < t.pnl);
  assert.equal(r.stats.trades, 1); assert.equal(r.stats.winRate, 100);
  // Whole shares, sized by the risk per trade and capped by the largest position.
  assert.ok(Number.isInteger(t.shares) && t.shares * t.entry <= 100000 * 0.1 + 1);
});

test('exits: a fakeout closing back below the level, the stop, the time stop and the target', () => {
  const fake = B.backtest({ F: series({ after: k => (k < 2 ? 52 : 50.2) }) }, null, base).trades[0];
  assert.equal(fake.why, 'closed back below the level'); assert.ok(fake.r < 0);
  const crash = B.backtest({ C: series({ after: k => (k < 2 ? 52 : 40) }) }, null, { ...base, exitBelowLevel: false }).trades[0];
  // A gap far below the stop fills at the open: a loss larger than 1 R, as in real trading.
  assert.equal(crash.why, 'gap below the stop'); assert.ok(crash.r < -1, String(crash.r));
  const slide = B.backtest({ D: series({ after: k => 52 - k * 0.4 }) }, null, { ...base, exitBelowLevel: false, trail: 'none' }).trades[0];
  assert.equal(slide.why, 'stop'); assert.ok(slide.r < -0.9 && slide.r > -1.3, String(slide.r));
  const stall = B.backtest({ S: series({ after: () => 52.3 }) }, null, { ...base, timeStopBars: 5 }).trades[0];
  assert.equal(stall.why, 'time stop'); assert.equal(stall.bars, 5);
  const tgt = B.backtest({ T: series({ after: k => 52 + k * 1.5 }) }, null, { ...base, targetR: 1, trail: 'none' }).trades[0];
  assert.equal(tgt.why, 'profit target'); assert.ok(tgt.r >= 0.95, String(tgt.r)); // at the target, or the open when it gaps through
});

test('the risk module vetoes orders: positions, trades per day, loss limits, cash without margin', () => {
  const s = B.cleanSettings({ maxPositions: 2, maxTradesDay: 1, dailyLossPct: 2, weeklyDdPct: 5, cashBufferPct: 10 });
  const st = { equity: 100000, cash: 50000, open: [], tradesToday: 0, dayStartEquity: 100000, weekHighEquity: 100000 };
  assert.deepEqual(B.veto({ symbol: 'A', shares: 10, price: 100 }, st, s), []);
  assert.match(B.veto({ symbol: 'A', shares: 10, price: 100 }, { ...st, open: [{ symbol: 'X' }, { symbol: 'Y' }] }, s).join(), /2 positions/);
  assert.match(B.veto({ symbol: 'A', shares: 10, price: 100 }, { ...st, tradesToday: 1 }, s).join(), /trades today/);
  assert.match(B.veto({ symbol: 'A', shares: 10, price: 100 }, { ...st, equity: 97900 }, s).join(), /daily loss/);
  assert.match(B.veto({ symbol: 'A', shares: 10, price: 100 }, { ...st, equity: 94000, dayStartEquity: 94000 }, s).join(), /weekly/);
  assert.match(B.veto({ symbol: 'A', shares: 500, price: 100 }, st, s).join(), /no margin/);
  assert.equal(B.sizeOf({ equity: 100000, cash: 100000, entry: 50, stop: 48, avgVol: 1e6 }, B.cleanSettings({ riskPct: 0.5, maxPosPct: 100, maxAdvPct: 100, cashBufferPct: 0 })), 250);
  assert.equal(B.sizeOf({ equity: 100000, cash: 100000, entry: 50, stop: 50 }, s), 0);
});

test('market regime: no new trades when SPY is under its average', () => {
  const down = up(160).map((b, i) => ({ ...b, c: 200 - i * 0.5, o: 200 - i * 0.5, h: 201 - i * 0.5, l: 199 - i * 0.5 }));
  const data = { ABC: series({ flat: 120 }) };
  assert.equal(B.backtest(data, down, { ...base, indexFilter: true }).trades.length, 0);
  assert.equal(B.backtest(data, up(200), { ...base, indexFilter: true }).trades.length, 1);
});

test('walk-forward: tuned on each training window, judged only on the next test window', () => {
  const data = {}; for (let k = 0; k < 4; k++) { const b = []; for (let i = 0; i < 400; i++) { const w = Math.floor(i / 40), c = 50 + w * 2 + ((i % 40) > 30 ? (i % 40 - 30) * 0.4 : Math.sin(i + k)); b.push({ t: day(i), o: c - 0.1, h: c + 0.4, l: c - 0.4, c, v: (i % 40) === 31 ? 6e6 : 1.5e6 }); } data['S' + k] = b; }
  const wf = B.walkForward(data, null, { ...base, wfTrain: 120, wfTest: 60 });
  assert.ok(wf.windows.length >= 4);
  for (const w of wf.windows) { assert.ok(B.GRID.lookback.includes(w.lookback)); assert.ok(B.GRID.relVol.includes(w.relVol)); }
  assert.ok(wf.trades.every(t => wf.windows.some(w => t.entryDay >= w.from && (!w.to || t.entryDay < w.to))), 'every counted trade is out of sample');
  assert.equal(wf.stats.trades, wf.trades.length);
});

// FIX-MB06A: the training runs see only the bars before their test window.
test('walk-forward: training never sees the test window', () => {
  const data = {}; for (let k = 0; k < 4; k++) { const b = []; for (let i = 0; i < 400; i++) { const w = Math.floor(i / 40), c = 50 + w * 2 + ((i % 40) > 30 ? (i % 40 - 30) * 0.9 : Math.sin(i + k)); b.push({ t: day(i), o: c - 0.1, h: c + 0.3, l: c - 0.3, c, v: (i % 40) > 30 ? 6e6 : 1.5e6 }); } data['S' + k] = b; }
  const wf = B.walkForward(data, up(400), { ...base, wfTrain: 120, wfTest: 60 });
  const trained = wf.windows.filter(w => w.trainLastExit);
  assert.ok(trained.length >= 4 && wf.trades.length > 0, 'the windows have training and test trades');
  for (const w of trained) assert.ok(w.trainLastExit < w.from, `${w.trainLastExit} before ${w.from}`);
  const cut = B.barsBefore({ A: [{ t: '2024-01-01' }, { t: '2024-02-01' }] }, '2024-02-01');
  assert.deepEqual(cut.A.map(x => x.t), ['2024-01-01']);
});

test('fakeout filters are measured one at a time; the criteria pass or fail on fixed thresholds', () => {
  const fi = B.filterImpact({ A: series(), F: series({ after: k => (k < 2 ? 52 : 50) }) }, null, base);
  assert.equal(fi.rows.length, B.FILTERS.length);
  for (const r of fi.rows) { assert.ok('on' in r && 'off' in r); assert.equal(typeof r.helps, 'boolean'); }
  const s = B.cleanSettings({ minTrades: 100, cExpectancy: 0.05, cProfitFactor: 1.3, cMaxDd: 20 });
  assert.equal(B.criteria({ trades: 150, expectancyR: 0.2, profitFactor: 1.5, maxDrawdownPct: -12 }, s).pass, true);
  const bad = B.criteria({ trades: 40, expectancyR: 0.2, profitFactor: 1.5, maxDrawdownPct: -12 }, s);
  assert.equal(bad.pass, false); assert.equal(bad.rows.find(r => r.k === 'trades').ok, false);
  assert.equal(B.criteria({ trades: 150, expectancyR: 0.2, profitFactor: 1.5, maxDrawdownPct: -12 }, s, { trades: 20, expectancyR: 0.05 }).rows.at(-1).ok, false, 'paper 75% away');
  assert.equal(B.drift(0.18, 0.2), 10); assert.equal(B.drift(1, 0), null);
});

test('the scanner ranks today\'s breakouts first, with their checks', () => {
  const rows = B.scan({ A: series({ n: 0 }), Z: series({ n: 0, vol: 1.6e6 }), Q: up(80) }, null, base);
  assert.equal(rows[0].symbol, 'A'); assert.equal(rows[0].ok, true);
  assert.equal(rows.find(r => r.symbol === 'Z').ok, false);
});

test('MB-07: earnings within N days are skipped, a position is sold before a report, and the industry filter', () => {
  const bars = series(), P = B.prepare(bars), i = 60, t = bars[i].t, s = B.cleanSettings({ ...base, earningsDays: 5 });
  assert.equal(B.earningsWithin([B.addDays(t, 3)], t, 5), B.addDays(t, 3));
  assert.equal(B.earningsWithin([B.addDays(t, 9)], t, 5), null);
  assert.equal(B.evaluate(P, i, s, { earnings: [B.addDays(t, 3)] }).reasons.earnings, false);
  assert.equal(B.evaluate(P, i, s, { earnings: [B.addDays(t, 3)] }).ok, false);
  assert.equal(B.evaluate(P, i, s, { earnings: [B.addDays(t, 20)] }).ok, true);
  // No dates for a symbol: the check is left out, never assumed.
  assert.equal('earnings' in B.evaluate(P, i, s, {}).reasons, false);
  // In the backtest: the trade is skipped when a report is 3 days away, and taken when the dates are unknown.
  assert.equal(B.backtest({ ABC: bars }, null, s, { events: { ABC: [B.addDays(t, 3)] } }).trades.length, 0);
  assert.equal(B.backtest({ ABC: bars }, null, s).trades.length, 1);
  // Sold at the close of the session before the report.
  const rep = bars[70].t, sold = B.backtest({ ABC: bars }, null, { ...base, exitBeforeEarnings: true }, { events: { ABC: [rep] } }).trades[0];
  assert.equal(sold.why, 'sold before earnings'); assert.equal(sold.exitDay, bars[69].t);
  // The next session after a Friday is Monday.
  assert.equal(B.earningsNext(['2024-03-11'], '2024-03-08'), '2024-03-11');
  assert.equal(B.earningsNext(['2024-03-12'], '2024-03-08'), null);
  // Industries: include or exclude by words in the SEC industry; no industry passes only when excluding.
  const inc = B.cleanSettings({ sectorMode: 'include', sectors: 'software' }), exc = B.cleanSettings({ sectorMode: 'exclude', sectors: 'software' });
  assert.equal(B.sectorOk('Services-Prepackaged Software', inc), true); assert.equal(B.sectorOk('Pharmaceutical Preparations', inc), false); assert.equal(B.sectorOk(null, inc), false);
  assert.equal(B.sectorOk('Services-Prepackaged Software', exc), false); assert.equal(B.sectorOk(null, exc), true);
  assert.equal(B.sectorOk('anything', B.cleanSettings({})), true);
});

test('MB-09: suggestions: plans sized by the risk settings, the cleanest first, near-breakouts and one-check misses', () => {
  const rows = B.scan({ A: series({ n: 0 }), Z: series({ n: 0, vol: 1.6e6 }), Q: up(80) }, null, base);
  const g = B.suggest(rows, base, { equity: 100000, cash: 100000 });
  assert.deepEqual(g.setups.map(x => x.symbol), ['A']);
  const a = g.setups[0];
  assert.ok(a.score >= 0 && a.score <= 100);
  assert.ok(a.plan.stop < a.plan.entry && a.plan.shares > 0);
  assert.ok(a.plan.riskPctOfEquity <= B.cleanSettings(base).riskPct + 0.01, 'never more than the risk per trade');
  assert.ok(a.plan.cost <= 100000);
  assert.ok(g.almost.some(x => x.symbol === 'Z' && x.failed === 'volume'), 'Z broke out on too little volume');
  assert.match(g.note, /not by how likely/);
  // Unsized without an account; a chase is flagged.
  assert.equal(B.suggest(rows, base).setups[0].plan.shares, 0);
  const far = B.suggest([{ ...rows[0], strength: 9 }], base, { equity: 1e5, cash: 1e5 }).setups[0];
  assert.ok(far.care.some(t => /chasing/.test(t))); assert.ok(far.score < a.score);
  // Near a breakout: under the trigger by 3% or less.
  const near = { symbol: 'N', day: rows[0].day, ok: false, level: 100, trigger: 100.5, close: 99, relVol: 1.2, reasons: { price: true, liquidity: true, breakout: false } };
  assert.equal(B.suggest([near], base).watch[0].awayPct, 1.52);
  assert.equal(B.suggest([{ ...near, close: 90 }], base).watch.length, 0);
});

test('MB-09: tips come only from what the study measured', () => {
  const r = { settings: B.cleanSettings({ ...base, lookback: 20, relVol: 2, minTrades: 50 }), walkForward: { stats: { trades: 10, maxDrawdownPct: -5 }, windows: [{ lookback: 50, relVol: 2 }, { lookback: 50, relVol: 2 }, { lookback: 50, relVol: 3 }] },
    filters: { rows: [{ filter: 'fGap', label: 'Skip big gaps', enabled: false, on: { trades: 40, expectancyR: 0.3 }, off: { trades: 50, expectancyR: 0.1 } }, { filter: 'fClose', label: 'Close above', enabled: false, on: { trades: 5, expectancyR: 2 }, off: { trades: 50, expectancyR: 0.1 } }] } };
  const t = B.tips(r).map(x => x.text).join('\n');
  assert.match(t, /Skip big gaps/); assert.doesNotMatch(t, /Close above/, 'too few trades to say');
  assert.match(t, /50-day lookback in 3 of 3/); assert.doesNotMatch(t, /× volume in/, '2 of 3 is not enough... relVol 2 is already used');
  assert.match(t, /Only 10 out-of-sample trades/);
});

// FIX-11: one execution model. The stop is a broker order; every other exit is decided on a close and filled there.
test('execution model: stop orders, exits on a close, close entries managed from the next bar', () => {
  const s = B.cleanSettings({ ...base, entry: 'close', scaleOutPct: 50, scaleOutR: 1, targetR: 3 });
  assert.equal(B.cleanSettings({}).entry, 'close', 'the default is what the daily run does');
  const p = { entry: 100, stop: 95, initStop: 95, risk: 5, level: 98, target: 115, scaled: false, held: 2 };
  assert.deepEqual(B.barExit(p, { o: 94, h: 96, l: 93, c: 95.5, v: 1 }, s), [{ why: 'gap below the stop', px: 94, part: 1 }]);
  assert.deepEqual(B.barExit(p, { o: 99, h: 101, l: 94.5, c: 100, v: 1 }, s), [{ why: 'stop', px: 95, part: 1 }]);
  assert.equal(B.barExit({ ...p, stop: 97 }, { o: 99, h: 101, l: 96, c: 100, v: 1 }, s)[0].why, 'trailing stop');
  // A high above the target is not enough: the close decides, and the fill is that close.
  assert.deepEqual(B.barExit(p, { o: 108, h: 116, l: 107, c: 109, v: 1 }, s), [{ why: 'part taken off', px: 109, part: 0.5 }]);
  assert.deepEqual(B.barExit({ ...p, scaled: true }, { o: 112, h: 117, l: 111, c: 116, v: 1 }, s), [{ why: 'profit target', px: 116, part: 1 }]);
  assert.deepEqual(B.barExit({ ...p, scaled: true }, { o: 99, h: 99.5, l: 96, c: 97, v: 1 }, s), [{ why: 'closed back below the level', px: 97, part: 1 }]);
  assert.equal(B.nextStop(p, { ...s, trail: 'pct', trailPct: 10 }, { hh: 120, hhHigh: 121, atr: 2 }), 108);
  assert.equal(B.nextStop({ ...p, stop: 110 }, { ...s, trail: 'pct', trailPct: 10 }, { hh: 115, hhHigh: 116, atr: 2 }), 110, 'never lowered');
  // In the backtest a close entry buys at the signal bar's close and is first managed on the next bar.
  const data = { ABC: series() }, r = B.backtest(data, null, { ...base, entry: 'close' });
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].entryDay, data.ABC[60].t);
  assert.ok(Math.abs(r.trades[0].entry - data.ABC[60].c * (1 + 10 / 1e4)) < 1e-3, 'entry = the signal close + 10 bp');
});
