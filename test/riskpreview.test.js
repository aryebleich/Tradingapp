// RISK-01: what one order could lose, how it fits the account, and the opt-in entry rules.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startMock } from './mock-alpaca.js';
import { serve } from './client.js';
import { previewOf, entryRules, rewardRisk, sharesFor, widensStop, yearlyVol } from '../src/trading/riskpreview.js';
import { riskHtml } from '../public/riskpreview.js';

const acct = { equity: 10000, cash: 6000, positions: [{ symbol: 'SPY', qty: 10, value: 1000 }, { symbol: 'TQQQ', qty: 60, value: 3000 }] };

test('a buy with a stop: worst case, loss at the stop, days, weight, exposure', () => {
  const p = previewOf({ symbol: 'SPY', side: 'buy', qty: 20, entry: 100, stop: 95, target: 115, acct, vol: 15.8745, riskPct: 0.5, stopFrom: 'order' });
  assert.equal(p.kind, 'long'); assert.deepEqual(p.worst, { usd: 2000, pct: 20 });
  assert.equal(p.atStop.usd, 100); assert.equal(p.rewardRisk, 3); assert.equal(p.fits.shares, 10);
  assert.equal(p.typicalDay.usd, 20); assert.equal(p.roughDay.usd, 40); // 15.87% a year is 1% a day
  assert.deepEqual(p.weight, { before: 10, after: 30 });
  assert.deepEqual(p.exposure, { before: 100, after: 120 }); // TQQQ counts three times: 9000 + 1000
  assert.deepEqual(p.warnings.map(w => w.key), ['weight', 'exposure']);
  assert.equal(p.cash.borrowed, 0);
});

test('shorts have no limit, leveraged funds carry their risk note, margin is named, sells only reduce', () => {
  const s = previewOf({ symbol: 'XYZ', side: 'sell', qty: 5, entry: 50, acct });
  assert.equal(s.kind, 'short'); assert.equal(s.worst, null); assert.equal(s.warnings[0].key, 'short');
  assert.match(riskHtml(s), /No limit/);
  const l = previewOf({ symbol: 'SOXL', side: 'buy', qty: 100, entry: 70, acct, vol: 90 });
  assert.equal(l.cash.borrowed, 1000); assert.ok(l.warnings.some(w => w.key === 'margin')); assert.match(l.warnings.at(-1).text, /high-risk/);
  const c = previewOf({ symbol: 'SPY', side: 'sell', qty: 4, entry: 100, acct });
  assert.equal(c.kind, 'close'); assert.equal(c.worst, undefined); assert.equal(c.weight.after, 6); assert.match(riskHtml(c), /smaller/);
  const flip = previewOf({ symbol: 'SPY', side: 'sell', qty: 15, entry: 100, stop: 110, acct });
  assert.equal(flip.kind, 'short'); assert.equal(flip.atStop.usd, 50); // only the 5 shares sold short
  assert.ok(previewOf({ symbol: 'SPY', side: 'buy', qty: 1, entry: 100, stop: 120, acct }).warnings.some(w => w.key === 'stopside'));
});

test('crypto: tiny amounts keep their value, sizes are fractional, and volatility uses 365 days', () => {
  const p = previewOf({ symbol: 'BTC/USD', side: 'buy', qty: 50 / 60000, entry: 60000, stop: 54000, acct, vol: 38.21, riskPct: 1 });
  assert.equal(p.worst.usd, 50); assert.equal(p.atStop.usd, 5); assert.equal(p.typicalDay.usd, 1); assert.equal(p.fits.shares, 0.016666);
  assert.equal(yearlyVol([1, 2, 3]), null);
  const c = Array.from({ length: 21 }, (_, i) => (i % 2 ? 101 : 100)); assert.ok(Math.abs(yearlyVol(c) - 19.5) < 0.2);
});

test('entry rules and locked stops', () => {
  assert.equal(rewardRisk('sell', 100, 105, 90), 2); assert.equal(rewardRisk('buy', 100, 105, 110), null);
  assert.equal(sharesFor({ equity: 10000, riskPct: 1, entry: 100, stop: 97 }), 33);
  const o = { side: 'buy', qty: 10, entry: 100, stop: 95, target: 107, equity: 10000 };
  assert.match(entryRules({ minRewardRisk: 2 }, o), /at least 2:1.*1\.40:1/);
  assert.equal(entryRules({ minRewardRisk: 2 }, { ...o, target: 110 }), null);
  assert.match(entryRules({ riskPct: 0.3 }, o), /\$50\.00 at its stop.*\$30\.00.*6 shares would fit/);
  assert.equal(entryRules({ riskPct: 0.3, minRewardRisk: 2 }, { ...o, stop: null }), null);
  const stop = { side: 'sell', type: 'stop', stop_price: '90' };
  assert.match(widensStop(stop, { stop_price: '85' }, 10), /can move up from \$90\.00/);
  assert.equal(widensStop(stop, { stop_price: '95' }, 10), null);
  assert.equal(widensStop(stop, { stop_price: '85' }, 0), null); // a short entry, not protection
  assert.match(widensStop({ ...stop, side: 'buy' }, { stop_price: '95' }, -10), /can move down/);
  assert.match(widensStop({ side: 'sell', type: 'trailing_stop', trail_percent: '3' }, { trail: '5' }, 10), /tighter/);
});

let srv, mock; before(async () => { mock = await startMock(); srv = await serve(); }); after(() => { srv.close(); mock.close?.(); });

test('the route: a dry run of the member\'s rules, and nothing is ordered', async () => {
  const c = srv.client(); await c.signup('riskprev@example.com');
  const pre = body => c('/risk/preview', { account: 'paper', symbol: 'SPY', side: 'buy', ...body });
  let r = await pre({ notional: 5000 });
  assert.equal(r.status, 200); assert.equal(r.body.worst.usd, 5000); assert.equal(r.body.rules.blocked, null); assert.equal(r.body.atStop, null);
  assert.equal((await c('/risk', { maxOrderUsd: 1000, guardStopPct: 10, guardAccounts: ['paper'], riskPct: 1, minRewardRisk: 2, lockStops: true }, 'PUT')).status, 200);
  r = await pre({ notional: 5000 });
  assert.match(r.body.rules.blocked, /over your \$1000 limit/); assert.equal(r.body.atStop.usd, 500); assert.equal(r.body.atStop.from, 'guard');
  assert.match((await pre({ qty: 1, price: 100, stop: 99, target: 101 })).body.rules.blocked, /at least 2:1/);
  assert.equal((await c('/account?account=paper')).body.positions.length, 0);
  // An older client that leaves the new rules out keeps them.
  const s = (await c('/risk', { maxOrderUsd: 0 }, 'PUT')).body.settings; assert.equal(s.riskPct, 1); assert.equal(s.lockStops, true); assert.equal(s.maxOrderUsd, 0);
  assert.equal((await pre({ symbol: 'SPY261218C00600000', qty: 1 })).status, 400); assert.equal((await pre({})).status, 400);
  assert.equal((await srv.client()('/risk/preview', { symbol: 'SPY', qty: 1 })).status, 401);
});
