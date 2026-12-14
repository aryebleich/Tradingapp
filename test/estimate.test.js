// INVEST-01 (registry P-18): return estimates for a fund mix, behind the "Return estimates" legal gate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const E = await import('../src/wealth/estimate.js');
const S = await import('../src/admin/site.js');
let srv;
before(async () => { srv = await serve(); await S.siteSet('legalGates', {}); });
after(async () => { await S.siteSet('legalGates', {}); srv?.close(); });

test('estimate: funds map to asset classes; unknown symbols count as stocks and are named', () => {
  const { weights, guessed } = E.classMix({ VTI: 60, BND: 30, VGSH: 5, SGOV: 5, ZZZQ: 0 });
  assert.deepEqual(Object.keys(weights).sort(), ['bonds', 'cash', 'shortBonds', 'stocks']);
  assert.equal(Math.round(weights.stocks * 100), 60);
  assert.deepEqual(E.classMix({ ABCD: 50, VTI: 50 }).guessed, ['ABCD']);
  assert.throws(() => E.classMix({}), /1 to 200/);
  assert.throws(() => E.classMix({ '<b>': 10 }), /not a fund symbol/);
  assert.throws(() => E.classMix({ VTI: -5 }), /between 0 and/);
  assert.equal(Math.round(E.classMix({ VTI: 6000, SGOV: 4000 }).weights.stocks * 100), 60, 'dollar values work too');
  assert.match(E.estimate({ mix: { AAPL: 100 }, paths: 100 }).note, /swings far more/);
  assert.throws(() => E.classMix({ VTI: 0 }), /add up to 0/);
});

test('estimate: a range, never one number; same question, same answer; more stocks, wider range', () => {
  const a = E.estimate({ mix: { VTI: 60, BND: 40 }, amount: 10000, monthly: 100, years: 20, paths: 500 });
  const b = E.estimate({ mix: { VTI: 60, BND: 40 }, amount: 10000, monthly: 100, years: 20, paths: 500 });
  assert.deepEqual(a, b);
  assert.equal(a.estimate, true);
  assert.ok(a.end.low < a.end.middle && a.end.middle < a.end.high);
  assert.ok(a.endAfterInflation.middle < a.end.middle);
  assert.equal(a.putIn, 10000 + 100 * 240);
  assert.ok(a.yearly.badYear < 0, 'a bad year is a loss');
  assert.match(a.limits, /not a promise/); assert.match(a.source, /Damodaran/); assert.match(a.method, /percentile/);
  const stocks = E.estimate({ mix: { VTI: 100 }, years: 20, paths: 500 }), cash = E.estimate({ mix: { SGOV: 100 }, years: 20, paths: 500 });
  assert.ok(stocks.end.high / stocks.end.low > cash.end.high / cash.end.low);
  assert.throws(() => E.estimate({ mix: { VTI: 100 }, years: 80 }), /Years/);
  assert.throws(() => E.estimate({ mix: { VTI: 100 }, amount: 0, monthly: 0 }), /starting amount/);
});

test('estimate route: signed in only, off until the owner turns on the gate', async () => {
  assert.equal((await srv.client()('/estimate')).status, 401);
  const c = srv.client(); await c.signup('estimate-member@example.com');
  assert.equal((await c('/estimate')).body.on, false);
  const off = await c('/estimate', { mix: { VTI: 100 } });
  assert.equal(off.status, 403); assert.equal(off.body.off, true);
  await S.siteSet('legalGates', { returnEstimates: { on: true, at: Date.now() } });
  assert.equal((await c('/estimate')).body.on, true);
  const on = await c('/estimate', { mix: { VTI: 60, BND: 40 }, amount: 5000, monthly: 50, years: 10 });
  assert.equal(on.status, 200, JSON.stringify(on.body)); assert.equal(on.body.years, 10); assert.ok(on.body.end.middle > 0);
  assert.equal((await c('/estimate', { mix: 'VTI' })).status, 400);
  await S.siteSet('legalGates', {});
});
