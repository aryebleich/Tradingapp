// docs/CODE_STRUCTURE.md: server modules live in domain folders; src/ itself takes no new files, every
// folder in the doc exists, and repo paths come from src/core/paths.js (never from ".." segments).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ROOT, fromRoot } from '../src/core/paths.js';

test('src/ has no loose modules; the domain folders exist', () => {
  const loose = fs.readdirSync('src').filter(f => /\.(js|mjs|json)$/.test(f));
  assert.deepEqual(loose, [], 'put new server modules in their domain folder (docs/CODE_STRUCTURE.md)');
  for (const d of ['billing', 'trading', 'market', 'ai', 'wealth', 'messaging', 'admin', 'core']) assert.ok(fs.statSync(`src/${d}`).isDirectory(), d);
  const doc = fs.readFileSync('docs/CODE_STRUCTURE.md', 'utf8');
  for (const d of fs.readdirSync('src')) assert.ok(doc.includes(`src/${d}/`), `docs/CODE_STRUCTURE.md does not describe src/${d}/`);
});

test('modules find the repo root wherever they sit', () => {
  assert.ok(fs.existsSync(fromRoot('package.json')) && fs.existsSync(fromRoot('public', 'app.html')), ROOT);
  const files = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.js') && f !== 'src/core/paths.js');
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /path\.(join|resolve)\(path\.dirname\(fileURLToPath\(import\.meta\.url\)\), '\.\.'\s*[,)]/, `${f}: use fromRoot() from src/core/paths.js`);
  }
});

test('the guards that name protected files follow them into src/core/', async () => {
  const { FORBIDDEN } = await import('../scripts/ai-grok.mjs');
  for (const f of ['src/core/keystore.js', 'src/core/keys-catalog.js', 'src/core/crypto.js']) assert.ok(FORBIDDEN.some(r => r.test(f)), f);
});

// A moved module must not leave a workflow, package script or deploy file pointing at its old path
// (the homepage deploy copied ../src/engine.js after the move and failed).
test('every src/ path named in workflows, package scripts and deploy files exists', () => {
  const files = execFileSync('git', ['ls-files', '.github', 'deploy', 'package.json', '.env.example'], { encoding: 'utf8' }).split('\n').filter(f => f && fs.existsSync(f) && fs.statSync(f).isFile());
  const missing = [];
  for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:^|[^\w./-])(?:\.\.?\/)*(src\/[\w/-]+\.m?js)\b/g)) if (!fs.existsSync(m[1])) missing.push(`${f}: ${m[1]}`);
  assert.deepEqual(missing, []);
});
