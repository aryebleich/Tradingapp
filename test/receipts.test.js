// Security receipts: a push for every real-money order and every new API key or agent token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = await import('../src/messaging/receipts.js');

test('order receipt text: what, where, who sent it, the result, and what to do if it was not you', () => {
  const a = R.orderReceiptText({ account: 'alpaca', symbol: 'AAPL', side: 'buy', qty: 10, status: 'filled', price: 189.42, source: 'bot:12' });
  assert.equal(a.title, 'Real-money order filled');
  assert.equal(a.body, 'BUY 10 AAPL at Alpaca, from an AI bot or agent: filled at $189.42. Not you? Open the app and lock your account.');
  const b = R.orderReceiptText({ account: 'schwab:1', symbol: 'VTI', side: 'sell', notional: 500, source: 'manual', error: 'insufficient qty' });
  assert.match(b.title, /rejected/); assert.match(b.body, /^SELL \$500\.00 VTI at Schwab, placed by you: rejected \(insufficient qty\)/);
  assert.match(R.orderReceiptText({ account: 'alpaca', symbol: 'X', side: 'buy', qty: 1, status: 'accepted', source: 'rule:3' }).body, /from a rebalancing plan: sent/);
});

test('token notice never includes the token; the paper account sends no receipt', async () => {
  const t = R.tokenNoticeText({ kind: 'agent', name: 'My agent' });
  assert.equal(t.title, 'New AI agent connected'); assert.match(t.body, /^"My agent" was just created.*Revoke it/);
  assert.deepEqual(await R.orderReceipt(1, { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1 }), { sent: 0 });
});
