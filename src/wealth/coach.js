// AITOOLS-02 (registry A-12, docs/research/ai-tools.md rank 2): the journal coach on #/insights → Coach.
// A weekly read of the member's own closed trades, from the numbers alone: this week against last week,
// bigger size after a loss, trading again soon after a loss, trades opened outside regular hours, and
// results by setup (the journal tag, else the strategy that opened it) and by mood. The habits that
// src/core/extras.js already finds (losers held longer, big losses, overtrading, buying back higher) are
// added as they are. Each finding says how many trades it rests on; none predicts the market.
import { nyTime, isCryptoSymbol } from '../core/time.js';

const sum = a => a.reduce((x, y) => x + y, 0);
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const usd = v => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const rate = a => (a.length ? Math.round(a.filter(t => t.pnl > 0).length / a.length * 100) : null);
export const MIN = 3; // fewer trades than this say nothing

// Monday 00:00 New York of the week holding `t`, as a day string (weeks are counted in New York time).
const weekOf = t => { const n = nyTime(t), d = new Date(`${n.day}T12:00:00Z`), dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); return d.toISOString().slice(0, 10); };

export function weekSummary(trips, t = Date.now()) {
  const wk = weekOf(t), prev = new Date(`${wk}T12:00:00Z`); prev.setUTCDate(prev.getUTCDate() - 7);
  const pk = prev.toISOString().slice(0, 10), one = list => ({ trades: list.length, pnl: +sum(list.map(x => x.pnl)).toFixed(2), wins: list.filter(x => x.pnl > 0).length, losses: list.filter(x => x.pnl < 0).length });
  return { week: wk, thisWeek: one(trips.filter(x => weekOf(x.closedAt) === wk)), lastWeek: one(trips.filter(x => weekOf(x.closedAt) === pk)) };
}

// trips: roundTrips() from src/wealth/insights.js, each with optional tags and mood from the journal.
export function coachFindings(trips, habitList = []) {
  const out = [], byOpen = [...trips].sort((a, b) => a.openedAt - b.openedAt), size = x => x.qty * x.entry;
  // 1. Size after a loss: trades opened within two days after a losing trade closed, against the usual size.
  const after = byOpen.filter(x => byOpen.some(l => l.pnl < 0 && l.closedAt <= x.openedAt && x.openedAt - l.closedAt <= 2 * 864e5 && l !== x));
  const usual = med(byOpen.map(size));
  if (after.length >= MIN && usual > 0) {
    const ratio = med(after.map(size)) / usual;
    if (ratio >= 1.3) out.push({ key: 'sizeAfterLoss', tone: 'warn', n: after.length, text: `After a losing trade your next trades are about ${ratio.toFixed(1)}× your usual size (${after.length} trades). Bigger bets to win it back make a bad week worse; a fixed size per trade keeps one loss from leading to a bigger one.` });
  }
  // 2. Trading again soon after a loss: opened within an hour of a losing trade closing.
  const soon = byOpen.filter(x => byOpen.some(l => l !== x && l.pnl < 0 && l.closedAt <= x.openedAt && x.openedAt - l.closedAt <= 3600e3));
  if (soon.length >= MIN) {
    const a = rate(soon), all = rate(trips);
    out.push(a < all - 10
      ? { key: 'revenge', tone: 'warn', n: soon.length, text: `${soon.length} trades were opened within an hour of a loss, and only ${a}% of them gained (against ${all}% overall). A pause after a loss may help.` }
      : { key: 'revenge', tone: 'info', n: soon.length, text: `${soon.length} trades were opened within an hour of a loss; they did about as well as the rest (${a}% gained, ${all}% overall).` });
  }
  // 3. Opened outside regular hours (stocks only; crypto trades all the time).
  const stock = trips.filter(x => !isCryptoSymbol(x.symbol)), outside = stock.filter(x => { const m = nyTime(x.openedAt).minutes; return m < 570 || m >= 960; });
  if (outside.length >= MIN) {
    const p = sum(outside.map(x => x.pnl)), inside = stock.filter(x => !outside.includes(x));
    out.push({ key: 'offHours', tone: p < 0 ? 'warn' : 'info', n: outside.length, text: `${outside.length} stock trades were opened before 9:30 or after 4 PM New York time, for ${usd(p)} in total (${rate(outside)}% gained, against ${rate(inside) ?? '-'}% in regular hours). Prices outside the session move on thin trading with wider spreads.` });
  }
  // 4. By setup: the first journal tag, else the strategy that opened the trade.
  const setupOf = x => (String(x.tags || '').split(',')[0].trim() || String(x.source || 'manual').split(':')[0]);
  const groups = Object.entries(trips.reduce((m, x) => ((m[setupOf(x)] ||= []).push(x), m), {})).filter(([, l]) => l.length >= MIN)
    .map(([k, l]) => ({ setup: k, trades: l.length, pnl: +sum(l.map(x => x.pnl)).toFixed(2), winRate: rate(l) })).sort((a, b) => b.pnl - a.pnl);
  if (groups.length >= 2) {
    const best = groups[0], worst = groups.at(-1);
    if (best.pnl > 0) out.push({ key: 'bestSetup', tone: 'good', n: best.trades, text: `Your best setup so far is "${best.setup}": ${usd(best.pnl)} over ${best.trades} trades, ${best.winRate}% gained.` });
    if (worst.pnl < 0) out.push({ key: 'worstSetup', tone: 'warn', n: worst.trades, text: `"${worst.setup}" has lost ${usd(-worst.pnl)} over ${worst.trades} trades (${worst.winRate}% gained). Worth a look before the next one.` });
  }
  // 5. By mood (from the journal), the worst one with enough trades.
  const moods = Object.entries(trips.filter(x => x.mood).reduce((m, x) => ((m[x.mood] ||= []).push(x), m), {})).filter(([, l]) => l.length >= MIN)
    .map(([k, l]) => ({ mood: k, trades: l.length, pnl: sum(l.map(x => x.pnl)) })).sort((a, b) => a.pnl - b.pnl);
  if (moods[0]?.pnl < 0) out.push({ key: 'mood', tone: 'warn', n: moods[0].trades, text: `Trades you noted as "${moods[0].mood}" lost ${usd(-moods[0].pnl)} over ${moods[0].trades} trades.` });
  // 6. The habits the behaviour coach already finds, as they are.
  for (const h of habitList) out.push({ key: h.key, tone: 'warn', n: null, text: h.text });
  return groups.length ? { findings: out, setups: groups } : { findings: out, setups: [] };
}

export const COACH_NOTE = 'From your own closed trades only, before costs and taxes. A pattern over a few trades can be chance. This is a look back at your habits, not advice on what to trade.';
