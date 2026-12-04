// ASK-01: the owner's "Ask AI" box. Requests are saved (scrubbed, the file is public), published to
// ai/requests.md by the workflow, and the statuses the assistants set there come back to Admin.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from './client.js';

const F = await import('../src/ai/ai-requests-file.js');
const { sync } = await import('../scripts/ai-requests.mjs');
let srv, owner;
const keep = process.env.CRON_SECRET;
before(async () => {
  process.env.CRON_SECRET = 'requests-test-secret';
  srv = await serve(); owner = srv.client();
  await owner('/auth/register', { email: 'site-owner@example.com', password: 'Str0ngPassword!9' });
  await owner('/auth/login', { email: 'site-owner@example.com', password: 'Str0ngPassword!9' });
});
after(() => { srv?.close(); if (keep === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = keep; });

test('scrub: emails, phone numbers and key-like strings never reach the public file', () => {
  const s = F.scrub('Mail me at owner@example.com or +1 718 555 1234, key tok9AbCdEfGhIjKlMnOpQrStUv123');
  assert.doesNotMatch(s, /@example\.com|555|tok9AbC/);
  assert.match(s, /\[email removed\].*\[number removed\].*\[key-like text removed\]/);
  assert.equal(F.scrub('Add a sector filter to the scanner'), 'Add a sector filter to the scanner', 'plain requests are untouched');
});

test('the file: new requests are added, and the status an assistant set wins over the server', () => {
  const one = F.mergeFile(F.HEADER, [{ id: 1, text: 'A sector filter' }]);
  assert.match(one, /### R-1 · new\n> A sector filter\n/);
  const edited = one.replace('### R-1 · new', '### R-1 · queued · SCAN-03') + '- Note: on the board\n';
  const two = F.mergeFile(edited, [{ id: 1, text: 'A sector filter' }, { id: 2, text: 'Dark mode on charts' }]);
  assert.match(two, /### R-1 · queued · SCAN-03\n> A sector filter\n- Note: on the board\n/);
  assert.match(two, /### R-2 · new\n> Dark mode on charts\n/);
  const p = F.parseFile(two);
  assert.deepEqual({ ...p.get(1), text: undefined }, { id: 1, status: 'queued', task: 'SCAN-03', text: undefined, note: 'on the board' });
  assert.equal(F.mergeFile(two, [{ id: 1, text: 'x' }, { id: 2, text: 'y' }]), two, 'running it again changes nothing');
  const empty = F.HEADER + '\n_No requests yet._\n';
  assert.equal(F.mergeFile(empty, []), empty, 'no requests: the file stays as it is (no empty commit)');
});

test('Admin saves a request; the workflow publishes it and brings the status back', async () => {
  const r = await owner('/admin/ai-requests', { text: 'Add a sector filter to the scanner, write to me at a@b.co' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.request.text, /\[email removed\]/);
  assert.equal(r.body.request.status, 'new');
  const stranger = srv.client(); await stranger.signup('ask-stranger@example.com');
  assert.equal((await stranger('/admin/ai-requests')).status, 403, 'members can\'t see the owner\'s requests');
  assert.equal((await fetch(srv.base + '/internal/ai-requests')).status, 401, 'the internal list needs the secret');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-')), file = path.join(dir, 'requests.md');
  const s1 = await sync({ base: srv.base, secret: process.env.CRON_SECRET, file });
  assert.equal(s1.changed, true);
  const id = r.body.request.id;
  assert.match(fs.readFileSync(file, 'utf8'), new RegExp(`### R-${id} · new\\n> Add a sector filter`));
  // An assistant queues it on the board and says so in the file; the next sync sends that back.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(`### R-${id} · new`, `### R-${id} · queued · SCAN-03`));
  await sync({ base: srv.base, secret: process.env.CRON_SECRET, file });
  const row = (await owner('/admin/ai-requests')).body.requests.find(x => x.id === id);
  assert.equal(row.status, 'queued'); assert.equal(row.task, 'SCAN-03');
  assert.equal((await owner('/admin/ai-requests', { text: 'hi' })).status, 400, 'too short to act on');
});

test('the repository file and the instructions are in place', () => {
  assert.ok(fs.readFileSync('ai/requests.md', 'utf8').startsWith(F.HEADER));
  assert.match(fs.readFileSync('AGENTS.md', 'utf8'), /ai\/requests\.md/);
  const wf = fs.readFileSync('.github/workflows/ai-requests.yml', 'utf8');
  assert.match(wf, /CRON_SECRET: \$\{\{ secrets\.CRON_SECRET \}\}/); assert.match(wf, /node scripts\/ai-requests\.mjs sync/);
  assert.doesNotMatch(wf, /echo "?\$CRON_SECRET/, 'the secret is never printed');
});
