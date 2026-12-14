// Momentum breakout with real money (MB-10): the checks before turning it on, the Admin gate, the plan,
// the tested settings, credits once per day that opens trades, exits that always run, and smaller size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, one } from '../src/core/db.js';
import { setSetting } from '../src/core/settings.js';
import { setLegalGate } from '../src/core/legal-gates.js';
import { balance } from '../src/billing/credits.js';
import { saveSettings, settingsFor, liveChecks, liveFor, runLive, runPaper, sigOf, paperRecord } from '../src/trading/breakout.js';

const day = i => new Date(Date.UTC(2024, 0, 2) + i * 864e5).toISOString().slice(0, 10);
function series(last = []) {
  const bars = [];
  for (let i = 0; i < 60; i++) { const c = 50 + Math.sin(i) * 0.8; bars.push({ t: day(i), o: c, h: c + 0.5, l: c - 0.5, c, v: 1.5e6 }); }
  bars.push({ t: day(60), o: 50.5, h: 52.4, l: 50.3, c: 52.2, v: 3e6 });
  return bars.concat(last);
}
const SET = { paperOn: true, fRelStrength: false, fOverhead: false, indexFilter: false, fMarket: false, maxPositions: 3, minAvgVol: 1e6 };
const summary = async () => ({ equity: 100000, cash: 100000 });
async function member(email, plan = 'pro') {
  const id = Number((await run('INSERT INTO users (email, pass_hash, created_at, plan, plan_status) VALUES (?, ?, ?, ?, ?)', email, 'x', Date.now(), plan, 'active')).lastInsertRowid);
  return one('SELECT * FROM users WHERE id = ?', id);
}

test('MB-10: only the site gate and a day of credits are required; no plan, backtest or paper trades', async () => {
  const u = await member('live1@example.com', 'free');
  await saveSettings(u.id, SET);
  let c = await liveChecks(u, { accounts: [] });
  assert.deepEqual(c.checks.map(x => x.k), ['gate', 'credits']);
  assert.deepEqual(c.checks.filter(x => !x.ok).map(x => x.k), ['gate']);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  c = await liveChecks(u, { accounts: [{ id: 'alpaca-live', name: 'Live' }] });
  assert.equal(c.ready, true, 'the free plan, no backtest and no paper trades');
  await run('UPDATE credit_state SET monthly_left = 0, bought = 0 WHERE user_id = ?', u.id);
  assert.deepEqual((await liveChecks(u, { accounts: [] })).checks.filter(x => !x.ok).map(x => x.k), ['credits']);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', false);
});

test('MB-10: a live day costs credits once, size is scaled down, and without credits only exits run', async () => {
  const u = await member('live3@example.com');
  await saveSettings(u.id, SET);
  const { settings } = await settingsFor(u.id);
  await setSetting(u.id, 'breakout_live', { on: true, account: 'alpaca-live', scalePct: 25, since: day(60), sig: sigOf(settings) });
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  const orders = [], place = async (uid, account, o) => { orders.push({ account, ...o }); return { price: o.expectedPrice ?? 51 }; };
  const before = (await balance(u)).total;
  const d1 = { data: { AAA: series() }, index: null, missing: [] };
  const r1 = await runLive(u, { loadData: async () => d1, placeOrder: place, summary, today: day(60) });
  assert.equal(r1.entries.length, 1); assert.equal(orders[0].account, 'alpaca-live');
  assert.equal((await balance(u)).total, before - 5, 'one live day');
  // The same day again: no second charge.
  await runLive(u, { loadData: async () => ({ data: { BBB: series() }, index: null, missing: [] }), placeOrder: place, summary, today: day(60) });
  assert.equal((await balance(u)).total, before - 5);
  // Paper sizing of the same setup is four times larger (25%).
  const pu = await member('live3p@example.com'); await saveSettings(pu.id, SET);
  const porders = []; await runPaper(pu.id, { loadData: async () => d1, placeOrder: async (x, a, o) => { porders.push(o); return { price: o.expectedPrice }; }, summary, today: day(60) });
  // Live risks a quarter of the risk per trade: stop distance × shares ≤ 25% of the paper risk budget.
  const lt = await one("SELECT * FROM breakout_trades WHERE user_id = ? AND account = 'alpaca-live' AND symbol = 'AAA'", u.id);
  assert.ok(lt.shares * (lt.entry - lt.init_stop) <= 100000 * settings.riskPct / 100 * 0.25 + 1e-6, `${lt.shares} shares`);
  assert.ok(orders[0].qty > 0 && orders[0].qty < porders[0].qty, `${orders[0].qty} vs ${porders[0].qty}`);
  // Live trades are kept apart from the paper record.
  assert.equal((await paperRecord(u.id)).open.length, 0); assert.equal((await paperRecord(u.id, 'live')).open.length, 2);
  // Out of credits on the next day: no new trades, but the stop still sells.
  await run('UPDATE credit_state SET monthly_left = 0, bought = 0 WHERE user_id = ?', u.id);
  orders.length = 0;
  const fall = [{ t: day(61), o: 52, h: 52.3, l: 40, c: 41, v: 2e6 }];
  const r2 = await runLive(u, { loadData: async () => ({ data: { AAA: series(fall), CCC: series().map((b, i) => ({ ...b, t: day(i + 1) })) }, index: null, missing: [] }), placeOrder: place, summary, today: day(61) });
  assert.ok(r2.exits.some(x => x.symbol === 'AAA'), 'the stop ran without credits');
  assert.equal(r2.entries.length, 0); assert.match(r2.held, /Not enough credits/);
  assert.ok(orders.every(o => o.side === 'sell'));
  await setLegalGate({ email: 'owner' }, 'liveStrategies', false);
});

