// Momentum Breakout on the paper account (MB-01, MB-04, MB-05): entries through the risk module, exits on
// the rules, the journal, the criteria locked while paper trading is on, and paper only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { run, all } from '../src/core/db.js';
import { runPaper, saveSettings, settingsFor, paperRecord, SOURCE } from '../src/trading/breakout.js';

const day = i => new Date(Date.UTC(2024, 0, 2) + i * 864e5).toISOString().slice(0, 10);
function series(last, { breakout = true } = {}) {
  const bars = [];
  for (let i = 0; i < 60; i++) { const c = 50 + Math.sin(i) * 0.8; bars.push({ t: day(i), o: c, h: c + 0.5, l: c - 0.5, c, v: 1.5e6 }); }
  if (breakout) bars.push({ t: day(60), o: 50.5, h: 52.4, l: 50.3, c: 52.2, v: 3e6 });
  for (const b of last) bars.push(b);
  return bars;
}

test('a paper run enters today\'s breakout through the risk module, then exits on the rules', async () => {
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'mb@example.com', 'x', Date.now())).lastInsertRowid);
  await saveSettings(uid, { paperOn: true, fRelStrength: false, fOverhead: false, indexFilter: false, fMarket: false, maxPositions: 1, minAvgVol: 1e6 });
  const orders = [];
  const place = async (u, account, o, source) => { orders.push({ account, ...o, source }); return { price: o.expectedPrice ?? 51 }; };
  const summary = async () => ({ equity: 100000, cash: 100000 });
  // Day 60: AAA and BBB break out; only one position is allowed, so the second is vetoed.
  const d1 = { data: { AAA: series([]), BBB: series([]) }, index: null, missing: [] };
  const r1 = await runPaper(uid, { loadData: async () => d1, placeOrder: place, summary, today: day(60) });
  assert.equal(r1.entries.length, 1); assert.equal(r1.vetoes.length, 1);
  assert.match(r1.vetoes[0].why.join(), /1 positions are already open/);
  assert.deepEqual([orders[0].account, orders[0].side, orders[0].source], ['paper', 'buy', SOURCE]);
  assert.ok(Number.isInteger(orders[0].qty) && orders[0].qty > 0);
  const sym = r1.entries[0].symbol;
  // Day 62: it closes back below the level: the rule exits it.
  const fall = [{ t: day(61), o: 52, h: 52.3, l: 51.6, c: 52, v: 2e6 }, { t: day(62), o: 51.5, h: 51.6, l: 50.9, c: 51, v: 2e6 }];
  const d2 = { data: { [sym]: series(fall) }, index: null, missing: [] };
  const r2 = await runPaper(uid, { loadData: async () => d2, placeOrder: async (u, a, o, s) => { orders.push({ account: a, ...o, source: s }); return { price: 51 }; }, summary, today: day(62) });
  assert.equal(r2.exits.length, 1); assert.equal(r2.exits[0].why, 'closed back below the level'); assert.ok(r2.exits[0].r < 0);
  assert.deepEqual([orders.at(-1).account, orders.at(-1).side], ['paper', 'sell']);
  const rec = await paperRecord(uid);
  assert.equal(rec.open.length, 0); assert.equal(rec.stats.trades, 1);
  const kinds = (await all('SELECT kind FROM breakout_journal WHERE user_id = ?', uid)).map(x => x.kind);
  for (const k of ['signal', 'veto', 'order', 'exit', 'run']) assert.ok(kinds.includes(k), k);
});

test('the success criteria are locked while paper trading is on, and unlocked when it is off', async () => {
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'mb2@example.com', 'x', Date.now())).lastInsertRowid);
  let s = await saveSettings(uid, { paperOn: true, cProfitFactor: 1.5, minTrades: 200 });
  assert.ok(s.lock); assert.equal(s.lock.criteria.cProfitFactor, 1.5);
  s = await saveSettings(uid, { paperOn: true, cProfitFactor: 1.0, minTrades: 10, lookback: 50 });
  assert.equal(s.settings.cProfitFactor, 1.5, 'cannot be loosened during the run'); assert.equal(s.settings.minTrades, 200); assert.equal(s.settings.lookback, 50);
  s = await saveSettings(uid, { paperOn: false, cProfitFactor: 1.0 });
  assert.equal(s.lock, null); assert.equal(s.settings.cProfitFactor, 1);
  assert.equal((await settingsFor(uid)).settings.margin, false);
});

