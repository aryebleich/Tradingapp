// Leveraged ETF Opening Momentum Breakout on the server (LEV-01): whole days through tickUser with a
// simulated broker and simulated bars: the 9:15 ranking from 15-minute bars, the 9:45 selection, the entry
// limit order, the protective stop at the broker, the 15:00 flatten, the journal, restarts that never enter
// twice, the kill switch, events and half-days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, one, all } from '../src/core/db.js';
import { setSetting, getSetting } from '../src/core/settings.js';
import { nyAt, addDays } from '../src/core/time.js';
import { tickUser, kill, configFor, withEvents, firstFriday, nyMinute, summarize15, preRows, open15Rows, buildDays, startBacktest } from '../src/trading/levorb.js';
import * as L from '../public/levorb-core.js';

const DAY = '2026-12-10';
async function member(email) {
  const id = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', email, 'x', Date.now())).lastInsertRowid);
  return id;
}
// TQQQ today: a quiet opening range 100-101, a breakout at 9:50 on heavy volume, a run to `peak`, then a fade.
function tqqq({ peak = 106, fall = 99 } = {}) {
  const b = [];
  for (let m = 570; m < 585; m++) b.push({ m, o: 100.4, h: 101, l: 100, c: 100.6 + (m === 584 ? 0.2 : 0), v: 10000 });
  for (let m = 585; m < 590; m++) b.push({ m, o: 100.8, h: 100.95, l: 100.6, c: 100.9, v: 8000 });
  for (let m = 590; m < 595; m++) b.push({ m, o: 101 + (m - 590) * 0.3, h: 101.4 + (m - 590) * 0.3, l: 100.9 + (m - 590) * 0.3, c: 101.3 + (m - 590) * 0.3, v: 40000 });
  let px = b.at(-1).c;
  for (let m = 595; m < 960; m++) { px = m < 660 ? Math.min(peak, px + 0.05) : Math.max(fall, px - 0.06); b.push({ m, o: px, h: px + 0.05, l: px - 0.05, c: px, v: 9000 }); }
  return b;
}
const T = (day, m) => new Date(nyAt(day, m)).toISOString();
const priorDays = n => { const out = []; for (let d = addDays(DAY, -1); out.length < n; d = addDays(d, -1)) { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w && w < 6) out.push(d); } return out.reverse(); };
// Simulated Alpaca market data: 15-minute pre-market and opening bars, daily closes, TQQQ's 1-minute bars.
const tCache = new Map(), Tc = (d, m) => { const k = d + m; if (!tCache.has(k)) tCache.set(k, T(d, m)); return tCache.get(k); };
function fakeData(min1 = tqqq()) {
  const hist = priorDays(30), T = Tc;
  return {
    async bars(syms, { timeframe, start, end }) {
      const s0 = Date.parse(start), e0 = Date.parse(end), out = {};
      const put = (s, t, b) => { const ms = Date.parse(t); if (ms >= s0 && ms < e0) (out[s] ||= []).push({ t, ...b }); };
      for (const s of syms) {
        if (timeframe === '1Day') for (const d of hist) put(s, d + 'T05:00:00Z', { o: 400, h: 401, l: 399, c: s === 'QQQ' ? 400 : 100, v: 1e6 });
        if (timeframe === '15Min') for (const d of [...hist, DAY]) {
          const today = d === DAY;
          if (s === 'QQQ') for (let m = 240; m <= 540; m += 15) put(s, T(d, m), { o: 400, h: 404, l: 400, c: today ? 404 : 400, v: today ? 3000 : 1000 });
          else if (['SPY', 'SMH', 'IWM', 'XLK', 'XLF', 'XBI', 'GDX', 'XLE'].includes(s)) for (let m = 240; m <= 540; m += 15) put(s, T(d, m), { o: 100, h: 100, l: 100, c: 100, v: 1000 });
          if (s === 'TQQQ') put(s, T(d, 570), today ? { o: 100.4, h: 101, l: 100, c: 100.8, v: 300000, vw: 100.5 } : { o: 100, h: 100.5, l: 99.5, c: 100, v: 100000, vw: 100 });
        }
        if (timeframe === '1Min' && s === 'TQQQ') for (const b of min1) put(s, T(DAY, b.m), b);
      }
      return out;
    },
    async latest() { return { QQQ: { trade: { p: 404 } } }; },
  };
}
// A broker that fills against the last completed 1-minute bar, like the practice account.
function simBroker(min1 = tqqq(), { partial = false, cash = 100000 } = {}) {
  const sim = { m: 555, held: 0, cash, orders: new Map(), n: 0, placed: [] };
  const px = () => (min1.filter(b => b.m < sim.m).at(-1) || min1[0]).c;
  const fillIf = o => {
    if (o.status !== 'open') return;
    const p = px(), hit = o.type === 'limit' ? (o.side === 'buy' ? p <= o.limit : p >= o.limit) : o.type === 'stop' ? p <= o.stop : false;
    if (!hit) return;
    const q = partial && o.side === 'buy' && !o.filled ? Math.floor(o.qty / 2) : o.qty - o.filled;
    o.avg = ((o.avg || 0) * o.filled + p * q) / (o.filled + q); o.filled += q;
    sim.held += o.side === 'buy' ? q : -q; sim.cash += (o.side === 'buy' ? -1 : 1) * q * p;
    if (o.filled >= o.qty) o.status = 'filled';
  };
  sim.broker = {
    real: false,
    async place(o) {
      sim.placed.push({ ...o, m: sim.m });
      if (!o.type) { const p = px(); sim.held -= o.qty; sim.cash += o.qty * p; return { status: 'filled', price: p, qty: o.qty }; }
      const id = 'po' + ++sim.n, x = { id, side: o.side, type: o.type, qty: o.qty, limit: o.limit_price, stop: o.stop_price, filled: 0, status: 'open' };
      sim.orders.set(id, x); fillIf(x); return { id, status: x.status };
    },
    async status(id) { const o = sim.orders.get(id); fillIf(o); return { filled: o.filled, avg: o.avg || 0, final: o.status !== 'open', status: o.status }; },
    async cancel(id) { const o = sim.orders.get(id); if (o.status === 'open') o.status = 'cancelled'; },
    async replaceStop(id, qty, stop) { const o = sim.orders.get(id); if (o.status !== 'open') return null; o.qty = qty; o.stop = stop; return id; },
    async held() { return sim.held; },
    async summary() { return { equity: sim.cash + sim.held * px(), cash: sim.cash, positions: sim.held ? [{ symbol: 'TQQQ', qty: sim.held }] : [] }; },
  };
  return sim;
}
async function runDay(uid, sim, deps, from = 555, to = 912) {
  const out = [];
  for (let m = from; m <= to; m++) { sim.m = m; const r = await tickUser(uid, nyAt(DAY, m), deps); if (r) out.push({ m, ...r }); }
  return out;
}
const alerts = [];
const notify = async (id, msg) => { alerts.push(msg); };