test('MB-10: the gate off or live off hold new trades; a free plan or changed settings do not', async () => {
  const u = await member('live4@example.com', 'free');
  await saveSettings(u.id, SET);
  const { settings } = await settingsFor(u.id);
  await setSetting(u.id, 'breakout_live', { on: true, account: 'alpaca-live', scalePct: 25, sig: sigOf(settings) });
  const go = () => runLive(u, { loadData: async () => ({ data: { AAA: series() }, index: null, missing: [] }), placeOrder: async () => ({ price: 52 }), summary, today: day(60) });
  assert.match((await go()).held, /turned off for the site/);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  await saveSettings(u.id, { ...SET, lookback: 50 });
  const r = await go(); assert.equal(r.held, undefined); assert.equal(r.entries.length, 1);
  await setSetting(u.id, 'breakout_live', { ...(await liveFor(u.id)), on: false });
  assert.match((await runLive(u, { loadData: async () => ({ data: { BBB: series() }, index: null, missing: [] }), placeOrder: async () => ({ price: 52 }), summary, today: day(60) })).held, /Live is off/);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', false);
});

test('MB-11: Buy from the scanner: the server re-checks the signal, sizes it, and the run manages the exits', async () => {
  const { buySignal, runDaily } = await import('../src/trading/breakout.js');
  const u = await member('buy1@example.com', 'free');
  await saveSettings(u.id, { ...SET, paperOn: false });
  const orders = [], place = async (uid, account, o) => { orders.push({ account, ...o }); return { price: o.expectedPrice }; };
  const data = { data: { AAA: series(), FLAT: series().slice(0, 60) }, index: null, missing: [] };
  const deps = { loadData: async () => data, placeOrder: place, summary, today: day(60) };
  const r = await buySignal(u, { symbol: 'aaa' }, deps);
  assert.equal(r.account, 'paper'); assert.equal(orders[0].symbol, 'AAA'); assert.ok(r.trade.shares > 0 && r.trade.stop < r.trade.price);
  await assert.rejects(buySignal(u, { symbol: 'AAA' }, deps), /already open/);
  await assert.rejects(buySignal(u, { symbol: 'FLAT' }, deps), /no buy signal/);
  await assert.rejects(buySignal(u, { symbol: 'NOPE' }, deps), /No daily bars/);
  // Real money: the gate first, then a connected account, "I understand" and the day's credits.
  const live = { ...deps, accounts: [{ id: 'alpaca', connected: true }] };
  await assert.rejects(buySignal(u, { symbol: 'AAA', account: 'alpaca', understood: true }, live), /turned off for the site/);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  try {
    await assert.rejects(buySignal(u, { symbol: 'AAA', account: 'alpaca' }, live), /understand/);
    const before = (await balance(u)).total;
    const lr = await buySignal({ ...u, password_set: 0 }, { symbol: 'AAA', account: 'alpaca', understood: true }, live);
    assert.equal(lr.account, 'alpaca'); assert.ok(lr.trade.shares < r.trade.shares, 'a quarter of the paper risk');
    assert.equal((await balance(u)).total, before - 5);
    await run('UPDATE credit_state SET monthly_left = 0, bought = 0 WHERE user_id = ?', u.id);
    const u2 = await member('buy2@example.com', 'free'); await saveSettings(u2.id, SET);
    await run('UPDATE credit_state SET monthly_left = 0, bought = 0 WHERE user_id = ?', u2.id).catch(() => {});
    await balance(u2); await run('UPDATE credit_state SET monthly_left = 0, bought = 0 WHERE user_id = ?', u2.id);
    await assert.rejects(buySignal({ ...u2, password_set: 0 }, { symbol: 'AAA', account: 'alpaca', understood: true }, { ...live, today: day(61) }), /Not enough credits/);
  } finally { await setLegalGate({ email: 'owner' }, 'liveStrategies', false); }
  // The daily run picks up the hand-bought paper trade although the paper run is off: exits only.
  const keys = []; await runDaily(Date.now(), async k => { keys.push(k); return false; });
  assert.ok(keys.includes(`breakout:${u.id}:${new Date().toISOString().slice(0, 10)}`));
  assert.ok(keys.some(k => k.startsWith(`breakout-live:${u.id}:alpaca:`)));
});
