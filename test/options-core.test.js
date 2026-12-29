// PRO-08: the options math (public/options-core.js) and the fast chain (src/trading/optiondata.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/options-core.js';
import * as OD from '../src/trading/optiondata.js';

const T0 = Date.parse('2027-01-04T20:00:00Z'), S = 100, near = (a, b, e = 0.01, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b}`);
const plus = d => new Date(T0 + d * C.DAY).toISOString().slice(0, 10);
/** A made-up chain priced by the model: strikes 70 to 130 by 2.5, volatility a little higher for lower strikes. */
const chain = (days, iv = 0.3, w = 0.02) => { const e = plus(days), out = []; for (let k = 70; k <= 130; k += 2.5) for (const type of ['call', 'put']) { const v = iv + (100 - k) / 500, g = C.greeks(S, k, days / 365, v, type), b = Math.max(0.01, g.price); out.push({ symbol: `ZZ${e.slice(2).replace(/-/g, '')}${type[0].toUpperCase()}${String(k * 1000).padStart(8, '0')}`, type, strike: k, expiration: e, bid: b * (1 - w), ask: b * (1 + w), iv: v, delta: g.delta, volume: k === 100 ? 500 : 100, openInterest: type === 'call' ? 200 : 100 }); } return out; };
const N = chain(30), F = chain(90), at = { t: T0 }, mk = (id, p) => C.build(id, { S, u: 'ZZ', near: N, far: F, p });

test('prices and Greeks match the textbook, and put-call parity holds', () => {
  const c = C.greeks(100, 100, 1, 0.2, 'call'), p = C.greeks(100, 100, 1, 0.2, 'put'); near(c.price, 9.925); near(p.price, 6.004); near(c.price - p.price, 100 - 100 * Math.exp(-0.04), 1e-6);
  const bump = (k, f) => (f(k) - f(-k)) / (2 * k), P = (S = 100, T = 1, v = 0.2) => C.greeks(S, 100, T, v, 'call').price;
  near(bump(0.01, d => P(100 + d)), c.delta, 1e-3); near(bump(0.001, d => P(100, 1, 0.2 + d)) / 100, c.vega, 1e-3); near(-bump(0.001, d => P(100, 1 + d)) / 365, c.theta, 1e-3);
  near(c.rho, 100 * Math.exp(-0.04) * C.probAbove(100, 100, 1, 0.2) / 100, 1e-6); assert.ok(p.rho < 0); assert.equal(C.value(0, 50, 0, 0.3, 'put'), 50);
});

test('chances: touching is more likely than ending past a level, about twice as likely', () => {
  const T = 30 / 365, end = C.probAbove(100, 110, T, 0.3), hit = C.probTouch(100, 110, T, 0.3); assert.ok(hit > end && hit < 1); near(hit / end, 2, 0.15); near(C.probTouch(100, 90, T, 0.3) / (1 - C.probAbove(100, 90, T, 0.3)), 2, 0.15);
  // The formula against 20,000 made-up price paths.
  let x = 1, seen = 0; const rnd = () => (x = x * 48271 % 2147483647) / 2147483647, nrm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()), n = 60, dt = 0.25 / n;
  for (let i = 0; i < 20000; i++) { let l = 0; for (let k = 0; k < n; k++) { l += (0.04 - 0.045) * dt + 0.3 * Math.sqrt(dt) * nrm(); if (l >= Math.log(1.1)) { seen++; break; } } }
  near(seen / 20000, C.probTouch(100, 110, 0.25, 0.3), 0.06); near(C.expectedMove(100, 0.2, 365), 20, 1e-9);
  assert.equal(C.probTouch(100, 100, T, 0.3), 1); assert.equal(C.probTouch(100, 120, 0, 0.3), 0);
});

test('profit and loss of a spread: cost, most made, most lost, breakeven, fees', () => {
  const l = [{ kind: 'call', side: 'buy', qty: 1, strike: 100, expiration: plus(30), premium: 4, iv: 0.3 }, { kind: 'call', side: 'sell', qty: 1, strike: 110, expiration: plus(30), premium: 1, iv: 0.3 }], r = C.read(l, S, at);
  assert.deepEqual([r.net, r.maxProfit, r.maxLoss, r.breakevens], [-300, 700, -300, [103]]); assert.ok(r.probProfit > 25 && r.probProfit < 45);
  const f = C.read(l, S, { ...at, fee: 1 }); assert.deepEqual([f.maxProfit, f.maxLoss], [698, -302]); near(C.pnlAt(l, 100, T0, { fee: 1 }) - C.pnlAt(l, 100, T0), -4, 1e-9, 'open and close');
  const long = [{ ...l[0] }], u = C.read(long, S, at); assert.deepEqual([u.maxProfit, u.maxLoss, u.breakevens], ['unlimited', -400, [104]]); near(u.probProfit, C.probAbove(100, 104, 30 / 365, 0.3) * 100, 0.02);
  const cc = C.read([{ kind: 'stock', side: 'buy', qty: 100, premium: 100 }, { ...l[1] }], S, at); assert.deepEqual([cc.maxProfit, cc.maxLoss, cc.breakevens], [1100, -9900, [99]]);
  const naked = C.read([{ ...l[1] }], S, at); assert.equal(naked.maxLoss, 'unlimited'); assert.deepEqual(naked.breakevens, [111]); near(naked.probProfit + C.probAbove(100, 111, 30 / 365, 0.3) * 100, 100, 0.02);
  assert.deepEqual(C.read([{ ...l[1], strike: 400, premium: 9000 }], S, at).breakevens, [9400], 'a breakeven far above the graph');
});

test('every strategy builds from a chain, with the right legs and limits', () => {
  for (const [id, s] of Object.entries(C.STRATEGIES)) {
    const l = mk(id), r = C.read(l, S, at); assert.ok(l.length >= 1 && l.length <= 4, id); assert.ok(C.GROUPS[s.g], id); assert.ok(r.probProfit > 0 && r.probProfit < 100, `${id} ${r.probProfit}`); assert.ok(r.breakevens.length, id);
    assert.equal(r.maxLoss === 'unlimited', !!s.risk, id); assert.equal(C.warnings(l, S, at).some(w => w.id === 'naked'), !!s.risk, id); assert.equal(!!s.two, C.expirations(l).length === 2, id);
  }
  const ic = mk('iron_condor', { d: 0.2, w: 5 }), r = C.read(ic, S, at); assert.deepEqual(ic.map(x => x.kind + ':' + x.side), ['put:buy', 'put:sell', 'call:sell', 'call:buy']); assert.equal(ic[1].strike - ic[0].strike, 5); assert.equal(ic[3].strike - ic[2].strike, 5); near(r.maxProfit - r.maxLoss, 500, 0.02); assert.equal(r.breakevens.length, 2);
  const ib = C.read(mk('iron_butterfly', { w: 10 }), S, at); assert.ok(ib.maxProfit > r.maxProfit, 'a bigger credit'); assert.equal(mk('straddle', { k: 105 })[0].strike, 105);
  assert.throws(() => C.build('calendar_call', { S, u: 'ZZ', near: N, far: [] }), /two expirations/); assert.throws(() => C.build('nope', {}), /Unknown/); assert.throws(() => C.build('iron_condor', { S, near: N.filter(c => c.strike === 100) }), /strikes/);
});

test('two expirations: the graph ends on the first, the later leg keeps value and depends on volatility', () => {
  const l = mk('calendar_call'), r = C.read(l, S, at); assert.equal(r.end, C.expiryAt(plus(30))); assert.ok(r.modeled); assert.equal(r.breakevens.length, 2); assert.ok(r.breakevens[0] < 100 && r.breakevens[1] > 100);
  near(r.maxLoss, r.net, Math.abs(r.net) * 0.02, 'about the cost'); assert.ok(C.read(l, S, { ...at, shift: 0.05 }).maxProfit > r.maxProfit); assert.ok(C.read(l, S, { ...at, shift: -0.1 }).maxProfit < r.maxProfit);
  const rev = l.map(x => ({ ...x, side: x.side === 'buy' ? 'sell' : 'buy' })); assert.equal(C.read(rev, S, at).maxLoss, 'unlimited', 'the later sold call is not covered by one that expires first'); assert.deepEqual(C.uncovered(rev), { calls: 1, puts: 0 }); assert.deepEqual(C.uncovered(l), { calls: 0, puts: 0 });
});

test('Greeks of a position, in words and dollars', () => {
  const g = C.totals([{ kind: 'stock', side: 'buy', qty: 100, premium: 100 }, ...mk('covered_call').slice(1)], S, T0); assert.ok(g.delta > 60 && g.delta < 80); assert.ok(g.theta > 0 && g.gamma < 0 && g.vega < 0);
  const w = C.greekWords({ delta: -45.4, gamma: 0, theta: -12.3, vega: 30, rho: 2 }); assert.equal(w.delta, 'Loses about $45 if the stock rises $1, like being short 45.4 shares'); assert.equal(w.theta, 'Loses about $12 a day from time decay'); assert.equal(w.gamma, 'Delta stays about the same');
});

test('warnings: early assignment, wide spreads, no bid, soon', () => {
  const ids = l => C.warnings(l, S, at).map(w => w.id), k = { kind: 'put', side: 'sell', qty: 1, strike: 110, expiration: plus(30), premium: 11, iv: 0.3, symbol: 'X', bid: 10, ask: 12 };
  assert.deepEqual(ids([k]), ['putcash', 'assign', 'wide']); assert.match(C.warnings([k], S, at)[0].text, /\$11,000/); assert.ok(ids([{ ...k, bid: 0, ask: 0.05 }]).includes('nobid')); assert.ok(ids([{ ...k, expiration: plus(1) }]).includes('soon'));
});

test('covered calls and cash-secured puts: yearly returns, what is given up, the price paid', () => {
  const c = C.coveredCalls([{ type: 'call', strike: 110, expiration: plus(36.5), bid: 0.9, ask: 1.1, delta: 0.2 }], S, { ...at, cost: 80 })[0]; near(c.kept, 10, 0.2); near(c.called, 110, 2); near(c.even, 99, 1e-9); near(c.gain, 3100, 1e-9); near(c.room, 10, 1e-9);
  const p = C.securedPuts([{ type: 'put', strike: 95, expiration: plus(36.5), bid: 1.9, ask: 1.9, delta: -0.3 }], S, at)[0]; assert.equal(p.cash, 9500); near(p.price, 93.1, 1e-9); near(p.below, 6.9, 1e-9); near(p.yield, 20, 0.3);
});

test('what a chain says: put/call ratio, smile, realized volatility, rich or cheap, kinds of dates', () => {
  assert.deepEqual(C.putCall(N).oi, { calls: 5000, puts: 2500, ratio: 0.5 }); const s = C.smile(N, S); assert.ok(s[0].iv > s.at(-1).iv); assert.ok(s.every((x, i) => !i || x.k > s[i - 1].k));
  const flat = C.realized(Array.from({ length: 40 }, (_, i) => 100 * 1.01 ** i), 10); assert.equal(flat[9], null); near(flat[39], 0, 1e-9); const zig = C.realized(Array.from({ length: 40 }, (_, i) => (i % 2 ? 101 : 100)), 20); near(zig[39], 0.162, 0.002);
  assert.equal(C.richCheap(0.4, 0.2).word, 'rich'); assert.equal(C.richCheap(0.2, 0.3).word, 'cheap'); assert.equal(C.richCheap(null, 0.2), null);
  assert.deepEqual(['2027-01-15', '2027-01-22', '2028-01-21'].map(d => C.expiryKind(d, T0)), ['monthly', 'weekly', 'leaps']);
});

test('the order: one multi-leg order with the smallest ratios, a credit as a negative limit', () => {
  const l = mk('iron_condor').map(x => ({ ...x, qty: 2 })), o = C.orderOf(l, 3, -2.4); assert.equal(o.order_class, 'mleg'); assert.equal(o.qty, 6); assert.equal(o.limit_price, '-1.20'); assert.deepEqual(o.legs.map(x => x.ratio_qty), [1, 1, 1, 1]); assert.deepEqual(o.legs.map(x => x.position_intent), ['buy_to_open', 'sell_to_open', 'sell_to_open', 'buy_to_open']);
  const one = C.orderOf(mk('covered_call'), 2, -1.5); assert.deepEqual([one.side, one.qty, one.limit_price, one.order_class], ['sell', 2, '1.50', undefined]); assert.deepEqual(C.orderOf(mk('butterfly'), 1, 0.5).legs.map(x => x.ratio_qty), [1, 2, 1]);
  const n = C.netPrice(mk('bull_call')); assert.ok(n.now > n.mid && n.mid > 0); const cr = C.netPrice(mk('iron_condor')); assert.ok(cr.now > cr.mid && cr.mid < 0, 'filling at once brings in less');
});

test('legs from a link or the browser are cleaned', () => {
  assert.deepEqual(C.cleanLegs([null, { kind: 'x' }, { kind: 'call', strike: 5 }, { kind: 'call', strike: -1, expiration: '2027-01-15' }]), []); const [l] = C.cleanLegs([{ kind: 'put', side: '<b>', qty: 1e9, strike: '95', expiration: '2027-01-15', premium: -3, iv: 99, symbol: '<img>', evil: 1 }]);
  assert.deepEqual(l, { kind: 'put', side: 'buy', qty: 100000, premium: 0, symbol: undefined, strike: 95, expiration: '2027-01-15', iv: 10, bid: null, ask: null, delta: null }); assert.equal(C.cleanLegs(Array(20).fill({ kind: 'stock' })).length, 8);
});

test('a chain row: Greeks worked out when the feed has none, open interest from the contract list; shared answers', async () => {
  const c = { symbol: 'ZZ270203C00100000', type: 'call', strike: 100, expiration: plus(30), bid: 3, ask: 3.2, iv: 0.3 }, r = OD.row(c, 100, new Map([[c.symbol, 77]]), T0); assert.equal(r.openInterest, 77); near(r.delta, 0.53, 0.01); assert.ok(r.rho > 0 && r.itm > 0.4); assert.equal(OD.row({ ...c, iv: 0 }, 100, null, T0).delta, null); assert.equal(OD.row({ ...c, greeks: { delta: 0.9 } }, 100, null, T0).delta, 0.9);
  let n = 0; const get = () => new Promise(ok => setTimeout(() => ok(++n), 5)); assert.deepEqual(await Promise.all([OD.once('t', 1000, get), OD.once('t', 1000, get)]), [1, 1]); await assert.rejects(OD.once('bad', 1000, () => { throw new Error('x'); })); assert.equal(await OD.once('bad', 1000, () => 5), 5);
  assert.equal(OD.feedLabel().level, 'delayed');
});
