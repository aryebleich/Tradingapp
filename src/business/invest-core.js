// BOOKS-03: brokerage accounting, the calculations only (no database, no prices). Every total is worked out again from the list
// of transactions, so correcting one old line corrects everything after it.
//   Money is in dollars inside: amount × fx, the dollars one unit of the account's currency cost that day.
//   Lots: first in first out, last in first out, highest cost first, or the lots named on the sale.
//   Wash sales: a loss is put off by shares of the same symbol bought within 30 days before or after, in any account (other shares of the same purchase don't count); the loss
//   goes into the new shares' cost and they keep the older holding time. Bought in a retirement account, the loss is lost.
//   Not checked: options or funds that are "substantially identical". The broker's 1099 is the official record.
export const r2 = x => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100, r6 = x => Math.round(x * 1e6) / 1e6;
const DAY = 864e5, EPS = 1e-7, ms = d => Date.parse(d + 'T00:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(ms(d) + n * DAY);
/** An option's own name: AAPL250117C00150000 → { root, day, call, strike }. */
export function option(s) { const m = /^([A-Z]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(String(s || '').replace(/\s+/g, '')); return m ? { root: m[1], day: `20${m[2]}-${m[3]}-${m[4]}`, call: m[5] === 'C', strike: +m[6] / 1000 } : null; }
export const mult = s => (option(s) ? 100 : 1);
/** Long-term: held for more than one year, counted from the day after buying. */
export function longTerm(from, to) { const [y, m, d] = from.split('-').map(Number), last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate(); return to > iso(Date.UTC(y + 1, m - 1, Math.min(d, last))); }

// What each kind needs, and what it does. in: money comes in, out: money goes out.
export const TYPES = {
  buy: { name: 'Buy', need: ['symbol', 'qty', 'price'] }, sell: { name: 'Sell', need: ['symbol', 'qty', 'price'] }, short: { name: 'Sell short, or sell to open', need: ['symbol', 'qty', 'price'] }, cover: { name: 'Buy to cover, or to close', need: ['symbol', 'qty', 'price'] },
  expire: { name: 'Option expired', need: ['symbol', 'qty'] }, exercise: { name: 'Option exercised or assigned', need: ['symbol', 'qty'] }, futures: { name: 'Futures result', need: ['amount'] },
  deposit: { name: 'Deposit', need: ['amount'] }, withdraw: { name: 'Withdrawal', need: ['amount'] }, move: { name: 'Transfer to another of my accounts', need: ['to'] }, sharesin: { name: 'Shares moved in', need: ['symbol', 'qty', 'amount'] }, sharesout: { name: 'Shares moved out', need: ['symbol', 'qty'] },
  dividend: { name: 'Dividend', need: ['symbol', 'amount'] }, drip: { name: 'Dividend reinvested', need: ['symbol', 'qty', 'amount'] }, capgain: { name: 'Capital gain paid by a fund', need: ['symbol', 'amount'] }, roc: { name: 'Return of capital', need: ['symbol', 'amount'] }, interest: { name: 'Interest', need: ['amount'] }, lending: { name: 'Paid for lending my shares', need: ['amount'] }, margin: { name: 'Margin interest paid', need: ['amount'] }, fee: { name: 'Fee', need: ['amount'] }, tax: { name: 'Tax withheld', need: ['amount'] },
  split: { name: 'Split or reverse split', need: ['symbol', 'ratio'] }, merger: { name: 'Merger or new symbol', need: ['symbol'] }, spinoff: { name: 'Spin-off or rights received', need: ['symbol', 'to', 'ratio'] }, convert: { name: 'Rights or warrants used', need: ['symbol', 'to', 'ratio'] },
};
const PLUS = new Set(['deposit', 'dividend', 'capgain', 'roc', 'interest', 'lending', 'sell', 'short']), MINUS = new Set(['withdraw', 'margin', 'fee', 'tax', 'buy', 'cover', 'convert']);
/** The cash a transaction moves in its account, in the account's currency. What the person typed wins over quantity × price. */
export function cashOf(e) {
  if (['drip', 'split', 'spinoff', 'sharesin', 'sharesout', 'expire', 'merger', 'move'].includes(e.type)) return e.type === 'move' ? -(e.amount || 0) : ['split', 'merger'].includes(e.type) ? e.amount || 0 : -(e.fee || 0);
  if (e.type === 'futures') return (e.amount || 0) - (e.fee || 0);
  const trade = ['buy', 'sell', 'short', 'cover'].includes(e.type); if (trade && e.amount == null) { const v = e.qty * e.price * mult(e.symbol); return r2(PLUS.has(e.type) ? v - (e.fee || 0) : -v - (e.fee || 0)); }
  if (e.type === 'exercise') { const o = option(e.symbol), v = o ? o.strike * 100 * e.qty : 0; return r2((e.bought ? -v : v) - (e.fee || 0)); }
  return PLUS.has(e.type) ? Math.abs(e.amount || 0) : MINUS.has(e.type) ? -Math.abs(e.amount || 0) : e.amount || 0;
}

/** Runs every transaction in order. accounts: [{ id, retirement, method }]. until: stop after this day. */
export function replay(events, accounts, { until = '9999-12-31', onDay = null } = {}) {
  const A = {}, realized = [], income = [], problems = [], pending = [], flows = []; let n = 0;
  for (const a of accounts) A[a.id] = { id: a.id, retirement: !!a.retirement, method: a.method || 'fifo', cash: 0, long: {}, short: {} };
  const list = [...events].filter(e => A[e.account] && e.day <= until).sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
  const problem = (e, text) => problems.push({ id: e.id, account: e.account, day: e.day, symbol: e.symbol, text });
  const lots = (acct, s) => (acct.long[s] ||= []), sum = (l, k) => l.reduce((t, x) => t + x[k], 0), usd = (e, v) => v * (e.fx || 1);
  const make = (e, qty, basis, extra = {}) => ({ id: extra.id || `${e.id}`, qty, basis, day: e.day, held: e.day, wash: 0, bought: true, ...extra }), split = (l, q) => { const part = { ...l, id: `${l.id}.${++n}`, qty: q, basis: l.basis * q / l.qty, wash: l.wash * q / l.qty }; l.basis -= part.basis; l.wash -= part.wash; l.qty -= q; return part; };
  const tidy = (acct, s) => { acct.long[s] = lots(acct, s).filter(l => l.qty > EPS); if (!acct.long[s].length) delete acct.long[s]; };
  /** Takes lots out for a sale, in the order the account or the sale itself names. */
  function take(e, acct, s, qty) {
    const l = lots(acct, s), out = []; let left = qty; const pick = (x, q) => { if (!(q > EPS)) return; if (q >= x.qty - EPS) { out.push({ ...x }); left -= x.qty; x.qty = 0; } else { out.push(split(x, q)); left -= q; } };
    for (const w of e.lots || []) { const x = l.find(k => k.id === String(w.id) && k.qty > EPS); if (!x) { problem(e, 'A lot named on this sale is not there any more. The usual order was used.'); continue; } pick(x, Math.min(w.qty, x.qty, left)); }
    const by = { lifo: (a, b) => b.held.localeCompare(a.held), hifo: (a, b) => b.basis / b.qty - a.basis / a.qty }[acct.method] || ((a, b) => a.held.localeCompare(b.held));
    for (const x of l.filter(k => k.qty > EPS).sort(by)) { if (left <= EPS) break; pick(x, Math.min(left, x.qty)); }
    tidy(acct, s); return { out, missing: left > EPS ? left : 0 };
  }
  function wash(row, acct, s, qtyLeft) { // shares bought in the 30 days before, still held after this sale
    for (const b of [acct, ...Object.values(A).filter(x => x !== acct)]) for (const l of [...lots(b, s)]) if (qtyLeft > EPS && l.bought && !l.used && l.id.split('.')[0] !== String(row.lot).split('.')[0] && l.qty > EPS && l.day >= addDays(row.sold, -30) && l.day <= row.sold) qtyLeft = putOff(row, b, s, l, qtyLeft);
    for (const b of Object.values(A)) tidy(b, s); if (qtyLeft > EPS) pending.push({ row, s, left: qtyLeft });
  }
  function putOff(row, b, s, lot, left) {
    const q = Math.min(left, lot.qty), per = row.lossPer; let l = lot; if (q < lot.qty - EPS) { l = split(lot, q); lots(b, s).push(l); } l.used = true; const v = per * q; row.disallowed += v; row.washQty += q;
    if (!b.retirement) { l.basis += v; l.wash += v; l.held = iso(ms(l.held) - (ms(row.sold) - ms(row.acquired))); } return left - q;
  }
  function bought(b, s, lot) { for (const p of pending) if (p.s === s && p.left > EPS && lot.qty > EPS && lot.day <= addDays(p.row.sold, 30)) { const l = lots(b, s).find(x => x === lot && !x.used && x.qty > EPS); if (!l) break; p.left = putOff(p.row, b, s, l, p.left); } tidy(b, s); }
  function sold(e, acct, s, qty, proceeds, more = {}) {
    const { out, missing } = take(e, acct, s, qty); if (missing) problem(e, `${r6(missing)} more ${s} sold than the books hold. Add the older purchase, or shares moved in.`);
    const parts = [...out, ...(missing ? [{ qty: missing, basis: null, held: null, day: null, wash: 0 }] : [])];
    for (const l of parts) { const p = proceeds * l.qty / qty, unknown = l.basis == null, gain = unknown ? 0 : p - l.basis, row = { id: e.id, account: e.account, symbol: s, qty: r6(l.qty), acquired: l.held, sold: e.day, proceeds: p, cost: l.basis, gain, disallowed: 0, washQty: 0, lossPer: gain < 0 ? -gain / l.qty : 0, long: !unknown && longTerm(l.held, e.day), short: false, taxable: !acct.retirement, unknown, lot: l.id, ...more }; realized.push(row); if (gain < -0.005 && !acct.retirement && !more.noWash) wash(row, acct, s, l.qty); }
  }
  const add = (acct, s, lot) => { lots(acct, s).push(lot); if (lot.bought) bought(acct, s, lot); };
  const put = (e, kind, amount, more = {}) => income.push({ id: e.id, account: e.account, day: e.day, symbol: e.symbol || '', kind, amount: usd(e, amount), taxable: !A[e.account].retirement, ...more });
  const closeShort = (e, acct, s, qty, cost, more = {}) => { const l = (acct.short[s] ||= []); let left = qty; while (left > EPS && l.length) { const x = l[0], q = Math.min(left, x.qty), p = x.proceeds * q / x.qty, c = cost * q / qty; realized.push({ id: e.id, account: e.account, symbol: s, qty: r6(q), acquired: e.day, sold: e.day, opened: x.day, proceeds: p, cost: c, gain: p - c, disallowed: 0, washQty: 0, long: false, short: true, taxable: !acct.retirement, unknown: false, ...more }); x.proceeds -= p; x.qty -= q; left -= q; if (x.qty <= EPS) l.shift(); } if (!l.length) delete acct.short[s]; if (left > EPS) problem(e, `${r6(left)} more ${s} bought back than were sold short.`); };
  let last = null;
  for (const e of list) {
    if (onDay && last && last !== e.day) onDay(last, A); last = e.day; const acct = A[e.account], s = e.symbol, fee = usd(e, e.fee || 0); let cash = cashOf(e); const o = option(s);
    if (e.type === 'buy') add(acct, s, make(e, e.qty, usd(e, -cash)));
    else if (e.type === 'sell') sold(e, acct, s, e.qty, usd(e, cash));
    else if (e.type === 'short') (acct.short[s] ||= []).push({ id: `${e.id}`, qty: e.qty, proceeds: usd(e, cash), day: e.day });
    else if (e.type === 'cover') closeShort(e, acct, s, e.qty, usd(e, -cash));
    else if (e.type === 'expire') { if (sum(acct.short[s] || [], 'qty') > EPS) closeShort(e, acct, s, e.qty, fee); else sold(e, acct, s, e.qty, -fee); }
    else if (e.type === 'exercise') {
      if (!o) { problem(e, 'This needs the option’s full name, such as ABC250117C00150000.'); continue; }
      const isShort = sum(acct.short[s] || [], 'qty') > EPS, buys = isShort !== o.call, shares = e.qty * 100, value = usd(e, o.strike * shares); cash = cashOf({ ...e, bought: buys }); let premium;
      if (isShort) { const l = acct.short[s], q0 = sum(l, 'qty'); premium = sum(l, 'proceeds') * Math.min(1, e.qty / q0); for (const x of l) { const k = Math.max(0, 1 - e.qty / q0); x.qty *= k; x.proceeds *= k; } acct.short[s] = l.filter(x => x.qty > EPS); if (!acct.short[s].length) delete acct.short[s]; if (e.qty > q0 + EPS) problem(e, 'More contracts than the books hold.'); }
      else { const t = take(e, acct, s, e.qty); premium = -sum(t.out, 'basis'); if (t.missing) problem(e, 'More contracts than the books hold.'); } // what a long option cost lowers the result, what a short one brought raises it
      if (buys) add(acct, o.root, make(e, shares, value - premium + fee)); else sold(e, acct, o.root, shares, value + premium - fee);
    }
    else if (e.type === 'futures') { const v = usd(e, cash); realized.push({ id: e.id, account: e.account, symbol: s || 'Futures', qty: e.qty || 0, acquired: e.day, sold: e.day, proceeds: v, cost: 0, gain: v, disallowed: 0, washQty: 0, long: false, short: false, futures: true, taxable: !acct.retirement, unknown: false }); }
    else if (e.type === 'move') {
      const b = A[e.to]; if (!b || b === acct) { problem(e, 'Pick the account it went to.'); continue; } b.cash += e.amount || 0;
      if (s && e.qty) { const t = take(e, acct, s, e.qty); for (const l of t.out) lots(b, s).push(l); if (t.missing) problem(e, `${r6(t.missing)} more ${s} moved than the books hold.`); }
    }
    else if (e.type === 'sharesin') lots(acct, s).push(make(e, e.qty, usd(e, e.amount || 0), { held: e.acquired || e.day, day: e.acquired || e.day, bought: false }));
    else if (e.type === 'sharesout') { const t = take(e, acct, s, e.qty); if (t.missing) problem(e, `${r6(t.missing)} more ${s} moved out than the books hold.`); }
    else if (e.type === 'dividend') put(e, 'dividend', cash, { qualified: e.qualified !== false });
    else if (e.type === 'drip') { put(e, 'dividend', e.amount, { qualified: e.qualified !== false }); add(acct, s, make(e, e.qty, usd(e, e.amount))); }
    else if (e.type === 'capgain') put(e, 'capgain', cash);
    else if (e.type === 'roc') { const l = lots(acct, s), q = sum(l, 'qty'), v = usd(e, cash); if (!q) problem(e, `The books hold no ${s} on this day.`); let over = 0; for (const x of l) { const p = v * x.qty / q; const k = Math.min(p, x.basis); x.basis -= k; over += p - k; } if (over > 0.005) realized.push({ id: e.id, account: e.account, symbol: s, qty: 0, acquired: l[0]?.held || e.day, sold: e.day, proceeds: over, cost: 0, gain: over, disallowed: 0, washQty: 0, long: l[0] ? longTerm(l[0].held, e.day) : false, short: false, taxable: !acct.retirement, unknown: false }); put(e, 'roc', cash); }
    else if (['interest', 'lending', 'margin', 'fee', 'tax'].includes(e.type)) put(e, e.type, cash);
    else if (e.type === 'split') {
      const l = lots(acct, s), k = e.ratio; if (!l.length && !acct.short[s]) problem(e, `The books hold no ${s} on this day.`); for (const x of l) x.qty *= k; for (const x of acct.short[s] || []) x.qty *= k;
      const q = sum(l, 'qty'), part = q - Math.floor(q + 1e-6); if (e.amount && part > 1e-6) sold(e, acct, s, part, usd(e, e.amount), { noWash: true }); // cash for the part of a share that was left
    }
    else if (e.type === 'merger') {
      const l = lots(acct, s), q = sum(l, 'qty'), got = usd(e, e.amount || 0); if (!q) { problem(e, `The books hold no ${s} on this day.`); }
      else if (!e.to || !e.ratio) sold(e, acct, s, q, got, { noWash: true });
      else { for (const x of l) { const c = got * x.qty / q, worth = e.price ? usd(e, e.price) * e.ratio * x.qty + c : null, g = c ? Math.max(0, Math.min(c, worth == null ? c : worth - x.basis)) : 0; if (g > 0.005) realized.push({ id: e.id, account: e.account, symbol: s, qty: r6(x.qty), acquired: x.held, sold: e.day, proceeds: g, cost: 0, gain: g, disallowed: 0, washQty: 0, long: longTerm(x.held, e.day), short: false, taxable: !acct.retirement, unknown: false }); lots(acct, e.to).push({ ...x, qty: x.qty * e.ratio, basis: x.basis - c + g, bought: false }); x.qty = 0; } tidy(acct, s); if (got && !e.price) problem(e, 'Give the price of the new shares that day: without it, all the cash counts as gain.'); }
    }
    else if (e.type === 'spinoff') { const l = lots(acct, s), k = (e.pct || 0) / 100; if (!l.length) problem(e, `The books hold no ${s} on this day.`); for (const x of l) { lots(acct, e.to).push({ ...x, id: `${x.id}.${++n}`, qty: x.qty * e.ratio, basis: x.basis * k, wash: 0, bought: false }); x.basis *= 1 - k; } }
    else if (e.type === 'convert') { const q = e.qty || sum(lots(acct, s), 'qty'), t = take(e, acct, s, q); if (t.missing) problem(e, `The books hold fewer ${s}.`); add(acct, e.to, make(e, q * e.ratio, sum(t.out, 'basis') + usd(e, -cash))); }
    acct.cash += cash; if (e.type !== 'move') flows.push({ day: e.day, account: e.account, type: e.type, usd: usd(e, cash) });
  }
  if (onDay && last) onDay(last, A);
  for (const r of realized) for (const k of ['proceeds', 'cost', 'gain', 'disallowed']) if (r[k] != null) r[k] = r2(r[k]);
  for (const r of realized) r.net = r2(r.gain + r.disallowed); for (const i of income) i.amount = r2(i.amount);
  return { accounts: A, realized, income, problems, flows };
}

/** What is held now, one line per account and symbol. price: s => dollars per share, or null. */
export function holdings(state, price = () => null) {
  const out = []; for (const a of Object.values(state.accounts)) {
    for (const [s, l] of Object.entries(a.long)) { const qty = l.reduce((t, x) => t + x.qty, 0), basis = l.reduce((t, x) => t + x.basis, 0), p = price(s), value = p == null ? null : p * qty * mult(s); if (qty > EPS) out.push({ account: a.id, symbol: s, qty: r6(qty), basis: r2(basis), avg: basis / qty / mult(s), price: p, value: value == null ? null : r2(value), gain: value == null ? null : r2(value - basis), lots: l.map(x => ({ id: x.id, qty: r6(x.qty), basis: r2(x.basis), held: x.held, wash: r2(x.wash) })) }); }
    for (const [s, l] of Object.entries(a.short)) { const qty = l.reduce((t, x) => t + x.qty, 0), got = l.reduce((t, x) => t + x.proceeds, 0), p = price(s), value = p == null ? null : -p * qty * mult(s); if (qty > EPS) out.push({ account: a.id, symbol: s, qty: -r6(qty), basis: -r2(got), avg: got / qty / mult(s), price: p, value: value == null ? null : r2(value), gain: value == null ? null : r2(got + value), lots: [] }); }
  }
  return out.sort((a, b) => Math.abs(b.value ?? b.basis) - Math.abs(a.value ?? a.basis));
}

const inside = (d, from, to) => d >= from && d <= to, total = (l, k = 'amount') => r2(l.reduce((t, x) => t + x[k], 0));
/** The figures of a period. taxable: only accounts that pay tax now. */
export function period(state, from, to, { taxable = false } = {}) {
  const R = state.realized.filter(r => inside(r.sold, from, to) && (!taxable || r.taxable)), I = state.income.filter(i => inside(i.day, from, to) && (!taxable || i.taxable)), of = k => total(I.filter(i => i.kind === k)), fut = total(R.filter(r => r.futures), 'net');
  const st = total(R.filter(r => !r.long && !r.futures), 'net'), lt = total(R.filter(r => r.long), 'net');
  return { shortTerm: r2(st + fut * 0.4), longTerm: r2(lt + fut * 0.6), futures: fut, realized: r2(st + lt + fut), washSales: total(R, 'disallowed'), sales: R.length, unknown: R.filter(r => r.unknown).length, dividends: of('dividend'), qualified: total(I.filter(i => i.kind === 'dividend' && i.qualified)), capgain: of('capgain'), returnOfCapital: of('roc'), interest: of('interest'), lending: of('lending'), marginInterest: r2(-of('margin')), fees: r2(-of('fee')), taxWithheld: r2(-of('tax')) };
}
/** Money that came in and went out of the accounts, by kind; transfers between them add up to nothing. */
export function cashFlow(flows, from, to) {
  const g = { deposits: 0, withdrawals: 0, bought: 0, sold: 0, income: 0, costs: 0, other: 0 }; for (const e of flows) { if (!inside(e.day, from, to)) continue; const c = e.usd;
    g[e.type === 'deposit' ? 'deposits' : e.type === 'withdraw' ? 'withdrawals' : ['buy', 'cover', 'convert'].includes(e.type) ? 'bought' : ['sell', 'short'].includes(e.type) ? 'sold' : ['dividend', 'capgain', 'roc', 'interest', 'lending'].includes(e.type) ? 'income' : ['fee', 'margin', 'tax'].includes(e.type) ? 'costs' : 'other'] += c; }
  for (const k in g) g[k] = r2(g[k]); g.change = r2(Object.values(g).reduce((a, b) => a + b, 0)); return g;
}
/** The boxes of the broker's 1099 forms next to the same figures here. typed: { proceeds, basis, wash, dividends, … } */
export function compare1099(state, account, year, typed) {
  const from = `${year}-01-01`, to = `${year}-12-31`, one = { ...state, realized: state.realized.filter(r => r.account === account), income: state.income.filter(i => i.account === account) }, p = period(one, from, to), R = one.realized.filter(r => inside(r.sold, from, to) && !r.futures);
  const mine = { proceeds: total(R, 'proceeds'), basis: r2(R.reduce((t, r) => t + (r.cost || 0), 0)), wash: p.washSales, dividends: p.dividends, qualified: p.qualified, capgain: p.capgain, nondividend: p.returnOfCapital, interest: p.interest, tax: p.taxWithheld, futures: p.futures };
  return Object.entries(BOXES).filter(([k]) => typed[k] != null || mine[k]).map(([k, name]) => ({ key: k, name, books: mine[k], broker: typed[k] ?? null, difference: typed[k] == null ? null : r2(typed[k] - mine[k]) }));
}
export const BOXES = { proceeds: '1099-B, proceeds (1d)', basis: '1099-B, cost or other basis (1e)', wash: '1099-B, wash sale loss disallowed (1g)', futures: '1099-B, futures total (11)', dividends: '1099-DIV, ordinary dividends (1a)', qualified: '1099-DIV, qualified dividends (1b)', capgain: '1099-DIV, capital gain distributions (2a)', nondividend: '1099-DIV, nondividend distributions (3)', interest: '1099-INT, interest (1)', tax: 'Foreign tax paid' };
/** Losses that could be taken now, and what a purchase in the last 30 days would put off. */
export function harvest(state, price, today) { return holdings(state, price).filter(h => h.qty > 0 && h.value != null && !state.accounts[h.account].retirement && !option(h.symbol)).flatMap(h => { const lots = h.lots.map(l => ({ ...l, gain: r2(h.price * l.qty - l.basis), long: longTerm(l.held, today) })).filter(l => l.gain < -1); if (!lots.length) return []; const recent = Object.values(state.accounts).some(a => (a.long[h.symbol] || []).some(l => l.bought && l.day >= addDays(today, -30))); return [{ account: h.account, symbol: h.symbol, loss: total(lots, 'gain'), short: total(lots.filter(l => !l.long), 'gain'), long: total(lots.filter(l => l.long), 'gain'), lots, recent, again: addDays(today, 31) }]; }).sort((a, b) => a.loss - b.loss); }

// ---------- a broker's CSV file ----------
const ACTIONS = [[/reinvest/, 'reinvest'], [/(sell|sold).*to open|sell short|short sale|sold short/, 'short'], [/(buy|bought).*to (close|cover)|buy to cover|cover/, 'cover'], [/expir/, 'expire'], [/assign|exercis/, 'exercise'], [/reverse split|stock split|\bsplit/, 'split'], [/spin/, 'spinoff'], [/merger|name change|symbol change/, 'merger'], [/return of capital|nontaxable dist/, 'roc'], [/(long|short).term cap|capital gain|cap gain/, 'capgain'], [/dividend|\bdiv\b|^cdiv|^divnra?$/, 'dividend'], [/margin interest|interest (charged|paid|expense)/, 'margin'], [/interest|^int$/, 'interest'], [/withh|foreign tax|\btax\b/, 'tax'], [/\bfee|commission|adr/, 'fee'], [/withdraw|^csw$|disbursement|(wire|ach|transfer|funds).*(out|sent)/, 'withdraw'], [/deposit|contribution|^csd$|(wire|ach|transfer|funds).*(in|received)|moneylink|journaled funds/, 'deposit'], [/\bsold?\b|^sell|^s$/, 'sell'], [/\bbuy|bought|purchase|^b$/, 'buy']];
export const actionOf = t => ACTIONS.find(([re]) => re.test(String(t || '').toLowerCase().trim()))?.[1] || null;
const COLS = { day: [/^(trade|run|activity|transaction|process).?date/, /^date/, /date/], settle: [/settle/], action: [/^(action|activity type|transaction type|trans(action)? code|type|side)$/, /action|activity|trans.*type|^type|^side/], symbol: [/^(symbol|ticker|instrument)$/, /symbol|ticker/], qty: [/^(quantity|qty|shares|units)/, /quantity|qty|shares/], price: [/^price/, /price/], fee: [/^(fees? ?(&|and) ?comm|commission|fees?)/, /commission|fee/], amount: [/^(net )?amount/, /amount|net cash|total|proceeds/], memo: [/description|name|details|memo/] };
/** { rows, left }: rows ready to save, and lines that need a person, with the reason. num and day read a cell. */
export function readBroker(table, { num, day }) {
  let at = -1, c = null; for (let i = 0; i < Math.min(30, table.length) && !c; i++) { const h = table[i].map(x => x.toLowerCase().trim()), x = {}; for (const [k, res] of Object.entries(COLS)) { x[k] = -1; for (const re of res) { const j = h.findIndex((v, n) => re.test(v) && !(k !== 'settle' && /settle/.test(v)) && !Object.values(x).includes(n)); if (j >= 0) { x[k] = j; break; } } } if (x.day >= 0 && (x.action >= 0 || x.memo >= 0) && (x.amount >= 0 || (x.qty >= 0 && x.price >= 0))) { c = x; at = i; } }
  if (!c) return null; const rows = [], left = [], get = (r, k) => (c[k] >= 0 ? String(r[c[k]] ?? '').trim() : '');
  table.slice(at + 1).forEach((r, i) => {
    const d = day(get(r, 'day').replace(/ as of .*/i, '')); if (!d) return; const word = get(r, 'action'), memo = get(r, 'memo').slice(0, 160), raw = num(get(r, 'qty')), amount = num(get(r, 'amount')), price = num(get(r, 'price')), fee = Math.abs(num(get(r, 'fee')) || 0); let type = actionOf(word) || actionOf(memo), symbol = get(r, 'symbol').toUpperCase().replace(/\s+/g, ' ').slice(0, 40); const qty = raw == null ? null : Math.abs(raw), line = at + i + 2, keep = why => left.push({ line, day: d, text: [word, symbol, memo].filter(Boolean).join(' ').slice(0, 140), why });
    const o = /^([A-Z]{1,6}) (\d{2})\/(\d{2})\/(\d{4}) ([\d.]+) ([CP])$/.exec(symbol); if (o) symbol = `${o[1]}${o[4].slice(2)}${o[2]}${o[3]}${o[6]}${String(Math.round(+o[5] * 1000)).padStart(8, '0')}`; symbol = option(symbol) ? symbol.replace(/\s/g, '') : symbol;
    if (!type) return keep('I don’t know this kind of line.'); const base = { day: d, settle: day(get(r, 'settle')) || null, symbol: symbol || null, memo: [word, memo].filter(Boolean).join(' · ').slice(0, 200) };
    if (type === 'reinvest') { if (qty && (price || amount)) return rows.push({ ...base, type: 'buy', qty, price: price || Math.abs(amount) / qty, amount: amount == null ? null : -Math.abs(amount), fee: 0 }); return amount ? rows.push({ ...base, type: 'dividend', amount: Math.abs(amount) }) : keep('It has no amount.'); } // brokers write the dividend and the purchase as two lines
    if (['split', 'spinoff', 'merger', 'exercise'].includes(type)) return keep('Add this one by hand: the file doesn’t say enough.'); if (type === 'expire') return qty && symbol ? rows.push({ ...base, type, qty }) : keep('It has no quantity.');
    if (['buy', 'sell', 'short', 'cover'].includes(type)) { if (!qty || (!price && !amount) || !symbol) return keep('It needs a symbol, a quantity and a price.'); const v = Math.abs(amount ?? 0), m = mult(symbol); return rows.push({ ...base, type, qty, price: price ?? v / qty / m, fee, amount: amount == null ? null : ['sell', 'short'].includes(type) ? v : -v }); }
    if (!amount) return keep('It has no amount.'); if (type === 'interest' && amount < 0) type = 'margin'; if (type === 'deposit' && amount < 0) type = 'withdraw'; if (type === 'withdraw' && amount > 0 && /received|in\b/i.test(word)) type = 'deposit'; if (type === 'dividend' && amount < 0) type = 'tax'; if (['fee', 'tax'].includes(type) && amount > 0 && /refund|rebate|reversal/i.test(word + memo)) return keep('This looks like money given back.'); rows.push({ ...base, type, amount: Math.abs(amount) });
  });
  if (rows.length > 1 && rows[0].day > rows.at(-1).day) rows.reverse(); return { rows, left }; // the oldest first, so the day's order holds
}
