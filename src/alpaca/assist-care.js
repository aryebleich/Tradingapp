// Brightolio Assist beyond opening an account (ASSIST-03): payday and tax-form reminders the member asks for, one
// month's fees, dividends and gains in plain words, and one message the next day to a member who stopped partway.
// All of it sits behind the assistant switch. Texts also need the "may text" switch, a verified phone and the
// member's own tick; without them a message goes to the inbox, push or email. Nothing here can move money.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { nyTime, addDays } from '../core/time.js';
import { tradingForAccount, connections } from './connections.js';
import { settings } from './signup.js';
import { pushToUser } from '../messaging/webpush.js';
import { optedOut } from '../messaging/textline.js';
import { sendSms, sendEmail } from '../messaging/notify.js';

const DAY = 864e5, bad = (m, status = 400) => Object.assign(new Error(m), { status }), r2 = x => Math.round(x * 100) / 100;
const base = () => (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
export const mayText = () => settings().assistText === true;
const DATE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, real = d => DATE.test(d) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;

// One message: the inbox and push always; then a text if the member ticked it, else an email if asked for.
async function reach(userId, { title, msg, path, text, email }) {
  await pushToUser(userId, { title, body: msg, url: '/app' + path, kind: 'alerts' }).catch(() => {});
  const u = await one('SELECT email, phone, phone_verified FROM users WHERE id = ?', userId);
  if (text && mayText() && u?.phone && u.phone_verified && !(await optedOut(u.phone))) return void await sendSms(u.phone, `Brightolio: ${msg} ${base()}/app${path} Reply STOP to opt out.`).catch(e => console.warn('assist sms', e.message));
  if (email && u?.email && !/\.invalid$/i.test(u.email)) await sendEmail(u.email, 'Brightolio: ' + title, `${msg}\n\n${base()}/app${path}`).catch(e => console.warn('assist email', e.message));
}
const daytime = t => { const m = nyTime(t).minutes; return m >= 9 * 60 && m < 20 * 60; };

// ---------- reminders ----------
export const REPEATS = { weekly: 'Every week', biweekly: 'Every two weeks', twice: 'On the 15th and the last day of the month', monthly: 'Every month' };
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(), iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// The first payday after `after`, counted from the payday the member gave.
export function nextPayday(repeat, anchor, after) {
  if (anchor > after && repeat !== 'twice') return anchor;
  if (repeat === 'weekly' || repeat === 'biweekly') { const n = repeat === 'weekly' ? 7 : 14, k = Math.floor((Date.parse(after) - Date.parse(anchor)) / DAY / n) + 1; return addDays(anchor, k * n); }
  let [y, m] = after.split('-').map(Number);
  for (;; m === 12 ? (y++, m = 1) : m++) for (const d of repeat === 'twice' ? [15, lastDay(y, m)] : [Math.min(+anchor.slice(8), lastDay(y, m))]) if (iso(y, m, d) > after) return iso(y, m, d);
}
// Brokers must send 1099 forms by mid-February.
export const nextTaxDay = after => { const y = +after.slice(0, 4); return iso(y, 2, 16) > after ? iso(y, 2, 16) : iso(y + 1, 2, 16); };

const list = async id => Object.fromEntries((await all('SELECT kind, amount, repeat, next_on, by_text FROM assist_reminders WHERE user_id = ?', id)).map(r => [r.kind, { amount: r.amount, repeat: r.repeat, next: r.next_on, text: !!r.by_text }]));
export async function sendReminders(t = now()) {
  if (!daytime(t)) return 0;
  const today = nyTime(t).day; let sent = 0;
  for (const r of await all('SELECT * FROM assist_reminders WHERE next_on <= ? LIMIT 500', today)) {
    const next = r.kind === 'tax' ? nextTaxDay(today) : nextPayday(r.repeat, r.anchor, today);
    // Moved on first, so two servers or a restart never send it twice.
    if (!(await run('UPDATE assist_reminders SET next_on = ? WHERE user_id = ? AND kind = ? AND next_on = ?', next, r.user_id, r.kind, r.next_on)).changes) continue;
    if (r.next_on < addDays(today, -2)) continue; // too late to be useful
    await reach(r.user_id, r.kind === 'tax' ? { title: 'Tax forms', msg: 'Your broker should have your 1099 tax forms ready. We can show you where they are and what each one means.', path: '#/assist?g=tax', text: !!r.by_text, email: true }
      : { title: 'Payday reminder', msg: `You asked us to remind you today about your deposit of $${(+r.amount).toFixed(2)}. Nothing moves unless you confirm it at Alpaca.`, path: '#/assist?g=deposit', text: !!r.by_text, email: true });
    sent++;
  }
  return sent;
}

// ---------- one message the next day to a member who stopped partway ----------
const NEXT = { start: 'fill in your details', details: 'answer a few questions', questions: 'finish the private steps', ssn: 'do the identity check', id: 'read the agreements and submit', agreements: 'submit your application', approved: 'link the account' };
export async function rescue(t = now()) {
  if (!daytime(t)) return 0;
  let n = 0;
  for (const f of await all('SELECT * FROM open_flow WHERE rescued_at IS NULL AND updated_at < ? AND updated_at > ? LIMIT 200', t - 20 * 3600e3, t - 4 * DAY)) {
    let d = {}; try { d = JSON.parse(f.done) || {}; } catch { /* empty */ }
    if (d.linked || d.ready || (d.submitted && !d.approved) || (await connections(f.user_id)).oauth) continue; // waiting for Alpaca has its own reminder
    const last = d.approved ? 'approved' : ['agreements', 'id', 'ssn', 'questions', 'details', 'start'].find(k => d[k]); if (!last) continue;
    if (!(await run('UPDATE open_flow SET rescued_at = ? WHERE user_id = ? AND rescued_at IS NULL', t, f.user_id)).changes) continue;
    await reach(f.user_id, { title: 'Pick up where you stopped', msg: `Your Alpaca application is waiting. Next: ${NEXT[last]}. This is the only reminder.`, path: '#/open-account', text: !!f.text_ok }); n++;
  }
  return n;
}
export const careHourly = async (t = now()) => ({ reminders: await sendReminders(t), rescued: await rescue(t) });

// ---------- one month in plain words ----------
const KINDS = ['DIV', 'DIVNRA', 'DIVCGL', 'DIVCGS', 'DIVROC', 'INT', 'FEE', 'CFEE', 'CSD', 'CSW'];
export function sumMonth(acts) {
  const s = { dividends: 0, taxWithheld: 0, interest: 0, fees: 0, deposits: 0, withdrawals: 0 };
  for (const a of acts) {
    const x = +a.net_amount || 0, k = String(a.activity_type || ''); if (a.status === 'canceled') continue;
    if (k === 'DIVNRA') s.taxWithheld += x; else if (k.startsWith('DIV')) s.dividends += x; else if (k === 'INT') s.interest += x; else if (k === 'FEE' || k === 'CFEE') s.fees += x; else if (k === 'CSD') s.deposits += x; else if (k === 'CSW') s.withdrawals += x;
  }
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, r2(v)]));
}
export async function monthSummary(user, month, t = now()) {
  const today = nyTime(t).day; if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7)) throw bad('Choose a month up to this one');
  const c = await tradingForAccount(user.id, 'alpaca').catch(() => null); if (!c) return { linked: false };
  const [y, m] = month.split('-').map(Number), first = month + '-01', last = iso(y, m, lastDay(y, m)), acts = [];
  for (let token, i = 0; i < 20; i++) {
    const page = await c.activities({ activity_types: KINDS.join(','), after: addDays(first, -1), until: addDays(last, 1), page_size: 100, direction: 'asc', page_token: token });
    if (!Array.isArray(page) || !page.length) break;
    acts.push(...page.filter(a => String(a.date || '') >= first && String(a.date || '') <= last)); if (page.length < 100) break; token = page.at(-1).id;
  }
  // Gains need the whole trading history, so they come from the trades Brightolio has recorded, when it has any.
  const { booksFor } = await import('../wealth/books.js'), b = await booksFor(user, 'alpaca', y).catch(() => null), mo = b?.months?.[m - 1];
  return { linked: true, live: !!c.live, month, soFar: month === today.slice(0, 7), ...sumMonth(acts), trades: mo?.trades || 0, gains: mo?.trades ? r2(mo.realized) : null };
}

