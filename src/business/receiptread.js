// QBO-01: reads a receipt photo on this server with Tesseract (free; nothing is sent anywhere). The words on a receipt are
// only ever data: four values are picked out of them by the patterns below, and nothing in them is run, followed or answered.
import { execFile } from 'node:child_process';
import { ruleCategory } from './engine.js';

const BIN = () => process.env.TESSERACT_BIN || 'tesseract';
/** Runs Tesseract on a photo in memory; the lines it saw, each with how sure it was (0 to 100). */
export function ocr(image, psm) {
  return new Promise((ok, no) => {
    const p = execFile(BIN(), ['stdin', 'stdout', '-l', 'eng', '--dpi', '200', '--psm', String(psm), 'tsv'], { timeout: 30000, killSignal: 'SIGKILL', maxBuffer: 4e6, env: { PATH: process.env.PATH, ...(process.env.TESSDATA_PREFIX ? { TESSDATA_PREFIX: process.env.TESSDATA_PREFIX } : {}), OMP_THREAD_LIMIT: '1' } }, (e, out) => (e ? no(Object.assign(new Error(e.code === 'ENOENT' ? 'Text reading is not installed on this server.' : 'The photo could not be read.'), { missing: e.code === 'ENOENT' })) : ok(linesOf(out))));
    p.stdin.on('error', () => {}); p.stdin.end(image);
  });
}
export function linesOf(tsv) {
  const by = new Map();
  for (const r of String(tsv).split('\n').slice(1)) {
    const c = r.split('\t'), w = c.slice(11).join(' ').trim(); if (c[0] !== '5' || !w || +c[10] < 0) continue;
    const k = c.slice(1, 5).join('.'), l = by.get(k) || { text: '', conf: 100, top: +c[7], words: 0 }; l.text += (l.text ? ' ' : '') + w; l.conf = Math.min(l.conf, w.length > 1 || /\d/.test(w) ? +c[10] : 100); l.words++; by.set(k, l);
  }
  return [...by.values()];
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], iso = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null; };
/** The first real date in a text, not in the future and not older than two years. */
export function dateIn(s, today) {
  const got = [];
  for (const m of s.matchAll(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g)) got.push(iso(m[1], +m[2], +m[3]));
  for (const m of s.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/g)) got.push(iso(m[3], +m[1], +m[2]) || iso(m[3], +m[2], +m[1]));
  for (const m of s.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/gi)) got.push(iso(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]));
  for (const m of s.matchAll(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d\d)\b/gi)) got.push(iso(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]));
  const old = new Date(Date.parse(today) - 730 * 864e5).toISOString().slice(0, 10); return got.find(d => d && d <= today && d >= old) || null;
}
const moneyIn = s => { const m = [...s.matchAll(/(\d{1,3}(?:,\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})(?!\d|[.,/-]\d)/g)].at(-1); return m ? +(m[1].replace(/,/g, '') + '.' + m[2]) : null; };
/** A name fit to show and send: plain letters and digits only, so words on a receipt can't turn into a link or a command. */
export const plainName = s => { const t = String(s || '').normalize('NFKD').replace(/[^\p{L}\p{N} &'.-]/gu, ' ').replace(/\.(?=\S)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim(); return t && t === t.toUpperCase() && /[A-Z]{4}/.test(t) ? t.toLowerCase().replace(/(^|[ &-])\p{L}/gu, c => c.toUpperCase()) : t; };
const KNOWN = ['Staples', 'Office Depot', 'Best Buy', 'Home Depot', 'Lowes', 'Walmart', 'Target', 'Costco', 'Amazon', 'Starbucks', 'Dunkin', 'FedEx', 'UPS', 'USPS', 'Uber', 'Lyft', 'Shell', 'Exxon', 'Walgreens', 'CVS', 'Apple', 'Microsoft', 'Google', 'Vonage', 'Verizon'];
const NOT_NAME = /receipt|invoice|welcome|thank|order|tel\b|phone|www|http|\.com|street|\bst\b|avenue|\bave\b|road|\brd\b|blvd|suite|cashier|register|customer|copy|\d{5}|\d{3}[-. )]+\d{3}/i;
/** Pure: vendor, date, total and tax from the lines. clear: the total was read well enough to propose it. */
export function parseReceipt(lines, today) {
  const amount = i => moneyIn(lines[i].text) ?? (lines[i + 1] && !/[a-z]{3}/i.test(lines[i + 1].text) ? moneyIn(lines[i + 1].text) : null), tot = [], sub = [], taxes = []; let paid = null;
  lines.forEach((l, i) => {
    const t = l.text, v = amount(i); if (v === null) return; const at = { v, conf: moneyIn(t) === null ? Math.min(l.conf, lines[i + 1].conf) : l.conf };
    if (/sub\s*-?\s*tota|net sales/i.test(t)) sub.push(at);
    else if (/\b(sales\s+)?tax\b|\b[hgp]st\b|\bvat\b/i.test(t) && !/tax\s*(id|no|#|exempt)|before|incl/i.test(t)) taxes.push(at);
    else if (/\btotal\b|amount\s+due|balance\s+due/i.test(t) && !/saving|saved|items|discount|points|qty|you\s+save/i.test(t)) tot.push({ ...at, best: /grand|due/i.test(t) });
    else if (/\b(visa|mastercard|amex|debit|credit card|amount paid)\b/i.test(t) && !/change/i.test(t)) paid ||= at;
  });
  const total = tot.sort((a, b) => b.v - a.v)[0] || paid, s = sub[0]?.v, gap = total && s ? Math.round((total.v - s) * 100) / 100 : null, all = lines.map(l => l.text).join('\n');
  // A tax that doesn't add up was misread: what lies between the subtotal and the total is used when it can be a tax.
  let tax = taxes.length ? Math.max(...taxes.map(x => x.v)) : 0; if (tax && gap !== null && Math.abs(gap - tax) > 0.01) tax = gap > 0 && gap <= s * 0.13 ? gap : gap > 0 && tax <= s * 0.13 ? tax : 0;
  const known = KNOWN.find(k => new RegExp(`\\b${k.replace(' ', '\\s*')}\\b`, 'i').test(lines.slice(0, 8).map(l => l.text).join('\n')));
  const vendor = known || plainName(lines.slice(0, 7).find(l => l.conf >= 45 && !NOT_NAME.test(l.text) && moneyIn(l.text) === null && !dateIn(l.text, today) && (l.text.match(/[a-z]/gi) || []).length >= 3 && (l.text.match(/[a-z]/gi) || []).length / l.text.replace(/\s/g, '').length > 0.6)?.text);
  const clear = !!total && total.v > 0 && total.conf >= 50 && !(s && total.v < s - 0.01 && !/discount|coupon/i.test(all));
  return { vendor: vendor || '', date: dateIn(all, today), total: clear ? total.v : null, tax: clear && tax < total.v ? tax : 0, category: ruleCategory(vendor || '', -1) || '6990', clear };
}
/** The best of up to three ways to look at the page. Never throws for a bad photo: clear is false then. */
export async function readReceiptPhoto(image, today) {
  let best = null;
  for (const psm of [4, 6, 1]) {
    let lines; try { lines = await ocr(image, psm); } catch (e) { if (e.missing) throw e; continue; }
    const r = parseReceipt(lines, today), [a, b] = best && (best.clear || !r.clear) ? [best, r] : [r, best || r]; best = { ...a, vendor: a.vendor || b.vendor, date: a.date || b.date }; if (best.clear && best.vendor) break;
  }
  return best ? { ...best, category: ruleCategory(best.vendor, -1) || '6990' } : { vendor: '', date: null, total: null, tax: 0, category: '6990', clear: false };
}
