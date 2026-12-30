// BOOKS-05: the records side of Investments (/api/books/invest/records…): documents on transactions, entries that wait for the
// owner's yes, closed years, the owner's own fields, and checks: trades still settling, a broker's confirmations or 1099-B next
// to the books, costs that differ from the broker's, corporate actions not in the books, accounts side by side.
import { all, one, run, now } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { encrypt, tryDecrypt } from '../core/crypto.js';
import { getSetting, setSetting } from '../core/settings.js';
import * as D from '../alpaca/data.js';
import { loadAccounts } from '../trading/consolidate.js';
import { isTradingDay } from '../market/market-calendar.js';
import * as I from './invest-core.js';
import { csvRows, toDay, isDay } from './bankbooks-core.js';
import { cleanReceipt } from './ownerbooks.js';
import { closes, history, performance, risk, daily } from './invest-stats.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), r2 = I.r2, text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n), PLAIN = s => /^[A-Z]{1,5}(\.[A-Z])?$/.test(s || '');
export const FILES = { confirmation: 'Trade confirmation', statement: 'Broker statement', tax: 'Tax form (1099, K-1)', other: 'Other' }, BLOCKS = { look: 'To look at', holdings: 'Holdings', accounts: 'Accounts', together: 'Everything together' }, KEEP = 7;
export const rulesOf = async o => ({ approve: false, closed: '', fields: [], hide: [], ...(await getSetting(o, 'booksRules', {})) });
/** Nothing in a closed year may change. days: the days a change touches. */
export async function openDays(o, days) { const c = (await rulesOf(o)).closed; if (c && days.some(d => d && d <= c)) throw bad(`The books are closed through ${c}. Reopen them under Checks & files first.`, 409); }

