// BOOKS-03: brokerage accounting (/api/books/invest): accounts at any broker, every transaction in one ledger, tax lots, wash
// sales, corporate actions, the 1099 check, estimated tax and the reports. The calculations are in invest-core.js; nothing worked
// out is stored, so a correction changes every figure after it. Mounted by bankbooks.js, which has already checked who asks.
// An account marked personal is left out for an accountant and a bookkeeper. This page only reads brokers; it never places an order.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { tradingForAccount } from '../alpaca/connections.js';
import * as D from '../alpaca/data.js';
import { loadAccounts } from '../trading/consolidate.js';
import { getSetting } from '../core/settings.js';
import { ratesFor } from '../wealth/taxrates.js';
import { taxOn, PERIODS } from '../wealth/books.js';
import { xlsx } from '../core/xlsx.js';
import * as I from './invest-core.js';
import { csvRows, csvIds, toCents, toDay, isDay } from './bankbooks-core.js';
import { CURRENCIES, fxRate } from './routes.js';
import { csv } from './ownerbooks.js';
import { statsRoutes } from './invest-stats.js';
import { recordsRoutes, openDays, rulesOf } from './invest-records.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), r2 = I.r2;
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
/** A number as a person or a broker writes it: "1,234.5", "$12", "(3.10)". */
export function num(v) { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s.replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); if (Number.isFinite(n)) return n; const c = toCents(s); return c == null ? null : c / 100; }
export const KINDS = { taxable: 'Taxable account', ira: 'Traditional IRA', roth: 'Roth IRA', '401k': '401(k) or other plan', hsa: 'HSA' }, METHODS = { fifo: 'First in, first out (what brokers use unless told otherwise)', lifo: 'Last in, first out', hifo: 'Highest cost first' };

// ---------- what is kept ----------
const seen = role => (role === 'owner' ? '' : " AND use = 'business'");
export const brokers = async (owner, role = 'owner') => (await all(`SELECT * FROM bk_brokers WHERE user_id = ?${seen(role)} ORDER BY id`, owner)).map(a => ({ ...a, id: +a.id, retirement: a.kind !== 'taxable' }));
const parse = r => ({ ...JSON.parse(r.data), id: +r.id, account: +r.account_id, day: r.day, type: r.type });
export const events = async owner => (await all('SELECT id, account_id, day, type, data FROM bk_inv WHERE user_id = ? AND waits = 0 ORDER BY day, id', owner)).map(parse);
/** Everything worked out, over all accounts (a wash sale can be in another one), then cut down to what this person may see. */
export async function state(owner, role = 'owner', { until, onDay } = {}) {
  const accts = await brokers(owner), ev = await events(owner), s = I.replay(ev, accts, { until, onDay }), mine = new Set(accts.filter(a => role === 'owner' || a.use === 'business').map(a => a.id)); return cut({ ...s, events: ev, list: accts }, mine);
}
export const cut = (s, ids) => ({ ...s, accounts: Object.fromEntries(Object.entries(s.accounts).filter(([k]) => ids.has(+k))), realized: s.realized.filter(r => ids.has(r.account)), income: s.income.filter(r => ids.has(r.account)), problems: s.problems.filter(r => ids.has(r.account)), flows: s.flows.filter(r => ids.has(r.account)), events: s.events.filter(e => ids.has(e.account)), list: s.list.filter(a => ids.has(a.id)) });

// ---------- prices ----------
/** Prices in dollars: the site's own market data for US stocks, funds, crypto and options; anything else is the price the owner typed. */
export async function prices(owner, symbols) {
  const out = {}, typed = Object.fromEntries((await all('SELECT symbol, price, day FROM bk_quotes WHERE user_id = ?', owner)).map(q => [q.symbol, q])), opts = symbols.filter(s => I.option(s)), plain = symbols.filter(s => /^[A-Z]{1,5}(\.[A-Z])?$/.test(s) || /^[A-Z]{2,6}\/USD$/.test(s)); let live = true;
  if (D.dataEnabled()) {
    await Promise.all([...Array(Math.ceil(plain.length / 100)).keys()].map(async i => { const got = await D.snapshots(plain.slice(i * 100, i * 100 + 100)).catch(() => { live = false; return {}; }); for (const [s, x] of Object.entries(got)) if (x?.price > 0) out[s] = { price: x.price, at: x.latestTrade?.t || null, change: x.change ?? null, from: 'market' }; }));
    if (opts.length) try { const { quotes } = await import('../trading/optiondata.js'); for (const q of (await quotes(opts.slice(0, 200))).quotes) { const p = q.bid != null && q.ask > 0 ? (q.bid + q.ask) / 2 : q.last; if (p != null) out[q.symbol] = { price: p, at: q.at || null, change: null, from: 'market' }; } } catch { live = false; }
  } else live = false;
  for (const s of symbols) if (!out[s] && typed[s]) out[s] = { price: +typed[s].price, at: typed[s].day, change: null, from: 'typed' };
  return { of: s => out[s]?.price ?? null, info: out, live };
}
async function rates(accts) { const r = {}; for (const c of new Set(accts.map(a => a.ccy))) r[c] = c === 'USD' ? 1 : await fxRate(c, 'USD').catch(() => null); return r; }
/** What each account and everything together is worth now. */
export async function value(owner, s) {
  const symbols = [...new Set(Object.values(s.accounts).flatMap(a => [...Object.keys(a.long), ...Object.keys(a.short)]))], [p, fx] = await Promise.all([prices(owner, symbols), rates(s.list)]), hold = I.holdings(s, p.of), list = s.list.map(a => {
    const cash = s.accounts[a.id].cash, h = hold.filter(x => x.account === a.id), usd = fx[a.ccy] == null ? null : r2(cash * fx[a.ccy]), securities = r2(h.filter(x => x.qty > 0).reduce((t, x) => t + (x.value ?? x.basis), 0)), shorts = r2(h.filter(x => x.qty < 0).reduce((t, x) => t + (x.value ?? x.basis), 0));
    return { id: a.id, name: a.name, broker: a.broker, kind: a.kind, person: a.person, ccy: a.ccy, use: a.use, method: a.method, last4: a.last4, linked: a.ref, cash: r2(cash), cashUsd: usd, securities, shorts, gain: r2(h.reduce((t, x) => t + (x.gain || 0), 0)), value: r2((usd || 0) + securities + shorts), noPrice: h.filter(x => x.price == null).length };
  }), sum = k => r2(list.reduce((t, a) => t + (a[k] || 0), 0));
  return { accounts: list, holdings: hold.map(h => ({ ...h, at: p.info[h.symbol]?.at || null, from: p.info[h.symbol]?.from || null, change: p.info[h.symbol]?.change == null ? null : r2(p.info[h.symbol].change * h.qty) })), total: { cash: sum('cashUsd'), securities: sum('securities'), shorts: sum('shorts'), gain: sum('gain'), value: sum('value'), today: r2(hold.reduce((t, h) => t + (p.info[h.symbol]?.change || 0) * h.qty, 0)) }, live: p.live, noRate: Object.entries(fx).filter(([, v]) => v == null).map(([k]) => k) };
}

