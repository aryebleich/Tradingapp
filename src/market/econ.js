// The economic calendar (PRO-10, M-03): when the big reports and rate decisions come, what the last one said and what this one
// said. The dates come from the agencies' own calendars, read once a day (BLS calendar file, BEA release file, and FRED's release
// calendar when FRED_API_KEY is set); a list kept here stands in when those can't be read, and each row says which it was. Figures
// come from FRED. Forecasts have no free source: they show only when the licensed news switch is on and Finnhub's plan has them.
import { RELEASES, momentOf, refOf, refLabel, valuesOf } from '../../public/events-core.js';
import { FOMC } from '../trading/pausedays.js';
import { isTradingDay, addDays, holidayName } from './market-calendar.js';
import { dbCached } from '../core/memo.js';
import { legalGate } from '../core/legal-gates.js';

// Checked 2026-12-29 against the agencies' published 2027 schedules. A month that could not be confirmed is left out.
export const LISTED = {
  jobs: ['2027-01-08', '2027-02-05', '2027-03-05', '2027-04-02', '2027-05-07', '2027-06-04', '2027-07-02', '2027-08-06', '2027-09-03', '2027-10-08', '2027-11-05', '2027-12-03'],
  cpi: ['2027-01-13', '2027-02-11', '2027-03-10', '2027-04-13', '2027-05-12', '2027-06-10', '2027-07-14', '2027-08-11', '2027-09-14', '2027-11-10', '2027-12-10'],
  ppi: ['2027-02-12', '2027-03-12', '2027-07-15', '2027-08-10', '2027-09-10', '2027-12-15'],
  gdp: ['2027-02-25', '2027-04-29', '2027-09-30', '2027-10-28', '2027-11-24'], pce: ['2027-02-25'],
  ecb: ['2027-02-04', '2027-03-18', '2027-04-29', '2027-06-10', '2027-07-22', '2027-09-09', '2027-10-28', '2027-12-16'],
  boe: ['2027-02-04', '2027-03-18', '2027-04-29', '2027-06-17', '2027-07-29', '2027-09-16', '2027-11-04', '2027-12-16'],
  boj: ['2027-01-22', '2027-03-18', '2027-04-28', '2027-06-11', '2027-07-22', '2027-09-22', '2027-10-29', '2027-12-17'],
};
const off = () => process.env.FREE_DATA === 'off';
const read = async (url, type = 'text') => { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Brightolio' }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('calendar answered ' + r.status); return r[type](); };
const DAY = /^20\d\d-\d\d-\d\d$/;

// ---------- the agencies' calendars ----------
const BLS = [['jobs', /^employment situation(?! of)/i], ['cpi', /^consumer price index/i], ['ppi', /^producer price index/i], ['jolts', /^job openings and labor turnover/i]];
/** The BLS calendar file (iCalendar): { jobs: [day…], … }. */
export function parseIcs(txt) {
  const out = {};
  for (const e of String(txt).replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)) {
    const name = /^SUMMARY[^:\r\n]*:(.*)$/m.exec(e)?.[1]?.trim() || '', d = /^DTSTART[^:\r\n]*:(\d{4})(\d\d)(\d\d)/m.exec(e), id = BLS.find(([, re]) => re.test(name))?.[0];
    if (id && d) (out[id] ||= []).push(`${d[1]}-${d[2]}-${d[3]}`);
  }
  return out;
}
/** The BEA release file: dates filed under each release's name, however deep. */
export function parseBea(doc) {
  const out = {}, walk = (v, name) => {
    if (typeof v === 'string') { const m = /^(20\d\d-\d\d-\d\d)/.exec(v), id = /^gross domestic product$|^gdp$/i.test(name) ? 'gdp' : /^personal income and outlays$/i.test(name) ? 'pce' : null; if (m && id) (out[id] ||= []).push(m[1]); }
    else if (Array.isArray(v)) v.forEach(x => walk(x, name)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, /release_?dates?|^dates?$|^\d+$/i.test(k) ? name : k);
  };
  walk(doc, ''); return out;
}
const FRED_RELEASES = { cpi: 10, jobs: 50, gdp: 53, pce: 54, ppi: 46, retail: 9, jolts: 192 };
async function fredDates(t) {
  const key = process.env.FRED_API_KEY; if (!key) return {}; const base = (process.env.FRED_API_URL || 'https://api.stlouisfed.org').replace(/\/$/, ''), out = {};
  for (const [id, n] of Object.entries(FRED_RELEASES)) { const d = await read(`${base}/fred/release/dates?release_id=${n}&file_type=json&include_release_dates_with_no_data=true&sort_order=desc&limit=40&api_key=${encodeURIComponent(key)}`, 'json').catch(() => null); const l = (d?.release_dates || []).map(x => x.date).filter(x => DAY.test(x) && x > new Date(t - 120 * 864e5).toISOString().slice(0, 10)); if (l.length) out[id] = l; }
  return out;
}
/** Official dates by release; a source that can't be read is simply missing. */
export const officialDates = (t = Date.now()) => dbCached('econ:dates', 864e5, async () => {
  if (off() && !process.env.BLS_ICS_URL) return {};
  const [ics, bea, fred] = await Promise.all([read(process.env.BLS_ICS_URL || 'https://www.bls.gov/schedule/news_release/bls.ics').then(parseIcs).catch(() => ({})), read(process.env.BEA_DATES_URL || 'https://apps.bea.gov/API/signup/release_dates.json', 'json').then(parseBea).catch(() => ({})), fredDates(t).catch(() => ({}))]);
  const out = {}; for (const src of [fred, bea, ics]) for (const [k, l] of Object.entries(src)) if (l.length) out[k] = [...new Set(l)].sort();
  if (!Object.keys(out).length) throw new Error('No official calendar could be read'); return out;
}).catch(() => ({}));

