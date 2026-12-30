// BOOKS-01: Business Books (#/bizbooks), the owner's own page: what Stripe took in, gave back, kept as fees and paid out
// each month; expenses with their receipts; the owner's own money put in, kept apart from income; profit and loss by
// month; and files an accountant can bring into QuickBooks.
//   Stripe is only ever read: this file imports stripeGet and nothing that can write. Every movement of the Stripe balance
//   (a "balance transaction", which never changes once made) is kept in stripe_ledger, and the sum of all of them is
//   compared with the balance Stripe itself reports. Amounts are whole cents until they are shown.
//   Expenses and contributions are entries of the same journal as Bookkeeping (src/business/engine.js), so nothing is typed twice.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, requireAdmin, canonicalEmail } from '../core/auth.js';
import { isOwner, normalizePhone } from '../admin/site.js';
import { stripeGet, keyMode } from '../billing/stripe-client.js';
import * as E from './engine.js';
import { list, get, put, accounts } from './routes.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const DATE = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-(0[1-9]|1[0-2])$/, ZERO = new Set(['jpy', 'krw', 'vnd', 'clp', 'pyg', 'xaf', 'xof', 'xpf', 'ugx', 'rwf', 'kmf', 'gnf', 'djf', 'bif', 'mga', 'vuv']);
export const realDate = d => DATE.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

// ---------- Stripe, read only ----------
const PAGE = 100, MAX_PAGES = 1000;
const REFUND = new Set(['refund', 'refund_failure', 'partial_capture_reversal']), DISPUTE = new Set(['dispute', 'dispute_reversal']), PAYOUT = new Set(['payout', 'payout_reversal']);
const OLD = { payment: 'charge', payment_refund: 'refund', payment_failure_refund: 'refund', refund_failure: 'refund_failure', payout_cancel: 'payout_reversal', payout_failure: 'payout_reversal', stripe_fee: 'fee' };
/** Pure: one balance transaction of Stripe's as a row here. A member's deposit is their money, not a sale. */
export function rowOf(t, mode) {
  const s = t.source && typeof t.source === 'object' ? t.source : null;
  return { id: String(t.id), mode, created: +t.created, cat: String(t.reporting_category || OLD[t.type] || t.type), currency: String(t.currency || 'usd').toLowerCase(), amount: Math.trunc(+t.amount || 0), fee: Math.trunc(+t.fee || 0), net: Math.trunc(+t.net || 0),
    source: s?.id || (typeof t.source === 'string' ? t.source : null), charge: s?.charge ? String(s.charge.id || s.charge) : null, deposit: s?.metadata?.ledger_id ? 1 : 0 };
}
/** Pure: the totals of rows of one currency, in cents. in − out always equals the change of the balance (net). */
export function totals(rows) {
  const t = { sales: 0, refunds: 0, disputes: 0, fees: 0, payouts: 0, deposits: 0, other: 0, net: 0, count: 0 };
  for (const r of rows) {
    t.net += r.net; t.fees += r.fee;
    if (r.cat === 'fee') t.fees -= r.amount;
    else if (r.deposit) t.deposits += r.amount;
    else if (r.cat === 'charge') { t.sales += r.amount; t.count++; }
    else if (REFUND.has(r.cat)) t.refunds -= r.amount;
    else if (DISPUTE.has(r.cat)) t.disputes -= r.amount;
    else if (PAYOUT.has(r.cat)) t.payouts -= r.amount;
    else t.other += r.amount;
  }
  return t;
}
const monthIn = tz => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit' }); return sec => f.format(new Date(sec * 1000)).slice(0, 7); };
const dayIn = (tz, at = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));

