// RISK-03: what an options order puts to work, for the member's own limits. One contract is 100 shares; an order of several
// legs counts as the most it can lose at expiry. Pure.
const OPT = /^([A-Z.]{1,6})\d{6}([CP])(\d{8})$/, HUNDRED = 100;
export const optionOf = s => { const m = OPT.exec(String(s || '').toUpperCase()); return m && { root: m[1], call: m[2] === 'C', strike: +m[3] / 1000 }; };
/** The symbols a blocked or allowed list is read against: the contract, and the stock it is on. */
export const namesOf = o => [...new Set([o?.symbol, ...(o?.legs || []).map(l => l.symbol)].filter(Boolean).flatMap(s => { const u = String(s).toUpperCase(), x = optionOf(u); return x ? [u, x.root] : [u]; }))];
/** Every leg closes something: it takes risk off, like a sale. */
export const closesOnly = o => !!o?.legs?.length && o.legs.every(l => /_to_close$/.test(l.position_intent || ''));
/** Dollars for an options order, or null when its price is not known (a market order). Not an option: undefined. */
export function optionWorth(o) {
  const qty = Math.abs(+o?.qty || 0), px = Number.isFinite(+o?.limitPrice) && +o.limitPrice !== 0 ? +o.limitPrice : null;
  if (!o?.legs?.length) { if (!optionOf(o?.symbol)) return undefined; return px == null ? null : qty * Math.abs(px) * HUNDRED; }
  const legs = o.legs.map(l => ({ ...optionOf(l.symbol), n: (l.side === 'sell' ? -1 : 1) * (+l.ratio_qty || 1) })); if (legs.some(l => !(l.strike > 0))) return null;
  const at = S => legs.reduce((a, l) => a + l.n * Math.max(0, l.call ? S - l.strike : l.strike - S), 0);
  const calls = legs.filter(l => l.call), slope = calls.reduce((a, l) => a + l.n, 0);
  // More calls sold than bought: no largest loss, so the stock the extra ones stand for counts.
  if (slope < 0) return qty * -slope * Math.max(...calls.filter(l => l.n < 0).map(l => l.strike)) * HUNDRED;
  const worst = Math.min(at(0), ...legs.map(l => at(l.strike))); if (px == null && worst >= 0) return null;
  return Math.max(0, (px || 0) - worst) * qty * HUNDRED;
}
