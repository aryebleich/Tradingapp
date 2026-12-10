// PERF-03, no page hangs or freezes: every API request has a time limit (reads 45 s, changes 2 minutes,
// with a message that a change may still have gone through), and the OFI lab's heavy analysis runs in
// a worker that gives the same answer as the page did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fetchWithin, READ_MS, WRITE_MS, TIMEOUT_READ, TIMEOUT_WRITE } from '../public/shed-retry.js';
import * as O from '../public/hfofi.js';

test('a request that never answers gives up with a clear message; a quick one is untouched', async () => {
  assert.equal(READ_MS, 45e3); assert.equal(WRITE_MS, 120e3);
  let signal;
  const never = (url, init) => { signal = init.signal; return new Promise(() => {}); };
  await assert.rejects(fetchWithin('/api/x', {}, { ms: 20, fetcher: never }), e => e.timeout === true && e.message === TIMEOUT_READ);
  assert.equal(signal.aborted, true, 'the request is cancelled, not left open');
  await assert.rejects(fetchWithin('/api/x', { method: 'POST' }, { ms: 20, write: true, fetcher: never }), e => e.message === TIMEOUT_WRITE && /may still have gone through/.test(e.message));
  const quick = async () => ({ ok: true, status: 200 });
  assert.deepEqual(await fetchWithin('/api/x', {}, { ms: 20, fetcher: quick }), { ok: true, status: 200 });
  await assert.rejects(fetchWithin('/api/x', {}, { ms: 50, fetcher: async () => { throw new Error('offline'); } }), /offline/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /await fetchWithin\('\/api' \+ path,/);
  assert.match(app, /write: method !== 'GET'/);
});

test('the OFI analysis runs in a worker with the same result, and the page falls back without one', async () => {
  const ticks = O.parseTicks(fs.readFileSync(new URL('../research/hf-ofi/data/sample.csv', import.meta.url), 'utf8'));
  const opts = { n: 10, hi: 0.8, lo: 0.2, inSample: 0.5, fee: 0.0001, slip: 1, tick: 1 };
  const sent = [];
  globalThis.self = { postMessage: m => sent.push(m) };
  await import('../public/workers/ofi-worker.js?t=' + Date.now());
  self.onmessage({ data: { id: 7, kind: 'analyze', ticks, opts } });
  assert.equal(sent[0].id, 7); assert.equal(sent[0].ok, true);
  assert.deepEqual(sent[0].out, O.analyze(ticks, opts));
  self.onmessage({ data: { id: 8, kind: 'parse', text: 'not,a,file', bytes: 10 } });
  assert.equal(sent[1].ok, false); assert.ok(sent[1].error);
  delete globalThis.self;
  const page = fs.readFileSync('public/pages/ofilab.js', 'utf8');
  assert.match(page, /new Worker\(new URL\('\.\.\/workers\/ofi-worker\.js', import\.meta\.url\), \{ type: 'module' \}\)/);
  assert.match(page, /offMain\('analyze', \{ ticks, opts \}, \(\) => O\.analyze\(ticks, opts\)\)/);
  assert.match(page, /W\.onerror = \(\) => \{ W = false;/);
});
