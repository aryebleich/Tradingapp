// BOOKS-01: Business Books. A stand-in for Stripe that answers only reading; anything else is counted and refused.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

const S = await import('../src/admin/site.js');
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('books-owner@example.com')].filter(Boolean).join(',');
const tx = []; let writes = 0, asked = 0, hide = 0, down = false;
const at = s => Date.parse(s) / 1000;
const add = (id, day, reporting_category, amount, fee = 0, source = null, extra = {}) => tx.unshift({ id, object: 'balance_transaction', created: at(day), reporting_category, type: reporting_category, amount, fee, net: amount - fee, currency: 'usd', source, ...extra });
const stripe = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), say = (o, s = 200) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (q.method !== 'GET') { writes++; return say({ error: { message: 'read only' } }, 403); } if (down) return say({ error: { message: 'down' } }, 500);
  if (u.pathname === '/v1/account') return say({ settings: { dashboard: { timezone: 'America/New_York' } } });
  if (u.pathname === '/v1/balance') { const net = tx.reduce((t, x) => t + (x.currency === 'usd' ? x.net : 0), 0); return say({ available: [{ currency: 'usd', amount: net - 100 }], pending: [{ currency: 'usd', amount: 100 }] }); }
  if (u.pathname === '/v1/balance_transactions') {
    asked++; const seen = tx.slice(hide), n = 2, a = u.searchParams.get('starting_after'), b = u.searchParams.get('ending_before'); let l, more; // 2 a page, to page through
    if (b) { const i = seen.findIndex(x => x.id === b); l = seen.slice(Math.max(0, i - n), i); more = i - n > 0; } else { const i = a ? seen.findIndex(x => x.id === a) + 1 : 0; l = seen.slice(i, i + n); more = i + n < seen.length; }
    return say({ data: l, has_more: more });
  }
  say({}, 404);
});
await new Promise(r => stripe.listen(0, r));
Object.assign(process.env, { STRIPE_API_URL: `http://127.0.0.1:${stripe.address().port}`, STRIPE_SECRET_KEY: 'sk_test_abcdefghijklmnop' });
const { serve } = await import('./client.js'), srv = await serve(), O = await import('../src/business/ownerbooks.js'), { run } = await import('../src/core/db.js');
after(() => { srv.close(); stripe.close(); });
const own = srv.client(), other = srv.client(), member = srv.client();
await own.signup('books-owner@example.com'); await other.signup('books-admin@example.com'); await member.signup('books-member@example.com'); await run("UPDATE users SET role = 'admin' WHERE email = 'books-admin@example.com'");
const raw = (c, p) => fetch(srv.base + '/api/biz/owner' + p, { headers: { cookie: c.cookie() } });

add('txn_1', '2026-10-05T12:00:00Z', 'charge', 900, 56, { id: 'ch_1' });
add('txn_2', '2026-10-20T12:00:00Z', 'charge', 900, 56, { id: 'ch_2' });
add('txn_3', '2026-11-01T02:00:00Z', 'charge', 2000, 88, { id: 'ch_3' }); // still October in New York
add('txn_4', '2026-11-03T12:00:00Z', 'refund', -900, 0, { id: 're_1', charge: 'ch_1' });
add('txn_5', '2026-11-04T12:00:00Z', 'fee', -150);
add('txn_6', '2026-11-05T12:00:00Z', 'dispute', -900, 1500, { id: 'dp_1', charge: 'ch_2' });
add('txn_7', '2026-11-06T12:00:00Z', 'payout', -500, 0, { id: 'po_1' });
add('txn_8', '2026-11-07T12:00:00Z', 'charge', 10000, 320, { id: 'ch_dep', metadata: { ledger_id: '7' } });
add('txn_9', '2026-11-08T12:00:00Z', 'refund', -4000, 0, { id: 're_2', charge: 'ch_dep' });

