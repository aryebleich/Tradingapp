// MARGIN-02: how much room an account has before an intraday margin deficit (the FINRA rule 4210 standard that replaced
// the pattern-day-trader rule on 2026-06-04; brokers switch by 2027-10-20), what one order would do to it, and the
// lowest room seen today. The broker's own requirement is used when it reports one; otherwise it is estimated and says so.
import { leverageOf } from './riskpreview.js';

const r2 = x => (Number.isFinite(x) ? +x.toFixed(2) : null);
export const HOUSE = 0.3;
// Pure: the share of a position a broker commonly asks you to hold as your own money. Leveraged funds ask for their
// multiple of it; crypto and options can't be bought with borrowed money.
export const rateFor = symbol => (/\/|\d{6}[CP]\d{8}$/.test(symbol) ? 1 : Math.min(1, HOUSE * Math.max(1, Math.abs(leverageOf(symbol)))));

const levelOf = (room, equity) => (room < 0 ? 'over' : equity > 0 && room / equity < 0.15 ? 'tight' : equity > 0 && room / equity < 0.35 ? 'watch' : 'ok');
// Pure: the account now. a: { equity, cash, long, short, maintenance }.
export function room(a) {
  const loan = Math.max(0, -a.cash), left = a.equity - a.maintenance, net = a.long - a.short;
  // The fall of everything held at which equity meets the requirement: equity + net·d = maintenance·(1 + d).
  const d = net > a.maintenance && left > 0 ? left / (net - a.maintenance) : null;
  const risk = loan > 0 || a.short > 0; // without borrowing or a short position there can't be a deficit
  return { equity: r2(a.equity), required: r2(a.maintenance), room: r2(left), usedPct: a.equity > 0 ? Math.min(999, Math.max(0, Math.round(a.maintenance / a.equity * 100))) : 100, loan: r2(loan), short: r2(a.short), borrowed: risk,
    fallPct: risk && d != null && d < 1 ? r2(d * 100) : null, level: a.equity <= 0 || left < 0 ? 'over' : risk ? levelOf(left, a.equity) : 'ok' };
}
// Pure: the same account after buying or selling `value` of a symbol of which `held` (its value, negative when short) is held.
export function after(a, { side, value, held = 0, rate = HOUSE }) {
  const was = Math.abs(held), now = held + (side === 'buy' ? value : -value);
  const n = { equity: a.equity, cash: a.cash + (side === 'buy' ? -value : value), long: a.long - Math.max(0, held) + Math.max(0, now), short: a.short - Math.max(0, -held) + Math.max(0, -now),
    maintenance: Math.max(0, a.maintenance + (Math.abs(now) - was) * rate) };
  return room(n);
}
// Pure: the lowest room of the New York day so far.
export const lowest = (saved, day, left, at) => (saved?.day === day && saved.room <= left ? saved : { day, room: left, at });

export const RULES = [
  ['What it is', 'Your room is your equity minus what your broker requires you to keep for the positions you hold. Below zero, you have an intraday margin deficit.'],
  ['The whole day counts', 'A broker may look at the worst point of the day, not only at the close, so a position opened and closed before 4 PM can still cause a deficit.'],
  ['If it happens', 'Bring in money or close positions promptly. An account that keeps paying late, and misses the fifth business day, can be stopped from borrowing more or adding short positions for up to 90 days.'],
  ['Two brokers can differ', 'This standard replaced the pattern-day-trader rule on June 4, 2026, and brokers have until October 20, 2027 to switch. Ask yours which rule it uses today.'],
];
