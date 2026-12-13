// INVEST-01 (registry P-19): the fund picker, behind the "Fund picker" legal gate (off by default).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const F = await import('../src/wealth/fundpicker.js');
const S = await import('../src/admin/site.js');
let srv;
before(async () => { srv = await serve(); await S.siteSet('legalGates', {}); });
after(async () => { await S.siteSet('legalGates', {}); srv?.close(); });

test('picks: fit the goal, a minimum the amount meets, lowest cost first, at most three, each with reasons', () => {
  const d = F.pick({ goal: 'growth', amount: 2000 });
  assert.ok(d.picks.length >= 1 && d.picks.length <= 3);
  for (const p of d.picks) { assert.ok(p.min <= 2000); assert.ok(p.why.length >= 3); assert.match(p.holds, /S&P 500|whole US stock market|whole world/); }
  assert.ok(d.picks.every((p, i, a) => i === 0 || a[i - 1].cost <= p.cost), 'cheapest first');
  assert.ok(d.others.every(o => o.against.length), 'every fund left out says why');
  assert.match(d.limits, /Not personal advice/); assert.match(d.limits, /Nothing is bought/);
});

test('picks: the ETF or mutual fund choice, what the member holds, and goals that never mix', () => {
  assert.ok(F.pick({ goal: 'growth', amount: 5000, prefer: 'etf' }).picks.every(p => p.kind === 'ETF'));
  assert.ok(F.pick({ goal: 'growth', amount: 5000, prefer: 'mutual' }).picks.every(p => p.kind === 'Mutual fund'));
  const held = F.pick({ goal: 'growth', amount: 5000, held: ['VOO'] });
  assert.ok(!held.picks.some(p => /S&P 500/.test(p.holds)), 'nothing that holds the same as VOO');
  assert.match(held.others.find(o => o.symbol === 'IVV').against.join(), /already hold VOO/);
  assert.ok(F.pick({ goal: 'steady', amount: 5000 }).picks.every(p => !/stocks/i.test(p.holds)), 'no stock fund in steadier money');
  assert.throws(() => F.pick({ goal: 'moon' }), /Pick a goal/);
  assert.throws(() => F.pick({ goal: 'growth', amount: -1 }), /amount/);
  assert.throws(() => F.pick({ goal: 'growth', prefer: 'crypto' }), /ETFs, mutual funds/);
});

test('route: signed in only, off until the owner turns on the gate', async () => {
  assert.equal((await srv.client()('/fundpicker')).status, 401);
  const c = srv.client(); await c.signup('fundpicker@example.com');
  assert.equal((await c('/fundpicker')).body.on, false);
  assert.equal((await c('/fundpicker', { goal: 'growth' })).status, 403);
  await S.siteSet('legalGates', { fundPicker: { on: true, at: Date.now() } });
  const r = await c('/fundpicker', { goal: 'world', amount: 1000, prefer: 'any', account: 'paper' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.picks.length);
  assert.equal((await c('/fundpicker', { goal: 'nope' })).status, 400);
  await S.siteSet('legalGates', {});
});
