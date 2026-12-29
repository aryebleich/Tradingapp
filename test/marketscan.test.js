// PRO-07: the whole-market scanner (docs/PRO_SPEC.md S-01 to S-20).
import test from 'node:test';
import assert from 'node:assert/strict';
const C = await import('../public/scan-core.js'), S = await import('../src/market/scanstate.js'), M = await import('../src/market/marketscan.js'), I = await import('../public/indicators.js');
const { nyAt, addDays, nyTime } = await import('../src/core/time.js'), { isTradingDay } = await import('../src/market/market-calendar.js');
const near = (a, b, e, m) => assert.ok(a != null && b != null && Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
const { serve } = await import('./client.js'), V = await import('../src/market/savedscans.js'), { run: sql, one } = await import('../src/core/db.js');
const srv = await serve(); test.after(() => srv.close());
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const days = (n, end) => { const out = []; let d = end; while (out.length < n) { if (isTradingDay(d)) out.unshift(d); d = addDays(d, -1); } return out; };
const walk = (n, end, p = 50, drift = 0) => days(n, end).map(d => { const o = p * (1 + (rnd() - 0.5) * 0.02), c = o * (1 + drift + (rnd() - 0.5) * 0.04); p = c; return { d, o, c, h: Math.max(o, c) * (1 + rnd() * 0.01), l: Math.min(o, c) * (1 - rnd() * 0.01), v: Math.round(1e6 * (0.5 + rnd())) }; });

test('today on top of last night\'s state gives the same numbers as the chart working through every bar', () => {
  for (let k = 0; k < 8; k++) {
    const b = walk(255, '2026-12-28', 40), f = S.figures(S.stateOf(b.slice(0, -1)), b.at(-1)), c = b.map(x => x.c), z = c.at(-1), last = a => a.at(-1), pct = (x, y) => (x / y - 1) * 100;
    near(f.rsi, last(I.compute('rsi', b, { length: 14 }).lines[0].values), 0.02, 'RSI'); near(f.atrPct, last(I.atr(b, 14)) / z * 100, 0.01, 'ATR');
    const m = I.compute('macd', b, {}).lines; near(f.macd, (last(m[0].values) - last(m[1].values)) / z * 100, 0.002, 'MACD');
    for (const n of [20, 50, 200]) near(f['sma' + n], pct(z, c.slice(-n).reduce((a, x) => a + x, 0) / n), 0.01, 'SMA ' + n);
    const hh = Math.max(...b.slice(-14).map(x => x.h)), ll = Math.min(...b.slice(-14).map(x => x.l)); near(f.stoch, (z - ll) / (hh - ll) * 100, 0.02, 'stochastic'); near(f.willr, (z - hh) / (hh - ll) * 100, 0.02, 'Williams');
    near(f.change1w, pct(z, c.at(-6)), 0.01, 'week'); near(f.change3m, pct(z, c.at(-64)), 0.01, '3 months'); near(f.high20, pct(z, Math.max(...b.slice(-21, -1).map(x => x.h))), 0.01, '20-day high');
    near(f.offHigh, pct(z, Math.max(...b.slice(-252).map(x => x.h))), 0.01, '52-week high'); const r = c.slice(-21).map((x, i, a) => (i ? Math.log(x / a[i - 1]) : 0)).slice(1), mean = r.reduce((a, x) => a + x, 0) / 20;
    near(f.hv20, Math.sqrt(r.reduce((a, x) => a + (x - mean) ** 2, 0) / 19) * Math.sqrt(252) * 100, 0.06, 'volatility'); near(f.relVol, b.at(-1).v / (b.slice(-21, -1).reduce((a, x) => a + x.v, 0) / 20), 0.01, 'relative volume');
  }
});
test('gaps, their filling, relative volume by time of day, and nothing invented when history is short', () => {
  const b = walk(255, '2026-12-28', 100), st = S.stateOf(b), pc = b.at(-1).c, f = S.figures(st, { o: pc * 1.1, h: pc * 1.12, l: pc * 1.05, c: pc * 1.06, v: st.v20 * 0.5 }, { share: 0.25 });
  near(f.gap, 10, 0.01, 'gap'); near(f.gapFilled, 50, 1, 'half filled'); near(f.relVol, 2, 0.02, 'half a day by a quarter of the day'); assert.equal(f.newHigh, +(pc * 1.12 > Math.max(...b.slice(-251).map(x => x.h))));
  const pre = S.figures(st, { o: pc * 0.95, h: pc * 0.95, l: pc * 0.95, c: pc * 0.95, v: null }, { pre: true }); near(pre.gap, -5, 0.01, 'before the open'); assert.equal(pre.volume, null); assert.equal(pre.newLow, null); assert.equal(pre.gapFilled, null);
  const young = S.figures(S.stateOf(b.slice(-40)), b.at(-1)); assert.equal(young.sma200, null); assert.equal(young.newHigh, null); assert.equal(young.offHigh, null); assert.equal(S.stateOf(b.slice(-10)), null);
  assert.equal(S.shareAt(null, 960), 1); assert.ok(S.shareAt(null, 600) < 0.2 && S.shareAt(null, 600) > 0.1); assert.equal(S.shareAt(null, 780, 780), 1); assert.equal(S.shareAt(null, 500), 0);
});
test('conditions: AND, OR, groups, and a missing figure is never a match', () => {
  const t = C.cleanTree({ all: [{ f: 'price', op: '>=', v: 5 }, { any: [{ f: 'rsi', op: '<=', v: '30' }, { cat: 'sector', in: ['Energy', 'Nonsense'] }] }] });
  assert.equal(C.meets(t, { price: 10, rsi: 25 }), true); assert.equal(C.meets(t, { price: 10, rsi: 45, sector: 'Energy' }), true); assert.equal(C.meets(t, { price: 10, rsi: null, sector: null }), false); assert.equal(C.meets(t, { price: 4, rsi: 25 }), false);
  assert.match(C.treeText(t), /^Price at least \$5\.00 AND \(RSI \(14\) at most 30 OR Sector: Energy\)$/);
  const s = C.cleanTree({ all: [{ f: 'price', op: '>=', v: 5 }, { rule: 'RSI(14) < 35' }] }); assert.equal(C.meets(s, { price: 9 }), undefined, 'still to be read'); assert.equal(C.meets(s, { price: 1 }), false); assert.equal(C.meets(s, { price: 9 }, () => true), true);
  for (const x of [{ f: 'constructor', op: '>=', v: 1 }, { f: 'price', op: '=', v: 1 }, { f: 'price', op: '>=', v: '' }, { f: 'price', op: '>=', g: 'rsi' }, { cat: '__proto__', in: [] }, { candle: 'toString' }, { ind: { tf: '3Min', a: { price: true }, op: 'above', b: { v: 1 } } }, { nope: 1 }]) assert.throws(() => C.cleanTree({ all: [x] }), { status: 400 }, JSON.stringify(x));
  assert.throws(() => C.cleanTree({ all: [{ any: [{ all: [{ any: [{ f: 'price', op: '>=', v: 1 }] }] }] }] }), /deep/); assert.throws(() => C.cleanTree({ all: Array(30).fill({ f: 'price', op: '>=', v: 1 }) }), /conditions/); assert.throws(() => C.cleanTree({ all: Array(7).fill({ rule: 'RSI(14) < 35' }) }), /price bars/);
});
test('every ready-made scan is valid with every setting, and every figure says how it is worked out', () => {
  for (const [id, P] of Object.entries(C.PRESETS)) { const sets = Object.entries(P.knobs).reduce((l, [k, [, o]]) => l.flatMap(x => o.map(v => ({ ...x, [k]: v[0] }))), [{}]); for (const k of sets) { const s = C.presetSpec(id, k, 0.2); assert.ok(C.conds(s.where).length, id); assert.ok(C.treeText(s.where)); assert.deepEqual(C.cleanSpec(s), s, `${id} survives a second cleaning`); } assert.ok(P.note.length > 20 && P.about); }
  assert.match(C.PRESETS.penny.risk, /extra risk/); for (const f of Object.values(C.FIELDS)) assert.ok(f.calc.length > 15, f.id);
});
test('a file for a spreadsheet: units in the headings, and a text can never run as a formula', () => {
  const csv = C.toCsv([{ s: 'ABC', name: '=HYPERLINK("x")', price: 5.5, change: -2, why: ['RSI (14) 28', 'a, b'] }], ['price', 'change'], ['Not advice.']); const l = csv.split('\n');
  assert.equal(l[0], 'Symbol,Name,Price ($),Change today (%),Why'); assert.equal(l[1], `ABC,"'=HYPERLINK(""x"")",5.5,-2,"RSI (14) 28; a, b"`); assert.equal(l[2], 'Not advice.');
});
test('alerts: the first look only remembers, then enter and leave, a pause per symbol, a daily limit and quiet hours', () => {
  const a = C.cleanAlert({ event: 'both', cooldown: 60, cap: 2, quietFrom: '22:00', quietTo: '07:00', via: ['push', 'fax'] }); assert.deepEqual(a.via, ['push']); let r = C.changes(null, ['A', 'B'], a, 0, 'd1'); assert.deepEqual([r.enter, r.leave], [[], []]);
  r = C.changes(r.state, ['B', 'C'], a, 1000, 'd1'); assert.deepEqual([r.enter, r.leave], [['C'], ['A']]); assert.match(C.alertText('Dips', r), /^C now matches "Dips"\. A no longer matches\.$/);
  r = C.changes(r.state, ['A', 'B', 'C'], a, 2000, 'd1'); assert.deepEqual(r.enter, [], 'A was named a second ago'); r = C.changes(r.state, ['D'], a, 3000, 'd1'); assert.deepEqual(r.enter, ['D']); r = C.changes(r.state, ['E'], a, 4000, 'd1'); assert.deepEqual(r.enter, []); assert.equal(r.held, true, 'the limit of the day'); r = C.changes(r.state, ['F'], a, 5000, 'd2'); assert.deepEqual(r.enter, ['F']);
  assert.equal(C.inQuiet(a, 23 * 60), true); assert.equal(C.inQuiet(a, 300), true); assert.equal(C.inQuiet(a, 600), false); assert.deepEqual(C.cleanTimes('09:45, 25:00 16:10'), ['09:45', '16:10']);
});
test('what is listed: common stock and funds, no warrants, preferred shares or over-the-counter names', () => {
  const u = M.universe([['ABC', 'Abc Inc. Common Stock', 'NASDAQ'], ['ABCW', 'Abc Inc. Warrants', 'NASDAQ'], ['OTCX', 'Otc Co', 'OTC'], ['PFDX', 'Bank 5.25% Preferred', 'NYSE'], ['SPY', 'SPDR S&P 500', 'ARCA'], ['EPD', 'Enterprise Common Units representing limited partner interests', 'NYSE'], ['X.WS', 'x', 'NYSE']].map(([symbol, name, exchange]) => ({ symbol, name, exchange, tradable: true })), { ABC: { cik: 9 } });
  assert.deepEqual(Object.keys(u), ['ABC', 'SPY', 'EPD']); assert.equal(u.ABC.name, 'Abc Inc.'); assert.equal(u.SPY.kind, 'fund'); assert.equal(u.ABC.cik, 9);
});
test('companies: sectors, and yearly figures with a real balance sheet and years of dividend growth', () => {
  assert.equal(S.sectorOfSic(2834), 'Health care'); assert.equal(S.sectorOfSic(7372), 'Technology'); assert.equal(S.sectorOfSic(6022), 'Financials'); assert.equal(S.sectorOfSic(6798), 'Real estate'); assert.equal(S.sectorOfSic(null), null);
  const y = S.yearly({ rev: { 1: 200 }, rev2: { 1: 180 }, revP: { 1: 100 }, revP2: {}, ni: { 1: 20 }, eq: { 1: 100 }, eps: { 1: 2 }, epsP: { 1: -1 }, sh: { 1: 10 }, cfo: { 1: 30e6 }, capex: { 1: 10e6 }, debtNon: { 1: 50 }, dps: [{ 1: 1.2 }, { 1: 1.1 }, { 1: 1.1 }] }, 1);
  assert.equal(y.revGrowth, 100); assert.equal(y.epsGrowth, undefined, 'no growth figure from a loss'); assert.equal(y.roe, 20); assert.equal(y.debtEquity, 0.5); assert.equal(y.fcf, 20); assert.equal(y.divYears, 1); assert.deepEqual(S.yearly({}, 5), {}); assert.equal(S.atPrice(y, 50).pe, 25); assert.equal(S.atPrice({ eps: -1 }, 50).pe, null);
});
test('options: totals, the usual spread near the price, and a rank only from 60 days of history', () => {
  const t = Date.UTC(2026, 11, 28), c = (strike, bid, ask, volume, iv = 0.3) => ({ symbol: 'X' + strike, type: 'call', strike, expiration: '2027-01-27', bid, ask, volume, iv, openInterest: 10 }), x = M.optionRead([c(100, 1.9, 2.1, 500), c(101, 0.95, 1.05, 900), c(200, 0, 0.5, 0)], 100, t);
  assert.equal(x.vol, 1400); assert.equal(x.oi, 30); near(x.spread, 10, 0.01, 'spread'); assert.equal(x.iv, 30); assert.deepEqual(x.top.map(k => k.strike), [101, 100]);
  assert.equal(M.ivRank(Array.from({ length: 59 }, (_, i) => ['d', i])), null); assert.equal(M.ivRank(Array.from({ length: 60 }, (_, i) => ['d', i])), 100);
});
test('the nightly build, today on top of it, a scan of everything, and conditions on bars for the rest', async () => {
  const day = '2026-12-28', day0 = '2026-12-24', now = nyAt(day, 660), raw = {}, names = ['UPP', 'DWN', 'FLT', 'THIN', 'SPLT', 'SPY'];
  for (const s of names) raw[s] = walk(260, day, s === 'THIN' ? 3 : 50, s === 'UPP' ? 0.004 : s === 'DWN' ? -0.004 : 0).map(b => ({ ...b, v: s === 'THIN' ? 900 : b.v }));
  const at = b => new Date(nyAt(b.d, 0)).toISOString(), bars = async (syms, o) => Object.fromEntries(syms.filter(s => raw[s] && o.timeframe === '1Day').map(s => [s, raw[s].filter(b => at(b) <= (o.end || '9')).map(b => ({ t: at(b), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }))]));
  const r = await M.build(nyAt(day, 500), { pause: 0, bars, assets: async () => names.map(s => ({ symbol: s, name: s === 'SPY' ? 'SPDR S&P 500 ETF' : s + ' Corp', exchange: 'NASDAQ', tradable: true })), ciks: async () => ({}), corporateActions: async () => ({ forward_splits: [{ symbol: 'SPLT', ex_date: day }] }) });
  assert.deepEqual([r.ok, r.day, r.n], [true, day0, 6]);
  const snapshots = async l => Object.fromEntries(l.map(s => { const b = raw[s].at(-1), p = raw[s].at(-2); return [s, { dailyBar: { t: at(b), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }, prevDailyBar: { t: at(p) }, latestTrade: { p: s === 'FLT' ? b.c * 1.2 : b.c, t: new Date(now - 60e3).toISOString() }, latestQuote: { bp: b.c * 0.999, ap: b.c * 1.001 } }]; }));
  const deps = { snapshots, bars }, run = (where, x = {}) => M.runScan(C.cleanSpec({ where, ...x }), { t: now, deps, limit: 50 });
  const all = await run({ all: [] }); assert.equal(all.total, 6); assert.equal(all.phase, 'open'); assert.equal(all.live, true);
  const m = await M.market(now, deps), flt = m.by.get('FLT'), b = raw.FLT; near(flt.change, (b.at(-1).c * 1.2 / b.at(-2).c - 1) * 100, 0.01, 'uses the latest trade'); near(flt.spread, 0.2, 0.01, 'spread'); assert.equal(m.by.get('SPLT').live, false, 'a stock on its split day keeps its last figures'); assert.equal(m.by.get('SPY').kind, 'fund');
  const up = await run({ all: [{ f: 'change3m', op: '>=', v: 10 }, { cat: 'kind', in: ['stock'] }] }); assert.ok(up.symbols.includes('UPP') && !up.symbols.includes('DWN')); assert.match(up.rows[0].why[0], /Change over 3 months/);
  const slow = await run({ all: [{ f: 'price', op: '>=', v: 0.01 }, { ind: { tf: '1Day', a: { price: true }, op: 'above', b: { id: 'sma', params: { length: 50 } } } }] }); assert.equal(slow.read.of, 6); for (const s of slow.symbols) assert.ok(m.by.get(s).sma50 > -25);
  const cnt = await M.runScan(C.cleanSpec({ where: { all: [{ f: 'price', op: '>=', v: 0.01 }, { candle: 'doji' }] } }), { t: now, deps, countOnly: true }); assert.deepEqual([cnt.total, cnt.toRead], [0, 6]);
  await assert.rejects(run({ all: [{ rule: 'Nonsense(' }] }), { status: 400 }); await assert.rejects(run({ all: [{ script: 'plot(close)' }] }), /alertcondition/);
  const few = await run({ all: [] }, { list: 'custom', symbols: 'UPP, DWN' }); assert.deepEqual([...few.symbols].sort(), ['DWN', 'UPP']);
  const br = M.breadthOf(m.rows); assert.equal(br.stocks, 5); assert.equal(br.up + br.down, 5);
  const shut = await M.market(nyAt('2026-12-27', 660), deps); assert.equal(shut.phase, 'closed'); assert.equal(shut.live, false); assert.equal(shut.day, day0);
});
test('bars: opening range, candle and trend line conditions wait for enough bars', () => {
  const t = nyAt('2026-12-28', 600), b = Array.from({ length: 6 }, (_, i) => ({ t: nyAt('2026-12-28', 570 + i * 5), o: 10, h: i < 3 ? 11 : 12, l: 9, c: i < 3 ? 10 : 11.5, v: 1 }));
  assert.equal(M.slowTest({ open: 15, dir: 'up' }, 'X', () => b, t), true); assert.equal(M.slowTest({ open: 15, dir: 'down' }, 'X', () => b, t), false); assert.equal(M.slowTest({ open: 15, dir: 'up' }, 'X', () => b.slice(0, 2), nyAt('2026-12-28', 580)), null);
  assert.equal(M.slowTest({ candle: 'doji', tf: '1Day' }, 'X', () => [], t), null); assert.equal(M.slowTest({ line: 'up' }, 'X', () => b, t), null); assert.equal(M.fullDay(nyAt('2026-12-28', 900)), '2026-12-24'); assert.equal(M.fullDay(nyAt('2026-12-28', 1040)), '2026-12-28'); assert.equal(nyTime(t).minutes, 600);
});

// ---------- saved scans ----------
test('when a saved scan is due: every N minutes in the session, set times, gaps from 4:00, crypto any time', () => {
  const s = x => ({ every_min: 60, last_run_at: null, times: null, spec: C.cleanSpec({ where: { all: [{ f: 'rsi', op: '<=', v: 30 }] } }), ...x }), d = '2026-12-28';
  assert.equal(V.due(s(), nyAt(d, 600)), true); assert.equal(V.due(s(), nyAt(d, 560)), false); assert.equal(V.due(s(), nyAt('2026-12-27', 600)), false); assert.equal(V.due(s({ last_run_at: nyAt(d, 570) }), nyAt(d, 600)), false);
  assert.equal(V.due(s({ spec: C.presetSpec('gap') }), nyAt(d, 245)), true); assert.equal(V.due(s({ spec: C.cleanSpec({ list: 'crypto' }) }), nyAt('2026-12-27', 600)), true);
  const t = s({ times: '["09:45","16:10"]' }); assert.equal(V.due(t, nyAt(d, 585)), true); assert.equal(V.due(t, nyAt(d, 584)), false); assert.equal(V.due(t, nyAt(d, 971)), true); assert.equal(V.due({ ...t, last_run_at: nyAt(d, 970) }, nyAt(d, 972)), false);
});
test('saving, limits, folders, copies, links, and nobody reads or changes another member\'s scan', async () => {
  const a = srv.client(), b = srv.client(); await a('/health'); await srv.client().signup('scan-admin@example.com'); await a.signup('scan-a@example.com'); await b.signup('scan-b@example.com');
  const spec = { list: 'mega', where: { all: [{ f: 'rsi', op: '<=', v: 30 }] } }, body = { name: 'Dips <b>', folder: 'Mine', spec, every: 5, alert: { event: 'both', cap: 3 } };
  const s = await a('/scanners/market/saved', body); assert.equal(s.status, 200, JSON.stringify(s.body)); let l = (await a('/scanners/market/saved')).body.scans; assert.equal(l[0].name, 'Dips b'); assert.equal(l[0].every, 60, 'the free plan checks hourly'); assert.equal(l[0].text, 'RSI (14) at most 30');
  assert.deepEqual((await a('/scanners')).body.scanners, [], 'the older list keeps only rule scanners'); const id = s.body.id;
  for (const [p, x, m] of [['', { ...body, name: 'x' }, 'PUT'], ['/copy', {}, 'POST'], ['/share', {}, 'POST']]) assert.equal((await b(`/scanners/market/saved/${id}${p}`, x, m)).status, 404);
  const code = (await a(`/scanners/market/saved/${id}/share`, {})).body.code; assert.match(code, /^[\w-]{16}$/); const sh = await b('/scanners/market/shared/' + code); assert.deepEqual(Object.keys(sh.body).sort(), ['name', 'spec', 'text']); await a(`/scanners/market/saved/${id}/share`, { on: false }); assert.equal((await b('/scanners/market/shared/' + code)).status, 404);
  assert.equal((await a(`/scanners/market/saved/${id}/copy`, {})).status, 200); assert.equal((await a('/scanners/market/saved', body)).status, 402, 'two on the free plan'); assert.equal((await a('/scanners/market/saved', { ...body, action: 'buy', account: 'live:1', notional: 50 })).status, 402);
  assert.equal((await a('/scanners/market/run', { spec: { where: { all: [{ f: 'price', op: '>=', v: 'x' }] } } })).status, 400); assert.equal((await a('/scanners/market/run', { spec: { list: 'market' } })).status, 200); assert.equal((await srv.client()('/scanners/market/saved')).status, 401);
  const w = await a('/scanners/market/words', { text: 'stocks up over 3% on twice their usual volume' }); assert.equal(w.status, 200, JSON.stringify(w.body)); assert.match(w.body.text, /Change today at least 3%/);
  const small = await a('/scanners/market/run', { spec: { list: 'custom', symbols: ['AAPL', 'MSFT'], where: { all: [] } } }); assert.equal(small.status, 200, JSON.stringify(small.body)); assert.equal(small.body.source, 'sample');
});
test('a saved scan tells the member when a stock enters or leaves, keeps quiet hours, and never alerts on missing prices', async () => {
  const s = await one("SELECT * FROM scanners WHERE name = 'Dips b'"), d = '2026-12-28', got = [], deps = { push: async (u, m) => got.push(['push', m.body]), inbox: async (u, m) => got.push(['inbox', m.body]), notify: { sendEmail: async () => got.push(['email']), sendSms: async () => {} } };
  await sql("UPDATE scanners SET active = 0 WHERE id <> ?", s.id); await sql('UPDATE scanners SET active = 1, alert = ? WHERE id = ?', JSON.stringify({ event: 'both', via: ['push', 'email'], cooldown: 15, cap: 9, quietFrom: '12:00', quietTo: '13:00' }), s.id);
  const go = (min, symbols, x = {}) => V.runSaved(nyAt(d, min), { ...deps, scan: async () => ({ total: symbols.length, symbols, rows: symbols.map(k => ({ s: k, price: 10, why: [] })), phase: 'open', ...x }) });
  assert.equal(await go(575, ['A']), 1); assert.equal(got.length, 0, 'the first look only remembers'); assert.equal(await go(580, ['A', 'B']), 0, 'not due yet'); await go(640, ['A', 'B']); assert.deepEqual(got.map(x => x[0]), ['push', 'email']); assert.match(got[0][1], /^B now matches "Dips b"\. A match is not a recommendation\.$/);
  got.length = 0; await go(701, [], { note: 'late' }); await go(762, ['B'], { partial: true }); assert.equal(got.length, 0, 'late or partial prices say nothing'); await go(765 + 60, ['B'], { unread: ['A'] }); assert.equal(got.length, 0, 'a stock that was not read has not left'); await go(890, ['B']); assert.equal(got[0][0], 'push'); assert.match(got[0][1], /^A no longer matches "Dips b"/);
  got.length = 0; await sql('UPDATE scanners SET last_run_at = NULL WHERE id = ?', s.id); await go(730, ['B', 'C']); assert.deepEqual(got.map(x => x[0]), ['inbox'], 'quiet hours: the inbox only'); assert.equal((await one('SELECT COUNT(*) n FROM scan_hits WHERE scanner_id = ?', s.id)).n, 2);
});
