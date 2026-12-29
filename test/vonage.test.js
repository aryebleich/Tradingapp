// VON-01: Vonage texts and pictures against a fake Messages API. Admin's own verified phone only, nothing without keys.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { serve } from './client.js';

const SECRET = 'TESTsecretTEST16', sent = [], logs = []; let refuse = null, srv, A, M, admin, member, V, W, DB;
const fake = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c); const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.url.startsWith('/v2/stocks/bars')) return send(200, { bars: { AAPL: [1, 3, 2].map(c => ({ t: '2026-12-01T05:00:00Z', c })) } });
  const b = JSON.parse(Buffer.concat(chunks)), r = refuse?.(b); if (r) return send(r, { type: 'x', title: SECRET });
  sent.push({ url: req.url, auth: req.headers.authorization, ...b }); send(202, { message_uuid: 'uuid-' + sent.length });
});
before(async () => {
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); process.env.VONAGE_API_URL = 'http://127.0.0.1:' + fake.address().port;
  srv = await serve(); A = srv.client(); M = srv.client(); admin = await A.signup('owner@test.com'); member = await M.signup('m@test.com');
  V = await import('../src/messaging/vonage.js'); W = await import('../src/messaging/webpush.js'); DB = await import('../src/core/db.js');
  for (const k of ['log', 'warn', 'error']) { const o = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); o(...a); }; }
});
after(() => { srv.close(); fake.close(); });
const push = async (id, m) => { sent.length = 0; await W.pushToUser(id, m); await V.idle(); };
const phone = (id, p, ok = 1) => DB.run('UPDATE users SET phone = ?, phone_verified = ? WHERE id = ?', p, ok, id);

