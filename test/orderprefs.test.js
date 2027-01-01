// EXEC-01 and POS-07: order notices never need a tick, one tap only on practice money, saved orders, Positions settings.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';
import { cleanOrders, cleanPreset, presetText, canTap, shown, NOTICES, MAX_PRESETS, MAX_SIZES, sizeText } from '../public/orderprefs.js';
import { warningsOf } from '../public/order-core.js';
import { cleanPrefs } from '../public/pages/posgroup.js';
const srv = await serve(); after(() => srv.close());

test('one tap: off at first, never on real money, a view-only or a linked account, and not past a serious notice', () => {
  const on = cleanOrders({ oneTap: true }), paper = { id: 'paper', live: false }, far = warningsOf({ symbol: 'KO', side: 'buy', type: 'limit', limit: 90 }, { price: 60, bid: 59.9, ask: 60.1, open: true });
  assert.equal(cleanOrders(null).oneTap, false); assert.equal(cleanOrders({ oneTap: 'yes' }).oneTap, false); assert.equal(canTap(cleanOrders(null), paper), false);
  assert.equal(canTap(on, paper), true); assert.equal(canTap(on, { id: 'alpaca', live: true }), false); assert.equal(canTap(on, { id: 'x' }), false, 'unknown is not practice'); assert.equal(canTap(on, null), false);
  assert.equal(canTap(on, { live: false, viewOnly: true }), false); assert.equal(canTap(on, { live: false, manual: true }), false);
  assert.ok(far.some(w => w.key === 'band')); assert.equal(canTap(on, paper, far), false); assert.equal(canTap(cleanOrders({ oneTap: true, mute: ['band'] }), paper, far), true);
});
test('notices: hidden ones stay hidden, a halt always shows', () => {
  const p = cleanOrders({ mute: ['band', 'halt', 'nope', 'band'] }); assert.deepEqual(p.mute, ['band']); assert.ok(!('halt' in NOTICES));
  assert.deepEqual(shown(p, [{ key: 'band' }, { key: 'halt' }, { key: 'spread' }]).map(w => w.key), ['halt', 'spread']);
});
test('no order screen asks for a tick on a price notice', () => {
  for (const f of ['public/orderkit.js', 'public/chart-orders.js', 'public/pages/simple.js']) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /type="checkbox"[^>]*required/, f);
});
test('saved orders: checked, no price kept, one per name, at most ' + MAX_PRESETS, () => {
  assert.equal(cleanPreset({ name: 'a' }), null); assert.equal(cleanPreset({ name: '', qty: 1 }), null); assert.equal(cleanPreset({ name: 't', type: 'trailing_stop', qty: 1 }), null);
  assert.deepEqual(cleanPreset({ name: ' <b>Small ', type: 'limit', qty: '10', limit_price: 50, tif: 'x' }), { name: 'bSmall', side: 'buy', type: 'limit', qty: 10, tif: 'day' });
  assert.deepEqual(cleanPreset({ name: 'd', notional: 250, side: 'sell' }), { name: 'd', side: 'sell', type: 'market', notional: 250 }); assert.equal(cleanPreset({ name: 'd', type: 'limit', notional: 250 }), null);
  assert.equal(cleanOrders({ presets: [{ name: 'A', qty: 1 }, { name: 'a', qty: 2 }, ...Array.from({ length: 30 }, (_, i) => ({ name: 'n' + i, qty: 1 }))] }).presets.length, MAX_PRESETS);
});
test('E-18 and X-10: a saved buy keeps its stop, target and size rule; a limit can walk; nothing is saved with less protection', () => {
  const b = { name: 'Swing', side: 'buy', type: 'market', qty: 10, stopPct: 2, targetPct: 4.005, tif: 'gtc' };
  assert.deepEqual(cleanPreset(b), { name: 'Swing', side: 'buy', type: 'market', qty: 10, stopPct: 2, targetPct: 4.01, tif: 'gtc' }); assert.equal(cleanPreset({ ...b, tif: 'day' }).tif, 'day', 'today only stays today only');
  const r = cleanPreset({ ...b, riskPct: 1, type: 'limit', tif: 'gtc' }); assert.deepEqual(r, { name: 'Swing', side: 'buy', type: 'limit', riskPct: 1, stopPct: 2, targetPct: 4.01, tif: 'gtc' }); assert.deepEqual(cleanPreset(r), r, 'cleaned twice is the same');
  assert.equal(presetText(r), 'Buy with 1% of the account at risk · limit · stop 2%, target 4.01% · until cancelled');
  for (const x of [{ stopPct: 60 }, { targetPct: 0 }, { side: 'sell' }, { type: 'stop' }, { qty: 1.5 }, { riskPct: 11 }, { walk: true, type: 'limit' }]) assert.equal(cleanPreset({ ...b, ...x }), null, JSON.stringify(x));
  assert.equal(cleanPreset({ name: 'x', riskPct: 1 }), null, 'risk needs a stop');
  assert.deepEqual(cleanPreset({ name: 'W', type: 'limit', qty: 5, walk: true }), { name: 'W', side: 'buy', type: 'limit', qty: 5, walk: true, tif: 'day' }); assert.equal(cleanPreset({ name: 'W', qty: 5, walk: true }).walk, undefined, 'only a limit walks');
});
test('E-10: a starting size per symbol, checked; none saved leaves the settings as they were', () => {
  assert.deepEqual(cleanOrders({ sizes: { aapl: { qty: '10', notional: 5 }, 'BTC/USD': { notional: 50 }, '<b>': { qty: 1 }, KO: { qty: -1 }, PEP: null } }).sizes, { AAPL: { qty: 10 }, 'BTC/USD': { notional: 50 } });
  assert.equal('sizes' in cleanOrders({ sizes: {} }), false); assert.equal('sizes' in cleanOrders({ sizes: [{ qty: 1 }] }), false); assert.equal(Object.keys(cleanOrders({ sizes: Object.fromEntries(Array.from({ length: 150 }, (_, i) => ['A' + i, { qty: 1 }])) }).sizes).length, MAX_SIZES);
  assert.equal(cleanOrders(JSON.parse('{"sizes":{"__proto__":{"qty":3}}}')).sizes, undefined); assert.deepEqual([sizeText({ qty: 1 }), sizeText({ qty: 10 }), sizeText({ notional: 250 })], ['1 share', '10 shares', '$250']);
});
test('the settings are kept with the account, one member never sees another\'s', async () => {
  const a = srv.client(), b = srv.client(); await a.signup('op-a@example.com'); await b.signup('op-b@example.com');
  assert.equal((await srv.client()('/prefs/orders')).status, 401);
  const r = await a('/prefs/orders', { value: { oneTap: true, mute: ['spread', 'halt'], presets: [{ name: 'Ten', qty: 10 }], extra: 1 } }, 'PUT'); assert.equal(r.status, 200);
  assert.deepEqual((await a('/prefs/orders')).body.value, { oneTap: true, mute: ['spread'], presets: [{ name: 'Ten', side: 'buy', type: 'market', qty: 10 }] }); assert.equal((await b('/prefs/orders')).body.value, null);
});
test('Positions settings: order, profit and loss, and the first list are checked and kept', async () => {
  const d = cleanPrefs({}); assert.deepEqual([d.sort, d.pnl, d.start], ['last', 'both', 'one']); const x = cleanPrefs({ sort: 'pl|asc', pnl: 'pct', start: 'all' }); assert.deepEqual([x.sort, x.pnl, x.start], ['pl|asc', 'pct', 'all']); assert.equal(cleanPrefs({ sort: 'id;drop' }).sort, 'last');
  const c = srv.client(); await c.signup('op-c@example.com'); await c('/posstrategy/prefs', { pnl: 'usd', start: 'all' }); assert.equal((await c('/posstrategy?account=paper&symbols=')).body.prefs.start, 'all');
  assert.match(fs.readFileSync('public/pages/posgroup.js', 'utf8'), /Single list/); assert.doesNotMatch(fs.readFileSync('public/pages/posgroup.js', 'utf8'), /<b>Combined<\/b>/);
});