// ---------- one transaction ----------
export function clean(b, accts) {
  const type = Object.hasOwn(I.TYPES, b.type) ? b.type : null; if (!type) throw bad('Pick what happened.'); const acct = accts.find(a => a.id === +b.account); if (!acct) throw bad('Pick the account.'); if (!isDay(b.day) || b.day < '1970-01-01' || b.day > I.addDays(today(), 1)) throw bad('Give the trade date.');
  const need = I.TYPES[type].need, n = (k, name, { neg = false, zero = false } = {}) => { const v = b[k] === '' || b[k] == null ? null : num(b[k]); if (v == null) { if (need.includes(k)) throw bad(`Give the ${name}.`); return null; } if (!Number.isFinite(v) || Math.abs(v) > 1e12 || (!neg && v < 0) || (!zero && !v && need.includes(k))) throw bad(`Check the ${name}.`); return v; };
  const sym = (k, name) => { const s = text(b[k], 40).toUpperCase().replace(/\s+/g, /^[A-Z]{1,6}\s+\d{6}[CP]\d{8}$/.test(text(b[k], 40).toUpperCase()) ? '' : ' '); if (!s && need.includes(k)) throw bad(`Give the ${name}.`); if (s && !/^[A-Z0-9][A-Z0-9 ./:_-]*$/.test(s)) throw bad(`Check the ${name}.`); return s || null; };
  const e = { day: b.day, type, account: acct.id, settle: isDay(b.settle) ? b.settle : null, symbol: sym('symbol', 'symbol'), qty: n('qty', 'quantity'), price: n('price', 'price', { zero: true }), fee: n('fee', 'commission') || 0, amount: n('amount', 'amount', { neg: type === 'futures' || b.source, zero: ['sharesin', 'merger'].includes(type) }), ratio: n('ratio', 'ratio'), pct: n('pct', 'percent'), memo: text(b.memo, 200) };
  if (['buy', 'sell', 'short', 'cover'].includes(type) && !b.source) e.amount = null; // worked out from quantity, price and commission
  if (['expire', 'exercise'].includes(type) && !I.option(e.symbol)) throw bad('Give the option’s full name, such as ABC250117C00150000.'); if (e.pct > 100) throw bad('Check the percent.');
  if (type === 'move') { e.to = +b.to; if (!accts.some(a => a.id === e.to) || e.to === e.account) throw bad('Pick the account it went to.'); if (!e.amount && !(e.symbol && e.qty)) throw bad('Give an amount, or a symbol and a quantity.'); } else if (['merger', 'spinoff', 'convert'].includes(type)) { e.to = sym('to', 'new symbol'); if (type === 'merger' && !e.to && !e.amount) throw bad('Give the new symbol, or the cash.'); }
  if (type === 'dividend' || type === 'drip') e.qualified = b.qualified !== false && b.qualified !== 'no'; if (type === 'sharesin') e.acquired = isDay(b.acquired) && b.acquired <= e.day ? b.acquired : null;
  if (acct.ccy !== 'USD') { e.fx = n('fx', 'exchange rate'); if (!e.fx) throw bad(`Give the dollars one ${acct.ccy} was worth that day.`); }
  if (type === 'sell' && Array.isArray(b.lots) && b.lots.length) e.lots = b.lots.slice(0, 200).map(l => ({ id: text(l.id, 40), qty: num(l.qty) })).filter(l => l.id && l.qty > 0);
  if (b.fields && typeof b.fields === 'object') { const f = Object.fromEntries(Object.entries(b.fields).slice(0, 8).map(([k, v]) => [text(k, 30), text(v, 80)]).filter(([k, v]) => k && v)); if (Object.keys(f).length) e.fields = f; }
  for (const k of Object.keys(e)) if (e[k] == null || e[k] === '') delete e[k]; return e;
}
const store = e => { const { id, account, day, type, ...rest } = e; return [day, type, JSON.stringify(rest)]; };
async function insert(owner, account, list, by = null) { let n = 0; for (const e of list) { const x = await run('INSERT OR IGNORE INTO bk_inv (user_id, account_id, ext, day, type, data, created_at, waits, by_email) VALUES (?,?,?,?,?,?,?,?,?)', owner, account, e.ext, ...store({ ...e, ext: undefined }), now(), by ? 1 : 0, by); if (x.changes) n++; } return n; }

