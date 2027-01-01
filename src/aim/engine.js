// AIM-01: the AI Portfolio Manager. It decides once a day, sends simulated limit orders into its own book, and writes
// down everything it did and did not do. A manager with an account (AIM-02) makes the same decisions with real money: its
// orders go out, and its fills come back, only through src/aim/live.js. The limits are in src/aim/rules.js, the research
// in src/aim/research.js.
import crypto from 'node:crypto';
import { all, one, tx, run, now } from '../core/db.js';
import { marketStatus, addDays, nextTradingDay, isTradingDay } from '../market/market-calendar.js';
import * as D from '../alpaca/data.js';
import { applyEvents } from '../trading/highdiv.js';
import { legalGate } from '../core/legal-gates.js';
import { dbCached } from '../core/memo.js';
import * as R from './rules.js';
import * as Q from './research.js';
import * as V from './live.js';

const { LIMITS: L, r2, COST } = R, bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), pc = (a, b) => (b > 0 ? (a / b - 1) * 100 : 0);
const usd = v => (v < 0 ? '-' : '') + '$' + Math.abs(+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const NOTE = 'Simulated results with pretend money. This is not investment advice. Real trading can lose money, and real results would differ because of prices, taxes and timing.';
export const LIVE_NOTE = 'Real money in your own account. You can lose money, and no result is promised. This is not personal investment advice.';

// ---------- the book (pure) ----------
export const newBook = (amount, t = now()) => ({ start: amount, cash: amount, hold: {}, bench: {}, unsettled: [], washes: {}, peak: amount, base: null, prev: amount, evDay: null, decided: null, month: null, fees: 0, made: t });
export function fill(book, o, price, day) {
  const b = structuredClone(book), value = o.qty * price, fee = o.real ? 0 : value * COST, h = b.hold[o.symbol]; let pl = null;
  if (o.side === 'buy') {
    if (value + fee > b.cash + (o.real ? 0.5 : 1e-6)) throw bad('Not enough cash', 409);
    b.cash -= value + fee; const d = o.detail || {}, n = h || { qty: 0, cost: 0, px: price, since: day, divs: 0, lots: [], stage: 0, kind: R.isCore(o.symbol) ? 'core' : 'stock' };
    n.cost = (n.cost * n.qty + value + fee) / (n.qty + o.qty); n.qty += o.qty; n.px = price; n.lots.push({ qty: o.qty, cost: (value + fee) / o.qty, day }); n.last = day;
    if (n.kind === 'stock') Object.assign(n, { stage: n.stage + 1, exit: d.exit, bull: d.bull, fair: d.fair, thesis: d.thesis, name: d.name, sector: d.sector, cls: d.cls, target: d.target });
    b.hold[o.symbol] = n;
  } else {
    if (!h || o.qty > h.qty + 1e-9) throw bad('It does not hold that many', 409);
    // Shares that cost the most are sold first: the smallest gain, or the largest loss, for tax (106).
    let left = o.qty, basis = 0; h.lots.sort((x, y) => y.cost - x.cost); for (const l of h.lots) { const q = Math.min(l.qty, left); basis += q * l.cost; l.qty -= q; left -= q; } h.lots = h.lots.filter(l => l.qty > 1e-9);
    pl = value - fee - basis; b.cash += value - fee; b.unsettled.push({ amount: value - fee, day: nextTradingDay(day) }); h.qty -= o.qty; h.px = price; h.cost = h.lots.length ? h.lots.reduce((a, l) => a + l.qty * l.cost, 0) / h.qty : h.cost;
    if (pl < 0) b.washes[o.symbol] = addDays(day, L.washDays); if (h.qty < 1e-6) delete b.hold[o.symbol];
  }
  b.fees += fee; b.unsettled = b.unsettled.filter(x => x.day > day); return { book: b, fee, pl };
}
// Dividends and splits since the last look; the exit, the estimates and the tax lots follow a split too.
export function events(book, ca, day) {
  const x = applyEvents(book, ca, book.evDay, day), b = x.book;
  for (const e of x.events) if (e.type === 'split' && b.hold[e.symbol]) { const h = b.hold[e.symbol]; for (const k of ['exit', 'bull', 'fair']) if (h[k]) h[k] /= e.rate; if (h.target) h.target *= e.rate; for (const l of h.lots) { l.qty *= e.rate; l.cost /= e.rate; } }
  b.evDay = day; return { book: b, events: x.events };
}
// The records, counted again from the first day: every fill, dividend and split must give the same cash and shares (119).
export function replay(start, orders, evs) {
  let cash = start; const q = {}, list = [...evs.map(e => ({ day: e.day, at: 0, e })), ...orders.filter(o => o.status === 'filled').map(o => ({ day: o.day, at: o.done_at, o }))].sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at);
  for (const { e, o } of list) {
    if (e) { if (e.type === 'split') { if (q[e.symbol]) q[e.symbol] *= e.rate; } else cash += e.amount; continue; }
    const v = o.qty * o.price; if (o.side === 'buy') { cash -= v + o.fee; q[o.symbol] = (q[o.symbol] || 0) + o.qty; } else { cash += v - o.fee; q[o.symbol] -= o.qty; }
  }
  return { cash, qty: q };
}
export function sameRecords(book, r) {
  if (Math.abs(r.cash - book.cash) > 0.05) return false; const s = new Set([...Object.keys(r.qty), ...Object.keys(book.hold)]);
  return [...s].every(k => Math.abs((r.qty[k] || 0) - (book.hold[k]?.qty || 0)) < 1e-4 * Math.max(1, r.qty[k] || 0));
}

// ---------- prices ----------
/** The newest of the last trade, the last minute and the middle of a tight quote, with its time (32). */
export function priceOf(v) {
  const q = v?.latestQuote, mid = q?.bp > 0 && q?.ap > q.bp && q.ap / q.bp < 1.005 ? { p: (q.bp + q.ap) / 2, t: q.t } : null;
  const x = [v?.latestTrade && { p: v.latestTrade.p, t: v.latestTrade.t }, v?.minuteBar && { p: v.minuteBar.c, t: v.minuteBar.t }, mid].filter(y => y?.p > 0 && y.t).sort((a, b) => Date.parse(b.t) - Date.parse(a.t))[0];
  return x ? { price: +x.p, at: Date.parse(x.t), prev: +v.prevDailyBar?.c || null, changePct: v.prevDailyBar?.c > 0 ? pc(x.p, v.prevDailyBar.c) : null, close: +v.dailyBar?.c || null } : null;
}
async function quotes(symbols) { const out = {}; for (let i = 0; i < symbols.length; i += 100) for (const [s, v] of Object.entries(await D.snapshots(symbols.slice(i, i + 100)))) { const p = priceOf(v); if (p) out[s] = p; } return out; }