test('LEV-01 server: events, minutes and the data summaries', () => {
  assert.equal(firstFriday('2026-12'), '2026-12-04');
  const cfg = withEvents(L.cleanConfig({}), true, '2026-12-01', '2026-12-31');
  assert.ok(cfg.events.some(e => e.date === '2026-12-09' && e.type === 'FOMC'));
  assert.ok(cfg.events.some(e => e.date === '2026-12-04' && e.type === 'NFP'));
  assert.equal(withEvents(L.cleanConfig({}), false, '2026-12-01', '2026-12-31').events.length, 0);
  assert.deepEqual(nyMinute(T(DAY, 570)), { day: DAY, m: 570 });
  assert.deepEqual(nyMinute(T('2026-07-01', 555)), { day: '2026-07-01', m: 555 }); // summer time
});

test('LEV-01 server: a whole paper day: ranking, selection, entry, stop at the broker, management, 15:00 flatten, journal', async () => {
  const uid = await member('lev1@example.com'), sim = simBroker();
  await setSetting(uid, 'levorb', { enabled: true });
  const deps = { broker: sim.broker, data: fakeData(), vix: new Map([['2026-12-09', 18]]), notify };
  await runDay(uid, sim, deps);
  const row = await one('SELECT * FROM levorb_days WHERE user_id = ? AND day = ?', uid, DAY), S = JSON.parse(row.state);
  assert.equal(row.account, 'paper');
  assert.equal(S.sel.etf, 'TQQQ');
  assert.ok(S.log.some(l => l.kind === 'premarket' && /QQQ gap \+1\.00% x vol 3\.00 -> TQQQ/.test(l.msg)), 'pre-market ranking from 15-minute bars');
  const buy = sim.placed.find(o => o.side === 'buy');
  assert.equal(buy.type, 'limit'); assert.ok(buy.limit_price > 0, 'never a market buy');
  const stop = sim.placed.find(o => o.type === 'stop');
  assert.ok(stop && stop.m <= buy.m + 1, 'the protective stop right after the fill');
  assert.equal(S.trades.length >= 1, true);
  assert.equal(S.pos, null); assert.equal(sim.held, 0, 'flat at the broker');
  assert.ok(S.verified); assert.ok(!S.log.some(l => /Not flat/.test(l.msg)));
  assert.ok(!sim.placed.some(o => o.m > 900 && o.side === 'buy'), 'nothing bought after 15:00');
  const j = await all('SELECT * FROM levorb_journal WHERE user_id = ?', uid);
  assert.equal(j.length, S.trades.length); assert.equal(j[0].etf, 'TQQQ'); assert.ok(j[0].r != null && j[0].exit_reason);
  assert.ok(alerts.some(a => /bought \d+ TQQQ/.test(a)), 'entry alert');
  assert.ok(alerts.some(a => /exit TQQQ/.test(a)), 'exit alert');
  // A later tick does nothing more: the day is closed.
  const n = sim.placed.length; sim.m = 913; await tickUser(uid, nyAt(DAY, 913), deps); assert.equal(sim.placed.length, n);
});

