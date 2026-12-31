// A stand-in for SnapTrade that checks every request's signature (test/snaptrade.test.js, test/brokertools.test.js).
import http from 'node:http';
import crypto from 'node:crypto';
import { signature } from '../src/ext/snaptrade.js';

export const KEY = 'consumer-key-very-secret';
export const mac = t => crypto.createHmac('sha256', KEY).update(t).digest('base64');
export const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const F = { users: {}, conns: {}, accounts: {}, calls: [], placed: 0, impact: 200, bad: 0, place: 'EXECUTED', down: false, hold: null, tx: [], cash: '1000.00' };
export const fake = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const u = new URL(req.url, 'http://x'), q = u.searchParams, body = raw ? JSON.parse(raw) : null, say = (s, d) => res.writeHead(s, { 'Content-Type': 'application/json' }).end(JSON.stringify(d));
  F.calls.push([req.method, u.pathname, body]);
  if (req.headers.signature !== signature(body, u.pathname, u.search.slice(1), KEY) || q.get('clientId') !== 'CID') { F.bad++; return say(401, { detail: 'Invalid signature' }); }
  if (F.down) return say(503, {});
  const me = q.get('userId'), acct = u.pathname.match(/^\/accounts\/([^/]+)\/(.*)$/);
  if (u.pathname === '/brokerages') return say(200, [['VANGUARD', 'Vanguard', false], ['ALPACA', 'Alpaca', true], ['WEBULL', 'Webull', true], ['FIDELITY', 'Fidelity', false], ['OLD', 'Old', true, false]].map(([slug, name, t, on = true]) => ({ slug, name, allows_trading: t, enabled: on })).concat(F.more || []));
  if (u.pathname === '/snapTrade/partners') return say(200, { name: 'Test partner' });
  if (u.pathname === '/snapTrade/registerUser') { F.users[body.userId] = 'sec-' + body.userId; return say(200, { userId: body.userId, userSecret: F.users[body.userId] }); }
  if (u.pathname === '/snapTrade/deleteUser') { delete F.users[me]; return say(200, { status: 'deleted' }); }
  if (!F.users[me] || q.get('userSecret') !== F.users[me]) return say(401, { detail: 'no such user' });
  if (u.pathname === '/snapTrade/login') return say(200, { redirectURI: 'https://app.snaptrade.com/portal?x=1' });
  if (u.pathname === '/authorizations') return say(200, F.conns[me] || []);
  if (u.pathname === '/accounts/all' && F.noAccounts) return say(500, {});
  if (/^\/connections\/[^/]+\/accounts$/.test(u.pathname)) return F.noAccounts ? say(500, {}) : say(200, { results: F.perConn?.[u.pathname.split('/')[2]] || [] });
  if (u.pathname === '/accounts/all') return say(200, { results: F.accounts[me] || [] });
  if (u.pathname.startsWith('/connection/')) { F.conns[me] = F.conns[me].filter(c => !u.pathname.endsWith(c.id)); return say(200, {}); }
  if (u.pathname === '/trade/impact') return F.impact === 200 ? say(200, { trade: { id: id(900) }, trade_impacts: [{ estimated_commission: 1.5, remaining_cash: 700 }], combined_remaining_balance: { cash: 700 } }) : say(F.impact, { detail: 'Impact is not supported' });
  if (u.pathname.startsWith('/trade/')) { F.placed++; return F.place ? say(200, { brokerage_order_id: 'ord-' + F.placed, status: F.place, execution_price: '101.25' }) : say(504, {}); }
  if (acct?.[2] === 'balances/v2') return say(200, { net_value: { amount: '5000.00', currency: 'USD' }, cash: [{ currency: 'USD', amount: F.cash }], buying_power: [{ currency: 'USD', amount: '900.00' }] });
  if (acct?.[2] === 'positions/all') return say(200, { results: F.hold ? F.hold.map(([symbol, units, price, cost]) => ({ instrument: { kind: 'stock', symbol }, units: String(units), price: String(price), cost_basis: String(cost) })) : [{ instrument: { kind: 'stock', symbol: 'AAPL' }, units: '5', price: '200', cost_basis: '150' }, { instrument: { kind: 'option', symbol: 'AAPL  270115C00200000', multiplier: '100' }, units: '1', price: '2', cost_basis: '1' }] });
  if (acct?.[2] === 'orders/all') return say(200, { results: F.orders || [{ brokerage_order_id: 'o1', status: 'PENDING', order_type: { kind: 'limit', limit_price: '90' }, total_quantity: '2', legs: [{ action: 'BUY', instrument: { kind: 'stock', symbol: 'MSFT' } }] }] });
  if (acct?.[2] === 'transactions') { const r = F.tx.filter(x => x.date >= q.get('startDate') && x.date.slice(0, 10) <= q.get('endDate')); return say(200, { data: r, pagination: { offset: 0, limit: 1000, total: r.length } }); }
  if (acct?.[2] === 'symbols') return say(200, [{ id: id(501), symbol: body.substring + 'X' }, ...(body.substring === 'ZZZZ' ? [] : [{ id: id(500), symbol: body.substring, currency: { code: 'USD' } }])]);
  if (acct?.[2] === 'trading/cancel') return say(200, { brokerage_order_id: body.brokerage_order_id });
  say(404, {});
}).listen(0); await new Promise(r => fake.once('listening', r));

export const snapKeys = () => Object.assign(process.env, { SNAPTRADE_CLIENT_ID: 'CID', SNAPTRADE_CONSUMER_KEY: KEY });
/** Links one Webull account with trading for a member, as if they had finished the sign-in. Returns its account id. */
export async function linkFor(call, uidOf, n = 1, more = {}) {
  const r = await call('/snaptrade/start', { broker: 'WEBULL', access: 'trade' }); if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  const state = new URL(F.calls.at(-1)[2].customRedirect).searchParams.get('snap'), uid = await uidOf();
  (F.conns[uid] ||= []).push({ id: id(n), type: 'trade', disabled: false, brokerage: { slug: 'WEBULL', name: 'Webull' } });
  (F.accounts[uid] ||= []).push({ kind: 'investment', id: id(n + 10), connection_id: id(n), display_name: 'Individual', masked_account_number: '****1234', is_paper: false, ...more });
  const f = await call('/snaptrade/finish', { state, status: 'SUCCESS', connection: id(n) }); if (f.status !== 200) throw new Error(JSON.stringify(f.body));
  return (await call('/accounts?all=1')).body.filter(x => x.manual).at(-1).id;
}