// ---------- a linked Alpaca account ----------
/** Alpaca's list of activities as transactions here. Only what is certain; the rest is listed for a person. */
export function fromAlpaca(acts) {
  const rows = [], left = [], held = {}, day = a => (a.date ? a.date : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(a.transaction_time))), at = a => a.transaction_time || a.date + 'T23:00:00Z';
  for (const a of [...acts].sort((x, y) => at(x).localeCompare(at(y)))) {
    const t = String(a.activity_type), s = a.symbol || undefined, v = +a.net_amount || 0, base = { day: day(a), symbol: s, ext: 'al:' + a.id, source: true, memo: text(a.description, 200) || undefined }, keep = why => left.push({ day: base.day, text: `${t} ${s || ''} ${a.net_amount ?? ''}`.trim(), why });
    if (t === 'FILL') { const q = +a.qty, h = held[s] || 0; if (a.side === 'buy') { const c = Math.min(q, Math.max(0, -h)); if (c > 1e-9) rows.push({ ...base, type: 'cover', qty: c, price: +a.price }); if (q - c > 1e-9) rows.push({ ...base, ext: base.ext + (c > 1e-9 ? ':b' : ''), type: 'buy', qty: q - c, price: +a.price }); held[s] = h + q; } else { const c = Math.min(q, Math.max(0, h)); if (c > 1e-9) rows.push({ ...base, type: 'sell', qty: c, price: +a.price }); if (q - c > 1e-9) rows.push({ ...base, ext: base.ext + (c > 1e-9 ? ':b' : ''), type: 'short', qty: q - c, price: +a.price }); held[s] = h - q; } }
    else if (['CSD', 'CSW', 'TRANS'].includes(t)) v && rows.push({ ...base, symbol: undefined, type: v > 0 ? 'deposit' : 'withdraw', amount: Math.abs(v) });
    else if (['DIV', 'DIVCGL', 'DIVCGS', 'DIVROC'].includes(t)) v > 0 ? rows.push({ ...base, type: t === 'DIV' ? 'dividend' : t === 'DIVROC' ? 'roc' : 'capgain', amount: v }) : keep('A correction: look at it.');
    else if (['DIVNRA', 'DIVFT', 'DIVTW', 'INTNRA', 'INTTW'].includes(t)) v < 0 ? rows.push({ ...base, type: 'tax', amount: -v }) : keep('Tax given back: look at it.'); else if (t === 'INT') v && rows.push({ ...base, type: v > 0 ? 'interest' : 'margin', amount: Math.abs(v) });
    else if (['FEE', 'CFEE', 'PTC'].includes(t)) v < 0 ? rows.push({ ...base, type: 'fee', amount: -v }) : v > 0 ? keep('A fee given back: look at it.') : null; else if (t === 'OPEXP') { rows.push({ ...base, type: 'expire', qty: Math.abs(+a.qty) || 1 }); held[s] = 0; }
    else keep('Add this one by hand.'); // splits, mergers, spin-offs, assignments, journals
  }
  return { rows, left };
}
async function readAlpaca(owner, ref) {
  const t = await tradingForAccount(owner, ref).catch(() => null); if (!t) throw bad('That account is not linked any more.', 409); const out = []; let token;
  for (let i = 0; i < 200; i++) { const l = await t.activities({ page_size: 100, direction: 'desc', ...(token ? { page_token: token } : {}) }); if (!Array.isArray(l) || !l.length) break; out.push(...l); if (l.length < 100) break; token = l.at(-1).id; } return fromAlpaca(out);
}

/** Brings a linked account's history into the books. Rows already there stay as they are. */
export async function readLinked(owner, ref) {
  const link = (await loadAccounts(owner).catch(() => [])).find(a => a.id === ref); if (!link) throw bad('No such linked account', 404); const { rows, left } = await readAlpaca(owner, ref);
  let a = (await brokers(owner)).find(x => x.ref === ref); if (!a) a = { id: +(await run('INSERT INTO bk_brokers (user_id, name, broker, kind, person, method, use, ccy, ref, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', owner, text(link.label, 50) + (link.live ? '' : ' (paper)'), 'Alpaca', 'taxable', '', 'fifo', 'personal', 'USD', ref, now())).lastInsertRowid };
  const { closed } = await rulesOf(owner), have = closed ? new Set((await all('SELECT ext FROM bk_inv WHERE account_id = ?', a.id)).map(x => x.ext)) : null, late = closed ? rows.filter(x => x.day <= closed && !have.has(x.ext)) : []; for (const x of late) left.push({ day: x.day, text: `${x.type} ${x.symbol || ''}`.trim(), why: 'The books are closed for this day.' });
  return { id: a.id, added: await insert(owner, a.id, rows.filter(x => !late.includes(x)).map(({ source, ...x }) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)))), left };
}