// ---------- what to do today (pure) ----------
/** The day's wishes in order of importance. Each one still has to pass R.checkOrder before it is sent. */
export function wishes({ book, settings, plan, funds, prices, rows, day, monthly, first, drawdown = 0, weak = false, picks = [], better = null, info = {}, room = null }) {
  const eq = R.equityOf(book), out = [], by = new Map(rows.map(r => [r.symbol, r])), share = s => (book.hold[s] ? book.hold[s].qty * book.hold[s].px / eq * 100 : 0), P = s => prices[s]?.price;
  const sell = (s, qty, action, reason) => { if (P(s) && !out.some(o => o.symbol === s)) out.push({ symbol: s, side: 'sell', qty: Math.min(qty, book.hold[s].qty), limit: r2(P(s) * 0.9985, 4), action, reason }); };
  const stocks = Object.entries(book.hold).filter(([s]) => !R.isCore(s));
  for (const [s, h] of stocks) {
    const r = by.get(s), p = P(s); if (!p) continue;
    if (settings.excludeSymbols.includes(s) || settings.excludeSectors.includes(h.sector)) sell(s, h.qty, 'SELL', 'It is on your list to leave out.');
    else if (h.exit && p <= h.exit) sell(s, h.qty, 'SELL', `The price reached the exit set before buying ($${r2(h.exit)}).`);
    else if (!plan.stocks) sell(s, h.qty, 'SELL', 'Your settings use broad funds only.');
    else if (r?.f?.event === 'delisting') sell(s, h.qty, 'SELL', 'It may leave the exchange.');
    else if (r?.f && !(r.f.fcf > 0)) sell(s, h.qty, 'SELL', 'The reason for owning it is broken: it no longer brings in more cash than it spends.');
    else if (r?.s && r.s.total < 55) sell(s, h.qty, 'SELL', `The reason for owning it is broken: its score fell to ${r.s.total}.`);
    else if (h.bull && p >= h.bull) sell(s, h.qty, 'SELL', `The price reached the high estimate ($${r2(h.bull)}).`);
    else if (share(s) > L.oneStock + 0.25) sell(s, (share(s) - L.oneStock + 0.2) / 100 * eq / p, 'TRIM', `It grew to ${r2(share(s), 1)}% of the portfolio; the limit is ${L.oneStock}%.`);
  }
  const stockShare = stocks.reduce((a, [s]) => a + share(s), 0); if (stockShare > L.stockMax + 0.25) { const [s, h] = [...stocks].sort((a, b) => share(b[0]) - share(a[0]))[0]; sell(s, Math.min(h.qty, (stockShare - L.stockMax + 0.5) / 100 * eq / (P(s) || Infinity)), 'TRIM', `Single stocks are ${r2(stockShare, 1)}% together; the limit is ${L.stockMax}%.`); }
  // Too much in one sector, the funds looked through: the largest single stock in it is trimmed (26, 102).
  const sec = R.sectorShares(Object.fromEntries(Object.entries(book.hold).map(([s, h]) => [s, h.qty * h.px])), eq, info), [top, pct] = Object.entries(sec.by).sort((a, b) => b[1] - a[1])[0] || [];
  if (pct > L.sector + 1) { const x = stocks.filter(([, h]) => h.sector === top).sort((a, b) => share(b[0]) - share(a[0]))[0]; if (x && P(x[0])) sell(x[0], Math.min(x[1].qty, (pct - L.sector + 0.5) / 100 * eq / P(x[0])), 'TRIM', `${top} is ${r2(pct, 1)}% of the portfolio, the funds counted too; the limit is ${L.sector}%.`); }
  // Real money: what it holds may be no more than its part of the account (AIM-02). After growth, or after money left the account, the largest holding is trimmed.
  const sum = Object.values(book.hold).reduce((a, h) => a + h.qty * h.px, 0); if (room !== null && sum > room * 1.05 && sum - room > 5) { const [s, h] = Object.entries(book.hold).filter(([x]) => P(x) && !out.some(o => o.symbol === x)).sort((a, b) => b[1].qty * b[1].px - a[1].qty * a[1].px)[0] || []; if (s) sell(s, Math.min(h.qty, (sum - room * 0.99) / P(s)), 'TRIM', 'It manages more than the part of your account it may have.'); }
  // A clearly better idea takes the place of the weakest stock, only when little tax would be due (103).
  if (better) { const w = stocks.map(([s, h]) => ({ s, h, total: by.get(s)?.s?.total })).filter(x => x.total != null).sort((a, b) => a.total - b.total)[0]; if (w && better.total >= w.total + 15 && addDays(w.h.since, 30) < day && w.h.px < w.h.cost * 1.1) sell(w.s, w.h.qty, 'SELL', `${better.symbol} scores ${better.total}, clearly more than its ${w.total}, and little tax would be due.`); }
  // Broad funds. The part meant for stocks that nothing qualifies for waits in the funds, except 10 points kept ready in cash.
  const idle = Math.max(0, plan.stocks - stockShare - 10), goal = {};
  for (const [job, pct] of Object.entries(plan.etfs)) { const s = funds[job] || (job === 'bonds' ? funds.bills : null); if (s) goal[s] = Math.min(L.oneEtf - 2, (goal[s] || 0) + pct * (1 + idle / plan.etfTotal)); }
  for (const [s, h] of Object.entries(book.hold)) if (R.isCore(s)) { const w = share(s), g = goal[s] || 0; if (!(s in goal)) sell(s, h.qty, 'SELL', 'This fund is not part of the plan any more.'); else if (w > L.oneEtf) sell(s, (w - g) / 100 * eq / P(s), 'TRIM', `It is ${r2(w, 1)}% of the portfolio; the limit is ${L.oneEtf}%.`); else if (w - g > L.drift) sell(s, (w - g) / 100 * eq / P(s), 'TRIM', `It drifted ${r2(w - g, 1)} points above its target.`); }
  for (const [s, g] of Object.entries(goal).sort((a, b) => b[1] - a[1])) {
    const gap = g - share(s), dollars = gap / 100 * eq * 0.998; if (!P(s) || dollars < 25 || out.some(o => o.symbol === s)) continue;
    if (!book.built || gap > L.drift || (monthly && gap > 0.5)) out.push({ symbol: s, side: 'buy', qty: dollars / (P(s) * 1.0015), limit: r2(P(s) * 1.0015, 4), kind: 'core', action: share(s) > 0 ? 'BUY MORE' : 'BUY', reason: share(s) > 0 ? (gap > L.drift ? `It drifted ${r2(gap, 1)} points below its target of ${r2(g, 1)}%.` : `The monthly purchase, toward its target of ${r2(g, 1)}%.`) : `A core fund, for ${r2(g, 1)}% of the portfolio: low cost and broad.` });
  }
  // Single stocks, in up to three purchases a week or more apart.
  for (const r of picks) {
    const h = book.hold[r.symbol], p = P(r.symbol); if (!p || out.some(o => o.symbol === r.symbol)) continue; if (h && (h.stage >= L.stages || addDays(h.last, 7) > day)) continue;
    const exit = h?.exit || Q.exitFor(p, r.p), size = R.sizeOf({ equity: eq, price: p * 1.0015, exit, riskPct: plan.riskPct, drawdown, weakMarket: weak }); if (!size) continue;
    const have = h ? h.qty : 0, goalQty = h?.target || size.shares, qty = Math.min(goalQty / L.stages, Math.max(0, size.shares - have)), limit = r2(p * 1.0015, 4); if (qty * limit < 10) continue;
    const gain = (r.w.fair - limit) * 0.85 - limit * 2 * COST, rr = gain / (limit - exit);
    const thesis = `${r.f.name}: worth about $${r.w.fair} by ${r.w.methods.length} methods, against a price of $${r2(p)}. Score ${r.s.total} of 100.`;
    out.push({ symbol: r.symbol, side: 'buy', qty, limit, kind: 'stock', exit, action: h ? 'BUY MORE' : 'BUY', reason: r.ai?.overFund || thesis, size,
      research: { total: r.s.total, parts: r.s, day: r.f.day, cls: r.f.cls, methods: r.w.methods, fair: r.w.fair, bull: r.w.bull, bear: Math.min(r.w.bear, exit), rewardRisk: r2(rr, 2), ai: r.ai, thesis, facts: r.facts, peers: r.peers, against: r.against, sources: r.f.sources },
      detail: { exit, bull: r.w.bull, fair: r.w.fair, thesis, name: r.f.name, sector: r.f.sector, cls: r.f.cls, target: goalQty } });
  }
  return out;
}
/** BUY MORE, HOLD, TRIM or SELL for everything held, once a month (80). Pure. */
export function labels(book, rows, list, settings) {
  const by = new Map(rows.map(r => [r.symbol, r])), eq = R.equityOf(book);
  return Object.entries(book.hold).map(([s, h]) => { const w = list.find(o => o.symbol === s), r = by.get(s), pct = r2(h.qty * h.px / eq * 100, 1); return { symbol: s, action: w ? w.action : 'HOLD', pct, reason: w ? w.reason : R.isCore(s) ? `Near its target at ${pct}%.` : r?.s ? `Score ${r.s.total}, estimated value $${r.w.fair ?? '?'}; above its exit of $${r2(h.exit)}.` : 'Above its exit price.' }; });
}

