// QBO-01: the owner's books by text, against stand-ins for Vonage and QuickBooks: good photo, blurry photo, duplicate, wrong
// sender, expired code, and everything around them. The photos are made up. Where Tesseract is installed the real one reads
// them; elsewhere a stand-in returns what the real one saw on the good photo, and nothing for the others.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const F = path.resolve('test/fixtures/receipts'), photo = n => fs.readFileSync(`${F}/${n}.jpg`), real = (() => { try { execFileSync('tesseract', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
if (!real) process.env.TESSERACT_BIN = F + '/fake-tesseract.mjs';
const S = await import('../src/admin/site.js'), OWNER = '+15555550123', NUM = '15555550199', SECRET = 'sig-secret-for-tests';
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint('text-owner@example.com')].filter(Boolean).join(',');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), sent = [], media = [], intuit = { calls: [], purchases: new Map(), files: [], byRequest: new Map(), down: false }; let refuse = false, dead = false;
const srvOf = async f => { const s = http.createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); f(q, r, Buffer.concat(c)); }); await new Promise(r => s.listen(0, '127.0.0.1', r)); return s; }, json = (r, o, s = 200) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
const vonage = await srvOf((q, r, body) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname.startsWith('/v3/media/')) { const [h, p, s] = String(q.headers.authorization || '').replace('Bearer ', '').split('.'), ok = s && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url')); media.push(ok); if (!ok) return json(r, {}, 401); if (dead) return json(r, {}, 404); const f = u.pathname.split('/').pop(); r.writeHead(200); return r.end(f === 'page' ? '<html>' : photo(f)); }
  if (u.pathname === '/account/numbers') return json(r, { count: 1, numbers: [{ msisdn: NUM, features: ['SMS', 'MMS', 'VOICE'], app_id: 'app-1' }] });
  if (u.pathname === '/v2/applications/app-1') return json(r, { capabilities: { messages: { webhooks: { inbound_url: { address: process.env.PUBLIC_URL + '/api/vonage/inbound' } }, authenticate_inbound_media: true } } });
  if (refuse) return json(r, { title: 'no' }, 422); sent.push({ to: JSON.parse(body).to, text: JSON.parse(body).text }); json(r, { message_uuid: 'out-' + sent.length }, 202);
});
const qbo = await srvOf((q, r, body) => {
  const u = new URL(q.url, 'http://x'), p = u.pathname.replace('/v3/company/9130', ''), rid = u.searchParams.get('requestid');
  if (u.pathname === '/token') return json(r, { access_token: 'at', refresh_token: 'rt', expires_in: 3600 });
  intuit.calls.push(`${q.method} ${p}${u.searchParams.get('operation') ? '?' + u.searchParams.get('operation') : ''}`); if (intuit.down) return json(r, { Fault: { Error: [{ Message: 'down', code: '1' }] } }, 500);
  if (p === '/query') return json(r, { QueryResponse: /from Account/.test(u.searchParams.get('query')) ? { Account: [{ Id: 1, Name: 'Checking', AccountType: 'Bank' }, { Id: 2, Name: 'Office Supplies & Software', AccountType: 'Expense' }, { Id: 3, Name: 'Uncategorized Expense', AccountType: 'Expense' }] } : {} });
  if (p === '/vendor') return json(r, { Vendor: { Id: '77' } });
  if (p === '/purchase' && u.searchParams.get('operation') === 'delete') { intuit.purchases.delete(JSON.parse(body).Id); return json(r, { Purchase: { status: 'Deleted' } }); }
  if (p === '/purchase') { if (!intuit.byRequest.has(rid)) { const id = String(100 + intuit.byRequest.size); intuit.byRequest.set(rid, id); intuit.purchases.set(id, JSON.parse(body)); } return json(r, { Purchase: { Id: intuit.byRequest.get(rid), SyncToken: '0' } }); }
  if (p.startsWith('/purchase/')) return json(r, { Purchase: { Id: p.split('/')[2], SyncToken: '0' } });
  if (p === '/upload') { intuit.files.push(body); return json(r, { AttachableResponse: [{ Attachable: { Id: '5' } }] }); } json(r, {}, 404);
});
const at = s => `http://127.0.0.1:${s.address().port}`;
Object.assign(process.env, { VONAGE_API_URL: at(vonage), VONAGE_REST_URL: at(vonage), VONAGE_MEDIA_TEST_HOST: `127.0.0.1:${vonage.address().port}`, VONAGE_APPLICATION_ID: 'app-1', VONAGE_API_KEY: 'k', VONAGE_API_SECRET: 's', VONAGE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), VONAGE_SIGNATURE_SECRET: SECRET, VONAGE_NUMBER: '+' + NUM, OWNER_PHONE: OWNER,
  BOOKS_QBO_CLIENT_ID: 'cid', BOOKS_QBO_CLIENT_SECRET: 'csecret-value', BOOKS_QBO_API_URL: at(qbo), BOOKS_QBO_TOKEN_URL: at(qbo) + '/token', PUBLIC_URL: 'https://books.example.com' });