// ---------- pure ----------
/** When a trade settles: the day given, else the next trading day (since May 2024); crypto the same day; before that, two days. */
export function settleDay(e) { if (e.settle) return e.settle; if (String(e.symbol).includes('/')) return e.day; let d = e.day, n = e.day < '2024-05-28' && !I.option(e.symbol) ? 2 : 1; while (n) { d = I.addDays(d, 1); if (isTradingDay(d)) n--; } return d; }
const SIDE = { buy: 'Bought', cover: 'Bought', sell: 'Sold', short: 'Sold' };
const addUp = l => { const m = {}; for (const x of l) { const k = `${x.day}|${x.side}|${x.symbol}`, g = (m[k] ||= { day: x.day, side: x.side, symbol: x.symbol, qty: 0, amount: 0, cost: null }); g.qty += x.qty; g.amount += x.amount; if (x.cost != null) g.cost = (g.cost || 0) + x.cost; } return m; };
/** Two lists of trades side by side, added up by day, side and symbol, so a trade filled in parts still matches. */
export function sideBySide(books, broker) {
  const a = addUp(books), b = addUp(broker), out = { same: 0, rows: [] };
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = a[k], y = b[k], why = []; if (!x) why.push('Not in the books.'); else if (!y) why.push('Not in the file.'); else { if (Math.abs(x.qty - y.qty) > 1e-6) why.push('The quantity differs.'); if (Math.abs(x.amount - y.amount) > 0.011) why.push('The money differs.'); if (x.cost != null && y.cost != null && Math.abs(x.cost - y.cost) > 0.011) why.push('The cost differs.'); }
    if (!why.length) { out.same++; continue; } const g = x || y, f = v => v && { qty: I.r6(v.qty), amount: r2(v.amount), cost: v.cost == null ? null : r2(v.cost) }; out.rows.push({ day: g.day, side: g.side, symbol: g.symbol, why: why.join(' '), books: f(x), broker: f(y) });
  } return out;
}
/** The sales of a 1099-B or a realized-gains file: a heading row with a symbol, the day sold, proceeds and cost. */
export function readSales(table, num) {
  for (let i = 0; i < Math.min(30, table.length); i++) {
    const h = table[i].map(x => x.toLowerCase().trim()), at = (...l) => { for (const r of l) { const j = h.findIndex(x => r.test(x)); if (j >= 0) return j; } return -1; }, c = { symbol: at(/^(symbol|ticker)/, /symbol|ticker/), day: at(/date sold|sold date|sale date|closed? date|date of sale/, /sold|closing date/), qty: at(/quantity|qty|shares/), amount: at(/proceeds/, /1d\b/), cost: at(/cost basis|cost or other|^cost|^basis/, /1e\b|basis/) };
    if (c.symbol < 0 || c.day < 0 || c.amount < 0) continue; const rows = [], left = [];
    table.slice(i + 1).forEach((r, n) => { const day = toDay(String(r[c.day] ?? '')), symbol = String(r[c.symbol] ?? '').trim().toUpperCase().replace(/\s+/g, ' '), amount = num(r[c.amount]), qty = c.qty < 0 ? null : num(r[c.qty]); if (!day && !symbol) return; if (!day || !symbol || amount == null || qty == null) return left.push(i + n + 2); rows.push({ day, symbol: I.option(symbol) ? symbol.replace(/\s/g, '') : symbol, side: 'Sold', qty: Math.abs(qty), amount, cost: c.cost < 0 ? null : num(r[c.cost]) }); });
    return { rows, left };
  } return null;
}
/** Options and shares of one underlying in one account, named by what they do together. */
export function strategies(hold) {
  const m = {}, out = []; for (const h of hold) { const o = I.option(h.symbol), root = o?.root || h.symbol; const g = (m[`${h.account}|${root}`] ||= { account: h.account, root, shares: 0, legs: [] }); if (o) g.legs.push({ ...o, qty: h.qty, h }); else { g.shares += h.qty; g.stock = h; } }
  for (const g of Object.values(m)) { if (!g.legs.length) continue; const L = g.legs, put = L.filter(x => !x.call), call = L.filter(x => x.call), oneDay = new Set(L.map(x => x.day)).size === 1, even = new Set(L.map(x => Math.abs(x.qty))).size === 1, long = l => l.filter(x => x.qty > 0).length; let name = 'Several legs';
    const covered = call.length === 1 && call[0].qty < 0 && g.shares >= -call[0].qty * 100;
    if (L.length === 1) name = covered ? 'Covered call' : put.length && put[0].qty > 0 && g.shares >= put[0].qty * 100 ? 'Protective put' : `${L[0].qty > 0 ? 'Long' : 'Short'} ${L[0].call ? 'call' : 'put'}`;
    else if (L.length === 2 && even && put.length === 1 && call.length === 1) name = covered && put[0].qty > 0 ? 'Collar' : long(L) === 1 ? (call[0].qty > 0 ? 'Risk reversal' : 'Long put, short call') : oneDay ? `${long(L) ? 'Long' : 'Short'} ${put[0].strike === call[0].strike ? 'straddle' : 'strangle'}` : 'Several legs';
    else if (L.length === 2 && even && long(L) === 1) name = !oneDay ? (L[0].strike === L[1].strike ? 'Calendar spread' : 'Diagonal spread') : call.length ? (call.find(x => x.qty > 0).strike < call.find(x => x.qty < 0).strike ? 'Bull call spread' : 'Bear call spread') : put.find(x => x.qty > 0).strike > put.find(x => x.qty < 0).strike ? 'Bear put spread' : 'Bull put spread';
    else if (L.length === 4 && even && oneDay && put.length === 2 && call.length === 2 && long(put) === 1 && long(call) === 1) name = put.find(x => x.qty < 0).strike === call.find(x => x.qty < 0).strike ? 'Iron butterfly' : 'Iron condor';
    const all = [...L.map(x => x.h), ...(g.stock && ['Covered call', 'Protective put', 'Collar'].includes(name) ? [g.stock] : [])], sum = k => (all.some(h => h[k] == null) ? null : r2(all.reduce((s, h) => s + h[k], 0)));
    out.push({ account: g.account, root: g.root, name, legs: L.sort((a, b) => a.day.localeCompare(b.day) || a.strike - b.strike).map(x => ({ qty: x.qty, day: x.day, strike: x.strike, call: x.call })), next: L.map(x => x.day).sort()[0], cost: sum('basis'), value: sum('value'), gain: sum('gain') }); }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}
