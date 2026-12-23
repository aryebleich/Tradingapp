// ADMIN-OPEN: a signed-in admin opens every admin page and action with no second password or Google question.
// Everyone else, API keys included, is still refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
const { run, one } = await import('../src/core/db.js');
const { AUTH_CACHE, adminSession } = await import('../src/core/auth.js');

let srv; before(async () => { srv = await serve(); }); after(() => srv.close());
const GETS = ['/admin/keys', '/admin/server', '/admin/server/keys', '/admin/server/metrics', '/admin/prices', '/admin/security/legal-gates', '/admin/security/mfa-policy'];

test('an admin, also one with only a Google sign-in, is never asked again', async () => {
  const c = srv.client(); await c.signup('open-owner@example.com');
  for (const googleOnly of [0, 1]) {
    await run("UPDATE users SET role = 'admin', password_set = ?, google_sub = ? WHERE email = 'open-owner@example.com'", googleOnly ? 0 : 1, googleOnly ? 'g-open' : null); AUTH_CACHE?.clear?.();
    for (const p of GETS) { const r = await c(p); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.body).slice(0, 120)}`); }
    assert.equal((await c('/admin/preview-plan', { plan: 'free', confirmed: true }, 'PUT')).status, 200); await c('/admin/preview-plan', { plan: null }, 'PUT');
    assert.equal((await c('/admin/security/mfa-policy', { required: false }, 'PUT')).status, 200);
  }
  // A word typed on purpose still guards what cannot be undone.
  const m = srv.client(), u = await m.signup('open-gone@example.com');
  assert.equal((await c('/admin/users/' + u.id, {}, 'DELETE')).status, 400); assert.equal((await c('/admin/users/' + u.id, { word: 'DELETE' }, 'DELETE')).status, 200);
  assert.equal(await one('SELECT id FROM users WHERE id = ?', u.id), undefined);
});

test('members and visitors stay out, and an API key is not an admin session', async () => {
  const m = srv.client(); await m.signup('open-member@example.com');
  for (const p of GETS) { assert.equal((await m(p)).status, 403, p); assert.equal((await srv.client()(p)).status, 401, p); }
  assert.equal(adminSession({ user: { role: 'admin' } }), false); assert.equal(adminSession({ user: { role: 'user' }, sessionHash: 'x' }), false);
});
