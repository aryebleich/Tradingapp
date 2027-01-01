// EXPL-01: every automated trade keeps its reason; a reason is never made up afterwards, and never stops an order.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';
import { ruleValues, strategyWhy, reasonOf, byHand, cleanWhy, weekAutos } from '../src/trading/why.js';
import { verdictHistory } from '../src/rotation/reality.js';
import { placeOrder, recordFill, saveIntent } from '../src/trading/brokers.js';
import { all, one } from '../src/core/db.js';
(await import('../src/trading/paperorders.js')).deps.status = () => 'open'; // the clock of the computer never decides a test (E-13)

test('rule values: only the lines that were true, with their numbers', () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 + i);
  assert.equal(ruleValues('Close > SMA(20)\nClose < 50', up), 'the price was 129, above SMA(20) (119.5)');
  assert.match(ruleValues('RSI(14) >= 70', up), /^RSI\(14\) was 100, at or above 70$/);
  assert.match(ruleValues('Close crosses_above 128', up.slice(0, 30)), /^the price \(129\) crossed above 128$/);
  assert.equal(ruleValues('nonsense', up), 'its rule was met');
});

test('strategy reasons: a tree step, a rank, a sell, the throttle, and broken data', () => {
  const s = { name: 'My plan', spec: { params: { lookback: 126 } } };
  const tree = { weights: { TQQQ: 1 }, sleeves: [{ ticker: 'TQQQ', path: [{ label: 'SPY Close vs SMA(200)', decision: '600 > 550 → BUY TQQQ' }] }] };
  assert.equal(strategyWhy(s, tree, 'TQQQ', 'buy'), '"My plan" said to raise TQQQ to its 100% share. SPY Close vs SMA(200): 600 > 550.');
  assert.match(strategyWhy(s, tree, 'BIL', 'sell'), /sell BIL, which is no longer picked \(now TQQQ 100%\)/);
  const rank = { weights: { XLK: 0.5 }, ranking: [{ ticker: 'XLE', score: 20 }, { ticker: 'XLK', score: 12.34 }], capital: { throttle: 0.5 } };
  assert.equal(strategyWhy(s, rank, 'XLK', 'buy'), '"My plan" said to raise XLK to its 50% share. XLK ranked 2 of 2 by its 126-day return (+12.3%). Reality Check had cut its money to 50%.');
  assert.equal(strategyWhy(null, null, 'X', 'sell'), 'The strategy moved to its new targets.');
});

test('an old trade says its values were not saved; hand trades are not automations', () => {
  assert.deepEqual(reasonOf({ source: 'bot' }), { text: 'Sent by an automation. The values behind it were not saved with this trade.', saved: false });
  assert.equal(byHand({ source: 'web' }), true); assert.equal(byHand({ source: 'paper-limit', why: 'x' }), false); assert.equal(byHand({ source: 'scanner:3' }), false);
  assert.equal(cleanWhy('  a\n b '), 'a b'); assert.equal(cleanWhy(''), null); assert.equal(cleanWhy('x'.repeat(900)).length, 400);
});

test('Reality Check history: learning first, then the day the verdict changed', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ day: `2026-01-${i + 1}`, ret: i < 25 ? 0.001 : -0.02 })), h = verdictHistory(rows, { mean: 0.001, sd: 0.01, dd: 30 });
  assert.equal(h.days.length, 40); assert.equal(h.days[0].status, 'learning'); assert.equal(h.days[22].status, 'healthy'); assert.equal(h.days.at(-1).status, 'drifting');
  assert.equal(h.changes.at(-1).from, 'learning'); assert.equal(h.changes[0].status, 'drifting');
  assert.deepEqual(verdictHistory([], null), { days: [], changes: [] });
});

// The guard: a new automation must send its reason too.
test('every automated placeOrder call in the code carries a reason', () => {
  const files = fs.readdirSync('src', { recursive: true }).filter(f => f.endsWith('.js')), bad = [];
  for (const f of files) fs.readFileSync('src/' + f, 'utf8').split('\n').forEach((l, i) => {
    if (!/(await |=> )(deps\.)?placeOrder\(/.test(l) || /why/.test(l) || /'(sms|hotline|web|manual)'\)/.test(l)) return;
    if (/placeOrder\(userId, venue, \{ \.\.\.order|placeOrder\(userId, account, o, SOURCE\)|placeOrder\(userId, o\.account, body, source\)|'agent'\)/.test(l)) return; // the reason travels inside the order
    bad.push(`src/${f}:${i + 1}`);
  });
  assert.deepEqual(bad, []);
});

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());
test('the reason is saved with the fill, also through a resting order and an Alpaca order; only its owner reads it', async () => {
  assert.equal((await srv.client()('/why')).status, 401);
  const c = srv.client(), u = await c.signup('why@example.com'), other = srv.client(); await other.signup('why2@example.com');
  await placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'buy', qty: 2, why: 'Rule bot "A": <b>RSI</b> was 27.' }, 'bot');
  await placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'buy', qty: 1, type: 'limit', limit_price: 330, time_in_force: 'day', why: 'Leveraged ETF breakout: test.' }, 'levorb');
  await placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'sell', qty: 1 }, 'web');
  await saveIntent(u.id, 'alpaca', 'ord-1', { symbol: 'QQQ', side: 'sell', source: 'income', why: 'Options income on QQQ: test.' });
  await recordFill(u.id, 'alpaca', 'QQQ', 'sell', 1, 2, 'alpaca', { brokerId: 'ord-1' });
  const f = await one("SELECT source, why FROM fills WHERE broker_order_id = 'ord-1'"); assert.equal(f.source, 'income'); assert.match(f.why, /Options income/);
  assert.ok((await all('SELECT price_source FROM fills WHERE user_id = ?', u.id)).every(x => x.price_source && !/RSI|test/.test(x.price_source)));
  const d = (await c('/why')).body.trades; assert.equal(d.length, 2);
  assert.ok(d.every(t => t.saved)); assert.deepEqual(d.map(t => t.by).sort(), ['Leveraged ETF breakout', 'Rule bot']);
  const j = (await c('/insights/journal')).body.trips[0]; assert.match(j.whyIn, /RSI/); assert.equal(j.whyOut, 'You placed this order.');
  const autos = (await c('/insights/coach')).body.autos; assert.equal(autos.length, 2); assert.equal(autos.find(a => a.name === 'Rule bot').closed, 1);
  assert.equal((await other('/why')).body.trades.length, 0);
  assert.equal((await all('SELECT 1 FROM fills WHERE user_id = ? AND why IS NULL', u.id)).length, 1);
});
