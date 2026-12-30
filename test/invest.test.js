// BOOKS-03: brokerage accounting through the server. Names, symbols and amounts are made up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../src/admin/site.js');
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('inv-owner@example.com')].filter(Boolean).join(',');
const { serve } = await import('./client.js'), srv = await serve(), V = await import('../src/business/invest.js'), { run, one } = await import('../src/core/db.js');
after(() => srv.close());
const own = srv.client(), member = srv.client(), acc = srv.client(); await own.signup('inv-owner@example.com'); await member.signup('inv-member@example.com'); await acc.signup('inv-acc@example.com');
const Y = String(new Date().getUTCFullYear() - 1), ok = async p => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; }, B = (p, b, m) => own('/books/invest' + p, b, m), tx = x => ok(B('/tx', { account: a, ...x }));
let a, home;

test('nobody but the owner and their people gets in', async () => {
  for (const [p, m, b] of [['', 'GET'], ['/accounts', 'POST', {}], ['/accounts/1', 'PUT', {}], ['/accounts/1', 'DELETE'], ['/tx', 'GET'], ['/tx', 'POST', {}], ['/tx/1', 'PUT', {}], ['/tx/1', 'DELETE'], ['/import', 'POST', {}], ['/linked', 'GET'], ['/read', 'POST', {}], ['/price', 'PUT', {}], ['/report', 'GET'], ['/tax/' + Y, 'GET'], ['/1099', 'PUT', {}], ['/checks', 'GET'], ['/checks', 'POST', {}], ['/checks/1', 'DELETE'], ['/books.xlsx?year=' + Y, 'GET'], ['/gains.csv?year=' + Y, 'GET']]) { assert.equal((await srv.client()('/books/invest' + p, b, m)).status, 401, p); assert.equal((await member('/books/invest' + p, b, m)).status, 403, p); }
});
test('accounts, transactions, a correction that changes everything after it, and typed prices', async () => {
  a = (await ok(B('/accounts', { name: 'Main', broker: 'Example Broker', kind: 'taxable', use: 'business', person: 'Me' }))).id; home = (await ok(B('/accounts', { name: 'Private one', broker: 'Other', kind: 'roth', person: 'Family' }))).id;
  await tx({ type: 'deposit', day: `${Y}-01-02`, amount: '1,000' }); await tx({ type: 'buy', day: `${Y}-01-03`, symbol: 'zzq', qty: 10, price: 20, fee: 1 }); await tx({ type: 'sell', day: `${Y}-05-03`, symbol: 'ZZQ', qty: 4, price: 30 }); await tx({ type: 'dividend', day: `${Y}-06-01`, symbol: 'ZZQ', amount: 5 });
  assert.equal((await B('/tx', { account: a, type: 'buy', day: `${Y}-01-03`, symbol: 'ZZQ', qty: 1 })).status, 400); assert.equal((await B('/tx', { account: a, type: 'expire', day: `${Y}-01-03`, symbol: 'ZZQ', qty: 1 })).status, 400); assert.equal((await B('/tx', { account: 999, type: 'fee', day: `${Y}-01-03`, amount: 1 })).status, 400);
  await ok(B('/price', { symbol: 'ZZQ', price: 25 }, 'PUT')); let v = await ok(B('')); assert.deepEqual([v.accounts[0].cash, v.holdings[0].qty, v.holdings[0].basis, v.holdings[0].value, v.holdings[0].gain, v.total.value], [924, 6, 120.6, 150, 29.4, 1074]); assert.equal(v.holdings[0].from, 'typed');
  const buy = (await ok(B('/tx?type=buy'))).rows[0]; await ok(B('/tx/' + buy.id, { ...buy, price: 22 }, 'PUT')); v = await ok(B('')); assert.equal(v.holdings[0].basis, 132.6); const t = await ok(B('/tax/' + Y)); assert.equal(t.figures.shortTerm, 31.6);
  assert.equal((await ok(B('/report?by=quarter&from=' + Y + '-01-01&to=' + Y + '-12-31'))).rows.length, 4);
});
test('a broker file is shown first, never added twice, and what is unclear is listed', async () => {
  const csv = `Date,Action,Symbol,Quantity,Price,Fees,Amount\n${Y}-07-01,Buy,YYK,2.5,1.2345,0,-3.09\n${Y}-07-02,Stock Split,YYK,,,,\n`, l = await ok(B('/import', { account: a, csv })); assert.deepEqual([l.fresh, l.leftCount], [1, 1]); assert.equal((await ok(B('/import', { account: a, csv, save: true }))).added, 1); assert.equal((await ok(B('/import', { account: a, csv, save: true }))).added, 0);
  const row = (await ok(B('/tx?symbol=YYK'))).rows[0]; assert.deepEqual([row.price, row.cash], [1.2345, -3.09]); await ok(B('/tx/' + row.id, { ...row, memo: 'x' }, 'PUT')); assert.equal((await ok(B('/tx?symbol=YYK'))).rows[0].cash, -3.09, 'the broker’s own amount stays');
});
test('the statement check and the 1099 next to the books', async () => {
  const c = await ok(B('/checks', { account: a, day: `${Y}-06-30`, cash: '904', positions: 'ZZQ 6\n', save: true })); assert.equal(c.ok, true); assert.equal((await ok(B('/checks', { account: a, day: `${Y}-06-30`, cash: 905, positions: 'ZZQ 5' }))).ok, false); assert.equal((await B('/checks', { account: a, day: `${Y}-06-30`, cash: 1, positions: 'what is this' })).status, 400); assert.equal((await ok(B('/checks')))[0].ok, true);
  await ok(B('/1099', { account: a, year: Y, proceeds: '120', dividends: '6' }, 'PUT')); const r = (await ok(B('/tax/' + Y))).checks[0].rows; assert.deepEqual(r.filter(x => x.broker != null).map(x => [x.key, x.difference]), [['proceeds', 0], ['dividends', 1]]);
});
test('estimated tax: gains, income and the business, in the four payments', async () => { const e = (await ok(B(`/tax/${Y}?business=1`))).estimate; assert.equal(e.parts.length, 4); assert.ok(e.total > 0); assert.ok(Math.abs(e.parts.reduce((t, p) => t + p.amount, 0) - e.total) < 0.05); assert.equal(e.withBusiness, true); });
test('an accountant sees only business accounts, in every answer and file', async () => {
  await ok(B('/tx', { account: home, type: 'deposit', day: `${Y}-01-05`, amount: 77777 })); await ok(B('/tx', { account: home, type: 'buy', day: `${Y}-01-06`, symbol: 'SECRT', qty: 1, price: 5 })); await ok(own('/books/access', { email: 'inv-acc@example.com', role: 'accountant' })); await run("UPDATE users SET email_verified = 1 WHERE email = 'inv-acc@example.com'");
  for (const p of ['', '/tx', '/report?from=' + Y + '-01-01', '/tax/' + Y, '/checks', '/tx?account=' + home]) assert.doesNotMatch(JSON.stringify(await ok(acc('/books/invest' + p))), /SECRT|77777|Private one|Family/, p);
  for (const f of ['gains', 'income', 'holdings', 'lots', 'months', 'ledger']) { const x = await fetch(`${srv.base}/api/books/invest/${f}.csv?year=${Y}`, { headers: { cookie: acc.cookie() } }); assert.equal(x.status, 200); assert.doesNotMatch(await x.text(), /SECRT|77777|Private one/); }
  assert.equal((await acc('/books/invest/tx', { account: a, type: 'fee', day: `${Y}-01-03`, amount: 1 })).status, 403); assert.equal((await acc('/books/invest/linked')).status, 403);
  const x = await fetch(`${srv.base}/api/books/invest/books.xlsx?year=${Y}`, { headers: { cookie: own.cookie() } }); assert.equal(Buffer.from(await x.arrayBuffer()).readUInt32LE(0), 0x04034b50);
});
test('an Alpaca account: buys that cover, fees, dividends, and what a person must look at', () => {
  const f = (id, side, qty, h) => ({ id, activity_type: 'FILL', side, qty: String(qty), price: '10', symbol: 'AAA', transaction_time: `2025-03-03T1${h}:00:00Z` }), r = V.fromAlpaca([f('4', 'buy', 8, 8), f('1', 'buy', 5, 5), f('3', 'sell_short', 6, 7), f('2', 'sell', 5, 6), { id: 'd', activity_type: 'DIV', net_amount: '3.5', symbol: 'AAA', date: '2025-03-04' }, { id: 's', activity_type: 'SPLIT', symbol: 'AAA', date: '2025-03-05' }, { id: 'n', activity_type: 'DIVNRA', net_amount: '-1', symbol: 'AAA', date: '2025-03-04' }]);
  assert.deepEqual(r.rows.map(x => [x.type, x.qty ?? x.amount]), [['buy', 5], ['sell', 5], ['short', 6], ['cover', 6], ['buy', 2], ['dividend', 3.5], ['tax', 1]]); assert.equal(r.left.length, 1); assert.equal(new Set(r.rows.map(x => x.ext)).size, r.rows.length);
});
test('deleting an account asks first', async () => { assert.equal((await B('/accounts/' + home, {}, 'DELETE')).status, 409); await ok(B('/accounts/' + home, { sure: true }, 'DELETE')); assert.equal(+(await one('SELECT COUNT(*) AS n FROM bk_inv WHERE account_id = ?', home)).n, 0); });
