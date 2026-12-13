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
async function tenPaperTrades(uid) {
  for (let i = 0; i < 10; i++) await run("INSERT INTO breakout_trades (user_id, symbol, shares, entry, stop, init_stop, level, entry_day, status, opened_at, r, pnl) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", uid, 'P' + i, 1, 10, 9, 9, 9.5, day(i), 'closed', Date.now(), 0.5, 0.5);
}

test('MB-10: every check must pass before real money, each with a plain reason', async () => {
  const u = await member('live1@example.com', 'free');
  await saveSettings(u.id, SET);
  let c = await liveChecks(u, { accounts: [] });
  assert.equal(c.ready, false);
  assert.deepEqual(c.checks.filter(x => !x.ok).map(x => x.k), ['gate', 'plan', 'account', 'test', 'paper'], 'credits: the free plan has its monthly credits');
  assert.match(c.checks.find(x => x.k === 'test').note, /Run the backtest/);
  const p = await member('live2@example.com');
  await saveSettings(p.id, SET); await tenPaperTrades(p.id);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  await setSetting(p.id, 'breakout_study', { at: Date.now(), pass: true, sig: sigOf((await settingsFor(p.id)).settings) });
  c = await liveChecks(p, { accounts: [{ id: 'alpaca-live', name: 'Live' }] });
  assert.equal(c.ready, true, JSON.stringify(c.checks.filter(x => !x.ok)));
  // A changed setting needs a new test; an old or failed test does not count.
  await saveSettings(p.id, { ...SET, lookback: 50 });
  c = await liveChecks(p, { accounts: [{ id: 'alpaca-live', name: 'Live' }] });
  assert.match(c.checks.find(x => x.k === 'test').note, /settings changed/);
  await setSetting(p.id, 'breakout_study', { at: Date.now() - 31 * 864e5, pass: true, sig: sigOf((await settingsFor(p.id)).settings) });
  assert.match((await liveChecks(p, { accounts: [] })).checks.find(x => x.k === 'test').note, /over 30 days/);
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

test('MB-10: the gate off, a lapsed plan, changed settings or live off hold new trades; exits still run', async () => {
  const u = await member('live4@example.com');
  await saveSettings(u.id, SET);
  const { settings } = await settingsFor(u.id);
  await setSetting(u.id, 'breakout_live', { on: true, account: 'alpaca-live', scalePct: 25, sig: sigOf(settings) });
  const go = () => runLive(u, { loadData: async () => ({ data: { AAA: series() }, index: null, missing: [] }), placeOrder: async () => ({ price: 52 }), summary, today: day(60) });
  assert.match((await go()).held, /turned off for the site/);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', true);
  const lapsed = { ...u, plan: 'free' };
  assert.match((await runLive(lapsed, { loadData: async () => ({ data: { AAA: series() }, index: null, missing: [] }), placeOrder: async () => ({ price: 52 }), summary, today: day(60) })).held, /paid plan/);
  await saveSettings(u.id, { ...SET, lookback: 50 });
  assert.match((await go()).held, /settings changed/);
  await setSetting(u.id, 'breakout_live', { ...(await liveFor(u.id)), on: false });
  assert.match((await go()).held, /Live is off/);
  await setLegalGate({ email: 'owner' }, 'liveStrategies', false);
});