test('LEV-01 server: a restart in the middle of the day never enters twice, and partial fills add up', async () => {
  const uid = await member('lev2@example.com'), sim = simBroker(tqqq(), { partial: true });
  await setSetting(uid, 'levorb', { enabled: true });
  const deps = { broker: sim.broker, data: fakeData(), vix: new Map(), notify };
  await runDay(uid, sim, deps, 555, 600);
  // The same minutes again (a second process, or a restart replaying them): no new orders.
  const n = sim.placed.filter(o => o.side === 'buy').length;
  await runDay(uid, sim, deps, 596, 600);
  assert.equal(sim.placed.filter(o => o.side === 'buy').length, n);
  const S = JSON.parse((await one('SELECT state FROM levorb_days WHERE user_id = ?', uid)).state);
  assert.ok(S.pos, 'in a position'); assert.equal(S.pos.qty, sim.held, 'the state matches the broker after the partial fill');
  assert.ok(S.log.some(l => /VIX not available: half size/.test(l.msg)), 'unknown VIX: half size');
  await runDay(uid, sim, deps, 601, 912);
  assert.equal(sim.held, 0);
});

test('LEV-01 server: the kill switch cancels, flattens and turns the strategy off', async () => {
  const uid = await member('lev3@example.com'), sim = simBroker();
  await setSetting(uid, 'levorb', { enabled: true, mode: 'live', liveConfirmed: true, account: 'alpaca' });
  const deps = { broker: sim.broker, data: fakeData(), vix: new Map(), notify };
  await runDay(uid, sim, deps, 555, 610);
  // Live was asked for but the site's gate is off: the day ran on paper and said why.
  const row = await one('SELECT account, state FROM levorb_days WHERE user_id = ?', uid);
  assert.equal(row.account, 'paper'); assert.ok(JSON.parse(row.state).log.some(l => /turned off for the site: running on paper/.test(l.msg)));
  assert.ok(sim.held > 0);
  sim.m = 611;
  const k = await kill(uid, { broker: sim.broker, notify, t: nyAt(DAY, 611) });
  assert.equal(k.flat, true); assert.equal(sim.held, 0);
  assert.ok([...sim.orders.values()].every(o => o.status !== 'open'), 'every order cancelled');
  const c = await configFor(uid); assert.equal(c.cfg.enabled, false); assert.equal(c.cfg.mode, 'paper'); assert.equal(c.cfg.liveConfirmed, false);
  const before = sim.placed.length; await runDay(uid, sim, deps, 612, 700); assert.equal(sim.placed.length, before, 'nothing new after the kill');
});

test('LEV-01 server: an FOMC day and a half-day are no-trade days', async () => {
  const uid = await member('lev4@example.com'), sim = simBroker();
  await setSetting(uid, 'levorb', { enabled: true, events: [{ date: DAY, type: 'FOMC' }] });
  await runDay(uid, sim, { broker: sim.broker, data: fakeData(), vix: new Map(), notify }, 555, 600);
  assert.equal(sim.placed.length, 0);
  const S = JSON.parse((await one('SELECT state FROM levorb_days WHERE user_id = ?', uid)).state);
  assert.ok(S.log.some(l => l.kind === 'notrade' && /FOMC/.test(l.msg)));
  const u2 = await member('lev5@example.com');
  await setSetting(u2, 'levorb', { enabled: true });
  const r = await tickUser(u2, nyAt('2026-11-27', 560), { broker: sim.broker, data: fakeData(), vix: new Map(), notify }); // the day after Thanksgiving
  assert.ok(r.state.log.some(l => /Half-day/.test(l.msg)));
});

test('LEV-01 server: the backtest builds its days from the same data and runs the same engine', async () => {
  const uid = await member('lev6@example.com');
  const cfg = L.cleanConfig({});
  const days = await buildDays(cfg, { from: DAY, to: DAY, deps: { data: fakeData(), vix: new Map([['2026-12-09', 18]]) } });
  assert.equal(days.length, 1); assert.equal(days[0].pre.find(r => r.u === 'QQQ').prevClose, 400);
  assert.ok(days[0].bars.TQQQ.length > 300, '1-minute bars of the selected ETF');
  const r = L.backtest(days, cfg);
  assert.equal(r.journal[0].etf, 'TQQQ'); assert.ok(r.stats.trades >= 1);
  // Summaries agree with what the live run uses.
  const sum = summarize15(await fakeData().bars(['QQQ', 'TQQQ'], { timeframe: '15Min', start: T('2026-10-01', 0), end: T(DAY, 600) }), cfg);
  assert.equal(preRows(DAY, sum, { QQQ: [{ day: '2026-12-09', c: 400 }] }, cfg).find(x => x.u === 'QQQ').avgVol, 21000);
  assert.equal(open15Rows(DAY, sum, ['TQQQ'], cfg).TQQQ.avgV, 100000);
  await setSetting(uid, 'levorb', {});
  await startBacktest(uid, { years: 2 }, { data: fakeData(), vix: new Map(), wait: true });
  const bt = await getSetting(uid, 'levorb_bt', null);
  assert.ok(bt && bt.stats && Array.isArray(bt.byMonth), JSON.stringify(bt).slice(0, 200));
});
