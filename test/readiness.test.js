// READY-01: the paper-to-live checklist informs, and shows only before the first real-money order.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { checklist, firstLive } from '../src/trading/readiness.js';
import { logOrder } from '../src/trading/risk.js';
import { run } from '../src/core/db.js';
import { riskHtml, readyHtml } from '../public/riskpreview.js';

test('the list: nothing done, all done, and no promise in the words', () => {
  const none = checklist({}); assert.equal(none.done, 0); assert.equal(none.total, 6);
  const all = checklist({ trades: 25, kept: 30, risk: { maxDailyLossPct: 2, riskPct: 1 }, lesson: true, mfa: true });
  assert.equal(all.done, 6); assert.match(all.items[0].note, /^20 of 20/);
  assert.match(none.note, /most day traders lose money/); assert.doesNotMatch(JSON.stringify(all), /guarantee|you are ready/i);
  assert.match(readyHtml(none, { links: true }), /href="#\/risk"/); assert.doesNotMatch(readyHtml(none), /href=/);
  const p = { kind: 'close', symbol: 'SPY', weight: {}, cash: { after: 1 }, warnings: [], ready: none };
  assert.match(riskHtml(p), /first real-money order/); assert.doesNotMatch(riskHtml({ ...p, ready: null }), /first real-money/);
});

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());
test('the route counts the member\'s own facts; the review shows it once, for real money only', async () => {
  assert.equal((await srv.client()('/daycoach/ready')).status, 401);
  const c = srv.client(), u = await c.signup('ready@example.com');
  await c('/risk', { maxDailyLossUsd: 100, maxOrderUsd: 500 }, 'PUT');
  await run('INSERT INTO day_plans (user_id, day, plan, review, updated_at) VALUES (?,?,?,?,?),(?,?,?,?,?)', u.id, '2026-12-01', '{}', '{"kept":true}', 1, u.id, '2026-12-02', '{}', '{"kept":false}', 1);
  const r = (await c('/daycoach/ready')).body, on = r.items.filter(i => i.ok).map(i => i.key);
  assert.deepEqual(on, ['loss', 'size']); assert.match(r.items[1].note, /^1 of 30/);
  assert.equal((await c('/risk/preview', { account: 'paper', symbol: 'SPY', qty: 1 })).body.ready, null);
  assert.equal(await firstLive(u.id, 'alpaca', false), null); assert.equal((await firstLive(u.id, 'alpaca', true)).done, 2);
  await logOrder(u.id, 'alpaca', { symbol: 'SPY', side: 'buy', value: 10 }, 'web');
  assert.equal(await firstLive(u.id, 'alpaca', true), null); assert.ok(await firstLive(u.id, 'schwab', true));
});