/** Every release day between two days: { id, day, official }. The official list replaces ours for the months it covers. */
export function daysOf(from, to, official = {}) {
  const out = [], put = (id, day, of) => { if (day >= from && day <= to) out.push({ id, day, official: of }); };
  for (const id of new Set([...Object.keys(LISTED), ...Object.keys(official)])) {
    const o = official[id] || [], months = new Set(o.map(d => d.slice(0, 7))); o.forEach(d => put(id, d, true)); (LISTED[id] || []).filter(d => !months.has(d.slice(0, 7))).forEach(d => put(id, d, false));
  }
  FOMC.forEach(d => put('fomc', d, true));
  // Jobless claims come every Thursday, a day earlier when Thursday is a holiday.
  for (let d = from; d <= addDays(to, 1); d = addDays(d, 1)) if (new Date(d + 'T12:00:00Z').getUTCDay() === 4) put('claims', holidayName(d) ? addDays(d, -1) : d, false);
  return out;
}

// ---------- the figures ----------
const GROUPS = [['PAYEMS', 'UNRATE', 'CPIAUCSL', 'CPILFESL', 'PCEPI', 'PCEPILFE', 'PPIFIS', 'RSAFS', 'JTSJOL'], ['A191RL1Q225SBEA'], ['ICSA'], ['DFEDTARU', 'ECBDFR']];
const series = () => dbCached('econ:series', 30 * 60e3, async () => {
  const { fred } = await import('./rates.js'), l = await Promise.all(GROUPS.map(g => fred(g, 3).catch(() => null))), out = Object.assign({}, ...l.filter(Boolean));
  if (!Object.keys(out).length) throw new Error('FRED is not reachable'); for (const k of ['DFEDTARU', 'ECBDFR']) if (out[k]) out[k] = out[k].slice(-500); return out;
}).catch(() => null);

// Finnhub's economic calendar carries forecasts on a paid plan only.
const FH = { jobs: /non.?farm payrolls/i, cpi: /^(cpi|inflation rate) y/i, pce: /^pce price index y/i, gdp: /^gdp growth rate/i, ppi: /^ppi m/i, retail: /^retail sales m/i, jolts: /jolts/i, claims: /^initial jobless/i, fomc: /interest rate decision/i };
async function forecasts(from, to) {
  if (!legalGate('licensedNews') || !process.env.FINNHUB_API_KEY) return {};
  return dbCached(`econ:fc:${from}:${to}`, 6 * 3600e3, async () => {
    const d = await (await import('./events.js')).economic(from, to), out = {};
    for (const e of d) { const id = e.country === 'US' && Object.keys(FH).find(k => FH[k].test(e.event || '')); if (id && e.estimate != null) out[`${id}|${String(e.time).slice(0, 10)}`] = { value: +e.estimate, unit: e.unit || '' }; }
    return out;
  }).catch(() => ({}));
}

export async function economicCalendar(from, to, t = Date.now()) {
  const [dates, s, fc] = await Promise.all([officialDates(t), off() && !process.env.FRED_URL ? null : series(), forecasts(from, to)]);
  const events = daysOf(from, to, dates).map(({ id, day, official }) => {
    const r = RELEASES[id], at = momentOf(day, r.time, r.tz), past = at <= t, ref = refOf(id, day);
    return { id, day, at, timed: !!r.time, c: r.c, imp: r.imp, name: r.name, by: r.by, about: r.about, ref: refLabel(id, ref), past, official, figures: valuesOf(id, day, s, past), forecast: fc[`${id}|${day}`] || null };
  }).sort((a, b) => a.at - b.at || b.imp - a.imp);
  return { from, to, events, hasFigures: !!s, hasForecasts: Object.keys(fc).length > 0, official: Object.keys(dates).length > 0, days: Array.from({ length: Math.min(62, Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1) }, (_, i) => addDays(from, i)).filter(d => !isTradingDay(d) && holidayName(d)).map(d => ({ day: d, name: holidayName(d) })), at: t };
}
