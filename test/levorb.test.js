// Leveraged ETF Opening Momentum Breakout (LEV-01): the engine's rules, one at a time, and whole days
// through the same tick() the paper and live runs use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/levorb-core.js';

const cfg = L.cleanConfig({});
const pre = [
  { u: 'QQQ', prevClose: 400, last: 404, vol: 300000, avgVol: 100000 }, // +1% x 3 = 3
  { u: 'SPY', prevClose: 500, last: 497.5, vol: 400000, avgVol: 100000 }, // -0.5% x 4 = 2
  { u: 'SMH', prevClose: 200, last: 203, vol: 100000, avgVol: 100000 }, // +1.5% x 1 = 1.5
  { u: 'IWM', prevClose: 200, last: 200.2, vol: 100000, avgVol: 100000 }, // 0.1
  { u: 'XLE', prevClose: 0, last: 90, vol: 1, avgVol: 1 }, // no prior close
];
// One ETF's day of 1-minute bars: a quiet opening range 100-101, then a breakout at 9:50 on heavy volume.
function day({ peak = 106, fall = 99, breakAt = 590 } = {}) {
  const b = [];
  for (let m = 570; m < 585; m++) b.push({ m, o: 100.4, h: 101, l: 100, c: 100.6 + (m === 584 ? 0.2 : 0), v: 10000 });
  for (let m = 585; m < breakAt; m++) b.push({ m, o: 100.8, h: 100.95, l: 100.6, c: 100.9, v: 8000 });
  for (let m = breakAt; m < breakAt + 5; m++) b.push({ m, o: 101 + (m - breakAt) * 0.3, h: 101.4 + (m - breakAt) * 0.3, l: 100.9 + (m - breakAt) * 0.3, c: 101.3 + (m - breakAt) * 0.3, v: 40000 });
  let px = b.at(-1).c;
  for (let m = breakAt + 5; m < 900; m++) { const up = m < 660; px = up ? Math.min(peak, px + 0.05) : Math.max(fall, px - 0.06); b.push({ m, o: px, h: px + 0.05, l: px - 0.05, c: px, v: 9000 }); }
  for (let m = 900; m < 960; m++) b.push({ m, o: px, h: px, l: px, c: px, v: 1000 });
  return b;
}
const open15 = { TQQQ: { o: 100.4, h: 101, l: 100, c: 100.8, v: 150000 * 2, avgV: 150000, vwap: 100.5 }, SPXU: { o: 50, h: 51, l: 49.5, c: 50.2, v: 100000, avgV: 100000, vwap: 50.1 }, SOXL: { o: 30, h: 30.5, l: 29.6, c: 29.8, v: 90000, avgV: 30000, vwap: 30 } };

test('LEV-01: pre-market ranking: |gap%| x volume ratio, top 3, bull on a gap up, bear on a gap down, missing data left out', () => {
  const r = L.rankPremarket(pre, cfg);
  assert.deepEqual(r.top.map(x => [x.u, x.etf]), [['QQQ', 'TQQQ'], ['SPY', 'SPXU'], ['SMH', 'SOXL']]);
  assert.equal(r.top[0].rank, 3); assert.equal(r.top[1].gapPct, -0.5);
  assert.ok(r.skipped.some(s => s.u === 'XLE'));
});

test('LEV-01: selection: RVOL15 x |gap%| x agreement, RVOL below 1.5 excluded, the single best, or no trade with the reason', () => {
  const cands = L.rankPremarket(pre, cfg).top;
  const s = L.selectEtf(cands, open15, cfg);
  assert.equal(s.pick.etf, 'TQQQ'); assert.equal(s.pick.rvol15, 2); assert.equal(s.pick.score, 2); // 2 x 1% x 1
  const spxu = s.scored.find(x => x.etf === 'SPXU'); assert.equal(spxu.score, 0); assert.match(spxu.why, /RVOL15 1.00 below 1.5/);
  const soxl = s.scored.find(x => x.etf === 'SOXL'); assert.equal(soxl.agree, 0, 'red opening bar below VWAP');
  const none = L.selectEtf(cands, { TQQQ: { ...open15.TQQQ, c: 100.3 } }, cfg); // closes below VWAP
  assert.equal(none.pick, null); assert.match(none.why, /No candidate passed/);
});

