// LADDER-01 (registry T-16): the price ladder on the Trade page. Row sizes, the rows around the price, the order
// book grouped per row (never at a better price than the book), honest labels (top of book for stocks), and a
// click that fills the ticket with a limit order without sending anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const LD = await import('../public/pages/ladder.js');

test('row size: round steps, whole cents at $1 or more, finer below $1', () => {
  assert.equal(LD.stepFor(20), 0.01);
  assert.equal(LD.stepFor(200), 0.05);
  assert.equal(LD.stepFor(1000), 0.2);
  assert.equal(LD.stepFor(90000), 20);
  assert.equal(LD.stepFor(0.5), 0.0001);
  for (const p of [1, 3.7, 55, 480, 2500]) assert.ok(Math.abs(Math.round(LD.stepFor(p) * 100) - LD.stepFor(p) * 100) < 1e-9, `whole cents at ${p}`);
  assert.equal(LD.decimalsOf(0.01), 2); assert.equal(LD.decimalsOf(0.025), 3); assert.equal(LD.decimalsOf(2.5), 1); assert.equal(LD.decimalsOf(20), 0); assert.equal(LD.decimalsOf(0.0001), 4);
  assert.equal(LD.niceStep(0.03), 0.05); assert.equal(LD.niceStep(0.021), 0.025); assert.equal(LD.niceStep(0), 0.01);
});

test('stocks: rows around the middle of the spread, the best bid and ask marked with their sizes, nothing invented', () => {
  const rows = LD.ladderRows({ last: 200.03, bid: 200.02, ask: 200.06, step: 0.01, rows: 5, book: { bidSize: 300, askSize: 100 } });
  assert.equal(rows.length, 11); assert.equal(rows[0].price, 200.09); assert.equal(rows.at(-1).price, 199.99, 'highest first, centred on 200.04');
  const bb = rows.find(r => r.isBid), ba = rows.find(r => r.isAsk);
  assert.equal(bb.price, 200.02); assert.equal(bb.bid, 300); assert.equal(ba.price, 200.06); assert.equal(ba.ask, 100);
  assert.equal(rows.find(r => r.isLast).price, 200.03);
  assert.equal(rows.filter(r => r.bid != null || r.ask != null).length, 2, 'only the top of book has sizes');
  // No bid or ask: rows around the last price, no sizes.
  const bare = LD.ladderRows({ last: 50, step: 0.01, rows: 2 });
  assert.deepEqual(bare.map(r => r.price), [50.02, 50.01, 50, 49.99, 49.98]); assert.ok(bare.every(r => r.bid == null && r.ask == null));
  assert.deepEqual(LD.ladderRows({ last: null, step: 0.01 }), []);
  assert.ok(LD.ladderRows({ last: 0.03, step: 0.01, rows: 8 }).every(r => r.price > 0), 'never a zero or negative price');
});

test('crypto book: sizes grouped per row, bids down and asks up, never at a better price than offered', () => {
  const book = { bids: [{ price: 100.19, size: 1 }, { price: 100.11, size: 2 }, { price: 99.95, size: 4 }], asks: [{ price: 100.21, size: 3 }, { price: 100.29, size: 1 }, { price: 100.41, size: 5 }] };
  const rows = LD.ladderRows({ last: 100.2, bid: 100.19, ask: 100.21, step: 0.1, rows: 4, book });
  const at = p => rows.find(r => r.price === p);
  assert.equal(at(100.1).bid, 3, '100.19 and 100.11 count at 100.1 (at or below)');
  assert.equal(at(99.9).bid, 4);
  assert.equal(at(100.3).ask, 4, '100.21 and 100.29 count at 100.3 (at or above)');
  assert.equal(at(100.5).ask, 5);
  assert.ok(at(100.1).isBid && at(100.3).isAsk);
});

