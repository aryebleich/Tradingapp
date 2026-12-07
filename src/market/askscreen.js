// AITOOLS-01, first tool (registry A-15, docs/research/ai-tools.md): ask the stock screener in plain words.
// "profitable tech companies under 20 times earnings with sales growing over 10%" becomes the screener's own
// filters (src/market/plainresearch.js CRITERIA), which the page puts into its form for the member to see and
// change before anything is shown. A rule parser works with no AI set up; with AI, the AI reads the sentence and
// its answer is checked against the same list, so it can only set filters that exist, with numbers.
import { CRITERIA } from './plainresearch.js';

const IDS = CRITERIA.map(c => c.id);
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const LT = '(?:under|below|less than|lower than|at most|no more than|max(?:imum)?|<=?|up to)';
const GT = '(?:over|above|more than|greater than|at least|min(?:imum)?|>=?|higher than)';

// Each filter: the words that name it, and how to read a bare number (size in $B, percents as numbers).
const WORDS = {
  marketCap: '(?:market (?:value|cap(?:itali[sz]ation)?)|company size|valued at|worth)',
  pe: '(?:p\\/?e(?: ratio)?|price[ -]to[ -]earnings|times earnings|earnings multiple)',
  pb: '(?:p\\/?b(?: ratio)?|price[ -]to[ -]book|times book)',
  ps: '(?:p\\/?s(?: ratio)?|price[ -]to[ -]sales|times sales)',
  netMargin: '(?:(?:net |profit )?margins?)',
  revenueGrowth: '(?:(?:sales|revenue)s? grow(?:th|ing|n)?|grow(?:th|ing)? (?:in |of )?(?:sales|revenue)s?)',
  epsGrowth: '(?:(?:earnings|profit|eps) grow(?:th|ing|n)?|grow(?:th|ing)? (?:in |of )?(?:earnings|profits?|eps))',
};
const NAME = Object.fromEntries(CRITERIA.map(c => [c.id, c.name]));

// Common words with a fixed meaning (each shown back in "understood as").
const WORDS_FIXED = [
  [/\b(?:mega[- ]?caps?|giants?|the biggest)\b/, { marketCap: [200, null] }, 'The giants: worth $200B or more'],
  [/\blarge[- ]?caps?\b|\blarge (?:companies|stocks)\b|\bbig (?:companies|stocks)\b/, { marketCap: [10, null] }, 'Large companies: worth $10B or more'],
  [/\bmid[- ]?caps?\b/, { marketCap: [2, 10] }, 'Mid-size companies: worth $2B to $10B'],
  [/\bsmall[- ]?caps?\b|\bsmall(?:er)? (?:companies|stocks)\b/, { marketCap: [null, 2] }, 'Small companies: worth under $2B'],
  [/\b(?:cheap|undervalued|inexpensive|bargains?)\b/, { pe: [0, 15] }, 'Cheap compared with profits: P/E 15 or lower'],
  [/\bvery profitable\b|\bhigh(?:ly)?[- ]margins?\b|\bhighly profitable\b/, { netMargin: [20, null] }, 'Very profitable: margin 20% or more'],
  [/\bprofitable\b|\bmaking money\b|\bwith profits?\b/, { netMargin: [0.01, null] }, 'Profitable: margin above 0%'],
  [/\bfast[- ]growing\b|\bhigh[- ]growth\b|\bgrowing fast\b/, { revenueGrowth: [15, null] }, 'Fast-growing: sales up 15% or more'],
  [/\bshrinking (?:sales|revenue)\b|\b(?:sales|revenue) (?:falling|declining|shrinking)\b/, { revenueGrowth: [null, 0] }, 'Sales falling'],
];

// Sector words → the screener's sector names (only those the screen offers are used).
const SECTOR_WORDS = [
  [/\btech(?:nology)?\b|\bsoftware\b|\bsemiconductors?\b|\bchips?\b/, 'Technology'],
  [/\bbanks?\b|\bfinancials?\b|\binsurers?\b|\binsurance\b/, 'Financials'],
  [/\bhealth ?care\b|\bpharma\w*\b|\bbiotech\w*\b|\bdrug ?makers?\b|\bmedical\b/, 'Health care'],
  [/\benergy\b|\boil\b|\bgas producers?\b/, 'Energy'],
  [/\butilit(?:y|ies)\b/, 'Utilities'],
  [/\breal estate\b|\breits?\b/, 'Real estate'],
  [/\bindustrials?\b|\bmanufactur\w*\b|\bairlines?\b|\bdefen[cs]e\b/, 'Industrials'],
  [/\bmaterials?\b|\bmining\b|\bminers?\b|\bchemicals?\b/, 'Materials'],
  [/\bconsumer staples\b|\bstaples\b|\bgroceries\b|\bfood\b|\bbeverages?\b/, 'Consumer staples'],
  [/\bconsumer discretionary\b|\bretail(?:ers)?\b|\bcar ?makers?\b|\bautos?\b|\brestaurants?\b/, 'Consumer discretionary'],
  [/\bcommunications?\b|\bmedia\b|\btelecoms?\b|\bsocial media\b|\bstreaming\b/, 'Communication'],
];

