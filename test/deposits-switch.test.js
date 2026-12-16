// DEP-01: member deposits with real money run only behind the owner's switch (Admin → Security → Legal gates →
// Member deposits). It is off by default; with it off the funding page offers no method and every deposit path
// on the server refuses new deposits, while paper deposits keep working. Only the owner can turn it on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const S = await import('../src/admin/site.js');
const OWNER = 'deposits-owner@example.com';
process.env.OWNER_HASHES = [process.env.OWNER_HASHES, S.ownerFingerprint(OWNER)].filter(Boolean).join(',');
const G = await import('../src/core/legal-gates.js');
const { run, one } = await import('../src/core/db.js');
let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());

test('deposits switch: the start-up migration writes it down as off, and off is the default', async () => {
  const row = await one("SELECT v FROM site_settings WHERE k = 'legalGates'");
  assert.deepEqual(JSON.parse(row.v).memberDeposits, { on: false });
  assert.equal(G.depositsAllowed(), false);
  assert.equal(G.legalGates().find(g => g.id === 'memberDeposits').ownerOnly, true);
});

test('deposits switch off: no methods, every real deposit refused with a clear message, paper still works', async () => {
  await S.siteSet('legalGates', {});
  const c = srv.client(); const me = await c.signup('dep-off@example.com');
  const m = (await c('/funding/methods')).body;
  assert.deepEqual(m.methods, []); assert.equal(m.depositsOn, false);
  for (const method of ['stripe_card', 'stripe_ach', 'helcim', 'square', 'authorizenet', undefined]) {
    const r = await c('/funding/deposit', { amount: 100, method, account: 'alpaca' });
    assert.equal(r.status, 403, String(method)); assert.equal(r.body.depositsOff, true); assert.match(r.body.error, /turned off/);
  }
  assert.equal((await one("SELECT COUNT(*) n FROM ledger WHERE user_id = ? AND kind IN ('deposit', 'deposit_fee')", me.id)).n, 0, 'nothing is written');
  const paper = await c('/funding/deposit', { amount: 500, account: 'paper' });
  assert.equal(paper.status, 200); assert.equal(paper.body.simulated, true);
  // A deposit started before the switch went off gets no payment page.
  const l = await run("INSERT INTO ledger (user_id, kind, amount, status, memo, at) VALUES (?, 'deposit', 50, 'pending', 'Debit card deposit (Authorize.net)', ?)", me.id, Date.now());
  const id = Number(l.lastInsertRowid);
  await run("INSERT INTO payment_sessions (ledger_id, provider, secret, total, created_at) VALUES (?, 'authorizenet', 'tok', 50, ?)", id, Date.now());
  const page = () => fetch(srv.base + '/api/funding/authorizenet/' + id, { redirect: 'manual', headers: { cookie: c.cookie() } });
  const off = await page();
  assert.equal(off.status, 302); assert.match(off.headers.get('location'), /#\/funding$/);
  await S.siteSet('legalGates', { memberDeposits: { on: true } });
  assert.equal((await page()).status, 200, 'with the switch on the same deposit opens its payment page');
  await S.siteSet('legalGates', {});
});

test('deposits switch: only the owner turns it on (password step-up, audited); then deposits pass the switch', async () => {
  await S.siteSet('legalGates', {});
  const admin = srv.client(); const a = await admin.signup('dep-admin@example.com');
  await run("UPDATE users SET role = 'admin' WHERE id = ?", a.id);
  assert.equal((await admin('/admin/server/unlock', { password: 'Str0ngPassword' })).status, 200);
  const notOwner = await admin('/admin/security/legal-gates/memberDeposits', { on: true }, 'PUT');
  assert.equal(notOwner.status, 403); assert.match(notOwner.body.error, /owner/i);
  assert.equal(G.depositsAllowed(), false);
  const member = srv.client(); await member.signup('dep-member@example.com');
  assert.equal((await member('/admin/security/legal-gates/memberDeposits', { on: true }, 'PUT')).status, 403);

  const owner = srv.client(); const o = await owner.signup(OWNER);
  await run("UPDATE users SET role = 'admin' WHERE id = ?", o.id);
  const locked = await owner('/admin/security/legal-gates/memberDeposits', { on: true }, 'PUT');
  assert.equal(locked.status, 403); assert.equal(locked.body.adminUnlock, true);
  assert.equal((await owner('/admin/server/unlock', { password: 'Str0ngPassword' })).status, 200);
  const on = await owner('/admin/security/legal-gates/memberDeposits', { on: true }, 'PUT');
  assert.equal(on.status, 200, JSON.stringify(on.body)); assert.equal(on.body.gate.on, true); assert.equal(G.depositsAllowed(), true);
  assert.equal((await one("SELECT COUNT(*) n FROM audit_log WHERE event = 'legal_gate_changed' AND user_id = ?", o.id)).n, 1);

  // Past the switch: with no payment keys on this server, the next check refuses it (400, not the switch's 403).
  const c = srv.client(); await c.signup('dep-on@example.com');
  assert.equal((await c('/funding/methods')).body.depositsOn, true);
  const r = await c('/funding/deposit', { amount: 100, account: 'alpaca' });
  assert.equal(r.status, 400); assert.notEqual(r.body.depositsOff, true);

  await owner('/admin/security/legal-gates/memberDeposits', { on: false }, 'PUT');
  assert.equal(G.depositsAllowed(), false);
  await S.siteSet('legalGates', {});
});