// ---------- storage ----------
const row = m => m && ({ ...m, settings: JSON.parse(m.settings), book: JSON.parse(m.book) });
export const current = async (userId, account = null) => row(await one('SELECT * FROM aim_managers WHERE user_id = ? AND account IS ? AND closed_at IS NULL ORDER BY id DESC LIMIT 1', userId, account || null));
const openOrders = async (id, h = { all }) => (await h.all("SELECT * FROM aim_orders WHERE manager_id = ? AND status = 'open' ORDER BY at", id)).map(o => ({ ...o, limit: o.limit_price, detail: JSON.parse(o.detail) }));
// Saved only when nobody changed it since it was read: a STOP that arrives in between always wins (120).
async function save(h, m, book, status = m.status, reason = m.reason) {
  const r = await h.run('UPDATE aim_managers SET book = ?, status = ?, reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND closed_at IS NULL', JSON.stringify(book), status, reason || null, now(), m.id, m.version);
  if (!r.changes) throw bad('It changed meanwhile', 409); m.version++; m.book = book; m.status = status; m.reason = reason || null;
}
const log = (h, m, day, symbol, action, detail) => h.run('INSERT INTO aim_decisions (manager_id, user_id, day, symbol, action, detail, at) VALUES (?,?,?,?,?,?,?)', m.id, m.user_id, day, symbol, action, JSON.stringify(detail), now());
// Real orders are only marked here; live.js asks the broker, and keeps asking until the broker says they ended.
const cancelOpen = (h, m, why) => m.account ? h.run("UPDATE aim_orders SET detail = json_set(detail, '$.cancel', ?) WHERE manager_id = ? AND status = 'open' AND json_extract(detail, '$.cancel') IS NULL", why, m.id) : h.run("UPDATE aim_orders SET status = 'canceled', done_at = ?, detail = json_set(detail, '$.ended', ?) WHERE manager_id = ? AND status = 'open'", now(), why, m.id);
const tell = (m, text) => import('../messaging/notify-user.js').then(N => N.notifyUser(m.user_id, `AI Portfolio Manager (${m.account ? 'real money' : 'simulated money'}): ${text}`)).catch(() => {});
async function halt(m, book, day, why) {
  await tx(async h => { await save(h, m, book, 'halted', why); await cancelOpen(h, m, why); await log(h, m, day, null, 'HALT', { reason: why }); }); if (m.account) await V.flush(m).catch(e => console.warn('aim cancel', m.id, e.message)); await tell(m, `it stopped trading. ${why} It waits for you to look and press Resume.`);
}

// ---------- one look, every few minutes while the market is open ----------
const SHARED = { at: 0, v: null };
async function common(t) {
  const day = marketStatus(t).day;
  const [core, market, big] = await Promise.all([Q.coreFacts(Object.values(R.CORE).flat()), Q.marketRead().catch(() => null), import('../market/econ.js').then(E => E.economicCalendar(day, day, t)).then(c => c.events.filter(e => e.c === 'US' && ['fomc', 'cpi', 'jobs'].includes(e.id)).map(e => e.name)[0] || null).catch(() => 'the calendar could not be read')]);
  return { core, market, big };
}
export const deps = { quotes, common, actions: (symbols, start, end) => D.corporateActions({ symbols, types: 'cash_dividend,forward_split,reverse_split', start, end, limit: 1000 }), research: Q.research, rows: Q.researchRows, ai: Q.aiRead, ownAi: uid => import('../ai/memberkeys.js').then(K => K.providerOf(uid)).catch(() => null), rates: () => dbCached('aim:macro', 12 * 3600e3, async () => { const X = await import('../market/rates.js'), [a, b] = await Promise.all([X.latestRates(), X.fred(['CPIAUCSL'], 2)]), c = b?.CPIAUCSL; if (!a && !c) throw new Error('No rates'); return { ...a, inflation: c?.length > 12 ? r2(pc(c.at(-1)[1], c.at(-13)[1]), 1) : null }; }).catch(() => null) };
const marks = (book, px) => { const b = structuredClone(book); for (const [s, h] of [...Object.entries(b.hold), ...Object.entries(b.bench)]) if (px[s]) h.px = px[s].price; return b; };
const drop = b => ({ true: pc(R.equityOf(b), b.peak), halt: pc(R.equityOf(b), b.base || b.peak), day: pc(R.equityOf(b), b.prev) });

