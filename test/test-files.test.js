// `npm test` runs with --test-force-exit: when a file awaits an import after its first test(), the runner can
// finish the tests it knows and end the process before the later ones are registered, and they are skipped
// without a word. It happened to 12 tests on a busy machine, so late imports are refused here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('no test file awaits an import after its first test', () => {
  const late = [];
  for (const f of fs.readdirSync('test').filter(x => x.endsWith('.test.js'))) {
    const lines = fs.readFileSync('test/' + f, 'utf8').split('\n'), first = lines.findIndex(l => l.startsWith('test('));
    lines.forEach((l, i) => { if (first >= 0 && i > first && /^(?:(?:const|let|var)\s[^=]*=\s*)?await\b/.test(l)) late.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(late, [], 'move these above the first test()');
});
