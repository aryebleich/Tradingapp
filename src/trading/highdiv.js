// High-dividend paper strategy (HOME-02E, #/strategies/highdiv): one $10,000 paper book for the whole site, so
// everyone sees the same record. On the first trading day of each month it picks up to 15 stocks from the
// dividend scanner (src/market/divscan.js), dividend safety first and yield second, and holds them in equal
// parts. The rules choose; an AI only writes the note that explains the month. Every trade pays an assumed
// cost, dividends come from Alpaca's corporate actions on the ex-dividend date, and the S&P 500 (SPY) and a
// dividend fund (SCHD) bought at the same moment run beside it. No price, no list or a stale list: no trade.
import express from 'express';
import { all, one, tx, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { marketStatus } from '../market/market-calendar.js';
import * as D from '../alpaca/data.js';
import { sectorOf, sicFor } from '../market/fundholdings.js';
import { llmEnabled, jsonCall } from '../ai/llm.js';

const r2 = (x, d = 2) => (x == null || !Number.isFinite(+x) ? null : +(+x).toFixed(d));
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const START = 10000, SIZE = 15, SECTOR_MAX = 3, COST = 0.0005, MIN_TRADE = 20, STALE = 4 * 864e5, BENCH = ['SPY', 'SCHD'];
export const NOTE = 'Paper money. This is an experiment, not investment advice, and it can lose money. Companies can cut or stop a dividend at any time.';
export const RULES = [
  'Safety first: a quick safety score of 70 or more, a payout of 80% of earnings or less, a profit last year, and no dividend cut.',
  'A yield from 3% to 10%. Higher yields are left out because they often mean the market expects a cut.',
  'Companies worth $2 billion or more, at $5 a share or more, that pay monthly or quarterly. No funds.',
  `Sorted by safety, then by yield. Up to ${SIZE} stocks in equal parts, at most ${SECTOR_MAX} from one sector. Empty places stay in cash.`,
  'A stock stays while it still passes a slightly looser check, so the book does not trade for small changes.',
  'Rebuilt on the first trading day of the month. Each trade pays an assumed 0.05%. Taxes are not counted.',
];

// ---------- the rules (pure) ----------
// Why a scanner row can't be in the book, or null. A stock already held gets slightly looser limits.
export function whyNot(r, held = false) {
  const L = held ? { safety: 60, payout: 90, growth: -1, minY: 2, maxY: 12 } : { safety: 70, payout: 80, growth: 0, minY: 3, maxY: 10 };
  if (!r) return 'No longer on the dividend list';
  if (r.kind !== 'stock') return 'Not a company';
  if (r.safety == null || r.payout == null || r.growth == null) return 'Not enough figures to judge the dividend';
  if (r.growth < L.growth) return `Dividend cut ${Math.abs(r.growth)}%`;
  if (r.profitable !== 1) return 'Did not make a profit last year';
  if (r.safety < L.safety) return `Safety score ${r.safety}`;
  if (r.payout > L.payout) return `Pays out ${r.payout}% of earnings`;
  if (r.yield < L.minY) return `Yield ${r.yield}% is too low`;
  if (r.yield > L.maxY) return `Yield ${r.yield}% is a warning sign`;
  if (held) return null;
  if (!(r.market_cap >= 2e9)) return 'Too small';
  if (!(r.price >= 5)) return 'Price under $5';
  if (!['monthly', 'quarterly'].includes(r.freq)) return 'Does not pay monthly or quarterly';
  return null;
}
const order = (a, b) => b.safety - a.safety || b.yield - a.yield || a.symbol.localeCompare(b.symbol);
export const candidates = rows => rows.filter(r => !whyNot(r)).sort(order);
// The month's list: what is held and still passes stays, then the best new ones fill the places.
export function choose(rows, held = [], sectors = {}) {
  const by = new Map(rows.map(r => [r.symbol, r])), n = {}, out = [], names = new Set(), room = r => !sectors[r.symbol] || (n[sectors[r.symbol]] || 0) < SECTOR_MAX;
  const add = r => { const name = String(r.name || r.symbol).toLowerCase(); if (names.has(name)) return; names.add(name); const s = sectors[r.symbol]; if (s) n[s] = (n[s] || 0) + 1; out.push({ ...r, sector: s || null }); };
  for (const r of held.map(s => by.get(s)).filter(r => r && !whyNot(r, true)).sort(order)) if (out.length < SIZE) add(r);
  for (const r of candidates(rows)) if (out.length < SIZE && !held.includes(r.symbol) && room(r)) add(r);
  return out;
}

// ---------- the book (pure) ----------
export const newBook = () => ({ cash: START, hold: {}, bench: {}, start: null, last: null, rebalanced: null });
export const equity = b => b.cash + Object.values(b.hold).reduce((a, h) => a + h.qty * h.px, 0);
// Splits and dividends with an ex-date after `after` and up to `to`, oldest first, each counted once. A split
// on the same day goes first, because the dividend is per new share.
export function applyEvents(book, ca, after, to, seen = new Set()) {
  const b = structuredClone(book), ev = [], within = d => d && d > after && d <= to;
  for (const [list, type] of [[ca.forward_splits, 'split'], [ca.reverse_splits, 'split'], [ca.cash_dividends, 'dividend']]) for (const x of list || []) {
    const rate = type === 'split' ? +x.new_rate / +x.old_rate : +x.rate; if (!within(x.ex_date) || !(rate > 0) || !Number.isFinite(rate)) continue;
    const key = `${type}|${x.symbol}|${x.ex_date}|${rate}|${x.special ? 1 : 0}`; if (seen.has(key)) continue; seen.add(key);
    ev.push({ key, type, symbol: x.symbol, day: x.ex_date, rate });
  }
  ev.sort((x, y) => x.day.localeCompare(y.day) || (x.type === 'split' ? 0 : 1) - (y.type === 'split' ? 0 : 1));
  const done = [];
  for (const e of ev) {
    const h = b.hold[e.symbol], k = b.bench[e.symbol]; if (!h && !k) continue;
    if (e.type === 'split') { for (const x of [h, k]) if (x) { x.qty *= e.rate; x.px /= e.rate; if (x.cost) x.cost /= e.rate; } done.push({ ...e, amount: 0 }); continue; }
    const amount = h ? h.qty * e.rate : 0;
    if (h) { b.cash += amount; h.divs = (h.divs || 0) + amount; }
    if (k) k.qty += k.qty * e.rate / k.px; // the funds put their dividends back in
    done.push({ ...e, amount: r2(amount, 4) });
  }
  return { book: b, events: done };
}
export function setPrices(book, px) {
  const b = structuredClone(book), missing = [];
  for (const [s, h] of [...Object.entries(b.hold), ...Object.entries(b.bench)]) if (px[s] > 0) h.px = +px[s]; else missing.push(s);
  return { book: b, missing };
}
// Move the book to equal parts of the list. A holding without a price is left alone and its value set aside.
export function rebalance(book, picks, px, day, reasons = {}) {
  const b = setPrices(book, px).book, trades = [];
  const list = picks.filter(p => px[p.symbol] > 0), want = new Map(list.map(p => [p.symbol, p]));
  const stuck = Object.entries(b.hold).filter(([s]) => !(px[s] > 0)).reduce((a, [, h]) => a + h.qty * h.px, 0);
  const each = (equity(b) - stuck) * 0.995 / SIZE; // half a percent stays free for costs
  const trade = (s, qty, why) => {
    const price = px[s], value = Math.abs(qty) * price, fee = value * COST, h = b.hold[s];
    if (qty < 0) { const pl = -qty * (price - h.cost); b.cash += value - fee; h.qty += qty; if (h.qty < 1e-6) delete b.hold[s]; trades.push({ symbol: s, side: 'sell', qty: r2(-qty, 4), price, value: r2(value), pl: r2(pl), why }); return; }
    b.cash -= value + fee;
    if (h) { h.cost = (h.cost * h.qty + value) / (h.qty + qty); h.qty += qty; } else { const p = want.get(s); b.hold[s] = { qty, cost: price, px: price, since: day, divs: 0, name: p.name, sector: p.sector }; }
    trades.push({ symbol: s, side: 'buy', qty: r2(qty, 4), price, value: r2(value), why });
  };
  for (const [s, h] of Object.entries(b.hold)) if (px[s] > 0 && !want.has(s)) trade(s, -h.qty, reasons[s] || 'Its place went to another stock');
  const diff = s => each / px[s] - (b.hold[s]?.qty || 0);
  for (const dir of [-1, 1]) for (const p of list) { const q = diff(p.symbol); if (Math.sign(q) === dir && Math.abs(q) * px[p.symbol] >= MIN_TRADE) trade(p.symbol, q, b.hold[p.symbol] ? 'Back to its equal part' : 'New on the list'); }
  if (!b.start) { b.start = day; for (const s of BENCH) if (px[s] > 0) b.bench[s] = { qty: START / px[s], px: px[s] }; }
  b.rebalanced = day;
  return { book: b, trades, costs: r2(trades.reduce((a, t) => a + t.value * COST, 0)) };
}
// The result of each month from the daily values: { day, equity, spy, schd, divs }, oldest first.
export function monthly(nav) {
  const out = []; let prev = { equity: START, spy: START, schd: START };
  const pc = (a, z) => (a > 0 && z > 0 ? r2((z / a - 1) * 100) : null);
  for (const m of [...new Set(nav.map(n => n.day.slice(0, 7)))]) {
    const days = nav.filter(n => n.day.startsWith(m)), z = days.at(-1);
    out.push({ month: m, ret: pc(prev.equity, z.equity), spy: pc(prev.spy, z.spy), schd: pc(prev.schd, z.schd), divs: r2(days.reduce((a, d) => a + (d.divs || 0), 0)), value: r2(z.equity) }); prev = z;
  }
  return out;
}
export function record(nav) {
  if (!nav.length) return null;
  const z = nav.at(-1), pc = v => (v > 0 ? r2((v / START - 1) * 100) : null); let hi = START, fall = 0;
  for (const n of nav) { hi = Math.max(hi, n.equity); fall = Math.min(fall, n.equity / hi - 1); }
  return { days: nav.length, value: r2(z.equity), ret: pc(z.equity), spy: pc(z.spy), schd: pc(z.schd), divs: r2(nav.reduce((a, n) => a + (n.divs || 0), 0)), fall: r2(fall * 100) };
}

// ---------- the note ----------
export function plainNote({ picks, sold, bought }) {
  if (!picks.length) return 'No stock passed the safety checks this month, so the book stays in cash.';
  const avg = k => r2(picks.reduce((a, p) => a + p[k], 0) / picks.length, 1);
  return `${picks.length} stocks, average yield ${avg('yield')}%, average safety score ${Math.round(avg('safety'))}. ${bought.length ? `New: ${bought.join(', ')}. ` : ''}${sold.length ? `Sold: ${sold.map(s => `${s.symbol} (${s.why.toLowerCase()})`).join(', ')}. ` : ''}${picks.length < SIZE ? `${SIZE - picks.length} places stay in cash because nothing else passed.` : ''}`.trim();
}
const PROMISE = /guarante|risk[- ]free|will (rise|grow|go up|outperform|beat)|you should (buy|sell)|safe investment/i;
async function writeNote(x) {
  const plain = plainNote(x); if (!llmEnabled() || !x.picks.length) return { note: plain, ai: false };
  try {
    const r = await jsonCall({ system: 'You explain a rules-based paper portfolio of dividend stocks in 3 or 4 short, plain sentences. The rules already chose the stocks. Say what changed and why, and one real risk of this group. Use only the figures given. Never predict prices or dividends, never tell the reader to buy or sell, never call anything safe or guaranteed.',
      user: JSON.stringify({ stocks: x.picks.map(p => ({ symbol: p.symbol, name: p.name, sector: p.sector, yield: p.yield, safety: p.safety, payout: p.payout, growth: p.growth })), new: x.bought, sold: x.sold.map(s => ({ symbol: s.symbol, reason: s.why })) }),
      schema: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'], additionalProperties: false }, maxTokens: 500 });
    const t = String(r.note || '').trim().slice(0, 900); return t && !PROMISE.test(t) ? { note: t, ai: true } : { note: plain, ai: false };
  } catch { return { note: plain, ai: false }; }
}

// ---------- the job ----------
const load = async () => { const r = await one('SELECT json, version FROM hdiv_book WHERE id = 1'); return { book: r ? JSON.parse(r.json) : newBook(), version: r?.version || 0 }; };
// Saved only when nobody changed the book since it was read, so two server processes can't both write.
async function save(h, book, version) {
  const r = version ? await h.run('UPDATE hdiv_book SET json = ?, version = version + 1 WHERE id = 1 AND version = ?', JSON.stringify(book), version) : await h.run('INSERT OR IGNORE INTO hdiv_book (id, json, version) VALUES (1, ?, 1)', JSON.stringify(book));
  if (!r.changes) throw bad('The book changed meanwhile', 409);
}
const saveEvents = async (h, events) => { for (const e of events) await h.run('INSERT OR IGNORE INTO hdiv_events (key, type, symbol, day, rate, amount) VALUES (?,?,?,?,?,?)', e.key, e.type, e.symbol, e.day, e.rate, e.amount); };
async function quotes(symbols, close) {
  const out = {}; if (!symbols.length) return out;
  for (const [s, v] of Object.entries(await D.snapshots(symbols))) { const p = close ? v?.dailyBar?.c ?? v?.price : v?.price ?? v?.latestTrade?.p ?? v?.dailyBar?.c; if (p > 0) out[s] = +p; }
  return out;
}
// The dividends and splits since the last look. A week is read again in case one was listed late, but never
// back past the last rebalance, when other shares were held.
async function events(book, day) {
  const syms = [...new Set([...Object.keys(book.hold), ...Object.keys(book.bench)])]; if (!syms.length || !book.last) return { book, events: [] };
  const week = new Date(Date.parse(book.last) - 7 * 864e5).toISOString().slice(0, 10), after = book.rebalanced > week ? book.rebalanced : week;
  const ca = await D.corporateActions({ symbols: syms, types: 'cash_dividend,forward_split,reverse_split', start: after, end: day, limit: 1000 });
  const seen = new Set((await all('SELECT key FROM hdiv_events WHERE day >= ?', after)).map(r => r.key));
  return applyEvents(book, ca, after, day, seen);
}
export async function runRebalance(day, t = now()) {
  const month = day.slice(0, 7);
  if (await one('SELECT month FROM hdiv_runs WHERE month = ?', month)) return { done: true };
  const at = (await one('SELECT MAX(updated_at) at FROM div_scan')).at; if (!at || t - at > STALE) return { skipped: 'The dividend list is not fresh' };
  const rows = await all("SELECT symbol, name, kind, price, yield, growth, payout, profitable, market_cap, freq, safety, updated_at FROM div_scan WHERE kind = 'stock' AND safety >= 60");
  const { book: before, version } = await load(), ev = await events(before, day), held = Object.keys(ev.book.hold);
  const top = candidates(rows).slice(0, 60).map(r => r.symbol), syms = [...new Set([...held, ...top])];
  const px = await quotes([...syms, ...BENCH], false); if (!BENCH.every(s => px[s] > 0)) return { skipped: 'No prices' };
  const sic = await sicFor(syms).catch(() => ({})), sectors = Object.fromEntries(syms.map(s => [s, sectorOf(sic[s])]));
  // Without the sectors (the SEC's files) the sector limit can't be kept, so the month waits for the next try.
  if (process.env.FREE_DATA !== 'off' && syms.filter(s => sectors[s]).length < syms.length / 2) return { skipped: 'No sectors' };
  const picks = choose(rows.filter(r => px[r.symbol] > 0), held, sectors), by = new Map(rows.map(r => [r.symbol, r]));
  const reasons = Object.fromEntries(held.map(s => [s, whyNot(by.get(s), true)]).filter(x => x[1]));
  const x = rebalance(ev.book, picks, px, day, reasons), sold = x.trades.filter(q => q.side === 'sell' && !x.book.hold[q.symbol]), bought = x.trades.filter(q => q.side === 'buy' && !ev.book.hold[q.symbol]).map(q => q.symbol);
  x.book.last = day; const n = await writeNote({ picks, sold, bought });
  const keep = picks.map(p => ({ symbol: p.symbol, name: p.name, sector: p.sector, yield: p.yield, safety: p.safety, payout: p.payout, growth: p.growth, freq: p.freq }));
  await tx(async h => {
    await save(h, x.book, version); await saveEvents(h, ev.events);
    await h.run('INSERT INTO hdiv_runs (month, day, picks, trades, costs, note, ai, at) VALUES (?,?,?,?,?,?,?,?)', month, day, JSON.stringify(keep), JSON.stringify(x.trades), x.costs, n.note, n.ai ? 1 : 0, t);
  });
  return { picks: keep.length, trades: x.trades.length };
}
export async function runMark(day, t = now()) {
  if (await one('SELECT day FROM hdiv_nav WHERE day = ?', day)) return { done: true };
  const { book, version } = await load(); if (!book.start) return { skipped: 'Not started' };
  const ev = await events(book, day), px = await quotes([...Object.keys(ev.book.hold), ...BENCH], true); if (!px.SPY) return { skipped: 'No prices' };
  const { book: b, missing } = setPrices(ev.book, px); b.last = day; b.missing = missing;
  await tx(async h => {
    await save(h, b, version); await saveEvents(h, ev.events);
    // Every dividend not in a day's value yet, the ones booked at a rebalance included.
    const divs = (await h.one("SELECT COALESCE(SUM(amount), 0) v FROM hdiv_events WHERE type = 'dividend' AND counted IS NULL")).v;
    await h.run('UPDATE hdiv_events SET counted = ? WHERE counted IS NULL', day);
    await h.run('INSERT INTO hdiv_nav (day, equity, cash, divs, spy, schd, at) VALUES (?,?,?,?,?,?,?)', day, r2(equity(b), 4), r2(b.cash, 4), r2(divs, 4), b.bench.SPY ? r2(b.bench.SPY.qty * b.bench.SPY.px, 4) : null, b.bench.SCHD ? r2(b.bench.SCHD.qty * b.bench.SCHD.px, 4) : null, t);
  });
  return { equity: r2(equity(b)) };
}
// Every 30 minutes on a trading day: the month's rebalance from 10:30 New York while the market is open, and
// the day's value after the close. A month that could not run (no list, no prices) is tried again.
export async function tick(t = now()) {
  if (!D.dataEnabled()) return 0;
  const m = marketStatus(t);
  if (m.open && m.minutes >= 630) return (await runRebalance(m.day, t)).trades || 0;
  if (!m.open && m.minutes >= 975) return (await runMark(m.day, t)).equity ? 1 : 0;
  return 0;
}

// ---------- the page ----------
export async function view() {
  const { book } = await load(), nav = await all('SELECT day, equity, cash, divs, spy, schd FROM hdiv_nav ORDER BY day'), runs = (await all('SELECT month, day, picks, trades, costs, note, ai FROM hdiv_runs ORDER BY month DESC LIMIT 24')).map(r => ({ ...r, picks: JSON.parse(r.picks), trades: JSON.parse(r.trades), ai: !!r.ai }));
  const eq = equity(book), info = new Map((runs[0]?.picks || []).map(p => [p.symbol, p]));
  const holdings = Object.entries(book.hold).map(([symbol, h]) => { const p = info.get(symbol) || {}, value = h.qty * h.px; return { symbol, name: h.name, sector: h.sector, since: h.since, value: r2(value), weight: r2(value / eq * 100, 1), pl: r2(value - h.qty * h.cost + (h.divs || 0)), divs: r2(h.divs || 0), yield: p.yield ?? null, safety: p.safety ?? null, payout: p.payout ?? null, stale: (book.missing || []).includes(symbol) }; }).sort((a, b) => (b.safety ?? 0) - (a.safety ?? 0) || (b.yield ?? 0) - (a.yield ?? 0));
  const step = Math.max(1, Math.ceil(nav.length / 400));
  return { started: book.start, start: START, record: record(nav), months: monthly(nav).reverse(), nav: nav.filter((x, i) => i % step === 0 || i === nav.length - 1).map(x => ({ day: x.day, equity: x.equity, spy: x.spy, schd: x.schd })),
    holdings, cash: r2(book.cash), runs, rules: RULES, size: SIZE, last: nav.at(-1)?.day || null, note: NOTE };
}
export const highdivRouter = (() => {
  const r = express.Router(); r.use(requireUser);
  r.get('/', async (req, res) => { if (!rateLimit('highdiv:' + req.user.id, 60, 60e3)) throw bad('Too many requests; try again in a minute.', 429); res.json(await view()); });
  // Buy the current list in equal parts on the member's own practice account. Never a real account.
  r.post('/copy', async (req, res) => {
    const dollars = Number(req.body?.dollars); if (!Number.isFinite(dollars) || dollars < 500 || dollars > 100000) throw bad('Enter an amount from $500 to $100,000');
    const { book } = await load(), syms = Object.keys(book.hold); if (!syms.length) throw bad('The strategy holds no stocks yet');
    if (!rateLimit('highdivcopy:' + req.user.id, 3, 600e3)) throw bad('You just did this. Try again in a few minutes.', 429);
    const { placeOrder, accountSummary } = await import('./brokers.js'), sum = await accountSummary(req.user.id, 'paper'); if (sum.cash < dollars) throw bad('Your practice account does not have that much cash');
    const each = r2(dollars / SIZE), placed = [], failed = [];
    for (const symbol of syms) try { await placeOrder(req.user.id, 'paper', { symbol, side: 'buy', notional: each, byHand: true, why: 'Copied from the high-dividend paper strategy.' }, 'manual'); placed.push(symbol); } catch (e) { failed.push({ symbol, error: String(e.message).slice(0, 160) }); }
    await audit(req.user.id, 'highdiv_copied', { dollars, placed: placed.length }, req.ip); res.json({ placed, failed, each });
  });
  return r;
})();
