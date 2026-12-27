// CARD-01: a stand-in for Stripe Issuing in test mode. An authorization asks the app's webhook first, as Stripe does.
import http from 'node:http';
import crypto from 'node:crypto';
export const SECRET = 'whsec_cardtest';
export const C = { hook: null, bal: 0, cards: {}, auths: {}, pis: {}, calls: [], fail: null, n: 0, last: null, live: false };
const id = p => `${p}_${++C.n}`;
export const signed = (ev, secret = SECRET, t = Math.floor(Date.now() / 1000)) => { const raw = JSON.stringify(ev); return { raw, sig: `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}` }; };
export const event = (type, object, more = {}) => ({ id: id('evt'), object: 'event', type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object }, ...more });
export async function send(ev, secret, t) { const { raw, sig } = signed(ev, secret, t), r = await fetch(C.hook, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig }, body: raw }); const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch {} return { status: r.status, body, version: r.headers.get('stripe-version') }; }
export const cardFake = http.createServer(async (q, r) => {
  let s = ''; for await (const x of q) s += x; const p = Object.fromEntries(new URLSearchParams(s)), path = q.url.split('?')[0].replace('/v1', ''), out = (o, c = 200) => { r.writeHead(c, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
  C.calls.push({ method: q.method, path, p, key: q.headers.authorization }); if (C.fail && C.fail(path)) return out({ error: { message: 'no', type: 'invalid_request_error' } }, C.code || 400);
  let m; const live = { livemode: C.live };
  if (path === '/balance') return out({ ...live, issuing: { available: [{ amount: 500000, currency: 'usd' }] } });
  if (path === '/issuing/cardholders') return out({ id: id('ich'), ...live });
  if (path === '/issuing/cards' && q.method === 'GET') return out({ data: Object.values(C.cards), ...live });
  if (path === '/issuing/cards') { const c = { id: id('ic'), last4: '4242', exp_month: 7, exp_year: 2030, status: 'active', ...live }; C.cards[c.id] = c; return out(c); }
  if ((m = path.match(/^\/issuing\/cards\/(\w+)$/))) { const c = C.cards[m[1]]; if (p.status) c.status = p.status; return out(c); }
  if (path === '/ephemeral_keys') return out({ id: id('eph'), secret: 'ek_test_x', ...live });
  if (path === '/payment_intents') { const x = { id: id('pi'), amount: +p.amount, status: 'processing', ...live }; C.pis[x.id] = x; return out(x); }
  if ((m = path.match(/^\/payment_intents\/(\w+)$/))) return out(C.pis[m[1]]);
  if (path === '/test_helpers/issuing/authorizations') {
    const a = { id: id('iauth'), object: 'issuing.authorization', amount: 0, status: 'pending', approved: false, card: { id: p.card }, merchant_data: { name: p['merchant_data[name]'] }, pending_request: { amount: +p.amount, currency: 'usd' }, ...live };
    const h = C.last = await send(event('issuing_authorization.request', a)); a.approved = h.body?.approved === true; a.amount = +p.amount; a.pending_request = null; if (!a.approved) a.status = 'closed'; C.auths[a.id] = a; return out(a);
  }
  if ((m = path.match(/^\/test_helpers\/issuing\/authorizations\/(\w+)\/capture$/))) { const a = C.auths[m[1]]; a.status = 'closed'; a.transactions = [{ id: id('ipi'), amount: -a.amount, authorization: a.id, card: a.card.id, merchant_data: a.merchant_data, ...live }]; return out(a); }
  out({ error: { message: 'unknown ' + path } }, 404);
});
export const cardKeys = () => Object.assign(process.env, { STRIPE_ISSUING_TEST_KEY: 'sk_test_card1', STRIPE_ISSUING_PUBLISHABLE_KEY: 'pk_test_card1', STRIPE_ISSUING_WEBHOOK_SECRET: SECRET });
