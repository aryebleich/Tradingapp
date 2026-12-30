// BOOKS-02: the bank side of Business Books (/api/books): bank rows from a CSV file or a linked bank, business or personal
// for each, payee rules, matching with what was entered, recurring bills, the statement check, the tax year, files and who may
// look in. The journal of Business Books stays the only place an expense lives; a bank row only points to its entry.
//   Roles: the owner does everything. A bookkeeper sorts and matches. An accountant reads and downloads. The last two are
//   accounts the owner named by email; they never see a row marked personal, and every request asks for the grant again.
//   Reading a bank costs money at Plaid, so it needs its keys and the owner's switch (off at the start). Nothing here can
//   move money: only Plaid's Transactions product is asked for.
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, requireAdmin, canonicalEmail, rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt } from '../core/crypto.js';
import { siteGet, siteSet, isOwner } from '../admin/site.js';
import { plaid, plaidEnabled } from '../wealth/roundup.js';
import { xlsx } from '../core/xlsx.js';
import { getSetting, setSetting } from '../core/settings.js';
import * as E from './engine.js';
import * as C from './bankbooks-core.js';
import { list, get, put, accounts } from './routes.js';
import { investRouter } from './invest.js';
import { requireOwner, saveExpense, removeEntry, contributionAccount, isContribution, monthly, csv, cleanReceipt, sendReceipt, syncStripe } from './ownerbooks.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const usd = c => Math.round(c) / 100, CARD = '2300';
const dayOf = (v, what = 'date') => { if (!C.isDay(v) || v < '2000-01-01' || v > '2100-01-01') throw bad(`Give the ${what}.`); return v; };
const centsOf = (v, { zero = false, neg = false } = {}) => { const c = C.toCents(v); if (c == null || (!zero && !c) || (!neg && c < 0) || Math.abs(c) > 1e11) throw bad('Give the amount.'); return c; };

// ---------- who may do what ----------
export const ROLES = { accountant: 'Accountant: reads and downloads', bookkeeper: 'Bookkeeper: also sorts and matches' };
/** The grant of a signed-in person whose address is proven. Asked again on every request, so taking it back works at once. */
export async function grantOf(user) {
  if (!user?.email || !(user.email_verified || user.google_sub)) return null;
  return await one('SELECT * FROM bk_access WHERE email = ? AND (until IS NULL OR until > ?) ORDER BY id DESC LIMIT 1', canonicalEmail(user.email), now()) || null;
}
async function enter(req, res, next) {
  const g = isOwner(req.user.email) ? null : await grantOf(req.user); // a grant never stands in the owner's own way
  if (g) { req.bk = { owner: +g.user_id, role: g.role }; return next(); }
  requireAdmin(req, res, () => requireOwner(req, res, () => { req.bk = { owner: +req.user.id, role: 'owner' }; next(); }));
}
const may = (...roles) => (req, res, next) => (roles.includes(req.bk.role) ? next() : res.status(403).json({ error: 'Your access does not include this. Ask the owner of the books.' }));
const note = (req, event, detail) => audit(req.user.id, 'books_' + event, { books: req.bk.owner, ...detail }, req.ip);
/** What someone else than the owner may see: business rows, and rows still to be sorted on an account that isn't the owner's own. */
const seen = (role, t = 't') => (role === 'owner' ? '' : ` AND (${t}.tag = 'business' OR (${t}.tag = '' AND ${t}.account_id NOT IN (SELECT id FROM bk_accounts WHERE use = 'personal')))`);
const pass = async (req, id) => { if (req.bk.role !== 'owner' && !await one(`SELECT t.id FROM bk_tx t WHERE t.id = ? AND t.user_id = ?${seen(req.bk.role)}`, +id || 0, req.bk.owner)) throw bad('No such transaction', 404); };
const busy = new Map(); // one change of the books at a time, so nothing is posted twice
async function inTurn(req, res, next) {
  if (req.method === 'GET') return next(); const o = req.bk.owner, before = busy.get(o); let done; const mine = new Promise(r => { done = r; }); busy.set(o, mine);
  res.on('close', () => { done(); if (busy.get(o) === mine) busy.delete(o); }); await before; next();
}

