// AIM-01: every limit of the AI Portfolio Manager, one at a time. An order that passes, then the same order with one thing wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/aim/rules.js';
import * as Q from '../src/aim/research.js';
import { RULEBOOK } from '../src/aim/rulebook.js';

const T = Date.parse('2027-01-05T16:00:00Z'), day = '2027-01-05';
const hold = (qty, px, more = {}) => ({ qty, px, cost: px, lots: [{ qty, cost: px, day: '2026-12-01' }], ...more });
function setup() {
  const S = R.cleanSettings({}), book = { cash: 3000, unsettled: [], washes: {}, hold: { VTI: hold(12, 300), BND: hold(34, 100) } }; // $10,000
  const weekly = Array.from({ length: 60 }, (_, i) => Math.sin(i) / 50);
  const ctx = { at: T, day, status: 'on', settings: S, plan: R.plan(S), book, prices: { AAA: { price: 100, at: T - 60e3, changePct: 1 }, VTI: { price: 300, at: T, changePct: 0 } }, universe: new Set(['AAA', 'BBB', 'TQQQ']), open: [], ordersToday: 0, clock: true, dayPct: 0, drawdown: 0, bigDay: null,
    facts: { AAA: { sector: 'Industrials', dollarVolume: 1e9, marketCap: 5e10, fcf: 1e9, quarters: 20, common: true, foreign: false, earningsIn: 40, earningsEstimated: true, fresh: true, event: null, weekly }, VTI: { dollarVolume: 1e9 } }, sectors: { AAA: 'Industrials' }, funds: { VTI: { sectors: { 'Information Technology': 32, Industrials: 10 }, unknown: 0 }, BND: { sectors: {}, unknown: 0 } } };
  const order = { symbol: 'AAA', side: 'buy', qty: 1.5, limit: 100.1, kind: 'stock', exit: 88, research: { total: 80, day, cls: 'cyclical', fair: 140, methods: [{}, {}], rewardRisk: 2.6, thesis: 'Worth more than its price.', ai: { explain: 'It makes parts.', against: 'Orders may slow.', veto: false, confidence: 'high' } } };
  return { ctx, order };
}
const failed = c => c.checks.filter(x => !x.ok).map(x => x.rule);

