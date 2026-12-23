// The account-opening assistant (ACCT-03): eight screens from "Get started" to the first trade
// (public/open-assistant.js). Off until the owner turns it on (Admin → Brokerage accounts); admins can always try it.
// The server knows which step a member finished and when, and the deposit amount they typed. It never gets their
// name, address, answers, Social Security number, ID photos or agreements: those stay in the browser or go to Alpaca.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { connections } from './connections.js';
import { Trading } from './trading.js';
import { settings } from './signup.js';
import { lookUp, scrub, STEPS as PAGES } from '../../public/assist-core.js';
import { GUIDES } from '../../public/assist-guides.js';
import { care, careHourly, mayText } from './assist-care.js';
import { notifyUser } from '../messaging/notify-user.js';

const DAY = 864e5, bad = (m, status = 400) => Object.assign(new Error(m), { status });
export const STEPS = ['start', 'details', 'questions', 'ssn', 'id', 'agreements', 'submitted', 'approved', 'linked', 'fund', 'ready'];
export const STEP_NAMES = { start: 'Started', details: 'Filled in details', questions: 'Answered the questions', ssn: 'Entered SSN at Alpaca', id: 'Identity check done', agreements: 'Disclosures and agreements done', submitted: 'Submitted', approved: 'Says approved', linked: 'Linked to Brightolio', fund: 'Started a deposit', ready: 'Finished' };
const SET = STEPS.filter(s => !['linked', 'fund'].includes(s)); // these two are set by what really happened
export const assistantOn = () => settings().assistant === true;
export const assistantFor = user => user?.role === 'admin' || assistantOn();
const parse = v => { try { return JSON.parse(v || '{}') || {}; } catch { return {}; } };
const flow = id => one('SELECT * FROM open_flow WHERE user_id = ?', id);

async function mark(userId, step) {
  await run('INSERT INTO open_flow (user_id, done, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO NOTHING', userId, '{}', now(), now());
  const done = parse((await flow(userId)).done);
  if (done[step]) return;
  done[step] = now();
  await run('UPDATE open_flow SET done = ?, updated_at = ? WHERE user_id = ?', JSON.stringify(done), now(), userId);
}