let zone = null; // Stripe's own reports use the time zone of the account, so the months here do too
async function timezone() {
  if (zone && now() - zone.at < 6 * 3600e3) return zone.tz;
  let tz = 'America/New_York';
  if (keyMode() !== 'unknown') { try { const z = (await stripeGet('/account'))?.settings?.dashboard?.timezone; if (z) { new Intl.DateTimeFormat('en', { timeZone: z }); tz = z; } } catch { /* a restricted key may not read this */ } }
  zone = { tz, at: now() }; return tz;
}
// New movements since the newest one kept here; the first time, all of them.
async function pull(mode, again = false) {
  const last = again ? null : await one('SELECT id FROM stripe_ledger WHERE mode = ? ORDER BY created DESC, id DESC LIMIT 1', mode), got = [];
  let cursor = last?.id || null;
  for (let i = 0; ; i++) {
    if (i >= MAX_PAGES) throw bad('Stripe has more movements than this page can read at once.', 502);
    const d = await stripeGet('/balance_transactions', { limit: String(PAGE), 'expand[]': 'data.source', ...(cursor ? { [last ? 'ending_before' : 'starting_after']: cursor } : {}) });
    const l = d.data || []; got.push(...l);
    if (!d.has_more || !l.length) break;
    cursor = last ? l[0].id : l.at(-1).id;
  }
  // Saved oldest first, and only once everything was read, so a break never leaves a hole behind the newest one.
  const rows = got.map(t => rowOf(t, mode)).sort((a, b) => a.created - b.created);
  const deposits = new Set([...rows.filter(r => r.deposit).map(r => r.source), ...(await all('SELECT source FROM stripe_ledger WHERE mode = ? AND deposit = 1', mode)).map(r => r.source)]);
  if (again) await run('DELETE FROM stripe_ledger WHERE mode = ?', mode);
  for (const r of rows) {
    if (r.charge && deposits.has(r.charge)) r.deposit = 1; // a deposit given back is not a refunded sale
    await run('INSERT OR IGNORE INTO stripe_ledger (id, mode, created, cat, currency, amount, fee, net, source, deposit) VALUES (?,?,?,?,?,?,?,?,?,?)', r.id, r.mode, r.created, r.cat, r.currency, r.amount, r.fee, r.net, r.source, r.deposit);
  }
  return rows.length;
}
async function compare(mode) {
  const b = await stripeGet('/balance'), theirs = {}, mine = {};
  for (const x of [...(b.available || []), ...(b.pending || [])]) theirs[x.currency] = (theirs[x.currency] || 0) + x.amount;
  for (const r of await all('SELECT currency, SUM(net) AS net FROM stripe_ledger WHERE mode = ? GROUP BY currency', mode)) mine[r.currency] = +r.net;
  const rows = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].map(c => ({ currency: c, stripe: theirs[c] || 0, books: mine[c] || 0 }));
  return { ok: rows.every(r => r.stripe === r.books), rows };
}
let reading = null; const checks = new Map(); // mode -> { at, ok, rows }
/** Reads what is new at Stripe and checks the total against Stripe's own balance. all: forget the kept copy and read everything again. */
export function syncStripe({ all: again = false } = {}) {
  return (reading ||= (async () => {
    const mode = keyMode(); if (mode === 'unknown') throw bad('Stripe is not set up yet.', 503);
    if (again) zone = null;
    let added = await pull(mode, again), c = await compare(mode);
    if (!c.ok) { added += await pull(mode); c = await compare(mode); } // something moved between the two questions
    if (!c.ok && !again) { await pull(mode, true); c = await compare(mode); } // still different: everything is read again
    checks.set(mode, { ...c, at: now() }); return { added, ...c, mode };
  })().finally(() => { reading = null; }));
}
export const _reset = () => { checks.clear(); zone = null; };