// ---------- routes, inside /api/open-assistant (signed in and the assistant open to this member) ----------
export const care = express.Router();
care.get('/reminders', async (req, res) => {
  const u = await one('SELECT phone_verified FROM users WHERE id = ?', req.user.id);
  res.json({ reminders: await list(req.user.id), repeats: REPEATS, text: !mayText() ? 'off' : u?.phone_verified ? 'yes' : 'phone' });
});
care.put('/reminders/:kind', async (req, res) => {
  const b = req.body || {}, kind = req.params.kind, today = nyTime().day; if (!['deposit', 'tax'].includes(kind)) throw bad('Unknown reminder', 404);
  let amount = null, repeat = 'yearly', anchor = nextTaxDay(today), next = anchor;
  if (kind === 'deposit') {
    amount = r2(+b.amount); repeat = String(b.repeat || ''); anchor = String(b.payday || '');
    if (!(amount >= 1 && amount <= 50000)) throw bad('Enter an amount from $1 to $50,000');
    if (!Object.hasOwn(REPEATS, repeat)) throw bad('Choose how often you are paid');
    if (repeat === 'twice') anchor = today; else if (!real(anchor) || anchor < addDays(today, -31) || anchor > addDays(today, 62)) throw bad('Enter your next payday');
    next = nextPayday(repeat, anchor, today);
  }
  await run('INSERT INTO assist_reminders (user_id, kind, amount, repeat, anchor, next_on, by_text) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id, kind) DO UPDATE SET amount = excluded.amount, repeat = excluded.repeat, anchor = excluded.anchor, next_on = excluded.next_on, by_text = excluded.by_text',
    req.user.id, kind, amount, repeat, anchor, next, b.text === true && mayText() ? 1 : 0);
  res.json({ reminders: await list(req.user.id) });
});
care.delete('/reminders/:kind', async (req, res) => { await run('DELETE FROM assist_reminders WHERE user_id = ? AND kind = ?', req.user.id, req.params.kind); res.json({ reminders: await list(req.user.id) }); });
// "Text me once if I stop partway": the member's own tick, stored with the time it was given.
care.post('/text-ok', async (req, res) => {
  const on = req.body?.on === true && mayText();
  await run("INSERT INTO open_flow (user_id, done, text_ok, created_at, updated_at) VALUES (?,'{}',?,?,?) ON CONFLICT(user_id) DO UPDATE SET text_ok = excluded.text_ok", req.user.id, on ? now() : null, now(), now());
  res.json({ on });
});
care.get('/month', async (req, res) => {
  if (!rateLimit('assist-month:' + req.user.id, 20, 60e3)) throw bad('Please wait a moment.', 429);
  res.json(await monthSummary(req.user, String(req.query.m || '')));
});
