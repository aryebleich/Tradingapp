// IV rank and percentile (OPT-01): the 30-day at-the-money IV, rank and percentile against the stored
// history (only with enough days), realized volatility, the store, and the desk strip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { iv30, ivStats, realizedVol, MIN_DAYS, record, history, deskIv } from '../src/trading/ivhistory.js';
import { ivStrip } from '../public/pages/optionsdesk.js';

const t = Date.parse('2026-12-10T15:00:00Z');
const day = n => new Date(t + n * 864e5).toISOString().slice(0, 10);
const chain = [
  { expiration: day(8), strike: 100, type: 'call', iv: 0.5 }, { expiration: day(8), strike: 100, type: 'put', iv: 0.52 },
  { expiration: day(29), strike: 95, type: 'call', iv: 0.35 }, { expiration: day(29), strike: 100, type: 'call', iv: 0.3 },
  { expiration: day(29), strike: 100, type: 'put', iv: 0.32 }, { expiration: day(29), strike: 105, type: 'put', iv: 0.4 },
  { expiration: day(60), strike: 100, type: 'call', iv: 0.28 }, { expiration: day(2), strike: 100, type: 'call', iv: 0.9 },
];

test('the 30-day at-the-money IV: the expiration nearest 30 days, the strike nearest the price, call and put averaged', () => {
  const v = iv30(chain, 101, t);
  assert.equal(v.expiration, day(29)); assert.equal(v.strike, 100); assert.equal(v.iv, 31);
  // Percent input stays percent; nothing usable gives null.
  assert.equal(iv30([{ expiration: day(30), strike: 50, type: 'call', iv: 42 }], 50, t).iv, 42);
  assert.equal(iv30([], 100, t), null); assert.equal(iv30(chain, 0, t), null);
  // Expirations under a week are never used (they swing too much near expiry).
  assert.equal(iv30([{ expiration: day(2), strike: 100, type: 'call', iv: 0.9 }], 100, t), null);
});

test('rank and percentile need at least MIN_DAYS days of history', () => {
  const few = Array.from({ length: MIN_DAYS - 1 }, (_, i) => ({ day: day(-i - 1), iv: 20 + i }));
  const s = ivStats(few, 30);
  assert.equal(s.enough, false); assert.equal(s.rank, null); assert.equal(s.percentile, null); assert.equal(s.days, MIN_DAYS - 1);
  // 40 days from 20% to 59%: today 30% → rank (30-20)/(59-20) = 25.6; 10 days below → percentile 25.
  const h = Array.from({ length: 40 }, (_, i) => ({ day: day(-i - 1), iv: 20 + i }));
  const r = ivStats(h, 30);
  assert.equal(r.enough, true); assert.equal(r.rank, 25.6); assert.equal(r.percentile, 25); assert.equal(r.low, 20); assert.equal(r.high, 59);
  // A new high is rank 100; a flat history is 50.
  assert.equal(ivStats(h, 80).rank, 100);
  assert.equal(ivStats(Array.from({ length: 30 }, (_, i) => ({ day: day(-i), iv: 25 })), 25).rank, 50);
  // Only the last 252 days count.
  const long = Array.from({ length: 400 }, (_, i) => ({ day: day(-400 + i), iv: i < 148 ? 90 : 20 + (i % 10) }));
  assert.equal(ivStats(long, 25).days, 252); assert.ok(ivStats(long, 25).high < 90);
});

test('realized volatility from daily closes', () => {
  assert.equal(realizedVol([100, 101], 30), null);
  const flat = Array(40).fill(100); assert.equal(realizedVol(flat), 0);
  // Alternating +1% / -1%: daily sd ≈ 1.01% → about 16% a year.
  const alt = [100]; for (let i = 0; i < 40; i++) alt.push(alt.at(-1) * (i % 2 ? 0.99 : 1.01));
  const v = realizedVol(alt); assert.ok(v > 15 && v < 17.5, String(v));
});

test('the store: one value per symbol and day, latest wins; the desk records and reads it', async () => {
  await record('ZZIV', 30, '2026-12-01'); await record('ZZIV', 33, '2026-12-01'); await record('ZZIV', 28, '2026-12-02'); await record('ZZIV', 0, '2026-12-03');
  const h = await history('ZZIV');
  assert.deepEqual(h.map(x => [x.day, x.iv]), [['2026-12-02', 28], ['2026-12-01', 33]]);
  const d = await deskIv('ZZIV2', chain, 101, t);
  assert.equal(d.iv30, 31); assert.equal(d.enough, false); assert.equal(d.days, 1); assert.equal(d.minDays, MIN_DAYS);
  assert.match(d.note, /not where the stock will go/);
});

test('the desk strip: building history, then rank and percentile', () => {
  assert.equal(ivStrip(null), '');
  assert.match(ivStrip({ iv30: 31, days: 3, minDays: 20, enough: false, note: 'n' }), /Building history: 3 of 20 days/);
  const html = ivStrip({ iv30: 31, days: 40, minDays: 20, enough: true, rank: 74.2, percentile: 80, low: 20, high: 45, realized30: 25, ivToRealized: 1.24, note: 'n' });
  assert.match(html, /IV rank<\/span><b class="warn">74/); assert.match(html, /IV percentile<\/span><b>80/); assert.match(html, /IV is 1\.24× realized/);
});

test('wired: the chain returns iv, the daily job runs after 3:45 PM on trading days', () => {
  assert.match(fs.readFileSync('src/trading/optionsdesk.js', 'utf8'), /iv: await \(await import\('\.\/ivhistory\.js'\)\)\.deskIv\(u, all\.contracts, S\)/);
  assert.match(fs.readFileSync('src/core/scheduler.js', 'utf8'), /n\.minutes >= 945 && trading && await claimOnce\('ivhistory:'/);
  assert.match(fs.readFileSync('src/core/db.js', 'utf8'), /CREATE TABLE IF NOT EXISTS iv_history/);
  assert.match(fs.readFileSync('public/pages/optionsdesk.js', 'utf8'), /\$\{ivStrip\(d\.iv\)\}/);
});
