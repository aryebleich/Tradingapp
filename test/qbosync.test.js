// QBO-02: the owner's Alpaca account into QuickBooks once a day, against stand-ins for Alpaca and Intuit: nothing twice, a
// correction as a new entry, practice mode, the owner's limit, the switches, and the webhook's signature. All figures are made up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const json = (r, d, s = 200) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(d)); };
const srvOf = fn => new Promise(ok => { const s = http.createServer((q, r) => { const l = []; q.on('data', c => l.push(c)).on('end', () => fn(q, r, Buffer.concat(l).toString())); }).listen(0, () => ok(s)); }), at = s => `http://127.0.0.1:${s.address().port}`;
const alp = { equity: 1012.4, down: false, acts: [
  { id: '1', activity_type: 'CSD', date: '2026-01-05', net_amount: '1000' }, { id: '2', activity_type: 'FILL', transaction_time: '2026-01-06T15:00:00Z', symbol: 'ZZQ', side: 'buy', qty: '10', price: '20' },
  { id: '3', activity_type: 'FILL', transaction_time: '2026-01-07T15:00:00Z', symbol: 'ZZQ', side: 'sell', qty: '4', price: '22.5' }, { id: '4', activity_type: 'DIV', date: '2026-01-08', symbol: 'ZZQ', net_amount: '3.10' }, { id: '5', activity_type: 'FEE', date: '2026-01-08', net_amount: '-0.02' }] };
const alpaca = await srvOf((q, r) => { const p = q.url.split('?')[0]; if (alp.down) return json(r, { message: 'down' }, 500); if (p === '/v2/account') return json(r, { account_number: 'PA1', equity: String(alp.equity), cash: '900', last_equity: '1000', status: 'ACTIVE' }); if (p === '/v2/account/activities') return json(r, alp.acts); json(r, []); });
const qb = { accounts: [{ Id: '1', Name: 'Alpaca brokerage', AccountType: 'Other Current Asset' }, { Id: '2', Name: 'Alpaca realized gains (losses)', AccountType: 'Other Income' }, { Id: '3', Name: 'Alpaca dividends', AccountType: 'Other Income' }], entries: [], byId: new Map(), bank: 1000, posts: 0 };
const balance = () => +(qb.bank + qb.entries.flatMap(e => e.Line).filter(l => l.JournalEntryLineDetail.AccountRef.value === '1').reduce((s, l) => s + (l.JournalEntryLineDetail.PostingType === 'Debit' ? 1 : -1) * l.Amount, 0)).toFixed(2);
const intuit = await srvOf((q, r, body) => {
  const u = new URL(q.url, 'http://x'), p = u.pathname.replace('/v3/company/9130', ''), rid = u.searchParams.get('requestid'), sql = u.searchParams.get('query') || ''; if (u.pathname === '/token') return json(r, { access_token: 'at', refresh_token: 'rt', expires_in: 3600 });
  if (p === '/query') return json(r, { QueryResponse: /from Account/.test(sql) ? { Account: qb.accounts.map(a => ({ ...a, CurrentBalance: a.Id === '1' ? balance() : 0 })) } : /JournalEntry/.test(sql) ? { JournalEntry: qb.entries } : { CompanyInfo: [{ CompanyName: 'Test Company' }] } });
  if (q.method !== 'POST') return json(r, {}, 404); qb.posts++; if (qb.byId.has(rid)) return json(r, qb.byId.get(rid)); const b = JSON.parse(body); let out;
  if (p === '/account') { const a = { Id: String(qb.accounts.length + 1), ...b }; qb.accounts.push(a); out = { Account: a }; } else if (p === '/journalentry') { const [d, c] = ['Debit', 'Credit'].map(t => b.Line.filter(l => l.JournalEntryLineDetail.PostingType === t).reduce((s, l) => s + l.Amount, 0)); assert.equal(d, c, 'balanced'); const e = { Id: String(100 + qb.entries.length), ...b }; qb.entries.push(e); out = { JournalEntry: e }; } else return json(r, {}, 404);
  qb.byId.set(rid, out); json(r, out);
});
const S = await import('../src/admin/site.js'); process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('qs-owner@example.com')].filter(Boolean).join(',');
Object.assign(process.env, { QBO_CLIENT_ID: 'cid', QBO_CLIENT_SECRET: 'csecret', QBO_ENVIRONMENT: 'sandbox', QBO_WEBHOOK_VERIFIER: 'verifier-value', BOOKS_QBO_API_URL: at(intuit), BOOKS_QBO_TOKEN_URL: at(intuit) + '/token', QBO_TOKEN_URL: at(intuit) + '/token', ALPACA_TRADING_URL: at(alpaca) });
const { serve } = await import('./client.js'), srv = await serve(), Y = await import('../src/business/qbosync.js'), DB = await import('../src/core/db.js'), { saveCred } = await import('../src/alpaca/connections.js'), { setSetting } = await import('../src/core/settings.js');
after(() => { srv.close(); alpaca.close(); intuit.close(); });
const own = srv.client(), member = srv.client(), O = (await own.signup('qs-owner@example.com')).id, M = (await member.signup('qs-member@example.com')).id, ok = async p => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; }, B = (p, b, m) => own('/books/invest/quickbooks' + p, b, m);
const docs = () => qb.entries.map(e => [e.DocNumber.replace(/ALP-\d{8}-/, (m => (m.includes('2026010') ? m.slice(4, 13) : ''))), e.Line[0].JournalEntryLineDetail.PostingType[0] + e.Line[0].Amount]), callback = (c, q) => fetch(`${srv.base}/api/qbo/callback?${new URLSearchParams(q)}`, { redirect: 'manual', headers: { cookie: c.cookie() } });

