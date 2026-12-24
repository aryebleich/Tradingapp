// B-03: every test's result reaches the report, also when many files end at once under --test-force-exit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

test('no result is lost when the test processes are forced to end (test/setup.js)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-'));
  try {
    const files = Array.from({ length: 10 }, (_, k) => path.join(dir, `f${k}.test.mjs`));
    for (const f of files) fs.writeFileSync(f, "import { test } from 'node:test';\nfor (let i = 0; i < 60; i++) test('t' + i + ' ' + 'x'.repeat(400), () => {});\n");
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; // a run of its own, not a part of this one
    // The report goes to a file: Node doesn't load setup.js in the runner itself, whose own last lines a pipe can lose.
    const log = path.join(dir, 'report.tap'), out = fs.openSync(log, 'w');
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(path.resolve('test/setup.js')).href, '--test', '--test-force-exit', '--test-reporter=tap', '--test-concurrency=10', ...files], { env, stdio: ['ignore', out, 'inherit'], timeout: 60e3 });
    fs.closeSync(out);
    assert.equal(r.status, 0); assert.equal(/^# tests (\d+)$/m.exec(fs.readFileSync(log, 'utf8'))?.[1], '600');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