/** Lots that soon change from short-term to long-term: a gain that would be taxed lower, or a loss that would count less. */
export function turning(state, price, today, days = 60) {
  return I.holdings(state, price).filter(h => h.qty > 0 && h.price != null && !state.accounts[h.account].retirement).flatMap(h => h.lots.flatMap(l => { if (I.longTerm(l.held, today)) return []; let d = null; for (let n = 1; n <= days && !d; n++) if (I.longTerm(l.held, I.addDays(today, n))) d = I.addDays(today, n); return d ? [{ account: h.account, symbol: h.symbol, qty: l.qty, held: l.held, day: d, gain: r2(h.price * l.qty * I.mult(h.symbol) - l.basis) }] : []; })).sort((a, b) => a.day.localeCompare(b.day));
}
const KIND = { split: 'Split', merger: 'Merger or new symbol', spinoff: 'Spin-off or rights' };
/** The provider's list of corporate actions as entries here. ready: nothing is missing, so one press can add it. */
export function actionsIn(l) {
  const out = [], put = (day, type, symbol, words, tx = null, ready = false) => day && symbol && out.push({ day, type, symbol, words, tx: tx && { type, symbol, day, ...tx }, ready }), k = (a, b) => (+b > 0 && +a > 0 ? I.r6(+a / +b) : null);
  for (const x of [...(l.forward_splits || []), ...(l.reverse_splits || [])]) { const r = k(x.new_rate, x.old_rate); if (r) put(x.ex_date, 'split', x.symbol, `${+x.new_rate} for ${+x.old_rate} split`, { ratio: r }, true); }
  for (const x of l.stock_dividends || []) if (+x.rate > 0) put(x.ex_date, 'split', x.symbol, `Dividend paid in shares, ${+x.rate} for each share`, { ratio: I.r6(1 + +x.rate) }, true);
  for (const x of l.name_changes || []) if (x.old_symbol !== x.new_symbol) put(x.process_date, 'merger', x.old_symbol, `Now called ${x.new_symbol}`, { to: x.new_symbol, ratio: 1 }, true);
  for (const x of l.cash_mergers || []) put(x.effective_date, 'merger', x.acquiree_symbol, `Bought out for $${+x.rate} a share`, { each: +x.rate });
  for (const x of [...(l.stock_mergers || []), ...(l.stock_and_cash_mergers || [])]) put(x.effective_date, 'merger', x.acquiree_symbol, `${k(x.acquirer_rate, x.acquiree_rate) ?? ''} ${x.acquirer_symbol} for each share${+x.cash_rate ? ` and $${+x.cash_rate}` : ''}`.trim(), { to: x.acquirer_symbol, ratio: k(x.acquirer_rate, x.acquiree_rate), ...(+x.cash_rate ? { each: +x.cash_rate } : {}) });
  for (const x of l.spin_offs || []) put(x.ex_date, 'spinoff', x.source_symbol, `${k(x.new_rate, x.source_rate) ?? ''} ${x.new_symbol} for each share`.trim(), { to: x.new_symbol, ratio: k(x.new_rate, x.source_rate) });
  for (const x of l.rights_distributions || []) put(x.ex_date, 'spinoff', x.source_symbol, `Rights: ${+x.rate || ''} ${x.new_symbol} for each share`, { to: x.new_symbol, ratio: +x.rate || null }); return out;
}

