// Churn, cancel reasons and pausing (GROW-07, docs/research/growth-channels.md: monthly churn of 5–7% is
// typical for trading apps; a pause and knowing why people leave are the honest levers).
//  - Monthly churn: for each calendar month, paying members at its start, how many went back to free in it
//    and the rate, from plan_changes (Stripe changes only, MEAS-01; months before it was recorded are unknown).
//  - Cancel reason: one optional question before the billing portal opens. Cancelling is never blocked,
//    delayed or hidden: "Skip" goes straight on, and the question isn't asked again for 30 days. Stripe's own
//    cancel feedback (customer portal, cancellation_details) is recorded too.
//  - Pause: 1, 2 or 3 months, only for a paid (not trial) monthly or yearly plan. The member keeps the plan
//    until the end of the period already paid for; then Stripe voids the invoices (no charge) and the account
//    uses the free plan (plan_status 'paused') until billing resumes on the date shown. Resume any time.
import express from 'express';
import { one, all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';

const DAY = 864e5;
export const REASONS = {
  too_expensive: 'It costs too much',
  unused: "I don't use it enough",
  missing_features: 'A feature I need is missing',
  too_complex: 'It is hard to use',
  switched_service: 'I moved to another app',
  results: 'My trading results',
  break: 'Taking a break from trading',
  other: 'Something else',
  // Stripe's portal feedback values that aren't above.
  customer_service: 'Customer service', low_quality: 'Quality',
};
export const PAUSE_MONTHS = [1, 2, 3];
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });

// ---------- monthly churn (pure) ----------
const monthKey = t => new Date(t).toISOString().slice(0, 7);
// changes: [{ from_plan, to_plan, at }] (Stripe only); payingNow: members paying today. Works backwards:
// paying at a month's end = paying at the next month's start; at its start = at its end − new + cancelled.
export function monthly({ changes = [], payingNow = 0, months = 12, t = Date.now(), recordedFrom = null }) {
  const keys = [];
  const d = new Date(t);
  for (let i = 0; i < months; i++) keys.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  const by = Object.fromEntries(keys.map(k => [k, { newPaid: 0, cancelled: 0 }]));
  for (const c of changes) {
    const k = monthKey(c.at); if (!by[k]) continue;
    if (c.from_plan === 'free' && c.to_plan !== 'free') by[k].newPaid++;
    else if (c.from_plan !== 'free' && c.to_plan === 'free') by[k].cancelled++;
  }
  let end = payingNow;
  const rows = keys.map(k => {
    const { newPaid, cancelled } = by[k];
    const start = Math.max(cancelled, end - newPaid + cancelled);
    const row = { month: k, start, newPaid, cancelled, end, pct: start > 0 ? Math.round(cancelled / start * 1000) / 10 : null, partial: k === keys[0] };
    end = start;
    return row;
  });
  // Months that end before plan changes were recorded can't be counted.
  const from = recordedFrom ? monthKey(recordedFrom) : null;
  return rows.map(r => (from && r.month < from ? { month: r.month, unknown: true } : r));
}

// The reasons given in a period, most common first.
export function reasonCounts(rows) {
  const n = {};
  for (const r of rows) n[r.reason] = (n[r.reason] || 0) + 1;
  const total = rows.length;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ reason: k, label: REASONS[k] || k, n: c, pct: total ? Math.round(c / total * 1000) / 10 : null }));
}

