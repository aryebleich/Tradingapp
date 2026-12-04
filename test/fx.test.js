// Live-UI effects (public/fx.js): price flash only on a real change, count-up parsing, sparklines,
// the ticker tape symbols, and where each effect is wired in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const FX = await import('../public/fx.js');
const el = () => { const c = new Set(); return { classList: { add: x => c.add(x), remove: (...x) => x.forEach(y => c.delete(y)), contains: x => c.has(x) }, offsetWidth: 0, has: x => c.has(x) }; };

test('price flash: green up, red down, nothing when the price did not change', () => {
  globalThis.document = { body: { classList: { contains: () => false } } };
  try {
    const a = el(); assert.equal(FX.flash(a, 101, 100), true); assert.ok(a.has('flash-up'));
    const b = el(); assert.equal(FX.flash(b, 99, 100), true); assert.ok(b.has('flash-dn'));
    const c = el(); assert.equal(FX.flash(c, 100, 100), false); assert.ok(!c.has('flash-up') && !c.has('flash-dn'));
    assert.equal(FX.flash(el(), 100, NaN), false); assert.equal(FX.flash(el(), 100, 0), false);
    globalThis.document = { body: { classList: { contains: x => x === 'calm' } } };
    assert.equal(FX.flash(el(), 101, 100), false, 'Calm mode: no flash');
  } finally { delete globalThis.document; }
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /\.flash-up \{ animation: fx-up \.6s/); assert.match(css, /\.flash-dn \{ animation: fx-dn \.6s/);
});

test('count-up reads the number in a formatted value', () => {
  assert.deepEqual(FX.numberIn('+$1,234.50 (2.1%)'), { value: 1234.5, decimals: 2, commas: true, at: 2, len: 8 });
  assert.equal(FX.numberIn('-$12').value, 12);
  assert.equal(FX.numberIn('—'), null);
  assert.match(fs.readFileSync('public/fx.js', 'utf8'), /Math\.min\(ms, 480\)/, 'under 500 ms');
});

test('sparkline: a small labelled line, green when up, red when down, empty without data', () => {
  const up = FX.sparkline([10, 11, 12], { label: 'AAPL' });
  assert.match(up, /class="fx-spark up"/); assert.match(up, /aria-label="AAPL: up 20\.0%"/); assert.match(up, /<polyline points="/);
  assert.match(FX.sparkline([12, 11, 10]), /fx-spark dn/);
  assert.equal(FX.sparkline([5]), ''); assert.equal(FX.sparkline(null), '');
  assert.ok(!FX.sparkline([1, 2], { label: '<x>' }).includes('<x>'));
});

test('beam: one accent colour (never green or red), on the AI input, the tickets, Place order and the landing button', () => {
  const css = fs.readFileSync('public/theme.css', 'utf8');
  const beam = css.slice(css.indexOf('/* ---------- beam'), css.indexOf('/* ---------- price flash'));
  assert.ok(beam.length > 200); assert.doesNotMatch(beam, /--gr\b|--rd\b|--gr-|--rd-|\bgreen\b|\bred\b/);
  assert.match(beam, /conic-gradient/); assert.match(beam, /mask/); assert.match(beam, /blur\(/);
  const app = fs.readFileSync('public/app.js', 'utf8'), tr = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(app, /FX\.wireTicket\(t, FX\.orderReady\)/); assert.match(tr, /FX\.wireTicket\(H\.\$\('#ticket', view\), FX\.orderReady\)/);
  assert.match(app, /fx-beam fx-big fx-on/); assert.match(tr, /fx-beam fx-big fx-on/);
  assert.match(fs.readFileSync('public/pages/studio.js', 'utf8'), /chatin fx-beam fx-focus/);
  assert.match(fs.readFileSync('public/pages/studio.js', 'utf8'), /classList\.add\('fx-busy'\)/);
  const home = fs.readFileSync('public/index.html', 'utf8');
  assert.equal((home.match(/fx-beam/g) || []).length, 1, 'the landing page: only the main call to action');
});

test('ticker tape, live dot, toasts, alerts and skeletons are wired in', () => {
  assert.ok(FX.TAPE.includes('SPY') && FX.TAPE.length >= 8);
  assert.match(FX.tapeHtml(), /fx-tape/); assert.match(FX.liveDot(), /data-state="wait"/);
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /\.fx-tape:hover \.fx-track[^{]*\{ animation-play-state: paused/);
  assert.match(css, /translateX\(-50%\)/); // two copies of the row: a seamless loop
  assert.match(css, /\.fx-live\[data-state="off"\] i \{ background: var\(--warn[^}]*animation: none/);
  assert.match(css, /\.fx-toasts \{ position: fixed;[^}]*top:[^}]*right: 16px/);
  const fx = fs.readFileSync('public/fx.js', 'utf8'); assert.match(fx, /ms = 4000/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /FX\.orderToast\(r, opts\.body\)/); assert.match(app, /FX\.watchAlerts\(api/); assert.match(app, /FX\.countTo\(el, txt\)/);
  const tr = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(tr, /FX\.tapeHtml\(\)/); assert.match(tr, /FX\.sparkline\(/); assert.match(tr, /chartbox fx-loading/); assert.match(tr, /data-px>\$\{SK\}/);
  assert.match(fs.readFileSync('public/pages/simple.js', 'utf8'), /FX\.wireTape\(/);
});

test('command bar: "go to portfolio" finds the page', () => {
  assert.match(fs.readFileSync('public/pages/search.js', 'utf8'), /go\\s\*to\|goto\|open\|show/);
});