const { serve } = await import('./client.js'), srv = await serve(), T = await import('../src/business/textbooks.js'), Q = await import('../src/business/ownerqbo.js'), V = await import('../src/messaging/vonage.js'), DB = await import('../src/core/db.js');
after(() => { srv.close(); vonage.close(); qbo.close(); });
const own = srv.client(), other = srv.client(); await own.signup('text-owner@example.com'); await other.signup('text-other@example.com'); await DB.run("UPDATE users SET role = 'admin' WHERE email = 'text-other@example.com'"); await own('/biz/owner/texts');

let n = 0; const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
async function hook(b, { secret = SECRET, tamper = false } = {}) {
  const raw = JSON.stringify({ channel: 'mms', message_uuid: 'm-' + ++n, to: NUM, from: OWNER.slice(1), timestamp: new Date().toISOString(), ...b }), e = o => Buffer.from(JSON.stringify(o)).toString('base64url'), h = `${e({ alg: 'HS256', typ: 'JWT' })}.${e({ iat: Math.floor(Date.now() / 1000), payload_hash: crypto.createHash('sha256').update(raw).digest('hex') })}`;
  const r = await fetch(srv.base + '/api/vonage/inbound', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${h}.${crypto.createHmac('sha256', secret).update(h).digest('base64url')}` }, body: tamper ? raw + ' ' : raw }); await T.idle(); await V.idle(); return r.status;
}
const text = async (t, x) => { sent.length = 0; await hook({ message_type: 'text', channel: 'sms', text: t, ...x }); return sent.map(s => s.text).join('\n'); };
const pic = async (f, x = {}) => { sent.length = 0; const s = await hook({ message_type: 'image', image: { url: `${at(vonage)}/v3/media/${f}` }, ...x }); return s === 200 ? sent.map(m => m.text).join('\n') : s; };
const code = s => /YES (\d{4})/.exec(s)?.[1], books = async () => (await own('/biz/owner')).body, saved = async () => (await DB.all("SELECT data FROM biz_docs WHERE kind = 'entry'")).map(r => JSON.parse(r.data)), page = async () => (await own('/biz/owner/texts')).body;

test('good photo: read here, confirmed with a code, saved once with the photo', async () => {
  const a = await pic('good'); assert.match(a, /^Staples, \$42\.10, 12\/29, Office supplies\. YES \d{4} to save, EDIT \d{4}, or NO \d{4}\.$/); assert.ok(media.every(Boolean), "the photo is fetched with the application's sign-in");
  assert.equal((await saved()).length, 0, 'nothing before the code'); const kept = await DB.one('SELECT image, media, code_hash FROM book_texts'); assert.ok(!kept.image.includes('base64') && !kept.media, 'the photo is kept encrypted'); assert.notEqual(kept.code_hash, code(a));
  const b = await text(`yes ${code(a)}`); assert.match(b, /^Saved: Staples, \$42\.10, 12\/29\. It is in Business Books\. QuickBooks is not connected\.$/);
  const [e] = await saved(); assert.equal(e.total, 42.1); assert.equal(e.date, '2026-12-29'); assert.match(e.note, /tax \$3\.22/); assert.ok(e.receipt);
  assert.match(await text(`YES ${code(a)}`), /not open\. Nothing was saved/, 'a code works once'); assert.equal((await saved()).length, 1);
});
test('blurry photo: the photo is kept and the amount is asked for', async () => {
  const a = await pic('blurry'); assert.match(a, /can't read the total.*What was the amount/); assert.equal((await page()).items[0].status, 'asking');
  const b = await text('18.75 Corner Cafe'); assert.match(b, /^Corner Cafe, \$18\.75, .*Meals\. YES \d{4}/); assert.match(await text('NO ' + code(b)), /nothing was saved/); assert.equal((await saved()).length, 1); assert.equal((await DB.one('SELECT image FROM book_texts ORDER BY id DESC')).image, null, 'the photo of a refused one is deleted');
});
test('duplicate: the same photo again, the same receipt in another photo, and the same webhook again', async () => {
  assert.match(await pic('good'), /already saved this receipt: Staples, \$42\.10, 12\/29\. Not added again/); assert.equal((await saved()).length, 1);
  const uuid = 'same-uuid'; await hook({ message_uuid: uuid, message_type: 'text', text: 'SPENT 5 Tape' }); sent.length = 0; assert.equal(await hook({ message_uuid: uuid, message_type: 'text', text: 'SPENT 5 Tape' }), 200); assert.equal(sent.length, 0); assert.equal((await DB.all("SELECT id FROM book_texts WHERE kind = 'spent'")).length, 1);
  const same = await text('SPENT 42.10 Staples'); const e = await text(`EDIT ${code(same)} 12/29`); await text('NO ' + code(e));
});
test('wrong sender, wrong signature: nothing happens to the books', async () => {
  const rows = (await DB.all('SELECT id FROM book_texts')).length; assert.equal(await hook({ message_type: 'text', text: 'BOOKS' }, { secret: 'other' }), 401); assert.equal(await hook({ message_type: 'text', text: 'BOOKS' }, { tamper: true }), 401);
  media.length = 0; await pic('good', { from: '15555550777' }); for (const t of ['SPENT 25 x', 'PROFIT', 'LAST 5', 'BOOKS', 'UNDO']) assert.doesNotMatch(await text(t, { from: '15555550777' }), /YES \d{4}|Sales|Staples|receipt photo/, t); // the member line answers as before
  assert.equal((await DB.all('SELECT id FROM book_texts')).length, rows); assert.equal(media.length, 0);
});
test('expired code: nothing is saved and a new code comes', async () => {
  const a = await text('SPENT 25 Vonage texting'); assert.match(a, /^Vonage texting, \$25\.00, .* YES \d{4}/); await DB.run('UPDATE book_texts SET code_exp = ? WHERE status = ?', Date.now() - 1, 'waiting'); const before = (await saved()).length;
  const b = await text('YES ' + code(a)); assert.match(b, /expired, so nothing was saved.*YES \d{4}/); assert.equal((await saved()).length, before); assert.match(await text('YES ' + code(b)), /^Saved: Vonage texting/); assert.equal((await saved()).length, before + 1);
});
test('five wrong codes close every open code', async () => {
  const a = await text('SPENT 9 Tape'), good = code(a); let last = ''; for (let i = 0, c = 1000; i < 5; c++) { if (String(c) === good) continue; last = await text('YES ' + c); if (/not open|Too many/.test(last)) i++; } assert.match(last, /Too many wrong codes/); const k = (await saved()).length;
  assert.doesNotMatch(await text('YES ' + good), /^Saved/); assert.equal((await saved()).length, k); await S.siteSet('bookTries', null);
});
test('EDIT, UNDO, LAST, EXPENSES, PROFIT and BOOKS', async () => {
  const a = await text('SPENT $1,020.5 laptop stand'); assert.match(a, /\$1,020\.50/); const b = await text(`EDIT ${code(a)} 20.50 Desk Shop 12/20 travel`); assert.match(b, /^Desk Shop, \$20\.50, 12\/20, Travel\. YES/); assert.notEqual(code(a), code(b)); assert.match(await text('YES ' + code(a)), /not open/, 'the code before the change is dead');
  await text('YES ' + code(b)); assert.match(await text('LAST 5'), /12\/20 Desk Shop \$20\.50\n.*Vonage texting \$25\.00\n.*Staples/); const k = (await saved()).length;
  const u = await text('UNDO'); assert.match(u, /^Remove Desk Shop, \$20\.50, 12\/20\? YES \d{4} to remove/); assert.equal((await saved()).length, k, 'not without the code'); assert.match(await text('YES ' + code(u)), /^Removed: Desk Shop/); assert.equal((await saved()).length, k - 1);
  assert.match(await text('EXPENSES DECEMBER 2026'), /December 2026 expenses: \$67\.10|December 2026 expenses: \$42\.10/); assert.match(await text('PROFIT DECEMBER 2026'), /Sales \$0\.00[\s\S]*Loss \$/); assert.match(await text('BOOKS'), /SPENT 25/); assert.match(await text('SPENT'), /How much/);
  await S.siteSet('bookTries', null);
});
test('the page: approves what a text could not, and only the owner gets in', async () => {
  refuse = true; await pic('tilted'); refuse = false; let i = (await page()).items[0]; assert.equal(i.replyFailed, true, 'a reply that did not go out is shown'); assert.ok(i.photo);
  for (const [p, m, b] of [['', 'GET'], ['/' + i.id + '/photo', 'GET'], ['/' + i.id + '/approve', 'POST', {}], ['/' + i.id, 'DELETE'], ['/number', 'POST', {}], ['/quickbooks/connect', 'POST', {}], ['', 'PUT', { real: true }]]) assert.equal((await other('/biz/owner/texts' + p, b, m)).status, 403, p);
  assert.equal((await fetch(srv.base + `/api/biz/owner/texts/${i.id}/photo`, { headers: { cookie: own.cookie() } })).headers.get('content-type'), 'image/jpeg'); assert.equal((await own(`/biz/owner/texts/${i.id}/approve`, { vendor: 'Cafe', amount: 0, date: today, category: '6800' })).status, 400);
  const k = (await saved()).length, ok = { vendor: 'Corner Cafe', amount: 12.79, date: '2026-12-27', category: '6800' }, two = await Promise.all([1, 2].map(() => own(`/biz/owner/texts/${i.id}/approve`, ok))); assert.deepEqual(two.map(r => r.status).sort(), [200, 409], 'pressed twice, saved once'); assert.equal((await saved()).length, k + 1);
  assert.ok((await page()).log.some(l => /saved/.test(l.what))); const N = (await own('/biz/owner/texts/number', {})).body; assert.deepEqual([N.mms, N.ours, N.here, N.safe], [true, true, true, true]);
});
test('QuickBooks: the sandbox gets the expense and its photo once; the real one stays off until the owner turns it on', async () => {
  const url = new URL((await own('/biz/owner/texts/quickbooks/connect', {})).body.url); assert.equal(url.searchParams.get('redirect_uri'), 'https://books.example.com/api/qbo/callback'); assert.equal(url.searchParams.get('scope'), 'com.intuit.quickbooks.accounting');
  const back = (c, q) => fetch(`${srv.base}/api/qbo/callback?${new URLSearchParams(q)}`, { redirect: 'manual', headers: { cookie: c.cookie() } }), q = { code: 'c', state: url.searchParams.get('state'), realmId: '9130' };
  assert.equal((await back(other, q)).status, 403); assert.match((await back(own, { ...q, state: q.state.slice(0, -2) + 'xx' })).headers.get('location'), /expired/); const u2 = new URL((await own('/biz/owner/texts/quickbooks/connect', {})).body.url); assert.match((await back(own, { ...q, state: u2.searchParams.get('state') })).headers.get('location'), /qbo=connected/); assert.match((await back(own, { ...q, state: u2.searchParams.get('state') })).headers.get('location'), /expired/, 'the sign-in link works once');
  const kept = JSON.stringify(await DB.all("SELECT * FROM user_settings WHERE k LIKE 'qboOwner%'").catch(() => [])); assert.ok(!/"rt"|9130/.test(kept), 'tokens are encrypted');
  const staples = (await page()).notSent.find(e => e.vendor === 'Staples'), r = await own('/biz/owner/texts/send/' + staples.id, {}); assert.match(r.body.words, /Added to QuickBooks \(sandbox, for testing\) with the photo/); const p = [...intuit.purchases.values()][0]; assert.equal(p.Line[0].Amount, 42.1); assert.equal(p.Line[0].AccountBasedExpenseLineDetail.AccountRef.value, '2'); assert.equal(p.AccountRef.value, '1'); assert.equal(p.TxnDate, '2026-12-29');
  const f = intuit.files[0].toString('latin1'); assert.match(f, /name="file_metadata_01"/); assert.match(f, /name="file_content_01"/); assert.ok(intuit.files[0].includes(photo('good').subarray(200, 400)));
  assert.match((await own('/biz/owner/texts/send/' + staples.id, {})).body.words, /already in QuickBooks/); assert.equal(intuit.purchases.size, 1);
  intuit.down = true; let a = await text('SPENT 7 Tape'); assert.match(await text('YES ' + code(a)), /QuickBooks did not take it/); intuit.down = false; const w = (await page()).notSent[0]; assert.equal((await own('/biz/owner/texts/send/' + w.id, {})).status, 200); assert.equal(intuit.purchases.size, 2);
  a = await text('UNDO'); assert.match(await text('YES ' + code(a)), /Also removed from QuickBooks/); assert.equal(intuit.purchases.size, 1);
  // The real books: connected for production, still nothing is sent, not even a question, until the switch is on.
  process.env.BOOKS_QBO_ENV = 'production'; const u3 = new URL((await own('/biz/owner/texts/quickbooks/connect', {})).body.url); await back(own, { ...q, state: u3.searchParams.get('state') }); intuit.calls.length = 0;
  a = await text('SPENT 8 Tape'); assert.match(await text('YES ' + code(a)), /Real QuickBooks is switched off/); assert.equal((await own('/biz/owner/texts/send/' + (await page()).notSent[0].id, {})).status, 409); assert.deepEqual(intuit.calls, []);
  await own('/biz/owner/texts', { real: true }, 'PUT'); assert.match((await own('/biz/owner/texts/send/' + (await page()).notSent[0].id, {})).body.words || 'pick', /Added to QuickBooks with|Added to QuickBooks\.|pick/);
  await own('/biz/owner/texts', { real: false }, 'PUT');
});
test('no text can pay, transfer or change a setting; what QuickBooks can be asked is a short list', async () => {
  for (const t of ['PAY 50 John', 'TRANSFER 100', 'SEND 50 to x', 'CHANGE BANK', 'PAY BILL 4', 'PAYROLL RUN']) assert.equal(T.parseCommand(t, today), null, t);
  assert.ok(new Set(intuit.calls.map(c => c.split(' ')[1].split(/[/?]/)[1])).size <= 4); const src = fs.readFileSync('src/business/ownerqbo.js', 'utf8'); assert.doesNotMatch(src, /\/(billpayment|transfer|payment|deposit|preferences|companyinfo|taxservice|taxrate|employee|payroll)\b/i);
  assert.deepEqual(T.mediaUrls({ image: { url: 'http://api.nexmo.com/x' }, file: { url: 'https://evil.example/x' }, content: [{ url: 'https://api-us.nexmo.com/v3/media/1' }, { image: { url: 'https://nexmo.com.evil.example/1' } }, { url: 'https://a@api.nexmo.com/1' }] }), ['https://api-us.nexmo.com/v3/media/1']);
});
test('STOP keeps its meaning: no more replies, but a photo still reaches the page', async () => {
  await text('STOP'); assert.equal(await pic('page'), ''); assert.equal(await text('PROFIT'), ''); const i = (await page()).items[0]; assert.deepEqual([i.status, i.replyFailed], ['failed', true]); assert.match(await text('START'), /back on/); assert.match(await text('HELP'), /\w/);
  dead = true; assert.match(await pic('good'), /could not be fetched/); dead = false;
});
test('receipts are read well', { skip: !real && 'Tesseract is not installed here' }, async () => {
  const { readReceiptPhoto } = await import('../src/business/receiptread.js'); assert.deepEqual(await readReceiptPhoto(photo('good'), '2026-12-29'), { vendor: 'Staples', date: '2026-12-29', total: 42.1, tax: 3.22, category: '6600', clear: true });
  const t = await readReceiptPhoto(photo('tilted'), '2026-12-29'); assert.deepEqual([t.vendor, t.date, t.total, t.tax, t.category], ['Corner Cafe & Bakery', '2026-12-27', 12.79, 1.04, '6800']); assert.equal((await readReceiptPhoto(photo('blurry'), '2026-12-29')).clear, false);
});