test('only the owner gets in: signed out, a member and another admin are refused by the server on every address', async () => {
  for (const [p, m, b] of [['/', 'GET'], ['/sync', 'POST', {}], ['/expenses', 'POST', {}], ['/expenses/1', 'PUT', {}], ['/expenses/1', 'DELETE'], ['/contributions', 'POST', {}], ['/contributions/1', 'DELETE'], ['/receipts/1', 'GET'], ['/quickbooks.csv?from=2026-10', 'GET'], ['/profit.csv?from=2026-10', 'GET'], ['/accounts-needed?from=2026-10', 'GET']]) {
    assert.equal((await srv.client()('/biz/owner' + p, b, m)).status, 401, p); assert.equal((await member('/biz/owner' + p, b, m)).status, 403, p); assert.equal((await other('/biz/owner' + p, b, m)).status, 403, 'another admin: ' + p);
  }
});

test('each month matches Stripe to the cent, and Stripe is only read', async () => {
  const r = (await own('/biz/owner?month=2026-11')).body; assert.equal(r.stripe.ok, true); assert.equal(r.stripe.mode, 'test');
  assert.deepEqual(r.stripe.rows, [{ currency: 'usd', stripe: tx.reduce((t, x) => t + x.net, 0), books: tx.reduce((t, x) => t + x.net, 0) }]);
  const [oct, nov] = r.months.slice(-2);
  assert.deepEqual(oct.stripe, { sales: 38, refunds: 0, disputes: 0, fees: 2, payouts: 0, deposits: 0, other: 0, net: 36, count: 3 }, 'the time zone of the Stripe account decides the month');
  assert.deepEqual(nov.stripe, { sales: 0, refunds: 9, disputes: 9, fees: 19.7, payouts: 5, deposits: 60, other: 0, net: 17.3, count: 0 }, 'a deposit of a member is not a sale, and giving it back is not a refund');
  assert.equal(nov.income, -18); assert.equal(nov.net, -37.7); assert.equal(writes, 0);
  assert.doesNotMatch(fs.readFileSync('src/business/ownerbooks.js', 'utf8'), /stripePost|stripeRequest|method: 'POST'/);
});