// Cash deposits that Alpaca has booked since the member started one (activity type CSD).
export async function deposited(userId, since, client) {
  const c = client || (await connections(userId)).oauth; if (!c?.live && !client) return 0;
  const t = client || new Trading(c), list = await t.activitiesOf('CSD', { after: new Date(since - DAY).toISOString(), page_size: 50, direction: 'desc' });
  const from = new Date(since - 5 * 3600e3).toISOString().slice(0, 10); // New York's date
  return (Array.isArray(list) ? list : []).filter(a => +a.net_amount > 0 && a.status !== 'canceled' && String(a.date || '') >= from).reduce((s, a) => s + +a.net_amount, 0);
}
async function checkDeposit(f, tell) {
  const got = await deposited(f.user_id, f.fund_at); if (!(got > 0)) return 0;
  const r = await run('UPDATE open_flow SET landed_at = ?, landed_amount = ? WHERE user_id = ? AND landed_at IS NULL', now(), got, f.user_id);
  if (r.changes && tell) await notifyUser(f.user_id, `Your deposit of $${got.toFixed(2)} reached your Alpaca account. See it in Brightolio: ${base()}/app#/open-account`);
  return got;
}
const base = () => (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');

// Every hour: one reminder a day after "submitted" (we can't see Alpaca's decision before the account is linked),
// and a note when a deposit has landed. Nothing is sent while the switch is off.
export async function assistantHourly(t = now()) {
  if (!assistantOn()) return { reminded: 0, landed: 0 };
  await careHourly(t).catch(e => console.warn('assist care', e.message));
  let reminded = 0, landed = 0;
  for (const f of await all('SELECT * FROM open_flow WHERE submitted_at < ? AND submitted_at > ? AND reminded_at IS NULL LIMIT 200', t - DAY, t - 7 * DAY)) {
    if (parse(f.done).approved || (await connections(f.user_id)).oauth) continue;
    if (!(await run('UPDATE open_flow SET reminded_at = ? WHERE user_id = ? AND reminded_at IS NULL', t, f.user_id)).changes) continue;
    await notifyUser(f.user_id, `Has Alpaca approved your account? Check your email from Alpaca, then link it here: ${base()}/app#/open-account`); reminded++;
  }
  for (const f of await all('SELECT * FROM open_flow WHERE fund_at > ? AND landed_at IS NULL LIMIT 200', t - 14 * DAY)) {
    try { if (await checkDeposit(f, true)) landed++; } catch (e) { console.warn('deposit check', f.user_id, e.message); }
  }
  return { reminded, landed };
}

// Where people stop, for Admin: how many members reached each step. No names; admins' own tries are left out.
export async function funnel() {
  const rows = await all("SELECT f.done FROM open_flow f JOIN users u ON u.id = f.user_id WHERE u.role != 'admin'"), d = rows.map(r => parse(r.done));
  return STEPS.map(s => ({ step: s, name: STEP_NAMES[s], n: d.filter(x => x[s]).length }));
}

export const router = express.Router();
router.use(requireUser, (req, res, next) => { if (!assistantFor(req.user)) throw bad('This is not open yet.', 404); res.set('Cache-Control', 'no-store'); next(); });
router.use(care);
router.get('/', async (req, res) => {
  const o = (await connections(req.user.id)).oauth; let f = await flow(req.user.id);
  if (o && f && !parse(f.done).linked) { await mark(req.user.id, 'linked'); f = await flow(req.user.id); }
  if (f?.fund_at && !f.landed_at && o && rateLimit('dep:' + req.user.id, 4, 60e3)) { await checkDeposit(f, false).catch(() => {}); f = await flow(req.user.id); }
  let balance = null;
  if (o) try { const a = await new Trading(o).account(); balance = +a.equity; if (!o.last4) o.last4 = String(a.account_number || '').slice(-4) || null; } catch { /* shown without a balance */ }
  res.json({ textOk: !!f?.text_ok, canText: mayText() && !!req.user.phone_verified, fill: settings().assistFill === true || req.user.role === 'admin', done: Object.keys(parse(f?.done)), linked: o ? { live: o.live, last4: o.last4, balance } : null, fund: f?.fund_at ? { amount: f.fund_amount, at: f.fund_at, landed: f.landed_at ? f.landed_amount : null } : null });
});
// Read only when the member taps "Use my profile". Brightolio keeps no name or home address.
router.post('/profile', async (req, res) => { const u = await one('SELECT email, phone FROM users WHERE id = ?', req.user.id); res.json({ email: /\.invalid$/i.test(u.email) ? '' : u.email, phone: u.phone || '' }); });
router.post('/step', async (req, res) => {
  const s = String(req.body?.step || ''); if (!SET.includes(s)) throw bad('Unknown step');
  await mark(req.user.id, s);
  if (s === 'submitted') await run('UPDATE open_flow SET submitted_at = COALESCE(submitted_at, ?) WHERE user_id = ?', now(), req.user.id);
  res.json({ ok: true });
});
// The amount the member plans to deposit at Alpaca. Nothing moves: they confirm it on Alpaca's site.
router.post('/fund', async (req, res) => {
  const n = Math.round(+req.body?.amount * 100) / 100; if (!(n >= 1 && n <= 50000)) throw bad('Enter an amount from $1 to $50,000');
  if (!(await connections(req.user.id)).oauth?.live) throw bad('Link your real-money Alpaca account first.', 409);
  await mark(req.user.id, 'fund');
  await run('UPDATE open_flow SET fund_amount = ?, fund_at = ?, landed_at = NULL, landed_amount = NULL WHERE user_id = ?', n, now(), req.user.id);
  res.json({ ok: true, amount: n });
});

// Brightolio Assist: what a word or a question on Alpaca's form means. The word list answers first, free; the AI
// only for the rest, within the member's daily AI quota, and it never says what to answer.
const EXPLAIN = `You help a beginner understand a page at their brokerage (Alpaca, Schwab or TradeStation): opening an account, sign-in security, bank links, deposits, transfers, tax forms, statements, or turning on options or crypto. Explain what the question or word means in at most 60 plain words. Never tell them which answer to choose or how to get approved: they must answer truthfully themselves. No investment advice, no promises, no opinion on whether to open the account. Never ask for personal details. If the question is about anything else, or you are not sure, set "text" to an empty string.`;
const UNSURE = "I don't have a sure answer to that. Your broker's support team can help. For Alpaca: alpaca.markets/support.";
router.post('/explain', async (req, res) => {
  const q = scrub(req.body?.q); if (!q) throw bad('Type a question first');
  const known = lookUp(q); if (known) return res.json(known);
  if (!rateLimit('assist-explain:' + req.user.id, 20, 3600e3)) throw bad('Too many questions. Please wait a little.', 429);
  const L = await import('../ai/llm.js'); if (!L.llmEnabled()) return res.json({ term: 'Answer', text: UNSURE });
  const { aiLimits, useQuota } = await import('../ai/aiplans.js'); await useQuota(req.user, 'aitools', aiLimits(req.user).toolsAi, 'day', 'AI tools');
  const page = PAGES.find(p => p.id === req.body?.step)?.name || GUIDES.find(g => g.id === req.body?.step)?.name || 'the application';
  const r = await L.jsonCall({ system: EXPLAIN, user: `Step: ${page}\nQuestion: ${q}`, schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false }, maxTokens: 400 }).catch(() => null);
  const text = String(r?.text || '').trim().slice(0, 600);
  res.json(text ? { term: 'Answer', text, ai: true } : { term: 'Answer', text: UNSURE });
});