// ---------- posting a row to the journal ----------
// Not an expense and not income: money that only changed places, or the owner's own.
export const MOVES = { payout: 'Payout from Stripe', transfer: 'Between my own accounts', contribution: 'Owner money put in', draw: 'Owner money taken out' };
async function drawAccount(userId) {
  const l = await accounts(userId), have = l.find(a => a.draw) || l.find(a => a.type === 'equity' && /^owner'?s? draws?$/i.test(a.name)); if (have) return have.code;
  let code = 3060; while (l.some(a => a.code === String(code))) code++;
  return (await put(userId, 'account', { code: String(code), name: 'Owner draws', type: 'equity', draw: true })).code;
}
const cashCode = async (owner, acct) => (acct.use === 'personal' ? await contributionAccount(owner) : acct.kind === 'card' ? CARD : E.CASH);
/** Writes what this row is into the journal. A personal row leaves profit alone: from a business account it is the owner taking money out; in a personal account it is not in the books at all. */
async function post(owner, row, acct, tag, category, vendor) {
  const accts = await accounts(owner), cat = accts.find(a => a.code === category), amount = usd(Math.abs(row.cents)), out = row.cents < 0, key = `bank-${row.id}`;
  if (tag === 'business' && cat?.type === 'expense' && out) return (await saveExpense(owner, { vendor, amount, date: row.day, category, from: acct.use === 'personal' ? 'own' : acct.kind === 'card' ? 'card' : 'bank', key }, null, { bank: row.id })).id;
  const have = (await list(owner, 'entry')).find(e => e.key === key); if (have) return have.id;
  let other, source;
  if (tag === 'personal') { if (acct.use === 'personal') return null; other = out ? await drawAccount(owner) : await contributionAccount(owner); source = out ? 'draw' : 'contribution'; }
  else if (category === 'payout' || category === 'transfer') return null;
  else if (category === 'contribution' || category === 'draw') { if (acct.use === 'personal') throw bad('This account is your own, so money you put in or take out is seen on the business account.'); if ((category === 'draw') !== out) throw bad(out ? 'Money you put in is money that came in.' : 'Money you took out is money that went out.'); other = category === 'draw' ? await drawAccount(owner) : await contributionAccount(owner); source = category; }
  else if (cat?.type === 'expense') { other = cat.code; source = 'refund'; }
  else if (cat?.type === 'income') { if (out) throw bad('Money that went out needs an expense category.'); other = cat.code; source = 'bankincome'; }
  else throw bad('Pick a category.');
  const cash = await cashCode(owner, acct), lines = out ? [{ account: other, debit: amount }, { account: cash, credit: amount }] : [{ account: cash, debit: amount }, { account: other, credit: amount }];
  const e = E.checkEntry({ date: row.day, memo: source === 'draw' ? 'Owner draw' : source === 'contribution' ? 'Owner contribution' : vendor, source, lines }, await accounts(owner));
  return (await put(owner, 'entry', { ...e, vendor, key, bank: row.id, at: now() })).id;
}
async function unpost(owner, row) {
  if (!row.entry_id || row.how !== 'posted') return; // an entry typed by hand stays
  const e = await get(owner, 'entry', row.entry_id); if (!e) return;
  if (e.receipt) throw bad('A receipt is attached to this expense. Change it, or delete it, on Business Books.');
  await run("DELETE FROM biz_docs WHERE user_id = ? AND id = ? AND kind = 'entry'", owner, e.id);
}
const rowOf = async (owner, id) => { const r = await one('SELECT * FROM bk_tx WHERE id = ? AND user_id = ?', +id || 0, owner); if (!r) throw bad('No such transaction', 404); return { ...r, id: +r.id, cents: +r.cents, account_id: +r.account_id }; };
const acctOf = async (owner, id) => { const a = await one('SELECT * FROM bk_accounts WHERE id = ? AND user_id = ?', +id || 0, owner); if (!a) throw bad('No such account', 404); return a; };
/** One decision about a row. tag '' puts it back to be reviewed. */
export async function decide(owner, id, { tag, category, vendor }, by = 'you') {
  const row = await rowOf(owner, id);
  tag = ['business', 'personal'].includes(tag) ? tag : ''; category = tag === 'business' ? String(category || '') : ''; vendor = text(vendor, 80) || row.vendor || C.payeeName(row.name);
  if (tag === 'business' && !Object.hasOwn(MOVES, category) && !(await accounts(owner)).some(a => a.code === category && (a.type === 'expense' || a.type === 'income'))) throw bad('Pick a category.');
  const acct = await acctOf(owner, row.account_id); let how = row.how, entry = row.entry_id ? await get(owner, 'entry', row.entry_id) : null;
  if (entry?.source === 'expense' && tag === 'business' && row.cents < 0 && (await accounts(owner)).some(a => a.code === category && a.type === 'expense')) { await saveExpense(owner, { vendor, amount: entry.total, date: entry.date, category, from: entry.paidFrom, note: entry.note }, entry.id); } // the receipt and the note stay
  else { await unpost(owner, row); entry = tag ? { id: await post(owner, row, acct, tag, category, vendor) } : null; how = entry?.id ? 'posted' : tag ? 'none' : ''; }
  await run('UPDATE bk_tx SET tag = ?, category = ?, vendor = ?, entry_id = ?, how = ?, decided_by = ? WHERE id = ? AND user_id = ?', tag, category, vendor, entry?.id || null, how, tag ? by : '', row.id, owner);
  return rowOf(owner, row.id);
}
/** This row is an entry that is already in the books: nothing is added, and the guess of a recurring bill becomes the real amount. */
export async function link(owner, id, entryId, by = 'you') {
  const row = await rowOf(owner, id), e = await get(owner, 'entry', entryId); if (!e) throw bad('No such entry', 404); if (await one('SELECT id FROM bk_tx WHERE user_id = ? AND entry_id = ? AND id != ?', owner, e.id, row.id)) throw bad('That entry already has a bank row.');
  await unpost(owner, row); const cat = e.lines.find(l => l.account !== E.CASH && l.account !== CARD)?.account, amount = usd(Math.abs(row.cents));
  if (e.recurring && e.total !== amount && e.source === 'expense') await saveExpense(owner, { vendor: e.vendor, amount, date: row.day, category: cat, from: e.paidFrom, note: e.note }, e.id);
  await run("UPDATE bk_tx SET tag = 'business', category = ?, vendor = ?, entry_id = ?, how = 'matched', decided_by = ? WHERE id = ? AND user_id = ?", e.source === 'contribution' ? 'contribution' : cat || '', e.vendor || e.memo || '', e.id, by, row.id, owner);
  return rowOf(owner, row.id);
}
/** What an entry moved on this kind of account, in dollars: the side its bank would show. */
const cashOf = (own, acct) => e => e.lines.filter(l => (acct?.use === 'personal' ? own.has(l.account) : l.account === E.CASH || l.account === CARD)).reduce((t, l) => t + (l.debit || 0) - (l.credit || 0), 0);
const ownCodes = async owner => new Set((await accounts(owner)).filter(isContribution).map(a => a.code));

// ---------- recurring bills ----------
/** Adds each bill on its day (marked as a guess until the bank shows it). Runs once a day and when the page opens; a key keeps every date to one entry. */
export async function runRecurring(owner, day = today()) {
  let n = 0; for (const r of await all('SELECT * FROM bk_recurring WHERE user_id = ? AND active = 1 AND enter = 1 AND next_day <= ?', owner, day)) {
    let d = r.next_day; for (let i = 0; d && d <= day && i < 80; i++) {
      const then = C.nextAfter(r.first_day, r.every, d); if (!(await run('UPDATE bk_recurring SET next_day = ? WHERE id = ? AND next_day = ?', then, r.id, d)).changes) break; // the other server process has it
      const row = await one('SELECT id FROM bk_tx WHERE user_id = ? AND recurring_id = ? AND day BETWEEN ? AND ?', owner, r.id, C.nth(d, 'week', -1), C.nth(d, 'week', 1)); // the bank was first
      if (!row) { try { await saveExpense(owner, { vendor: r.name, amount: usd(+r.cents), date: d, category: r.category, from: r.paid_from, key: `rec-${r.id}-${d}` }, null, { recurring: +r.id }); n++; } catch (e) { await run('UPDATE bk_recurring SET next_day = ? WHERE id = ?', d, r.id); if (!e.status) throw e; break; } }
      d = then;
    }
  }
  return n;
}
async function recurringView(owner) {
  const l = await all('SELECT * FROM bk_recurring WHERE user_id = ? ORDER BY active DESC, next_day', owner), t = today();
  return Promise.all(l.map(async r => { const last = await one('SELECT day, cents FROM bk_tx WHERE user_id = ? AND recurring_id = ? ORDER BY day DESC LIMIT 1', owner, r.id), linked = !!last;
    return { id: +r.id, name: r.name, amount: usd(+r.cents), every: r.every, everyName: C.EVERY[r.every], first: r.first_day, next: r.next_day, category: r.category, from: r.paid_from, enter: !!r.enter, active: !!r.active, last: last ? { day: last.day, amount: usd(-last.cents) } : null, changed: linked && Math.abs(-last.cents - r.cents) > r.cents * 0.02, late: !!r.active && linked && C.apart(last.day, t) > { week: 12, month: 40, quarter: 100, year: 380 }[r.every] }; }));
}

// ---------- sorting what is new ----------
/** Rules, recurring bills, Stripe payouts and entries typed before the bank row came. Only sure things are done alone; the rest waits with a suggestion. */
export async function sort(owner, ids = null) {
  const rows = (await all("SELECT * FROM bk_tx WHERE user_id = ? AND tag = '' ORDER BY day, id", owner)).map(r => ({ ...r, id: +r.id, cents: +r.cents, account_id: +r.account_id })), pick = ids ? new Set(ids) : null; let done = 0;
  if (!rows.length) return 0; const [rules, bills, entries, own] = [(await all('SELECT * FROM bk_rules WHERE user_id = ?', owner)).map(r => ({ ...r, cents: r.cents == null ? null : +r.cents })), await all('SELECT * FROM bk_recurring WHERE user_id = ? AND active = 1', owner), await list(owner, 'entry'), await ownCodes(owner)], accts = new Map((await all('SELECT id, use FROM bk_accounts WHERE user_id = ?', owner)).map(a => [+a.id, a]));
  const used = new Set((await all('SELECT entry_id FROM bk_tx WHERE user_id = ? AND entry_id IS NOT NULL', owner)).map(r => +r.entry_id)), copies = C.duplicates((await all('SELECT id, account_id, day, name, cents, source, dup_ok FROM bk_tx WHERE user_id = ?', owner)).map(r => ({ ...r, id: +r.id, cents: +r.cents })));
  for (const row of rows) {
    if (pick && !pick.has(row.id)) continue; if (copies.get(row.id)?.kind === 'copy') continue;
    try {
      const bill = row.cents < 0 ? bills.find(b => C.samePayee(row.name, b.name) && Math.abs(-row.cents - b.cents) <= b.cents * 0.25) : null; if (bill) await run('UPDATE bk_tx SET recurring_id = ? WHERE id = ?', bill.id, row.id);
      const m = C.matches(row, entries, used, cashOf(own, accts.get(row.account_id)))[0]; if (m?.sure) { await link(owner, row.id, m.entry.id, 'match'); used.add(m.entry.id); done++; continue; }
      const p = row.cents > 0 && /stripe/i.test(row.name) ? await one("SELECT id FROM stripe_ledger WHERE cat = 'payout' AND currency = 'usd' AND amount = ? AND created BETWEEN ? AND ? LIMIT 1", -row.cents, Date.parse(row.day) / 1000 - 8 * 86400, Date.parse(row.day) / 1000 + 2 * 86400) : null;
      if (p) { await decide(owner, row.id, { tag: 'business', category: 'payout' }, 'match'); done++; continue; }
      const rule = C.ruleFor(row, rules); if (rule) { await decide(owner, row.id, { tag: rule.tag, category: rule.category, vendor: rule.vendor }, 'rule'); done++; continue; }
      if (bill) { await decide(owner, row.id, { tag: 'business', category: bill.category, vendor: bill.name }, 'recurring'); done++; }
    } catch (e) { if (!e.status) throw e; } // a rule that no longer fits leaves the row to be reviewed
  }
  return done;
}

// ---------- rows in ----------
async function add(owner, acct, rows, source) {
  const ids = []; for (const r of rows) { const x = await run('INSERT OR IGNORE INTO bk_tx (user_id, account_id, ext, day, name, cents, source, created_at) VALUES (?,?,?,?,?,?,?,?)', owner, acct.id, r.ext, r.day, r.name, r.cents, source, now()); if (x.changes) ids.push(+x.lastInsertRowid); }
  return ids;
}
export const bankLinkOn = () => plaidEnabled() && siteGet('booksBank', false) === true;
/** What is new at one linked bank. Kept only after every page was read, so a break starts again from the same place. */
export async function syncItem(owner, item) {
  const token = tryDecrypt(item.token, 'bank link')?.token; if (!token) throw bad('Link the bank again.');
  try {
    const have = await plaid('/accounts/get', { access_token: token }); for (const a of have.accounts || []) {
      const kind = a.type === 'credit' ? 'card' : 'bank', c = a.balances?.current == null ? null : Math.round(a.balances.current * 100) * (kind === 'card' ? -1 : 1), old = await one('SELECT id FROM bk_accounts WHERE user_id = ? AND plaid_id = ?', owner, a.account_id);
      if (!['depository', 'credit'].includes(a.type)) continue;
      if (old) await run('UPDATE bk_accounts SET balance = ?, balance_at = ? WHERE id = ?', c, now(), old.id); else await run('INSERT INTO bk_accounts (user_id, name, kind, use, last4, item_id, plaid_id, balance, balance_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', owner, text(a.name || item.institution, 60), kind, 'business', /^\d{2,4}$/.test(a.mask || '') ? a.mask : null, item.id, a.account_id, c, now(), now());
    }
    let cursor = item.cursor || undefined, more = true; const added = [], gone = []; for (let i = 0; more; i++) { if (i > 200) throw bad('The bank sent more than can be read at once.', 502); const d = await plaid('/transactions/sync', { access_token: token, count: 500, ...(cursor ? { cursor } : {}) }); added.push(...(d.added || []), ...(d.modified || [])); gone.push(...(d.removed || []).map(x => x.transaction_id)); cursor = d.next_cursor; more = d.has_more; }
    const accts = Object.fromEntries((await all('SELECT * FROM bk_accounts WHERE user_id = ? AND item_id = ?', owner, item.id)).map(a => [a.plaid_id, a])), fresh = [];
    for (const t of added) {
      const a = accts[t.account_id]; if (!a || t.pending || !C.isDay(t.date) || (t.iso_currency_code && t.iso_currency_code !== 'USD')) continue; const cents = -Math.round(t.amount * 100); if (!cents) continue;
      const name = text(t.merchant_name && !t.name?.toUpperCase().includes(t.merchant_name.toUpperCase()) ? `${t.merchant_name} ${t.name}` : t.name || t.merchant_name || 'No description', 200), old = await one('SELECT * FROM bk_tx WHERE account_id = ? AND ext = ?', a.id, t.transaction_id);
      if (!old) fresh.push(...await add(owner, a, [{ ext: t.transaction_id, day: t.date, name, cents }], 'plaid'));
      else if (!old.recon_id && (+old.cents !== cents || old.day !== t.date)) { await decide(owner, old.id, { tag: '' }).catch(() => {}); await run('UPDATE bk_tx SET cents = ?, day = ?, name = ? WHERE id = ?', cents, t.date, name, old.id); fresh.push(+old.id); } // the bank corrected it: looked at again
    }
    for (const x of gone) { const old = await one('SELECT t.id FROM bk_tx t JOIN bk_accounts a ON a.id = t.account_id WHERE t.user_id = ? AND a.item_id = ? AND t.ext = ? AND t.recon_id IS NULL', owner, item.id, x); if (old) { try { await decide(owner, old.id, { tag: '' }); await run('DELETE FROM bk_tx WHERE id = ?', old.id); } catch { /* it has a receipt: kept for the owner to look at */ } } }
    await run("UPDATE bk_items SET cursor = ?, synced_at = ?, status = '' WHERE id = ?", cursor || null, now(), item.id); await sort(owner, fresh); return fresh.length;
  } catch (e) { const again = /LOGIN_REQUIRED|PENDING_EXPIRATION|ACCESS_NOT_GRANTED/.test(e.code || '') ? 'signin' : 'error'; await run('UPDATE bk_items SET status = ? WHERE id = ?', again, item.id); throw again === 'signin' ? bad('The bank asks you to sign in again. Press Sign in again next to it.', 409) : e; }
}
/** Once a day (src/core/jobs.js): new bank rows and the recurring bills that are due. */
export async function runBankBooks() {
  let n = 0; for (const u of await all('SELECT DISTINCT user_id FROM bk_recurring WHERE active = 1 AND enter = 1')) n += await runRecurring(+u.user_id).catch(() => 0);
  if (bankLinkOn()) for (const i of await all('SELECT * FROM bk_items')) n += await syncItem(+i.user_id, i).catch(() => 0); return n;
}

// ---------- the tax year ----------
export async function taxYear(owner, year) {
  const t = today(), to = year === t.slice(0, 4) ? t.slice(0, 7) : `${year}-12`, d = await monthly(owner, `${year}-01`, to), sum = f => E.r2(d.months.reduce((s, m) => s + f(m), 0)), cats = {};
  for (const m of d.months) for (const c of m.categories) (cats[c.code] ||= { code: c.code, name: c.name, form: C.SCHEDULE_C[c.code] || 'Other expenses', amount: 0 }).amount += c.amount;
  const entries = (await list(owner, 'entry')).filter(e => e.date.startsWith(year)), draws = new Set((await accounts(owner)).filter(a => a.draw).map(a => a.code)), drawn = entries.reduce((s, e) => s + e.lines.reduce((u, l) => u + (draws.has(l.account) ? (l.debit || 0) - (l.credit || 0) : 0), 0), 0), ex = entries.filter(e => e.source === 'expense'), used = new Set((await all('SELECT entry_id FROM bk_tx WHERE user_id = ? AND entry_id IS NOT NULL', owner)).map(r => +r.entry_id));
  const n = async (q, ...a) => +(await one(q, ...a)).n, open = await n("SELECT COUNT(*) AS n FROM bk_tx WHERE user_id = ? AND tag = '' AND day LIKE ?", owner, year + '-%');
  return { year, to, sales: sum(m => m.stripe.sales), refunds: sum(m => E.r2(m.stripe.refunds + m.stripe.disputes)), bankIncome: sum(m => m.bankIncome), income: sum(m => m.income), stripeFees: sum(m => m.stripe.fees), categories: Object.values(cats).map(c => ({ ...c, amount: E.r2(c.amount) })).filter(c => c.amount).sort((a, b) => a.code.localeCompare(b.code)), expenses: sum(m => m.expenses), net: sum(m => m.net), contributions: sum(m => m.contributions), draws: E.r2(drawn),
    check: { unsorted: open, noReceipt: ex.filter(e => !e.receipt).length, expenses: ex.length, guesses: ex.filter(e => e.recurring && !used.has(e.id)).length }, months: d.months.map(m => ({ month: m.month, income: m.income, expenses: m.expenses, net: m.net })) };
}
async function sheets(owner, year, role) {
  const y = await taxYear(owner, year), accts = Object.fromEntries((await accounts(owner)).map(a => [a.code, a.name])), entries = (await list(owner, 'entry')).filter(e => e.date.startsWith(year) && ['expense', 'refund', 'bankincome', 'contribution', 'draw'].includes(e.source)).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id), own = await ownCodes(owner), at = new Set((await all('SELECT entry_id FROM bk_tx WHERE user_id = ? AND entry_id IS NOT NULL', owner)).map(r => +r.entry_id));
  const rows = await all(`SELECT t.*, a.name AS account FROM bk_tx t JOIN bk_accounts a ON a.id = t.account_id WHERE t.user_id = ? AND t.day LIKE ?${seen(role)} ORDER BY t.day, t.id`, owner, year + '-%'), kind = { expense: 'Expense', refund: 'Refund of an expense', bankincome: 'Income', contribution: 'Owner money put in', draw: 'Owner money taken out' };
  const line = e => e.lines.find(l => l.account !== E.CASH && l.account !== CARD && !(own.has(l.account) && e.source !== 'contribution'))?.account;
  return [
    { name: `Tax year ${year}`, rows: [['Line', 'Usual place on Schedule C', 'Amount'], ['Stripe sales', 'Gross receipts', y.sales], ['Refunds and disputes', 'Returns and allowances', -y.refunds], ['Other income from the bank', 'Gross receipts or other income', y.bankIncome], ['Income', '', y.income], ['Stripe fees', 'Commissions and fees', y.stripeFees], ...y.categories.map(c => [c.name, c.form, c.amount]), ['Total expenses', '', y.expenses], ['Profit', '', y.net], ['Not part of profit', '', ''], ['Owner money put in', '', y.contributions], ['Owner money taken out', '', y.draws], ['Made by Brightolio. A summary, not a tax return and not tax advice.', '', '']] },
    { name: 'By month', rows: [['Month', 'Income', 'Expenses', 'Profit'], ...y.months.map(m => [m.month, m.income, m.expenses, m.net])] },
    { name: 'Entries', rows: [['Date', 'Kind', 'Payee', 'Category', 'Amount', 'Note', 'Receipt', 'Seen at the bank'], ...entries.filter(e => role === 'owner' || e.source !== 'draw').map(e => [e.date, kind[e.source], e.vendor || e.memo, accts[line(e)] || '', e.total, e.note || '', e.receipt ? 'Yes' : 'No', at.has(e.id) ? 'Yes' : 'No'])] },
    { name: 'Bank rows', rows: [['Date', 'Account', 'Description', 'Amount', 'Business or personal', 'Category'], ...rows.map(r => [r.day, r.account, r.name, usd(+r.cents), r.tag || 'Not sorted', MOVES[r.category] || accts[r.category] || ''])] },
  ];
}

