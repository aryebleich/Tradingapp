// LOCK-01: writes in the same moment take turns. Before, all but one failed with "database is locked".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { serve } from './client.js';
const { tx, run, one, all, db } = await import('../src/core/db.js');
const { placeOrder, accountSummary } = await import('../src/trading/brokers.js');
let srv; before(async () => { srv = await serve(); await run('CREATE TABLE lock_t (x INTEGER)'); }); after(() => srv.close());
const tick = () => new Promise(r => setTimeout(r, 2));

test('transactions and single writes at once: all go through, in order, and a failed one leaves the line free', async () => {
  const r = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => (i % 4 === 3 ? run('INSERT INTO lock_t VALUES (?)', i)
    : tx(async t => { const n = (await t.one('SELECT COUNT(*) n FROM lock_t')).n; await tick(); await t.run('INSERT INTO lock_t VALUES (?)', i); assert.equal((await t.one('SELECT COUNT(*) n FROM lock_t')).n, n + 1, 'nobody else wrote'); if (i === 5) throw new Error('undo'); }))));
  assert.deepEqual(r.map((x, i) => x.status === 'rejected' && [i, x.reason.message]).filter(Boolean), [[5, 'undo']]);
  assert.deepEqual((await all('SELECT x FROM lock_t')).map(x => x.x), Array.from({ length: 20 }, (_, i) => i).filter(i => i !== 5));
});
test('reads do not wait for an open transaction', async () => {
  let let_go; const held = new Promise(r => { let_go = r; }), t = tx(async h => { await h.run('INSERT INTO lock_t VALUES (99)'); await held; });
  await tick(); assert.equal((await one('SELECT COUNT(*) n FROM lock_t WHERE x = 99')).n, 0); let_go(); await t; assert.equal((await one('SELECT COUNT(*) n FROM lock_t WHERE x = 99')).n, 1);
});
test('ten practice orders in the same moment all fill, and cash is spent once each', async () => {
  const c = srv.client(), u = await c.signup('lock@example.com'), was = (await accountSummary(u.id, 'paper')).cash;
  const r = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => placeOrder(u.id, 'paper', { symbol: 'SPY', side: 'buy', notional: 50 }, i % 2 ? 'web' : 'bot')));
  assert.deepEqual(r.map(x => x.reason?.message).filter(Boolean), []); assert.ok(Math.abs(was - (await accountSummary(u.id, 'paper')).cash - 500) < 0.01);
});
test('a lock held by another process is waited for, and the server goes on meanwhile', async () => {
  const file = (await db.execute('PRAGMA database_list')).rows[0].file;
  const code = `import { createClient } from '@libsql/client'; const d = createClient({ url: ${JSON.stringify('file:' + file)} }), t = await d.transaction('write'); await t.execute('INSERT INTO lock_t VALUES (107)'); console.log('locked'); setTimeout(async () => { await t.commit(); process.exit(0); }, 700);`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => p.stdout.once('data', r));
  // Reads go on all the while, and none fails when the writer starts on a fresh connection (LOCK-02).
  let beats = 0, reads = 0; const failed = [], beat = setInterval(() => { beats++; one('SELECT COUNT(*) n FROM lock_t').then(() => reads++, e => failed.push(e.message)); }, 5), t0 = Date.now(); await run('INSERT INTO lock_t VALUES (108)'); clearInterval(beat);
  assert.deepEqual(failed, []); assert.ok(reads > 0);
  assert.ok(Date.now() - t0 > 100, 'it waited'); assert.ok(beats >= 2, 'other work ran in between');
  assert.equal((await one('SELECT COUNT(*) n FROM lock_t WHERE x IN (107, 108)')).n, 2);
});
