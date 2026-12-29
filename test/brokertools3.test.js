// BTOOL-01 part 3: orders by text and Telegram, the automatic journal and verified results.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';
import { F, fake, snapKeys, linkFor } from './snapfake.js';

const DAY = 864e5, tg = [], TOKEN = '123456:TESTtoken_TESTtoken_TESTtoken00'; let srv, A, M, admin, member, acct, DB, C, T3, TM, J, V, MT;
const bot = http.createServer(async (req, res) => { let raw = ''; for await (const c of req) raw += c; const m = req.url.split('/').pop(); tg.push([m, raw ? JSON.parse(raw) : {}]); res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, result: m === 'getMe' ? { username: 'TestBot' } : true })); });
const on = (id, v = true) => A('/admin/broker-tools/' + id, { on: v }, 'PUT');
const full = () => DB.one('SELECT * FROM users WHERE id = ?', member.id);
before(async () => {
  await new Promise(r => bot.listen(0, '127.0.0.1', r)); process.env.TELEGRAM_API_URL = 'http://127.0.0.1:' + bot.address().port; process.env.SNAPTRADE_API_URL = 'http://127.0.0.1:' + fake.address().port; snapKeys();
  srv = await serve(); A = srv.client(); M = srv.client(); admin = await A.signup('owner@test.com'); member = await M.signup('m@test.com');
  DB = await import('../src/core/db.js'); C = await import('../src/core/crypto.js'); MT = await import('../src/messaging/member-text.js'); TM = await import('../src/messaging/telegram-members.js'); T3 = await import('../src/messaging/telegram.js'); J = await import('../src/wealth/autojournal.js'); V = await import('../src/trading/verified.js');
  const { siteSet } = await import('../src/admin/site.js');
  await siteSet('legalGates', { snapTrade: { on: true }, liveByText: { on: true } });
  await DB.run("UPDATE users SET plan = 'pro', plan_status = 'active', pin_hash = ? WHERE id = ?", await C.hashSecret('4321'), member.id);
  acct = await linkFor(M, async () => (await DB.one('SELECT uid FROM snap_users WHERE user_id = ?', member.id)).uid);
});
after(() => { srv.close(); fake.close(); bot.close(); });

test('every switch starts off, and members get nothing', async () => {
  for (const p of ['/auto-journal', '/verified', '/telegram']) assert.equal((await M(p)).body.available, false, p);
  assert.equal((await M('/auto-journal', { on: true }, 'PUT')).status, 403); assert.equal((await M('/verified', { on: true, agreed: true }, 'PUT')).status, 403); assert.equal((await M('/telegram/link', {})).status, 403);
  assert.equal((await fetch(srv.base + '/webhooks/telegram', { method: 'POST', body: '{}' })).status, 401);
});

test('a text order is a review first; only CONFIRM with the PIN sends it, once', async () => {
  const say = async t => MT.smsReply(await full(), t, { via: 'text' });
  await on('textTrade'); const before = F.placed;
  assert.match(await say('BUY 2 AAPL WEBULL 4321'), /Review, nothing is sent yet[\s\S]*BUY 2 AAPL at Webull[\s\S]*real money[\s\S]*CONFIRM/); assert.equal(F.placed, before);
  assert.match(await say('CONFIRM 9999'), /needs your PIN/); assert.match(await say('CONFIRM'), /needs your PIN/); assert.equal(F.placed, before);
  assert.match(await MT.smsReply(await full(), 'CONFIRM 4321', { via: 'telegram' }), /not|no order/i, 'only from the place it was asked'); assert.equal(F.placed, before);
  assert.match(await say('CONFIRM 4321'), /Sent: BUY 2 AAPL/); assert.equal(F.placed, before + 1);
  assert.match(await say('CONFIRM 4321'), /no order waiting/); assert.equal(F.placed, before + 1);
  assert.match(await say('BUY 2 AAPL FIDELITY 4321'), /not one of your linked accounts/); assert.match(await say('DCA $50 AAPL WEEKLY WEBULL 4321'), /not possible/); assert.match(await say('BAL WEBULL'), /Webull …1234: equity \$5,000/);
  assert.equal(F.placed, before + 1);
  await say('BUY 1 AAPL WEBULL'); assert.match(await MT.smsReply(await full(), 'CONFIRM 4321', { via: 'text', liveAllowed: false }), /practice account/); assert.equal(F.placed, before + 1, 'the owner\'s lock still holds');
  await DB.run("UPDATE user_settings SET v = json_set(v, '$.exp', 1) WHERE k = 'textOrder'"); assert.match(await say('CONFIRM 4321'), /no order waiting/);
  await say('BUY 1 AAPL WEBULL'); await on('textTrade', false); assert.match(await say('CONFIRM 4321'), /no order waiting/); assert.equal(F.placed, before + 1);
});

