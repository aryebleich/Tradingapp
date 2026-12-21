// Churn by month, the optional cancel reason and pausing (GROW-07): the month math, validation, cancelling
// never blocked, a pause that keeps the paid period and then shows 'paused', resume, and the admin view.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const R = await import('../src/billing/retention.js');
const { one, run } = await import('../src/core/db.js');
const { app } = await import('../server.js');
const { isPaid } = await import('../src/trading/fees.js');

test('monthly churn: works back from paying now; months before recording are unknown', () => {
  const t = Date.UTC(2026, 11, 20);
  const changes = [
    { from_plan: 'free', to_plan: 'pro', at: Date.UTC(2026, 11, 3) }, { from_plan: 'pro', to_plan: 'free', at: Date.UTC(2026, 11, 9) },
    { from_plan: 'pro', to_plan: 'free', at: Date.UTC(2026, 10, 5) }, { from_plan: 'free', to_plan: 'pro', at: Date.UTC(2026, 10, 6) }, { from_plan: 'free', to_plan: 'pro', at: Date.UTC(2026, 10, 7) },
  ];
  const m = R.monthly({ changes, payingNow: 20, months: 3, t, recordedFrom: Date.UTC(2026, 10, 1) });
  assert.deepEqual(m[0], { month: '2026-12', start: 20, newPaid: 1, cancelled: 1, end: 20, pct: 5, partial: true });
  assert.deepEqual(m[1], { month: '2026-11', start: 19, newPaid: 2, cancelled: 1, end: 20, pct: 5.3, partial: false });
  assert.equal(m[2].unknown, true);
  const r = R.reasonCounts([{ reason: 'unused' }, { reason: 'unused' }, { reason: 'too_expensive' }]);
  assert.deepEqual(r[0], { reason: 'unused', label: "I don't use it enough", n: 2, pct: 66.7 });
  assert.throws(() => R.cleanReason({ reason: 'nope' }), /Pick one/);
  assert.equal(R.cleanReason({ reason: 'other', note: 'x'.repeat(400) }).note.length, 300);
});

let server, base, cookie = '';
const call = async (path, body, method) => {
  const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
};
before(async () => { await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }); });
after(() => server?.close());

test('routes: the reason is optional; pause and resume need a paid plan', async () => {
  assert.equal((await call('/billing/retention')).status, 401);
  await call('/auth/register', { email: 'retain@example.com', password: 'Str0ngPassword1', agree: true });
  let r = await call('/billing/retention');
  assert.equal(r.status, 200);
  assert.equal(r.body.ask, true);
  assert.equal(r.body.reasons.customer_service, undefined);
  assert.equal((await call('/billing/retention/reason', { reason: 'bogus' })).status, 400);
  assert.equal((await call('/billing/retention/reason', { skip: true })).status, 200);
  assert.equal((await call('/billing/retention')).body.ask, false); // asked at most once in 30 days
  assert.equal((await call('/billing/retention/pause', { months: 2 })).status, 400); // free plan
  assert.equal((await call('/billing/retention/resume', {})).status, 400);
});

test('pause: keeps the paid period, then paused (free features) until Stripe resumes', async () => {
  await run("INSERT INTO users (email, pass_hash, created_at, plan, plan_status, stripe_customer) VALUES ('pause@example.com', 'x', ?, 'pro', 'active', 'cus_P1')", Date.now());
  const u = await one("SELECT * FROM users WHERE email = 'pause@example.com'");
  const end = Math.floor(Date.now() / 1000) + 10 * 86400, posts = [];
  const deps = {
    stripeGet: async () => ({ data: [{ id: 'sub_P1', status: 'active', current_period_end: end }] }),
    stripePost: async (path, params) => { posts.push([path, params]); return {}; },
    idemKey: (...a) => a.join('-'),
  };
  await assert.rejects(R.pause(u, 5, deps), /1, 2 or 3/);
  const p = await R.pause(u, 2, deps);
  assert.equal(p.startsAt, end * 1000);
  assert.equal(posts[0][0], '/subscriptions/sub_P1');
  assert.equal(posts[0][1]['pause_collection[behavior]'], 'void');
  assert.equal(+posts[0][1]['pause_collection[resumes_at]'], end + 60 * 86400);
  // Stripe confirms the pause during the paid period: still active.
  await R.syncPause({ customer: 'cus_P1', status: 'active', pause_collection: { behavior: 'void' } });
  assert.equal((await one('SELECT plan_status FROM users WHERE id = ?', u.id)).plan_status, 'active');
  // After the period ends: paused, so the paid features are off.
  await R.syncPause({ customer: 'cus_P1', status: 'active', pause_collection: { behavior: 'void' } }, end * 1000 + 1);
  const after = await one('SELECT * FROM users WHERE id = ?', u.id);
  assert.equal(after.plan_status, 'paused');
  assert.equal(isPaid(after), false);
  assert.equal((await R.pauseState(after)).paused, true);
  await R.resume(after, deps);
  assert.deepEqual(posts[1], ['/subscriptions/sub_P1', { pause_collection: '' }]);
  assert.equal((await one('SELECT plan_status FROM users WHERE id = ?', u.id)).plan_status, 'active');
  assert.equal(await R.pauseState(u), null);
  // A trial can't be paused.
  deps.stripeGet = async () => ({ data: [{ id: 'sub_T', status: 'trialing', current_period_end: end }] });
  await assert.rejects(R.pause({ ...u, plan_status: 'trialing' }, 1, deps), /free trial/);
});

test("Stripe's portal feedback is recorded once; the admin view counts it", async () => {
  const sub = { id: 'sub_P1', customer: 'cus_P1', status: 'active', cancel_at_period_end: true, cancellation_details: { feedback: 'too_expensive', comment: 'price' } };
  await R.fromStripe(sub); await R.fromStripe(sub);
  const u = await one("SELECT id FROM users WHERE email = 'pause@example.com'");
  assert.equal((await one("SELECT COUNT(*) n FROM cancel_reasons WHERE user_id = ? AND source = 'stripe'", u.id)).n, 1);
  const c = await R.adminChurn({ months: 3 });
  assert.equal(c.months.length, 3);
  assert.ok(c.reasons.find(r => r.reason === 'too_expensive'));
  assert.ok(c.skipped >= 1);
  // The first account in a fresh database is the owner: it sees the view; an ordinary member doesn't.
  const own = await call('/admin/churn');
  assert.equal(own.status, 200);
  assert.equal(own.body.months.length, 12);
  cookie = '';
  await call('/auth/register', { email: 'retain-member@example.com', password: 'Str0ngPassword1', agree: true });
  assert.equal((await call('/admin/churn')).status, 403);
});
