// The repository root, found by walking up to package.json, so a module finds public/, research/,
// edge/ and the docs wherever it sits in src/ (modules move between folders: docs/CODE_STRUCTURE.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let dir = path.dirname(fileURLToPath(import.meta.url));
while (!fs.existsSync(path.join(dir, 'package.json')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
export const ROOT = dir;
export const fromRoot = (...parts) => path.join(ROOT, ...parts);
