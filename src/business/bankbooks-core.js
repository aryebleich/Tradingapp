// BOOKS-02: the calculations of the bank side of Business Books, free of the database so they can be tested on their own:
// reading a bank's CSV file, who was paid, what counts as the same transaction, matching with what was entered by hand,
// recurring bills and the statement check. Amounts are whole cents; money in is above 0, money out below 0.
export const DAY = 864e5;
const bad = m => Object.assign(new Error(m), { status: 400 });
const dayMs = d => Date.parse(d + 'T00:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 10);
export const apart = (a, b) => Math.abs(dayMs(a) - dayMs(b)) / DAY;
export const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(dayMs(d)) && iso(dayMs(d)) === d;

// ---------- a CSV file from a bank ----------
/** Rows of a CSV text: quotes, doubled quotes and line breaks inside quotes are kept. */
export function csvRows(text) {
  const out = [], s = String(text || '').replace(/^\ufeff/, ''); let row = [], cur = '', q = false;
  const cell = () => { row.push(cur.trim()); cur = ''; }, line = () => { cell(); if (row.some(Boolean)) out.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',' || c === '\t') cell(); else if (c === '\n') line(); else if (c !== '\r') cur += c;
  }
  if (cur || row.length) line(); return out;
}
export function toCents(v) {
  let s = String(v ?? '').trim(); if (!s) return null; const neg = /^\(.*\)$/.test(s) || /^-|-$/.test(s.replace(/[$\s]/g, '')) || /\bDR$/i.test(s);
  s = s.replace(/[$,\s()+-]|USD|\b[CD]R$/gi, ''); if (!/^\d*(\.\d+)?$/.test(s) || !s) return null; const c = Math.round(+s * 100); return neg ? -c : c;
}
export function toDay(v) {
  const s = String(v ?? '').trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s), d = null;
  if (m) d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(?!\d)/.exec(s))) d = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return isDay(d) ? d : null;
}
/** { rows: [{ day, name, cents, balance }], skipped }. The heading row may stand below a few lines about the account. */
export function readCsv(text, { flip = false } = {}) {
  const all = csvRows(text); let at = -1, c = null;
  for (let i = 0; i < Math.min(all.length, 25); i++) {
    const h = all[i].map(x => x.toLowerCase()), col = (...res) => { for (const re of res) { const k = h.findIndex(x => re.test(x)); if (k >= 0) return k; } return -1; };
    const x = { day: col(/^(posted|posting|post) ?date/, /^date/, /date/), name: col(/^description|^payee|^merchant/, /desc|payee|merchant|name|details|memo/), amount: col(/^amount/, /amount(?!.*(debit|credit))/), out: col(/debit|withdraw|money out/), in: col(/credit(?! card)|deposit|money in/), balance: col(/balance/) };
    if (x.day >= 0 && x.name >= 0 && (x.amount >= 0 || x.out >= 0 || x.in >= 0)) { at = i; c = x; break; }
  }
  if (!c) throw bad('The file needs a heading row with Date, Description and Amount (or Debit and Credit).');
  const rows = []; let skipped = 0;
  for (const r of all.slice(at + 1)) {
    const day = toDay(r[c.day]), dr = toCents(r[c.out]), cr = toCents(r[c.in]);
    let cents = c.amount >= 0 ? toCents(r[c.amount]) : null; if (cents == null && (dr || cr)) cents = Math.abs(cr || 0) - Math.abs(dr || 0); // some banks write debits below 0, some above
    if (!day || !cents) { skipped++; continue; }
    rows.push({ day, name: String(r[c.name] || 'No description').replace(/\s+/g, ' ').slice(0, 200), cents: flip ? -cents : cents, balance: c.balance >= 0 ? toCents(r[c.balance]) : null });
  }
  if (!rows.length) throw bad('No transactions were found in the file.'); if (rows.length > 10000) throw bad('That is more than 10,000 rows. Split the file by year.');
  return { rows, skipped };
}
/** A name for each CSV row that stays the same when files overlap; two real purchases alike on one day stay two. */
export function csvIds(rows) { const n = {}; return rows.map(r => { const k = `${r.day}|${r.cents}|${r.name.toUpperCase()}`; n[k] = (n[k] || 0) + 1; return `${k}|${n[k]}`; }); }

// ---------- who was paid ----------
const NOISE = new Set('POS DEBIT CREDIT CARD PURCHASE RECURRING ACH WEB PPD CCD TEL CHECKCARD CHECK VISA MASTERCARD PAYMENT PMT AUTOPAY AUTO PAY ONLINE BILL EXT TRNSFR ID REF INC LLC CORP CO COM WWW HTTPS THE US USA PREAUTHORIZED AUTHORIZED DBT CRD'.split(' '));
export function payeeWords(name) { const w = String(name || '').toUpperCase().replace(/\.(COM|NET|ORG|AI|IO)\b/g, ' ').replace(/[^A-Z0-9& ]+/g, ' ').split(/\s+/).filter(x => x.length > 1 && !NOISE.has(x) && !/\d{3,}/.test(x) && !/^\d+$/.test(x)); return w.length ? w : String(name || '').toUpperCase().split(/\s+/).filter(Boolean).slice(0, 2); }
export const payeeKey = name => payeeWords(name).slice(0, 2).join(' ').slice(0, 60);
export const payeeName = name => payeeWords(name).slice(0, 3).map(w => (w.length <= 2 ? w : w[0] + w.slice(1).toLowerCase())).join(' ').slice(0, 80) || String(name || '').slice(0, 80);
export const samePayee = (a, b) => { const x = new Set(payeeWords(a)); return payeeWords(b).some(w => w.length > 2 && x.has(w)); };

