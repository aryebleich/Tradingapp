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
