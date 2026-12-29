// BROK-02: which brokers fit what a member asked for. Pure, no ranking by us: a broker is in or out by what it offers,
// what can be linked comes first, then the alphabet.
export const KINDS = { s: 'Stocks and ETFs', o: 'Options', c: 'Crypto', f: 'Mutual funds', i: 'Retirement account (IRA)' };
const OPEN = ['linked', 'again', 'ready', 'pro'];
export const canLink = f => OPEN.includes(f.state);
export function fit(firms, { want = [], use = 'see' } = {}) {
  const rows = firms.filter(f => want.every(k => f.offers.includes(k))).map(f => {
    const trades = f.can === 'trade' && canLink(f), ok = canLink(f) && (use === 'see' || trades);
    return { f, ok, why: [...want.map(k => KINDS[k]), ...(!canLink(f) ? [] : [trades ? 'You can trade in it from here' : 'You can see it here'])], but: !canLink(f) ? 'Linking is not open yet' : use === 'trade' && !trades ? 'View only here: trade in its own app' : '' };
  });
  return rows.sort((a, b) => b.ok - a.ok || canLink(b.f) - canLink(a.f) || a.f.name.localeCompare(b.f.name));
}
