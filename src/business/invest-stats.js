// BOOKS-04: analysis of the investments in the books (/api/books/invest/analysis and its parts): what everything was worth each
// day, returns next to the market, risk, where the money is, targets, goals and a look back. invest.js mounts it after checking who
// asks, and gives it only the accounts that person may see. Prices are the site's own; nothing here places an order.
import { all, run } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import * as D from '../alpaca/data.js';
import { xirr } from '../wealth/alts.js';
import { exposure, correlations, onDates, returns, summarize, mix6040 } from '../wealth/exposure.js';
import { concentration, kindOf, sectorOf } from '../wealth/portfoliorisk.js';
import * as I from './invest-core.js';
import { isDay } from './bankbooks-core.js';
import { csv } from './ownerbooks.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), r2 = v => (v == null || !Number.isFinite(v) ? null : I.r2(v)), sum = l => l.reduce((a, b) => a + b, 0), DAYS = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const PLAIN = s => /^[A-Z]{1,5}(\.[A-Z])?$/.test(s) || /^[A-Z]{2,6}\/USD$/.test(s), text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);

// ---------- pure ----------
/** What the accounts `ids` were worth at each day's close, and the money (or shares) that came in or left. close: symbol => { dates, closes } with the prices as they were (no split or dividend changes). A day without a price counts what was paid. */
export function history(events, accounts, ids, dates, close, fx = {}) {
  if (!dates.length) return []; const snaps = [], ccy = Object.fromEntries(accounts.map(a => [a.id, a.ccy || 'USD'])), at = {}, seen = {};
  const price = (s, day) => { const b = close[s]; if (!b?.dates?.length || b.dates[0] > day) return null; let lo = seen[s] || 0; if (b.dates[lo] > day) lo = 0; while (lo + 1 < b.dates.length && b.dates[lo + 1] <= day) lo++; seen[s] = lo; return b.closes[lo]; };
  I.replay(events, accounts, { until: dates.at(-1), onDay: (day, A) => { let cash = 0; const pos = {}; for (const id of ids) { const a = A[id]; if (!a) continue; cash += a.cash * (fx[ccy[id]] ?? 1); for (const [side, k] of [['long', 1], ['short', -1]]) for (const [s, l] of Object.entries(a[side])) { const p = (pos[s] ||= { qty: 0, basis: 0 }); for (const x of l) { p.qty += k * x.qty; p.basis += k * (x.basis ?? x.proceeds); } } } snaps.push({ day, cash, pos }); } });
  for (const e of events) { const from = ids.has(e.account), to = e.type === 'move' && ids.has(e.to); let v = 0; const worth = () => { const p = price(e.symbol, e.day); return p == null ? e.amount || 0 : p * e.qty * I.mult(e.symbol); };
    if (e.type === 'deposit' && from) v = e.amount * (e.fx || 1); else if (e.type === 'withdraw' && from) v = -e.amount * (e.fx || 1); else if (e.type === 'sharesin' && from) v = worth(); else if (e.type === 'sharesout' && from) v = -worth(); else if (e.type === 'move' && from !== to) v = (to ? 1 : -1) * ((e.amount || 0) + (e.symbol && e.qty ? (price(e.symbol, e.day) ?? 0) * e.qty * I.mult(e.symbol) : 0));
    if (v) { const d = dates.find(x => x >= e.day); if (d) at[d] = (at[d] || 0) + v; } }
  let j = -1; const out = []; for (const day of dates) { while (j + 1 < snaps.length && snaps[j + 1].day <= day) j++; if (j < 0) continue; const s = snaps[j]; let v = s.cash; for (const [k, p] of Object.entries(s.pos)) { const x = price(k, day); v += x == null ? p.basis : x * p.qty * I.mult(k); } out.push({ day, equity: I.r2(v), flow: I.r2(at[day] || 0) }); }
  return out;
}
/** Each day's result without the money moved: what came in counts from the morning, what left from the evening, so a large deposit into a small account is no gain. */
export const daily = h => h.slice(1).map((x, i) => { const base = h[i].equity + Math.max(0, x.flow); return base > 0 ? (x.equity - Math.min(0, x.flow)) / base - 1 : 0; });
/** Time-weighted (how the choices did) and money-weighted (how the money did). Under a year, neither is made yearly. */
export function performance(h) {
  if (h.length < 2) return null; const rs = daily(h), total = rs.reduce((g, r) => g * (1 + r), 1) - 1, days = DAYS(h[0].day, h.at(-1).day), flows = [{ date: h[0].day, amount: -h[0].equity }, ...h.slice(1).filter(x => x.flow).map(x => ({ date: x.day, amount: -x.flow })), { date: h.at(-1).day, amount: h.at(-1).equity }].filter(f => f.amount), rate = days >= 1 ? xirr(flows) : null, year = days >= 365;
  return { from: h[0].day, to: h.at(-1).day, days: Math.round(days), start: h[0].equity, end: h.at(-1).equity, added: r2(sum(h.slice(1).map(x => x.flow))), gain: r2(h.at(-1).equity - h[0].equity - sum(h.slice(1).map(x => x.flow))), twr: r2(total * 100), twrYear: year ? r2(((1 + total) ** (365.25 / days) - 1) * 100) : null, mwr: rate == null ? null : year ? rate : r2(((1 + rate / 100) ** (days / 365.25) - 1) * 100), mwrYearly: year };
}
const mean = l => sum(l) / (l.length || 1), sd = l => { const m = mean(l); return Math.sqrt(mean(l.map(x => (x - m) ** 2))); };
export function betaOf(a, m) { const n = Math.min(a.length, m.length); if (n < 60) return null; const x = a.slice(-n), y = m.slice(-n), mx = mean(x), my = mean(y), v = sum(y.map(k => (k - my) ** 2)); return v ? sum(x.map((k, i) => (k - mx) * (y[i] - my))) / v : null; }
/** Risk of daily results: how much they move, the worst fall, the return per unit of risk over short-term Treasuries, and beta. Needs 60 trading days. */
export function risk(rs, market, bills) {
  if (rs.length < 60) return null; const s = summarize(rs), n = Math.min(rs.length, bills?.length || 0), extra = n >= 60 ? rs.slice(-n).map((r, i) => r - bills[bills.length - n + i]) : null, dev = extra ? sd(extra) : 0;
  return { days: rs.length, volatility: s.volatilityPct, drawdown: s.maxDrawdownPct, sharpe: dev > 1e-9 ? r2(mean(extra) / dev * Math.sqrt(252)) : null, beta: r2(betaOf(rs, market)), best: r2(Math.max(...rs) * 100), worst: r2(Math.min(...rs) * 100) };
}
/** What the same money, moved on the same days, would be worth in one fund. closes line up with h. */
export function sameMoney(h, closes) { if (!h.length || closes.length !== h.length || !(closes[0] > 0)) return null; let units = h[0].equity / closes[0]; for (let i = 1; i < h.length; i++) units += h[i].flow / closes[i]; return r2(units * closes.at(-1)); }
export const groups = (rows, key) => { const m = {}, t = sum(rows.map(r => r.value)); for (const r of rows) m[key(r)] = (m[key(r)] || 0) + r.value; return Object.entries(m).map(([name, value]) => ({ name, value: r2(value), pct: t ? r2(value / t * 100) : 0 })).filter(x => x.value).sort((a, b) => b.value - a.value); };
/** What to buy or sell to be back at the targets. rows: [{ name, value }]; targets: { name: percent }; band: leave what is this close; add: new money; noSell: put only the new money to work. */
export function rebalance(rows, targets, { band = 0, add = 0, noSell = false } = {}) {
  const total = sum(rows.map(r => r.value)) + add, have = Object.fromEntries(rows.map(r => [r.name, r.value])), names = [...new Set([...Object.keys(targets), ...rows.map(r => r.name)])]; if (!(total > 0)) return [];
  const list = names.map(name => { const v = have[name] || 0, target = targets[name] || 0; return { name, value: r2(v), pct: r2(v / total * 100), target, off: total * target / 100 - v }; }), short = sum(list.map(x => Math.max(0, x.off)));
  return list.map(({ off, ...x }) => ({ ...x, move: r2(noSell ? (short ? Math.max(0, off) * Math.min(1, add / short) : 0) : Math.abs(x.pct - x.target) > band ? off : 0) })).sort((a, b) => b.target - a.target || b.value - a.value);
}
/** What a goal asks for: how much a year the money would have to earn, and how much to add a month at the owner's own guess of growth. */
export function goal({ amount, date, monthly = 0 }, value, today, growth = 0) {
  const months = Math.max(0, Math.round(DAYS(today, date) / 30.4375)), end = (r, add) => { const m = (1 + r) ** (1 / 12) - 1; let v = value; for (let i = 0; i < months; i++) v = v * (1 + m) + add; return v; }; if (!months) return { months, done: value >= amount, need: null, add: null, at: r2(value) };
  let lo = -0.9, hi = 1, need = null; if (end(lo, monthly) < amount && end(hi, monthly) >= amount) { for (let i = 0; i < 80; i++) { const k = (lo + hi) / 2; if (end(k, monthly) < amount) lo = k; else hi = k; } need = r2(hi * 100); }
  const zero = end(growth / 100, 0), one = end(growth / 100, 1) - zero; return { months, done: value >= amount, need, add: r2(Math.max(0, (amount - zero) / one)), at: r2(end(growth / 100, monthly)) };
}
/** A fixed mix over past days, put back to its shares each day. mix: { SYMBOL: percent }; series: closes on the same days. */
export function lookBack(mix, series) { const s = Object.keys(mix), n = Math.min(...s.map(k => series[k]?.length || 0)), rs = s.map(k => returns(series[k].slice(-n))), t = sum(Object.values(mix)); return n < 61 ? [] : rs[0].map((_, i) => sum(s.map((k, j) => mix[k] / t * rs[j][i]))); }
/** A person's own report: the figures of a period by account, symbol, person, broker, plan or kind. */
export function byGroup(s, key, from, to) {
  const m = {}, g = k => (m[k || 'Not named'] ||= { name: k || 'Not named', sales: 0, proceeds: 0, shortTerm: 0, longTerm: 0, dividends: 0, interest: 0, costs: 0 });
  for (const r of s.realized) if (r.sold >= from && r.sold <= to) { const x = g(key(r)); x.sales++; x.proceeds += r.proceeds; x.shortTerm += r.futures ? r.net * 0.4 : r.long ? 0 : r.net; x.longTerm += r.futures ? r.net * 0.6 : r.long ? r.net : 0; }
  const col = { dividend: 'dividends', capgain: 'dividends', interest: 'interest', lending: 'interest', fee: 'costs', margin: 'costs', tax: 'costs' }; for (const i of s.income) if (col[i.kind] && i.day >= from && i.day <= to) g(key(i))[col[i.kind]] += i.amount;
  return Object.values(m).map(x => { for (const k in x) if (k !== 'name') x[k] = r2(x[k]); return { ...x, total: r2(x.shortTerm + x.longTerm + x.dividends + x.interest + x.costs) }; }).sort((a, b) => b.total - a.total);
}