test('on from the start, but nothing is sent until the keys and the number are saved', async () => {
  for (const [p, b, m] of [['', undefined], ['', { on: false }, 'PUT'], ['/test', {}]]) assert.equal((await M('/admin/vonage' + p, b, m)).status, 403);
  await phone(admin.id, '+18455550100'); const c = (await A('/admin/vonage')).body; assert.equal(c.on, true); assert.match(c.todo, /Nothing is sent yet.*VONAGE_APPLICATION_ID, VONAGE_PRIVATE_KEY, VONAGE_FROM_NUMBER/);
  await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0); assert.equal((await A('/admin/vonage/test', {})).status, 409);
  Object.assign(process.env, { VONAGE_API_KEY: 'abcd1234', VONAGE_API_SECRET: SECRET, VONAGE_FROM_NUMBER: '+1 (845) 555-0199' });
});
test('texts reach only an admin, on their own verified phone', async () => {
  await phone(member.id, '+18455550101'); await push(member.id, { body: 'For a member' }); assert.equal(sent.length, 0);
  await phone(admin.id, '+18455550100', 0); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0, 'not verified'); await phone(admin.id, '+18455550100');
  await push(admin.id, { title: 'Scheduled trade', body: 'Bought 1 SPY', url: '/app#/schedule', kind: 'orders' });
  assert.equal(sent.length, 1); const { text, auth, ...m } = sent[0]; assert.deepEqual(m, { url: '/v1/messages', to: '18455550100', from: '18455550199', message_type: 'text', channel: 'sms' });
  assert.equal(auth, 'Basic ' + Buffer.from('abcd1234:' + SECRET).toString('base64')); assert.match(text, /^Brightolio: Scheduled trade: Bought 1 SPY\nhttps?:\/\/.*#\/schedule$/);
  await DB.run("INSERT INTO sms_line_optout (phone_key, at) VALUES (?, 1)", (await import('../src/messaging/textline.js')).phoneKey?.('+18455550100') ?? '8455550100'); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0, 'STOP'); await DB.run('DELETE FROM sms_line_optout');
});
test('a price alert comes with a chart, served for an hour under a random address', async () => {
  await push(admin.id, { body: 'Alert: AAPL is above 200' }); assert.equal(sent[0].channel, 'sms', 'no market data: no picture');
  Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: process.env.VONAGE_API_URL });
  await push(admin.id, { body: 'Alert: AAPL is above 200' }); assert.deepEqual([sent.length, sent[0].channel, sent[0].message_type], [1, 'mms', 'image']); assert.match(sent[0].image.caption, /AAPL is above 200/);
  const path = new URL(sent[0].image.url).pathname; assert.match(path, /^\/media\/chart\/[0-9a-f]{48}\.png$/); const base = srv.base || srv.url;
  const r = await fetch(base + path); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /image\/png/); assert.match(r.headers.get('cache-control'), /no-store/); assert.deepEqual([...Buffer.from(await r.arrayBuffer()).subarray(1, 4)], [80, 78, 71]);
  assert.equal((await fetch(base + '/media/chart/' + 'a'.repeat(48) + '.png')).status, 404); await DB.run('UPDATE vonage_pictures SET exp = 1'); assert.equal((await fetch(base + path)).status, 404, 'expired');
  refuse = b => b.channel === 'mms' && 422; await push(admin.id, { body: 'Alert: AAPL is above 200' }); assert.deepEqual(sent.map(x => x.channel), ['sms'], 'the words still arrive'); refuse = null;
});
test('refusals are explained without the secret, and never break the caller', async () => {
  for (const [s, re] of [[401, /saved sign-in/], [402, /out of credit/], [422, /campaign is approved/], [500, /refused the request \(500\)/]]) { refuse = () => s; const r = await A('/admin/vonage/test', {}); assert.equal(r.status, 502); assert.match(r.body.error, re); await push(admin.id, { body: 'x' }); }
  refuse = null; assert.ok(logs.some(l => /send_failed/.test(l))); assert.ok(!logs.join('\n').includes(SECRET)); assert.ok(!JSON.stringify((await A('/admin/vonage')).body).includes(SECRET));
  const t = await A('/admin/vonage/test', { picture: true }); assert.equal(t.status, 200); assert.match(t.body.note, /accepted/); assert.equal(sent.at(-1).message_type, 'image');
});
test('one text per alert, a daily limit, and the switch', async () => {
  const N = await import('../src/messaging/notify-user.js'); sent.length = 0; await N.notifyUser(admin.id, 'Once'); await V.idle(); assert.equal(sent.length, 1); assert.ok(!logs.some(l => /sms disabled/.test(l)), 'no second text'); 
  await DB.run('UPDATE vonage_sent SET n = ?', V.PER_DAY - 1); await push(admin.id, { body: 'last' }); assert.equal(sent.length, 1); await push(admin.id, { body: 'over' }); assert.equal(sent.length, 0); assert.equal((await A('/admin/vonage/test', {})).status, 429); await DB.run('DELETE FROM vonage_sent');
  assert.equal((await A('/admin/vonage', { on: 'yes' }, 'PUT')).status, 400); assert.equal((await A('/admin/vonage', { on: false }, 'PUT')).body.on, false); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0); assert.equal(await V.covers(admin.id), false); await A('/admin/vonage', { on: true }, 'PUT');
  await DB.run("UPDATE users SET role = 'user' WHERE id = ?", admin.id); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0, 'a former admin'); await DB.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
});
test('an application signs in with its private key, even pasted on one line', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pem = privateKey.export({ type: 'pkcs8', format: 'pem' }), id = '11111111-2222-3333-4444-555555555555';
  const K = await import('../src/core/key-format.js'), one = pem.replace(/\n/g, ''); for (const v of [pem, one, pem.replace(/\n/g, ' '), pem.replace(/\n/g, '\\n'), privateKey.export({ type: 'pkcs1', format: 'pem' })]) { assert.ok(V.readPem(v)); assert.equal(K.checkFormat('VONAGE_PRIVATE_KEY', v).ok, true); }
  assert.equal(V.readPem('hello'), null); assert.equal(K.checkFormat('VONAGE_PRIVATE_KEY', 'hello').ok, false); assert.equal(K.checkFormat('VONAGE_APPLICATION_ID', 'abc').ok, false); assert.equal(K.checkFormat('VONAGE_APPLICATION_ID', id).ok, true);
  delete process.env.VONAGE_API_KEY; delete process.env.VONAGE_API_SECRET; Object.assign(process.env, { VONAGE_APPLICATION_ID: id, VONAGE_PRIVATE_KEY: one }); await push(admin.id, { body: 'Hello' }); assert.equal(sent.length, 1);
  const [h, c, sig] = sent[0].auth.replace('Bearer ', '').split('.'), claims = JSON.parse(Buffer.from(c, 'base64url')); assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'RS256'); assert.equal(claims.application_id, id); assert.ok(claims.exp - claims.iat === 300 && claims.jti);
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(h + '.' + c), publicKey, Buffer.from(sig, 'base64url')));
  process.env.VONAGE_PRIVATE_KEY = 'broken'; const r = await A('/admin/vonage/test', {}); assert.equal(r.status, 409); assert.match(r.body.error, /can't be read/);
  const list = JSON.stringify((await A('/admin/keys')).body); assert.ok(!list.includes('broken'), 'the private key is never shown');
});
const SIG = 'signature-secret-for-tests-0123456789';
const hook = async (kind, body, { key = SIG, iat = Math.floor(Date.now() / 1000), hash, alg = 'HS256' } = {}) => {
  const raw = JSON.stringify(body), b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), head = b({ alg, typ: 'JWT' }) + '.' + b({ iat, jti: 'j', payload_hash: hash ?? crypto.createHash('sha256').update(raw).digest('hex') });
  return (await fetch(srv.base + '/api/vonage/' + kind, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer ' + head + '.' + crypto.createHmac('sha256', key).update(head).digest('base64url') }, body: raw })).status;
};
test('the key pair is made on the server, once, and only the public half is shown', async () => {
  delete process.env.VONAGE_PRIVATE_KEY; delete process.env.VONAGE_APPLICATION_ID; assert.equal((await M('/admin/vonage/keypair', {})).status, 403);
  const c = (await A('/admin/vonage/keypair', {})).body; assert.match(c.copy[0].value, /^-----BEGIN PUBLIC KEY-----/); assert.ok(!JSON.stringify(c).includes('PRIVATE KEY--')); assert.deepEqual(c.copy.slice(1).map(x => new URL(x.value).pathname), ['/api/vonage/inbound', '/api/vonage/status']);
  assert.equal((await A('/admin/vonage/keypair', {})).status, 409, 'never replaced'); const K = await import('../src/core/keystore.js'); assert.equal(crypto.createPublicKey(V.readPem(K.secret('VONAGE_PRIVATE_KEY'))).export({ type: 'spki', format: 'pem' }).trim(), c.copy[0].value);
  process.env.VONAGE_APPLICATION_ID = '11111111-2222-3333-4444-555555555555'; await push(admin.id, { body: 'Hello' }); assert.equal(sent.length, 1);
});
test('webhooks: only Vonage\'s signature counts', async () => {
  const b = { message_uuid: 'aaaa-1', status: 'delivered' }; assert.equal(await hook('status', b), 401, 'no secret saved'); process.env.VONAGE_SIGNATURE_SECRET = SIG;
  for (const o of [{ key: 'wrong' }, { iat: 1 }, { hash: 'x' }, { hash: '' }, { alg: 'none' }]) assert.equal(await hook('status', b, o), 401);
  assert.equal((await fetch(srv.base + '/api/vonage/status', { method: 'POST', body: '{}' })).status, 401); assert.equal(await hook('status', b), 200);
});
test('delivery results show on the card; a late "submitted" does not undo them', async () => {
  await DB.run('DELETE FROM vonage_status'); await A('/admin/vonage/test', {}); const { id } = await DB.one('SELECT id FROM vonage_status'), pills = async () => (await A('/admin/vonage')).body.pills.map(p => p[1]).join('|'); assert.match(await pills(), /Last text: accepted/);
  await hook('status', { message_uuid: id, to: '18455550100', status: 'rejected', error: { title: 'Rejected 18455550100', detail: 'No campaign' } }); await hook('status', { message_uuid: id, status: 'submitted' });
  assert.match(await pills(), /Last text: rejected \(Rejected \(number\): No campaign\)/);
});
test('replies off: STOP, START and HELP get one answer each and are obeyed; other texts get none', async () => {
  const o = (await A('/admin/vonage', { replies: false }, 'PUT')).body; assert.equal(o.on, true, 'the main switch stays'); assert.match(o.about, /other texts are not read/);
  let n = 0; const say = (text, id) => hook('inbound', { message_uuid: id || 'in-' + ++n, from: '18455550100', to: '18455550199', message_type: 'text', channel: 'sms', text });
  sent.length = 0; await say('hello'); assert.equal(sent.length, 0); await say('help'); assert.match(sent[0].text, /STOP to opt out/); assert.equal(sent[0].to, '18455550100');
  sent.length = 0; await say('Stop', 'same'); await say('Stop', 'same'); assert.equal(sent.length, 1, 'a repeated webhook is ignored'); await say('help'); assert.equal(sent.length, 1); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0, 'opted out');
  await say('START'); assert.match(sent[0].text, /back on/); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 1);
  for (let i = 0; i < 5; i++) await say('help'); assert.ok(sent.length <= 2, 'replies are limited');
});
test('automatic replies: members only, by their verified phone, on practice money, within the limits', async () => {
  let n = 0; const ask = async (text, from = '18455550101', o) => { sent.length = 0; assert.equal(await hook('inbound', { message_uuid: 'auto-' + ++n, from, to: '18455550199', message_type: 'text', channel: 'sms', text }, o), 200); await V.idle(); return sent.map(x => x.text || x.image?.caption).join('|'); };
  assert.equal((await M('/admin/vonage', { replies: true }, 'PUT')).status, 403); assert.match((await A('/admin/vonage', { replies: true }, 'PUT')).body.pills.map(p => p[1]).join(), /Automatic replies on/);
  await phone(member.id, '+18455550101');
  assert.match(await ask('BAL'), /Paper: equity \$100,000/); assert.equal(sent[0].to, '18455550101'); assert.equal(sent.length, 1);
  const help = await ask('help'); assert.match(help, /STOP to opt out/); assert.ok(/^[\x00-\x7f]*$/.test(help), 'plain characters only');
  // Orders: never without the PIN, never on a real account, and a PIN is never logged.
  assert.match(await ask('BUY 1 AAPL'), /needs your PIN/); const { hashSecret } = await import('../src/core/crypto.js'); await DB.run('UPDATE users SET pin_hash = ? WHERE id = ?', await hashSecret('739154'), member.id);
  assert.match(await ask('BUY 1 AAPL LIVE 739154'), /practice account for now/); assert.ok(!logs.join('\n').includes('739154'));
  assert.match(await ask('AAPL CHART'), /AAPL/); assert.equal(sent.length, 1); assert.equal(sent[0].message_type, 'image'); refuse = b => b.channel === 'mms' && 403; await ask('CHART AAPL'); assert.deepEqual(sent.map(x => x.channel), ['sms'], 'no pictures: the words'); refuse = null;
  assert.match(await ask('ALERT AAPL 250'), /alert you in the app when AAPL/);
  // A phone nobody verified gets one pointer and no account data; the number never answers itself.
  assert.match(await ask('BAL', '18455550177'), /texting line for members/); await phone(member.id, '+18455550101', 0); assert.doesNotMatch(await ask('BAL'), /equity/); await phone(member.id, '+18455550101'); assert.equal(await ask('BAL', '18455550199'), '');
  // A repeated webhook does nothing; STOP silences replies; the day's limit holds.
  await ask('BAL'); sent.length = 0; await hook('inbound', { message_uuid: 'auto-' + n, from: '18455550101', message_type: 'text', text: 'BAL' }); await V.idle(); assert.equal(sent.length, 0);
  await ask('STOP'); assert.equal(await ask('BAL'), ''); await ask('START'); await DB.run('UPDATE vonage_replies SET n = ?', V.REPLIES_PER_DAY); assert.equal(await ask('BAL'), ''); await DB.run('UPDATE vonage_replies SET n = 0');
  await A('/admin/vonage', { on: false }, 'PUT'); assert.equal(await ask('BAL'), '', 'the main switch stops replies too'); await A('/admin/vonage', { on: true }, 'PUT');
});
test('VON-03: each text names its own status address; its code works for that one message, without the signature secret', async () => {
  const was = { u: process.env.PUBLIC_URL, s: process.env.VONAGE_SIGNATURE_SECRET }; process.env.PUBLIC_URL = 'https://app.example'; delete process.env.VONAGE_SIGNATURE_SECRET;
  try {
    await DB.run('DELETE FROM vonage_status'); await DB.run('DELETE FROM vonage_sent'); assert.equal((await A('/admin/vonage/test', {})).status, 200);
    const m = sent.at(-1), p = new URL(m.webhook_url).pathname; assert.match(m.webhook_url, /^https:\/\/app\.example\/api\/vonage\/status\/[0-9a-z]+\.[0-9a-f]{24}\.[\w-]{32}$/); assert.equal(m.webhook_version, 'v1');
    const { id } = await DB.one('SELECT id FROM vonage_status'), post = async (path, b) => (await fetch(srv.base + path, { method: 'POST', body: JSON.stringify(b) })).status, now = async () => (await DB.one('SELECT status FROM vonage_status WHERE id = ?', id)).status;
    const ok = { message_uuid: id, status: 'delivered' };
    for (const bad of ['/api/vonage/status', p.slice(0, -1) + (p.endsWith('A') ? 'B' : 'A'), '/api/vonage/status/' + V.statusCode(Date.now() - 8 * 864e5), p.replace('/status/', '/inbound/')]) { const s = await post(bad, ok); assert.ok(s >= 400 && s < 500, bad + ' ' + s); }
    assert.equal(await now(), 'accepted'); assert.equal(await post(p, { status: 'delivered' }), 400);
    assert.equal(await post(p, ok), 200); assert.equal(await now(), 'delivered');
    assert.equal(await post(p, { message_uuid: 'another-message', status: 'rejected' }), 401, 'one code, one message'); assert.equal(await DB.one("SELECT id FROM vonage_status WHERE id = 'another-message'"), undefined);
    assert.match(JSON.stringify((await A('/admin/vonage')).body.pills), /Last text: delivered/);
  } finally { for (const [k, v] of [['PUBLIC_URL', was.u], ['VONAGE_SIGNATURE_SECRET', was.s]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