// ---------- corporate actions the books don't have ----------
export async function missingActions(o, s, today) {
  if (!D.dataEnabled()) return null; const first = {}; for (const e of s.events) for (const x of [e.symbol, ['merger', 'spinoff', 'convert'].includes(e.type) ? e.to : null]) if (PLAIN(x) && (!first[x] || e.day < first[x])) first[x] = e.day; const syms = Object.keys(first).slice(0, 200); if (!syms.length) return [];
  const got = {}; for (let i = 0; i < syms.length; i += 50) for (const [k, l] of Object.entries(await D.corporateActions({ symbols: syms.slice(i, i + 50), types: 'forward_split,reverse_split,stock_dividend,spin_off,cash_merger,stock_merger,stock_and_cash_merger,name_change,rights_distribution', start: Object.values(first).sort()[0], end: I.addDays(today, 60), limit: 1000 }))) (got[k] ||= []).push(...l);
  const out = []; for (const a of actionsIn(got)) {
    if (!first[a.symbol] || a.day <= first[a.symbol]) continue; const st = I.replay(s.events, s.list, { until: I.addDays(a.day, -1) }); // held the evening before
    for (const b of s.list) { const q = r2((st.accounts[b.id].long[a.symbol] || []).reduce((t, l) => t + l.qty, 0) - (st.accounts[b.id].short[a.symbol] || []).reduce((t, l) => t + l.qty, 0)); if (Math.abs(q) < 1e-6 || s.events.some(e => e.account === b.id && e.symbol === a.symbol && [a.type, ...(a.type === 'merger' ? ['sharesout'] : [])].includes(e.type) && Math.abs(Date.parse(e.day) - Date.parse(a.day)) <= 10 * 864e5)) continue; const { each, ...tx } = a.tx || {}; out.push({ ...a, tx: a.tx && { ...tx, account: b.id, ...(each ? { amount: r2(each * Math.abs(q)) } : {}) }, account: b.id, qty: q, soon: a.day > today, ready: a.ready && a.day <= today, kind: KIND[a.type] }); }
  } return out.sort((x, y) => y.day.localeCompare(x.day)).slice(0, 60);
}
/** Once a day: tells the owner about a split, merger or spin-off of something they hold, once each. */
export async function tellActions() {
  if (!D.dataEnabled()) return 0; const { state, today } = await import('./invest.js'), { notifyUser } = await import('../messaging/notify-user.js'); let n = 0;
  for (const { user_id } of await all('SELECT DISTINCT user_id FROM bk_brokers')) try { const o = +user_id, l = (await missingActions(o, await state(o), today())) || [], told = await getSetting(o, 'booksTold', []), key = a => `${a.day} ${a.symbol} ${a.type}`, fresh = [...new Map(l.filter(a => a.day >= I.addDays(today(), -14) && !told.includes(key(a))).map(a => [key(a), a])).values()]; if (!fresh.length) continue;
    await setSetting(o, 'booksTold', [...told, ...fresh.map(key)].slice(-300)); await notifyUser(o, `${fresh.slice(0, 5).map(a => `${a.symbol}: ${a.words}, ${a.day}`).join('. ')}. Your books need this entry: Investments, Checks & files.`); n++; } catch { /* the next day tries again */ } return n;
}