test('the table: labelled buttons, prices escaped as numbers, honest notes, and no order is ever sent from it', () => {
  const rows = LD.ladderRows({ last: 200.03, bid: 200.02, ask: 200.06, step: 0.01, rows: 2, book: { bidSize: 300, askSize: 100 } });
  const html = LD.ladderTable(rows, { step: 0.01 });
  assert.match(html, /aria-label="Buy limit at 200\.02"/); assert.match(html, /aria-label="Sell limit at 200\.06"/);
  assert.match(html, /Best bid and ask only/); assert.match(html, /nothing is sent until you review it/);
  assert.match(LD.ladderTable(rows, { step: 0.01, depth: true }), /Full order book/);
  assert.match(LD.ladderTable([], { step: 0.01 }), /No price yet/);
  assert.ok(!LD.ladderCard('<x>').includes('<x>'));
  const src = fs.readFileSync('public/pages/ladder.js', 'utf8');
  assert.doesNotMatch(src, /\/orders|method:\s*'POST'|body:/, 'the ladder itself never places or posts anything');
});

// A tiny DOM: a form with named fields, side buttons with data-s, and events that run the handlers.
function fakeTicket({ withLimit = false } = {}) {
  const ev = [], field = (name, value = '') => ({ name, value, focused: false, dispatchEvent: e => ev.push([name, e.type]), focus() { this.focused = true; } });
  const f = { type: field('type', 'market'), qty: field('qty', '3'), symbol: field('symbol', 'SPY'), limit_price: withLimit ? field('limit_price') : null, matches: s => s === 'form' };
  const btn = s => ({ dataset: { s }, classList: { contains: c => c === 'on' && s === 'buy' }, click() { ev.push(['side', s]); } });
  const sides = { buy: btn('buy'), sell: btn('sell') };
  f.type.dispatchEvent = e => { ev.push(['type', e.type]); f.limit_price ||= field('limit_price'); };
  f.querySelector = sel => sides[(/data-s="(\w+)"/.exec(sel) || [])[1]] || null;
  return { f, ev };
}

test('a click fills the ticket through its own controls: side, Limit, the price; the amount typed stays', () => {
  globalThis.Event = class { constructor(type) { this.type = type; } };
  try {
    const { f, ev } = fakeTicket();
    assert.equal(LD.fillTicket(f, { side: 'sell', price: 200.06, symbol: 'AAPL' }), true);
    assert.equal(f.symbol.value, 'AAPL'); assert.equal(f.type.value, 'limit'); assert.equal(f.limit_price.value, '200.06'); assert.equal(f.qty.value, '3');
    assert.deepEqual(ev.map(e => e[0]), ['symbol', 'side', 'type', 'limit_price']);
    assert.ok(f.limit_price.focused, 'the amount is there, so the price is focused');
    const b = fakeTicket(); assert.equal(LD.fillTicket(b.f, { side: 'buy', price: 10 }), true);
    assert.ok(!b.ev.some(e => e[0] === 'side'), 'already on Buy: no extra click');
    assert.equal(LD.fillTicket(null, { side: 'buy', price: 1 }), false);
  } finally { delete globalThis.Event; }
});

test('wired on both Trade pages (practice money and Alpaca), not for options; the desk quote carries the sizes', () => {
  const simple = fs.readFileSync('public/pages/simple.js', 'utf8'), tr = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(simple, /LD\.ladderCard\(symbol\)/); assert.match(simple, /LD\.wireLadder\(/);
  assert.match(tr, /kind === 'option' \? '' : LD\.ladderCard\(symbol\)/); assert.match(tr, /if \(kind !== 'option'\) LD\.wireLadder\(/);
  assert.match(fs.readFileSync('src/trading/desk.js', 'utf8'), /bid, ask, bidSize, askSize, feed/);
  // A pair with no book (or the source down) answers an empty book, not an error, so the page logs nothing.
  assert.match(fs.readFileSync('src/routes/alpaca.js', 'utf8'), /D\.orderbook\(sym\)\.catch\(\(\) => null\)[\s\S]{0,120}depth: false, bids: \[\], asks: \[\]/);
  // Crypto prices come from the snapshot and the book, never the stock desk quote (which knows no pairs).
  assert.match(fs.readFileSync('public/pages/ladder.js', 'utf8'), /crypto \? api\('\/alpaca\/data\/snapshots/);
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /\.ladder td \{[^}]*height: 28px/, 'rows tall enough to tap');
  // The Alpaca ticket is sticky in the right column: the ladder stays in the left one, never under it.
  assert.match(fs.readFileSync('public/styles.css', 'utf8'), /\.tradegrid > #ladderCard, \.tradegrid > #tapeCard \{ grid-column: 1; \}/);
});