test('LEV-01: stops: the OR midpoint, or the OR low when it is within 3% of the entry; none above the entry', () => {
  assert.equal(L.stopFor(101.5, { h: 101, l: 100 }, cfg), 100, 'low within 3%');
  assert.equal(L.stopFor(110, { h: 101, l: 100 }, cfg), 100.5, 'low 9% away: midpoint');
  assert.equal(L.stopFor(100, { h: 101, l: 100.5 }, cfg), null);
});

test('LEV-01: sizing: equity x risk% / (entry - stop), halved by the filters, capped by cash, no margin by default', () => {
  assert.equal(L.sharesFor({ equity: 100000, cash: 100000 }, 101.5, 100, cfg), 666); // 1000 / 1.5
  assert.equal(L.sharesFor({ equity: 100000, cash: 100000 }, 101.5, 100, cfg, 0.5), 333);
  assert.equal(L.sharesFor({ equity: 100000, cash: 20000 }, 101.5, 100, cfg), 197, 'cash cap');
  assert.equal(L.sharesFor({ equity: 100000, cash: 20000, buyingPower: 40000 }, 101.5, 100, L.cleanConfig({ margin: true })), 394);
  assert.deepEqual(L.drawdownRule(89000, 100000, cfg), { ddPct: 11, mult: 0.5, disableLive: false });
  assert.equal(L.drawdownRule(84000, 100000, cfg).disableLive, true);
});

test('LEV-01: day filters: FOMC skips, CPI halves, VIX above 30 halves, an unknown VIX halves by default', () => {
  const c = L.cleanConfig({ events: [{ date: '2026-01-28', type: 'FOMC' }, { date: '2026-01-13', type: 'CPI' }, { date: 'bad', type: 'CPI' }] });
  assert.equal(c.events.length, 2);
  assert.equal(L.dayFilter('2026-01-28', c, 15).skip, true);
  assert.equal(L.dayFilter('2026-01-13', c, 15).mult, 0.5);
  assert.equal(L.dayFilter('2026-01-14', c, 31).mult, 0.5);
  assert.equal(L.dayFilter('2026-01-14', c, null).mult, 0.5);
  assert.equal(L.dayFilter('2026-01-14', L.cleanConfig({ vixUnknown: 'full' }), null).mult, 1);
  assert.equal(L.dayFilter('2026-01-14', c, 20).mult, 1);
});

const bt = (extra = {}, dayOpts = {}) => {
  const bars = day(dayOpts);
  return L.backtest([{ day: '2026-03-02', pre, open15, vix: 15, bars: { TQQQ: bars } }], { ...extra });
};

test('LEV-01: a whole day: select, enter on the 5-minute close above the OR high with a marketable limit, manage, flat by 15:00', () => {
  const r = bt();
  assert.equal(r.journal[0].etf, 'TQQQ');
  assert.ok(r.stats.trades >= 1, JSON.stringify(r.journal));
  const t = r.trades[0];
  assert.ok(t.entry > 101 && t.entry < 103, `entry ${t.entry}`);
  assert.equal(t.stop, 100, 'OR low within 3% of the entry');
  assert.ok(t.exitAt <= 900, 'never past 15:00');
  assert.ok(['trail', 'stop', 'flatten'].includes(t.reason));
});

test('LEV-01: 15:00 flattens everything, cancels, and 15:05 asks to verify flat; nothing is held overnight', () => {
  let S = { ...L.newDay('2026-03-02'), phase: 'selected', sel: { etf: 'TQQQ' }, or: { h: 101, l: 100 }, pos: { symbol: 'TQQQ', qty: 100, entry: 101.5, initStop: 100, stop: 100, be: false, scaled: false, realized: 0, fees: 0, sold: 0 } };
  const r = L.tick(S, { day: '2026-03-02', m: 900, bars: [], acct: { equity: 1e5, cash: 9e4, startEquity: 1e5, peakEquity: 1e5 } }, cfg);
  assert.deepEqual(r.actions.map(a => a.type), ['flatten']); assert.equal(r.actions[0].qty, 100);
  assert.equal(L.tick(r.state, { day: '2026-03-02', m: 901, bars: [] }, cfg).actions.length, 0, 'once');
  const v = L.tick(r.state, { day: '2026-03-02', m: 905, bars: [] }, cfg);
  assert.deepEqual(v.actions.map(a => a.type), ['verifyFlat']);
  // A trade still open in the backtest at the end of the day is closed at 15:00.
  const held = bt({ t: { flatten: 900 } }, { peak: 130, fall: 129 });
  assert.ok(held.trades.every(x => x.exitAt <= 900));
});