export async function look(m, t, px, shared) {
  const M = marketStatus(t), day = M.day; if (m.account && !(await V.sync(m, t, { fill, save, halt }))) return; let book = m.book;
  if (book.evDay !== day) { // the first look of the day: dividends and splits, then the records
    if (book.evDay) {
      const syms = [...new Set([...Object.keys(book.hold), ...Object.keys(book.bench)])], x = events(book, syms.length ? await deps.actions(syms, addDays(book.evDay, 1), day) : {}, day);
      await tx(async h => { await save(h, m, x.book); for (const e of x.events) await h.run('INSERT OR IGNORE INTO aim_events (manager_id, user_id, key, type, symbol, day, rate, amount) VALUES (?,?,?,?,?,?,?,?)', m.id, m.user_id, e.key, e.type, e.symbol, e.day, e.rate, e.amount); if (x.events.some(e => e.type === 'split')) await cancelOpen(h, m, 'A split changed the price.'); }); book = m.book;
    } else { book = { ...book, evDay: day }; }
    const ok = sameRecords(book, replay(book.start, await all('SELECT * FROM aim_orders WHERE manager_id = ?', m.id), await all('SELECT * FROM aim_events WHERE manager_id = ?', m.id)));
    if (!ok && m.status === 'on') return halt(m, book, day, 'The records did not match the portfolio.');
  }
  if (m.status !== 'on') return tx(h => save(h, m, marks(book, px))); // stopped: dividends, splits and prices only
  const still = V.held(m); if (still) { await tx(async h => { await save(h, m, marks(book, px)); await cancelOpen(h, m, still); }); if (m.account) await V.flush(m); return; }
  const held = Object.keys(book.hold), missing = held.filter(s => !px[s] || t - px[s].at > L.staleMinutes * 60e3);
  const odd = held.find(s => px[s]?.prev && Math.abs(px[s].price / book.hold[s].px - 1) > 0.4 && Math.abs(px[s].price / px[s].prev - 1) < 0.2);
  if (odd) return halt(m, book, day, `The price of ${odd} does not match the last one in the records.`);
  // Orders sent at an earlier look fill when the price is at the limit or better, and never at a better price than the market's.
  let orders = await openOrders(m.id); // simulated ones; real fills were read from the broker above
  for (const o of m.account ? [] : orders) {
    const p = px[o.symbol]; if (!p || t - p.at > L.staleMinutes * 60e3 || p.at <= o.at || !(o.side === 'buy' ? p.price <= o.limit : p.price >= o.limit)) continue;
    const x = fill(book, o, p.price, day);
    await tx(async h => { const u = await h.run("UPDATE aim_orders SET status = 'filled', price = ?, fee = ?, pl = ?, done_at = ? WHERE id = ? AND status = 'open'", p.price, x.fee, x.pl, t, o.id); if (!u.changes) throw bad('That order changed meanwhile', 409); await save(h, m, x.book); }); book = x.book;
  }
  book = marks(book, px); const eq = R.equityOf(book); book.peak = Math.max(book.peak, eq); if (book.base) book.base = Math.max(book.base, eq); const d = drop(book);
  if (!book.bench.SPY && px.SPY) book.bench.SPY = { qty: book.start / px.SPY.price, px: px.SPY.price };
  if (d.halt <= -L.halt) return halt(m, book, day, `The portfolio fell ${Math.abs(r2(d.halt, 1))}% from its high.`);
  orders = await openOrders(m.id);
  // A sale that did not fill in 15 minutes because the price moved away is sent again at today's price.
  const late = orders.filter(o => o.side === 'sell' && t - o.at > 14 * 60e3); if (m.account) { for (const o of late) await run("UPDATE aim_orders SET detail = json_set(detail, '$.cancel', 'The price moved away.') WHERE id = ? AND status = 'open' AND json_extract(detail, '$.cancel') IS NULL", o.id); if (late.length) await V.flush(m); } else for (const o of late) await run("UPDATE aim_orders SET status = 'canceled', done_at = ?, detail = json_set(detail, '$.ended', 'The price moved away.') WHERE id = ? AND status = 'open'", t, o.id); if (!m.account) orders = orders.filter(o => !late.includes(o));
  const ready = M.minutes >= 600 && !missing.length, exits = Object.entries(book.hold).some(([s, h]) => h.exit && px[s] && px[s].price <= h.exit && !orders.some(o => o.symbol === s));
  if (missing.length && M.minutes >= 900 && book.decided !== day && book.noted !== day) { book.noted = day; await log({ run }, m, day, null, 'NO TRADE', { reason: `The price of ${missing.slice(0, 5).join(', ')} was missing or too old, so nothing was traded.` }); }
  if (!ready || (book.decided === day && !exits)) return tx(h => save(h, m, book));
  let live = null;
  if (m.account) {
    try { live = await V.context(m, book); } catch (e) { if (M.minutes >= 900 && book.noted !== day) { book.noted = day; await log({ run }, m, day, null, 'NO TRADE', { reason: 'Your broker could not be read, so nothing was traded.' }); } await tx(h => save(h, m, book)); console.warn('aim broker', m.id, e.message); return; }
    if (live.problem) return halt(m, book, day, live.problem);
    if (!live.allowed) { if (book.noted !== day) { book.noted = day; await log({ run }, m, day, null, 'NO TRADE', { reason: live.why }); } return tx(h => save(h, m, book)); }
  }
  return decide(m, book, t, px, orders, shared, d, book.decided === day, live);
}

