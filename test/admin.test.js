// Admin access: ADMIN_EMAIL (one or several) grants it on every visit, also to existing accounts;
// admin pages and actions stay closed to everyone else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.ADMIN_EMAIL = 'boss@example.com';
const { app } = await import('../server.js');
let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());

function client() {
  let cookie = '';
  return async (path, body, method) => {
    const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

test('ADMIN_EMAIL: several addresses, any case, also for accounts made before it was set', async () => {
  const boss = client(), owner = client(), guest = client();
  assert.equal((await boss('/auth/register', { email: 'Boss@Example.com', password: 'Str0ngPassword' })).body.user.role, 'admin');
  const o = await owner('/auth/register', { email: 'owner@example.com', password: 'Str0ngPassword' });
  assert.equal(o.body.user.role, 'user');
  await guest('/auth/register', { email: 'guest@example.com', password: 'Str0ngPassword' });

  // The owner's address is added later (with spaces and capitals): the next visit is admin.
  process.env.ADMIN_EMAIL = 'boss@example.com,  OWNER@example.com';
  assert.equal((await owner('/auth/me')).body.user.role, 'admin');
  assert.equal((await owner('/admin/summary')).status, 200);
  const setup = (await owner('/admin/setup')).body;
  for (const e of ['boss@example.com', 'owner@example.com']) assert.ok(setup.admins.includes(e), e);
  // The built-in owner addresses are never written out (they exist only as fingerprints).
  assert.ok(!setup.admins.includes('site-owner@example.com'));
  assert.ok(setup.items.find(x => x.name === 'Admin email').on);
  assert.equal(JSON.stringify(setup).includes('Str0ng'), false);

  // Everyone else stays out.
  for (const p of ['/admin/summary', '/admin/setup', '/admin/messages']) assert.equal((await guest(p)).status, 403);
  const gid = (await owner('/admin/summary')).body.users.find(u => u.email === 'guest@example.com').id;
  assert.equal((await guest('/admin/users/' + gid, { plan: 'elite' })).status, 403);

  // Admin tools: give a plan, make and remove an admin, with guard rails.
  assert.equal((await owner('/admin/users/' + gid, { plan: 'pro' })).status, 200);
  assert.equal((await guest('/auth/me')).body.user.plan, 'pro');
  assert.equal((await owner('/admin/users/' + gid, { plan: 'gold' })).status, 400);
  assert.equal((await owner('/admin/users/' + gid, { role: 'admin' })).status, 200);
  assert.equal((await guest('/admin/summary')).status, 200);
  assert.equal((await owner('/admin/users/' + gid, { role: 'user' })).status, 200);
  assert.equal((await guest('/admin/summary')).status, 403);
  const me = (await owner('/auth/me')).body.user.id;
  assert.match((await owner('/admin/users/' + me, { role: 'user' })).body.error, /own admin/);
  const bid = (await owner('/admin/summary')).body.users.find(u => u.email === 'boss@example.com').id;
  // On the ADMIN_EMAIL list too: removed, and it stays removed on the next visit. Make admin gives it back.
  assert.equal((await owner('/admin/users/' + bid, { role: 'user' })).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await boss('/admin/summary')).status, 403);
  assert.ok(!(await owner('/admin/setup')).body.admins.includes('boss@example.com'));
  assert.equal((await owner('/admin/users/' + bid, { role: 'admin' })).status, 200);
  assert.equal((await boss('/admin/summary')).status, 200);
});

test('Support inbox: a message marked Done stays readable and can be opened again', async () => {
  const boss = client(), guest = client(); await boss('/auth/login', { email: 'boss@example.com', password: 'Str0ngPassword' }); await guest('/auth/login', { email: 'guest@example.com', password: 'Str0ngPassword' });
  assert.equal((await client()('/public/contact', { name: 'Ann', email: 'ann@example.com', subject: 'Help', body: 'The whole text', page: '/about?token=x' })).status, 200);
  const find = async () => (await boss('/admin/messages')).body.find(m => m.email === 'ann@example.com'), id = (await find()).id;
  assert.equal((await find()).page, null, 'an address with anything after it is not kept');
  await client()('/public/contact', { email: 'bob@example.com', body: 'Hi', page: '/features' }); const bob = (await boss('/admin/messages')).body.find(x => x.email === 'bob@example.com'); assert.equal(bob.page, '/features'); assert.match(bob.device, /^(Computer|Phone|Tablet), /);
  assert.equal((await boss('/admin/messages/' + id, {})).status, 200); let m = await find(); assert.equal(m.status, 'closed'); assert.equal(m.body, 'The whole text');
  assert.equal((await guest('/admin/messages/' + id, { open: true })).status, 403); assert.equal((await find()).status, 'closed');
  await boss('/admin/messages/' + id, { open: true }); assert.equal((await find()).status, 'open');
});

test('Gmail admin matches with dots and +tags (Google sign-in); owner can view the app as each plan', async () => {
  const { isAdminEmail } = await import('../src/core/auth.js');
  const prev = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'ownerthree@gmail.com';
  try {
    assert.ok(isAdminEmail('Owner.Three@gmail.com')); assert.ok(isAdminEmail('ownerthree+x@googlemail.com'));
    assert.ok(!isAdminEmail('ownerthree@example.com'));
    const c = client();
    await c('/auth/register', { email: 'arye.bleich@gmail.com', password: 'Str0ngPassword' });
    const me = (await c('/auth/me')).body.user;
    assert.equal(me.role, 'admin');
    // Previews need the password and a confirmation (test/batch9).
    assert.equal((await c('/admin/preview-plan', { plan: 'free' }, 'PUT')).status, 400);
    assert.equal((await c('/admin/preview-plan', { plan: 'free', confirmed: true, password: 'Str0ngPassword' }, 'PUT')).body.previewPlan, 'free');
    const asFree = (await c('/auth/me')).body.user;
    assert.equal(asFree.plan, 'free'); assert.equal(asFree.previewPlan, 'free'); assert.equal(asFree.role, 'admin');
    assert.equal((await c('/schedule', { symbol: 'SPY', side: 'buy', qty: 1 })).status, 402); // gated like a Starter user
    await c('/admin/preview-plan', { plan: 'ultimate', confirmed: true, password: 'Str0ngPassword' }, 'PUT');
    assert.equal((await c('/auth/me')).body.user.plan, 'ultimate');
    assert.equal((await c('/admin/preview-plan', { plan: null }, 'PUT')).body.previewPlan, null);
    assert.equal((await c('/auth/me')).body.user.previewPlan, null);
  } finally { process.env.ADMIN_EMAIL = prev; }
});

test('Remove admin: an owner address only by another owner, for good, and the one-time removal keeps an owner in', async () => {
  const S = await import('../src/admin/site.js'), D = await import('../src/core/db.js'), A = await import('../src/core/auth.js');
  const [e1, e2] = ['first-owner@example.com', 'second-owner@example.com'], old = process.env.OWNER_HASHES, boss = client(), a = client(), b = client();
  process.env.OWNER_HASHES = [old, S.ownerFingerprint(e1), S.ownerFingerprint(e2)].filter(Boolean).join(',');
  await boss('/auth/login', { email: 'boss@example.com', password: 'Str0ngPassword' });
  const reg = async (c, email) => (await c('/auth/register', { email, password: 'Str0ngPassword' })).body.user, u1 = await reg(a, e1), u2 = await reg(b, e2);
  assert.deepEqual([u1.role, u2.role], ['admin', 'admin']);
  assert.match((await boss('/admin/users/' + u2.id, { role: 'user' })).body.error, /Only an owner/);
  assert.equal((await b('/admin/summary')).status, 200);
  // The owner phone on the account doesn't bring it back either.
  await D.run("UPDATE users SET phone = '+18455550123', phone_verified = 1 WHERE id = ?", u2.id); await S.siteSet('adminPhones', ['+18455550123']);
  assert.equal((await a('/admin/users/' + u2.id, { role: 'user' })).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await b('/admin/summary')).status, 403);
  assert.equal(S.isOwner(e2), false); assert.equal((await b('/auth/me')).body.user.role, 'user');
  // Once, by itself: only with another owner there, and never twice.
  await a('/admin/users/' + u2.id, { role: 'admin' }); assert.equal((await b('/admin/summary')).status, 200);
  for (const x of await D.all('SELECT id FROM users WHERE id <> ?', u2.id)) await D.run("UPDATE users SET role = 'user' WHERE id = ?", x.id);
  assert.equal(await A.retireOwner(S.ownerFingerprint(e2)), false); assert.equal((await b('/admin/summary')).status, 200);
  await a('/auth/me'); assert.equal(await A.retireOwner(S.ownerFingerprint(e2)), true);
  assert.equal((await b('/admin/summary')).status, 403); assert.equal((await a('/admin/summary')).status, 200);
  assert.equal(await A.retireOwner(S.ownerFingerprint(e1)), false); assert.equal((await a('/admin/summary')).status, 200);
  if (old === undefined) delete process.env.OWNER_HASHES; else process.env.OWNER_HASHES = old;
});
