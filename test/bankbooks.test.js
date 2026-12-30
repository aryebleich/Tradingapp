// BOOKS-02: the bank side of Business Books, with a stand-in for Plaid. Every name and amount here is made up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const S = await import('../src/admin/site.js');
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('bank-owner@example.com')].filter(Boolean).join(',');
const asked = []; let pages = [], login = false;
const plaid = http.createServer((q, r) => {
  let b = ''; q.on('data', d => (b += d)); q.on('end', () => {
    const say = (o, s = 200) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }, body = JSON.parse(b || '{}'); asked.push([q.url, body]);
    if (q.url === '/link/token/create') return say({ link_token: 'link-1' });
    if (q.url === '/item/public_token/exchange') return say({ access_token: 'access-secret-1', item_id: 'i1' });
    if (q.url === '/item/remove') return say({});
    if (login) return say({ error_code: 'ITEM_LOGIN_REQUIRED', error_message: 'login' }, 400);
    if (q.url === '/accounts/get') return say({ accounts: [{ account_id: 'a1', name: 'Business Checking', mask: '1234', type: 'depository', balances: { current: 500 } }, { account_id: 'inv', name: 'Shares', type: 'investment', balances: {} }] });
    if (q.url === '/transactions/sync') return say(pages[+(body.cursor || 0)] || { added: [], modified: [], removed: [], next_cursor: body.cursor, has_more: false });
    say({}, 404);
  });
});
await new Promise(r => plaid.listen(0, r)); process.env.PLAID_BASE_URL = `http://127.0.0.1:${plaid.address().port}`; delete process.env.PLAID_CLIENT_ID; delete process.env.PLAID_SECRET;
const { serve } = await import('./client.js'), srv = await serve(), C = await import('../src/business/bankbooks-core.js'), K = await import('../src/business/bankbooks.js'), { run, one, all } = await import('../src/core/db.js'), { xlsx } = await import('../src/core/xlsx.js');
after(() => { srv.close(); plaid.close(); });
const own = srv.client(), admin = srv.client(), member = srv.client(), acc = srv.client(), keeper = srv.client();
await own.signup('bank-owner@example.com'); await admin.signup('bank-admin@example.com'); await member.signup('bank-member@example.com'); await acc.signup('bank-accountant@example.com'); await keeper.signup('bank-keeper@example.com');
await run("UPDATE users SET role = 'admin' WHERE email = 'bank-admin@example.com'");
const OWNER = +(await one("SELECT id FROM users WHERE email = 'bank-owner@example.com'")).id, Y = String(new Date().getUTCFullYear() - 1);
const ok = async p => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const raw = (c, p) => fetch(srv.base + '/api/books' + p, { headers: { cookie: c.cookie() } });
const rows = async (q = '') => (await ok(own('/books?year=' + Y + q))).rows, find = async name => (await rows()).find(r => r.name.includes(name));
let acct, home;

test('a CSV file of a bank: two layouts, quotes, brackets, and a heading below other lines', () => {
  const a = C.readCsv('Account,1234\n\nPosted Date,Description,Amount,Balance\n01/05/2025,"EXAMPLE, SOFTWARE ""PRO""",-21.50,100.00\n2025-01-06,Refund,($3.00),97.00\nbad,line,1\n');
  assert.deepEqual(a.rows.map(r => [r.day, r.name, r.cents, r.balance]), [['2025-01-05', 'EXAMPLE, SOFTWARE "PRO"', -2150, 10000], ['2025-01-06', 'Refund', -300, 9700]]); assert.equal(a.skipped, 1);
  assert.deepEqual(C.readCsv('Date,Description,Debit,Credit\n1/2/25,Shop,"1,200.10",\n1/3/25,Pay,,50\n1/4/25,Shop,-7,').rows.map(r => r.cents), [-120010, 5000, -700]);
  assert.throws(() => C.readCsv('a,b\n1,2'), /heading row/); assert.equal(C.toDay('02/30/2025'), null);
  assert.deepEqual(C.csvIds([{ day: 'd', cents: 1, name: 'x' }, { day: 'd', cents: 1, name: 'x' }]), ['d|1|X|1', 'd|1|X|2'], 'two alike on one day stay two');
});
test('dates of recurring bills, and finding them in bank rows', () => {
  assert.deepEqual([0, 1, 2].map(n => C.nth('2025-01-31', 'month', n)), ['2025-01-31', '2025-02-28', '2025-03-31']); assert.equal(C.nth('2024-02-29', 'year', 1), '2025-02-28'); assert.equal(C.nextAfter('2025-01-10', 'quarter', '2025-04-10'), '2025-07-10');
  const l = ['2025-01-03', '2025-02-03', '2025-03-04'].map((day, id) => ({ id, day, name: 'POS EXAMPLE SOFTWARE 8841', cents: -2100 - id }));
  assert.deepEqual(C.findRecurring(l).map(x => [x.name, x.every, x.cents, x.seen]), [['Example Software', 'month', 2102, 3]]); assert.equal(C.findRecurring(l, ['Example Software']).length, 0); assert.equal(C.findRecurring([...l, { id: 9, day: '2025-03-09', name: 'EXAMPLE SOFTWARE', cents: -9900 }]).length, 0);
});