// ---------- the daily decision ----------
async function decide(m, book, t, px, orders, shared, d, exitsOnly, live = null) {
  const day = marketStatus(t).day, S = m.settings, plan = R.plan(S), { core, market, big } = shared, funds = R.coreFunds(S, core.vol), monthly = book.month !== day.slice(0, 7), first = !Object.keys(book.hold).length && !book.month;
  let rows = shared.rows.filter(r => r.f).map(r => (px[r.symbol] ? Q.atPrice(r, px[r.symbol].price) : r)), picks = [], looked = [];
  const stockShare = Object.entries(book.hold).filter(([s]) => !R.isCore(s)).reduce((a, [, h]) => a + h.qty * h.px, 0) / R.equityOf(book) * 100;
  if (!exitsOnly && plan.stocks > 0 && !first) {
    // A holding 15% below its cost is researched again the same day (105), and so is everything that may be bought (73, 83).
    const again = Object.entries(book.hold).filter(([s, h]) => !R.isCore(s) && pc(h.px, h.cost) <= -L.reviewFall).map(([s]) => s), full = s => book.hold[s]?.stage >= L.stages || (book.hold[s] && addDays(book.hold[s].last, 7) > day); // the next step waits a week
    const list = stockShare < plan.stocks ? rows.filter(r => Q.wanted(r) && px[r.symbol] && !full(r.symbol) && !S.excludeSymbols.includes(r.symbol) && !S.excludeSectors.includes(r.f.sector)).sort((a, b) => b.s.total - a.s.total).slice(0, 3).map(r => r.symbol) : [];
    for (const s of new Set([...again, ...list])) {
      let r = rows.find(x => x.symbol === s); if (r?.f.day !== day) { const n = await shared.fresh(s, day); if (!n?.f) continue; r = Q.atPrice(n, px[s]?.price || n.p.price); rows = [...rows.filter(x => x.symbol !== s), r]; }
      if (list.includes(s)) { looked.push(s); r.ai = Q.wanted(r) ? await shared.read(r, m.user_id) : null; picks.push(r); }
    }
  }
  // Company events the member has to choose about are only reported, never answered for them (77).
  const news = exitsOnly ? [] : Object.keys(book.hold).map(s => [s, rows.find(r => r.symbol === s)?.f.event]).filter(([s, e]) => e && !/could not/.test(e) && book.hold[s].told !== e); for (const [s, e] of news) book.hold[s].told = e;
  const spare = !exitsOnly && plan.stocks > 0 && stockShare >= plan.stocks - 1 ? rows.filter(r => Q.wanted(r) && !book.hold[r.symbol] && !S.excludeSymbols.includes(r.symbol) && !S.excludeSectors.includes(r.f.sector)).sort((a, b) => b.s.total - a.s.total)[0] : null;
  const info = { funds: core.funds, sectors: Object.fromEntries(rows.map(r => [r.symbol, r.f.sector])) };
  const list = wishes({ info, better: spare && { symbol: spare.symbol, total: spare.s.total }, book, settings: S, plan, funds, prices: px, rows, day, monthly, first, drawdown: d.true, weak: market?.weak === true, picks, room: live ? live.room : null }).filter(o => !exitsOnly || o.action === 'SELL');
  const facts = Object.fromEntries(rows.map(r => [r.symbol, { ...r.f, weekly: r.p.weekly, dollarVolume: r.p.dollarVolume, earningsIn: r.f.nextEarnings ? Math.round((Date.parse(r.f.nextEarnings) - Date.parse(day)) / 864e5) : null }]));
  for (const s of Object.values(R.CORE).flat()) facts[s] = { dollarVolume: core.vol[s] };
  const sent = (await one('SELECT COUNT(*) n FROM aim_orders WHERE manager_id = ? AND day = ?', m.id, day)).n;
  const ctx = { at: t, day, status: m.status, settings: S, plan, book, prices: px, facts, ...info, universe: Q.LISTED, open: [...orders], ordersToday: sent, clock: R.tradingNow(marketStatus(t)), dayPct: d.day, drawdown: d.halt, bigDay: big, live, account: m.account };
  const go = [], no = [];
  for (const w of list) {
    // A core fund that only the sector limit stops is bought in a smaller amount.
    if (live) w.limit = r2(w.limit); // brokers take whole cents
    let o = { ...w }, c = null; for (const part of w.kind === 'core' ? [1, 0.75, 0.5] : [1]) { o = { ...w, qty: +(w.qty * part).toFixed(6) }; c = R.checkOrder(o, ctx); if (c.ok || c.checks.some(x => !x.ok && !['26', 'cap'].includes(x.rule))) break; }
    // One of the five daily orders is kept free for a sale.
    if (c.ok && o.side === 'buy' && ctx.ordersToday >= L.ordersPerDay - 1) c = { ...c, ok: false, checks: [...c.checks, { rule: '112', name: 'One order a day is kept for a sale', ok: false, note: '' }] };
    if (c.ok) { o.id = crypto.randomUUID(); go.push({ o, c }); ctx.open.push(o); ctx.ordersToday++; if (live && o.side === 'buy') live.cash -= o.qty * o.limit; } else no.push({ o, c });
  }
  const format = (o, c, action) => { const P = o.research || {}, eq = R.equityOf(book); return { type: R.isCore(o.symbol) ? 'Broad ETF' : 'Common stock, ' + (P.cls || book.hold[o.symbol]?.cls || 'single stock'), name: R.CORE_INFO[o.symbol]?.[0] || o.detail?.name || book.hold[o.symbol]?.name || null, intended: o.action, score: P.total ?? null, parts: P.parts || null, fair: P.fair ?? null, bull: P.bull ?? null, bear: P.bear ?? null, methods: P.methods || null, amount: c.value, pct: r2(c.value / eq * 100, 1), qty: r2(o.qty, 4), limit: o.limit, exit: o.exit ? [`The price falls to $${r2(o.exit)}`, 'Its score falls below 55 or its cash flow turns negative', P.bull ? `The price reaches $${r2(P.bull)}` : null].filter(Boolean) : null,
    risk: o.size?.risk != null && c.value ? r2(c.value * (1 - o.exit / o.limit)) : null, reason: o.reason, against: P.ai?.against || P.against?.[0] || (R.isCore(o.symbol) ? 'A broad fund falls when the whole market falls.' : null), explain: P.ai?.explain || null, concerns: P.ai?.concerns || null, facts: P.facts || null, peers: P.peers || null,
    sources: [{ name: 'Alpaca market data', at: px[o.symbol]?.at || null, asOf: px[o.symbol] ? `$${r2(px[o.symbol].price)}` : null }, ...(P.sources || []), ...(core.funds[o.symbol]?.source ? [{ ...core.funds[o.symbol].source, asOf: core.funds[o.symbol].asOf }] : [])], passed: c.ok, checks: c.checks, ...(action ? { action } : {}) }; };
  const next = { ...book, decided: day }; if (!exitsOnly && !first && !list.some(o => o.kind === 'core')) next.built = true; // the first purchases are complete
  if (!exitsOnly && (go.some(x => x.o.kind === 'core') || !first)) next.month = day.slice(0, 7);
  if (!exitsOnly && first && !go.length) next.decided = null; // nothing could be bought yet: look again in a few minutes
  await tx(async h => {
    await save(h, m, next);
    for (const { o, c } of go) { const f = format(o, c); await h.run("INSERT INTO aim_orders (id, manager_id, user_id, day, symbol, side, qty, limit_price, status, detail, at) VALUES (?,?,?,?,?,?,?,?,'open',?,?)", o.id, m.id, m.user_id, day, o.symbol, o.side, o.qty, o.limit, JSON.stringify({ ...o.detail, reason: o.reason, action: o.action, risk: f.risk }), t); await log(h, m, day, o.symbol, o.action, f); }
    if (first && !go.length && await h.one("SELECT 1 x FROM aim_decisions WHERE manager_id = ? AND day = ? AND action = 'NO TRADE'", m.id, day)) return;
    for (const { o, c } of no.slice(0, 6)) if (!exitsOnly || !(await h.one("SELECT 1 x FROM aim_decisions WHERE manager_id = ? AND day = ? AND symbol = ? AND action = 'NO TRADE'", m.id, day, o.symbol))) await log(h, m, day, o.symbol, 'NO TRADE', format(o, c));
    for (const [s, e] of news) await log(h, m, day, s, 'NOTICE', { reason: `${s} has a ${e} under way. Nothing was chosen for you.` });
    if (!exitsOnly && monthly) for (const x of labels(book, rows, list, S)) await log(h, m, day, x.symbol, 'REVIEW', { intended: x.action, pct: x.pct, reason: x.reason });
    if (!exitsOnly && !go.length && !no.length) await log(h, m, day, null, 'NO TRADE', { reason: quiet(rows, S, plan, looked), best: rows.filter(r => r.s).sort((a, b) => b.s.total - a.s.total).slice(0, 3).map(r => ({ symbol: r.symbol, total: r.s.total, discount: r.w.discount })) });
  });
  if (live) for (const { o } of go) if (await V.send(m, o, deps) === 'rejected') await log({ run }, m, day, o.symbol, 'NOT SENT', { reason: JSON.parse((await one('SELECT detail FROM aim_orders WHERE id = ?', o.id)).detail).ended });
}
const quiet = (rows, S, plan, looked) => (plan.stocks <= 0 ? 'The funds are close to their targets. Nothing to do.' : !rows.length ? 'The funds are close to their targets, and the company research is still being read.' : looked.length ? `Looked again at ${looked.join(', ')}; none was good enough today.` : `The funds are close to their targets, and no company could be bought today. That takes a score of ${L.score}, a price ${L.discount}% below its estimated value, and a week since the last step for one it already holds. ${rows.length} are followed.`);