test('only new movements are read the next time; a hole is found and everything is read again', async () => {
  add('txn_a', '2026-12-01T12:00:00Z', 'charge', 900, 56, { id: 'ch_4' }); asked = 0;
  let r = (await own('/biz/owner/sync', {})).body; assert.deepEqual([r.ok, r.added, asked], [true, 1, 1]);
  await run("DELETE FROM stripe_ledger WHERE id = 'txn_2'"); r = (await own('/biz/owner/sync', {})).body; assert.equal(r.ok, true, 'the missing one is back');
  add('txn_b', '2026-12-02T12:00:00Z', 'charge', 900, 56, { id: 'ch_5' }); hide = 1; r = (await own('/biz/owner/sync', {})).body; assert.equal(r.ok, false, 'a difference is shown, not hidden'); hide = 0;
  assert.equal((await own('/biz/owner/sync', { all: true })).body.ok, true);
  O._reset(); down = true; r = (await own('/biz/owner?month=2026-10')).body; assert.match(r.stripe.error, /read last/); assert.equal(r.current.stripe.sales, 38, 'the kept figures stay'); down = false; O._reset();
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
test('expenses with a receipt, and the owner’s own money, which is never income', async () => {
  const x = { date: '2026-10-09', vendor: 'Staples', category: '6600', amount: '$1,042.10', receipt: PNG, key: 'k1' }, id = (await own('/biz/owner/expenses', x)).body.id;
  assert.equal((await own('/biz/owner/expenses', x)).body.id, id, 'pressed twice, saved once');
  await own('/biz/owner/expenses', { date: '2026-10-10', vendor: '=HYPERLINK("x")', category: '6400', amount: 20, from: 'own', key: 'k2' }); await own('/biz/owner/contributions', { date: '2026-10-01', amount: 500, note: 'Start', key: 'k3' });
  let r = (await own('/biz/owner?month=2026-10')).body; assert.equal(r.expenses.length, 2); assert.equal(r.current.contributions, 520, 'paid with own money counts as put in'); assert.equal(r.current.income, 38);
  assert.equal(r.current.expenses, 1064.1); assert.equal(r.current.net, -1026.1);
  const img = await raw(own, '/receipts/' + r.expenses.find(e => e.id === id).receipt); assert.equal(img.headers.get('content-type'), 'image/png'); assert.match(img.headers.get('cache-control'), /no-store/); assert.equal((await raw(other, '/receipts/' + r.expenses.find(e => e.id === id).receipt)).status, 403);
  await own('/biz/owner/expenses/' + id, { ...x, receipt: null, amount: 42.1 }, 'PUT'); r = (await own('/biz/owner?month=2026-10')).body; assert.equal(r.current.expenses, 64.1); assert.ok(r.expenses.find(e => e.id === id).receipt, 'the receipt stays');
  for (const b of [{ amount: 0 }, { amount: -5 }, { amount: 'abc' }, { date: '2026-02-31' }, { date: '2999-01-01' }, { vendor: ' ' }, { category: '4000' }, { receipt: 'data:text/html;base64,PGI+' }, { receipt: 'data:image/png;base64,PGI+' }]) assert.equal((await own('/biz/owner/expenses', { ...x, key: null, ...b })).status, 400, JSON.stringify(b));
  assert.equal((await own('/biz/owner/contributions/' + id, null, 'DELETE')).status, 404, 'an expense is not deleted as a contribution');
});

test('the QuickBooks file: its own column names, every journal balances, and it adds up to the page', async () => {
  const t = await (await raw(own, '/quickbooks.csv?from=2026-10&to=2026-11')).text(), rows = t.replace('\ufeff', '').trim().split('\r\n').map(l => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')));
  assert.deepEqual(rows[0].slice(0, 7), ['Journal No.', 'Journal Date', 'Account Name', 'Debits', 'Credits', 'Description', 'Name']);
  const by = {}; for (const r of rows.slice(1)) { const j = (by[r[0]] ||= { d: 0, c: 0, dates: new Set() }); j.d += Math.round(+r[3] * 100); j.c += Math.round(+r[4] * 100); j.dates.add(r[1]); assert.match(r[1], /^\d\d\/\d\d\/\d{4}$/); }
  assert.equal(Object.keys(by).length, 5); for (const [k, j] of Object.entries(by)) { assert.equal(j.d, j.c, k); assert.ok(j.d > 0); assert.equal(j.dates.size, 1); }
  const sum = (a, i) => rows.filter(r => r[2] === a).reduce((s, r) => s + +r[i], 0); assert.equal(sum('Sales', 4), 38); assert.equal(+sum('Stripe fees', 3).toFixed(2), 21.7); assert.equal(sum('Owner contributions', 4), 520); assert.equal(sum('Member deposits', 4), 60);
  assert.ok(t.includes(`"'=HYPERLINK(""x"")"`), 'a vendor name is never run as a formula');
  const p = await (await raw(own, '/profit.csv?from=2026-10&to=2026-11')).text(); assert.match(p, /Net profit,-26\.10,-37\.70,-63\.80/); assert.match(p, /Owner contributions,520\.00,0\.00,520\.00/);
  for (const q of ['', '?from=2026-13', '?from=2026-10&to=2026-09', '?from=2015-01&to=2026-10']) assert.equal((await raw(own, '/quickbooks.csv' + q)).status, 400, q);
  assert.ok((await own('/biz/owner/accounts-needed?from=2026-10')).body.accounts.includes('Stripe balance'));
});

test('deleting an expense takes its receipt along', async () => {
  const e = (await own('/biz/owner?month=2026-10')).body.expenses.find(x => x.vendor === 'Staples'); assert.equal((await own('/biz/owner/expenses/' + e.id, null, 'DELETE')).status, 200);
  assert.equal((await raw(own, '/receipts/' + e.receipt)).status, 404); assert.equal((await own('/biz/owner?month=2026-10')).body.expenses.length, 1);
});
