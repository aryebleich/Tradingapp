#!/usr/bin/env node
// A stand-in for Tesseract where it is not installed (CI): what the real one saw on good.jpg, and nothing for any other photo.
import fs from 'node:fs';
const a = fs.readFileSync(0), d = new URL('.', import.meta.url).pathname;
process.stdout.write(a.equals(fs.readFileSync(d + 'good.jpg')) ? fs.readFileSync(d + `good-${process.argv.includes('4') ? 4 : 6}.tsv`, 'utf8') : 'level\n');