// ---------- after the close: the day's value and the summaries (124 to 128) ----------
export async function close(m, t, px) {
  if (m.account && !(await V.sync(m, t, { fill, save, halt }))) return false;
  const day = marketStatus(t).day; if (await one('SELECT 1 x FROM aim_days WHERE manager_id = ? AND day = ?', m.id, day)) return false;
  const last = Object.fromEntries(Object.entries(px).map(([s, p]) => [s, { ...p, price: p.close || p.price }])), book = marks(m.book, last), eq = R.equityOf(book); if (!book.bench.SPY) return false;
  const before = m.book.prev, spy = book.bench.SPY.qty * book.bench.SPY.px, prevDay = await one('SELECT day, equity, spy FROM aim_days WHERE manager_id = ? ORDER BY day DESC LIMIT 1', m.id);
  const done = await all("SELECT symbol, side, qty, price, pl, fee FROM aim_orders WHERE manager_id = ? AND day = ? AND status = 'filled'", m.id, day), skipped = (await one("SELECT COUNT(*) n FROM aim_decisions WHERE manager_id = ? AND day = ? AND action = 'NO TRADE'", m.id, day)).n, macro = await deps.rates();
  book.prev = eq; book.peak = Math.max(book.peak, eq);
  const daily = { equity: r2(eq), cash: r2(book.cash), dayPct: r2(pc(eq, before)), spyPct: prevDay ? r2(pc(spy, prevDay.spy)) : null, sincePct: r2(pc(eq, book.start)), spySince: r2(pc(spy, book.start)), fall: r2(pc(eq, book.peak)), trades: done, skipped, macro, status: m.status };
  const out = [['daily', daily]];
  if (nextTradingDay(day) > addDays(day, 2) || new Date(nextTradingDay(day) + 'T12:00:00Z').getUTCDay() < new Date(day + 'T12:00:00Z').getUTCDay()) {
    const from = addDays(day, -6), a = await one('SELECT equity, spy FROM aim_days WHERE manager_id = ? AND day < ? ORDER BY day DESC LIMIT 1', m.id, from) || { equity: book.start, spy: book.start };
    const week = await all("SELECT symbol, side, qty, price, pl, fee, detail FROM aim_orders WHERE manager_id = ? AND day >= ? AND status = 'filled'", m.id, from);
    out.push(['weekly', { from, equity: r2(eq), weekPct: r2(pc(eq, a.equity)), spyPct: r2(pc(spy, a.spy)), sincePct: daily.sincePct, spySince: daily.spySince, costs: r2(week.reduce((x, o) => x + (o.fee || 0), 0)), costsAll: r2(book.fees), trades: week.length, realized: r2(week.reduce((x, o) => x + (o.pl || 0), 0)), taxGuess: r2(Math.max(0, week.reduce((x, o) => x + (o.pl || 0), 0)) * 0.15),
      losses: week.filter(o => o.pl < 0).map(o => ({ symbol: o.symbol, pl: r2(o.pl), reason: JSON.parse(o.detail).reason })), down: Object.entries(book.hold).filter(([, h]) => h.px < h.cost * 0.95).map(([s, h]) => ({ symbol: s, pct: r2(pc(h.px, h.cost), 1) })) }]);
  }
  if (nextTradingDay(day).slice(0, 7) !== day.slice(0, 7)) { const p = proposal(m, book, await all('SELECT day, equity, spy FROM aim_days WHERE manager_id = ? ORDER BY day', m.id)); if (p) out.push(['proposal', p]); }
  await tx(async h => {
    await save(h, m, book); await h.run('INSERT INTO aim_days (manager_id, user_id, day, equity, cash, spy) VALUES (?,?,?,?,?,?)', m.id, m.user_id, day, eq, book.cash, spy);
    if (!m.account) await h.run("UPDATE aim_orders SET status = 'expired', done_at = ? WHERE manager_id = ? AND status = 'open'", t, m.id);
    for (const [kind, v] of out) await h.run('INSERT OR IGNORE INTO aim_reports (manager_id, user_id, kind, day, detail, at) VALUES (?,?,?,?,?,?)', m.id, m.user_id, kind, day, JSON.stringify(v), t);
  });
  const S = m.settings, w = out.find(x => x[0] === 'weekly')?.[1], sg = v => `${v > 0 ? '+' : ''}${v}%`;
  if (w && S.weekly) await tell(m, `this week ${sg(w.weekPct)}, the S&P 500 ${sg(w.spyPct)}. Value ${usd(eq)}, ${sg(w.sincePct)} since the start after costs.`);
  else if (S.daily) await tell(m, `today ${sg(daily.dayPct)}. Value ${usd(eq)}. ${done.length} trade${done.length === 1 ? '' : 's'}.`);
  return true;
}
/** A change it suggests, with the evidence. Nothing changes until the member says yes (129). Pure. */
export function proposal(m, book, days) {
  const S = m.settings; if (days.length < 60) return null; let hi = 0, fall = 0; for (const d of days) { hi = Math.max(hi, d.equity); fall = Math.min(fall, pc(d.equity, hi)); }
  const lower = { high: 'medium', medium: 'low' }[S.risk], me = pc(days.at(-1).equity, days[0].equity), spy = pc(days.at(-1).spy, days[0].spy);
  if (fall <= -L.halve && lower) return { change: { risk: lower }, text: `Lower the risk level from ${R.RISKS[S.risk]} to ${R.RISKS[lower]}.`, evidence: `The portfolio fell ${Math.abs(r2(fall, 1))}% from its high over ${days.length} trading days.`, state: 'open' };
  const closed = Object.entries(book.hold).filter(([s]) => !R.isCore(s)); if (S.stocks && days.length >= 120 && closed.length && me < spy - 5) return { change: { stocks: false }, text: 'Use broad funds only, with no single stocks.', evidence: `Over ${days.length} trading days the portfolio made ${r2(me, 1)}% and the S&P 500 ${r2(spy, 1)}%. Part of the gap comes from bonds and cash, so look at both before deciding.`, state: 'open' };
  return null;
}