test('only the owner and the people they name get in, on every address', async () => {
  const L = [['', 'GET'], ['/me', 'GET'], ['/accounts', 'POST', {}], ['/accounts/1', 'PUT', {}], ['/accounts/1', 'DELETE'], ['/import', 'POST', {}], ['/rows/1', 'POST', {}], ['/rows/1/match', 'POST', {}], ['/rows/1/keep', 'POST', {}], ['/rows/1', 'DELETE'], ['/rows/1/receipt', 'PUT', {}], ['/receipts/1', 'GET'], ['/sort', 'POST', {}], ['/rules', 'GET'], ['/rules', 'POST', {}], ['/rules/1', 'DELETE'], ['/recurring', 'GET'], ['/recurring', 'POST', {}], ['/recurring/1', 'PUT', {}], ['/recurring/1', 'DELETE'], ['/checks', 'GET'], ['/checks', 'POST', {}], ['/checks/1', 'DELETE'], ['/tax/' + Y, 'GET'], ['/books.xlsx?year=' + Y, 'GET'], ['/tax.csv?year=' + Y, 'GET'], ['/access', 'GET'], ['/access', 'POST', {}], ['/access/1', 'DELETE'], ['/log', 'GET'], ['/bank/switch', 'POST', {}], ['/bank/token', 'POST', {}], ['/bank/link', 'POST', {}], ['/bank/1/sync', 'POST', {}], ['/bank/1', 'DELETE']];
  for (const [p, m, b] of L) { assert.equal((await srv.client()('/books' + p, b, m)).status, 401, p); assert.equal((await member('/books' + p, b, m)).status, 403, p); assert.equal((await admin('/books' + p, b, m)).status, 403, 'another admin: ' + p); }
});