// FIX-MB06B: a scan or study sent with looser criteria still uses the locked ones while paper is on.
test('a study or scan cannot loosen the locked criteria', async () => {
  const { settingsWith } = await import('../src/trading/breakout.js');
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'mb6b@example.com', 'x', Date.now())).lastInsertRowid);
  await saveSettings(uid, { paperOn: true, cProfitFactor: 1.5, cMaxDd: 15, minTrades: 200 });
  const s = await settingsWith(uid, { cProfitFactor: 1, cMaxDd: 80, minTrades: 10, lookback: 50 });
  assert.deepEqual([s.cProfitFactor, s.cMaxDd, s.minTrades, s.lookback], [1.5, 15, 200, 50], 'criteria locked, other settings can be tried');
  await saveSettings(uid, { paperOn: false });
  assert.equal((await settingsWith(uid, { cProfitFactor: 1 })).cProfitFactor, 1, 'free again once paper is off');
  assert.equal((await settingsWith(uid, 'junk')).lookback, 20);
});

test('the paper run stays on paper; real money only through the guarded live path; the routes, schedule and grouping are wired', () => {
  const src = fs.readFileSync('src/trading/breakout.js', 'utf8');
  assert.match(src, /export const runPaper = \(userId, deps = \{\}\) => runAccount\(userId, 'paper', deps\);/);
  // runAccount is called with another account only from runLive, where new entries need the live guard
  // (the gate and the day's credits) or are held; the scanner's Buy needs the gate for real money.
  assert.deepEqual([...src.matchAll(/runAccount\(([^)]*)\)/g)].map(m => m[1]).filter(a => !/^userId, 'paper'|^userId, account,|^id, 'paper'/.test(a)), ['user.id, acc, { ...deps, today }, opts']);
  assert.match(src, /canEnter: auto \? liveGuard\(user, live, today\) : async \(\) => \(\{ ok: false/);
  assert.match(src, /if \(real\) \{\n\s+if \(!legalGate\('liveStrategies'\)\) throw/);
  assert.doesNotMatch(src, /'alpaca'/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.use\('\/breakout'/);
  assert.match(fs.readFileSync('src/core/scheduler.js', 'utf8'), /m\.runDaily\(t, claimOnce\)/);
  assert.match(fs.readFileSync('src/trading/posstrategy.js', 'utf8'), /breakout: 'Momentum breakout'/);
  assert.match(fs.readFileSync('src/core/cpu-modules.js', 'utf8'), /\['breakout', new URL\('\.\.\/\.\.\/public\/breakout-core\.js'/);
});

test('MB-07: earnings dates come from SEC filings and the calendar, an estimate is marked, nothing is invented', async () => {
  const { loadEvents, needsEvents } = await import('../src/trading/breakout.js');
  const B = await import('../public/breakout-core.js');
  const s = B.cleanSettings({ earningsDays: 3, sectorMode: 'exclude', sectors: 'bank' });
  assert.equal(needsEvents(B.cleanSettings({})), false);
  assert.equal(await loadEvents(['AAA'], B.cleanSettings({})), null, 'no setting uses them: nothing is fetched');
  const ciks = async () => ({ AAA: { cik: 1 }, BBB: { cik: 2 }, CCC: { cik: 3 } });
  const subs = async cik => ({ 1: { sicDescription: 'Services-Prepackaged Software', filings: { recent: { filingDate: ['2026-08-01', '2026-05-01', 'bad'] } } },
    2: { sicDescription: 'National Commercial Banks', filings: { recent: { filingDate: ['2026-10-20'] } } }, 3: { filings: { recent: { filingDate: [] } } } }[+cik]);
  const off = { eventsEnabled: () => false };
  const ev = await loadEvents(['AAA', 'BBB', 'CCC', 'DDD'], s, { ciks, submissions: subs, events: off, today: '2026-12-11' });
  assert.deepEqual(ev.earnings.AAA.slice(0, 2), ['2026-05-01', '2026-08-01']);
  assert.ok(ev.earnings.AAA.at(-1) >= '2026-12-11', 'the estimate is in the future'); assert.ok(ev.estimated.includes('AAA'));
  assert.equal(ev.earnings.CCC, undefined); assert.equal(ev.earnings.DDD, undefined); assert.equal(ev.without, 2);
  assert.equal(ev.industry.BBB, 'National Commercial Banks'); assert.match(ev.source, /estimated/);
  // With the calendar: the announced date is used, not an estimate.
  const on = { eventsEnabled: () => true, earningsCalendar: async () => [{ symbol: 'AAA', date: '2026-12-15' }] };
  const ev2 = await loadEvents(['AAA'], s, { ciks, submissions: subs, events: on, today: '2026-12-11' });
  assert.equal(ev2.earnings.AAA.at(-1), '2026-12-15'); assert.deepEqual(ev2.estimated, []); assert.match(ev2.source, /Finnhub/);
});

// FIX-11: the runner and the backtest are one execution model. The same bars, run day by day through the
// runner (a stop order resting at the broker, sold at the run's price otherwise) give the backtest's trades.
test('FIX-11: the daily runner, run day by day, makes the same trades as the backtest on the same bars', async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const data = {};
  for (const sym of ['AAA', 'BBB', 'CCC', 'DDD', 'EEE']) {
    const bars = []; let c = 40 + rnd() * 20;
    for (let i = 0; i < 260; i++) {
      const pop = i > 40 && i % 37 === (sym.charCodeAt(0) % 7) * 3, drift = pop ? 0.045 : (rnd() - 0.49) * 0.03;
      const o = c * (1 + (rnd() - 0.5) * 0.01); c = c * (1 + drift);
      const h = Math.max(o, c) * (1 + rnd() * 0.012), l = Math.min(o, c) * (1 - rnd() * 0.012);
      bars.push({ t: day(i), o, h, l, c, v: (pop ? 4 : 0.8 + rnd() * 0.6) * 2e6 });
    }
    data[sym] = bars;
  }
  const cfg = { paperOn: true, entry: 'close', slipBps: 0, commTrade: 0, commShare: 0, lookback: 20, relVol: 1.5, minAvgVol: 1e6, fRelStrength: false, fOverhead: false, indexFilter: false, fMarket: false,
    maxPositions: 50, fTradesDay: false, scaleOutPct: 50, scaleOutR: 1, targetR: 3, trail: 'atr', trailAtr: 2.5, timeStopBars: 12, exitVolCollapse: true, earningsDays: 0, exitBeforeEarnings: false, riskPct: 0.5, maxPosPct: 10 };
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'fix11@example.com', 'x', Date.now())).lastInsertRowid);
  await saveSettings(uid, cfg);
  const { settings: s } = await settingsFor(uid);
  const bt = (await import('../public/breakout-core.js')).backtest(data, null, { ...s, startEquity: 1e9 });
  // The broker: market orders fill at the run's price (the day's close); a stop order fills during a later
  // day at the stop, or at the open after a gap below it.
  let d = 0; const bar = sym => data[sym][d];
  const orders = new Map(); let nid = 1;
  const check = o => { if (o.status === 'open' && day(d) > o.day) { const b = bar(o.symbol); if (b.l <= o.stop) Object.assign(o, { status: 'filled', price: Math.min(b.o, o.stop) }); } return o; };
  const stops = {
    place: async (u, symbol, qty, stop) => { orders.set(nid, { symbol, qty, stop, day: day(d), status: 'open' }); return nid++; },
    status: async (u, id) => check(orders.get(id)),
    cancel: async (u, id) => { const o = check(orders.get(id)); if (o.status !== 'open') return false; o.status = 'cancelled'; return true; },
  };
  const deps = { stops, summary: async () => ({ equity: 1e9, cash: 1e9 }), loadEvents: async () => null, placeOrder: async (u, a, o) => ({ price: bar(o.symbol).c }) };
  for (d = 40; d < 260; d++) {
    const cut = Object.fromEntries(Object.entries(data).map(([k, b]) => [k, b.slice(0, d + 1)]));
    await runPaper(uid, { ...deps, loadData: async () => ({ data: cut, index: null, missing: [] }), today: day(d) });
  }
  const rows = await all('SELECT * FROM breakout_trades WHERE user_id = ? ORDER BY entry_day, symbol', uid);
  const key = x => `${x.symbol} ${x.entryDay ?? x.entry_day} ${x.exitDay ?? x.exit_day ?? 'open'} ${x.why ?? ''}`;
  const runner = rows.map(key), back = bt.trades.filter(x => x.why !== 'end of the test').map(key);
  const stillOpen = bt.trades.filter(x => x.why === 'end of the test').map(x => `${x.symbol} ${x.entryDay} open `);
  assert.ok(back.length >= 5, `enough trades to compare (${back.length})`);
  assert.ok(new Set(bt.trades.map(x => x.why)).size >= 3, 'several kinds of exit: ' + [...new Set(bt.trades.map(x => x.why))]);
  assert.deepEqual(runner.sort(), [...back, ...stillOpen].sort());
  // The same prices, and R within rounding (the part taken off is a whole number of shares).
  for (const t of bt.trades.filter(x => x.why !== 'end of the test')) {
    const r = rows.find(x => x.symbol === t.symbol && x.entry_day === t.entryDay);
    assert.ok(Math.abs(r.entry - t.entry) < 1e-3 && Math.abs(r.exit - t.exit) < 1e-3, `${key(t)}: ${r.entry}/${r.exit} vs ${t.entry}/${t.exit}`);
    assert.ok(Math.abs(r.r - t.r) < 0.02, `${key(t)}: R ${r.r} vs ${t.r}`);
  }
});