// ---------- the same thing twice ----------
/** Rows that look like another row of the same account: from a file and from the bank link (any name), or charged twice on the same days by the same payee. */
export function duplicates(rows) {
  const out = new Map(), by = {}, l = rows.filter(r => !r.dup_ok).sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
  for (const r of l) (by[`${r.account_id}|${r.cents}`] ||= []).push(r);
  for (const g of Object.values(by)) for (let i = 1; i < g.length; i++) { const b = g[i], a = g.slice(0, i).find(x => !out.has(x.id) && (x.source !== b.source ? apart(x.day, b.day) <= 3 : apart(x.day, b.day) <= 1 && payeeKey(x.name) === payeeKey(b.name))); if (a) out.set(b.id, { of: a.id, kind: a.source !== b.source ? 'copy' : 'twice' }); }
  return out;
}
/** Expenses entered by hand that look entered twice: the same amount and payee within 3 days. */
export function doubleExpenses(entries) { const l = entries.filter(e => e.source === 'expense').sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id), out = []; for (let i = 1; i < l.length; i++) for (let j = i - 1; j >= 0 && apart(l[j].date, l[i].date) <= 3; j--) if (l[i].total === l[j].total && samePayee(l[i].vendor, l[j].vendor)) { out.push([l[j], l[i]]); break; } return out; }

// ---------- matching ----------
/** Entries of the books this bank row could be, best first. sure: the payee agrees too and nothing else fits. */
export function matches(row, entries, used, cashOf) {
  const l = []; for (const e of entries) {
    if (used.has(e.id)) continue; const gap = apart(e.date, row.day); if (gap > 7) continue;
    const cash = Math.round(cashOf(e) * 100); if (!cash || cash > 0 !== row.cents > 0) continue; const off = Math.abs(cash - row.cents);
    if (off && !(e.recurring && off <= Math.abs(cash) * 0.15)) continue; // the amount of a recurring bill entered ahead is a guess until the bank shows it
    const name = samePayee(row.name, e.vendor || e.memo); l.push({ entry: e, gap, off, name, score: (name ? 0 : 10) + gap + (off ? 3 : 0) });
  }
  l.sort((a, b) => a.score - b.score || a.entry.id - b.entry.id); return l.slice(0, 5).map((m, i) => ({ ...m, sure: i === 0 && m.name && !(l[1] && l[1].name && l[1].score === m.score) }));
}
/** Which rule a row follows: the longest text wins; an amount in a rule must be the same. */
export const ruleFor = (row, rules) => rules.filter(r => row.name.toUpperCase().includes(r.text) && (r.cents == null || r.cents === Math.abs(row.cents)) && (r.dir === 'any' || (r.dir === 'in') === row.cents > 0)).sort((a, b) => b.text.length - a.text.length || b.id - a.id)[0] || null;

// ---------- recurring ----------
export const EVERY = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', year: 'Every year' };
/** The nth date after the first one; a bill of the 31st falls on the last day of a shorter month. */
export function nth(first, every, n) {
  if (every === 'week') return iso(dayMs(first) + n * 7 * DAY); const [y, m, d] = first.split('-').map(Number), k = m - 1 + n * (every === 'year' ? 12 : every === 'quarter' ? 3 : 1), last = new Date(Date.UTC(y, k + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, k, Math.min(d, last)));
}
export const nextAfter = (first, every, day) => { for (let n = 0; n < 6000; n++) { const d = nth(first, every, n); if (d > day) return d; } return null; };
/** Bills found in the bank rows: the same payee, at least three times, evenly apart, at about the same amount. */
export function findRecurring(rows, known = []) {
  const by = {}, out = []; for (const r of rows) if (r.cents < 0) (by[payeeKey(r.name)] ||= []).push(r);
  for (const [key, l0] of Object.entries(by)) {
    if (!key || l0.length < 3 || known.some(k => samePayee(k, key))) continue; const l = l0.sort((a, b) => a.day.localeCompare(b.day)).slice(-6), gaps = l.slice(1).map((r, i) => apart(l[i].day, r.day)), amounts = l.map(r => -r.cents).sort((a, b) => a - b), mid = amounts[Math.floor(amounts.length / 2)];
    if (amounts.some(a => Math.abs(a - mid) > mid * 0.2)) continue; const every = [['week', 6, 8], ['month', 26, 35], ['quarter', 84, 98], ['year', 355, 375]].find(([, a, z]) => gaps.every(g => g >= a && g <= z))?.[0];
    if (every) out.push({ name: payeeName(l.at(-1).name), text: key, cents: -l.at(-1).cents, every, first: l.at(-1).day, seen: l.length });
  }
  return out;
}

// ---------- the statement ----------
/** Opening + everything in the period should be the closing balance of the statement. */
export function statement(rows, { from, to, opening, closing }) { const l = rows.filter(r => r.day >= from && r.day <= to), sum = l.reduce((t, r) => t + r.cents, 0); return { count: l.length, moneyIn: l.reduce((t, r) => t + Math.max(0, r.cents), 0), moneyOut: l.reduce((t, r) => t + Math.max(0, -r.cents), 0), expected: opening + sum, difference: closing - opening - sum }; }

// ---------- the tax year ----------
// Where these costs usually go on Schedule C, the form of a sole owner or a one-owner LLC. Companies taxed otherwise use another form.
export const SCHEDULE_C = { 5000: 'Cost of goods sold', 6000: 'Wages', 6100: 'Taxes and licenses', 6200: 'Rent or lease', 6300: 'Utilities', 6400: 'Other expenses', 6500: 'Advertising', 6600: 'Office expense or supplies', 6700: 'Travel', 6800: 'Meals (often only half counts)', 6900: 'Commissions and fees, or other expenses', 6950: 'Legal and professional services', 6990: 'Other expenses' };