// ---------- the job ----------
let busy = false;
/** Every 5 minutes on a trading day. Research first thing and all day; decisions from 10:00; the summary after the close. */
export async function tick(t = now()) {
  if (busy || !(D.dataEnabled() || deps.test)) return 0; const on = legalGate('aiManager'), M = marketStatus(t); if (!isTradingDay(M.day)) return 0;
  const list = (await all(`SELECT m.*, u.role FROM aim_managers m JOIN users u ON u.id = m.user_id WHERE m.closed_at IS NULL AND (m.account IS NOT NULL OR ? OR u.role = 'admin')`, on ? 1 : 0)).map(row); if (!list.length) return 0;
  busy = true; try {
    if (!M.open || M.minutes > 600) await Q.researchTick(3).catch(e => console.warn('aim research', e.message));
    const after = M.minutes >= M.closeMin + 15, trading = R.tradingNow(M);
    if (!after && !trading) { for (const m of list.filter(x => x.account)) await V.sync(m, t, { fill, save, halt }).catch(e => e.status !== 409 && console.warn('aim sync', m.id, e.message)); return 0; }
    const rows = after ? [] : await deps.rows(), syms = new Set(['SPY', ...Object.values(R.CORE).flat()]); for (const m of list) Object.keys(m.book.hold).forEach(s => syms.add(s)); for (const r of rows) if (r.s?.total >= L.score - 15) syms.add(r.symbol); for (const o of await all("SELECT DISTINCT symbol FROM aim_orders WHERE status = 'open'")) syms.add(o.symbol);
    const px = await deps.quotes([...syms]); if (!px.SPY) return 0; let n = 0;
    if (after) { for (const m of list) try { if (await close(m, t, px)) n++; } catch (e) { if (e.status !== 409) console.warn('aim close', m.id, e.message); } return n; }
    // A member's own AI reads for that member only; when it fails, the site's AI does (AIM-02).
    const own = async (r, uid, site) => { const p = await deps.ownAi(uid); if (!p) return site(); const a = await once(`a${r.symbol}:${uid}`, () => deps.ai(r, { own: p, uid }).catch(() => null)); return a ? { ...a, by: p.name } : site(); };
    const seen = new Map(), once = (k, f) => { if (!seen.has(k)) seen.set(k, f()); return seen.get(k); }, c = SHARED.v && t - SHARED.at < 3600e3 && t >= SHARED.at ? SHARED.v : await deps.common(t); if (c !== SHARED.v && !c.core.missing.length) Object.assign(SHARED, { at: t, v: c });
    const shared = { ...c, rows, fresh: (s, day) => once('f' + s, () => deps.research(s, day).catch(() => null)), read: (r, uid) => own(r, uid, () => once('a' + r.symbol, () => deps.ai(r).catch(() => null))) };
    for (const m of list) try { await look(m, t, px, shared); n++; } catch (e) { if (e.status !== 409) console.warn('aim look', m.id, e.message); }
    return n;
  } finally { busy = false; }
}

