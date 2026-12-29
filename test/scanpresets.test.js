// SCAN-02 (registry S-04, S-05, S-06, S-07): one-tap scanner presets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SP = await import('../src/market/scanpresets.js');
const bars = (closes, vol = () => 1e6, hl = 0) => closes.map((c, i) => ({ c, h: c * (1 + hl), l: c * (1 - hl), v: vol(i) }));
const flat = (n, p = 100) => Array.from({ length: n }, () => p);

test('unusual volume: twice the 20-day average, and never without volume data', () => {
  const b = bars(flat(30), i => (i === 29 ? 3e6 : 1e6));
  const r = SP.check('unusual', b);
  assert.equal(r.match, true); assert.equal(r.relVol, 3); assert.match(r.why, /3× its 20-day average/);
  assert.equal(SP.check('unusual', bars(flat(30))).match, false);
  const noVol = flat(30).map(c => ({ c, v: NaN }));
  assert.deepEqual(SP.check('unusual', noVol), { price: 100, changePct: 0, match: false, reason: 'needs volume data' });
});

test('52-week high and range breakout', () => {
  const up = Array.from({ length: 260 }, (_, i) => 50 + i * 0.2);
  assert.equal(SP.check('high52', bars(up)).match, true);
  const down = [...up, ...flat(5, 40)];
  const r = SP.check('high52', bars(down)); assert.equal(r.match, false); assert.ok(r.offHighPct < -2);
  assert.equal(SP.check('high52', bars(up.slice(0, 60))).match, false, 'needs about half a year of history');
  // A tight 20-day range (about 2% wide), then a close above its top.
  const range = [...flat(30, 100).map((x, i) => x + (i % 2)), 104];
  const g = SP.check('range', bars(range, undefined, 0.002));
  assert.equal(g.match, true); assert.ok(g.rangePct <= 12);
  const wide = [...Array.from({ length: 30 }, (_, i) => (i % 2 ? 80 : 100)), 104];
  assert.equal(SP.check('range', bars(wide)).match, false, 'a wide range is not a breakout setup');
});

test('momentum: up 10% over 3 months with the averages in order', () => {
  const up = Array.from({ length: 220 }, (_, i) => 100 * 1.002 ** i);
  const r = SP.check('momentum', bars(up));
  assert.equal(r.match, true); assert.ok(r.roc3m >= 10);
  assert.equal(SP.check('momentum', bars(up.slice().reverse())).match, false);
  assert.equal(SP.check('momentum', bars(up.slice(0, 100))).match, false, 'needs the 200-day average');
});

test('penny stocks: under $5, with the money traded a day and thin ones flagged', () => {
  const thin = SP.check('penny', bars(flat(30, 2), () => 1e5));
  assert.equal(thin.match, true); assert.equal(thin.thin, true); assert.equal(thin.dollarVolume, 2e5); assert.match(thin.why, /thinly traded/);
  const liquid = SP.check('penny', bars(flat(30, 3), () => 2e6));
  assert.equal(liquid.thin, false);
  assert.equal(SP.check('penny', bars(flat(30, 8))).match, false);
  assert.match(SP.PRESETS.penny.note, /pump-and-dump/); assert.match(SP.PRESETS.penny.note, /spreads are wide/);
});

test('every preset has a risk note and none promises anything; matches come first', () => {
  for (const [k, P] of Object.entries(SP.PRESETS)) {
    assert.ok(P.name && P.about && P.note, k);
    assert.doesNotMatch(`${P.about} ${P.note}`, /guarantee|will rise|sure|can't lose/i, k);
  }
  const rows = SP.runPreset('unusual', { AAA: bars(flat(30)), BBB: bars(flat(30), i => (i === 29 ? 5e6 : 1e6)), CCC: [] });
  assert.deepEqual(rows.map(r => [r.symbol, r.match]), [['BBB', true], ['AAA', false], ['CCC', false]]);
  assert.throws(() => SP.check('nope', bars(flat(30))), /Unknown preset/);
});

test('the route and the page: one tap per preset, the note shown, free sees 5', () => {
  const sc = fs.readFileSync('src/market/scanner.js', 'utf8');
  assert.match(sc, /r\.post\('\/preset'/); assert.match(sc, /matches: paid \? matches : matches\.slice\(0, 5\)/);
  assert.match(sc, /c: r\.c, v: r\.v, t: r\.t/, 'volume is kept with the bars');
  // PRO-07: the page's ready-made scans run on the whole market (public/pages/scan.js, public/scan-core.js); this route stays for the apps.
  const pg = fs.readFileSync('public/pages/scan.js', 'utf8'); assert.match(pg, /Candidates, not recommendations\./); assert.match(pg, /P\.risk/);
});

test('AITOOLS-04: why it matched, the figures from the same bars, and the route and button', () => {
  const up = Array.from({ length: 260 }, (_, i) => 50 + i * 0.2);
  const b = up.map((c, i) => ({ o: c, h: c * 1.01, l: c * 0.99, c, v: i === 259 ? 3e6 : 1e6, t: `2026-12-0${(i % 5) + 1}T21:00:00Z` }));
  const w = SP.explain(b);
  assert.equal(w.relVol, 3); assert.equal(w.offHighPct, 0.2, "101.8 against the prior high of 101.6"); assert.equal(w.bar.close, 101.8); assert.equal(w.bar.volume, 3e6);
  assert.ok(w.sma50 > w.sma200);
  assert.match(w.lines.join(' '), /Volume 3× its 20-day average\./);
  assert.match(w.lines.join(' '), /Price above its 50-day average \([\d.]+\), which is above its 200-day/);
  assert.equal(SP.explain(b.slice(0, 10)), null);
  assert.equal(SP.explain(up.slice(0, 30).map(c => ({ c, v: NaN }))).relVol, null, 'no volume: no volume figure, nothing invented');
  assert.match(fs.readFileSync('src/market/scanner.js', 'utf8'), /r\.get\('\/why\/:symbol'/);
  const pg = fs.readFileSync('public/pages/scan.js', 'utf8');
  assert.match(pg, /data-why="\$\{esc\(r\.s\)\}" aria-expanded="false">Why\?<\/button>/); assert.match(pg, /H\.api\('\/scanners\/why\/' \+ encodeURIComponent/);
});