// ---------- the books ----------
const FROM = { bank: ['Business account', '1000'], card: ['Credit card', '2300'], own: ['My own money', null] };
export const isContribution = a => a.contrib || (a.type === 'equity' && /^owner contributions$/i.test(a.name));
export async function contributionAccount(userId) {
  const l = await accounts(userId), have = l.find(isContribution); if (have) return have.code;
  let code = 3050; while (l.some(a => a.code === String(code))) code++;
  return (await put(userId, 'account', { code: String(code), name: 'Owner contributions', type: 'equity', contrib: true })).code;
}
const amountOf = v => { const n = E.r2(String(v ?? '').replace(/[$,\s]/g, '')); if (!(n > 0) || n > 1e7) throw bad('Give the amount, more than 0.'); return n; };
const dateOf = v => { if (!realDate(v)) throw bad('Give the date.'); if (v > new Date(Date.now() + 864e5).toISOString().slice(0, 10) || v < '2000-01-01') throw bad('That date is not possible.'); return v; };
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const SIGNS = { 'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8, 'image/png': b => b.subarray(1, 4).toString('latin1') === 'PNG', 'image/webp': b => b.subarray(8, 12).toString('latin1') === 'WEBP', 'application/pdf': b => b.subarray(0, 5).toString('latin1') === '%PDF-' };
export function cleanReceipt(v, max = 3.6e6) {
  if (!v) return null; if (String(v).length > max) throw bad('The receipt is too large (up to about 2.5 MB).');
  const m = /^data:([a-z/]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(v)); if (!m || !SIGNS[m[1]]?.(Buffer.from(m[2].slice(0, 64), 'base64'))) throw bad('The receipt must be a photo (JPEG, PNG, WebP) or a PDF.');
  return String(v);
}
const entriesOf = async userId => (await list(userId, 'entry'));
const viewOf = (e, name) => ({ id: e.id, date: e.date, vendor: e.vendor || e.memo, category: e.lines.find(l => l.debit)?.account, categoryName: name(e.lines.find(l => l.debit)?.account), amount: e.total, from: e.paidFrom || 'bank', note: e.note || '', receipt: e.receipt || null, inQuickBooks: e.qbo?.env === 'production' });

/** One expense in the journal: its category up, and what paid for it down. Paid with the owner's own money, it is also a contribution. */
export async function saveExpense(userId, b, id = null, extra = null) { // extra: set by the server only (a text, textbooks.js)
  const accts = await accounts(userId), cat = accts.find(a => a.code === String(b.category) && a.type === 'expense'); if (!cat) throw bad('Pick a category.');
  const vendor = text(b.vendor, 80); if (!vendor) throw bad('Who was paid?');
  const amount = amountOf(b.amount), date = dateOf(b.date), paidFrom = Object.hasOwn(FROM, b.from) ? b.from : 'bank', image = cleanReceipt(b.receipt, extra ? 12e6 : undefined), key = text(b.key, 60) || null;
  const before = id ? await get(userId, 'entry', id) : null; if (id && before?.source !== 'expense') throw bad('No such expense', 404);
  if (!id && key) { const same = (await entriesOf(userId)).find(e => e.source === 'expense' && e.key === key); if (same) return same; } // the button was pressed twice
  const e = E.checkEntry({ date, memo: vendor, source: 'expense', lines: [{ account: cat.code, debit: amount }, { account: FROM[paidFrom][1] || await contributionAccount(userId), credit: amount }] }, await accounts(userId));
  let receipt = before?.receipt || null;
  if (image) { const r = { vendor, date, total: amount, tax: 0, category: cat.code, read: false, image, bank: null }; receipt = (await put(userId, 'receipt', r, receipt)).id; }
  return put(userId, 'entry', { ...e, vendor, paidFrom, note: text(b.note, 200), receipt, key: before?.key || key, at: before?.at || now(), ...(before?.via ? { via: before.via } : {}), ...(before?.qbo ? { qbo: before.qbo } : {}), ...(before?.recurring ? { recurring: before.recurring } : {}), ...(before?.bank ? { bank: before.bank } : {}), ...extra }, id);
}
export async function saveContribution(userId, b) {
  const amount = amountOf(b.amount), date = dateOf(b.date), key = text(b.key, 60) || null;
  if (key) { const same = (await entriesOf(userId)).find(e => e.source === 'contribution' && e.key === key); if (same) return same; }
  const e = E.checkEntry({ date, memo: 'Owner contribution', source: 'contribution', lines: [{ account: E.CASH, debit: amount }, { account: await contributionAccount(userId), credit: amount }] }, await accounts(userId));
  return put(userId, 'entry', { ...e, note: text(b.note, 200), key, at: now() });
}
export async function removeEntry(userId, id, source) {
  const e = await get(userId, 'entry', id); if (e?.source !== source) throw bad('Nothing to delete', 404);
  await run("DELETE FROM biz_docs WHERE user_id = ? AND id = ? AND kind = 'entry'", userId, e.id);
  if (e.receipt) await run("DELETE FROM biz_docs WHERE user_id = ? AND id = ? AND kind = 'receipt'", userId, e.receipt);
  await run("UPDATE bk_tx SET tag = '', category = '', entry_id = NULL, how = '', decided_by = '' WHERE user_id = ? AND entry_id = ?", userId, e.id); // its bank row is looked at again (BOOKS-02)
  return e;
}

const monthsBack = (m, n) => { const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
const lastDay = m => { const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
/** Profit and loss for each month from..to. Contributions, payouts and deposits stand beside it, never in it. */
export async function monthly(userId, from, to) {
  const tz = await timezone(), mode = keyMode(), monthOf = monthIn(tz), accts = await accounts(userId), entries = await entriesOf(userId);
  const start = Date.parse(from + '-01T00:00:00Z') / 1000 - 2 * 86400, end = Date.parse(lastDay(to) + 'T00:00:00Z') / 1000 + 3 * 86400;
  const rows = await all('SELECT * FROM stripe_ledger WHERE mode = ? AND created >= ? AND created < ?', mode, start, end), by = {}, others = new Set(), currency = 'usd';
  for (const r of rows) { if (r.currency !== currency) { others.add(r.currency.toUpperCase()); continue; } (by[monthOf(+r.created)] ||= []).push({ ...r, amount: +r.amount, fee: +r.fee, net: +r.net }); }
  const contrib = new Set(accts.filter(isContribution).map(a => a.code)), fromBank = entries.filter(e => e.source === 'bankincome'), out = [], c = v => Math.round(v) / (ZERO.has(currency) ? 1 : 100);
  for (let m = from; m <= to; m = monthsBack(m, -1)) {
    const s = Object.fromEntries(Object.entries(totals(by[m] || [])).map(([k, v]) => [k, k === 'count' ? v : c(v)])), p = E.profitAndLoss(entries, accts, m + '-01', lastDay(m));
    const bankIncome = E.profitAndLoss(fromBank, accts, m + '-01', lastDay(m)).totalIncome; // seen at the bank and marked as income by the owner; Stripe's own payouts never are
    const income = E.r2(s.sales - s.refunds - s.disputes + bankIncome), expenses = E.r2(p.totalExpenses + s.fees);
    const put_in = E.r2(entries.filter(e => e.date.startsWith(m)).reduce((t, e) => t + e.lines.reduce((u, l) => u + (contrib.has(l.account) ? l.credit - l.debit : 0), 0), 0));
    out.push({ month: m, stripe: s, categories: p.expenses.map(a => ({ code: a.code, name: a.name, amount: a.balance })), income, expenses, net: E.r2(income - expenses), contributions: put_in, bankIncome, otherIncome: E.r2(p.totalIncome - bankIncome) });
  }
  return { months: out, tz, mode, otherCurrencies: [...others] };
}

// ---------- files for the accountant ----------
// A cell that starts like a formula is shown as text by a spreadsheet, never run (a vendor's name comes from a receipt).
const cell = v => { let s = typeof v === 'number' ? v.toFixed(2) : String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const us = d => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
export const JOURNAL_HEAD = ['Journal No.', 'Journal Date', 'Account Name', 'Debits', 'Credits', 'Description', 'Name'];
/** Pure: a month of Stripe as journal lines: [account, debit, credit, description]. Debits equal credits. */
export function stripeLines(s, m) {
  const l = [], add = (account, v, text) => { v = E.r2(v); if (v) l.push([account, v > 0 ? v : 0, v < 0 ? -v : 0, `${text} ${m}`]); }; // above 0: a debit
  add('Stripe balance', s.net, 'Change of the Stripe balance'); add('Cash and bank', s.payouts, 'Stripe payouts');
  add('Sales', -s.sales, 'Stripe sales'); add('Refunds', s.refunds, 'Stripe refunds'); add('Disputes', s.disputes, 'Stripe disputes'); add('Stripe fees', s.fees, 'Stripe fees');
  add('Member deposits', -s.deposits, 'Deposits held for members'); add('Ask my accountant', -s.other, 'Other Stripe movements');
  return l;
}
export async function journalCsv(userId, from, to) {
  const d = await monthly(userId, from, to), accts = await accounts(userId), kind = Object.fromEntries(accts.map(a => [a.code, a])), today = dayIn(d.tz), rows = [JOURNAL_HEAD], names = new Set();
  const push = (no, date, account, dr, cr, about, name = '') => { names.add(account); rows.push([no, us(date), account, dr || '', cr || '', about, name]); };
  for (const m of d.months) for (const [a, dr, cr, t] of stripeLines(m.stripe, m.month)) push(`ST-${m.month}`, lastDay(m.month) < today ? lastDay(m.month) : today, a, dr, cr, t, 'Stripe');
  const mine = (await entriesOf(userId)).filter(e => e.date >= from + '-01' && e.date <= lastDay(to) && e.qbo?.env !== 'production' && (['contribution', 'draw', 'bankincome'].includes(e.source) || e.lines.some(l => kind[l.account]?.type === 'expense'))).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const e of mine) for (const l of e.lines) push(`BF-${e.id}`, e.date, kind[l.account]?.name || l.account, l.debit, l.credit, [e.memo, e.note].filter(Boolean).join(' · '), e.vendor || '');
  return { csv: csv(rows), accounts: [...names] };
}
export async function profitCsv(userId, from, to) {
  const { months } = await monthly(userId, from, to), cats = [...new Map(months.flatMap(m => m.categories.map(c => [c.code, c.name]))).entries()].sort(), sum = f => E.r2(months.reduce((t, m) => t + f(m), 0));
  const line = (t, f) => [t, ...months.map(f), sum(f)], of = (m, c) => m.categories.find(x => x.code === c)?.amount || 0;
  return csv([['Profit and loss', ...months.map(m => m.month), 'Total'], line('Stripe sales', m => m.stripe.sales), line('Refunds', m => E.r2(-m.stripe.refunds)), line('Disputes', m => E.r2(-m.stripe.disputes)), ...(months.some(m => m.bankIncome) ? [line('Other income from the bank', m => m.bankIncome)] : []), line('Income', m => m.income),
    line('Stripe fees', m => m.stripe.fees), ...cats.map(([c, n]) => line(n, m => of(m, c))), line('Total expenses', m => m.expenses), line('Net profit', m => m.net), ['Not part of profit'], line('Owner contributions', m => m.contributions), line('Stripe payouts to the bank', m => m.stripe.payouts)]);
}

// ---------- routes ----------
export async function ownsBooks(id) { const u = await one('SELECT email, phone, phone_verified, role FROM users WHERE id = ?', id); return u?.role === 'admin' && (isOwner(canonicalEmail(u.email || '')) || !!(u.phone_verified && isOwner(normalizePhone(u.phone || '')))); }
/** Only the owner: another admin is refused here too, on the server. */
export const requireOwner = (req, res, next) => (isOwner(canonicalEmail(req.user?.email || '')) || (req.user?.phone_verified && isOwner(normalizePhone(req.user.phone || ''))) ? next() : res.status(403).json({ error: 'Only the owner can open Business Books.' }));
export async function sendReceipt(res, userId, id) {
  const x = await get(userId, 'receipt', id), m = /^data:([a-z/]+);base64,(.*)$/.exec(x?.image || ''); if (!m || !SIGNS[m[1]]) throw bad('No receipt', 404);
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }).type(m[1]); if (m[1] === 'application/pdf') res.attachment(`receipt-${x.id}.pdf`); res.send(Buffer.from(m[2], 'base64'));
}
const range = q => { const from = MONTH.test(q.from || '') ? q.from : null, to = MONTH.test(q.to || '') ? q.to : from; if (!from || to < from || monthsBack(to, 60) > from) throw bad('Pick the months, up to 5 years.'); return [from, to]; };
export const ownerBooksRouter = (() => {
  const r = express.Router(); r.use(requireUser, requireAdmin, requireOwner);
  r.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  r.use('/texts', (req, res, next) => import('./textbooks.js').then(m => m.textBooksRouter(req, res, next), next)); // QBO-01
  const U = req => req.user.id;
  r.get('/', async (req, res) => {
    const tz = await timezone(), today = dayIn(tz), month = MONTH.test(req.query.month || '') && req.query.month <= today.slice(0, 7) && req.query.month >= '2015-01' ? req.query.month : today.slice(0, 7);
    let stripe; const mode = keyMode();
    if (mode === 'unknown') stripe = { ready: false, note: 'Stripe is not set up yet.' };
    else { try { const seen = checks.get(mode); if (!seen || now() - seen.at > 5 * 60e3) await syncStripe(); } catch (e) { stripe = { ready: true, error: 'Stripe did not answer. The figures are the ones read last.', why: e.detail || e.message }; } const c = checks.get(mode); stripe = { ready: true, ...stripe, mode, at: c?.at || null, ok: c ? c.ok : null, rows: c?.rows || [] }; }
    const d = await monthly(U(req), monthsBack(month, 11), month), accts = await accounts(U(req)), name = c => accts.find(a => a.code === c)?.name || c, entries = (await entriesOf(U(req))).filter(e => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    res.json({ month, today, stripe, ...d, current: d.months.at(-1), categories: accts.filter(a => a.type === 'expense').map(a => ({ code: a.code, name: a.name })), from: Object.fromEntries(Object.entries(FROM).map(([k, [t]]) => [k, t])),
      expenses: entries.filter(e => e.source === 'expense').map(e => viewOf(e, name)), contributions: entries.filter(e => e.source === 'contribution').map(e => ({ id: e.id, date: e.date, amount: e.total, note: e.note || '' })) });
  });
  r.post('/sync', async (req, res) => { const s = await syncStripe({ all: req.body?.all === true }); await audit(U(req), 'books_stripe_read', { added: s.added, ok: s.ok }, req.ip); res.json({ ok: s.ok, added: s.added, rows: s.rows }); });
  r.post('/expenses', async (req, res) => { const e = await saveExpense(U(req), req.body || {}); await audit(U(req), 'books_expense', { id: e.id, amount: e.total }, req.ip); res.json({ id: e.id }); });
  r.put('/expenses/:id', async (req, res) => { const e = await saveExpense(U(req), req.body || {}, +req.params.id); await audit(U(req), 'books_expense_changed', { id: e.id, amount: e.total }, req.ip); res.json({ id: e.id }); });
  r.delete('/expenses/:id', async (req, res) => { const e = await removeEntry(U(req), +req.params.id, 'expense'); await audit(U(req), 'books_expense_deleted', { id: e.id, amount: e.total }, req.ip); res.json({ ok: true }); });
  r.post('/contributions', async (req, res) => { const e = await saveContribution(U(req), req.body || {}); await audit(U(req), 'books_contribution', { id: e.id, amount: e.total }, req.ip); res.json({ id: e.id }); });
  r.delete('/contributions/:id', async (req, res) => { const e = await removeEntry(U(req), +req.params.id, 'contribution'); await audit(U(req), 'books_contribution_deleted', { id: e.id, amount: e.total }, req.ip); res.json({ ok: true }); });
  r.get('/receipts/:id', (req, res) => sendReceipt(res, U(req), req.params.id));
  const file = make => async (req, res) => { const [from, to] = range(req.query), d = await make(U(req), from, to); await audit(U(req), 'books_export', { from, to }, req.ip); return [d, from === to ? from : `${from}-to-${to}`]; };
  r.get('/quickbooks.csv', async (req, res) => { const [d, n] = await file(journalCsv)(req); res.type('text/csv').attachment(`brightolio-journal-${n}.csv`).send(d.csv); });
  r.get('/accounts-needed', async (req, res) => { const [from, to] = range(req.query); res.json({ accounts: (await journalCsv(U(req), from, to)).accounts }); });
  r.get('/profit.csv', async (req, res) => { const [d, n] = await file(profitCsv)(req); res.type('text/csv').attachment(`brightolio-profit-${n}.csv`).send(d); });
  return r;
})();