test('a good order passes every line, and one wrong thing stops it', () => {
  const g = setup(); assert.deepEqual(failed(R.checkOrder(g.order, g.ctx)), []);
  const cases = [
    ['130', x => { x.ctx.settings = { ...x.ctx.settings, mode: 'live' }; }], ['130', x => { x.order.account = 7; }], ['119, 120', x => { x.ctx.status = 'halted'; }], ['107, 108', x => { x.ctx.clock = false; }],
    ['32', x => { x.ctx.prices.AAA.at = T - 21 * 60e3; }], ['109', x => { x.order.limit = 103; }], ['109', x => { x.order.qty = 0; }], ['112', x => { x.ctx.ordersToday = 5; }], ['110, 113', x => { x.ctx.open = [{ symbol: 'AAA', side: 'sell', qty: 1, limit: 1 }]; }],
    ['11, 15, 18', x => { x.ctx.universe = new Set(); }], ['16, 98', x => { x.ctx.book.unsettled = [{ amount: 2900, day: '2027-01-06' }]; }], ['23', x => { x.ctx.book.cash = 600; x.ctx.book.hold.BND = hold(58, 100); }],
    ['19', x => { x.ctx.settings = R.cleanSettings({ excludeSymbols: 'aaa' }); }], ['19', x => { x.ctx.settings = R.cleanSettings({ excludeSectors: ['Industrials'] }); }], ['116', x => { x.ctx.dayPct = -3; }], ['118', x => { x.ctx.drawdown = -15; }], ['13', x => { x.ctx.facts.AAA.dollarVolume = 1e7; }], ['13', x => { delete x.ctx.facts.AAA.dollarVolume; }],
    ['106', x => { x.ctx.book.washes.AAA = '2027-01-20'; }], ['26', x => { x.ctx.funds.VTI = { sectors: { Industrials: 70 }, unknown: 0 }; }], ['26', x => { x.ctx.funds.VTI = { sectors: { Industrials: 10 }, unknown: 80 }; }], ['12', x => { x.ctx.facts.AAA.marketCap = 1.9e9; }], ['14', x => { x.ctx.prices.AAA.price = 4; x.order.limit = 4; x.order.exit = 3.5; }],
    ['21', x => { x.ctx.book.cash = 5000; x.ctx.book.hold.BND = hold(14, 100); }], ['22', x => { for (let i = 0; i < 9; i++) x.ctx.book.hold['S' + i] = hold(7, 100); }], ['24', x => { x.ctx.book.hold.AAA = hold(4, 100); }], ['27', x => { for (let i = 0; i < 20; i++) x.ctx.book.hold['S' + i] = hold(0.1, 100); }],
    ['28', x => { x.ctx.book.hold.BBB = hold(4, 100); x.ctx.facts.BBB = { ...x.ctx.facts.AAA }; }], ['51, 52', x => { x.ctx.book.hold.BBB = hold(12, 100); x.ctx.facts.BBB = { cls: 'cyclical' }; }], ['51, 52', x => { delete x.order.research.cls; }], ['53 to 56', x => { x.ctx.facts.AAA.foreign = true; }],
    ['83, 97', x => { x.order.research.total = 74.9; }], ['83, 97', x => { x.order.research.day = '2027-01-04'; }], ['61', x => { x.order.research.methods = [{}]; }], ['62', x => { x.order.research.fair = 115; }], ['85, 99', x => { x.order.research.rewardRisk = 1.9; }], ['44', x => { x.ctx.facts.AAA.fcf = 0; }], ['72', x => { x.ctx.facts.AAA.quarters = 1; }],
    ['86', x => { x.order.research.thesis = ''; }], ['86', x => { x.order.exit = null; }], ['41, 50, 91', x => { x.order.research.ai = null; }], ['41, 50, 91', x => { x.order.research.ai.veto = true; }], ['41, 50, 91', x => { x.order.research.ai.confidence = 'low'; }],
    ['89', x => { x.ctx.facts.AAA.earningsIn = 2; x.ctx.facts.AAA.earningsEstimated = false; }], ['89', x => { x.ctx.facts.AAA.earningsIn = null; }], ['73', x => { x.ctx.facts.AAA.fresh = false; }], ['90', x => { x.ctx.prices.AAA.changePct = 10.5; }], ['90', x => { x.ctx.prices.AAA.changePct = null; }], ['76', x => { x.ctx.facts.AAA.event = 'merger'; }], ['39', x => { x.ctx.bigDay = 'Jobs report'; }], ['92, 93', x => { x.order.qty = 4.9; x.order.exit = 70; }]];
  for (const [rule, wrong] of cases) { const x = setup(); wrong(x); const c = R.checkOrder(x.order, x.ctx); assert.equal(c.ok, false, rule); assert.ok(failed(c).includes(rule), `${rule}: got ${failed(c)}`); }
});
test('a leveraged or inverse fund, an option and a coin are never allowed, even on the list', () => {
  for (const s of ['TQQQ', 'SQQQ', 'AAPL270115C00200000', 'BTC/USD']) { const { ctx, order } = setup(); ctx.universe.add(s); ctx.prices[s] = ctx.prices.AAA; ctx.facts[s] = ctx.facts.AAA; ctx.sectors[s] = 'Industrials'; assert.ok(failed(R.checkOrder({ ...order, symbol: s }, ctx)).includes('11, 15, 18'), s); }
});
test('funds: 40% at most, and a sale is only of what is held', () => {
  const { ctx } = setup(), o = { symbol: 'VTI', side: 'buy', qty: 1, limit: 300, kind: 'core' };
  assert.equal(R.checkOrder(o, ctx).ok, true); assert.ok(failed(R.checkOrder({ ...o, qty: 2 }, ctx)).includes('25'));
  assert.equal(R.checkOrder({ symbol: 'VTI', side: 'sell', qty: 12, limit: 299.8 }, ctx).ok, true); assert.ok(failed(R.checkOrder({ symbol: 'VTI', side: 'sell', qty: 12.1, limit: 299.8 }, ctx)).includes('17'));
  ctx.dayPct = -6; ctx.drawdown = -14; assert.equal(R.checkOrder({ symbol: 'VTI', side: 'sell', qty: 1, limit: 299.8 }, ctx).ok, true, 'a bad day never blocks a sale');
});
test('every mix of settings gives a plan inside the limits', () => {
  for (const risk of Object.keys(R.RISKS)) for (let years = 1; years <= 40; years++) for (const stocks of [true, false]) {
    const p = R.plan(R.cleanSettings({ risk, years, stocks })), all = Object.values(p.etfs), at = `${risk} ${years} ${stocks}`;
    assert.equal(p.etfTotal + p.stocks + p.cash, 100, at); assert.ok(p.etfTotal >= 60 && p.stocks <= 35 && p.cash >= 5 && p.riskPct <= 1, at); assert.ok(all.every(x => x >= 0 && x <= 40), at); if (!stocks) assert.equal(p.stocks, 0);
  }
  const share = (risk, years) => { const p = R.plan(R.cleanSettings({ risk, years })); return p.etfs.us + p.etfs.world + p.stocks; }; assert.ok(share('low', 10) < share('medium', 10) && share('medium', 10) < share('high', 10) && share('high', 2) < share('high', 10));
});
test('settings are checked, and no setting can touch a limit or real money', () => {
  for (const v of [{ amount: 999 }, { amount: 1e7 }, { amount: 'x' }, { years: 0 }, { years: 2.5 }, { risk: 'max' }, { risk: 'toString' }, { mode: 'live' }, { excludeSymbols: '<b>' }, { excludeSectors: ['Oil'] }]) assert.throws(() => R.cleanSettings(v), JSON.stringify(v));
  const s = R.cleanSettings({ excludeSymbols: 'xom, tsla xom', oneStock: 90, LIMITS: {} }); assert.deepEqual(s.excludeSymbols, ['XOM', 'TSLA']); assert.equal('oneStock' in s, false); assert.ok(Object.isFrozen(R.LIMITS));
});
test('size: money at risk over the distance to the exit, capped, and halved after a 10% fall', () => {
  const a = { equity: 10000, price: 100, exit: 80, riskPct: 0.5 }; assert.equal(R.sizeOf(a).shares, 2.5); assert.equal(R.sizeOf({ ...a, riskPct: 5 }).shares, 5); assert.equal(R.sizeOf({ ...a, drawdown: -10 }).shares, 1.25);
  assert.equal(R.sizeOf({ ...a, exit: 100 }), null); assert.ok(R.exitPct(3) > R.exitPct(1.2)); assert.equal(R.exitPct(0.1), 8); assert.equal(R.exitPct(9), 20);
});
test('the score: five parts of 20, and missing figures earn nothing', () => {
  const f = { roic: 30, fcfMargin: 25, netMargin: 25, marginChange: 4, coverage: 20, revenueGrowth: 15, epsGrowth: 15, fcfGrowth: 15, upYears: 5, years: 6, dilution: -1, stockPay: 1, debtToEbitda: 0.3, fcfYears: 1, marketCap: 2e11, fcfAfterStock: 1.5e10, pe: 12, dividendYield: 1 }, p = { price: 100, sma50: 98, sma200: 90, rel12: 20, fromHigh: -2, vol: 15, worstFall: -12 };
  const s = Q.score(f, p, { discount: 35 }, 20); assert.equal(s.total, 100); const z = Q.score({ years: 6 }, { price: 1 }, {}, null); assert.equal(z.total, 0);
  assert.ok(Q.score({ ...f, debtToEbitda: 4, fcfYears: 0.5 }, { ...p, vol: 50 }, { discount: 35 }, 20).risk < s.risk, 'a higher risk score means less risk');
});
test('value: two methods at least, and methods that disagree three times over are a conflict', () => {
  const f = { epsMid: 5, ownPe: 20, fcfAfterStock: 6e8, shares: 1e8, cls: 'value', dcfStart: {} }, w = Q.worth(f, { price: 80, peerPe: 18 }); assert.equal(w.methods.length, 3); assert.ok(w.fair >= 90 && w.fair <= 100 && w.discount > 10 && !w.conflict && w.bear < w.fair && w.bull >= w.fair);
  assert.equal(Q.worth({ ...f, ownPe: null, fcfAfterStock: -1 }, { price: 80, peerPe: 18 }).fair, null); assert.equal(Q.worth({ ...f, fcfAfterStock: 2e9 }, { price: 80 }).conflict, true);
});
test('earnings of the last year, and a split inside the yearly figures', () => {
  const q = [['2025-03-31', 1], ['2025-06-30', 1], ['2025-09-30', 1], ['2026-03-31', 1.5], ['2026-06-30', 1.2]].map(([end, value]) => ({ end, value }));
  assert.equal(Q.trailingEps([{ end: '2025-12-31', eps: 4.2 }], q), 4.9); assert.equal(Q.trailingEps([{ end: '2025-12-31', eps: 4.2 }], q.slice(3)), 4.2);
  assert.equal(Q.afterSplit([{ shares: 100 }, { shares: 101 }, { shares: 1005 }, { shares: 1000 }]).length, 2);
});
test('a fund is looked through; what can\'t be sorted stays unknown', () => {
  const w = [['x', 40, 'Apple Inc', 'AAPL'], ['y', 30, 'Exxon Mobil Corp', 'XOM'], ['z', 30, 'Nobody', null]], x = Q.fundSectors(w, { AAPL: 3571, XOM: 2911 }); assert.equal(x.unknown, 0); assert.equal(Math.round(Object.values(x.sectors).reduce((a, b) => a + b, 0)), 100);
  const y = Q.fundSectors([['x', 10, 'Apple Inc', 'AAPL'], ['z', 90, 'Nobody', null]], { AAPL: 3571 }); assert.equal(y.unknown, 90);
});
test('the rule list: all 130, in order, each with an honest label', () => {
  const l = RULEBOOK.flatMap(g => g.rules); assert.deepEqual(l.map(r => r.n), Array.from({ length: 130 }, (_, i) => i + 1)); for (const r of l) { assert.ok(['code', 'ai', 'part', 'left'].includes(r.how)); if (r.how === 'part') assert.ok(r.note, `rule ${r.n}`); }
});
