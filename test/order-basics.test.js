// PRO-05: order basics on the practice account, and the shared rules behind the tickets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import * as OC from '../public/order-core.js';
const DS = await import('../src/market/datasources.js');
const P = await import('../src/trading/paperorders.js');
P.deps.status = () => 'open'; // the clock of the computer never decides a test (E-13)
const DB = await import('../src/core/db.js');
const H = await import('../src/market/halts.js');

test('order states, price steps and trailing stops', () => {
  for (const [raw, key] of [['pending_new', 'sent'], ['new', 'accepted'], ['partially_filled', 'partial'], ['filled', 'filled'], ['canceled', 'cancelled'], ['partly filled, rest canceled', 'cancelled'], ['pending_replace', 'changing'], ['pending_cancel', 'cancelling'], ['rejected', 'rejected'], ['done_for_day', 'expired'], ['open (waiting for its price)', 'working']]) assert.equal(OC.stateKey(raw), key, raw);
  const a = OC.fromAlpaca({ id: 'x', symbol: 'SPY', side: 'buy', type: 'limit', qty: '10', filled_qty: '4', filled_avg_price: '99.5', status: 'partially_filled', submitted_at: '2026-12-29T15:00:00Z', updated_at: '2026-12-29T15:00:05Z' });
  assert.deepEqual([a.state, a.filled, a.remaining, a.timeline.map(x => x.state)], ['partial', 4, 6, ['sent', 'partial']]);
  assert.equal(OC.toTick(10.005, 'SPY'), 10.01); assert.equal(OC.toTick(0.12345, 'X'), 0.1235); assert.equal(OC.offTick(10.01, 'SPY'), false); assert.equal(OC.offTick(10.013, 'SPY'), true); assert.equal(OC.offTick(1.23456, 'BTC/USD'), false);
  assert.equal(OC.trailStop({ side: 'sell', water: 100, pct: 5 }, 'SPY'), 95); assert.equal(OC.trailStop({ side: 'buy', water: 100, amount: 2.5 }, 'SPY'), 102.5);
});

test('size by risk: the math, and what caps it', () => {
  const r = OC.sizeByRisk({ entry: 100, stop: 95, riskPct: 1, equity: 100000, power: 100000 });
  assert.deepEqual([r.qty, r.riskUsd, r.perShare, r.cappedBy], [200, 1000, 5, null]);
  assert.deepEqual((x => [x.qty, x.cappedBy])(OC.sizeByRisk({ entry: 100, stop: 99.9, risk: 1000, equity: 1e5, power: 5000 })), [50, 'your buying power']);
  assert.match(OC.sizeByRisk({ entry: 100, stop: 99, risk: 1000, equity: 1e5, power: 1e5, maxOrderUsd: 2000 }).cappedBy, /limit per order/);
  assert.equal(OC.sizeByRisk({ entry: 100, stop: 50, risk: 100, equity: 1e5, power: 1e5, maxPositionPct: 10, held: 100 }).qty, 0);
  assert.match(OC.sizeByRisk({ entry: 100, stop: 105, risk: 100, equity: 1 }).error, /below the entry/);
});

test('the second look before an order', () => {
  const keys = (o, d) => OC.warningsOf({ symbol: 'SPY', side: 'buy', ...o }, { price: 100, open: true, ...d }).map(w => w.key);
  assert.deepEqual(keys({ type: 'market' }, { bid: 98, ask: 102 }), ['spread']); assert.deepEqual(keys({ type: 'market' }, { open: false, bid: 90, ask: 110 }), ['closed']);
  assert.ok(keys({ type: 'limit', limit: 120 }).includes('band')); assert.ok(!keys({ type: 'limit', limit: 80 }).includes('band'), 'a low bid gives nothing away');
  assert.ok(keys({ type: 'stop', side: 'sell', stop: 105 }).includes('stopside')); assert.ok(keys({ type: 'stop', side: 'sell', stop: 95 }).includes('gap'));
  assert.ok(keys({ type: 'stop_limit', side: 'sell', stop: 95, limit: 97 }).includes('limitside')); assert.ok(keys({ type: 'stop_limit', side: 'sell', stop: 95, limit: 94 }).includes('nofill'));
  assert.ok(keys({ type: 'trailing_stop', side: 'sell', trailPct: 5 }).includes('trail')); assert.ok(keys({ type: 'market' }, { halted: { reason: 'news' } }).includes('halt'));
});