// ---------- routes ----------
export function recordsRoutes(r, { may, note, pick, value, state, brokers, prices, today, O, num, insert, clean, txOf }) {
  const owner = may('owner'), sorter = may('owner', 'bookkeeper'), slow = req => { if (!rateLimit('invest-records:' + req.user.id, 120, 3600e3)) throw bad('Too many looks in an hour. Try again later.', 429); }, day = x => ({ id: +x.id, account: x.account_id == null ? null : +x.account_id, tx: x.tx_id == null ? null : +x.tx_id, kind: x.kind, name: x.name, day: x.day, at: +x.created_at });
  const mayFile = async (req, x) => { if (!x) throw bad('No such file', 404); if (req.bk.role !== 'owner' && !(x.account_id != null && (await brokers(O(req), req.bk.role)).some(a => a.id === +x.account_id))) throw bad('No such file', 404); return x; };

  r.get('/records', async (req, res) => {
    const o = O(req), t = today(), s = await pick(req), mine = new Set(s.list.map(a => a.id)), v = await value(o, s), p = await prices(o, [...new Set(v.holdings.map(h => h.symbol))]), L = Object.fromEntries((await all('SELECT symbol, data FROM bk_labels WHERE user_id = ?', o)).map(x => [x.symbol, JSON.parse(x.data)]));
    const files = (await all('SELECT id, account_id, tx_id, kind, name, day, created_at FROM bk_files WHERE user_id = ? ORDER BY day DESC, id DESC LIMIT 500', o)).map(day).filter(f => (f.account == null ? req.bk.role === 'owner' && !req.query.account && !req.query.person : mine.has(f.account)));
    const wait = (await all('SELECT id, account_id, day, type, data, by_email FROM bk_inv WHERE user_id = ? AND waits = 1 ORDER BY id DESC LIMIT 300', o)).map(x => ({ ...JSON.parse(x.data), id: +x.id, account: +x.account_id, day: x.day, type: x.type, by: x.by_email })).filter(x => mine.has(x.account));
    const settling = s.events.filter(e => SIDE[e.type] && e.day >= I.addDays(t, -12)).map(e => ({ id: e.id, account: e.account, symbol: e.symbol, side: SIDE[e.type], qty: e.qty, day: e.day, settles: settleDay(e), cash: r2(I.cashOf(e)) })).filter(e => e.settles > t), held = new Set(v.holdings.map(h => h.symbol));
    res.json({ role: req.bk.role, today: t, rules: await rulesOf(o), kinds: FILES, blocks: BLOCKS, files, wait, settling, noCost: s.realized.filter(x => x.unknown).map(x => ({ symbol: x.symbol, qty: x.qty, day: x.sold, account: x.account })).slice(-50), strategies: strategies(v.holdings), turning: turning(s, p.of, t), due: [...held].filter(k => L[k]?.maturity).map(k => ({ symbol: k, day: L[k].maturity, coupon: L[k].coupon || null, value: r2(v.holdings.filter(h => h.symbol === k).reduce((a, h) => a + (h.value ?? h.basis), 0)) })).sort((a, b) => a.day.localeCompare(b.day)) });
  });
  r.put('/records/rules', owner, async (req, res) => {
    const b = req.body || {}, c = await rulesOf(O(req)); if (typeof b.approve === 'boolean') c.approve = b.approve; if (b.closed != null) { if (b.closed && (!isDay(b.closed) || b.closed >= today())) throw bad('Give a day that has passed.'); c.closed = b.closed || ''; }
    if (b.fields != null) c.fields = [...new Set(String(b.fields).split(/[\n,]/).map(x => text(x, 30)).filter(Boolean))].slice(0, 8); if (Array.isArray(b.hide)) c.hide = b.hide.filter(k => Object.hasOwn(BLOCKS, k)); await setSetting(O(req), 'booksRules', c); await note(req, 'invest_rules', { approve: c.approve, closed: c.closed, fields: c.fields.length }); res.json({ ok: true });
  });
  // documents
  r.post('/records/files', sorter, async (req, res) => {
    const b = req.body || {}, o = O(req); let account = b.account ? +b.account : null, tx = null; if (b.tx) { const e = await txOf({ ...req, params: { tid: b.tx }, bk: req.bk, user: req.user }); tx = e.id; account = e.account; } else if (account && !(await brokers(o, req.bk.role)).some(a => a.id === account)) throw bad('No such account', 404); if (!account && req.bk.role !== 'owner') throw bad('Pick the account.');
    const data = cleanReceipt(b.file); if (!data) throw bad('Pick the file.'); if (!Object.hasOwn(FILES, b.kind)) throw bad('Pick what it is.'); if (+(await one('SELECT COUNT(*) AS n FROM bk_files WHERE user_id = ?', o)).n >= 1000) throw bad('Up to 1,000 documents.'); const x = await run('INSERT INTO bk_files (user_id, account_id, tx_id, kind, name, day, data, created_at) VALUES (?,?,?,?,?,?,?,?)', o, account, tx, b.kind, text(b.name, 80) || FILES[b.kind], isDay(b.day) ? b.day : today(), encrypt(data), now()); await note(req, 'invest_file', { id: +x.lastInsertRowid, kind: b.kind }); res.json({ id: +x.lastInsertRowid });
  });
  r.get('/records/files/:fid', async (req, res) => { const x = await mayFile(req, await one('SELECT * FROM bk_files WHERE id = ? AND user_id = ?', +req.params.fid || 0, O(req))), m = /^data:([a-z/]+);base64,(.*)$/.exec(tryDecrypt(x.data, 'document') || ''); if (!m) throw bad('The file can’t be read.', 500); res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' }).type(m[1]).attachment(`${x.day}-${String(x.name).replace(/[^\w -]/g, '')}.${{ 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[m[1]] || 'jpg'}`).send(Buffer.from(m[2], 'base64')); });
  r.delete('/records/files/:fid', owner, async (req, res) => { const x = await mayFile(req, await one('SELECT id, account_id, kind, day FROM bk_files WHERE id = ? AND user_id = ?', +req.params.fid || 0, O(req))); if (x.day > `${+today().slice(0, 4) - KEEP}${today().slice(4)}` && req.body?.sure !== true) throw bad(`Tax records are usually kept for ${KEEP} years, and this one is newer.`, 409); await run('DELETE FROM bk_files WHERE id = ?', +x.id); await note(req, 'invest_file_deleted', { id: +x.id, kind: x.kind, day: x.day }); res.json({ ok: true }); });
  // entries that wait for the owner
  r.post('/records/wait', owner, async (req, res) => { const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger).slice(0, 300), yes = req.body?.yes === true; let n = 0; for (const id of ids) { const x = await one('SELECT id, day FROM bk_inv WHERE id = ? AND user_id = ? AND waits = 1', id, O(req)); if (!x) continue; if (yes) await openDays(O(req), [x.day]); n += (await run(yes ? 'UPDATE bk_inv SET waits = 0 WHERE id = ? AND waits = 1' : 'DELETE FROM bk_inv WHERE id = ? AND waits = 1', id)).changes; } await note(req, yes ? 'invest_approved' : 'invest_declined', { entries: n }); res.json({ n }); });
  // a broker's file next to the books; nothing is kept
  r.post('/records/match', sorter, async (req, res) => {
    slow(req); const b = req.body || {}, a = (await brokers(O(req), req.bk.role)).find(x => x.id === +b.account); if (!a) throw bad('Pick the account.'); const table = csvRows(b.csv), sales = b.kind === 'sales', s = await state(O(req), req.bk.role); let rows, left = 0, mine;
    if (sales) { const g = readSales(table, num); if (!g) throw bad('The file needs a heading row with a symbol, the date sold, proceeds and cost.'); rows = g.rows; left = g.left.length; mine = s.realized.filter(x => x.account === a.id && !x.futures).map(x => ({ day: x.sold, side: 'Sold', symbol: x.symbol, qty: x.qty, amount: x.proceeds, cost: x.unknown ? null : x.cost })); }
    else { const g = I.readBroker(table, { num, day: toDay }); if (!g) throw bad('The file needs a heading row with a date, what happened, and an amount or a quantity and price.'); rows = g.rows.filter(x => SIDE[x.type]).map(x => ({ day: x.day, side: SIDE[x.type], symbol: x.symbol, qty: x.qty, amount: Math.abs(I.cashOf(x)) })); left = g.left.length; mine = s.events.filter(x => x.account === a.id && SIDE[x.type]).map(x => ({ day: x.day, side: SIDE[x.type], symbol: x.symbol, qty: x.qty, amount: Math.abs(I.cashOf(x)) })); }
    if (!rows.length) throw bad('No trades were found in the file.'); const d = rows.map(x => x.day).sort(), out = sideBySide(mine.filter(x => x.day >= d[0] && x.day <= d.at(-1)), rows); await note(req, 'invest_matched', { account: a.id, differ: out.rows.length }); res.json({ from: d[0], to: d.at(-1), count: rows.length, left, same: out.same, differ: out.rows.length, rows: out.rows.slice(0, 200) });
  });
  // the broker's own cost of what is held, from the linked accounts
  r.get('/records/cost', owner, async (req, res) => { slow(req); const s = await pick(req), hold = I.holdings(s), live = await loadAccounts(O(req)).catch(() => []), out = []; let looked = 0; for (const a of s.list.filter(x => x.ref)) { const l = live.find(x => x.id === a.ref && !x.error); if (!l) continue; looked++; const mine = Object.fromEntries(hold.filter(h => h.account === a.id).map(h => [h.symbol, h])); for (const k of new Set([...Object.keys(mine), ...l.positions.map(p => p.symbol)])) { const m = mine[k], p = l.positions.find(x => x.symbol === k), cost = p ? r2(p.value - p.pnl) : 0; if (Math.abs((m?.qty || 0) - (p?.qty || 0)) > 1e-6 || Math.abs((m?.basis || 0) - cost) > 0.05) out.push({ account: a.id, symbol: k, books: m ? { qty: m.qty, cost: m.basis } : null, broker: p ? { qty: p.qty, cost } : null, wash: r2((m?.lots || []).reduce((t, x) => t + x.wash, 0)) }); } } res.json({ looked, rows: out }); });
  r.get('/records/actions', async (req, res) => { slow(req); const l = await missingActions(O(req), await pick(req), today()).catch(() => { throw bad('The list of splits and mergers did not answer. Try again.', 502); }); res.json({ on: l != null, rows: l || [] }); });
  // each account by itself
  r.get('/records/compare', async (req, res) => {
    slow(req); if (!D.dataEnabled()) return res.json({ on: false, rows: [] }); const s = await pick(req), v = await value(O(req), s), t = today(), first = s.events[0]?.day; if (!first) return res.json({ on: true, rows: [] }); const syms = [...new Set(s.events.flatMap(e => [e.symbol, e.to]).filter(PLAIN))].slice(0, 150), [raw, spy] = await Promise.all([closes(syms, first, I.addDays(t, -1), 'raw'), closes(['SPY'], first, I.addDays(t, -1))]), dates = spy.of.SPY?.dates || [], from = req.query.period === 'all' ? '0000' : t.slice(0, 4) + '-01-01', fx = Object.fromEntries(v.accounts.map(a => [a.ccy, a.cash ? a.cashUsd / a.cash : 1]));
    res.json({ on: true, rows: s.list.map(a => { const h = history(s.events, s.list, new Set([a.id]), dates, raw.of, fx), k = Math.max(0, h.findIndex(x => x.day >= from) - 1), cut = h.slice(k), lead = cut.findIndex(x => x.equity > 0), hh = lead < 0 ? [] : cut.slice(lead), g = performance(hh), k2 = hh.length > 60 ? risk(daily(hh), [], []) : null; return { id: a.id, name: a.name, broker: a.broker, value: v.accounts.find(x => x.id === a.id).value, from: g?.from || null, gain: g?.gain ?? null, twr: g?.twr ?? null, volatility: k2?.volatility ?? null, drawdown: k2?.drawdown ?? null }; }).sort((a, b) => (b.twr ?? -1e9) - (a.twr ?? -1e9)) });
  });
}