// ---------- prices ----------
const REGION = { VXUS: 'Outside the US', IXUS: 'Outside the US', VEA: 'Developed, outside the US', EFA: 'Developed, outside the US', IEFA: 'Developed, outside the US', VWO: 'Emerging markets', EEM: 'Emerging markets', IEMG: 'Emerging markets', VT: 'Worldwide', ACWI: 'Worldwide', VGK: 'Europe', EWJ: 'Japan', FXI: 'China', MCHI: 'China', INDA: 'India', EWZ: 'Brazil', EWC: 'Canada', EWU: 'United Kingdom', EIS: 'Israel', BNDX: 'Outside the US' };
export async function closes(symbols, start, end, adjustment = 'all') { // ten at a time: one answer holds up to 50,000 days
  const out = {}, l = [...new Set(symbols)].filter(PLAIN); let missing = false;
  await Promise.all([...Array(Math.ceil(l.length / 10)).keys()].map(async i => { const got = await D.barsKept(l.slice(i * 10, i * 10 + 10), { start, end, limit: 10000, ...(adjustment === 'all' ? {} : { adjustment }) }).catch(() => { missing = true; return {}; }); for (const [s, b] of Object.entries(got)) if (b?.length) out[s] = { dates: b.map(x => x.t.slice(0, 10)), closes: b.map(x => x.c) }; })); return { of: out, missing };
}
export const LIMITS = { holding: 20, sector: 40 }, cleanLimits = l => ({ holding: Math.min(100, Math.max(1, +l?.holding || LIMITS.holding)), sector: Math.min(100, Math.max(1, +l?.sector || LIMITS.sector)) });
const PERIOD = { ytd: t => t.slice(0, 4) + '-01-01', year: t => I.addDays(t, -365), three: t => I.addDays(t, -1096), all: () => '0000' };