test('LEV-01: circuit breakers: -2% on the day flattens and stops; 2 losses in a row stop new trades', () => {
  const S = { ...L.newDay('2026-03-02'), phase: 'selected', sel: { etf: 'TQQQ' }, or: { h: 101, l: 100 }, pos: { symbol: 'TQQQ', qty: 100, entry: 101.5, initStop: 100, stop: 100 } };
  const r = L.tick(S, { day: '2026-03-02', m: 620, bars: [], acct: { equity: 97900, cash: 0, startEquity: 1e5, peakEquity: 1e5 } }, cfg);
  assert.deepEqual(r.actions.map(a => a.type), ['halt', 'flatten', 'alert']); assert.match(r.state.halted, /Down 2.10%/);
  let s2 = { ...L.newDay('2026-03-02'), pending: { symbol: 'TQQQ', stop: 100 } };
  for (let i = 0; i < 2; i++) { s2 = L.applyFill(s2, { kind: 'entry', qty: 10, price: 101, m: 600 + i }, cfg); s2 = L.applyFill(s2, { kind: 'stop', qty: 10, price: 100, m: 605 + i }, cfg); s2.pending = { symbol: 'TQQQ', stop: 100 }; }
  assert.equal(s2.consecLosses, 2); assert.match(s2.halted, /2 losing trades/);
  assert.equal(s2.trades[0].R, -1);
});

test('LEV-01: management: breakeven at +1R, a third sold at +2R, the stop resized; an unfilled entry is cancelled after 2 minutes', () => {
  const bars = [{ m: 570, o: 100, h: 101, l: 100, c: 100.5, v: 1 }, { m: 600, o: 102.9, h: 103.1, l: 102.9, c: 103, v: 1 }];
  let S = { ...L.newDay('d'), phase: 'selected', sel: { etf: 'TQQQ' }, or: { h: 101, l: 100 }, pos: { symbol: 'TQQQ', qty: 99, entry: 101, initStop: 100, stop: 100, be: false, scaled: false, realized: 0, fees: 0, sold: 0 } };
  const r = L.tick(S, { day: 'd', m: 601, bars, acct: { equity: 1e5, cash: 1e5, startEquity: 1e5, peakEquity: 1e5 } }, cfg);
  assert.deepEqual(r.actions.map(a => [a.type, a.qty, a.stopPrice]), [['stop', 99, 101], ['sell', 33, undefined], ['stop', 66, 101]]);
  const p = { ...L.newDay('d'), phase: 'selected', sel: { etf: 'TQQQ' }, or: { h: 101, l: 100 }, pending: { symbol: 'TQQQ', qty: 10, at: 600, ref: 'x' } };
  assert.deepEqual(L.tick(p, { day: 'd', m: 602, bars: [{ m: 570, o: 1, h: 1, l: 1, c: 1, v: 1 }], acct: {} }, cfg).actions.map(a => a.type), ['cancel']);
});

test('LEV-01: statistics: win rate, average win and loss in R, expectancy, profit factor, max drawdown, by ETF and month', () => {
  const s = L.stats([{ day: '2026-01-02', symbol: 'A', R: 2, pnl: 200 }, { day: '2026-01-05', symbol: 'A', R: -1, pnl: -100 }, { day: '2026-02-02', symbol: 'B', R: -1, pnl: -100 }]);
  assert.deepEqual([s.trades, s.winRate, s.avgWinR, s.avgLossR, s.expectancyR, s.profitFactor], [3, 33.3, 2, -1, 0, 1]);
  assert.ok(s.maxDrawdownPct > 0);
  const c = L.cleanConfig({ riskPct: 99, t: { flatten: '16:30' }, universe: [{ u: 'qqq', bull: 'TQQQ', bear: 'SQQQ' }, { u: '<x>' }] });
  assert.equal(c.riskPct, 5); assert.equal(c.t.flatten, 990); assert.equal(c.universe.length, 1); assert.equal(c.mode, 'paper', 'paper by default');
});

