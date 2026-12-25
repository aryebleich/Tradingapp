// SEC-ADMIN: an admin address gives admin access only when the account has proven it owns the address.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.ADMIN_EMAIL = 'boss.person@gmail.com';
const { app } = await import('../server.js');
const { one, run } = await import('../src/core/db.js');
const { createUser, adminByEmail } = await import('../src/core/auth.js');
const ENV = process.env.NODE_ENV;
let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());
afterEach(() => { process.env.NODE_ENV = ENV; });
const signup = async email => {
  const r = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ email, password: 'Str0ngPassword1' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0], get = path => fetch(base + '/api' + path, { headers: { cookie, 'X-Requested-With': 'qp' } });
  return { get, role: async () => (await (await get('/auth/me')).json()).user.role, id: (await one('SELECT id FROM users WHERE email = ?', email)).id };
};

test('on the live site, typing an admin address (or a spelling of it) at sign-up gives no admin access', async () => {
  process.env.NODE_ENV = 'production';
  for (const email of ['boss.person@gmail.com', 'bossperson+x@gmail.com', 'b.ossperson@googlemail.com']) {
    const u = await signup(email); assert.equal(await u.role(), 'user', email); assert.equal((await u.get('/admin/summary')).status, 403);
  }
});

test('a proven address still gives it: Google sign-in, or a reset link opened from the mailbox', async () => {
  process.env.NODE_ENV = 'production';
  const g = await createUser({ email: 'bossperson+g@gmail.com', googleSub: 'g-1', verified: true }); assert.equal((await one('SELECT role FROM users WHERE id = ?', g)).role, 'admin');
  const u = await signup('bossperson+r@gmail.com'); assert.equal(await u.role(), 'user');
  await run('UPDATE users SET email_verified = 1 WHERE id = ?', u.id); assert.equal(await u.role(), 'admin');
  assert.equal(adminByEmail({ email: 'stranger@example.com', email_verified: 1 }), false);
});

test('an unproven look-alike that already got admin loses it; other admins keep theirs', async () => {
  process.env.NODE_ENV = 'production';
  const fake = await signup('bossperson+old@gmail.com'); await run("UPDATE users SET role = 'admin' WHERE id = ?", fake.id); assert.equal(await fake.role(), 'user');
  assert.ok(await one("SELECT id FROM audit_log WHERE user_id = ? AND event = 'admin_unproven_removed'", fake.id));
  const made = await signup('helper@example.com'); await run("UPDATE users SET role = 'admin' WHERE id = ?", made.id); assert.equal(await made.role(), 'admin', 'made admin by hand');
});
