// ASSIST-03: the guides, payday and tax reminders, one month in plain words, the letter to support, the text start
// and the single next-day message. Nothing here may move money, ask for a code, or text without the member's tick.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startMock } from './mock-alpaca.js';

const mock = await startMock(), sms = [], acts = [];
Object.assign(process.env, { ALPACA_TRADING_URL: mock.url, ALPACA_LIVE_URL: mock.liveUrl, TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM: '+15005550006' });
const { serve } = await import('./client.js');
const C = await import('../src/alpaca/assist-care.js'), G = await import('../public/assist-guides.js'), { TERMS } = await import('../public/assist-core.js');
const { saveSettings, textReply } = await import('../src/alpaca/signup.js'), { saveCred } = await import('../src/alpaca/connections.js');
const { one, all, run } = await import('../src/core/db.js'), { nyAt, nyTime, addDays } = await import('../src/core/time.js');
let srv, m, id, real = globalThis.fetch; const DAY = 864e5, code = f => fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
before(async () => {
  srv = await serve(); await srv.client().signup('ac-first@example.com'); m = srv.client(); await m.signup('ac@example.com'); id = (await one("SELECT id FROM users WHERE email = 'ac@example.com'")).id;
  globalThis.fetch = (u, o) => { u = String(u); const json = b => Promise.resolve(new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } }));
    if (/twilio\.com/.test(u)) { sms.push(String(o?.body)); return json({ sid: 'SM1' }); } return /\/account\/activities/.test(u) ? json(acts) : real(u, o); };
});
after(() => { globalThis.fetch = real; srv.close(); mock.close(); });
const inbox = async t => (await all('SELECT * FROM notifications WHERE user_id = ?', id).catch(() => all('SELECT * FROM inbox WHERE user_id = ?', id))).filter(x => JSON.stringify(x).includes(t)).length;

