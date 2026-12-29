// U-06: a brokerage's order refusal in plain words. Alpaca answers in short technical English ("insufficient
// buying power") and sends the numbers next to it; the member reads what to change instead. A message that
// is not known here is passed on exactly as the broker wrote it.
const usd = x => '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 });
const n = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

// "You need $312 more buying power." Rounded up to the dollar, so the amount named is always enough.
export function shortBy(need, have) {
  const more = need - have; if (!(more > 0.005)) return null;
  return `You need ${usd(Math.ceil(more - 1e-9))} more buying power. This order costs about ${usd(+need.toFixed(2))} and the account has ${usd(+Math.max(0, have).toFixed(2))}.`;
}

export function plainOrderError(message, body = {}) {
  const m = String(message || ''), b = body && typeof body === 'object' ? body : {};
  if (/insufficient (day.?trading )?buying power|insufficient balance|insufficient funds/i.test(m)) {
    const need = n(b.cost_basis), have = n(b.buying_power) ?? n(b.daytrading_buying_power);
    return (need !== null && have !== null && shortBy(need, have)) || 'Not enough buying power for this order. Lower the amount, or free some cash first.';
  }
  if (/insufficient qty/i.test(m)) {
    const free = n(b.available) ?? n(m.match(/available: ?([\d.]+)/)?.[1]), held = n(b.held_for_orders);
    return `${free ? `Only ${free} can be sold right now.` : 'Nothing can be sold right now.'}${held ? ` ${held} are held for open orders: cancel those first to free them.` : ''}`;
  }
  if (/wash trade/i.test(m)) return 'You already have an open order on the other side of this stock. Cancel it first, or use a bracket order.';
  if (/not fractionable/i.test(m)) return 'This stock can only be bought in whole shares. Enter a number of shares instead of dollars.';
  if (/not tradable|not active/i.test(m)) return 'Your broker does not trade this symbol right now.';
  if (/cannot be sold short|not shortable|not allowed to short/i.test(m)) return 'This stock can\'t be sold short in this account right now.';
  if (/pattern day trad/i.test(m)) return 'Your broker stopped this order because of its day-trading rules for this account. Its app shows what the account needs.';
  if (/fractional orders must be day|fractional.*(day|market) orders/i.test(m)) return 'Orders for part of a share are good for today only. Choose "Day", or enter whole shares.';
  if (/extended hours order must be/i.test(m)) return 'Outside regular hours only limit orders that are good for today work. Choose Limit and Day.';
  return m;
}
