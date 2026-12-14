// The backup server (src/admin/replica.js, deploy/vm/migrate.sh snapshot-out / snapshot-in / demote,
// .github/workflows/oracle-standby.yml): visitors turned away, no jobs, a server fences itself when the
// main address is answered by the other one, and a copy goes main → backup only, encrypted and checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { replicaGate, replicaInfo } from '../src/admin/replica.js';
import * as H from '../src/admin/hosting.js';
import { setMainAddressHost } from '../src/admin/main-address.js';

const keep = { NODE_ENV: process.env.NODE_ENV, HOST_ID: process.env.HOST_ID, STANDBY: process.env.STANDBY, REPLICA: process.env.REPLICA, PUBLIC_URL: process.env.PUBLIC_URL };
const restoreEnv = () => { for (const [k, v] of Object.entries(keep)) if (v == null) delete process.env[k]; else process.env[k] = v; setMainAddressHost(null); };
const fakeRes = () => { const r = { headers: {}, code: 200, body: null, kind: null }; r.set = (k, v) => { r.headers[k] = v; return r; }; r.status = c => { r.code = c; return r; }; r.type = t => { r.kind = t; return r; }; r.send = b => { r.body = b; return r; }; r.json = b => { r.body = b; r.kind = 'json'; return r; }; return r; };
const gate = (p, method = 'GET') => { const res = fakeRes(); let passed = false; replicaGate({ path: p, method }, res, () => { passed = true; }); return { passed, res }; };

test('the backup server turns visitors away, answers health checks and the workflows, and never runs jobs', () => {
  try {
    delete process.env.REPLICA;
    assert.equal(gate('/app').passed, true, 'a normal server lets everything through');
    process.env.REPLICA = '1'; process.env.PUBLIC_URL = 'https://app.brightolio.com';
    for (const p of ['/healthz', '/healthz/routing', '/readyz', '/internal/verify', '/internal/edge-check']) assert.equal(gate(p).passed, true, p);
    const page = gate('/app');
    assert.equal(page.passed, false); assert.equal(page.res.code, 503); assert.match(page.res.body, /backup server/); assert.match(page.res.body, /href="https:\/\/app\.brightolio\.com"/);
    const api = gate('/api/orders', 'POST');
    assert.equal(api.res.code, 503); assert.equal(api.res.body.backup, true, 'an order on a copy is refused');
    process.env.NODE_ENV = 'production'; process.env.HOST_ID = 'oracle-2';
    assert.equal(H.standby(), true); assert.equal(H.isActiveHost(), false);
  } finally { restoreEnv(); }
});

test('a server never runs jobs while the main address is answered by the other server (after a failover)', () => {
  try {
    process.env.NODE_ENV = 'production'; delete process.env.STANDBY; delete process.env.REPLICA; process.env.HOST_ID = 'oracle';
    setMainAddressHost(null); assert.equal(H.isActiveHost(), true, 'no answer read: the usual rule');
    setMainAddressHost('oracle'); assert.equal(H.isActiveHost(), true, 'the main address reaches this server');
    setMainAddressHost('oracle-2'); assert.equal(H.isActiveHost(), false, 'the site moved to the backup server: fenced');
  } finally { restoreEnv(); }
});

const hasTools = ['sqlite3', 'openssl', 'gzip'].every(t => spawnSync('sh', ['-c', `command -v ${t}`]).status === 0);
test('a copy goes from the main server to the backup only: encrypted, checked, swapped in, noted', { skip: !hasTools && 'sqlite3/openssl not installed' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stby-'));
  const server = (name, extra = '') => {
    const app = path.join(root, name); fs.mkdirSync(path.join(app, 'data'), { recursive: true });
    fs.writeFileSync(path.join(app, '.env'), `ENCRYPTION_KEY=${'k'.repeat(64)}\nCRON_SECRET=x\nHOST_ID=${name}\n${extra}`);
    return app;
  };
  const sql = (db, q) => spawnSync('sqlite3', [db, q], { encoding: 'utf8' });
  const main = server('oracle'), back = server('oracle-2', 'REPLICA=1\n');
  sql(path.join(main, 'data/quantpocket.db'), "PRAGMA journal_mode=WAL; CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT); INSERT INTO users (email) VALUES ('a@x'), ('b@x');");
  sql(path.join(back, 'data/quantpocket.db'), "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT); INSERT INTO users (email) VALUES ('old@x');");
  const env = app => ({ ...process.env, APP: app, NO_DOCKER: '1', RESTORE: path.resolve('deploy/vm/restore.sh') });
  const run = (app, args, input) => spawnSync('bash', ['deploy/vm/migrate.sh', ...args], { env: env(app), input, encoding: input == null ? 'buffer' : undefined, maxBuffer: 1 << 26 });
  const out = run(main, ['snapshot-out']);
  assert.equal(out.status, 0, String(out.stderr));
  assert.ok(out.stdout.length > 0 && !out.stdout.includes(Buffer.from('a@x')), 'only encrypted bytes leave the server');
  // Never copied back into a main server, never read out of the backup server.
  assert.notEqual(run(main, ['snapshot-in'], out.stdout).status, 0);
  assert.match(String(run(back, ['snapshot-out']).stderr), /backup server/);
  // A copy with another key is refused and changes nothing.
  const bad = server('other', 'REPLICA=1\n'); fs.writeFileSync(path.join(bad, '.env'), `ENCRYPTION_KEY=${'z'.repeat(64)}\nCRON_SECRET=x\nREPLICA=1\n`);
  sql(path.join(bad, 'data/quantpocket.db'), "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT); INSERT INTO users (email) VALUES ('keep@x');");
  assert.notEqual(run(bad, ['snapshot-in'], out.stdout).status, 0);
  assert.equal(sql(path.join(bad, 'data/quantpocket.db'), 'SELECT email FROM users;').stdout.trim(), 'keep@x');
  // The backup server takes it.
  const got = run(back, ['snapshot-in'], out.stdout);
  assert.equal(got.status, 0, String(got.stderr));
  assert.equal(sql(path.join(back, 'data/quantpocket.db'), 'SELECT COUNT(*) FROM users;').stdout.trim(), '2');
  const info = replicaInfo(path.join(back, 'data/quantpocket.db'));
  assert.equal(info.users, 2); assert.ok(Date.parse(info.copiedAt) > Date.now() - 60e3);
  assert.equal(fs.readdirSync(path.join(back, 'data')).filter(f => /before-restore|incoming/.test(f)).length, 0, 'no copies pile up');
  // Demote: the old main becomes a backup; its own database is kept once by the next copy.
  assert.equal(run(main, ['demote']).status, 0);
  assert.match(fs.readFileSync(path.join(main, '.env'), 'utf8'), /^REPLICA=1$/m);
  const fin = run(main, ['snapshot-out', 'final']); assert.equal(fin.status, 0, 'the final copy of a planned switch');
  assert.equal(run(main, ['snapshot-in'], fin.stdout).status, 0);
  assert.equal(fs.readdirSync(path.join(main, 'data')).filter(f => /before-restore/.test(f) && !/-wal$/.test(f)).length, 1, 'kept once after the demote');
  fs.rmSync(root, { recursive: true, force: true });
});