test('Telegram: a one-time link, the signed address, and PIN messages are deleted', async () => {
  delete process.env.TELEGRAM_BOT_TOKEN; assert.equal((await on('telegramTrade')).status, 409); process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  tg.length = 0; assert.equal((await on('telegramTrade')).status, 200); const hook = tg.find(x => x[0] === 'setWebhook')[1]; assert.match(hook.url, /\/webhooks\/telegram$/); assert.ok(!hook.secret_token.includes(TOKEN));
  const post = (u, s = hook.secret_token) => fetch(srv.base + '/webhooks/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': s }, body: JSON.stringify(u) });
  assert.equal((await post({}, 'wrong')).status, 401); assert.equal((await post({})).status, 200);
  let n = 0; const msg = (text, id = 777, more = {}) => ({ update_id: ++n, message: { message_id: n, text, chat: { id, type: 'private', first_name: 'M', ...more }, from: { is_bot: false } } });
  assert.equal(await TM.onUpdate(msg('BAL')), 'stranger'); assert.equal(await TM.onUpdate(msg('BAL', 777, { type: 'group' })), 'ignored');
  const l = (await M('/telegram/link', {})).body, code = new URL(l.url).searchParams.get('start');
  assert.equal(await TM.onUpdate(msg('/start ' + code)), 'linked'); assert.equal(await TM.onUpdate(msg('/start ' + code, 888)), 'ignored', 'the code works once'); assert.equal((await M('/telegram')).body.linked, true);
  tg.length = 0; const u = msg('BUY 1 AAPL WEBULL'), placed = F.placed; assert.equal(await TM.onUpdate(u), 'answered'); assert.match(tg.at(-1)[1].text, /Review, nothing is sent yet/); assert.equal(await TM.onUpdate(u), 'seen');
  tg.length = 0; await TM.onUpdate(msg('CONFIRM 4321')); assert.equal(tg[0][0], 'deleteMessage'); assert.match(tg.at(-1)[1].text, /Sent: BUY 1 AAPL/); assert.equal(F.placed, placed + 1);
  assert.equal(await TM.onUpdate(msg('BAL', 888)), 'stranger'); assert.equal((await M('/telegram/link', undefined, 'DELETE')).body.linked, false); assert.equal(await TM.onUpdate(msg('BAL')), 'stranger');
  tg.length = 0; await on('telegramTrade', false); assert.equal(tg[0][0], 'deleteWebhook'); assert.equal((await post({})).status, 401);
});