const fmt = (id, [lo, hi]) => {
  const c = CRITERIA.find(x => x.id === id), u = c.unit === '$B' ? v => `$${v}B` : c.unit === '%' ? v => `${v}%` : v => `${v}`;
  return `${NAME[id]}: ${lo != null && hi != null ? `${u(lo)} to ${u(hi)}` : lo != null ? `${u(lo)} or more` : `${u(hi)} or less`}`;
};
const num = s => { const v = +String(s).replace(/,/g, ''); return Number.isFinite(v) ? v : null; };
// "$500B", "1.5 trillion", "800 billion" → billions (market value only).
const bil = (s, unit) => { const v = num(s); if (v == null) return null; return /^t/i.test(unit || '') ? v * 1000 : /^m/i.test(unit || '') ? v / 1000 : v; };

// The rule parser: { filters: { id: [lo, hi] }, sector, understood: [text], empty }.
export function parseScreen(text, sectors = []) {
  const t = ` ${String(text || '').toLowerCase().replace(/\s+/g, ' ').replace(/[“”]/g, '"')} `;
  const filters = {}, understood = [];
  const set = (id, lo, hi) => { const [a, b] = filters[id] || [null, null]; filters[id] = [lo ?? a, hi ?? b]; };
  for (const id of IDS) {
    const W = WORDS[id], money = id === 'marketCap', V = money ? `\\$?${NUM}\\s*(t(?:rillion)?|b(?:illion|n)?|m(?:illion)?)?` : `\\$?${NUM}\\s*%?`;
    const rx = [
      [new RegExp(`${W}[^.;]{0,12}?between ${V} and ${V}`), m => (money ? [bil(m[1], m[2]), bil(m[3], m[4])] : [num(m[1]), num(m[2])])],
      [new RegExp(`${W}[^.;\\d]{0,12}?${LT}\\s*${V}`), m => [null, money ? bil(m[1], m[2]) : num(m[1])]],
      [new RegExp(`${W}[^.;\\d]{0,12}?${GT}\\s*${V}`), m => [money ? bil(m[1], m[2]) : num(m[1]), null]],
      [new RegExp(`${LT}\\s*${V}\\s*(?:x\\s*)?(?:in |of )?${W}`), m => [null, money ? bil(m[1], m[2]) : num(m[1])]],
      [new RegExp(`${GT}\\s*${V}\\s*(?:x\\s*)?(?:in |of )?${W}`), m => [money ? bil(m[1], m[2]) : num(m[1]), null]],
      // "sales growing 10%" / "worth $500B": a bare number after the words means "at least".
      [new RegExp(`${W}\\s*(?:of |by )?${V}`), m => [money ? bil(m[1], m[2]) : num(m[1]), null]],
    ];
    for (const [re, f] of rx) { const m = t.match(re); if (m) { const [lo, hi] = f(m); if (lo != null || hi != null) { set(id, lo, hi); break; } } }
  }
  for (const [id, b] of Object.entries(filters)) understood.push(fmt(id, b));
  // Fixed words only fill a filter the numbers (or an earlier, more specific word) did not set:
  // "very profitable" comes before "profitable", so the second never adds a meaning.
  for (const [re, f, label] of WORDS_FIXED) {
    if (!re.test(t) || Object.keys(f).some(id => filters[id])) continue;
    Object.assign(filters, f); understood.push(label);
  }
  let sector = null;
  for (const [re, s] of SECTOR_WORDS) if (re.test(t) && (!sectors.length || sectors.includes(s))) { sector = s; understood.push(`Sector: ${s}`); break; }
  return { filters, sector, understood, empty: !Object.keys(filters).length && !sector };
}

// The AI's answer, kept only where it names a real filter with numbers and a sector the screen offers.
export function cleanAnswer(a, sectors = []) {
  const filters = {}, understood = [];
  for (const f of Array.isArray(a?.filters) ? a.filters : []) {
    if (!IDS.includes(f?.id)) continue;
    const lo = Number.isFinite(+f.min) && f.min !== null && f.min !== '' ? +f.min : null, hi = Number.isFinite(+f.max) && f.max !== null && f.max !== '' ? +f.max : null;
    if (lo == null && hi == null) continue;
    filters[f.id] = [lo, hi]; understood.push(fmt(f.id, [lo, hi]));
  }
  const sector = sectors.includes(a?.sector) ? a.sector : null;
  if (sector) understood.push(`Sector: ${sector}`);
  return { filters, sector, understood, empty: !Object.keys(filters).length && !sector, unsupported: Array.isArray(a?.unsupported) ? a.unsupported.map(String).slice(0, 5) : [] };
}

export const SCHEMA = { type: 'object', additionalProperties: false, required: ['filters', 'sector', 'unsupported'], properties: {
  filters: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'min', 'max'], properties: { id: { type: 'string', enum: IDS }, min: { type: ['number', 'null'] }, max: { type: ['number', 'null'] } } } },
  sector: { type: ['string', 'null'] },
  unsupported: { type: 'array', items: { type: 'string' } } } };
export const SYSTEM = `Turn the member's request into stock-screen filters. Only these filters exist (units in brackets): ${CRITERIA.map(c => `${c.id} = ${c.name} [${c.unit}]`).join('; ')}. Use null for an open end. Market value is in billions of dollars; margins and growth are percents (10 means 10%). Put any part of the request these filters cannot express (dividends, price moves, news, analyst views) in "unsupported", in a few words each. Never add a filter the member did not ask for.`;
