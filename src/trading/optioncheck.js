// Checks before an options order (EARNW-01): does an earnings report fall before the contract expires, how big a
// move the options are priced for against the past moves, how many days are left, and what a day of time decay is
// worth in dollars. Every place that sends an options order shows this in its review (public/option-check.js).
// When something can't be checked it says so; it never stops an order.
import * as D from '../alpaca/data.js';
import { dteOf, enrich } from './optionsdesk.js';
import { earningsReactions, earningsFacts, ohlcv } from '../market/stock.js';

const r1 = x => Math.round(x * 10) / 10, DAY = 864e5;
const PER_SD = Math.sqrt(2 / Math.PI); // average size of a move, from one standard deviation

// A report before the closing bell on expiration day, or on any day before it, comes before the contract ends.
export const beforeExpiry = (e, expiration) => !!e?.date && (e.date < expiration || (e.date === expiration && e.when !== 'after the close'));

// The move (in %) the options are priced for on the report. byExp: [{ expiration, days, iv }] at the money, iv as a
// fraction. Volatility that the first expiration after the report has on top of the one before it is the report's.
export function impliedMove(byExp, e) {
  const L = byExp.filter(x => x.iv > 0 && x.days >= 1).sort((a, b) => a.days - b.days), i = L.findIndex(x => beforeExpiry(e, x.expiration)); if (i < 0) return null;
  const a = L[i], b = L[i - 1];
  if (b) { const v = a.days / 365 * (a.iv ** 2 - b.iv ** 2); return v > 0 ? { pct: r1(Math.sqrt(v) * PER_SD * 100), kind: 'report' } : null; }
  // Nothing expires before the report: the whole move to an expiration within a week of it is the closest there is.
  return (Date.parse(a.expiration) - Date.parse(e.date)) / DAY <= 7 ? { pct: r1(a.iv * Math.sqrt(a.days / 365) * PER_SD * 100), kind: 'expiry' } : null;
}
export function usualMove(reports) {
  const m = (reports || []).map(r => r.move).filter(x => Number.isFinite(x)).slice(-8).map(Math.abs);
  return m.length < 3 ? null : { pct: r1(m.reduce((a, x) => a + x, 0) / m.length), max: r1(Math.max(...m)), n: m.length };
}

const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const usd = v => '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// legs: [{ side, qty, expiration, days, decayPerDay (dollars a day, one contract; null = unknown) }]
export function buildCheck({ symbol, legs, earnings, implied = null, usual = null }) {
  const out = [], last = legs.reduce((m, l) => (l.expiration > m ? l.expiration : m), ''), near = legs.reduce((m, l) => (l.days < m.days ? l : m), legs[0]);
  const sold = legs.some(l => l.side === 'sell'), bought = legs.some(l => l.side === 'buy'), left = Math.max(0, Math.round(near.days));
  const known = legs.every(l => l.decayPerDay != null), decay = known ? r1(legs.reduce((a, l) => a + (l.side === 'sell' ? 1 : -1) * l.decayPerDay * l.qty, 0) * 10) / 10 : null;
  const hit = beforeExpiry(earnings, last);
  if (hit) {
    let text = `${symbol} ${earnings.estimated ? 'is expected to report around' : 'reports'} ${day(earnings.date)}${earnings.when ? ', ' + earnings.when : ''}, before this expires. The price can jump past your stop or strike overnight.`;
    if (bought) text += ' After a report the premium often shrinks, so a bought option can lose value even when the price moves your way.';
    if (sold) text += ' A big jump can cost a sold option far more than its premium.';
    if (earnings.estimated) text += ' The date is our estimate from past reports; check it with the company.';
    if (implied) text += implied.kind === 'report' ? ` Options are priced for a move of about ${implied.pct}% on the report.` : ` Options are priced for a move of about ${implied.pct}% until the first expiration after it.`;
    if (usual) text += ` Its last ${usual.n} reports moved the price ${usual.pct}% on average, ${usual.max}% at most.`;
    out.push({ id: 'earnings', level: 'warn', title: 'Earnings before expiration', text });
  } else if (earnings?.unknown) out.push({ id: 'earnings', level: 'info', title: 'Earnings date not found', text: `We could not find a report date for ${symbol}. Funds don't report earnings; for a company, check its next date yourself.` });
  if (near.days <= 7) out.push({ id: 'days', level: 'warn', title: left === 0 ? 'Expires today' : `Expires in ${left} day${left === 1 ? '' : 's'}`,
    text: (bought ? 'Time value drains fastest in the last week, and a bought option that ends out of the money is worth nothing.' : '') + (sold ? `${bought ? ' ' : ''}A sold option can be assigned at any time, and small price moves change its value a lot this close to the end.` : '') });
  return { symbol, warnings: out, earnings: earnings?.date ? { ...earnings, beforeExpiry: hit } : null, implied: hit ? implied : null, usual: hit ? usual : null, daysLeft: left, decayPerDay: decay,
    decayText: decay == null ? null : `${decay < 0 ? 'Costs you' : 'Earns you'} about ${usd(decay)} a day, if nothing else changes` };
}