const day = (t, n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t - n * DAY), tx = (type, date, symbol, units, price, amount = 0) => ({ type, date, description: '', instrument: symbol && { kind: 'stock', symbol }, amount: String(amount), price: price && String(price), units: String(units) });
test('the journal reads each trade once and reviews the week without amounts for the AI', async () => {
  await on('journal'); const t = Date.parse('2026-12-20T23:30:00Z'); // a Sunday, 6:30 PM in New York
  F.tx = [tx('CONTRIBUTION', day(t, 9), null, 0, null, 500), tx('SELL', day(t, 3), 'AAPL', -5, 110), tx('BUY', day(t, 5), 'AAPL', 3, 100), tx('BUY', day(t, 5), 'AAPL', 3, 100), tx('BUY_TO_OPEN', day(t, 5), 'AAPL', 1, 2)];
  const r = (await M('/auto-journal', { on: true }, 'PUT')).body; assert.equal(r.on, true); assert.equal(r.first.added, 3, 'two equal buys on one day are two trades'); assert.equal((await M('/auto-journal/sync', {})).body.added, 0);
  const jr = (await M('/insights/journal?account=' + encodeURIComponent(acct))).body.trips; assert.equal(jr.reduce((s, x) => s + x.qty, 0), 5); assert.ok(jr.every(x => x.pnl > 0));
  let asked; const said = []; await J.runJournal(t, { notify: async (id, m) => said.push([id, m]), ai: async q => { asked = q.user; return { review: 'You closed two trades this week. That is too few to tell much.' }; } });
  assert.equal(said.length, 1); assert.match(said[0][1], /2 closed trades, 2 gained and 0 lost, \$50/); assert.ok(!/\$|50|Webull|AAPL/.test(asked), asked);
  await J.runJournal(t + 36e5, { notify: async () => said.push(1), ai: null }); assert.equal(said.length, 1, 'once a week'); assert.equal((await M('/auto-journal')).body.review.by, 'ai');
  assert.equal((await A('/auto-journal')).body.on, false);
});

test('deposits are never a gain, and the record needs enough days', () => {
  const R = (day, equity, flow = 0, account = 'a') => ({ account, day, equity, flow });
  assert.equal(V.record([R('2026-01-01', 1000), R('2026-01-02', 2010, 1000)]).m1.ret, 1);
  assert.equal(V.record([R('2026-01-01', 1000), R('2026-01-02', 500, -500)]).m1.ret, 0);
  const x = V.record([R('2026-01-01', 1000), R('2026-01-02', 2000)]); assert.deepEqual([x.m1.ret, x.skipped], [0, 1], 'a jump nobody labelled is left out');
  assert.equal(V.record([R('2026-01-01', 1000), R('2026-01-02', 900), R('2026-01-02', 5000, 0, 'b'), R('2026-01-03', 900), R('2026-01-03', 5000, 0, 'b')]).m1.ret, -10, 'a new account adds no gain');
  assert.equal(V.record([R('2026-01-01', 1000), R('2026-01-02', 800), R('2026-01-05', 880)]).m1.drop, -20);
  assert.deepEqual(V.flowsOf([{ type: 'EXTERNAL_ASSET_TRANSFER_IN', day: 'd', amount: 0, price: 10, qty: 5 }, { type: 'BUY', day: 'd', amount: -50 }, { type: 'WITHDRAWAL', day: 'd', amount: -20 }]), { d: 30 });
});

test('verified results: joined on purpose, real accounts only, late deposits corrected, gone at once', async () => {
  await on('leaderboard'); assert.equal((await M('/verified', { on: true }, 'PUT')).status, 400); assert.equal((await A('/verified', { on: true, agreed: true }, 'PUT')).status, 409, 'nothing linked');
  assert.equal((await M('/verified', { on: true, agreed: true }, 'PUT')).body.me.on, true);
  const t = Date.now(); let eq = 1000; F.tx = [];
  for (let i = 40; i >= 0; i--) { const at = t - i * DAY; if (i === 20) eq += 300; else eq *= 1.001; await V.saveDay(member.id, at, { read: async () => ({ equity: eq, currency: 'USD' }) }); if (i === 15) F.tx = [tx('CONTRIBUTION', day(t, 20), null, 0, null, 300)]; }
  const b = await V.board('m3', t); assert.equal(b.length, 1); assert.ok(b[0].ret > 2 && b[0].ret < 5, String(b[0].ret)); assert.equal(b[0].days, 38, 'three days late');
  const seen = (await M('/verified?period=y1')).body; assert.equal(seen.list.length, 1); assert.deepEqual(Object.keys(seen.list[0]).sort(), ['days', 'drop', 'name', 'ret', 'skipped']);
  assert.equal((await M('/verified', { on: false }, 'PUT')).body.list.length, 0); assert.equal((await DB.one('SELECT COUNT(*) n FROM verified_days')).n, 41);
  const bad = await V.saveDay(member.id, t + DAY, { read: async () => ({ equity: eq, currency: 'USD' }), list: async () => { throw new Error('down'); } }); assert.equal(bad, 0, 'no money list, no row');
});