test('import shows what it will do first, and the same file twice adds nothing', async () => {
  acct = (await ok(own('/books/accounts', { name: 'Checking', kind: 'bank', use: 'business', last4: '1234' }))).id; home = (await ok(own('/books/accounts', { name: 'My card', kind: 'card', use: 'personal' }))).id;
  const csv = `Date,Description,Amount\n${Y}-03-01,EXAMPLE SOFTWARE 1,-20.00\n${Y}-03-02,CORNER GROCERY,-45.10\n${Y}-03-05,CLIENT PAID,300.00\n${Y}-03-09,OFFICE CHAIR SHOP,-120.00\n`;
  const p = await ok(own('/books/import', { account: acct, csv })); assert.deepEqual([p.count, p.fresh, p.moneyIn, p.moneyOut], [4, 4, 300, 185.1]); assert.equal((await rows()).length, 0, 'a look saves nothing');
  assert.equal((await ok(own('/books/import', { account: acct, csv, save: true }))).added, 4); assert.equal((await ok(own('/books/import', { account: acct, csv, save: true }))).added, 0);
});
test('business or personal: personal stays out of profit, and changing it takes it back out', async () => {
  const chair = await find('CHAIR'), food = await find('GROCERY'), paid = await find('CLIENT');
  await ok(own('/books/rows/' + chair.id, { tag: 'business', category: '6600' })); await ok(own('/books/rows/' + food.id, { tag: 'personal' })); await ok(own('/books/rows/' + paid.id, { tag: 'business', category: '4000' }));
  let t = await ok(own('/books/tax/' + Y)); assert.deepEqual([t.income, t.expenses, t.net, t.draws, t.check.unsorted], [300, 120, 180, 45.1, 1]); assert.equal(t.categories[0].code, '6600');
  await ok(own('/books/rows/' + food.id, { tag: 'business', category: '6800' })); t = await ok(own('/books/tax/' + Y)); assert.deepEqual([t.expenses, t.draws], [165.1, 0]);
  await ok(own('/books/rows/' + food.id, { tag: 'personal' })); t = await ok(own('/books/tax/' + Y)); assert.deepEqual([t.expenses, t.draws], [120, 45.1]);
  assert.equal((await own('/books/rows/' + food.id, { tag: 'business', category: 'nope' })).status, 400); assert.equal((await own('/books/rows/' + chair.id, { tag: 'business', category: '4000' })).status, 400, 'money out is never income');
});
test('an expense typed before the bank row came is matched, not added again; changing its category changes that one', async () => {
  const e = (await ok(own('/biz/owner/expenses', { date: `${Y}-04-02`, vendor: 'Paper Mill', amount: '33.30', category: '6600', from: 'bank' }))).id; const net = (await ok(own('/books/tax/' + Y))).expenses;
  const r = await ok(own('/books/import', { account: acct, save: true, csv: `Date,Description,Amount\n${Y}-04-04,PAPER MILL 0042,-33.30\n` })); assert.equal(r.sorted, 1);
  let x = await find('PAPER MILL'); assert.deepEqual([x.how, x.by, x.entry.id], ['matched', 'match', e]); assert.equal((await ok(own('/books/tax/' + Y))).expenses, net);
  await ok(own('/books/rows/' + x.id, { tag: 'business', category: '6500' })); x = await find('PAPER MILL'); assert.deepEqual([x.entry.id, x.how], [e, 'matched']); assert.equal((await ok(own('/books/tax/' + Y))).expenses, net);
  await ok(own('/biz/owner/expenses/' + e, null, 'DELETE').then(r2 => r2)); assert.equal((await find('PAPER MILL')).tag, '', 'its bank row is looked at again');
  await ok(own('/books/rows/' + x.id, { tag: 'business', category: '6600' }));
});
test('payee rules sort new rows and old ones, and a personal account never reaches the books', async () => {
  const s = await find('EXAMPLE SOFTWARE'), r = await ok(own('/books/rows/' + s.id, { tag: 'business', category: '6400', always: true })); assert.equal(r.rule.text, 'EXAMPLE SOFTWARE');
  await ok(own('/books/import', { account: acct, save: true, csv: `Date,Description,Amount\n${Y}-04-01,EXAMPLE SOFTWARE 2,-20.00\n` })); const n = (await rows()).filter(x => x.name.includes('EXAMPLE SOFTWARE')); assert.ok(n.every(x => x.category === '6400' && x.tag === 'business'));
  const before = await ok(own('/books/tax/' + Y)); await ok(own('/books/import', { account: home, save: true, csv: `Date,Description,Amount\n${Y}-04-09,TOY STORE,-60.00\n${Y}-04-10,WEB ADS,-15.00\n` }));
  await ok(own('/books/rows/' + (await find('TOY')).id, { tag: 'personal' })); assert.deepEqual((({ expenses, draws, contributions }) => [expenses, draws, contributions])(await ok(own('/books/tax/' + Y))), [before.expenses, before.draws, before.contributions]);
  await ok(own('/books/rows/' + (await find('WEB ADS')).id, { tag: 'business', category: '6500' })); const t = await ok(own('/books/tax/' + Y)); assert.equal(t.expenses, before.expenses + 15); assert.equal(t.contributions, before.contributions + 15, 'paid with your own money');
  await ok(own('/books/rules', { text: 'toy', tag: 'personal' })); assert.equal((await own('/books/rules', { text: 'ab', tag: 'personal' })).status, 400);
});
test('possible duplicates are shown and wait for the owner', async () => {
  await ok(own('/books/import', { account: acct, save: true, csv: `Date,Description,Amount\n${Y}-05-01,DOUBLE SHOP 1,-9.00\n${Y}-05-02,DOUBLE SHOP 2,-9.00\n` })); const [b, a] = (await rows()).filter(x => x.name.includes('DOUBLE')); assert.equal(b.dup.of, a.id); assert.equal(b.dup.kind, 'twice');
  await ok(own(`/books/rows/${b.id}/keep`, {})); assert.equal((await rows()).find(x => x.id === b.id).dup, null); await ok(own('/books/rows/' + b.id, null, 'DELETE'));
});
test('recurring expenses are added once per date, and the bank row replaces the guess', async () => {
  const d = new Date(), day = n => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + n * C.DAY).toISOString().slice(0, 10), first = C.nth(day(-1), 'month', -2);
  const r = await ok(own('/books/recurring', { name: 'Cloud Example', amount: '10', every: 'month', first, category: '6300', from: 'bank' })); assert.equal(r.added, 3); await Promise.all([K.runRecurring(OWNER), K.runRecurring(OWNER)]);
  const mine = async () => (await all("SELECT data FROM biz_docs WHERE user_id = ? AND kind = 'entry'", OWNER)).map(x => JSON.parse(x.data)).filter(e => e.vendor === 'Cloud Example').sort((x, y) => x.date.localeCompare(y.date)); assert.equal((await mine()).length, 3);
  await ok(own('/books/import', { account: acct, save: true, csv: `Date,Description,Amount\n${day(0)},CLOUD EXAMPLE 77,-10.85\n` })); const l = await mine(); assert.equal(l.length, 3); assert.equal(l[2].total, 10.85); assert.equal(l[2].recurring, r.id);
  const v = await ok(own('/books/recurring')); assert.deepEqual([v.bills[0].last.amount, v.bills[0].changed, v.perMonth], [10.85, true, 10]); assert.equal((await own('/books/recurring', { name: 'Cloud Example', amount: '10', every: 'month', first, category: '6300' })).status, 400);
  await ok(own('/books/recurring/' + r.id, null, 'DELETE')); assert.equal((await mine()).length, 3, 'what was added stays');
});
test('the statement check closes only when it adds up to the cent', async () => {
  const q = { account: acct, from: `${Y}-03-01`, to: `${Y}-03-31`, opening: '100.00' }, a = await ok(own('/books/checks', { ...q, closing: '200' })); assert.deepEqual([a.count, a.expected, a.difference], [4, 214.9, -14.9]);
  assert.equal((await own('/books/checks', { ...q, closing: '200', save: true })).status, 400); const id = (await ok(own('/books/checks', { ...q, closing: '214.90', save: true }))).id; assert.equal((await own('/books/checks', { ...q, closing: '214.90', save: true })).status, 400, 'not twice');
  assert.equal((await own('/books/rows/' + (await find('CLIENT')).id, null, 'DELETE')).status, 400); assert.equal((await ok(own('/books/checks')))[0].still, true);
  await ok(own('/books/import', { account: acct, save: true, csv: `Date,Description,Amount\n${Y}-03-20,LATE ROW,-1.00\n` })); assert.equal((await ok(own('/books/checks')))[0].still, false, 'a row that came later shows'); await ok(own('/books/rows/' + (await find('LATE')).id, null, 'DELETE')); await ok(own('/books/checks/' + id, null, 'DELETE'));
});

