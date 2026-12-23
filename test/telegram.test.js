// TG-01: Telegram updates against a fake Bot API. Off by default, admins only, one-time codes, no token anywhere.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { serve } from './client.js';

const TOKEN = '123456:TESTtoken_TESTtoken_TESTtoken00', sent = []; let updates = [], refuse = null, srv, api, A, M, admin, member, T, W, DB, logs = [];
const fake = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks), method = req.url.split('/').pop(), send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.url.startsWith('/v2/stocks/bars')) return send(200, { bars: { AAPL: [1, 3, 2].map(c => ({ t: '2026-12-01T05:00:00Z', c })) } });
  if (!req.url.startsWith(`/bot${TOKEN}/`)) return send(401, { ok: false });
  if (refuse?.[method]) return send(refuse[method].status, { ok: false, description: refuse[method].description, parameters: refuse[method].parameters });
  if (method === 'getMe') return send(200, { ok: true, result: { username: 'TestBot' } });
  if (method === 'getUpdates') { const b = JSON.parse(raw); updates = updates.filter(u => !b.offset || u.update_id >= b.offset); return send(200, { ok: true, result: updates.slice(0, b.limit) }); }
  sent.push({ method, type: req.headers['content-type'], raw, body: method === 'sendMessage' ? JSON.parse(raw) : raw.toString('latin1') }); send(200, { ok: true, result: {} });
});
const start = (code, over = {}) => updates.push({ update_id: updates.length + 1 + sent.length * 100, message: { text: '/start ' + code, chat: { id: 777, type: 'private', first_name: 'Test', ...over }, from: { is_bot: false } } });
const codeOf = r => new URL(r.body.url).searchParams.get('start');
before(async () => {
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); process.env.TELEGRAM_API_URL = 'http://127.0.0.1:' + fake.address().port;
  srv = await serve(); A = srv.client(); M = srv.client(); admin = await A.signup('owner@test.com'); member = await M.signup('m@test.com');
  T = await import('../src/messaging/telegram.js'); W = await import('../src/messaging/webpush.js'); DB = await import('../src/core/db.js');
  for (const k of ['log', 'warn', 'error']) { const o = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); o(...a); }; }
});
after(() => { srv.close(); fake.close(); });
const push = async (id, m) => { await W.pushToUser(id, m); await T.idle(); };

test('members cannot reach it; without a token it says what is missing', async () => {
  assert.equal(admin.role, 'admin');
  for (const [p, b, m] of [['', undefined], ['/link', {}], ['/test', {}], ['', { on: true }, 'PUT'], ['/link', undefined, 'DELETE']]) assert.equal((await M('/admin/telegram' + p, b, m)).status, 403);
  const c = (await A('/admin/telegram')).body; assert.deepEqual([c.on, c.has, c.linked], [false, false, false]); assert.equal((await A('/admin/telegram/link', {})).status, 409);
  const K = await import('../src/core/key-format.js'); assert.equal(K.checkFormat('TELEGRAM_BOT_TOKEN', 'hello').ok, false); assert.equal(K.checkFormat('TELEGRAM_BOT_TOKEN', TOKEN).ok, true);
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
});

test('linking needs the right, fresh code in a private chat, once', async () => {
  const first = await A('/admin/telegram/link', {}); assert.match(first.body.url, /^https:\/\/t\.me\/TestBot\?start=[\w-]{24}$/);
  start('wrong-code-wrong-code-00'); start(codeOf(first), { type: 'group' }); assert.equal((await A('/admin/telegram/check', {})).body.linked, false); assert.equal(updates.length, 0, 'read messages are confirmed');
  const late = await A('/admin/telegram/link', {}); start(codeOf(first)); assert.equal((await A('/admin/telegram/check', {})).body.linked, false, 'a newer link replaces the old one');
  await DB.run("UPDATE user_settings SET v = json_set(v, '$.pending.exp', 1) WHERE k = 'telegram'"); start(codeOf(late)); assert.equal((await A('/admin/telegram/check', {})).body.linked, false, 'expired');
  const ok = await A('/admin/telegram/link', {}); start(codeOf(ok)); const c = (await A('/admin/telegram/check', {})).body; assert.equal(c.linked, true); assert.ok(!JSON.stringify(c).includes('777'), 'the chat id stays on the server');
  start(codeOf(ok), { id: 999 }); await A('/admin/telegram/check', {}); await A('/admin/telegram', { on: true }, 'PUT'); sent.length = 0; await push(admin.id, { body: 'Hello' }); assert.equal(sent[0].body.chat_id, 777, 'a used code links nobody else'); await A('/admin/telegram', { on: false }, 'PUT');
});

