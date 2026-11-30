// Leveraged ETFs on Market Overview (LETF-01): the widely traded US funds that aim for a multiple (2× or 3×, or
// the inverse) of an index's move for one day, grouped by type, each with its multiple and underlying index.
// They reset daily: over more than one day the result can differ a lot from the multiple times the index's move,
// and they can lose most of their value quickly. High risk, for experienced investors; never described as safe.
// Underlying indexes as the issuers (ProShares, Direxion) name them; the fund's prospectus is the authority.
export const GROUPS = ['Broad market', 'Technology', 'Semiconductors', 'Financials', 'Health care', 'Energy'];

// [symbol, name, leverage, underlying index, group]
export const LEVERAGED = [
  ['SSO', 'ProShares Ultra S&P 500', 2, 'S&P 500', 'Broad market'],
  ['UPRO', 'ProShares UltraPro S&P 500', 3, 'S&P 500', 'Broad market'],
  ['SPXU', 'ProShares UltraPro Short S&P 500', -3, 'S&P 500', 'Broad market'],
  ['QLD', 'ProShares Ultra QQQ', 2, 'Nasdaq-100', 'Broad market'],
  ['TQQQ', 'ProShares UltraPro QQQ', 3, 'Nasdaq-100', 'Broad market'],
  ['SQQQ', 'ProShares UltraPro Short QQQ', -3, 'Nasdaq-100', 'Broad market'],
  ['UDOW', 'ProShares UltraPro Dow30', 3, 'Dow Jones Industrial Average', 'Broad market'],
  ['SDOW', 'ProShares UltraPro Short Dow30', -3, 'Dow Jones Industrial Average', 'Broad market'],
  ['TNA', 'Direxion Daily Small Cap Bull 3X', 3, 'Russell 2000', 'Broad market'],
  ['TZA', 'Direxion Daily Small Cap Bear 3X', -3, 'Russell 2000', 'Broad market'],
  ['TECL', 'Direxion Daily Technology Bull 3X', 3, 'Technology Select Sector Index', 'Technology'],
  ['TECS', 'Direxion Daily Technology Bear 3X', -3, 'Technology Select Sector Index', 'Technology'],
  ['SOXL', 'Direxion Daily Semiconductor Bull 3X', 3, 'ICE Semiconductor Index', 'Semiconductors'],
  ['SOXS', 'Direxion Daily Semiconductor Bear 3X', -3, 'ICE Semiconductor Index', 'Semiconductors'],
  ['FAS', 'Direxion Daily Financial Bull 3X', 3, 'Financial Select Sector Index', 'Financials'],
  ['FAZ', 'Direxion Daily Financial Bear 3X', -3, 'Financial Select Sector Index', 'Financials'],
  ['CURE', 'Direxion Daily Healthcare Bull 3X', 3, 'Health Care Select Sector Index', 'Health care'],
  ['LABU', 'Direxion Daily S&P Biotech Bull 3X', 3, 'S&P Biotechnology Select Industry Index', 'Health care'],
  ['LABD', 'Direxion Daily S&P Biotech Bear 3X', -3, 'S&P Biotechnology Select Industry Index', 'Health care'],
  ['ERX', 'Direxion Daily Energy Bull 2X', 2, 'Energy Select Sector Index', 'Energy'],
  ['ERY', 'Direxion Daily Energy Bear 2X', -2, 'Energy Select Sector Index', 'Energy'],
];

export const RISK_NOTE = 'Leveraged and inverse ETFs are high-risk products for experienced investors. They aim for a multiple of an index\'s move for a single day and reset daily, so over longer periods their results can differ a lot from that multiple and they can lose most of their value quickly. Read the fund\'s prospectus before trading. Not advice.';

// One row per symbol (first listing wins), grouped in the order above, with the day's data merged in.
export function grouped(data = []) {
  const seen = new Set(), by = new Map(data.map(d => [d.symbol, d]));
  const groups = GROUPS.map(g => ({ name: g, funds: [] }));
  for (const [symbol, name, leverage, underlying, group] of LEVERAGED) {
    if (seen.has(symbol)) continue; seen.add(symbol);
    const d = by.get(symbol) || {};
    groups.find(x => x.name === group)?.funds.push({ symbol, name, leverage, underlying, price: d.price ?? null, changePct: d.changePct ?? null, source: d.source ?? null, freshness: d.freshness ?? null, at: d.at ?? null });
  }
  return groups.filter(g => g.funds.length);
}
export const symbols = () => [...new Set(LEVERAGED.map(x => x[0]))];