// ---------- tax ----------
/** An estimate: capital gains by the ordinary rules, income at the bracket, and the business's own profit when asked. */
export async function taxEstimate(user, owner, s, year, withBusiness) {
  const u = await one('SELECT tax_bracket, state_tax FROM users WHERE id = ?', owner), profile = await getSetting(owner, 'taxProfile', null), p = profile ? ratesFor(profile, +year) : null, bracket = u?.tax_bracket ?? p?.federal ?? 0.24, stateRate = u?.state_tax ?? p?.stateRate ?? 0.05, long = p?.longTerm ?? (bracket <= 0.12 ? 0 : bracket <= 0.35 ? 0.15 : 0.2);
  let months = []; if (withBusiness) { const { taxYear } = await import('./bankbooks.js'); months = (await taxYear(owner, year)).months; }
  const upTo = day => { const f = I.period(s, `${year}-01-01`, day, { taxable: true }), ordinary = r2(f.dividends - f.qualified + f.interest + f.lending), profit = r2(months.filter(m => m.month <= day.slice(0, 7)).reduce((t, m) => t + m.net, 0)), self = profit > 400 ? r2(profit * 0.9235 * 0.153) : 0, invest = r2(taxOn({ st: f.shortTerm, lt: f.longTerm + f.capgain, ordinary }, { bracket, stateRate }) + Math.max(0, f.qualified) * (long + stateRate)), business = r2(Math.max(0, profit - self / 2) * (bracket + stateRate) + self); return { invest, business, self, profit, total: r2(invest + business), ordinary }; };
  let before = 0; const parts = PERIODS.map(q => { const end = I.addDays(`${q.months.at(-1) === 12 ? +year + 1 : year}-${String(q.months.at(-1) % 12 + 1).padStart(2, '0')}-01`, -1), t = upTo(end), amount = r2(Math.max(0, t.total - before)); before = Math.max(before, t.total); return { q: q.q, to: end, due: q.due(+year), amount }; });
  return { ...upTo(`${year}-12-31`), parts, bracket, stateRate, long, set: !!(profile || u?.tax_bracket != null), withBusiness: !!withBusiness };
}

// ---------- reports ----------
const SPANS = { month: d => d.slice(0, 7), quarter: d => `${d.slice(0, 4)} Q${Math.ceil(+d.slice(5, 7) / 3)}`, year: d => d.slice(0, 4) };
export function byPeriod(s, by, from, to) {
  const keyOf = SPANS[by] || SPANS.month, days = {}; for (let d = from; d <= to; d = I.addDays(d, 1)) { const k = keyOf(d); (days[k] ||= [d, d])[1] = d; }
  return Object.entries(days).map(([name, [a, b]]) => { const p = I.period(s, a, b), c = I.cashFlow(s.flows, a, b); return { name, ...p, deposits: c.deposits, withdrawals: c.withdrawals, change: c.change }; });
}
async function files(user, owner, role, year) {
  const s = await state(owner, role), v = await value(owner, s), name = Object.fromEntries(s.list.map(a => [a.id, a.name])), from = `${year}-01-01`, to = `${year}-12-31`, R = s.realized.filter(r => r.sold >= from && r.sold <= to), n = x => (x == null ? '' : x);
  return {
    gains: { name: 'Realized gains', rows: [['Account', 'Description', 'Date acquired', 'Date sold', 'Proceeds', 'Cost basis', 'Adjustment code', 'Adjustment', 'Gain or loss', 'Term', 'Note'], ...R.map(r => [name[r.account], `${r.qty || ''} ${r.symbol}`.trim(), n(r.short ? r.acquired : r.acquired), r.sold, r.proceeds, n(r.cost), r.disallowed ? 'W' : '', r.disallowed || 0, r.unknown ? '' : r.net, r.futures ? '60% long, 40% short' : r.long ? 'Long' : 'Short', [r.unknown ? 'Cost is missing' : '', r.taxable ? '' : 'Retirement account', r.short ? 'Short sale' : ''].filter(Boolean).join(', ')])] },
    income: { name: 'Dividends and interest', rows: [['Date', 'Account', 'Symbol', 'Kind', 'Qualified', 'Amount'], ...s.income.filter(i => i.day >= from && i.day <= to).map(i => [i.day, name[i.account], i.symbol, I.TYPES[i.kind]?.name || i.kind, i.kind === 'dividend' ? (i.qualified ? 'Yes' : 'No') : '', i.amount])] },
    holdings: { name: 'Holdings', rows: [['Account', 'Symbol', 'Quantity', 'Average cost', 'Cost', 'Price', 'Value', 'Unrealized gain'], ...v.holdings.map(h => [name[h.account], h.symbol, h.qty, r2(h.avg), h.basis, n(h.price), n(h.value), n(h.gain)])] },
    lots: { name: 'Tax lots', rows: [['Account', 'Symbol', 'Quantity', 'Cost', 'Held since', 'Put off by wash sales'], ...v.holdings.flatMap(h => h.lots.map(l => [name[h.account], h.symbol, l.qty, l.basis, l.held, l.wash]))] },
    months: { name: 'By month', rows: [['Month', 'Short-term', 'Long-term', 'Dividends', 'Interest', 'Margin interest', 'Fees', 'Deposits', 'Withdrawals'], ...byPeriod(s, 'month', from, to).map(m => [m.name, m.shortTerm, m.longTerm, m.dividends, m.interest, m.marginInterest, m.fees, m.deposits, m.withdrawals])] },
    ledger: { name: 'Transactions', rows: [['Trade date', 'Settles', 'Account', 'Kind', 'Symbol', 'Quantity', 'Price', 'Commission', 'Cash', 'Note', 'Your fields'], ...s.events.filter(e => e.day >= from && e.day <= to).map(e => [e.day, n(e.settle), name[e.account], I.TYPES[e.type].name, n(e.symbol), n(e.qty), n(e.price), n(e.fee), e.type === 'exercise' ? '' : r2(I.cashOf(e)), n(e.memo), Object.entries(e.fields || {}).map(([k, v]) => `${k}: ${v}`).join('; ')])] },
  };
}