test('LEV-03: daily allocation: a fund every day, yesterday\'s equity put in, even when no fund passes the check', () => {
  const d = L.cleanConfig({ allocMode: 'daily', allocPct: 80, dailyLossPct: 20 });
  assert.equal(d.allocMode, 'daily'); assert.equal(d.allocPct, 80);
  assert.equal(L.cleanConfig({ allocMode: 'x' }).allocMode, 'risk');
  assert.equal(L.allocShares({ startEquity: 10000, equity: 9000, cash: 9000 }, 50, d), 160); // 80% of yesterday's 10,000
  assert.equal(L.allocShares({ startEquity: 10000, equity: 9000, cash: 7000 }, 50, d), 140); // capped by cash
  assert.equal(L.allocShares({ startEquity: 10000, equity: 10000, cash: 10000 }, 50, d, 0.5), 80);
  assert.equal(L.dailyStop(100, { h: 101, l: 99 }, d), 99);
  assert.equal(L.dailyStop(98, { h: 101, l: 99 }, d), 98 * 0.97); // under the range: stopNearPct below the price
  // A flat opening (no fund passes RVOL15): risk mode sits out, daily mode still buys the strongest move.
  const weak = { TQQQ: { ...open15.TQQQ, v: 1000 }, SPXU: open15.SPXU, SOXL: { ...open15.SOXL, v: 1000 } };
  const run = c => L.backtest([{ day: '2026-03-02', pre, open15: weak, vix: 15, bars: { TQQQ: day(), SPXU: day(), SOXL: day() } }], c);
  assert.equal(run({}).stats.trades, 0);
  const r = run({ allocMode: 'daily', dailyLossPct: 20 });
  assert.equal(r.stats.trades >= 1, true, JSON.stringify(r.journal));
  assert.ok(r.trades[0].shares * r.trades[0].entry > 90000, 'about all of the 100,000 start');
  assert.equal(r.journal[0].startEq, 100000);
  // An FOMC day: risk mode skips it; daily mode invests at half size.
  const fomc = L.backtest([{ day: '2026-03-02', pre, open15, vix: 15, bars: { TQQQ: day() } }], { allocMode: 'daily', dailyLossPct: 20, events: [{ date: '2026-03-02', type: 'FOMC' }] });
  assert.ok(fomc.trades[0].shares * fomc.trades[0].entry < 51000 && fomc.trades[0].shares > 0);
});

test('LEV-03: compounding: daily returns chained on each day\'s start, against the simple sum', () => {
  const c = L.compound([{ day: '2026-01-02', startEq: 1000, pnl: 100 }, { day: '2026-01-05', startEq: 1100, pnl: 110 }, { day: '2026-02-02', startEq: 1210, pnl: -121 }], 1000);
  assert.equal(c.totalPct, 8.9); // 1.1 x 1.1 x 0.9 - 1
  assert.equal(c.simplePct, 10);
  assert.equal(c.compoundingPct, -1.1);
  assert.equal(c.endEquity, 1089);
  assert.equal(c.best.pct, 10); assert.equal(c.worst.pct, -10); assert.equal(c.annualPct, null); // too few days to annualize
  assert.deepEqual(c.months, [{ month: '2026-01', pct: 21 }, { month: '2026-02', pct: -10 }]);
  assert.equal(L.compound([]), null);
  // The backtest compounds through the journal.
  const r = bt({ allocMode: 'daily', dailyLossPct: 20 });
  assert.ok(Math.abs(r.compound.endEquity - r.stats.endEquity) < 0.02, `${r.compound.endEquity} vs ${r.stats.endEquity}`);
});

