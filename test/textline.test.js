// The members' text line (TEXT-01, src/messaging/textline.js): stock commands by text to the Telnyx
// number SMS_FROM_NUMBER. Provider = a local fake of the Telnyx API; webhooks are Telnyx-shaped and
// signed with a throwaway Ed25519 key. No real provider, number or key is used, and no text is sent.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const logs = [];
for (const k of ['log', 'info', 'warn', 'error']) { const o = console[k].bind(console); console[k] = (...a) => { logs.push(a.map(String).join(' ')); o(...a); }; }

const sent = [];
const telnyx = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    const body = b ? JSON.parse(b) : undefined, path = new URL(req.url, 'http://x').pathname;
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer KEY_line') { res.statusCode = 401; return res.end('{"errors":[{"code":"10009"}]}'); }
    if (path === '/messages') { sent.push(body); return res.end(JSON.stringify({ data: { id: `msg-${sent.length}`, to: [{ phone_number: body.to, status: 'queued' }] } })); }
    res.statusCode = 404; res.end('{}');
  });
});
await new Promise(r => telnyx.listen(0, '127.0.0.1', r));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64');
const LINE = '+18455550999', MEMBER = '+15551110001', STRANGER_NO = '+15551110002', DRAWER = '+18455550123';
Object.assign(process.env, { TELNYX_API_KEY: 'KEY_line', TELNYX_PUBLIC_KEY: PUB, TELNYX_API_URL: `http://127.0.0.1:${telnyx.address().port}`, TELNYX_MESSAGING_PROFILE_ID: 'mp-1', SMS_FROM_NUMBER: '(845) 555-0999' });
for (const k of ['COMMS_PROVIDER', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM']) delete process.env[k];

const { app } = await import('../server.js');
const { one, all, run } = await import('../src/core/db.js');
const core = await import('../src/sms-voice/core.js');
const TL = await import('../src/messaging/textline.js');
const N = await import('../src/messaging/notify.js');
const { siteSet } = await import('../src/admin/site.js');

let server, base;
const client = () => {
  let cookie = '';
  return async (path, body, method) => {
    const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
};
const owner = client(), member = client();
let memberId;
before(async () => {
  await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); });
  for (const [c, e] of [[owner, 'owner@example.com'], [member, 'line-member@example.com']]) assert.equal((await c('/auth/register', { email: e, password: 'Str0ngPassword1', agree: true })).status, 200);
  memberId = (await one('SELECT id FROM users WHERE email = ?', 'line-member@example.com')).id;
  await run('UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?', MEMBER, memberId);
  await core.assignNumber({ number: DRAWER, userId: memberId });
});
after(() => { server.close(); telnyx.close(); });

const sig = (body, ts = Math.floor(Date.now() / 1000)) => ({ 'telnyx-signature-ed25519': crypto.sign(null, Buffer.from(`${ts}|${body}`), privateKey).toString('base64'), 'telnyx-timestamp': String(ts) });
async function text(from, body, to = LINE) {
  const ev = { data: { event_type: 'message.received', id: crypto.randomUUID(), occurred_at: new Date().toISOString(), record_type: 'event', payload: { id: crypto.randomUUID(), direction: 'inbound', type: 'SMS', from: { phone_number: from }, to: [{ phone_number: to, status: 'webhook_delivered' }], text: body, media: [] } } };
  const b = JSON.stringify(ev), since = sent.length;
  const r = await fetch(`${base}/api/comms/webhooks/sms`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...sig(b) }, body: b });
  assert.equal(r.status, 200);
  await new Promise(res => setTimeout(res, 30)); await core.settled();
  return sent.slice(since);
}

test('off by default: a text to the line gets no reply and nothing is sent', async () => {
  assert.equal(TL.lineNumber(), LINE, 'SMS_FROM_NUMBER is read in any common format');
  assert.equal(TL.lineOn(), false);
  assert.deepEqual(await text(MEMBER, 'AAPL'), []);
  assert.deepEqual(await N.sendSms(MEMBER, 'code 123'), { simulated: true }, 'site texts stay simulated while the line is off');
});