test('the halt list: open halts only', () => {
  const item = (s, d, h, rd, rt, c) => `<item><ndaq:HaltDate>${d}</ndaq:HaltDate><ndaq:HaltTime>${h}</ndaq:HaltTime><ndaq:IssueSymbol>${s}</ndaq:IssueSymbol><ndaq:ReasonCode>${c}</ndaq:ReasonCode><ndaq:ResumptionDate>${rd}</ndaq:ResumptionDate><ndaq:ResumptionTradeTime>${rt}</ndaq:ResumptionTradeTime></item>`;
  const t = Date.parse('2026-12-29T16:00:00Z'); // 11:00 in New York
  const m = H.parseHalts('<rss><channel>' + item('AAA', '12/29/2026', '10:30:00', '', '', 'T1') + item('BBB', '12/29/2026', '10:00:00', '12/29/2026', '10:05:00', 'LUDP') + item('CCC', '12/29/2026', '10:58:00', '12/29/2026', '11:03:00', 'LUDP') + '</channel></rss>', t);
  assert.deepEqual([...m.keys()], ['AAA', 'CCC']); assert.equal(m.get('AAA').reason, 'news is coming');
});

test('practice orders: trailing stop, change in place, brackets, steps, cancel by symbol, fills, protection', async () => {
  const s = await serve();
  try {
    const real = DS.quote; void real;
    const c = s.client(); await c.signup('orderbasics@example.com'); const uid = (await DB.one("SELECT id FROM users WHERE email = 'orderbasics@example.com'")).id;
    const q = (await c('/quote/SPY')).body.price; assert.ok(q > 1, 'a price for SPY'); const r2 = x => Math.round(x * 100) / 100;
    assert.equal((await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty: 20 })).body.status, 'filled');

    // A trailing stop: the trigger, no trail both ways, and it only moves up.
    let r = await c('/orders', { account: 'paper', symbol: 'SPY', side: 'sell', qty: 5, type: 'trailing_stop', trail_percent: 5, time_in_force: 'gtc' });
    assert.equal(r.status, 200, r.body.error); assert.equal(r.body.stopPrice, OC.trailStop({ side: 'sell', water: q, pct: 5 }, 'SPY')); const trail = r.body.id;
    assert.match((await c('/orders', { account: 'paper', symbol: 'SPY', side: 'sell', qty: 5, type: 'trailing_stop', trail_percent: 5, trail_price: 2 })).body.error, /one of the two/);
    await DB.run('UPDATE paper_orders SET water = ?, stop_price = ? WHERE id = ?', q * 0.9, r2(q * 0.855), trail); await P.runPaperOrders();
    const moved = (await c('/paper/orders/' + trail)).body; assert.equal(moved.best, q); assert.equal(moved.stopPrice, OC.trailStop({ side: 'sell', water: q, pct: 5 }, 'SPY'));
    r = await c('/paper/orders/' + trail, { trail: 8 }, 'PATCH'); assert.equal(r.body.trailPct, 8); assert.equal(r.body.stopPrice, OC.trailStop({ side: 'sell', water: q, pct: 8 }, 'SPY'));
    assert.match((await c('/paper/orders/' + trail, { stop_price: 5 }, 'PATCH')).body.error, /change its trail/);

    // Locked stops: a wider trail is refused, a tighter one is fine.
    await c('/risk', { lockStops: true }, 'PUT'); assert.match((await c('/paper/orders/' + trail, { trail: 9 }, 'PATCH')).body.error, /locked/); assert.equal((await c('/paper/orders/' + trail, { trail: 6 }, 'PATCH')).status, 200); await c('/risk', { lockStops: false }, 'PUT');

    // Change price, size and time in place; never more shares than are free.
    const lim = (await c('/orders', { account: 'paper', symbol: 'SPY', side: 'sell', qty: 5, type: 'limit', limit_price: r2(q * 1.2) })).body;
    r = await c('/paper/orders/' + lim.id, { qty: 6, limit_price: r2(q * 1.25), time_in_force: 'gtc' }, 'PATCH'); assert.deepEqual([r.body.qty, r.body.limitPrice, r.body.tif, r.body.status], [6, r2(q * 1.25), 'gtc', 'open']);
    assert.match((await c('/paper/orders/' + lim.id, { qty: 16 }, 'PATCH')).body.error, /up to 15/);
    r = await c(`/orders/one?account=paper&id=po${lim.id}`); assert.deepEqual([r.body.state, r.body.final, r.body.remaining], ['working', false, 6]); assert.deepEqual(r.body.timeline.map(x => x.state), ['accepted', 'modified']); assert.match(r.body.timeline[1].note, /shares 5 to 6, limit .* stays until cancelled/);

    // A bracket: a new entry price moves both exits, the shares follow, and the target stays above the stop.
    const br = await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty: 3, type: 'limit', limit_price: r2(q * 0.8), order_class: 'bracket', take_profit: { limit_price: r2(q * 1.1) }, stop_loss: { stop_price: r2(q * 0.7) } });
    assert.equal(br.status, 200, br.body.error); const entry = br.body.id.slice(2); await c('/paper/orders/' + entry, { limit_price: r2(r2(q * 0.8) - 1), qty: 4 }, 'PATCH');
    const kids = await DB.all('SELECT * FROM paper_orders WHERE parent_id = ? ORDER BY id', entry); assert.deepEqual(kids.map(k => [k.qty, k.limit_price || k.stop_price]), [[4, r2(r2(q * 1.1) - 1)], [4, r2(r2(q * 0.7) - 1)]]);
    assert.match((await c('/paper/orders/' + kids[0].id, { limit_price: r2(q * 0.5), confirmPrice: true }, 'PATCH')).body.error, /above the stop/); assert.match((await c('/paper/orders/' + kids[0].id, { qty: 1 }, 'PATCH')).body.error, /follow the bracket/);

    // The chart's layer: position, working orders (the waiting exits too) and fills.
    r = (await c('/orders/chart?account=paper&symbol=SPY')).body; assert.equal(r.position.qty, 20); assert.equal(r.orders.length, 5); assert.equal(r.orders.filter(o => o.waiting).length, 2); assert.equal(r.fills.length, 1);

    // Price protection: far through the market asks first, "Refuse" always refuses, 0 turns it off.
    const far = { account: 'paper', symbol: 'SPY', side: 'buy', qty: 1, type: 'limit', limit_price: r2(q * 1.3) };
    r = await c('/orders', far); assert.equal(r.status, 409); assert.equal(r.body.needsConfirm, 'price'); assert.equal((await c('/orders', { ...far, confirmPrice: true })).body.status, 'filled');
    await c('/risk', { bandMode: 'block' }, 'PUT'); r = await c('/orders', { ...far, confirmPrice: true }); assert.equal(r.status, 409); assert.ok(!r.body.needsConfirm);
    await c('/risk', { maxOrderUsd: 0 }, 'PUT'); assert.equal((await c('/risk')).body.settings.bandMode, 'block', 'an older app that leaves it out does not change it');
    await c('/risk', { bandPct: 0, bandMode: 'confirm' }, 'PUT'); assert.equal((await c('/orders', far)).body.status, 'filled');

    // An order that fills later reaches the inbox; one that is cancelled keeps its reason and shows in the list.
    const later = (await c('/orders', { account: 'paper', symbol: 'SPY', side: 'buy', qty: 1, type: 'limit', limit_price: r2(q * 0.9), time_in_force: 'gtc' })).body;
    await DB.run('UPDATE paper_orders SET limit_price = ? WHERE id = ?', r2(q * 1.01), later.id); await P.runPaperOrders();
    r = (await c(`/orders/one?account=paper&id=${later.id}`)).body; assert.deepEqual([r.state, r.filled, r.timeline.at(-1).state], ['filled', 1, 'filled']);
    assert.ok((await c('/inbox')).body.messages.some(m => /Practice order filled/.test(m.title) && /Buy 1 SPY/.test(m.body)));
    r = await c('/orders/cancel', { account: 'paper', symbol: 'SPY' }); assert.equal(r.body.cancelled, 3, 'trail, limit and the entry');
    assert.equal((await DB.one("SELECT COUNT(*) n FROM paper_orders WHERE user_id = ? AND status IN ('open','held')", uid)).n, 0);
    const list = (await c('/orders?account=paper')).body; assert.equal(list.filter(o => o.status === 'cancelled').length, 5); assert.ok(list.find(o => o.bookId === later.id && o.status === 'filled'));

    // Every fill, filtered, and as a file; another member sees none of it.
    r = (await c('/orders/fills?account=paper&symbol=SPY&side=buy')).body; assert.equal(r.fills.length, 4); assert.equal(r.fills[0].fees, 0);
    assert.equal((await c('/orders/fills?account=paper&side=sell')).body.fills.length, 0);
    const o2 = s.client(); await o2.signup('orderbasics2@example.com'); assert.equal((await o2('/orders/fills?account=paper')).body.fills.length, 0);
    assert.equal((await o2(`/orders/one?account=paper&id=${later.id}`)).status, 404); assert.equal((await o2('/paper/orders/' + lim.id, { qty: 1 }, 'PATCH')).status, 404);

    // Close one symbol: its orders first, then the shares.
    await c('/orders', { account: 'paper', symbol: 'SPY', side: 'sell', qty: 5, type: 'limit', limit_price: r2(q * 1.2) });
    r = await c('/positions/close-symbol', { account: 'paper', symbol: 'SPY' }); assert.equal(r.status, 200, r.body.error); assert.deepEqual([r.body.closed, r.body.cancelled, r.body.qty], [true, 1, 23]);
    assert.equal((await c('/account?account=paper')).body.positions.length, 0); assert.equal((await c('/orders/cancel', { account: 'nope' })).status, 400);
    assert.match(await (await import('../src/trading/ordercenter.js')).fillsCsv([{ at: 0, symbol: '=1+1', side: 'buy', qty: 1, price: 2, value: 2, fees: 0, id: 1 }]), /'=1\+1/);
  } finally { await s.close?.(); }
});