test('all leveraged ETF pairs, ranking by volume, and the list scan', async () => {
  const all = L.cleanConfig({ universeSet: 'all' });
  assert.equal(all.universe.length, L.UNIVERSE_ALL.length); assert.ok(all.universe.some(p => p.bull === 'TSLT' && p.lev === 2));
  assert.equal(L.cleanConfig({ ...all, universeSet: 'core' }).universe.length, 9, 'back to the nine core pairs');
  assert.equal(L.cleanConfig({}).universe.find(p => p.bull === 'NUGT').lev, 2);
  const rows = [{ u: 'QQQ', prevClose: 100, last: 103, vol: 1000, avgVol: 100 }, { u: 'SPY', prevClose: 100, last: 100.5, vol: 900000, avgVol: 900000 }];
  assert.equal(L.rankPremarket(rows, L.cleanConfig({})).top[0].u, 'QQQ', 'gap x volume ratio');
  const v = L.rankPremarket(rows, L.cleanConfig({ rankBy: 'volume' }));
  assert.equal(v.top[0].u, 'SPY', 'highest pre-market dollar volume'); assert.equal(v.top[0].lev, 3);
  const { allLeveraged } = await import('../src/trading/levorb.js');
  const snap = (p, pc, v, pv) => ({ latestTrade: { p }, dailyBar: { c: p, v }, prevDailyBar: { c: pc, v: pv } });
  const a = await allLeveraged('volume', { data: { snapshots: async syms => ({ TQQQ: snap(50, 48, 9e6, 6e6), SOXL: snap(30, 31, 2e7, 1e7), TNA: snap(45, 45, 1e6, 4e6), FAKE: snap(1, 1, 1, 1), sample: syms.length }) } });
  assert.deepEqual(a.rows.map(r => r.symbol), ['SOXL', 'TQQQ', 'TNA']); assert.equal(a.rows[0].rvol, 2); assert.equal(a.rows[1].changePct, 4.17);
  assert.ok(a.missing > 0); assert.equal(a.rows.find(r => r.symbol === 'TNA').lev, 3);
  // Pace against the 20-day average, allowing for the part of the session gone (12:45 New York = half).
  const { sessionShare } = await import('../src/trading/levorb.js');
  const noon = Date.parse('2026-12-10T17:45:00Z'), day = '2026-12-10';
  const daily = Array.from({ length: 25 }, (_, i) => ({ t: `2026-11-${String(i + 1).padStart(2, '0')}T05:00:00Z`, v: 1e6 }));
  const live = (v) => ({ latestTrade: { p: 10 }, dailyBar: { t: day + 'T14:30:00Z', c: 10, v }, prevDailyBar: { c: 10, v: 1e6 } });
  const p = await allLeveraged('rvol', { data: { snapshots: async () => ({ TNA: live(2e6), TZA: live(5e5) }), bars: async () => ({ TNA: daily, TZA: daily }) } }, noon);
  assert.equal(p.session, 'open'); assert.equal(p.rows[0].symbol, 'TNA'); assert.equal(p.rows[0].avgVol, 1e6);
  assert.equal(p.rows[0].pace, +(2e6 / (1e6 * sessionShare(0.5))).toFixed(2));
  assert.ok(sessionShare(0.1) > 0.1 && sessionShare(1) === 1 && sessionShare(0) === 0);
});

test('leveraged list: side and leverage filters, row cap and the risk-free wording', async () => {
  const { filterRows, rowsHtml } = await import('../public/levall.js');
  const rows = [{ symbol: 'SOXL', u: 'SMH', lev: 3, vol: 5e7, dollarVol: 1e9, price: 30, changePct: 1, rvol: 1 },
    { symbol: 'SQQQ', u: 'QQQ', lev: -3, vol: 4e7, dollarVol: 5e8, price: 12, changePct: -1, rvol: 1 },
    { symbol: 'TSLT', u: 'TSLA', lev: 2, vol: 1e6, dollarVol: 2e7, price: 20, changePct: 2, rvol: null }];
  assert.deepEqual(filterRows(rows, { side: 'bear' }).map(r => r.symbol), ['SQQQ']);
  assert.deepEqual(filterRows(rows, { side: 'bull', lev: '2' }).map(r => r.symbol), ['TSLT']);
  assert.equal(filterRows(rows, {}).length, 3);
  const H = { esc: s => String(s) };
  const html = rowsHtml(H, { sort: 'volume', at: 0, rows, missing: 0 }, {}, 2);
  assert.match(html, /Show all 3/); assert.match(html, /Most traded now: <b data-no-tr>SOXL/);
  assert.doesNotMatch(html, /TSLT/);
  assert.match(rowsHtml(H, { sort: 'volume', at: 0, rows, missing: 0 }, { side: 'bear', lev: '2' }), /No fund matches/);
});

