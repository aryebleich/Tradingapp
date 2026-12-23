// Where a drawn trend line is at a moment (ALERT-04). The chart and the server use this same file, so the alert
// watches exactly the line the member sees. A chart has no gaps for nights, weekends and holidays, so for stocks the
// line moves by trading day (and by the part of the 9:30-4:00 session when it was drawn on an intraday chart).
// Crypto trades all the time: there the line moves by the clock.
import { nyParts, isTradingDay, addDays } from './market-calendar.js';

const DAY = 864e5, FIRST = '2000-01-01', isCrypto = s => String(s).includes('/');
// Trading days since 2000, up to and including a day; built once and extended when needed.
const ord = new Map([[FIRST, 0]]); let last = FIRST;
const ordinal = day => { if (day < FIRST) return 0; while (last < day) { const n = addDays(last, 1); ord.set(n, ord.get(last) + (isTradingDay(n) ? 1 : 0)); last = n; } return ord.get(day); };
const memo = new Map();
// A daily bar is stamped midnight, in New York or (some sources) in UTC; anything else is a moment inside a day.
function place(t) {
  const k = Math.floor(t / 60e3); let r = memo.get(k); if (r) return r;
  if (t % DAY === 0) r = { n: ordinal(new Date(t).toISOString().slice(0, 10)), part: 0, midnight: true };
  else { const { day, minutes } = nyParts(t), open = isTradingDay(day); r = { n: ordinal(day), part: open ? Math.min(1, Math.max(0, (minutes - 570) / 390)) : 1, midnight: minutes === 0 }; }
  if (memo.size > 20000) memo.clear(); memo.set(k, r); return r;
}
function positions(line, t, symbol) {
  if (isCrypto(symbol)) return [line.a.t, line.b.t, t];
  const a = place(line.a.t), b = place(line.b.t), x = place(t), daily = a.midnight && b.midnight, pos = p => p.n + (daily ? 0 : p.midnight ? 0 : p.part);
  return [pos(a), pos(b), pos(x)];
}
export function lineAt(line, t, symbol) {
  const [a, b, x] = positions(line, t, symbol); if (!(b > a)) return null;
  const v = line.a.p + (line.b.p - line.a.p) * (x - a) / (b - a); return v > 0 && Number.isFinite(v) ? v : null;
}
// A line fit for an alert, its points in time order, or an error in plain words.
export function cleanLine(raw, symbol, now = Date.now()) {
  const bad = m => Object.assign(new Error(m), { status: 400 }), pt = q => ({ t: Math.round(+q?.t), p: +q?.p }), pts = [pt(raw?.a), pt(raw?.b)].sort((x, y) => x.t - y.t);
  if (!pts.every(q => q.t >= Date.parse(FIRST) && q.t <= now + DAY && q.p > 0 && q.p < 1e7)) throw bad('That trend line can\'t be read. Draw it again.');
  const line = { a: pts[0], b: pts[1] }, [a, b] = positions(line, now, symbol);
  if (!(b - a >= (isCrypto(symbol) ? DAY : 1))) throw bad('Draw the line across at least two trading days, then set the alert.');
  if (lineAt(line, now, symbol) == null) throw bad('This line has already fallen below zero, so its price can\'t be watched.');
  return line;
}
export const sameLine = (x, y) => { const k = l => [l.a, l.b].sort((p, q) => p.t - q.t).map(q => `${Math.round(q.t)}:${(+q.p).toFixed(6)}`).join('|'); return k(x) === k(y); };