test('the test message is a real picture; nothing else is sent while off', async () => {
  sent.length = 0; await push(admin.id, { body: 'Off' }); assert.equal(sent.length, 0);
  assert.equal((await A('/admin/telegram/test', {})).status, 200); assert.equal(sent[0].method, 'sendPhoto'); assert.match(sent[0].type, /^multipart\/form-data/);
  const at = sent[0].raw.indexOf(Buffer.from([137, 80, 78, 71])); assert.ok(at > 0); assert.equal(sent[0].raw.readUInt32BE(at + 16), 800);
});

test('updates reach the linked admin only, with a chart for a price alert', async () => {
  await A('/admin/telegram', { on: true }, 'PUT'); sent.length = 0;
  await push(member.id, { body: 'For a member' }); assert.equal(sent.length, 0);
  await push(admin.id, { title: 'Scheduled trade', body: 'Bought 1 SPY <b>', url: '/app#/schedule', kind: 'orders' }); assert.equal(sent[0].method, 'sendMessage'); assert.match(sent[0].body.text, /^Scheduled trade\nBought 1 SPY <b>\nhttps?:\/\/.*#\/schedule$/); assert.equal(sent[0].body.parse_mode, undefined);
  sent.length = 0; await push(admin.id, { body: 'Alert: AAPL is above 200', kind: 'alerts' }); assert.equal(sent[0].method, 'sendMessage', 'no market data: no picture, never made-up prices');
  Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: process.env.TELEGRAM_API_URL });
  sent.length = 0; await push(admin.id, { body: 'Alert: AAPL is above 200', kind: 'alerts' }); assert.equal(sent[0].method, 'sendPhoto'); assert.match(sent[0].body, /AAPL is above 200/);
  sent.length = 0; await T.telegramAdmins('A payment was disputed', 'dp_1'); await T.idle(); assert.equal(sent.length, 1);
  sent.length = 0; await DB.run("UPDATE users SET role = 'user' WHERE id = ?", admin.id); await push(admin.id, { body: 'x' }); assert.equal(sent.length, 0, 'a former admin'); await DB.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
});

test('refusals are explained, a blocked chat stops, and the token is never shown or logged', async () => {
  refuse = { sendMessage: { status: 429, parameters: { retry_after: 60 } }, getUpdates: { status: 409, description: "can't use getUpdates method while webhook is active" } };
  await push(admin.id, { body: 'busy' }); assert.match((await A('/admin/telegram/check', {})).body.error, /Another service/);
  refuse = { sendMessage: { status: 403 } }; await push(admin.id, { body: 'blocked' }); refuse = null; sent.length = 0; await push(admin.id, { body: 'after' }); assert.equal(sent.length, 0);
  await A('/admin/telegram/test', {}); await push(admin.id, { body: 'back' }); assert.equal(sent.length, 2, 'a working test unblocks it');
  const url = process.env.TELEGRAM_API_URL; process.env.TELEGRAM_API_URL = 'http://127.0.0.1:1'; const down = await A('/admin/telegram/test', {}); assert.equal(down.status, 502); process.env.TELEGRAM_API_URL = url;
  const c = (await A('/admin/telegram/link', undefined, 'DELETE')).body; assert.equal(c.linked, false); sent.length = 0; await push(admin.id, { body: 'gone' }); assert.equal(sent.length, 0);
  for (const s of [...logs, JSON.stringify(down.body), JSON.stringify(c), JSON.stringify(await DB.all('SELECT * FROM audit_log'))]) assert.ok(!s.includes(TOKEN) && !s.includes('TESTtoken'));
});

test('the chart is a valid PNG', async () => {
  const { linePng } = await import('../src/messaging/png-chart.js'); assert.equal(linePng([1]), null); const p = linePng([3, 1, 2], { width: 100, height: 60 }); let o = 8, idat;
  while (o < p.length) { const n = p.readUInt32BE(o), type = p.toString('latin1', o + 4, o + 8); assert.equal(zlib.crc32(p.subarray(o + 4, o + 8 + n)), p.readUInt32BE(o + 8 + n)); if (type === 'IDAT') idat = p.subarray(o + 8, o + 8 + n); o += 12 + n; }
  assert.equal(zlib.inflateSync(idat).length, 101 * 60); assert.ok(linePng([5, 5, 5]));
});
