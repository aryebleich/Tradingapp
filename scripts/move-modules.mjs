// Moves server modules into folders and rewrites every reference to them (docs/CODE_STRUCTURE.md).
//   node scripts/move-modules.mjs src/payments.js=src/billing/payments.js [more old=new ...] [--dry]
// What it rewrites, across every file git tracks:
//  - relative specifiers in .js/.mjs ("./x.js", "../src/x.js" in import, import(), new URL, readFile):
//    resolved from the file's old folder, written again from its new folder, so moved files keep
//    their own imports working too;
//  - repo-root paths ("src/x.js") anywhere: docs, workflows, tests that read a file, the registry.
// Then run npm test and node scripts/clean-check.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2), dry = args.includes('--dry');
const moves = new Map(args.filter(a => a.includes('=')).map(a => a.split('=').map(p => path.normalize(p))));
if (!moves.size) { console.error('usage: node scripts/move-modules.mjs old=new [...] [--dry]'); process.exit(2); }
for (const [o, n] of moves) {
  if (!fs.existsSync(path.join(root, o))) throw new Error(`${o} does not exist`);
  if (fs.existsSync(path.join(root, n))) throw new Error(`${n} already exists`);
}
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && !f.startsWith('node_modules/') && fs.existsSync(path.join(root, f)));
const TEXT = /(\.(js|mjs|cjs|md|yml|yaml|json|html|sh|txt|css|py)|^\.env\.example)$/;
const where = f => moves.get(f) || f; // a file's path after the move
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rel = (fromDir, to) => { let r = path.relative(fromDir, to).split(path.sep).join('/'); return r.startsWith('.') ? r : './' + r; };

let changed = 0;
for (const f of files.filter(x => TEXT.test(x))) {
  const abs = path.join(root, f); let s = fs.readFileSync(abs, 'utf8'); const before = s;
  if (/\.(js|mjs|cjs)$/.test(f)) {
    // Relative specifiers: resolve against the old folder, rewrite against the new one.
    const oldDir = path.dirname(f), newDir = path.dirname(where(f));
    s = s.replace(/(['"`])(\.\.?\/[^'"`\n]*?)\1/g, (m, q, spec) => {
      const target = path.normalize(path.join(oldDir, spec));
      // A "./src/x.js" that is not next to this file is a path from the repo root (a test that
      // spawns node in the repo folder, for example): keep it relative to the root.
      const fromRoot = path.normalize(spec);
      if (!files.includes(target) && !moves.has(target) && moves.has(fromRoot)) return q + './' + moves.get(fromRoot).split(path.sep).join('/') + q;
      if (!moves.has(target) && !(moves.has(f) && files.includes(target))) return m;
      if (!moves.has(target) && oldDir === newDir) return m;
      const next = rel(newDir, where(target));
      return next === spec ? m : q + next + q;
    });
  }
  // Repo-root paths (docs, workflows, tests reading a file): "src/x.js" not preceded by a path character.
  // Also with a leading ./ or ../ (a workflow step that cd's into public/ and copies ../src/x.js).
  for (const [o, n] of moves) s = s.replace(new RegExp(`(^|[^\\w./-])((?:\\.\\.?/)*)${esc(o)}(?![\\w-])`, 'gm'), `$1$2${n}`);
  if (s !== before) { changed++; if (!dry) fs.writeFileSync(abs, s); else console.log('would change', f); }
}
for (const [o, n] of moves) {
  if (dry) { console.log('would move', o, '->', n); continue; }
  fs.mkdirSync(path.join(root, path.dirname(n)), { recursive: true });
  execFileSync('git', ['mv', o, n], { cwd: root });
}
console.log(`${dry ? 'would rewrite' : 'rewrote'} ${changed} files; ${dry ? 'would move' : 'moved'} ${moves.size}`);