// ---------- what the member does ----------
export async function start(user, body) {
  const S = R.cleanSettings(body); if (await current(user.id)) throw bad('It is already running. Use Start over to begin again.', 409);
  await run('INSERT INTO aim_managers (user_id, settings, book, created_at, updated_at) VALUES (?,?,?,?,?)', user.id, JSON.stringify(S), JSON.stringify(newBook(S.amount)), now(), now()); return current(user.id);
}
const mine = async (id, account) => { const m = await current(id, account); if (!m) throw bad('Start it first.', 404); return m; };
export async function change(user, body, account) {
  const m = await mine(user.id, account); if (body?.amount !== undefined && +body.amount !== m.settings.amount) throw bad('The starting amount is fixed once it runs. Use Start over to change it.');
  const S = R.cleanSettings({ ...body, amount: undefined }, m.settings);
  const r = await run('UPDATE aim_managers SET settings = ?, version = version + 1, updated_at = ? WHERE id = ?', JSON.stringify(S), now(), m.id); if (!r.changes) throw bad('Try again', 409);
  await run('INSERT INTO aim_decisions (manager_id, user_id, day, symbol, action, detail, at) VALUES (?,?,?,NULL,?,?,?)', m.id, user.id, marketStatus(now()).day, 'SETTINGS', JSON.stringify({ reason: 'You changed the settings.', settings: S }), now()); return current(user.id, account);
}
/** STOP: takes effect at once and cancels every open order, whatever else is going on (120). */
export async function stop(user, account) {
  const m = await mine(user.id, account), day = marketStatus(now()).day;
  await tx(async h => { await h.run("UPDATE aim_managers SET status = 'stopped', reason = 'You pressed Stop.', version = version + 1, updated_at = ? WHERE id = ?", now(), m.id); await cancelOpen(h, m, 'You pressed Stop.'); await log(h, m, day, null, 'STOP', { reason: 'You pressed Stop. Every open order was canceled.' }); });
  if (m.account) await V.flush(m).catch(e => { console.warn('aim stop', m.id, e.message); throw bad('It is stopped and sends nothing more, but your broker did not answer, so an order that is still open there may fill. Cancel it in your broker\'s app, or press STOP again.', 502); });
  return current(user.id, account);
}
export async function resume(user, account) {
  const m = await mine(user.id, account); if (m.status === 'on') return m;
  if (!sameRecords(m.book, replay(m.book.start, await all('SELECT * FROM aim_orders WHERE manager_id = ?', m.id), await all('SELECT * FROM aim_events WHERE manager_id = ?', m.id)))) throw bad('The records still do not match the portfolio, so it can\'t go on. Use Start over.', 409);
  const book = { ...m.book, base: pc(R.equityOf(m.book), m.book.base || m.book.peak) <= -L.halve ? R.equityOf(m.book) : m.book.base };
  await tx(async h => { await save(h, m, book, 'on', null); await log(h, m, marketStatus(now()).day, null, 'RESUME', { reason: 'You approved going on.' }); }); return current(user.id, account);
}
export async function restart(user, body) {
  const S = R.cleanSettings(body), m = await mine(user.id); await tx(async h => { await cancelOpen(h, m, 'You started over.'); await h.run('UPDATE aim_managers SET closed_at = ?, version = version + 1 WHERE id = ?', now(), m.id); await h.run('INSERT INTO aim_managers (user_id, settings, book, created_at, updated_at) VALUES (?,?,?,?,?)', user.id, JSON.stringify(S), JSON.stringify(newBook(S.amount)), now(), now()); }); return current(user.id);
}
export async function answer(user, id, yes, account) {
  const m = await mine(user.id, account), p = await one("SELECT * FROM aim_reports WHERE id = ? AND manager_id = ? AND kind = 'proposal'", +id || 0, m.id), d = p && JSON.parse(p.detail); if (!d || d.state !== 'open') throw bad('That suggestion is not open any more.', 404); if (typeof yes !== 'boolean') throw bad('Say yes or no.');
  const u = await run("UPDATE aim_reports SET detail = ? WHERE id = ? AND detail = ?", JSON.stringify({ ...d, state: yes ? 'accepted' : 'declined' }), p.id, p.detail); if (!u.changes) throw bad('Try again', 409); if (yes) await change(user, d.change, account); return current(user.id, account);
}

// ---------- real money: on and off (AIM-02) ----------
export async function startLive(user, body) {
  const account = String(body?.account || ''), a = await V.accountNow(user.id, account), c = await V.settingsNow(), cap = c.cap;
  if (c.stopped) throw bad('AI trading is paused right now. Try again later.', 409); if (a.live && !c.gate) throw bad('This is not available yet.', 403); if (a.blocked) throw bad('Your broker has restricted this account.', 409);
  const pct = Math.round(+body.pct * 10) / 10; if (!(pct >= V.CAP.min && pct <= cap)) throw bad(`Choose from ${V.CAP.min}% to ${cap}% of the account.`);
  if (body.version !== V.AGREE_V || !Array.isArray(body.agree) || body.agree.length !== V.AGREEMENT.length || !body.agree.every(x => x === true)) throw bad('Read and tick every line of the risk agreement first.');
  const amount = Math.floor(Math.min(a.equity * pct / 100, a.cash)); if (amount < V.MIN_START) throw bad(`It needs at least $${V.MIN_START} to work with. ${pct}% of this account, paid from its cash, is ${usd(Math.max(0, amount))}.`, 409);
  const S = { ...R.cleanSettings({ ...body, mode: undefined, amount: undefined }, { ...R.DEFAULTS, mode: 'live', pct, amount }) }; if (await current(user.id, account)) throw bad('It is already running in this account.', 409);
  const agreed = { v: V.AGREE_V, at: now(), pct, cap, real: a.live };
  await tx(async h => { const r = await h.run('INSERT INTO aim_managers (user_id, settings, book, created_at, updated_at, account, agreed) VALUES (?,?,?,?,?,?,?)', user.id, JSON.stringify(S), JSON.stringify(newBook(S.amount)), now(), now(), account, JSON.stringify(agreed));
    await log(h, { id: r.lastInsertRowid, user_id: user.id }, marketStatus(now()).day, null, 'START', { reason: `You turned it on for ${pct}% of the account (${usd(amount)}) and accepted the risks.` }); });
  return current(user.id, account);
}
/** Turns it off for good. What it bought stays in the account; nothing is sold. */
export async function endLive(user, account) {
  let m = await mine(user.id, account); if (!m.account) throw bad('That is the simulated portfolio.'); if (m.status !== 'stopped') await tx(async h => { await h.run("UPDATE aim_managers SET status = 'stopped', reason = 'You turned it off.', version = version + 1 WHERE id = ?", m.id); await cancelOpen(h, m, 'You turned it off.'); });
  const linked = await V.accounts(user.id).then(l => l.some(x => x.id === account)); m = await mine(user.id, account);
  if (linked) { await V.flush(m); await V.sync(m, now(), { fill, save, halt }); if ((await openOrders(m.id)).length) throw bad('It is stopped. Your broker is still canceling its orders; try again in a minute.', 409); }
  else await run("UPDATE aim_orders SET status = 'canceled', done_at = ?, detail = json_set(detail, '$.ended', 'The account was unlinked; look at your broker for how it ended.') WHERE manager_id = ? AND status = 'open'", now(), m.id);
  await tx(async h => { await h.run('UPDATE aim_managers SET closed_at = ?, version = version + 1 WHERE id = ?', now(), m.id); await log(h, m, marketStatus(now()).day, null, 'OFF', { reason: 'You turned it off. What it bought stays in your account.' }); }); return null;
}