/** Adds the routes. h: { may, note, pick, value, events, today, O, rates } of invest.js. */
export function statsRoutes(r, { may, note, pick, value, events, brokers, today, O, rates }) {
  const owner = may('owner'), sorter = may('owner', 'bookkeeper'), labels = async o => Object.fromEntries((await all('SELECT symbol, data FROM bk_labels WHERE user_id = ?', o)).map(x => [x.symbol, JSON.parse(x.data)])), planOf = async o => ({ targets: {}, band: 5, goals: [], growth: 0, ...(await getSetting(o, 'booksPlan', {})) });
  const about = (s, L) => { const u = I.option(s)?.root || s; return { kind: I.option(s) ? 'Options' : kindOf(s), sector: L[s]?.sector || L[u]?.sector || sectorOf(u), region: L[s]?.region || REGION[u] || (s.includes('/') ? 'Crypto' : PLAIN(u) ? 'Listed in the US' : 'Not named'), strategy: L[s]?.strategy || 'Not named' }; };
  const limit = req => { if (!rateLimit('invest-stats:' + req.user.id, 150, 3600e3)) throw bad('Too many looks in an hour. Try again later.', 429); };

  r.get('/analysis', async (req, res) => {
    limit(req); const o = O(req), t = today(), [s, L, plan] = await Promise.all([pick(req), labels(o), planOf(o)]), v = await value(o, s), names = Object.fromEntries(s.list.map(a => [a.id, a])), rows = v.holdings.map(h => ({ ...h, value: h.value ?? h.basis, ...about(h.symbol, L) })), cash = v.accounts.map(a => ({ account: a.id, value: a.cashUsd || 0 })), long = rows.filter(h => h.value > 0), money = [...long, ...cash.filter(c => c.value > 0).map(c => ({ ...c, kind: 'Cash', sector: 'Cash', region: 'Cash', strategy: 'Cash' }))];
    const bySymbol = [...rows.reduce((m, h) => { const x = m.get(h.symbol) || { symbol: h.symbol, value: 0, ...about(h.symbol, L) }; x.value += h.value; return m.set(h.symbol, x); }, new Map()).values()], up = bySymbol.filter(h => h.value > 0), equity = v.total.value, end = I.addDays(t, -1), first = s.events[0]?.day, start = first && I.addDays(first > I.addDays(t, -3650) ? first : I.addDays(t, -3650), -10), yearAgo = I.addDays(t, -400);
    const out = { on: D.dataEnabled(), today: t, equity, allocation: { kind: groups(money, x => x.kind), account: groups(money, x => names[x.account].name), broker: groups(money, x => names[x.account].broker || 'Not named'), sector: groups(money, x => x.sector), region: groups(money, x => x.region), strategy: groups(money, x => x.strategy), currency: groups([...long.map(x => ({ value: x.value, c: 'USD' })), ...cash.filter(c => c.value > 0).map(c => ({ ...c, c: names[c.account].ccy }))], x => x.c) }, symbols: bySymbol.map(x => ({ symbol: x.symbol, value: r2(x.value), kind: x.kind, sector: x.sector, region: x.region, strategy: L[x.symbol]?.strategy || '' })), limits: cleanLimits(plan.limits), exposure: exposure(bySymbol.filter(x => !I.option(x.symbol)), equity) };
    const conc = concentration(up, equity), invested = sum(up.map(x => x.value)); out.concentration = { top: conc.top, top3Pct: conc.top3Pct, actsLike: conc.actsLike, holdings: conc.holdings }; out.warnings = [...up.filter(x => invested && x.value / invested * 100 > out.limits.holding).map(x => `${x.symbol} is ${Math.round(x.value / invested * 100)}% of the holdings. Your limit is ${out.limits.holding}%.`), ...groups(up, x => x.sector).filter(g => g.pct > out.limits.sector && !['Broad market', 'Bonds', 'Other'].includes(g.name)).map(g => `${g.name} is ${Math.round(g.pct)}% of the holdings. Your limit is ${out.limits.sector}%.`)];
    if (out.on && first && start < end) {
      const ever = [...new Set(s.events.flatMap(e => [e.symbol, e.to]).filter(x => typeof x === 'string'))].filter(PLAIN).slice(0, 150), now = bySymbol.map(x => x.symbol).filter(PLAIN).slice(0, 40), [raw, adj, fx, evs, accts] = await Promise.all([closes(ever, start, end, 'raw'), closes([...now, 'SPY', 'BND', 'BIL'], start < yearAgo ? start : yearAgo, end), rates(s.list), events(o), brokers(o)]), spy = adj.of.SPY;
      if (spy) {
        const ids = new Set(s.list.map(a => a.id)), dates = spy.dates.filter(d => d >= first), h = history(evs, accts, ids, dates, raw.of, fx), on = (b, ds) => (b ? onDates(b, ds) : []), all1 = h.length; out.noPrice = [...new Set(s.events.map(e => e.symbol).filter(x => x && !raw.of[x]))].slice(0, 20); out.partial = raw.missing || adj.missing;
        const P = Object.hasOwn(PERIOD, req.query.period) ? req.query.period : 'all', from = PERIOD[P](t), k = Math.max(0, h.findIndex(x => x.day >= from) - 1), cut = h.slice(h.findIndex(x => x.day >= from) < 0 ? h.length : k), lead = cut.findIndex(x => x.equity > 0), hh = lead < 0 ? [] : cut.slice(lead), ds = hh.map(x => x.day), S = on(spy, ds), Bn = on(adj.of.BND, ds), Bl = on(adj.of.BIL, ds), mine = daily(hh), sp = returns(S), bn = Bn.length === ds.length ? returns(Bn) : null; out.period = P; out.performance = performance(hh);
        if (hh.length > 1) { out.risk = risk(mine, sp, Bl.length === ds.length ? returns(Bl) : null); const g = rs => rs.reduce((a, x) => (a.push(r2((1 + (a.at(-1) || 0) / 100) * (1 + x) * 100 - 100)), a), [0]), step = Math.max(1, Math.ceil(ds.length / 400)), thin = l => l.filter((_, i) => i % step === 0 || i === l.length - 1); out.chart = { days: thin(ds), mine: thin(g(mine)), market: thin(g(sp)), value: thin(hh.map(x => x.equity)) };
          out.benchmarks = [{ name: 'Yours', ...summarize(mine) }, { name: 'S&P 500', ...summarize(sp) }, ...(bn ? [{ name: '60/40 mix', ...summarize(mix6040(sp, bn)) }, { name: 'Bonds (BND)', ...summarize(bn) }] : [])]; out.sameMoney = sameMoney(hh, S); }
        const last = spy.dates.filter(d => d >= yearAgo), m = returns(on(spy, last)), ser = Object.fromEntries(now.filter(x => adj.of[x]).map(x => [x, returns(on(adj.of[x], last))])); out.correlations = correlations(bySymbol.filter(x => ser[x.symbol]), ser); for (const x of out.symbols) x.beta = ser[x.symbol] ? r2(betaOf(ser[x.symbol], m)) : null; out.days = all1;
      }
      const opts = bySymbol.filter(x => I.option(x.symbol)).map(x => x.symbol); if (opts.length) try { const { quotes } = await import('../trading/optiondata.js'), q = (await quotes(opts.slice(0, 100))).quotes, qty = Object.fromEntries(v.holdings.map(x => [x.symbol, 0])); for (const x of v.holdings) qty[x.symbol] += x.qty; out.greeks = q.map(x => ({ symbol: x.symbol, qty: qty[x.symbol], delta: x.delta == null ? null : r2(x.delta * 100 * qty[x.symbol]), theta: x.theta == null ? null : r2(x.theta * 100 * qty[x.symbol]), iv: x.iv == null ? null : r2(x.iv * 100) })); } catch { /* shown without them */ }
    }
    if (req.bk.role === 'owner') { const bank = sum((await all("SELECT balance FROM bk_accounts WHERE user_id = ? AND balance IS NOT NULL", o)).map(b => b.balance / 100)), whole = !req.query.account && !req.query.person, base = [...up.map(x => ({ name: x.symbol, value: x.value })), { name: 'CASH', value: Math.max(0, v.total.cash) }]; out.plan = { ...plan, rows: Object.keys(plan.targets).length ? rebalance(base, plan.targets, { band: plan.band, add: Math.max(0, Math.min(1e9, +req.query.add || 0)), noSell: req.query.nosell === '1' }) : [], goals: whole ? plan.goals.map(g => ({ ...g, ...goal(g, equity + bank, t, plan.growth) })) : null, worth: r2(equity + bank) }; }
    res.json(out);
  });
  r.put('/label', sorter, async (req, res) => { const b = req.body || {}, s = text(b.symbol, 40).toUpperCase(); if (!s) throw bad('Which symbol?'); const d = Object.fromEntries(['strategy', 'sector', 'region', 'coupon'].map(k => [k, text(b[k], 40)]).filter(([, x]) => x)); if (isDay(b.maturity)) d.maturity = b.maturity; await run('DELETE FROM bk_labels WHERE user_id = ? AND symbol = ?', O(req), s); if (Object.keys(d).length) await run('INSERT INTO bk_labels (user_id, symbol, data) VALUES (?,?,?)', O(req), s, JSON.stringify(d)); await note(req, 'invest_label', { symbol: s }); res.json({ ok: true }); });
  r.put('/plan', owner, async (req, res) => {
    const b = req.body || {}, p = await planOf(O(req)), n = (x, lo, hi, w) => { const k = +x; if (!Number.isFinite(k) || k < lo || k > hi) throw bad(`Check the ${w}.`); return k; };
    if (b.targets != null) { const t = {}; for (const line of String(b.targets).slice(0, 4000).split(/\n/)) { if (!line.trim()) continue; const m = /^\s*([A-Za-z0-9./]+)[\s,;:]+([\d.]+)\s*%?\s*$/.exec(line); if (!m) throw bad(`I can’t read “${text(line, 40)}”. Write one per line, such as ABC 25.`); t[m[1].toUpperCase()] = n(m[2], 0, 100, 'percent'); } const all1 = sum(Object.values(t)); if (Object.keys(t).length && Math.abs(all1 - 100) > 0.01) throw bad(`The targets add up to ${r2(all1)}%. They must be 100%, with CASH for what stays in cash.`); p.targets = t; }
    if (b.band != null) p.band = n(b.band, 0, 50, 'room around a target'); if (b.growth != null) p.growth = n(b.growth, -20, 15, 'growth a year (up to 15%)'); if (b.limits) p.limits = cleanLimits(b.limits);
    if (b.goal) { const g = { id: Date.now().toString(36), name: text(b.goal.name, 60), amount: n(String(b.goal.amount).replace(/[$,]/g, ''), 1, 1e12, 'amount'), date: b.goal.date, monthly: n(String(b.goal.monthly || 0).replace(/[$,]/g, ''), 0, 1e9, 'monthly amount') }; if (!g.name || !isDay(g.date) || g.date <= today()) throw bad('Give the goal a name and a day in the future.'); if (p.goals.length >= 20) throw bad('Up to 20 goals.'); p.goals = [...p.goals, g]; }
    if (b.dropGoal) p.goals = p.goals.filter(g => g.id !== b.dropGoal); await setSetting(O(req), 'booksPlan', p); await note(req, 'invest_plan', {}); res.json({ ok: true });
  });
  // A look back: a mix the person types (or today's holdings) over the last years.
  r.post('/lookback', async (req, res) => {
    limit(req); if (!D.dataEnabled()) throw bad('Past prices are not available right now.', 503); const years = Math.min(10, Math.max(1, Math.round(+req.body?.years || 5))), mix = {}; let typed = String(req.body?.mix || '').slice(0, 2000);
    if (typed.trim()) for (const line of typed.split(/\n|,/)) { if (!line.trim()) continue; const m = /^\s*([A-Za-z./]+)[\s:]+([\d.]+)\s*%?\s*$/.exec(line); if (!m || !(+m[2] > 0) || !PLAIN(m[1].toUpperCase())) throw bad(`I can’t read “${text(line, 40)}”. Write one per line, such as SPY 60.`); mix[m[1].toUpperCase()] = (mix[m[1].toUpperCase()] || 0) + +m[2]; }
    else { const v = await value(O(req), await pick(req)); for (const h of v.holdings) if (h.qty > 0 && PLAIN(h.symbol)) mix[h.symbol] = (mix[h.symbol] || 0) + (h.value ?? h.basis); } const S = Object.keys(mix); if (!S.length) throw bad('Nothing to look back on. Type a mix.'); if (S.length > 40) throw bad('Up to 40 symbols.');
    const t = today(), { of } = await closes([...S, 'SPY'], I.addDays(t, -365 * years), I.addDays(t, -1)), none = S.filter(s => !of[s]); if (none.length || !of.SPY) throw bad(`No past prices for ${none.join(', ') || 'SPY'}.`); const from = [...S, 'SPY'].map(s => of[s].dates[0]).sort().at(-1), dates = of.SPY.dates.filter(d => d >= from), ser = Object.fromEntries([...S, 'SPY'].map(s => [s, onDates(of[s], dates)])), rs = lookBack(mix, ser); if (!rs.length) throw bad('There are fewer than 60 shared trading days.'); const sp = returns(ser.SPY).slice(-rs.length), T = sum(Object.values(mix));
    res.json({ from: dates.at(-rs.length - 1), to: dates.at(-1), short: DAYS(from, I.addDays(t, -365 * years)) < -10 ? S.filter(s => of[s].dates[0] === from) : [], mix: S.map(s => ({ symbol: s, pct: r2(mix[s] / T * 100) })), rows: [{ name: 'This mix', ...summarize(rs), ...risk(rs, sp) }, { name: 'S&P 500 (SPY)', ...summarize(sp), ...risk(sp, sp) }] });
  });
  const custom = async req => { const s = await pick(req), q = req.query, L = await labels(O(req)), names = Object.fromEntries(s.list.map(a => [a.id, a])), key = { account: x => names[x.account].name, broker: x => names[x.account].broker, person: x => names[x.account].person, symbol: x => x.symbol, strategy: x => L[x.symbol]?.strategy, month: x => (x.sold || x.day).slice(0, 7) }, by = Object.hasOwn(key, q.group) ? q.group : 'symbol', from = isDay(q.from) ? q.from : today().slice(0, 4) + '-01-01', to = isDay(q.to) ? q.to : today(); return { by, from, to, rows: byGroup(s, key[by], from, to) }; };
  r.get('/custom', async (req, res) => res.json(await custom(req)));
  r.get('/custom.csv', async (req, res) => { const c = await custom(req), cols = [['name', 'Name'], ['sales', 'Sales'], ['proceeds', 'Proceeds'], ['shortTerm', 'Short-term'], ['longTerm', 'Long-term'], ['dividends', 'Dividends'], ['interest', 'Interest'], ['costs', 'Fees, margin interest, tax'], ['total', 'Total']]; await note(req, 'export', { file: 'custom' }); res.type('text/csv').attachment(`brightolio-${c.by}-${c.from}-${c.to}.csv`).send(csv([cols.map(x => x[1]), ...c.rows.map(x => cols.map(([k]) => x[k]))])); });
}
