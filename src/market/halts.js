// Trading halts (X-07): the exchanges' own list, published by Nasdaq for every US market. Read only when an automated
// order is about to go out or a ticket asks, at most once a minute, and never waited for longer than two seconds.
// When the list can't be read nothing is held back: `known` says so.
import { nyAt } from '../core/time.js';
import { stockSession } from '../core/time.js';
const URL_ = () => process.env.HALTS_URL || 'https://www.nasdaqtrader.com/rss.aspx?feed=tradehalts';
// The codes members meet most. Others show the code itself.
const WHY = { LUDP: 'price moved too fast', LUDS: 'price moved too fast', M: 'price moved too fast', T1: 'news is coming', T2: 'news was released', T5: 'price moved too fast', T6: 'unusual activity', T8: 'fund halt', T12: 'the exchange asked for information', H4: 'listing rules', H9: 'late filings', H10: 'SEC suspension', H11: 'regulatory concern', D: 'being delisted', MWC1: 'whole-market halt', MWC2: 'whole-market halt', MWC3: 'whole-market halt', IPO1: 'new listing, not trading yet' };
const tag = (x, n) => (new RegExp(`<ndaq:${n}>([^<]*)</ndaq:${n}>`).exec(x)?.[1] || '').trim();
const when = (d, t) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d), h = /^(\d{2}):(\d{2})/.exec(t); return m && h ? nyAt(`${m[3]}-${m[1]}-${m[2]}`, +h[1] * 60 + +h[2]) : null; };
export function parseHalts(xml, t = Date.now()) {
  const out = new Map();
  for (const x of String(xml || '').split('<item>').slice(1)) {
    const symbol = tag(x, 'IssueSymbol').toUpperCase(), from = when(tag(x, 'HaltDate'), tag(x, 'HaltTime')); if (!symbol || !from || from > t) continue;
    const until = when(tag(x, 'ResumptionDate') || tag(x, 'HaltDate'), tag(x, 'ResumptionTradeTime')), code = tag(x, 'ReasonCode');
    if (until && until <= t) continue;
    out.set(symbol, { symbol, from, until, code, reason: WHY[code] || (code ? `code ${code}` : '') });
  }
  return out;
}
const mem = { at: 0, map: new Map(), known: false, p: null };
async function refresh(fetchImpl) {
  try {
    const r = await fetchImpl(URL_(), { signal: AbortSignal.timeout(2000), headers: { Accept: 'application/rss+xml, text/xml' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text(); if (!/<rss|<channel/i.test(xml)) throw new Error('not a feed');
    mem.map = parseHalts(xml); mem.known = true;
  } catch { if (Date.now() - mem.at > 5 * 60e3) mem.known = false; } // the last list counts for five minutes
  mem.at = Date.now();
}
// { halted: null | { from, until, code, reason }, known }
export async function haltOf(symbol, { fetchImpl = fetch, t = Date.now() } = {}) {
  const s = String(symbol || '').toUpperCase(); if (!/^[A-Z][A-Z.\-]{0,9}$/.test(s) || !stockSession(t)) return { halted: null, known: false };
  if (Date.now() - mem.at > 60e3) await (mem.p ||= refresh(fetchImpl).finally(() => { mem.p = null; }));
  const h = mem.known ? mem.map.get(s) : null; return { halted: h && !(h.until && h.until <= t) ? h : null, known: mem.known };
}
export function resetHalts() { mem.at = 0; mem.map = new Map(); mem.known = false; }
