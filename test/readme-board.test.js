// README-02: the private README's "Active work" and "Admin setup, most important first" come from the board,
// with no duplicates, and are replaced in place at every deploy (never added twice).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const A = await import('../src/admin/readme-auto.js');
const status = JSON.parse(fs.readFileSync('ai/status.json', 'utf8'));

test('active work: now, the next five, waiting; each task once', () => {
  const dup = { ...status, queue: { ...status.queue, ready: [...status.queue.ready, ...status.queue.ready.slice(0, 2)] } };
  const [work] = A.boardSections(dup);
  const ids = [...work.md.matchAll(/^- \*\*([A-Z0-9-]+)\*\*/gm)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'no task listed twice');
  assert.ok(ids.length <= (status.queue.active.length + status.queue.paused.length + 5 + status.queue.blocked.length));
  for (const l of work.md.split('\n').filter(x => x.startsWith('- **'))) assert.ok(l.length < 240, 'short lines');
});

test('admin setup: every owner item ranked, most important first, each once', () => {
  const [, setup] = A.boardSections({ ...status, owner: [...status.owner, status.owner[0]] });
  const ids = [...setup.md.matchAll(/^\d+\. \*\*(OWN-\d+)\*\*/gm)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const o of status.owner) assert.ok(A.OWNER_RANK.includes(o.id), `${o.id}: add it to OWNER_RANK in src/admin/readme-auto.js`);
  assert.deepEqual(ids, A.OWNER_RANK.filter(id => ids.includes(id)), 'in the ranked order');
});

test('merged into the README once, and replaced in place the next time', () => {
  const b = A.boardSections(status);
  const once = A.mergeSections('# README\n\nMy notes.\n', null, b);
  assert.equal(once.split('<!-- auto:active-work -->').length, 2);
  assert.ok(once.indexOf('## What you need to do') < once.indexOf('## Active work') && once.indexOf('## Active work') < once.indexOf('## Admin setup, most important first'), 'after the checklist, in order');
  const changed = A.boardSections({ ...status, queue: { ...status.queue, active: [] } });
  const twice = A.mergeSections(once, null, changed);
  assert.equal(twice.split('<!-- auto:active-work -->').length, 2, 'not added a second time');
  assert.match(twice, /My notes\./, 'the owner\'s own text stays');
});
