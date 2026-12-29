// Calendars and news (PRO-10; docs/PRO_SPEC.md M-01 to M-05): the rules the page and the server share. No imports.
export const COUNTRIES = { US: 'United States', EU: 'Euro area', GB: 'United Kingdom', JP: 'Japan' };
export const LEVELS = { 3: 'High', 2: 'Medium', 1: 'Low' };
const NY = 'America/New_York';
// Each release: country, importance (3 = moves the whole market most often), the local time, what it is in plain words, and the
// FRED series its figures come from. how: chg = change from the period before, mom / yoy = percent change over 1 / 12 months.
export const RELEASES = {
  fomc: { c: 'US', imp: 3, name: 'Fed interest rate decision', time: '14:00', tz: NY, by: 'Federal Reserve', about: 'The Federal Reserve sets its interest rate. Higher rates make borrowing dearer and usually weigh on stocks; lower rates do the opposite.', f: [['DFEDTARU', 'Top of the target range', 'level', '%', 2]], daily: 2 },
  jobs: { c: 'US', imp: 3, name: 'Jobs report', time: '08:30', tz: NY, by: 'Bureau of Labor Statistics', about: 'How many jobs were added last month, and the unemployment rate. Stock futures often move within seconds.', f: [['PAYEMS', 'Jobs added', 'chg', 'K', 0], ['UNRATE', 'Unemployment rate', 'level', '%', 1]], lag: 1 },
  cpi: { c: 'US', imp: 3, name: 'Consumer prices (CPI)', time: '08:30', tz: NY, by: 'Bureau of Labor Statistics', about: 'Inflation as shoppers feel it. A higher number than expected makes Fed rate cuts less likely.', f: [['CPIAUCSL', 'Over 12 months', 'yoy', '%', 1], ['CPILFESL', 'Without food and energy', 'yoy', '%', 1]], lag: 1 },
  pce: { c: 'US', imp: 3, name: 'Income, spending and PCE prices', time: '08:30', tz: NY, by: 'Bureau of Economic Analysis', about: 'Holds the inflation measure the Fed aims at 2%.', f: [['PCEPI', 'PCE prices over 12 months', 'yoy', '%', 1], ['PCEPILFE', 'Without food and energy', 'yoy', '%', 1]], lag: 1 },
  gdp: { c: 'US', imp: 3, name: 'Economic growth (GDP)', time: '08:30', tz: NY, by: 'Bureau of Economic Analysis', about: 'How fast the whole economy grew, as a yearly rate. Published three times per quarter as more data comes in.', f: [['A191RL1Q225SBEA', 'Yearly rate', 'level', '%', 1]], q: true },
  ppi: { c: 'US', imp: 2, name: 'Producer prices (PPI)', time: '08:30', tz: NY, by: 'Bureau of Labor Statistics', about: 'Prices businesses get for what they make. It can hint at consumer prices later.', f: [['PPIFIS', 'Over one month', 'mom', '%', 1]], lag: 1 },
  retail: { c: 'US', imp: 2, name: 'Retail sales', time: '08:30', tz: NY, by: 'Census Bureau', about: 'What stores and online shops sold last month, a quick read on shoppers.', f: [['RSAFS', 'Over one month', 'mom', '%', 1]], lag: 1 },
  jolts: { c: 'US', imp: 2, name: 'Job openings (JOLTS)', time: '10:00', tz: NY, by: 'Bureau of Labor Statistics', about: 'How many jobs are open. Many openings point to a tight labor market.', f: [['JTSJOL', 'Openings', 'level', 'K', 0]], lag: 2 },
  claims: { c: 'US', imp: 1, name: 'Weekly jobless claims', time: '08:30', tz: NY, by: 'Department of Labor', about: 'People who asked for unemployment pay for the first time last week. The quickest look at layoffs.', f: [['ICSA', 'New claims', 'thousands', 'K', 0]], week: true },
  ecb: { c: 'EU', imp: 2, name: 'ECB interest rate decision', time: '14:15', tz: 'Europe/Berlin', by: 'European Central Bank', about: 'The interest rate for the 20-plus countries that use the euro.', f: [['ECBDFR', 'Deposit rate', 'level', '%', 2]], daily: 8 },
  boe: { c: 'GB', imp: 2, name: 'Bank of England rate decision', time: '12:00', tz: 'Europe/London', by: 'Bank of England', about: 'The interest rate for the United Kingdom.', f: [] },
  boj: { c: 'JP', imp: 2, name: 'Bank of Japan rate decision', time: null, tz: 'Asia/Tokyo', by: 'Bank of Japan', about: 'The interest rate for Japan. There is no fixed time; it usually comes around midday in Tokyo, late evening the day before in New York.', f: [] },
};
/** A local clock time in a time zone as a moment (ms). */
export function momentOf(day, time, tz) {
  const [h, m] = (time || '12:00').split(':').map(Number), guess = Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * 60e3;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map(x => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - guess);
}
const pad = n => String(n).padStart(2, '0');
const shift = (ym, k) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
/** The period a release is about, as the date FRED files it under (YYYY-MM-DD), or null for a decision. */
export function refOf(id, day) {
  const r = RELEASES[id]; if (!r) return null;
  if (r.lag) return shift(day, -r.lag) + '-01';
  if (r.q) { const m = +day.slice(5, 7) - 1, q = Math.floor(m / 3) - 1; return `${shift(`${day.slice(0, 4)}-01`, q * 3)}-01`; }
  if (r.week) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7 || 7)); return d.toISOString().slice(0, 10); }
  return null;
}
export function refLabel(id, ref) {
  if (!ref) return ''; const r = RELEASES[id], d = new Date(ref + 'T12:00:00Z');
  return r.q ? `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}` : r.week ? 'week to ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
/** The figure of one series at a period: points = [[date, value], …] oldest first. */
export function figure(points, how, ref) {
  const i = points?.findIndex(p => p[0] === ref) ?? -1; if (i < 0) return null; const v = points[i][1], back = n => { const want = shift(ref, -n), p = points.find(x => x[0].slice(0, 7) === want); return p ? p[1] : null; };
  if (how === 'level') return v; if (how === 'thousands') return v / 1000; const o = back(how === 'yoy' ? 12 : 1); if (o == null || !o) return null;
  return how === 'chg' ? v - o : (v / o - 1) * 100;
}
/** The value and the one before it for a release day. Decisions read the daily rate just after and on the day. */
export function valuesOf(id, day, series, past) {
  const r = RELEASES[id], ref = refOf(id, day);
  return (r?.f || []).map(([s, label, how, unit, d]) => {
    const pts = series?.[s] || []; let actual = null, prior = null, priorRef = null;
    if (r.daily) { const after = new Date(Date.parse(day) + r.daily * 864e5).toISOString().slice(0, 10), at = x => { let v = null; for (const p of pts) { if (p[0] > x) break; v = p[1]; } return v; }; prior = at(day); if (past && pts.length && pts.at(-1)[0] >= after) actual = at(after); }
    else { if (past) actual = figure(pts, how, ref); const before = pts.filter(p => p[0] < ref).at(-1)?.[0]; if (before) { prior = figure(pts, how, before); priorRef = before; } }
    return { label, unit, digits: d, actual, prior, priorFor: priorRef ? refLabel(id, priorRef) : '' };
  });
}
export const showFigure = (v, unit, d) => (v == null || !Number.isFinite(v) ? null : `${(unit === 'K' && v > 0 ? '' : '')}${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${unit}`);
export const econFilter = (l, { countries = [], min = 1 } = {}) => l.filter(e => e.imp >= min && (!countries.length || countries.includes(e.c)));

// ---------- company filings in plain words (Form 8-K items) ----------
export const FILING_ITEMS = {
  '1.01': ['Signed an important agreement', 'The company signed a contract large enough that investors must be told.'], '1.02': ['Ended an important agreement', 'A large contract ended before or outside its normal course.'],
  '1.03': ['Bankruptcy or receivership', 'The company or a part of it entered bankruptcy or receivership. Shares often lose most or all of their value.'], '1.05': ['Cybersecurity incident', 'A cyber attack or data loss the company considers important.'],
  '2.01': ['Bought or sold a business', 'A purchase or sale of a business or large assets was completed.'], '2.02': ['Results reported', 'The company published its earnings. The press release with the numbers is attached to the filing.'],
  '2.03': ['Took on new debt', 'The company borrowed money or guaranteed a debt.'], '2.04': ['Debt may be due early', 'Something happened that lets lenders ask for money back sooner.'], '2.05': ['Restructuring or layoffs', 'Costs for closing sites, cutting jobs or leaving a business.'],
  '2.06': ['Large write-down', 'Something the company owns is worth much less than its books said.'], '3.01': ['Listing at risk', 'The company got or gave notice about its exchange listing, or is moving it.'], '3.02': ['Sold new shares privately', 'New shares were sold outside a public offering, which can dilute holders.'],
  '3.03': ['Changed shareholder rights', 'The rights that come with the shares changed.'], '4.01': ['Changed its auditor', 'A different firm will check the books.'], '4.02': ['Past results can no longer be relied on', 'Earlier financial statements have mistakes and will be corrected.'],
  '5.01': ['Change of control', 'Someone else now controls the company.'], '5.02': ['Leadership change', 'A director or top manager joined, left or got a new pay plan.'], '5.03': ['Changed its bylaws or fiscal year', 'The company changed its own rules or its business year.'],
  '5.07': ['Shareholder vote results', 'How holders voted at a meeting.'], '7.01': ['Shared news with investors', 'Information such as a presentation or an outlook, shared with everyone at once.'], '8.01': ['Other important event', 'Something the company chose to tell investors.'], '9.01': ['Documents attached', ''],
};
export const FORMS = { '8-K': 'Company event', '10-Q': 'Quarterly report', '10-K': 'Yearly report' };
const RANK = ['1.03', '4.02', '2.02', '5.01', '2.01', '1.05', '3.01', '2.04', '2.06', '2.05', '5.02', '1.01', '1.02', '2.03', '3.02', '4.01', '3.03', '8.01', '7.01', '5.07', '5.03'];
export const itemsOf = codes => [...new Set(codes || [])].filter(c => FILING_ITEMS[c] && c !== '9.01').sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
export function filingTitle(name, form, codes) {
  if (form !== '8-K') return `${name}: ${FORMS[form]?.toLowerCase() || form}`;
  const l = itemsOf(codes); return `${name}: ${l.length ? FILING_ITEMS[l[0]][0].toLowerCase() : 'company event'}${l.length > 1 ? ` and ${l.length - 1} more` : ''}`;
}
export function filingText(form, codes) {
  if (form === '10-Q') return 'The full report for the last quarter: sales, profit, cash, debt and the risks the company sees.'; if (form === '10-K') return 'The full report for the year, checked by an auditor: the business, the risks and all financial statements.';
  return itemsOf(codes).map(c => FILING_ITEMS[c][1]).join(' ') || 'The company told investors about an event. The filing has the details.';
}

// ---------- what a member picks on the news page ----------
export const NEWS_KINDS = { news: 'Headlines', filing: 'Company filings', official: 'Fed and SEC releases' };
export const symbolsIn = v => [...new Set(String(v || '').toUpperCase().split(/[\s,;]+/).filter(s => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)))].slice(0, 50);
export function cleanNews(v = {}) {
  const kinds = (Array.isArray(v?.kinds) ? v.kinds : []).filter(k => Object.hasOwn(NEWS_KINDS, k)), words = [...new Set((Array.isArray(v?.words) ? v.words : String(v?.words || '').split(',')).map(w => String(w).trim().toLowerCase().slice(0, 40)).filter(w => w.length > 2))].slice(0, 20);
  return { kinds: kinds.length ? [...new Set(kinds)] : Object.keys(NEWS_KINDS), sound: v?.sound === true, soundFor: symbolsIn(Array.isArray(v?.soundFor) ? v.soundFor.join(' ') : v?.soundFor), words };
}
/** Is this item one the member asked to hear about? No symbols and no words chosen: every item. */
export const rings = (p, it) => p.sound && ((!p.soundFor.length && !p.words.length) || (it.symbols || []).some(s => p.soundFor.includes(s)) || p.words.some(w => String(it.title).toLowerCase().includes(w)));
/** An item belongs to a view when it has one of its symbols; no list means the whole market. */
export const inView = (it, symbols) => !symbols || (it.symbols || []).some(s => symbols.has(s));
