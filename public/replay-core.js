// REPLAY-01: the practice account of the market replay. Pure math, used by public/pages/marketreplay.js and its test.
// A buy or a sell fills at the close of the bar on screen. Nothing is sent anywhere.
export const START_CASH = 10000;
export const fresh = () => ({ cash: START_CASH, qty: 0, avg: 0, trades: [] });
const r2 = v => Math.round(v * 100) / 100;
export function buy(s, price, share, i) {
  const usd = Math.min(s.cash, s.cash * share); if (!(price > 0) || usd < 1) return s;
  const qty = usd / price, all = s.qty + qty;
  return { cash: s.cash - usd, qty: all, avg: (s.avg * s.qty + usd) / all, trades: [...s.trades, { i, side: 'buy', price, qty }] };
}
export function sell(s, price, i) {
  if (!(s.qty > 0) || !(price > 0)) return s;
  return { cash: s.cash + s.qty * price, qty: 0, avg: 0, trades: [...s.trades, { i, side: 'sell', price, qty: s.qty, pnl: r2((price - s.avg) * s.qty) }] };
}
export const worth = (s, price) => s.cash + s.qty * price;
/** The result against buying at the first close shown and holding to the last. */
export function score(s, bars, from, i) {
  const px = bars[i].c, value = worth(s, px), first = bars[from].c;
  return { value: r2(value), pnl: r2(value - START_CASH), pct: r2((value / START_CASH - 1) * 100), hold: r2((px / first - 1) * 100), buys: s.trades.filter(t => t.side === 'buy').length };
}
