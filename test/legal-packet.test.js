// GROW-05: the review packet for the owner's lawyer (src/admin/legal-packet.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const P = await import('../src/admin/legal-packet.js');
let srv;
before(async () => { srv = await serve(); });
after(() => srv?.close());

test('review items: both LEGAL_REVIEW.md tables, each id with its section and question, markdown removed', () => {
  const md = '## First\n| # | Where | Text | Question |\n|---|---|---|---|\n| L1 | Home | "a **bold** claim" | Is it ok? |\n## L-MP: gates\n| L-DEP1 | Deposits | Money in (`src/x.js`) | Which licence? |\n| not a row |';
  const r = P.reviewItems(md);
  assert.deepEqual(r.map(x => [x.id, x.section]), [['L1', 'First'], ['L-DEP1', 'L-MP: gates']]);
  assert.equal(r[0].what, '"a bold claim"'); assert.equal(r[1].what, 'Money in (src/x.js)'); assert.equal(r[1].question, 'Which licence?');
});

test('the packet: every legal gate and the money switches, the real review file, the footer disclosure; all off by default', async () => {
  const p = await P.packet();
  const G = await import('../src/core/legal-gates.js');
  for (const g of G.legalGates()) assert.ok(p.switches.some(s => s.name === g.title && s.on === false), g.id);
  assert.ok(p.switches.some(s => /Stripe live/.test(s.name) && s.on === false));
  assert.ok(p.review.some(r => r.id === 'L-DATA1'));
  assert.match(p.disclosures[0].text, /including possible loss of principal/);
  assert.doesNotMatch(p.disclosures[0].text, /<a|&amp;/);
});

test('the printable page escapes everything and has no script; admin only', async () => {
  const html = P.packetHtml({ generatedAt: new Date(0).toISOString(), summary: '<script>x</script>', switches: [{ name: '<b>', on: true, what: 'a & b', where: 'w' }], review: [{ id: 'L1', section: 'S', where: '<i>', what: 'w', question: 'q' }], disclosures: [{ where: 'Footer', text: '"quoted"' }], pages: [{ path: '/risk' }] }, 'https://example.test');
  assert.doesNotMatch(html, /<script/); assert.match(html, /&lt;script&gt;/); assert.match(html, /&lt;b&gt;/);
  const first = srv.client(); await first.signup('packet-first@example.com'); // the first account is the admin
  assert.equal((await first('/admin/legal-packet')).status, 200);
  const c = srv.client(); await c.signup('packet-member@example.com');
  assert.equal((await c('/admin/legal-packet')).status, 403);
  assert.equal((await c('/admin/legal-packet?format=html')).status, 403);
});