export function cleanReason(b = {}) {
  const reason = String(b.reason || '');
  if (!Object.hasOwn(REASONS, reason) || ['customer_service', 'low_quality'].includes(reason)) throw bad('Pick one of the reasons, or skip');
  const note = String(b.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
  return { reason, note };
}

export async function saveReason(userId, { reason, note = '' }, source = 'app', ref = null) {
  await run('INSERT OR IGNORE INTO cancel_reasons (user_id, reason, note, source, ref, at) VALUES (?,?,?,?,?,?)', userId, reason, note || null, source, ref, now());
}

// From a Stripe subscription event: the portal's cancel feedback, once per subscription.
export async function fromStripe(o) {
  const f = o?.cancellation_details?.feedback;
  if (!o?.cancel_at_period_end && o?.status !== 'canceled') return;
  if (!f || !Object.hasOwn(REASONS, f)) return;
  const u = await one('SELECT id FROM users WHERE stripe_customer = ?', o.customer);
  if (u) await saveReason(u.id, { reason: f, note: String(o.cancellation_details?.comment || '').slice(0, 300) }, 'stripe', `sub:${o.id}`);
}

// ---------- pause ----------
// After the subscription row is updated from a Stripe event: a pause in effect (the paid period it was
// asked in has ended) shows as plan_status 'paused'; a pause that ended (Stripe cleared pause_collection) is removed.
export async function syncPause(o, t = Date.now()) {
  const u = await one('SELECT id, plan_status FROM users WHERE stripe_customer = ?', o?.customer);
  if (!u) return;
  const p = await one('SELECT * FROM billing_pauses WHERE user_id = ?', u.id);
  if (!o.pause_collection) {
    if (p) await run('DELETE FROM billing_pauses WHERE user_id = ?', u.id);
    return;
  }
  if (p && t >= p.starts_at && ['active', 'trialing'].includes(o.status)) await run("UPDATE users SET plan_status = 'paused' WHERE id = ?", u.id);
}

export async function pauseState(user, t = Date.now()) {
  const p = await one('SELECT starts_at, resumes_at FROM billing_pauses WHERE user_id = ?', user.id);
  return p ? { paused: user.plan_status === 'paused', startsAt: p.starts_at, resumesAt: p.resumes_at, scheduled: t < p.starts_at } : null;
}

// deps: { stripeGet, stripePost, idemKey } (src/billing/stripe-client.js), passed in for tests.
async function activeSub(user, deps) {
  if (!user.stripe_customer) throw bad('No paid plan to pause');
  const list = await deps.stripeGet('/subscriptions', { customer: user.stripe_customer, status: 'all', limit: '3' });
  const s = (list.data || []).find(x => ['active', 'trialing'].includes(x.status));
  if (!s) throw bad('No paid plan to pause');
  return s;
}

export async function pause(user, months, deps, t = Date.now()) {
  if (!PAUSE_MONTHS.includes(months)) throw bad('Pause for 1, 2 or 3 months');
  if (user.plan === 'free' || !['active', 'trialing'].includes(user.plan_status || 'active')) throw bad('Only an active paid plan can be paused');
  const s = await activeSub(user, deps);
  if (s.status === 'trialing') throw bad('A free trial has nothing to pause: cancel it in Manage billing and nothing is charged.');
  if (s.cancel_at_period_end) throw bad('This plan is already set to end. Renew it in Manage billing first.');
  const end = (s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? 0) * 1000 || t;
  const resumes = end + months * 30 * DAY;
  await deps.stripePost(`/subscriptions/${encodeURIComponent(s.id)}`, { 'pause_collection[behavior]': 'void', 'pause_collection[resumes_at]': String(Math.floor(resumes / 1000)) },
    { idempotencyKey: deps.idemKey('pause', user.id, s.id, months, end) });
  await run('INSERT INTO billing_pauses (user_id, sub_id, starts_at, resumes_at, requested_at) VALUES (?,?,?,?,?) ON CONFLICT (user_id) DO UPDATE SET sub_id = excluded.sub_id, starts_at = excluded.starts_at, resumes_at = excluded.resumes_at, requested_at = excluded.requested_at',
    user.id, s.id, end, resumes, t);
  return { startsAt: end, resumesAt: resumes };
}

export async function resume(user, deps) {
  const p = await one('SELECT sub_id FROM billing_pauses WHERE user_id = ?', user.id);
  if (!p) throw bad('Nothing is paused');
  await deps.stripePost(`/subscriptions/${encodeURIComponent(p.sub_id)}`, { pause_collection: '' }, { idempotencyKey: deps.idemKey('resume', user.id, p.sub_id, Math.floor(Date.now() / 60e3)) });
  await run('DELETE FROM billing_pauses WHERE user_id = ?', user.id);
  if (user.plan_status === 'paused') await run("UPDATE users SET plan_status = 'active' WHERE id = ?", user.id);
  return { ok: true };
}

// ---------- routes ----------
// Member: /api/billing/retention. deps: Stripe helpers.
export function retentionRouter(deps) {
  const r = express.Router();
  r.use(requireUser);
  const limit = (req, res, next) => (rateLimit(`retention:${req.user.id}`, 10, 60e3) ? next() : next(bad('Too many requests; try again in a minute', 429)));
  r.get('/', async (req, res) => {
    const last = await one("SELECT at FROM cancel_reasons WHERE user_id = ? AND source IN ('app', 'skip') ORDER BY at DESC LIMIT 1", req.user.id);
    res.json({ reasons: Object.fromEntries(Object.entries(REASONS).filter(([k]) => !['customer_service', 'low_quality'].includes(k))), months: PAUSE_MONTHS,
      ask: !last || Date.now() - last.at > 30 * DAY, pause: await pauseState(req.user) });
  });
  r.post('/reason', limit, async (req, res) => {
    if (req.body?.skip === true) await saveReason(req.user.id, { reason: 'skipped' }, 'skip');
    else await saveReason(req.user.id, cleanReason(req.body), 'app');
    res.json({ ok: true });
  });
  r.post('/pause', limit, async (req, res) => res.json(await pause(req.user, +req.body?.months, deps)));
  r.post('/resume', limit, async (req, res) => res.json(await resume(req.user, deps)));
  return r;
}

// Admin → Analytics → Business: churn by month, why members left and who is paused.
export async function adminChurn({ months = 12, t = Date.now(), days = 90 } = {}) {
  const PAID = "plan <> 'free' AND COALESCE(plan_status, 'active') IN ('active', 'trialing', 'past_due')";
  const payingNow = (await one(`SELECT COUNT(*) n FROM users WHERE ${PAID}`)).n;
  const from = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() - months + 1, 1);
  const changes = await all("SELECT from_plan, to_plan, at FROM plan_changes WHERE at >= ? AND source = 'stripe'", from);
  // Plan changes are recorded from MEAS-01's start date; earlier months can't be counted.
  const { SINCE_RECORDED } = await import('../admin/measures.js');
  const first = Math.min((await one('SELECT MIN(at) at FROM plan_changes'))?.at || Infinity, Date.parse(SINCE_RECORDED));
  const reasons = await all("SELECT reason, note, source, at FROM cancel_reasons WHERE at >= ? AND source IN ('app', 'stripe') ORDER BY at DESC", t - days * DAY);
  const skipped = (await one("SELECT COUNT(*) n FROM cancel_reasons WHERE at >= ? AND source = 'skip'", t - days * DAY)).n;
  const paused = await one('SELECT COUNT(*) n, SUM(CASE WHEN starts_at <= ? THEN 1 ELSE 0 END) now FROM billing_pauses', t);
  return {
    months: monthly({ changes, payingNow, months, t, recordedFrom: first }), payingNow,
    reasons: reasonCounts(reasons), skipped, notes: reasons.filter(r => r.note).slice(0, 20).map(r => ({ reason: REASONS[r.reason] || r.reason, note: r.note, at: r.at })),
    paused: { scheduled: (paused?.n || 0) - (paused?.now || 0), now: paused?.now || 0 }, days,
  };
}