test('admin: only an admin turns the line on; the Telnyx card shows it', async () => {
  assert.ok([401, 403].includes((await member('/admin/sms-voice/line', { enabled: true }, 'PUT')).status));
  assert.equal((await owner('/admin/sms-voice/line', { enabled: 'yes' }, 'PUT')).status, 400);
  const on = await owner('/admin/sms-voice/line', { enabled: true }, 'PUT');
  assert.equal(on.status, 200, JSON.stringify(on.body)); assert.equal(on.body.on, true); assert.equal(on.body.liveByText, false);
  const card = await owner('/admin/sms-voice');
  assert.equal(card.body.line.number, LINE); assert.equal(card.body.line.on, true);
  assert.ok(await one("SELECT 1 FROM audit_log WHERE event = 'text_line_settings'"));
  assert.equal((await member('/config')).body.textLine, null, 'hidden until the carriers approved the number'); assert.doesNotMatch((await member('/command/help')).body.help, /STOP/);
  assert.equal((await owner('/admin/sms-voice/line', {}, 'PUT')).status, 400); const ok = (await owner('/admin/sms-voice/line', { carrierOk: true }, 'PUT')).body; assert.deepEqual([ok.enabled, ok.carrierOk, ok.on], [true, true, true], 'the switch itself stays');
  const cfg = await member('/config'); assert.equal(cfg.body.textLine, LINE); assert.equal(cfg.body.textLineLive, false);
  assert.match((await member('/command/help')).body.help, /practice account[\s\S]*Info only, not advice[\s\S]*STOP/);
});

test('a stranger gets one pointer to Settings → Phone, at most 3 an hour', async () => {
  const r = await text(STRANGER_NO, 'AAPL');
  assert.equal(r.length, 1); assert.equal(r[0].from, LINE); assert.equal(r[0].to, STRANGER_NO); assert.equal(r[0].text, TL.STRANGER);
  await text(STRANGER_NO, 'hi'); await text(STRANGER_NO, 'hi');
  assert.deepEqual(await text(STRANGER_NO, 'hi'), [], 'the 4th in an hour gets no reply');
});

test('a member: HELP is free and says practice orders and STOP; commands answer from the line', async () => {
  const help = await text(MEMBER, 'HELP');
  assert.equal(help.length, 1); assert.equal(help[0].from, LINE); assert.equal(help[0].to, MEMBER);
  assert.match(help[0].text, /orders by text use your practice account/); assert.match(help[0].text, /Info only, not advice/); assert.match(help[0].text, /Reply STOP/);
  assert.doesNotMatch(help[0].text, /add LIVE/);
  const w = await text(MEMBER, 'WATCH AAPL');
  assert.equal(w.length, 1); assert.match(w[0].text, /Added AAPL/);
  assert.ok(await one("SELECT 1 FROM audit_log WHERE user_id = ? AND event = 'sms_command'", memberId));
});

test('paper only: an order for a real account by text is refused unless the owner turned on the legal gate', async () => {
  const r = await text(MEMBER, 'BUY 5 AAPL LIVE 1234');
  assert.equal(r.length, 1); assert.match(r[0].text, /practice account/);
  const s = await text(MEMBER, 'BUY $100 AAPL SCHWAB 1234'); assert.match(s[0].text, /practice account/);
  const d = await text(MEMBER, 'DCA $50 SPY WEEKLY LIVE 1234'); assert.match(d[0].text, /practice account|Brightolio Pro/);
  assert.equal((await one("SELECT COUNT(*) n FROM orders WHERE user_id = ?", memberId).catch(() => ({ n: 0 }))).n, 0, 'no order was placed');
  await siteSet('legalGates', { liveByText: { on: true, at: Date.now(), by: 'test' } });
  const g = await text(MEMBER, 'BUY 5 AAPL LIVE 1234');
  assert.match(g[0].text, /needs your PIN/, 'with the gate on, the order goes on to the usual PIN check (no PIN is set)');
  assert.match((await text(MEMBER, 'HELP'))[0].text, /add LIVE/);
  await siteSet('legalGates', {});
});

test('STOP silences the line and the site texts; START turns them back on; only a hash is kept', async () => {
  const stop = await text(MEMBER, 'stop');
  assert.equal(stop.length, 1); assert.equal(stop[0].text, TL.STOPPED);
  assert.deepEqual(await text(MEMBER, 'LIST'), [], 'no reply after STOP');
  assert.deepEqual(await N.sendSms(MEMBER, 'Brightolio code: 111111'), { skipped: true, optedOut: true });
  const dump = JSON.stringify(await all('SELECT * FROM sms_line_optout'));
  assert.ok(!dump.includes('5551110001'), 'the opt-out list holds no phone number');
  const start = await text(MEMBER, 'START');
  assert.equal(start[0].text, TL.STARTED);
  assert.equal((await text(MEMBER, 'LIST')).length, 1);
});

test('without Twilio, site texts (codes, alerts) go out from the line', async () => {
  const before = sent.length, r = await N.sendSms('(555) 111-0001', 'Brightolio code: 222222');
  assert.equal(r.via, 'text_line'); assert.equal(sent.length, before + 1);
  assert.equal(sent.at(-1).from, LINE); assert.equal(sent.at(-1).to, MEMBER); assert.equal(sent.at(-1).messaging_profile_id, 'mp-1');
});