// LEV-07: the underlying ETFs view (the funds' underlyings, their funds, the leveraged flow) and vs target.
test('leveraged list: underlyings, flow and vs target', async () => {
  const { allLeveraged } = await import('../src/trading/levorb.js');
  const L = await import('../public/levorb-core.js');
  assert.ok(L.UNDERLYINGS.includes('QQQ') && L.UNDERLYINGS.includes('TSLA') && !L.UNDERLYINGS.includes('Bitcoin'));
  const snap = (p, pc, v) => ({ latestTrade: { p }, dailyBar: { c: p, v }, prevDailyBar: { c: pc, v } });
  let asked = [];
  const a = await allLeveraged('volume', { data: { snapshots: async syms => { asked = syms; return { QQQ: snap(101, 100, 5e7), TQQQ: snap(103.1, 100, 6e7), SQQQ: snap(97, 100, 4e7), TSLA: snap(200, 200, 1e8) }; } } });
  assert.ok(asked.includes('QQQ') && asked.includes('TQQQ') && new Set(asked).size === asked.length, 'one call, no repeats');
  const t = a.rows.find(r => r.symbol === 'TQQQ');
  assert.equal(t.uChange, 1); assert.equal(t.target, 3); assert.equal(t.gap, 0.1);
  const q = a.unders.find(u => u.symbol === 'QQQ');
  assert.equal(q.name, 'Nasdaq-100'); assert.equal(q.type, 'etf'); assert.deepEqual(q.funds.map(x => x.symbol), ['TQQQ', 'SQQQ']);
  assert.equal(q.bullShare, +((103.1 * 6e7) / (103.1 * 6e7 + 97 * 4e7)).toFixed(3));
  assert.equal(a.unders.find(u => u.symbol === 'TSLA').type, 'stock');
  const { underHtml, groupedHtml, filterUnders, rowsHtml } = await import('../public/levall.js');
  const H = { esc: s => String(s) };
  assert.deepEqual(filterUnders(a.unders, { side: 'bear' }).find(u => u.symbol === 'QQQ').funds.map(x => x.symbol), ['SQQQ']);
  assert.ok(!filterUnders(a.unders, {}).some(u => u.symbol === 'TSLA'), 'an underlying with no fund data is left out');
  const uh = underHtml(H, a, {});
  assert.match(uh, /Nasdaq-100/); assert.match(uh, /lev-chip bull/); assert.match(uh, /% bull/); assert.match(uh, /not a forecast/);
  assert.match(groupedHtml(H, a, {}), /lev-head[\s\S]*QQQ[\s\S]*lev-sub[\s\S]*TQQQ/);
  assert.match(rowsHtml(H, a, {}), /\+0\.10 pts/);
});

test('the backtest keeps every day\'s equity, also past the 400 days the journal shows (WALK-01)', () => {
  const days = Array.from({ length: 500 }, (_, i) => ({ day: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), pre: {}, open15: {}, vix: 15, bars: {} })), r = L.backtest(days, {}, { startEquity: 5000 });
  assert.equal(r.journal.length, 400); assert.equal(r.daily.dates.length, r.daily.values.length); assert.ok(r.daily.values.length <= 302 && r.daily.values.length > 200);
  assert.deepEqual([r.daily.dates[0], r.daily.dates.at(-1), r.daily.values[0], r.daily.values.at(-1)], [days[0].day, days.at(-1).day, 5000, r.stats.endEquity]);
});
