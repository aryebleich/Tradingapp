// The command bar (public/pages/commands.js): plain commands become actions; a trade only opens the ticket.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, parseAmount } from '../public/pages/commands.js';

test('trade commands open the ticket filled in, never place anything', () => {
  const [a] = parseCommand('buy 10 aapl');
  assert.equal(a.kind, 'trade'); assert.equal(a.label, 'Buy 10 shares of AAPL'); assert.equal(a.url, '#/trade?symbol=AAPL&side=buy&qty=10');
  assert.equal(parseCommand('sell $500 TSLA')[0].url, '#/trade?symbol=TSLA&side=sell&notional=500');
  assert.equal(parseCommand('Buy $1,250.50 of MSFT')[0].label, 'Buy $1,250.50 of MSFT');
  assert.equal(parseCommand('buy 0.5 shares of BTC/USD')[0].url, '#/trade?symbol=BTC%2FUSD&side=buy&qty=0.5');
  assert.equal(parseCommand('buy NVDA')[0].url, '#/trade?symbol=NVDA&side=buy');
  assert.equal(parseCommand('sell all nvda')[0].url, '#/trade?symbol=NVDA&side=sell&all=1');
  for (const c of [parseCommand('buy 10 aapl')[0], parseCommand('sell all nvda')[0]]) assert.match(c.sub, /review it before anything is sent/);
  assert.deepEqual(parseCommand('buy 0 AAPL'), []);
  assert.deepEqual(parseCommand('buy -5 AAPL'), []);
  assert.deepEqual(parseCommand('buy 10 <script>'), []);
});

test('look-ups, themes, and plain searches', () => {
  assert.equal(parseCommand('chart msft')[0].url, '#/chart?symbol=MSFT');
  assert.equal(parseCommand('news AAPL')[0].url, '#/news?symbols=AAPL');
  assert.equal(parseCommand('dark mode')[0].theme, 'dark');
  assert.equal(parseCommand('light')[0].theme, 'light');
  for (const q of ['', 'tax', 'futures', 'apple', 'x'.repeat(80)]) assert.deepEqual(parseCommand(q), [], q);
  assert.deepEqual(parseAmount('$1,000'), { dollars: true, value: 1000 });
  assert.equal(parseAmount('abc'), null);
});
