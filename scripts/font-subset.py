#!/usr/bin/env python3
"""Smaller Inter files (PERF-02). Run once by hand when the font changes: pip install fonttools brotli,
then python3 scripts/font-subset.py SOURCE_DIR (SOURCE_DIR holds the original inter-latin.woff2 and
inter-latin-ext.woff2 from Google Fonts). The files in public/fonts/ are written over.

What changes, and what stays:
- The weight axis is limited to 400-800, the range site.css declares (the app uses 400 to 800).
- Only the layout features the app uses are kept: calt, ccmp, locl, tnum (tabular numbers), kern,
  mark and mkmk (accents). Hinting and extra name records are dropped.
- Every character stays: the subset uses the same unicode-range as each @font-face in site.css,
  so every supported language renders exactly as before (Yiddish and Hebrew use their own fonts).
"""
import io
import os
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEATURES = ['calt', 'ccmp', 'locl', 'tnum', 'kern', 'mark', 'mkmk']


def ranges(css, name):
    m = re.search(r"url\(fonts/%s\) format\('woff2'\);unicode-range:([^}]+)\}" % re.escape(name), css)
    out = []
    for part in m.group(1).replace(' ', '').replace('U+', '').split(','):
        a, _, b = part.partition('-')
        out += range(int(a, 16), int(b or a, 16) + 1)
    return out


def main(src):
    css = open(os.path.join(ROOT, 'public', 'site.css'), encoding='utf-8').read()
    for name in ['inter-latin.woff2', 'inter-latin-ext.woff2']:
        f = TTFont(os.path.join(src, name))
        f.flavor = None
        f = instancer.instantiateVariableFont(f, {'wght': (400, 800)})
        buf = io.BytesIO()  # saved and read back: the subsetter needs the instanced tables fully built
        f.save(buf)
        buf.seek(0)
        f = TTFont(buf)
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = FEATURES
        opts.hinting = False
        opts.name_IDs = [1, 2, 3, 4, 5, 6]
        opts.notdef_outline = True
        opts.desubroutinize = True
        s = subset.Subsetter(opts)
        s.populate(unicodes=ranges(css, name))
        s.subset(f)
        f.flavor = 'woff2'
        out = os.path.join(ROOT, 'public', 'fonts', name)
        f.save(out)
        print(name, os.path.getsize(os.path.join(src, name)), '->', os.path.getsize(out))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