test('an accountant reads, a bookkeeper sorts, neither sees what is personal, and taking it back works at once', async () => {
  assert.equal((await own('/books/access', { email: 'bank-owner@example.com', role: 'accountant' })).status, 400); await ok(own('/books/access', { email: 'Bank-Accountant@example.com', role: 'accountant', days: 90 })); await ok(own('/books/access', { email: 'bank-keeper@example.com', role: 'bookkeeper' }));
  assert.equal((await acc('/books')).status, 403, 'the address must be proven first'); await run("UPDATE users SET email_verified = 1 WHERE email IN ('bank-accountant@example.com', 'bank-keeper@example.com')");
  await ok(own('/books/import', { account: home, save: true, csv: `Date,Description,Amount\n${Y}-06-01,SECRET SHOP,-5.00\n` })); const secret = await find('SECRET'), food = await find('GROCERY');
  for (const c of [acc, keeper]) {
    const v = await ok(c('/books?year=' + Y)), s = JSON.stringify(v); assert.ok(v.rows.length > 3); assert.doesNotMatch(s, /GROCERY|TOY STORE|SECRET SHOP|My card|PLAID/); assert.equal(v.bank, null); assert.equal(v.accounts[0].balance, null);
    for (const f of ['bank.csv', 'entries.csv', 'tax.csv', 'months.csv']) { const x = await raw(c, `/${f}?year=${Y}`); assert.equal(x.status, 200); assert.doesNotMatch(await x.text(), /GROCERY|TOY STORE|SECRET SHOP/); }
    assert.doesNotMatch(JSON.stringify([await ok(c('/books/rules')), await ok(c('/books/log')), await ok(c('/books/recurring'))]), /TOY|SECRET|GROCERY/);
    for (const [p, m, b] of [['/access', 'GET'], ['/access', 'POST', { email: 'x@example.com', role: 'accountant' }], ['/accounts', 'POST', { name: 'x' }], ['/bank/switch', 'POST', { on: true }], ['/bank/token', 'POST', {}]]) assert.equal((await c('/books' + p, b, m)).status, 403, p);
    assert.equal((await c('/biz/owner')).status, 403); assert.equal((await c('/admin/users')).status, 403);
    for (const id of [secret.id, food.id]) assert.ok([403, 404].includes((await c('/books/rows/' + id, { tag: 'business', category: '6600' })).status));
  }
  const chair = await find('CHAIR'); assert.equal((await acc('/books/rows/' + chair.id, { tag: 'business', category: '6400' })).status, 403); await ok(keeper('/books/rows/' + chair.id, { tag: 'business', category: '6400' })); assert.equal((await find('CHAIR')).category, '6400');
  assert.ok((await ok(own('/books/log'))).some(l => l.who === 'bank-keeper@example.com' && l.event === 'row'));
  const p = (await ok(own('/books/access'))).people; for (const x of p) await ok(own('/books/access/' + x.id, null, 'DELETE')); assert.equal((await acc('/books')).status, 403); assert.equal((await keeper('/books')).status, 403);
  await run("INSERT INTO bk_access (user_id, email, shown, role, until, created_at) VALUES (?, 'bank-accountant@example.com', 'x', 'accountant', 1, 1)", OWNER); assert.equal((await acc('/books')).status, 403, 'ended');
});

