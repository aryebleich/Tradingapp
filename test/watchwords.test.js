// AITOOLS-06 (registry A-18): watch agents in plain words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const W = await import('../public/watchwords.js');
const { compile } = await import('../src/trading/engine.js');

test('the symbol: $ in any case, or a word in capitals that is not a common word', () => {
  assert.equal(W.symbolIn('tell me if NVDA closes'), 'NVDA'); assert.equal(W.symbolIn('if $brk.b drops'), 'BRK.B');
  assert.equal(W.symbolIn('IF I see RSI on TSLA'), 'TSLA'); assert.equal(W.symbolIn('nvda goes up'), null);
});

test('averages, RSI, 52-week highs and lows and a day\'s move become scanner rules the engine accepts', () => {
  const cases = [
    ['tell me if NVDA closes under its 50-day average', 'CLOSE < SMA(50)'],
    ['when $aapl crosses above the 200 day moving average', 'CLOSE CROSSES_ABOVE SMA(200)'],
    ['MSFT crosses below its 20-day', 'CLOSE CROSSES_BELOW SMA(20)'],
    ['TSLA RSI above 70', 'RSI(14) > 70'], ['MSFT RSI(7) below 30', 'RSI(7) < 30'],
    ['AMD hits a new 52-week high', 'CLOSE > HIGH(252)'], ['INTC 52 week low', 'CLOSE < LOW(252)'],
    ['tell me if SPY drops 3%', 'ROC(1) <= -3'], ['QQQ jumps 2.5%', 'ROC(1) >= 2.5'],
  ];
  const p = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i / 5) * 5);
  for (const [q, rules] of cases) {
    const w = W.parseWatch(q);
    assert.equal(w.kind, 'rule', q); assert.equal(w.rules, rules, q);
    assert.doesNotThrow(() => compile(w.rules, p), q);
  }
  assert.match(W.parseWatch('NVDA under its 999-day average').error, /between 2 and 400 days/);
});

test('prices become price alerts; anything else says what it can read', () => {
  assert.deepEqual(W.parseWatch('tell me if NVDA goes above 200'), { kind: 'price', symbol: 'NVDA', op: 'above', price: 200, label: 'NVDA trades at or over $200' });
  assert.equal(W.parseWatch('AAPL drops below $150.50').op, 'below');
  assert.equal(W.parseWatch('AAPL drops below $150.50').price, 150.5, 'a price, not a percent move');
  assert.match(W.parseWatch('NVDA looks nice').error, /^Not understood\. Try a price/);
  assert.match(W.parseWatch('nvda goes up').error, /Name the stock/);
});

test('the page saves through the existing alert and scanner endpoints, alerts only; the alert route checks its input', () => {
  const pg = fs.readFileSync('public/pages/studio.js', 'utf8');
  assert.match(pg, /import \* as WW from '\.\.\/watchwords\.js';/); assert.match(pg, /Understood as:/);
  assert.match(pg, /H\.api\('\/scanners', \{ body: \{ name: .*everyMin: 60, action: 'alert' \} \}\)/); assert.match(pg, /It only alerts, it never trades\./);
  assert.doesNotMatch(fs.readFileSync('public/watchwords.js', 'utf8'), /\/orders|placeOrder|action: 'buy'/);
  // The alert route checks its input through parseAlert (ALERT-02, test/price-alerts.test.js).
  assert.match(fs.readFileSync('server.js', 'utf8'), /price-alerts\.js'\)\)\.parseAlert\(req\.body/);
  assert.match(fs.readFileSync('src/market/price-alerts.js', 'utf8'), /Enter a ticker, for example AAPL\./);
});