// ---------- the routes ----------
const YEAR = /^(19|20)\d{2}$/;
let qbo = null;
export const investRouter = ({ may, note }) => {
  const r = express.Router(), sorter = may('owner', 'bookkeeper'), owner = may('owner'), O = req => req.bk.owner;
  const acct = async (req, id) => { const a = (await brokers(O(req), req.bk.role)).find(x => x.id === +id); if (!a) throw bad('No such account', 404); return a; }, yearOf = y => { if (!YEAR.test(y || '') || y > today().slice(0, 4)) throw bad('Pick the year.'); return y; };
  const pick = async req => { let s = await state(O(req), req.bk.role); const q = req.query; if (q.account || q.person) s = cut(s, new Set(s.list.filter(a => (!q.account || a.id === +q.account) && (!q.person || a.person === q.person)).map(a => a.id))); return s; };

  r.get('/', async (req, res) => { const full = await state(O(req), req.bk.role), s = await pick(req), v = await value(O(req), s), y = today().slice(0, 4), bank = req.bk.role === 'owner' && !req.query.account && !req.query.person ? (await all('SELECT name, kind, balance, balance_at FROM bk_accounts WHERE user_id = ? AND balance IS NOT NULL', O(req))).map(b => ({ name: b.name, kind: b.kind, amount: b.balance / 100, at: b.balance_at })) : [], people = {};
    for (const a of v.accounts) people[a.person || ''] = r2((people[a.person || ''] || 0) + a.value);
    res.json({ hide: (await rulesOf(O(req))).hide, role: req.bk.role, today: today(), ...v, bank, people: Object.entries(people).map(([name, amount]) => ({ name, amount })), names: [...new Set(full.list.map(a => a.person).filter(Boolean))], all: full.list.map(a => ({ id: a.id, name: a.name, ccy: a.ccy })), year: I.period(s, `${y}-01-01`, `${y}-12-31`), problems: s.problems.slice(-40), types: Object.fromEntries(Object.entries(I.TYPES).map(([k, t]) => [k, t.name])), kinds: KINDS, methods: METHODS, currencies: CURRENCIES, count: s.events.length }); });
  // accounts
  const saveAcct = async (req, old) => { const b = req.body || {}, name = text(b.name, 60) || old?.name; if (!name) throw bad('Give the account a name.'); const v = [name, text(b.broker ?? old?.broker, 60), Object.hasOwn(KINDS, b.kind) ? b.kind : old?.kind || 'taxable', text(b.person ?? old?.person, 40), Object.hasOwn(METHODS, b.method) ? b.method : old?.method || 'fifo', (b.use ?? old?.use) === 'business' ? 'business' : 'personal', /^\d{4}$/.test(b.last4 || '') ? b.last4 : old?.last4 || null];
    if (old) { await run('UPDATE bk_brokers SET name = ?, broker = ?, kind = ?, person = ?, method = ?, use = ?, last4 = ? WHERE id = ?', ...v, old.id); return old.id; } if (+(await one('SELECT COUNT(*) AS n FROM bk_brokers WHERE user_id = ?', O(req))).n >= 40) throw bad('Up to 40 accounts.');
    return +(await run('INSERT INTO bk_brokers (user_id, name, broker, kind, person, method, use, last4, ccy, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', O(req), ...v, CURRENCIES.includes(b.ccy) ? b.ccy : 'USD', now())).lastInsertRowid; };
  r.post('/accounts', owner, async (req, res) => { const id = await saveAcct(req, null); await note(req, 'broker_added', { id, name: text(req.body.name, 60) }); res.json({ id }); });
  r.put('/accounts/:aid', owner, async (req, res) => { const a = await acct(req, req.params.aid); await saveAcct(req, a); await note(req, 'broker_changed', { id: a.id }); res.json({ ok: true }); });
  r.delete('/accounts/:aid', owner, async (req, res) => { const a = await acct(req, req.params.aid), n = +(await one('SELECT COUNT(*) AS n FROM bk_inv WHERE account_id = ?', a.id)).n; if (n && req.body?.sure !== true) throw bad(`This account has ${n} transactions.`, 409); if ((await events(O(req))).some(e => e.type === 'move' && e.to === a.id)) throw bad('Another account has a transfer to this one. Delete that first.'); const old = await one('SELECT MIN(day) AS d FROM bk_inv WHERE account_id = ?', a.id); await openDays(O(req), [old?.d]); await run('UPDATE bk_files SET account_id = NULL, tx_id = NULL WHERE account_id = ? AND user_id = ?', a.id, O(req)); await run('DELETE FROM bk_inv WHERE account_id = ? AND user_id = ?', a.id, O(req)); await run('DELETE FROM bk_invchecks WHERE account_id = ? AND user_id = ?', a.id, O(req)); await run('DELETE FROM bk_brokers WHERE id = ?', a.id); await note(req, 'broker_deleted', { name: a.name, transactions: n }); res.json({ ok: true }); });

  // transactions
  r.get('/tx', async (req, res) => { const s = await pick(req), q = req.query, sym = text(q.symbol, 40).toUpperCase(), l = s.events.filter(e => (!sym || e.symbol === sym || e.to === sym) && (!q.type || e.type === q.type) && (!q.year || e.day.startsWith(String(q.year)))).reverse(), page = Math.max(0, Math.min(5000, +q.page || 0)), bad1 = {}; for (const p of s.problems) (bad1[p.id] ||= []).push(p.text); const docs = {}; for (const f of await all('SELECT id, tx_id, name FROM bk_files WHERE user_id = ? AND tx_id IS NOT NULL', O(req))) (docs[f.tx_id] ||= []).push({ id: +f.id, name: f.name }); res.json({ fields: (await rulesOf(O(req))).fields, total: l.length, page, rows: l.slice(page * 50, page * 50 + 50).map(e => ({ ...e, cash: e.type === 'exercise' ? null : r2(I.cashOf(e)), problems: bad1[e.id] || null, files: docs[e.id] || null })) }); });
  const waitsFor = async req => (req.bk.role === 'bookkeeper' && (await rulesOf(O(req))).approve ? req.user.email : null), mine = async (req, x) => { if (!x.waits && (await waitsFor(req))) throw bad('This entry is approved. Ask the owner to change it.', 403); };
  const pairOk = async (req, e) => { if (e.type === 'move') await acct(req, e.to); };
  r.post('/tx', sorter, async (req, res) => { const e = clean({ ...req.body, source: undefined }, await brokers(O(req), req.bk.role)); await pairOk(req, e); await openDays(O(req), [e.day]); const by = await waitsFor(req), key = text(req.body?.key, 60) || String(now()) + Math.random(), n = await insert(O(req), e.account, [{ ...e, ext: 'me:' + key }], by); await note(req, 'invest_added', { type: e.type, symbol: e.symbol }); res.json({ added: n, waits: !!by, problems: (await state(O(req), req.bk.role)).problems.length }); });
  const txOf = async req => { const x = await one('SELECT * FROM bk_inv WHERE id = ? AND user_id = ?', +req.params.tid || 0, O(req)); if (!x) throw bad('No such transaction', 404); await acct(req, x.account_id); return { ...parse(x), waits: !!x.waits }; };
  r.put('/tx/:tid', sorter, async (req, res) => { const old = await txOf(req); await mine(req, old); const keep = ['buy', 'sell', 'short', 'cover'].includes(old.type) && old.amount != null && req.body.type === old.type && ['qty', 'price', 'fee'].every(k => num(req.body[k]) === (old[k] ?? null) || (!req.body[k] && !old[k])), e = clean({ ...req.body, ...(keep ? { source: true, amount: old.amount } : { source: undefined }) }, await brokers(O(req), req.bk.role)); await pairOk(req, e); await openDays(O(req), [old.day, e.day]); await run('UPDATE bk_inv SET account_id = ?, day = ?, type = ?, data = ? WHERE id = ?', e.account, ...store(e), old.id); await note(req, 'invest_changed', { id: old.id, type: e.type, symbol: e.symbol }); res.json({ ok: true }); });
  r.delete('/tx/:tid', sorter, async (req, res) => { const e = await txOf(req); await mine(req, e); await openDays(O(req), [e.day]); if (await one('SELECT id FROM bk_files WHERE tx_id = ? LIMIT 1', e.id)) await run('UPDATE bk_files SET tx_id = NULL WHERE tx_id = ?', e.id); await run('DELETE FROM bk_inv WHERE id = ?', e.id); await note(req, 'invest_deleted', { type: e.type, symbol: e.symbol, day: e.day }); res.json({ ok: true }); });
  r.post('/import', sorter, async (req, res) => {
    if (!rateLimit('invest-import:' + req.user.id, 30, 3600e3)) throw bad('Too many files, try again in an hour.', 429); const a = await acct(req, req.body?.account), got = I.readBroker(csvRows(req.body?.csv), { num, day: toDay }); if (!got) throw bad('The file needs a heading row with a date, what happened, and an amount or a quantity and price.'); if (got.rows.length > 20000) throw bad('That is more than 20,000 rows. Split the file by year.'); if (!got.rows.length && !got.left.length) throw bad('No transactions were found in the file.');
    if (a.ccy !== 'USD') { const days = [...new Set(got.rows.map(x => x.day))]; if (days.length > 400) throw bad('Split the file: each day needs its exchange rate.'); const fx = {}; for (const d of days) fx[d] = await fxRate(a.ccy, 'USD', d).catch(() => null); if (Object.values(fx).some(v => !v)) throw bad('The exchange rates could not be read right now. Try again later.', 502); for (const x of got.rows) x.fx = fx[x.day]; }
    const { closed } = await rulesOf(O(req)); let shut = 0;
    const ids = csvIds(got.rows.map(x => ({ day: x.day, cents: `${x.type}|${x.symbol || ''}|${x.qty ?? ''}|${x.price ?? ''}|${x.amount ?? ''}`, name: x.memo }))), have = new Set((await all('SELECT ext FROM bk_inv WHERE account_id = ?', a.id)).map(x => x.ext)), fresh = got.rows.map((x, i) => ({ ...x, ext: 'csv:' + ids[i] })).filter(x => !have.has(x.ext) && !(closed && x.day <= closed && ++shut)), kinds = {}; for (const x of got.rows) kinds[I.TYPES[x.type].name] = (kinds[I.TYPES[x.type].name] || 0) + 1;
    const about = { closed: shut, count: got.rows.length, fresh: fresh.length, kinds, left: got.left.slice(0, 50), leftCount: got.left.length, from: got.rows[0]?.day, to: got.rows.at(-1)?.day }; if (req.body?.save !== true) return res.json(about);
    const by = await waitsFor(req), added = await insert(O(req), a.id, fresh.map(x => ({ ...Object.fromEntries(Object.entries(x).filter(([, v]) => v != null)) })), by); await note(req, 'invest_import', { account: a.id, added }); res.json({ ...about, waits: !!by, added, problems: (await state(O(req), req.bk.role)).problems.filter(p => p.account === a.id).length });
  });
  r.get('/linked', owner, async (req, res) => { const have = new Set((await brokers(O(req))).map(a => a.ref).filter(Boolean)); res.json((await loadAccounts(O(req)).catch(() => [])).filter(a => a.why !== 'duplicate').map(a => ({ ref: a.id, name: a.label, live: a.live, error: a.error || null, linked: have.has(a.id) }))); });
  r.post('/read', owner, async (req, res) => {
    if (!rateLimit('invest-read:' + O(req), 20, 3600e3)) throw bad('Too many tries, wait an hour.', 429);
    const { id, added, left } = await readLinked(O(req), text(req.body?.ref, 60)); await note(req, 'invest_read', { account: id, added }); res.json({ id, added, left: left.slice(0, 50), leftCount: left.length });
  });
  r.use('/quickbooks', owner, (req, res, next) => import('./qbosync.js').then(m => (qbo ||= m.qboSyncRouter({ note }))(req, res, next), next)); // QBO-02
  r.put('/price', sorter, async (req, res) => { const s = text(req.body?.symbol, 40).toUpperCase(), p = num(req.body?.price); if (!s || !(p >= 0) || p > 1e9) throw bad('Give the price.'); await run('DELETE FROM bk_quotes WHERE user_id = ? AND symbol = ?', O(req), s); await run('INSERT INTO bk_quotes (user_id, symbol, price, day) VALUES (?,?,?,?)', O(req), s, p, today()); await note(req, 'invest_price', { symbol: s }); res.json({ ok: true }); });

  // reports and tax
  r.get('/report', async (req, res) => {
    const s = await pick(req), q = req.query, by = Object.hasOwn(SPANS, q.by) ? q.by : 'month', from = isDay(q.from) ? q.from : today().slice(0, 4) + '-01-01', to = isDay(q.to) ? q.to : today(); if (to < from || I.addDays(from, 366 * 40) < to) throw bad('Check the dates.'); const v = await value(O(req), s);
    res.json({ from, to, by, rows: byPeriod(s, by, from, to), total: I.period(s, from, to), cash: I.cashFlow(s.flows, from, to), realized: s.realized.filter(x => x.sold >= from && x.sold <= to).slice(-500).reverse(), bySymbol: Object.values(s.income.filter(i => i.kind === 'dividend' && i.day >= from && i.day <= to).reduce((m, i) => { (m[i.symbol] ||= { symbol: i.symbol, amount: 0 }).amount = r2(m[i.symbol].amount + i.amount); return m; }, {})).sort((a, b) => b.amount - a.amount), names: Object.fromEntries(s.list.map(a => [a.id, a.name])),
      balance: { at: today(), assets: [['Cash', r2(v.accounts.reduce((t, a) => t + Math.max(0, a.cashUsd || 0), 0))], ['Securities', v.total.securities]], owed: [['Margin loan', r2(v.accounts.reduce((t, a) => t + Math.max(0, -(a.cashUsd || 0)), 0))], ['Shares sold short', -v.total.shorts]], net: v.total.value } });
  });
  r.get('/tax/:year', async (req, res) => { const y = yearOf(req.params.year), s = await pick(req), p = await prices(O(req), [...new Set(Object.values(s.accounts).flatMap(a => Object.keys(a.long)))]), typed = Object.fromEntries((await all('SELECT account_id, data FROM bk_1099 WHERE user_id = ? AND year = ?', O(req), y)).map(x => [x.account_id, JSON.parse(x.data)]));
    res.json({ year: y, figures: I.period(s, `${y}-01-01`, `${y}-12-31`, { taxable: true }), estimate: await taxEstimate(req.user, O(req), s, y, req.query.business === '1'), boxes: I.BOXES, checks: s.list.filter(a => !a.retirement).map(a => ({ account: a.id, name: a.name, typed: !!typed[a.id], rows: I.compare1099(s, a.id, y, typed[a.id] || {}) })), harvest: y === today().slice(0, 4) ? I.harvest(s, p.of, today()).slice(0, 40) : [], names: Object.fromEntries(s.list.map(a => [a.id, a.name])) }); });
  r.put('/1099', sorter, async (req, res) => { const a = await acct(req, req.body?.account), y = yearOf(String(req.body?.year)), d = {}; for (const k of Object.keys(I.BOXES)) { const v = num(req.body[k]); if (v != null) d[k] = v; } await run('DELETE FROM bk_1099 WHERE user_id = ? AND account_id = ? AND year = ?', O(req), a.id, y); if (Object.keys(d).length) await run('INSERT INTO bk_1099 (user_id, account_id, year, data) VALUES (?,?,?,?)', O(req), a.id, y, JSON.stringify(d)); await note(req, 'form_typed', { account: a.id, year: y }); res.json({ ok: true }); });

  // the broker's statement
  const check = (s, a, c) => { const st = s.accounts[a.id], cash = r2(st.cash), mine = {}, theirs = Object.fromEntries((c.positions || []).map(p => [p.symbol, p.qty])); for (const h of I.holdings({ accounts: { [a.id]: st } })) mine[h.symbol] = h.qty; const rows = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].sort().map(k => ({ symbol: k, books: mine[k] || 0, broker: theirs[k] || 0, difference: I.r6((theirs[k] || 0) - (mine[k] || 0)) })); return { cash: { books: cash, broker: c.cash, difference: r2(c.cash - cash) }, positions: c.positions ? rows : [], ok: Math.abs(c.cash - cash) < 0.005 && (!c.positions || rows.every(x => Math.abs(x.difference) < 1e-4)) }; };
  r.get('/checks', async (req, res) => { const l = await all('SELECT * FROM bk_invchecks WHERE user_id = ? ORDER BY day DESC, id DESC LIMIT 100', O(req)), accts = await brokers(O(req), req.bk.role), out = [], days = {}; for (const x of l) { const a = accts.find(k => k.id === +x.account_id); if (!a) continue; const s = (days[x.day] ||= await state(O(req), 'owner', { until: x.day })); out.push({ id: +x.id, account: a.id, name: a.name, day: x.day, ...check(s, a, JSON.parse(x.data)) }); } res.json(out); });
  r.post('/checks', sorter, async (req, res) => { const b = req.body || {}, a = await acct(req, b.account); if (!isDay(b.day)) throw bad('Give the last day of the statement.'); const cash = num(b.cash); if (cash == null) throw bad('Give the cash on the statement.'); let positions = null; if (text(b.positions, 10)) { positions = {}; for (const line of String(b.positions).slice(0, 20000).split(/\n/)) { const m = /^\s*([A-Za-z0-9./]+)[\s,;:]+(-?[\d,.]+)\s*$/.exec(line); if (!line.trim()) continue; if (!m || num(m[2]) == null) throw bad(`I can’t read “${text(line, 40)}”. Write one position per line, such as ABC 10.`); const k = m[1].toUpperCase(); positions[k] = (positions[k] || 0) + num(m[2]); } positions = Object.entries(positions).map(([symbol, qty]) => ({ symbol, qty })); }
    const c = { cash, positions }, out = check(await state(O(req), 'owner', { until: b.day }), a, c); if (b.save === true) { await run('INSERT INTO bk_invchecks (user_id, account_id, day, data, created_at) VALUES (?,?,?,?,?)', O(req), a.id, b.day, JSON.stringify(c), now()); await note(req, 'invest_checked', { account: a.id, day: b.day, ok: out.ok }); } res.json(out); });
  r.delete('/checks/:cid', owner, async (req, res) => { await run('DELETE FROM bk_invchecks WHERE id = ? AND user_id = ?', +req.params.cid || 0, O(req)); res.json({ ok: true }); });

  statsRoutes(r, { may, note, pick, value, events, brokers, today, O, rates }); // BOOKS-04
  recordsRoutes(r, { may, note, pick, value, state, brokers, prices, today, O, num, insert, clean, txOf }); // BOOKS-05
  // files
  r.get('/books.xlsx', async (req, res) => { const y = yearOf(req.query.year), f = await files(req.user, O(req), req.bk.role, y); await note(req, 'export', { year: y, file: 'investments' }); res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`brightolio-investments-${y}.xlsx`).send(xlsx(Object.values(f))); });
  r.get('/:part.csv', async (req, res) => { const y = yearOf(req.query.year), f = await files(req.user, O(req), req.bk.role, y); if (!Object.hasOwn(f, req.params.part)) throw bad('No such file', 404); await note(req, 'export', { year: y, file: req.params.part }); res.type('text/csv').attachment(`brightolio-${req.params.part}-${y}.csv`).send(csv(f[req.params.part].rows)); });
  return r;
};