test('the Excel file opens, holds every part, and nothing in it can run', async () => {
  const x = await raw(own, '/books.xlsx?year=' + Y); assert.equal(x.status, 200); const b = Buffer.from(await x.arrayBuffer()); assert.equal(b.readUInt32LE(0), 0x04034b50); assert.equal(b.subarray(-22).readUInt32LE(0), 0x06054b50); assert.ok(b.includes('Bank rows') && b.includes('OFFICE CHAIR SHOP'));
  const f = xlsx([{ name: 'a/b', rows: [['H'], ['=1+1 <x>'], [2.5]] }]).toString(); assert.match(f, /t="inlineStr" s="0"><is><t xml:space="preserve">=1\+1 &lt;x&gt;/); assert.match(f, /<v>2\.5<\/v>/); assert.doesNotMatch(f, /<f>/);
  assert.equal((await raw(own, '/other.csv?year=' + Y)).status, 404); assert.equal((await raw(own, '/tax.csv?year=1')).status, 400);
});

test('the bank link is off until the keys and the switch are there; then rows come once, corrections are followed', async () => {
  assert.equal((await own('/books/bank/switch', { on: true })).status, 400); assert.equal((await own('/books/bank/token', {})).status, 503); Object.assign(process.env, { PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'sec' }); assert.equal((await own('/books/bank/token', {})).status, 503, 'keys alone are not enough'); assert.equal(asked.length, 0);
  assert.equal((await ok(own('/books/bank/switch', { on: true }))).on, true); assert.equal((await ok(own('/books/bank/token', {}))).linkToken, 'link-1'); assert.deepEqual(asked[0][1].products, ['transactions']);
  const t = (transaction_id, amount, name, extra = {}) => ({ transaction_id, account_id: 'a1', date: `${Y}-07-01`, amount, name, ...extra });
  pages = [{ added: [t('t1', 20, 'EXAMPLE SOFTWARE 9'), t('t2', 5, 'WAITING', { pending: true }), t('t3', 8, 'NEW PLACE')], next_cursor: '1', has_more: true }, { added: [t('t4', -70, 'CLIENT TWO')], next_cursor: '2', has_more: false }, { modified: [t('t3', 9, 'NEW PLACE')], removed: [{ transaction_id: 't4' }], next_cursor: '3', has_more: false }];
  const r = await ok(own('/books/bank/link', { publicToken: 'p', institution: 'Test Bank' })); assert.equal(r.added, 3); const item = await one('SELECT * FROM bk_items WHERE id = ?', r.id); assert.doesNotMatch(item.token, /access-secret/); assert.doesNotMatch(JSON.stringify(await ok(own('/books'))), /access-secret/);
  assert.equal((await find('EXAMPLE SOFTWARE 9')).by, 'rule'); assert.equal((await one("SELECT COUNT(*) AS n FROM bk_accounts WHERE plaid_id = 'inv'")).n, 0);
  await ok(own(`/books/bank/${r.id}/sync`, {})); assert.equal((await find('NEW PLACE')).amount, -9); assert.equal(await find('CLIENT TWO'), undefined); await ok(own(`/books/bank/${r.id}/sync`, {})); assert.equal((await rows()).filter(x => x.name.includes('NEW PLACE')).length, 1);
  login = true; assert.equal((await own(`/books/bank/${r.id}/sync`, {})).status, 409); assert.equal((await ok(own('/books'))).items[0].status, 'signin'); login = false;
  await ok(own('/books/bank/' + r.id, null, 'DELETE')); assert.ok(asked.some(([u]) => u === '/item/remove')); assert.ok(await find('NEW PLACE'), 'the rows stay'); assert.ok(asked.every(([u]) => !/transfer|payment|auth/.test(u)));
});