// ---------- the routes ----------
const YEAR = /^20\d{2}$/;
/** What the owner sees about the bank link. The words stand here, not in the page, because a page file can be opened by anyone. */
function bankCard() {
  const keys = plaidEnabled(), on = bankLinkOn(), test = process.env.PLAID_ENV !== 'production';
  return { ready: on, switch: keys ? { on, label: on ? 'Turn the bank link off' : 'Turn the bank link on' } : null, lines: [
    on ? 'New transactions are read once a day, and when you press Read now. Reading only: nothing here can move money.' : 'Off. Until then, bring in a CSV file from your bank below.',
    ...(keys ? [] : ['To use it: make an account at plaid.com, ask for the Transactions product, then save PLAID_CLIENT_ID, PLAID_SECRET and PLAID_ENV in Admin → Keys. Plaid charges per linked account; see the price on your Plaid dashboard.']),
    ...(keys && test ? ['Plaid is in its test mode (PLAID_ENV is not production), so only its pretend banks can be linked.'] : [])] };
}
export const bankBooksRouter = (() => {
  const r = express.Router(); r.use(requireUser, enter); r.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); }); r.use(inTurn); r.param('id', async (req, res, next, id) => { if (req.path.startsWith('/rows/')) await pass(req, id); next(); });
  const sorter = may('owner', 'bookkeeper'), owner = may('owner'), O = req => req.bk.owner;
  r.get('/', async (req, res) => {
    const o = O(req), role = req.bk.role, q = req.query, year = YEAR.test(q.year || '') ? q.year : null; await runRecurring(o);
    const where = ['t.user_id = ?' + seen(role)], args = [o]; if (q.account) { where.push('t.account_id = ?'); args.push(+q.account || 0); } if (year) { where.push('t.day LIKE ?'); args.push(year + '-%'); } if (q.show === 'review') where.push("t.tag = ''"); else if (['business', 'personal'].includes(q.show)) { where.push('t.tag = ?'); args.push(q.show); } if (q.q) { where.push('UPPER(t.name) LIKE ?'); args.push('%' + text(q.q, 60).toUpperCase().replace(/[%_]/g, '') + '%'); }
    const page = Math.max(0, Math.min(500, +q.page || 0)), [rows, count, accts, chart, entries, own, bills] = await Promise.all([all(`SELECT t.* FROM bk_tx t WHERE ${where.join(' AND ')} ORDER BY t.day DESC, t.id DESC LIMIT 50 OFFSET ${page * 50}`, ...args), one(`SELECT COUNT(*) AS n FROM bk_tx t WHERE ${where.join(' AND ')}`, ...args), all(`SELECT * FROM bk_accounts WHERE user_id = ?${role === 'owner' ? '' : " AND use != 'personal'"} ORDER BY id`, o), accounts(o), list(o, 'entry'), ownCodes(o), all('SELECT id, name FROM bk_recurring WHERE user_id = ?', o)]);
    const byId = new Map(entries.map(e => [e.id, e])), used = new Set((await all('SELECT entry_id FROM bk_tx WHERE user_id = ? AND entry_id IS NOT NULL', o)).map(x => +x.entry_id)), dup = C.duplicates((await all('SELECT id, account_id, day, name, cents, source, dup_ok FROM bk_tx WHERE user_id = ?', o)).map(x => ({ ...x, id: +x.id, cents: +x.cents }))), names = Object.fromEntries(chart.map(a => [a.code, a.name])), counts = Object.fromEntries((await all('SELECT account_id, COUNT(*) AS n, SUM(CASE WHEN t.tag = \'\' THEN 1 ELSE 0 END) AS open FROM bk_tx t WHERE t.user_id = ?' + seen(role) + ' GROUP BY account_id', o)).map(x => [x.account_id, x]));
    const view = x => { const row = { ...x, id: +x.id, cents: +x.cents }, e = x.entry_id ? byId.get(+x.entry_id) : null, d = dup.get(row.id), m = x.tag ? [] : C.matches(row, entries, used, cashOf(own, accts.find(a => +a.id === row.account_id))), guess = E.ruleCategory(x.name, row.cents);
      return { id: row.id, account: +x.account_id, day: x.day, name: x.name, vendor: x.vendor || C.payeeName(x.name), amount: usd(row.cents), tag: x.tag, category: x.category, categoryName: MOVES[x.category] || names[x.category] || '', how: x.how, by: x.decided_by, entry: e ? { id: e.id, vendor: e.vendor || e.memo, date: e.date, receipt: e.receipt || null, expense: e.source === 'expense' } : null, lost: !!x.entry_id && !e, closed: !!x.recon_id, bill: bills.find(b => +b.id === +x.recurring_id)?.name || null, dup: d ? { of: d.of, kind: d.kind } : null,
        maybe: m.map(k => ({ id: k.entry.id, vendor: k.entry.vendor || k.entry.memo, date: k.entry.date, amount: k.entry.total })), guess: row.cents > 0 && (guess === '4000' || !guess) ? (/stripe/i.test(x.name) ? 'payout' : '') : guess || '' }; };
    const items = role === 'owner' ? (await all('SELECT id, institution, status, synced_at FROM bk_items WHERE user_id = ?', o)).map(i => ({ id: +i.id, name: i.institution, status: i.status, at: i.synced_at })) : [];
    res.json({ role, today: today(), total: +count.n, page, rows: rows.map(view), accounts: accts.map(a => ({ id: +a.id, name: a.name, last4: a.last4, kind: a.kind, use: a.use, linked: !!a.plaid_id, balance: a.balance == null || role !== 'owner' ? null : usd(+a.balance), balanceAt: a.balance_at, rows: +(counts[a.id]?.n || 0), open: +(counts[a.id]?.open || 0) })), review: Object.values(counts).reduce((s, x) => s + +x.open, 0), items,
      categories: chart.filter(a => a.type === 'expense' || a.type === 'income').map(a => ({ code: a.code, name: a.name, type: a.type })), moves: MOVES, bank: role === 'owner' ? bankCard() : null,
      double: C.doubleExpenses(entries.filter(e => !year || e.date.startsWith(year))).slice(-20).map(([a, b]) => ({ a: { id: a.id, date: a.date, vendor: a.vendor }, b: { id: b.id, date: b.date, vendor: b.vendor }, amount: b.total })) });
  });
  r.use('/invest', investRouter({ may, note })); // BOOKS-03
  // BOOKS-04: a budget a month for each expense category, and the figures an owner looks at
  r.get('/budget', async (req, res) => {
    const o = O(req), t = today(), month = t.slice(0, 7), back = `${+t.slice(0, 4) - 1}-${t.slice(5, 7)}`, d = await monthly(o, back, month), plan = await getSetting(o, 'booksBudget', {}), names = Object.fromEntries((await accounts(o)).filter(a => a.type === 'expense').map(a => [a.code, a.name])), year = d.months.filter(m => m.month.startsWith(t.slice(0, 4))), spent = (l, code) => E.r2(l.reduce((s, m) => s + (m.categories.find(c => c.code === code)?.amount || 0), 0)), now1 = d.months.filter(m => m.month === month), full = d.months.filter(m => m.month < month), used = full.filter((m, i) => full.slice(0, i + 1).some(x => x.income || x.expenses)), avg = f => (used.length ? E.r2(used.reduce((s, m) => s + f(m), 0) / used.length) : null), income = avg(m => m.income), costs = avg(m => m.expenses);
    const bank = await one(`SELECT SUM(balance) AS b, COUNT(*) AS n FROM bk_accounts WHERE user_id = ? AND use = 'business' AND kind = 'bank' AND balance IS NOT NULL`, o), cash = +bank.n ? +bank.b / 100 : null, sum = (l, k) => E.r2(l.reduce((s, m) => s + m[k], 0)), last = used.slice(-3), before = used.slice(-6, -3), grow = last.length === 3 && before.length === 3 && sum(before, 'income') > 0 ? E.r2((sum(last, 'income') / sum(before, 'income') - 1) * 100) : null;
    res.json({ month, months: +t.slice(5, 7), rows: Object.entries(names).map(([code, name]) => ({ code, name, budget: plan[code] ?? null, month: spent(now1, code), year: spent(year, code) })).filter(x => x.budget != null || x.year).sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0)), names,
      kpi: { income, costs, over: used.length, margin: sum(year, 'income') > 0 ? E.r2(sum(year, 'net') / sum(year, 'income') * 100) : null, growth: grow, cash, runway: cash != null && income != null && costs > income ? E.r2(cash / (costs - income)) : null, feeRate: year.reduce((s, m) => s + m.stripe.sales, 0) > 0 ? E.r2(year.reduce((s, m) => s + m.stripe.fees, 0) / year.reduce((s, m) => s + m.stripe.sales, 0) * 100) : null } });
  });
  r.put('/budget', sorter, async (req, res) => { const o = O(req), codes = new Set((await accounts(o)).filter(a => a.type === 'expense').map(a => a.code)), plan = await getSetting(o, 'booksBudget', {}), c = String(req.body?.code || ''), v = req.body?.amount === '' || req.body?.amount == null ? null : C.toCents(req.body.amount); if (!codes.has(c)) throw bad('Pick the category.'); if (req.body?.amount && !(v > 0 && v < 1e11)) throw bad('Give the amount a month.'); if (v == null) delete plan[c]; else plan[c] = v / 100; await setSetting(o, 'booksBudget', plan); await note(req, 'budget_changed', { code: c }); res.json({ ok: true }); });
  r.get('/me', (req, res) => res.json({ role: req.bk.role }));

  // ---- accounts and files from the bank
  r.post('/accounts', owner, async (req, res) => { const b = req.body || {}, name = text(b.name, 60); if (!name) throw bad('Give the account a name.'); if (+(await one('SELECT COUNT(*) AS n FROM bk_accounts WHERE user_id = ?', O(req))).n >= 30) throw bad('Up to 30 accounts.');
    const x = await run('INSERT INTO bk_accounts (user_id, name, kind, use, last4, created_at) VALUES (?,?,?,?,?,?)', O(req), name, b.kind === 'card' ? 'card' : 'bank', b.use === 'personal' ? 'personal' : 'business', /^\d{4}$/.test(b.last4 || '') ? b.last4 : null, now()); await note(req, 'account_added', { id: +x.lastInsertRowid, name }); res.json({ id: +x.lastInsertRowid }); });
  r.put('/accounts/:id', owner, async (req, res) => { const a = await acctOf(O(req), req.params.id), use = req.body?.use === 'personal' ? 'personal' : 'business', kind = req.body?.kind === 'card' ? 'card' : 'bank'; if ((use !== a.use || kind !== a.kind) && await one("SELECT id FROM bk_tx WHERE account_id = ? AND how = 'posted' LIMIT 1", a.id)) throw bad('Rows of this account are already in the books, so its kind stays. Its name can change.');
    await run('UPDATE bk_accounts SET name = ?, use = ?, kind = ? WHERE id = ?', text(req.body?.name, 60) || a.name, use, kind, a.id); await note(req, 'account_changed', { id: +a.id, use, kind }); res.json({ ok: true }); });
  r.delete('/accounts/:id', owner, async (req, res) => { const a = await acctOf(O(req), req.params.id); if (a.plaid_id) throw bad('Unlink the bank first.'); if (await one("SELECT id FROM bk_tx WHERE account_id = ? AND tag != '' LIMIT 1", a.id)) throw bad('Rows of this account are sorted into the books. Put them back to review first.');
    await run('DELETE FROM bk_tx WHERE account_id = ? AND user_id = ?', a.id, O(req)); await run('DELETE FROM bk_accounts WHERE id = ?', a.id); await note(req, 'account_deleted', { name: a.name }); res.json({ ok: true }); });
  r.post('/import', sorter, async (req, res) => {
    if (!rateLimit('books-import:' + req.user.id, 30, 3600e3)) throw bad('Too many files, try again in an hour.', 429); const a = await acctOf(O(req), req.body?.account), { rows, skipped } = C.readCsv(req.body?.csv, { flip: req.body?.flip === true }), ids = C.csvIds(rows), have = new Set((await all('SELECT ext FROM bk_tx WHERE account_id = ?', a.id)).map(x => x.ext)), own = await one('SELECT use FROM bk_accounts WHERE id = ?', a.id), fresh = rows.map((x, i) => ({ ...x, ext: ids[i] })).filter(x => !have.has(x.ext));
    if (own.use === 'personal' && req.bk.role !== 'owner') throw bad('No such account', 404);
    const about = { count: rows.length, fresh: fresh.length, skipped, moneyIn: usd(rows.reduce((t, x) => t + Math.max(0, x.cents), 0)), moneyOut: usd(rows.reduce((t, x) => t + Math.max(0, -x.cents), 0)), from: rows.reduce((m, x) => (x.day < m ? x.day : m), rows[0].day), to: rows.reduce((m, x) => (x.day > m ? x.day : m), rows[0].day) };
    if (req.body?.save !== true) return res.json({ ...about, sample: fresh.slice(0, 6).map(x => ({ day: x.day, name: x.name, amount: usd(x.cents) })) });
    const added = await add(O(req), a, fresh, 'csv'), last = rows.filter(x => x.balance != null).sort((x, y) => y.day.localeCompare(x.day))[0]; if (last && !a.plaid_id && rows.filter(x => x.day === last.day).length === 1) await run('UPDATE bk_accounts SET balance = ?, balance_at = ? WHERE id = ?', last.balance, Date.parse(last.day), a.id);
    const done = await sort(O(req), added); await note(req, 'import', { account: +a.id, added: added.length, sorted: done }); res.json({ ...about, added: added.length, sorted: done });
  });

  // ---- one row
  r.post('/rows/:id', sorter, async (req, res) => {
    const b = req.body || {}, row = await decide(O(req), req.params.id, b, 'you'); let rule = null;
    if (b.always === true && row.tag) { const t = C.payeeKey(row.name); if (t.length >= 3) { const words = row.name.toUpperCase().includes(t) ? t : C.payeeWords(row.name)[0]; if (words?.length >= 3) { await run('DELETE FROM bk_rules WHERE user_id = ? AND text = ?', O(req), words); await run('INSERT INTO bk_rules (user_id, text, dir, tag, category, vendor, created_at) VALUES (?,?,?,?,?,?,?)', O(req), words, row.cents > 0 ? 'in' : 'out', row.tag, row.category, row.vendor, now()); rule = { text: words, sorted: await sort(O(req)) }; } } }
    await note(req, 'row', { id: row.id, tag: row.tag, category: row.category, ...(rule ? { rule: rule.text } : {}) }); res.json({ ok: true, rule });
  });
  r.post('/rows/:id/match', sorter, async (req, res) => { const row = await link(O(req), req.params.id, +req.body?.entry); await note(req, 'match', { id: row.id, entry: +row.entry_id }); res.json({ ok: true }); });
  r.post('/rows/:id/keep', sorter, async (req, res) => { const row = await rowOf(O(req), req.params.id); await run('UPDATE bk_tx SET dup_ok = 1 WHERE id = ?', row.id); await sort(O(req), [row.id]); await note(req, 'not_duplicate', { id: row.id }); res.json({ ok: true }); });
  r.delete('/rows/:id', owner, async (req, res) => { const row = await rowOf(O(req), req.params.id); if (row.recon_id) throw bad('This month is checked and closed. Reopen the statement check first.'); await decide(O(req), row.id, { tag: '' }); await run('DELETE FROM bk_tx WHERE id = ?', row.id); await note(req, 'row_deleted', { id: row.id, day: row.day, amount: usd(row.cents) }); res.json({ ok: true }); });
  r.put('/rows/:id/receipt', sorter, async (req, res) => { const row = await rowOf(O(req), req.params.id), e = row.entry_id ? await get(O(req), 'entry', row.entry_id) : null; if (e?.source !== 'expense') throw bad('Only an expense can have a receipt.'); if (!cleanReceipt(req.body?.receipt)) throw bad('Choose a photo or a PDF.');
    await saveExpense(O(req), { vendor: e.vendor, amount: e.total, date: e.date, category: e.lines.find(l => l.debit).account, from: e.paidFrom, note: e.note, receipt: req.body.receipt }, e.id); await note(req, 'receipt', { entry: e.id }); res.json({ ok: true }); });
  r.get('/receipts/:id', async (req, res) => { if (req.bk.role !== 'owner' && !(await list(O(req), 'entry')).some(e => +e.receipt === +req.params.id && e.source === 'expense')) throw bad('No receipt', 404); await sendReceipt(res, O(req), req.params.id); });
  r.post('/sort', sorter, async (req, res) => res.json({ sorted: await sort(O(req)) }));

  // ---- rules
  r.get('/rules', async (req, res) => res.json((await all(`SELECT * FROM bk_rules WHERE user_id = ?${req.bk.role === 'owner' ? '' : " AND tag != 'personal'"} ORDER BY text`, O(req))).map(x => ({ id: +x.id, text: x.text, dir: x.dir, amount: x.cents == null ? null : usd(+x.cents), tag: x.tag, category: x.category, vendor: x.vendor }))));
  r.post('/rules', sorter, async (req, res) => {
    const b = req.body || {}, t = text(b.text, 60).toUpperCase(), tag = b.tag === 'personal' ? 'personal' : 'business', category = tag === 'business' ? String(b.category || '') : ''; if (t.length < 3) throw bad('Give at least 3 letters of the name.'); if (+(await one('SELECT COUNT(*) AS n FROM bk_rules WHERE user_id = ?', O(req))).n >= 500) throw bad('Up to 500 rules.');
    if (tag === 'business' && !Object.hasOwn(MOVES, category) && !(await accounts(O(req))).some(a => a.code === category && (a.type === 'expense' || a.type === 'income'))) throw bad('Pick a category.');
    await run('INSERT INTO bk_rules (user_id, text, dir, cents, tag, category, vendor, created_at) VALUES (?,?,?,?,?,?,?,?)', O(req), t, ['in', 'out'].includes(b.dir) ? b.dir : 'any', b.amount ? centsOf(b.amount) : null, tag, category, text(b.vendor, 80), now()); const sorted = await sort(O(req)); await note(req, 'rule', { text: t, tag, category }); res.json({ sorted });
  });
  r.delete('/rules/:id', sorter, async (req, res) => { const x = await one('SELECT text FROM bk_rules WHERE id = ? AND user_id = ?', +req.params.id, O(req)); if (!x) throw bad('No such rule', 404); await run('DELETE FROM bk_rules WHERE id = ? AND user_id = ?', +req.params.id, O(req)); await note(req, 'rule_deleted', { text: x.text }); res.json({ ok: true }); });

  // ---- recurring
  r.get('/recurring', async (req, res) => { const bills = await recurringView(O(req)), rows = (await all(`SELECT id, day, name, cents FROM bk_tx WHERE user_id = ? AND cents < 0 AND recurring_id IS NULL AND tag != 'personal'${seen(req.bk.role, 'bk_tx')}`, O(req))).map(x => ({ ...x, cents: +x.cents })); res.json({ bills, every: C.EVERY, found: C.findRecurring(rows, bills.map(b => b.name)).slice(0, 12).map(f => ({ ...f, cents: undefined, amount: usd(f.cents) })), perMonth: E.r2(bills.filter(b => b.active).reduce((s, b) => s + b.amount * { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 }[b.every], 0)) }); });
  const saveBill = async (req, old) => {
    const b = req.body || {}, name = text(b.name, 80), every = Object.hasOwn(C.EVERY, b.every) ? b.every : 'month', first = dayOf(b.first, 'date of the first payment'), cents = centsOf(b.amount), category = String(b.category || ''), from = ['bank', 'card', 'own'].includes(b.from) ? b.from : 'bank'; if (!name) throw bad('Who is paid?'); if (first < C.nth(today(), 'year', -5)) throw bad('Start within the last 5 years.'); if (!(await accounts(O(req))).some(a => a.code === category && a.type === 'expense')) throw bad('Pick a category.');
    const v = [name, cents, every, first, category, from, b.enter === false ? 0 : 1];
    if (old) { const moved = old.first_day !== first || old.every !== every, last = moved ? today() : null; await run('UPDATE bk_recurring SET name = ?, cents = ?, every = ?, first_day = ?, category = ?, paid_from = ?, enter = ?, active = ?, next_day = ? WHERE id = ?', ...v, b.active === false ? 0 : 1, moved ? (first > last ? first : C.nextAfter(first, every, last)) : b.active !== false && !old.active ? C.nextAfter(first, every, today()) : old.next_day, old.id); return +old.id; }
    if (+(await one('SELECT COUNT(*) AS n FROM bk_recurring WHERE user_id = ?', O(req))).n >= 200) throw bad('Up to 200 recurring expenses.'); const same = await one('SELECT id FROM bk_recurring WHERE user_id = ? AND name = ? AND every = ? AND active = 1', O(req), name, every); if (same) throw bad(`${name} is already here. Change that one instead.`);
    return +(await run('INSERT INTO bk_recurring (user_id, name, cents, every, first_day, category, paid_from, enter, active, next_day, created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)', O(req), ...v, first, now())).lastInsertRowid;
  };
  r.post('/recurring', sorter, async (req, res) => { const id = await saveBill(req, null), sorted = await sort(O(req)), added = await runRecurring(O(req)); await note(req, 'recurring', { id, name: text(req.body.name, 80) }); res.json({ id, added, sorted }); });
  const bill = async req => { const x = await one('SELECT * FROM bk_recurring WHERE id = ? AND user_id = ?', +req.params.id || 0, O(req)); if (!x) throw bad('No such recurring expense', 404); return x; };
  r.put('/recurring/:id', sorter, async (req, res) => { const id = await saveBill(req, await bill(req)); await note(req, 'recurring_changed', { id }); res.json({ id }); });
  r.delete('/recurring/:id', sorter, async (req, res) => { const x = await bill(req); await run('UPDATE bk_tx SET recurring_id = NULL WHERE user_id = ? AND recurring_id = ?', O(req), x.id); await run('DELETE FROM bk_recurring WHERE id = ?', x.id); await note(req, 'recurring_deleted', { name: x.name }); res.json({ ok: true }); });

  // ---- the statement check
  r.get('/checks', async (req, res) => { const l = await all('SELECT r.*, (SELECT COALESCE(SUM(t.cents), 0) FROM bk_tx t WHERE t.account_id = r.account_id AND t.day BETWEEN r.from_day AND r.to_day) AS now FROM bk_recons r JOIN bk_accounts a ON a.id = r.account_id WHERE r.user_id = ?' + (req.bk.role === 'owner' ? '' : " AND a.use != 'personal'") + ' ORDER BY r.to_day DESC, r.id DESC LIMIT 200', O(req)); res.json(l.map(x => ({ still: +x.opening + +x.now === +x.closing, id: +x.id, account: +x.account_id, from: x.from_day, to: x.to_day, opening: usd(+x.opening), closing: usd(+x.closing), rows: +x.rows, at: x.created_at }))); });
  r.post('/checks', sorter, async (req, res) => {
    const o = O(req), b = req.body || {}, a = await acctOf(o, b.account); if (a.use === 'personal' && req.bk.role !== 'owner') throw bad('No such account', 404); const from = dayOf(b.from, 'first day of the statement'), to = dayOf(b.to, 'last day of the statement'), opening = centsOf(b.opening, { zero: true, neg: true }), closing = centsOf(b.closing, { zero: true, neg: true }); if (to < from) throw bad('The last day must come after the first one.');
    if (await one('SELECT id FROM bk_recons WHERE account_id = ? AND from_day <= ? AND to_day >= ?', a.id, to, from)) throw bad('Part of these days is already checked.');
    const rows = (await all('SELECT id, account_id, day, name, cents, source, dup_ok, tag FROM bk_tx WHERE account_id = ? AND day BETWEEN ? AND ?', a.id, from, to)).map(x => ({ ...x, id: +x.id, cents: +x.cents })), s = C.statement(rows, { from, to, opening, closing }), out = { count: s.count, moneyIn: usd(s.moneyIn), moneyOut: usd(s.moneyOut), expected: usd(s.expected), difference: usd(s.difference), unsorted: rows.filter(x => !x.tag).length, copies: [...C.duplicates(rows).values()].length };
    if (b.save !== true) return res.json(out); if (s.difference) throw bad('It does not add up yet, so it can’t be closed.'); if (!s.count) throw bad('There are no bank rows in these days.');
    const id = +(await run('INSERT INTO bk_recons (user_id, account_id, from_day, to_day, opening, closing, rows, created_at) VALUES (?,?,?,?,?,?,?,?)', o, a.id, from, to, opening, closing, s.count, now())).lastInsertRowid; await run('UPDATE bk_tx SET recon_id = ? WHERE account_id = ? AND day BETWEEN ? AND ?', id, a.id, from, to); await note(req, 'statement_closed', { account: +a.id, from, to, closing: usd(closing) }); res.json({ ...out, id });
  });
  r.delete('/checks/:id', owner, async (req, res) => { const x = await one('SELECT * FROM bk_recons WHERE id = ? AND user_id = ?', +req.params.id || 0, O(req)); if (!x) throw bad('No such check', 404); await run('UPDATE bk_tx SET recon_id = NULL WHERE recon_id = ? AND user_id = ?', x.id, O(req)); await run('DELETE FROM bk_recons WHERE id = ?', x.id); await note(req, 'statement_reopened', { account: +x.account_id, from: x.from_day, to: x.to_day }); res.json({ ok: true }); });

  // ---- the tax year and files
  const yearOf = q => { if (!YEAR.test(q || '') || q > today().slice(0, 4)) throw bad('Pick the year.'); return q; };
  r.get('/tax/:year', async (req, res) => res.json(await taxYear(O(req), yearOf(req.params.year))));
  r.get('/books.xlsx', async (req, res) => { const y = yearOf(req.query.year), f = xlsx(await sheets(O(req), y, req.bk.role)); await note(req, 'export', { year: y, file: 'xlsx' }); res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`brightolio-books-${y}.xlsx`).send(f); });
  r.get('/:part.csv', async (req, res) => { const k = { tax: 0, months: 1, entries: 2, bank: 3 }[req.params.part]; if (k == null) throw bad('No such file', 404); const y = yearOf(req.query.year), s = await sheets(O(req), y, req.bk.role); await note(req, 'export', { year: y, file: req.params.part }); res.type('text/csv').attachment(`brightolio-${req.params.part}-${y}.csv`).send(csv(s[k].rows)); });

  // ---- who looks in, and the log
  r.get('/access', owner, async (req, res) => res.json({ roles: ROLES, people: (await all('SELECT * FROM bk_access WHERE user_id = ? ORDER BY id', O(req))).map(x => ({ id: +x.id, email: x.shown, role: x.role, until: x.until, at: x.created_at, expired: !!x.until && x.until < now() })) }));
  r.post('/access', owner, async (req, res) => { const shown = text(req.body?.email, 160).toLowerCase(), role = Object.hasOwn(ROLES, req.body?.role) ? req.body.role : null, days = [30, 90, 365].includes(+req.body?.days) ? +req.body.days : null; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(shown)) throw bad('Give an email address.'); if (!role) throw bad('Pick what they may do.'); if (canonicalEmail(shown) === canonicalEmail(req.user.email)) throw bad('That is your own address.'); if (+(await one('SELECT COUNT(*) AS n FROM bk_access WHERE user_id = ?', O(req))).n >= 20) throw bad('Up to 20 people.');
    await run('DELETE FROM bk_access WHERE user_id = ? AND email = ?', O(req), canonicalEmail(shown)); await run('INSERT INTO bk_access (user_id, email, shown, role, until, created_at) VALUES (?,?,?,?,?,?)', O(req), canonicalEmail(shown), shown, role, days ? now() + days * C.DAY : null, now()); await note(req, 'access_given', { email: shown, role, days }); res.json({ ok: true }); });
  r.delete('/access/:id', owner, async (req, res) => { const x = await one('SELECT * FROM bk_access WHERE id = ? AND user_id = ?', +req.params.id || 0, O(req)); if (!x) throw bad('Not found', 404); await run('DELETE FROM bk_access WHERE id = ?', x.id); await note(req, 'access_removed', { email: x.shown }); res.json({ ok: true }); });
  r.get('/log', async (req, res) => { const o = O(req), mine = req.bk.role === 'owner' ? '' : ' AND a.user_id = ' + (+req.user.id), l = await all("SELECT a.id, a.event, a.detail, a.at, a.user_id, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.event LIKE 'books\\_%' ESCAPE '\\' AND (a.user_id = ? OR a.detail LIKE ?)" + mine + " ORDER BY a.id DESC LIMIT 300", o, `{"books":${o},%`); res.json(l.map(x => { let d = {}; try { d = JSON.parse(x.detail || '{}'); } catch { /* an old line */ } delete d.books; return { at: x.at, who: +x.user_id === o ? 'Owner' : x.email || 'Someone', event: x.event.slice(6), detail: d }; })); });

  // ---- the linked bank (owner only)
  r.post('/bank/switch', owner, async (req, res) => { if (req.body?.on === true && !plaidEnabled()) throw bad('Save PLAID_CLIENT_ID and PLAID_SECRET in Admin → Keys first.'); await siteSet('booksBank', req.body?.on === true); await note(req, 'bank_switch', { on: req.body?.on === true }); res.json({ on: bankLinkOn() }); });
  const linkOn = (req, res, next) => (bankLinkOn() ? next() : res.status(503).json({ error: 'The bank link is off.' })), item = async req => { const x = await one('SELECT * FROM bk_items WHERE id = ? AND user_id = ?', +req.params.id || 0, O(req)); if (!x) throw bad('No such bank', 404); return x; };
  r.post('/bank/token', owner, linkOn, async (req, res) => {
    if (!rateLimit('books-link:' + req.user.id, 20, 3600e3)) throw bad('Too many tries, wait an hour.', 429); const old = req.body?.id ? await one('SELECT * FROM bk_items WHERE id = ? AND user_id = ?', +req.body.id, O(req)) : null, token = old ? tryDecrypt(old.token, 'bank link')?.token : null; if (req.body?.id && !token) throw bad('No such bank', 404);
    const d = await plaid('/link/token/create', { user: { client_user_id: `books-${O(req)}` }, client_name: 'Brightolio', country_codes: ['US'], language: 'en', ...(token ? { access_token: token } : { products: ['transactions'], transactions: { days_requested: 730 } }) }); res.json({ linkToken: d.link_token });
  });
  r.post('/bank/link', owner, linkOn, async (req, res) => { if (+(await one('SELECT COUNT(*) AS n FROM bk_items WHERE user_id = ?', O(req))).n >= 10) throw bad('Up to 10 banks.'); const d = await plaid('/item/public_token/exchange', { public_token: String(req.body?.publicToken || '') }), x = await run('INSERT INTO bk_items (user_id, institution, token, created_at) VALUES (?,?,?,?)', O(req), text(req.body?.institution, 80) || 'Bank', encrypt({ token: d.access_token }), now()); await note(req, 'bank_linked', { id: +x.lastInsertRowid });
    const added = await syncItem(O(req), await one('SELECT * FROM bk_items WHERE id = ?', +x.lastInsertRowid)).catch(() => 0); res.json({ id: +x.lastInsertRowid, added }); });
  r.post('/bank/:id/sync', owner, linkOn, async (req, res) => { const x = await item(req); if (!rateLimit('books-sync:' + x.id, 12, 3600e3)) throw bad('It was read a moment ago. Try again later.', 429); await syncStripe().catch(() => {}); const added = await syncItem(O(req), x); await note(req, 'bank_read', { id: +x.id, added }); res.json({ added }); });
  r.delete('/bank/:id', owner, async (req, res) => { const x = await item(req), token = tryDecrypt(x.token, 'bank link')?.token; if (token && plaidEnabled()) await plaid('/item/remove', { access_token: token }).catch(() => {}); await run('UPDATE bk_accounts SET plaid_id = NULL, item_id = NULL WHERE user_id = ? AND item_id = ?', O(req), x.id); await run('DELETE FROM bk_items WHERE id = ?', x.id); await note(req, 'bank_unlinked', { id: +x.id }); res.json({ ok: true }); });
  return r;
})();