test('other numbers are untouched: a text to a user\'s drawer number still goes to the drawer', async () => {
  const r = await text(STRANGER_NO, 'Hello drawer', DRAWER);
  assert.deepEqual(r, [], 'no auto-reply from the line');
  assert.ok(await one("SELECT 1 FROM sms_messages WHERE user_id = ? AND direction = 'in' AND our_number = ?", memberId, DRAWER));
});

test('the owner\'s drawer keeps the number (COMMS-FROM): non-members reach the drawer, members get the line', async () => {
  const ownerId = (await one('SELECT id FROM users WHERE email = ?', 'owner@example.com')).id;
  await core.assignNumber({ number: LINE, userId: ownerId });
  try {
    assert.deepEqual(await text(STRANGER_NO, 'Hello drawer', LINE), [], 'no pointer from the line');
    assert.ok(await one("SELECT 1 FROM sms_messages WHERE user_id = ? AND direction = 'in' AND our_number = ?", ownerId, LINE), 'in the owner\'s drawer');
    const help = await text(MEMBER, 'HELP', LINE);
    assert.equal(help.length, 1); assert.match(help[0].text, /Info only, not advice/);
    assert.equal(await one("SELECT COUNT(*) AS n FROM sms_messages WHERE user_id = ? AND our_number = ? AND direction = 'in'", ownerId, LINE).then(r => r.n), 1, 'a member\'s command is not copied into the drawer');
  } finally { await core.removeNumber(LINE); }
});

test('turned off again, the line stops answering', async () => {
  assert.equal((await owner('/admin/sms-voice/line', { enabled: false }, 'PUT')).body.on, false);
  assert.deepEqual(await text(MEMBER, 'AAPL'), []);
});

test('privacy: nothing logged holds a full phone number or a message', () => {
  const out = logs.filter(l => l.includes('"src":"comms"')).join('\n');
  for (const bad of [MEMBER, STRANGER_NO, '5551110001', '5551110002', 'WATCH AAPL', 'Hello drawer']) assert.ok(!out.includes(bad), `a log line contains ${bad}`);
});

// FIX-TEXT01: Admin → Calls, texts & email names what still keeps the line off.
test('the line says which key or switch is missing', async () => {
  const TL = await import('../src/messaging/textline.js');
  const keep = { a: process.env.TELNYX_API_KEY, p: process.env.TELNYX_PUBLIC_KEY, n: process.env.SMS_FROM_NUMBER };
  try {
    delete process.env.TELNYX_PUBLIC_KEY; process.env.TELNYX_API_KEY = 'KEYtest'; process.env.SMS_FROM_NUMBER = '+18455550100';
    assert.ok(TL.missing().includes('TELNYX_PUBLIC_KEY'));
    assert.ok(!TL.missing().includes('SMS_FROM_NUMBER'));
    assert.equal(TL.status().on, false);
  } finally {
    for (const [k, v] of [['TELNYX_API_KEY', keep.a], ['TELNYX_PUBLIC_KEY', keep.p], ['SMS_FROM_NUMBER', keep.n]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('FIX-TEXT02: the Admin test text goes only to the admin\'s verified phone and reports Telnyx\'s delivery result', async () => {
  const TL = await import('../src/messaging/textline.js');
  const id = Number((await run("INSERT INTO users (email, pass_hash, created_at) VALUES ('linetest@example.com', 'x', ?)", Date.now())).lastInsertRowid);
  const fake = (result, errors = [], fail = null) => ({ sends: [], async sendSms(m) { if (fail) throw fail; this.sends.push(m); return { messageId: 'msg-12345678', status: 'queued' }; }, async messageStatus() { return { status: result, errors }; } });
  const opts = a => ({ a, wait: async () => {}, tries: 2 });
  // No verified phone: nothing is sent.
  let a = fake('delivered'); let r = await TL.testText({ id }, opts(a));
  assert.equal(r.step, 'phone'); assert.equal(a.sends.length, 0);
  await run('UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?', '+15557770001', id);
  // Delivered: sent from the line to that phone.
  a = fake('delivered'); r = await TL.testText({ id }, opts(a));
  assert.equal(r.ok, true); assert.deepEqual([a.sends[0].from, a.sends[0].to], ['+18455550999', '+15557770001']);
  // The carrier blocks an unregistered 10DLC number: the code, Telnyx's words and what to do.
  a = fake('delivery_failed', [{ code: '40010', title: 'Not 10DLC registered', detail: 'Number not registered with a campaign' }]); r = await TL.testText({ id }, opts(a));
  assert.equal(r.ok, false); assert.equal(r.code, '40010'); assert.match(r.text, /40010/); assert.match(r.hint, /10DLC/);
  // Telnyx refuses the send itself.
  a = fake('delivered', [], Object.assign(new Error('refused'), { code: '10009', detail: 'Authentication failed' })); r = await TL.testText({ id }, opts(a));
  assert.equal(r.step, 'send'); assert.match(r.text, /Authentication failed/);
});