test('only the owner gets in', async () => { for (const [p, m, b] of [['', 'GET'], ['', 'PUT', {}], ['/connect', 'POST', {}], ['/preview', 'POST', {}], ['/send', 'POST', { sure: true }]]) assert.equal((await member('/books/invest/quickbooks' + p, b, m)).status, 403, m + p); });
test('one sign-in address for the owner’s books and for members’ own QuickBooks', async () => {
  const u = new URL((await ok(B('/connect', {}))).url); assert.match(u.searchParams.get('redirect_uri'), /\/api\/qbo\/callback$/); const q = { code: 'c', state: u.searchParams.get('state'), realmId: '9130' };
  assert.equal((await callback(member, q)).status, 403); assert.equal((await callback(own, q)).headers.get('location'), '/app#/bizinvest?part=quickbooks&qbo=connected'); assert.equal((await ok(B(''))).company, 'Test Company');
  assert.equal((await ok(member('/quickbooks'))).ready, false, 'members don’t see it while it is a test'); assert.equal((await member('/quickbooks/connect')).status, 400); process.env.QBO_ENVIRONMENT = 'production';
  const m = new URL((await ok(member('/quickbooks/connect'))).url); assert.equal(m.searchParams.get('redirect_uri'), u.searchParams.get('redirect_uri')); assert.match((await callback(member, { ...q, state: 'x'.repeat(24) })).headers.get('location'), /expired/); assert.match((await callback(member, { ...q, state: m.searchParams.get('state') })).headers.get('location'), /tax\?qbo=connected/); assert.equal((await ok(member('/quickbooks'))).connected, true);
  process.env.QBO_ENVIRONMENT = 'sandbox';
});
test('a preview sends nothing; sending adds each thing once and ends at today’s value', async () => {
  await saveCred(O, 'alpaca', { k: 'PKTEST', s: 'x', live: false }); assert.equal((await B('/preview', {})).status, 409); assert.equal((await B('', { mode: 'on' }, 'PUT')).status, 400); await ok(B('', { ref: 'alpaca', start: '2026-01-01', mode: 'dry' }, 'PUT'));
  const p = await ok(B('/preview', {})); assert.deepEqual(p.entries.map(e => [e.kind, e.amount]), [['RLZ', 10], ['DIV', 3.1], ['FEE', -0.02], ['UNR', -0.68]]); assert.deepEqual([p.toAdd, p.before, qb.posts], [['Alpaca fees', 'Alpaca unrealized gains (losses)'], 1013.08, 0]);
  assert.equal((await B('/send', {})).status, 409); const s = await ok(B('/send', { sure: true })); assert.equal(s.entries.length, 4); assert.equal(balance(), 1012.4); assert.equal(qb.accounts.length, 5); assert.deepEqual(docs(), [['20260107-RLZ', 'D10'], ['20260108-DIV', 'D3.1'], ['20260108-FEE', 'C0.02'], ['UNR', 'C0.68']]);
  assert.equal((await ok(B('/send', { sure: true }))).entries.length, 0); assert.equal(qb.entries.length, 4);
});
test('a later correction is a new entry, and a deposit is left to the bank feed', async () => {
  alp.acts.push({ id: '6', activity_type: 'DIV', date: '2026-01-08', symbol: 'ZZQ', net_amount: '1.00' }, { id: '7', activity_type: 'CSD', date: '2026-01-09', net_amount: '50' }); alp.equity = 1063.4; qb.bank += 50; await ok(B('/send', { sure: true })); assert.deepEqual(docs().slice(4), [['20260108-DIV-2', 'D1']]); assert.equal(balance(), 1063.4);
});
test('a change above the owner’s limit waits for a yes', async () => {
  await ok(B('', { limit: '100' }, 'PUT')); alp.equity = 1500; const p = await ok(B('/send', { sure: true })); assert.equal(p.held, true); assert.equal(balance(), 1063.4); await ok(B('/send', { sure: true, force: true })); assert.equal(balance(), 1500); await ok(B('', { limit: '1,000' }, 'PUT'));
});
test('the daily run: off until turned on, practice sends nothing, once a day, not on days of rest, and it tries again', async () => {
  const n = qb.entries.length, eve = Date.parse('2026-01-14T23:30:00Z'); alp.equity = 1510; await ok(B('', { mode: 'off' }, 'PUT')); assert.equal(await Y.runQboSync(eve), 0); await ok(B('', { mode: 'on' }, 'PUT'));
  assert.equal(await Y.runQboSync(Date.parse('2026-01-14T18:00:00Z')), 0, 'too early'); assert.equal(await Y.runQboSync(Date.parse('2026-01-16T23:30:00Z')), 0); assert.equal(await Y.runQboSync(Date.parse('2026-01-17T22:30:00Z')), 0);
  alp.down = true; assert.equal(await Y.runQboSync(eve), 1); alp.down = false; assert.equal((await ok(B(''))).runs[0].status, 'failed'); assert.equal(await Y.runQboSync(eve), 1); assert.equal(qb.entries.length, n + 1); assert.equal(await Y.runQboSync(eve), 0, 'once a day');
  await DB.run('DELETE FROM qbo_runs'); alp.equity = 1520; await ok(B('', { mode: 'dry' }, 'PUT')); assert.equal(await Y.runQboSync(eve), 1); assert.equal(qb.entries.length, n + 1); const r = (await ok(B(''))).runs[0]; assert.deepEqual([r.how, r.status, r.entries[0].amount], ['daily', 'ok', 10]);
  await setSetting(M, 'qboSync', { mode: 'on', ref: 'alpaca', start: '2026-01-01' }); await DB.run('DELETE FROM qbo_runs'); assert.equal(await Y.runQboSync(eve), 1, 'a member’s setting does nothing');
});
test('real books: closed until the owner’s switch, and never from a practice account', async () => {
  process.env.QBO_ENVIRONMENT = 'production'; const u = new URL((await ok(B('/connect', {}))).url); await callback(own, { code: 'c', state: u.searchParams.get('state'), realmId: '9130' }); const n = qb.posts;
  assert.equal((await B('', { mode: 'on' }, 'PUT')).status, 409); assert.match((await B('/send', { sure: true })).body.error, /practice account/); await S.siteSet('booksReal', true); assert.match((await B('/send', { sure: true })).body.error, /practice account/); assert.equal(qb.posts, n); await S.siteSet('booksReal', false); process.env.QBO_ENVIRONMENT = 'sandbox';
});
test('the webhook: only with Intuit’s signature, only for the connected company', async () => {
  const hook = (raw, key = 'verifier-value') => fetch(srv.base + '/api/qbo/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'intuit-signature': crypto.createHmac('sha256', key).update(raw).digest('base64') }, body: raw }).then(r => r.status);
  const old = JSON.stringify({ eventNotifications: [{ realmId: '9130', dataChangeEvent: { entities: [{ name: 'JournalEntry', id: '7', operation: 'Create' }] } }, { realmId: '1', dataChangeEvent: { entities: [{ name: 'Bill', id: '8', operation: 'Create' }] } }] }), cloud = JSON.stringify([{ type: 'qbo.account.updated.v1', intuitaccountid: '9130', intuitentityid: '9' }]);
  assert.equal(await hook(old, 'wrong'), 401); assert.equal(await hook(old), 200); assert.equal(await hook(cloud), 200); assert.equal(await hook('not json'), 200); for (let i = 0; i < 40 && (await DB.all('SELECT * FROM qbo_changes')).length < 2; i++) await new Promise(r => setTimeout(r, 25));
  assert.deepEqual((await DB.all('SELECT user_id, name, op, eid FROM qbo_changes ORDER BY eid')).map(x => [+x.user_id, x.name, x.op, x.eid]), [[O, 'journalentry', 'create', '7'], [O, 'account', 'updated', '9']]); assert.equal((await ok(B(''))).changes, 2);
  delete process.env.QBO_WEBHOOK_VERIFIER; assert.equal(await hook(old, ''), 401);
});