const memo = new Map(); // chains for 60 seconds: the review opens right after the page read the same one
async function chainOf(u, expiration) {
  const k = `${u}|${expiration || ''}`, e = memo.get(k); if (e && Date.now() - e.at < 60e3) return e.p;
  if (memo.size > 200) memo.clear();
  const p = D.optionChain(u, expiration ? { expiration } : {}); memo.set(k, { at: Date.now(), p }); p.catch(() => memo.delete(k)); return p;
}
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('slow')), ms); })]).finally(() => clearTimeout(t)); };

export async function precheck(userId, legs) {
  const parsed = legs.map(l => ({ ...l, ...D.parseOcc(l.symbol) })), u = parsed[0].root, exps = [...new Set(parsed.map(l => l.expiration))];
  const [snap, facts, ...chains] = await Promise.all([
    within(D.snapshots([u]), 6000).then(s => s[u]?.price || null).catch(() => null),
    within(earningsFacts(u), 6000).catch(() => null),
    ...exps.map(e => within(chainOf(u, e), 6000).catch(() => null)),
  ]);
  const by = Object.fromEntries(chains.flatMap(c => c?.contracts || []).map(c => [c.symbol, c]));
  const rows = parsed.map(l => ({ side: l.side, qty: l.qty, expiration: l.expiration, days: dteOf(l.expiration), decayPerDay: by[l.symbol] && snap ? enrich(by[l.symbol], snap).decayPerDay : null }));
  const earnings = facts?.next || { unknown: true };
  let implied = null, usual = null;
  if (beforeExpiry(earnings, exps.sort().at(-1))) {
    const [all, px] = await Promise.all([within(chainOf(u), 6000).catch(() => null), within(ohlcv(u, userId), 6000).catch(() => null)]);
    // Simulated prices would invent a history, so they are not used.
    if (px?.bars?.length && px.source !== 'synthetic') usual = usualMove(earningsReactions(facts.reports, px.bars.map(b => b.c), px.bars.map(b => b.t)));
    if (all && snap) implied = impliedMove(all.expirations.map(expiration => {
      const L = all.contracts.filter(c => c.expiration === expiration && c.iv > 0), k = L.reduce((m, c) => (Math.abs(c.strike - snap) < Math.abs(m - snap) ? c.strike : m), Infinity), at = L.filter(c => c.strike === k);
      return { expiration, days: dteOf(expiration), iv: at.length && Math.abs(k / snap - 1) < 0.1 ? at.reduce((a, c) => a + c.iv, 0) / at.length : null };
    }), earnings);
  }
  return buildCheck({ symbol: u, legs: rows, earnings, implied, usual });
}