test('every guide is complete, explains its words and opens only known places', () => {
  const ok = /^(#\/[\w?=&-]+|https:\/\/(app\.alpaca\.markets|alpaca\.markets|www\.schwab\.com|www\.tradestation\.com|www\.theocc\.com)\/\S*)$/;
  for (const g of G.GUIDES) {
    assert.ok(G.GROUPS.includes(g.group) && g.name && g.about && g.time && (g.steps || g.tool), g.id);
    for (const s of g.steps || []) { assert.ok(s.name && s.about, g.id); if (s.open) assert.match(s.open[1], ok); for (const t of s.terms || []) assert.ok(TERMS[t], t); }
  }
  assert.deepEqual(['twofa', 'bank', 'deposit', 'transfer', 'tax', 'statement', 'options', 'crypto', 'support', 'schwab', 'tradestation'].filter(x => !G.guide(x)), []);
  const all = JSON.stringify([G.GUIDES, TERMS]) + code('public/assist-tools.js') + code('public/assist.js');
  assert.doesNotMatch(all, /\bAdmin\b|unknown client|client secret|guaranteed|risk-free|can't lose/i);
  // Two-step sign-in: the page never has a place for a code, a setup key or a recovery code.
  assert.doesNotMatch(all, /one-time-code|name="(code|otp|totp|recovery|password)"/);
  assert.match(JSON.stringify(G.guide('twofa').steps[1].yours), /never sees or enters/);
});

test('paydays: weekly, every two weeks, twice a month and monthly', () => {
  assert.equal(G.taxTime(new Date(2027, 1, 20)), true); assert.equal(G.taxTime(new Date(2026, 11, 23)), false);
  const n = C.nextPayday;
  assert.equal(n('weekly', '2026-12-04', '2026-12-23'), '2026-12-25'); assert.equal(n('biweekly', '2026-12-04', '2026-12-18'), '2027-01-01'); assert.equal(n('biweekly', '2027-01-08', '2026-12-23'), '2027-01-08');
  assert.equal(n('twice', '2026-12-01', '2026-12-15'), '2026-12-31'); assert.equal(n('twice', '2026-12-31', '2026-12-31'), '2027-01-15');
  assert.equal(n('monthly', '2027-01-31', '2027-01-31'), '2027-02-28'); assert.equal(n('monthly', '2026-12-10', '2026-12-10'), '2027-01-10');
  assert.equal(C.nextTaxDay('2026-12-23'), '2027-02-16'); assert.equal(C.nextTaxDay('2027-02-16'), '2028-02-16');
});

test('a payday reminder: sent once, on the day, in the daytime, and moved to the next payday', async () => {
  const put = b => m('/open-assistant/reminders/deposit', b, 'PUT'), today = nyTime().day;
  assert.equal((await put({ amount: 100, repeat: 'weekly', payday: addDays(today, 3) })).status, 404, 'off by default');
  await saveSettings({ assistant: true });
  for (const b of [{ amount: 0, repeat: 'weekly', payday: today }, { amount: 100, repeat: 'hourly', payday: today }, { amount: 100, repeat: 'weekly', payday: '2026-02-31' }, { amount: 100, repeat: 'toString', payday: today }, { amount: 60000, repeat: 'weekly', payday: today }]) assert.equal((await put(b)).status, 400, JSON.stringify(b));
  const r = (await put({ amount: 250, repeat: 'weekly', payday: addDays(today, 3), text: true })).body.reminders.deposit; assert.equal(r.next, addDays(today, 3)); assert.equal(r.text, false, 'texts are off');
  assert.equal(await C.sendReminders(nyAt(addDays(today, 2), 720)), 0); assert.equal(await C.sendReminders(nyAt(addDays(today, 3), 300)), 0, 'not at night');
  const [a, b] = await Promise.all([C.sendReminders(nyAt(addDays(today, 3), 720)), C.sendReminders(nyAt(addDays(today, 3), 720))]); assert.equal(a + b, 1, 'two servers, one message');
  assert.equal((await one('SELECT next_on FROM assist_reminders WHERE user_id = ?', id)).next_on, addDays(today, 10)); assert.equal(await inbox('250.00'), 1); assert.equal(sms.length, 0);
  assert.equal(await C.sendReminders(nyAt(addDays(today, 15), 720)), 0, 'days late: skipped'); assert.equal((await one('SELECT next_on FROM assist_reminders WHERE user_id = ?', id)).next_on, addDays(today, 17));
  assert.deepEqual((await m('/open-assistant/reminders/deposit', undefined, 'DELETE')).body.reminders, {});
  assert.equal((await m('/open-assistant/reminders/other', {}, 'PUT')).status, 404);
});

test('stopped partway: one message the next day, a text only with the tick, a verified phone and the switch', async () => {
  const noon = nyAt(addDays(nyTime().day, 1), 720), set = (x, v) => run(`UPDATE open_flow SET ${x} = ? WHERE user_id = ?`, v, id);
  await m('/open-assistant/step', { step: 'start' }); await m('/open-assistant/step', { step: 'details' }); await set('updated_at', noon - DAY);
  assert.equal((await m('/open-assistant/text-ok', { on: true })).body.on, false, 'texts are off');
  assert.equal(await C.rescue(noon - 23 * 3600e3), 0, 'not the same day'); assert.equal(await C.rescue(noon), 1); assert.equal(await C.rescue(noon + 1000), 0, 'never twice'); assert.equal(await inbox('answer a few questions'), 1); assert.equal(sms.length, 0);
  await saveSettings({ assistText: true }); await run("UPDATE users SET phone = '+14155550100', phone_verified = 1 WHERE id = ?", id);
  await set('rescued_at', null); assert.equal(await C.rescue(noon), 1); assert.equal(sms.length, 0, 'no tick, no text');
  assert.equal((await m('/open-assistant/text-ok', { on: true })).body.on, true); await set('updated_at', noon - DAY); await set('rescued_at', null); assert.equal(await C.rescue(noon), 1);
  assert.equal(sms.length, 1); assert.match(decodeURIComponent(sms[0].replace(/\+/g, ' ')), /#\/open-account.*STOP/);
  await run('INSERT INTO sms_line_optout (phone_key, at) VALUES (?,?)', (await import('../src/messaging/textline.js')).phoneKey('+14155550100'), 1); await set('rescued_at', null); assert.equal(await C.rescue(noon), 1); assert.equal(sms.length, 1, 'after STOP: inbox only');
  for (const done of ['{"submitted":1}', '{"start":1,"linked":1}', '{}']) { await set('rescued_at', null); await set('done', done); assert.equal(await C.rescue(noon), 0, done); }
  await set('done', '{"start":1}'); assert.equal(await C.rescue(noon + 5 * DAY), 0, 'too late to help');
});

test('one month in plain words, from the linked account', async () => {
  const month = nyTime().day.slice(0, 7), prev = addDays(month + '-01', -1);
  assert.deepEqual((await m('/open-assistant/month?m=' + month)).body, { linked: false }); for (const q of ['2026-13', '2999-01', '']) assert.equal((await m('/open-assistant/month?m=' + q)).status, 400);
  await saveCred(id, 'alpaca_oauth', { token: 'oauth-token-123', live: true, last4: '1950', at: 1 });
  acts.push({ id: '1', activity_type: 'DIV', date: month + '-01', net_amount: '12.40' }, { id: '2', activity_type: 'DIVNRA', date: month + '-01', net_amount: '-1.86' }, { id: '3', activity_type: 'FEE', date: month + '-01', net_amount: '-0.25' }, { id: '4', activity_type: 'DIV', date: prev, net_amount: '99' }, { id: '5', activity_type: 'DIV', date: month + '-01', net_amount: '7', status: 'canceled' });
  const r = (await m('/open-assistant/month?m=' + month)).body; assert.equal(r.dividends, 12.4); assert.equal(r.taxWithheld, -1.86); assert.equal(r.fees, -0.25); assert.equal(r.gains, null, 'unknown, not zero'); assert.doesNotMatch(JSON.stringify(r), /token/);
});

test('a pasted statement is read on the device, and the letter holds back private numbers', () => {
  const L = Object.fromEntries(G.readStatement('Beginning Account Value $10,000.00\nEnding Account Value $10,500.10\nTotal Fees (1.25) (9.99)\nDividends 12.40 88.00\n12/05 DIV AAPL dividend 2.40\nRealized Gain/Loss (45.10)\nUnrealized gain 300.00').map(x => [x.k, x.amount]));
  assert.deepEqual(L, { opening: 10000, closing: 10500.1, fees: -1.25, dividends: 12.4, unrealized: 300, gains: -45.1 }); assert.match(G.plainWords(L).join(' '), /lost \$45\.10/); assert.deepEqual(G.readStatement('hello 12'), []);
  assert.ok(G.PRIVATE_NUMBER.test('my number 123-45-6789')); assert.ok(!G.PRIVATE_NUMBER.test('$1,250.00 on 12/23/2026 at 10:30, phone 415-555-0100'));
  const w = G.letter({ topic: 'deposit', what: 'It is pending', when: 'Monday' }); assert.equal(w.subject, 'Help needed: deposit or withdrawal'); assert.match(w.body, /It is pending/); assert.doesNotMatch(w.body, /What I tried/);
  const s = code('public/assist-tools.js'), part = s.slice(s.indexOf('async function support')); assert.doesNotMatch(part, /H\.api|fetch/); assert.equal((s.match(/#stT'\)\.value/g) || []).length, 1);
});

test('texting OPEN leads straight into the assistant while it is on', async () => {
  assert.match(textReply({ member: true }), /open-account\?src=text\n/); assert.match(textReply({}), /starts right after/); assert.match(textReply({}), /STOP/);
  await saveSettings({ assistant: false, assistText: false }); assert.doesNotMatch(textReply({}), /src=text/);
  assert.match(fs.readFileSync('public/app.js', 'utf8'), /const NEXT_OK = \/\^#\\\/\(assist\|open-account\|brokers\)/);
});
