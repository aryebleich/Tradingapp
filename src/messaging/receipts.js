// Security receipts (SEC-RCPT, docs/research/tech-trends.md §6): a push to the member's devices for
// every real-money order (sent, filled or rejected) and for every new API key or AI-agent token, so an
// order or a key they did not make is seen within minutes. Push only (free, no credits, no email or
// text); devices choose it under Settings → Notifications ("Order fills and rejections" for orders).
// Never includes a token, key or account number. The paper account sends nothing.
const money = v => (v > 0 ? '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const BROKER = a => (/^alpaca/.test(a) ? 'Alpaca' : /^schwab/.test(a) ? 'Schwab' : /^tasty/.test(a) ? 'tastytrade' : /^tradier/.test(a) ? 'Tradier' : /^tradestation/.test(a) ? 'TradeStation' : 'your broker');
const SOURCE = s => (!s || s === 'manual' ? 'placed by you' : /^bot|^ai|^agent|^mcp/.test(s) ? 'from an AI bot or agent' : /^rule/.test(s) ? 'from a rebalancing plan' : /^hook|^webhook/.test(s) ? 'from a webhook alert' : /^sms|^voice/.test(s) ? 'by text or phone' : 'from an automation');

// Pure: the receipt text for one real-money order.
export function orderReceiptText({ account, symbol, side, qty, notional, price, status, source, error } = {}) {
  const what = `${String(side).toUpperCase()} ${qty ? +qty : money(notional)} ${symbol}`;
  const state = error ? `rejected (${String(error).slice(0, 80)})` : status === 'filled' && price ? `filled at ${money(price)}` : 'sent';
  return { title: 'Real-money order ' + (error ? 'rejected' : status === 'filled' ? 'filled' : 'sent'), body: `${what} at ${BROKER(account)}, ${SOURCE(source)}: ${state}. Not you? Open the app and lock your account.` };
}
export function tokenNoticeText({ kind = 'api', name = '' } = {}) {
  return { title: kind === 'agent' ? 'New AI agent connected' : 'New API key created', body: `"${String(name).slice(0, 40)}" was just created on your account. Not you? Revoke it in Settings and lock your account.` };
}

const push = async (userId, msg, kind, url) => (await import('./webpush.js')).pushToUser(userId, { ...msg, kind, url }).catch(() => ({ sent: 0 }));
export const orderReceipt = (userId, o) => (o.account && o.account !== 'paper' ? (import('./email.js').then(M => M.orderEmail(userId, orderReceiptText(o))).catch(() => {}), push(userId, orderReceiptText(o), 'orders', '/app#/orders')) : Promise.resolve({ sent: 0 }));
export const tokenNotice = (userId, t) => push(userId, tokenNoticeText(t), 'alerts', '/app#/settings');
