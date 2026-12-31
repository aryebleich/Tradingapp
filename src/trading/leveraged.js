// Leveraged ETFs on Market Overview (LETF-01): the widely traded US funds that aim for a multiple (2× or 3×, or
// the inverse) of an index's move for one day, grouped by type, each with its multiple and underlying index.
// They reset daily: over more than one day the result can differ a lot from the multiple times the index's move,
// and they can lose most of their value quickly. High risk, for experienced investors; never described as safe.
// Underlying indexes as the issuers (ProShares, Direxion) name them; the fund's prospectus is the authority.
export const GROUPS = ['Broad market', 'Technology', 'Semiconductors', 'Financials', 'Health care', 'Energy',
  'Bonds', 'Commodities', 'International', 'Other sectors', 'Single stocks']; // these five: LETF-02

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

// LETF-02: 50 more, on the card only with the switch "More leveraged ETFs" on (src/admin/brokertools.js). Names, multiples
// and indexes checked against the issuers' own pages (Direxion, ProShares, GraniteShares) on 2026-12-31.
export const MORE = [
  ['SPXL', 'Direxion Daily S&P 500 Bull 3X', 3, 'S&P 500', 'Broad market'],
  ['SPXS', 'Direxion Daily S&P 500 Bear 3X', -3, 'S&P 500', 'Broad market'],
  ['SDS', 'ProShares UltraShort S&P500', -2, 'S&P 500', 'Broad market'],
  ['QID', 'ProShares UltraShort QQQ', -2, 'Nasdaq-100', 'Broad market'],
  ['DDM', 'ProShares Ultra Dow30', 2, 'Dow Jones Industrial Average', 'Broad market'],
  ['DXD', 'ProShares UltraShort Dow30', -2, 'Dow Jones Industrial Average', 'Broad market'],
  ['URTY', 'ProShares UltraPro Russell2000', 3, 'Russell 2000', 'Broad market'],
  ['SRTY', 'ProShares UltraPro Short Russell2000', -3, 'Russell 2000', 'Broad market'],
  ['UWM', 'ProShares Ultra Russell2000', 2, 'Russell 2000', 'Broad market'],
  ['TWM', 'ProShares UltraShort Russell2000', -2, 'Russell 2000', 'Broad market'],
  ['MIDU', 'Direxion Daily Mid Cap Bull 3X', 3, 'S&P MidCap 400', 'Broad market'],
  ['ROM', 'ProShares Ultra Technology', 2, 'Technology Select Sector Index', 'Technology'],
  ['WEBL', 'Direxion Daily Dow Jones Internet Bull 3X', 3, 'Dow Jones Internet Composite Index', 'Technology'],
  ['USD', 'ProShares Ultra Semiconductors', 2, 'Dow Jones U.S. Semiconductors Index', 'Semiconductors'],
  ['UYG', 'ProShares Ultra Financials', 2, 'Financial Select Sector Index', 'Financials'],
  ['SKF', 'ProShares UltraShort Financials', -2, 'Financial Select Sector Index', 'Financials'],
  ['DPST', 'Direxion Daily Regional Banks Bull 3X', 3, 'S&P Regional Banks Select Industry Index', 'Financials'],
  ['RXL', 'ProShares Ultra Health Care', 2, 'Health Care Select Sector Index', 'Health care'],
  ['GUSH', 'Direxion Daily S&P Oil & Gas Exp. & Prod. Bull 2X', 2, 'S&P Oil & Gas Exploration & Production Select Industry Index', 'Energy'],
  ['DRIP', 'Direxion Daily S&P Oil & Gas Exp. & Prod. Bear 2X', -2, 'S&P Oil & Gas Exploration & Production Select Industry Index', 'Energy'],
  ['DIG', 'ProShares Ultra Energy', 2, 'Energy Select Sector Index', 'Energy'],
  ['DUG', 'ProShares UltraShort Energy', -2, 'Energy Select Sector Index', 'Energy'],
  ['TMF', 'Direxion Daily 20+ Year Treasury Bull 3X', 3, 'ICE U.S. Treasury 20+ Year Bond Index', 'Bonds'],
  ['TMV', 'Direxion Daily 20+ Year Treasury Bear 3X', -3, 'ICE U.S. Treasury 20+ Year Bond Index', 'Bonds'],
  ['TBT', 'ProShares UltraShort 20+ Year Treasury', -2, 'ICE U.S. Treasury 20+ Year Bond Index', 'Bonds'],
  ['UBT', 'ProShares Ultra 20+ Year Treasury', 2, 'ICE U.S. Treasury 20+ Year Bond Index', 'Bonds'],
  ['UCO', 'ProShares Ultra Bloomberg Crude Oil', 2, 'Bloomberg Commodity Balanced WTI Crude Oil Index', 'Commodities'],
  ['SCO', 'ProShares UltraShort Bloomberg Crude Oil', -2, 'Bloomberg Commodity Balanced WTI Crude Oil Index', 'Commodities'],
  ['BOIL', 'ProShares Ultra Bloomberg Natural Gas', 2, 'Bloomberg Natural Gas Subindex', 'Commodities'],
  ['KOLD', 'ProShares UltraShort Bloomberg Natural Gas', -2, 'Bloomberg Natural Gas Subindex', 'Commodities'],
  ['UGL', 'ProShares Ultra Gold', 2, 'Bloomberg Gold Subindex', 'Commodities'],
  ['GLL', 'ProShares UltraShort Gold', -2, 'Bloomberg Gold Subindex', 'Commodities'],
  ['AGQ', 'ProShares Ultra Silver', 2, 'Bloomberg Silver Subindex', 'Commodities'],
  ['ZSL', 'ProShares UltraShort Silver', -2, 'Bloomberg Silver Subindex', 'Commodities'],
  ['NUGT', 'Direxion Daily Gold Miners Index Bull 2X', 2, 'MarketVector Global Gold Miners Index', 'Commodities'],
  ['DUST', 'Direxion Daily Gold Miners Index Bear 2X', -2, 'MarketVector Global Gold Miners Index', 'Commodities'],
  ['JNUG', 'Direxion Daily Junior Gold Miners Index Bull 2X', 2, 'MVIS Global Junior Gold Miners Index', 'Commodities'],
  ['YINN', 'Direxion Daily FTSE China Bull 3X', 3, 'FTSE China 50 Index', 'International'],
  ['YANG', 'Direxion Daily FTSE China Bear 3X', -3, 'FTSE China 50 Index', 'International'],
  ['EDC', 'Direxion Daily MSCI Emerging Markets Bull 3X', 3, 'MSCI Emerging Markets Index', 'International'],
  ['KORU', 'Direxion Daily MSCI South Korea Bull 3X', 3, 'MSCI Korea 25/50 Index', 'International'],
  ['DRN', 'Direxion Daily Real Estate Bull 3X', 3, 'Real Estate Select Sector Index', 'Other sectors'],
  ['NAIL', 'Direxion Daily Homebuilders & Supplies Bull 3X', 3, 'Dow Jones U.S. Select Home Construction Index', 'Other sectors'],
  ['DFEN', 'Direxion Daily Aerospace & Defense Bull 3X', 3, 'Dow Jones U.S. Select Aerospace & Defense Index', 'Other sectors'],
  ['UTSL', 'Direxion Daily Utilities Bull 3X', 3, 'Utilities Select Sector Index', 'Other sectors'],
  ['TSLL', 'Direxion Daily TSLA Bull 2X', 2, 'Tesla stock (TSLA)', 'Single stocks'],
  ['NVDL', 'GraniteShares 2x Long NVDA Daily', 2, 'NVIDIA stock (NVDA)', 'Single stocks'],
  ['GGLL', 'Direxion Daily GOOGL Bull 2X', 2, 'Alphabet stock (GOOGL)', 'Single stocks'],
  ['AAPU', 'Direxion Daily AAPL Bull 2X', 2, 'Apple stock (AAPL)', 'Single stocks'],
  ['AMZU', 'Direxion Daily AMZN Bull 2X', 2, 'Amazon stock (AMZN)', 'Single stocks'],
];
// Both lists, each symbol once: the first entry wins if one is ever added twice.
export const firstOnly = list => { const seen = new Set(); return list.filter(x => !seen.has(x[0]) && seen.add(x[0])); };
export const ALL = firstOnly([...LEVERAGED, ...MORE]);
export const PAGE = 20;

export const RISK_NOTE = 'Leveraged and inverse ETFs are high-risk products for experienced investors. They aim for a multiple of the move of an index, a commodity or a single stock for a single day and reset daily, so over longer periods their results can differ a lot from that multiple and they can lose most of their value quickly. A fund on one stock has no other companies to soften a fall, so one piece of news can take most of its value in a day. Read the fund\'s prospectus before trading. Not advice.';
// The card's note while that switch is off, as it was before.
export const RISK_NOTE_INDEX = 'Leveraged and inverse ETFs are high-risk products for experienced investors. They aim for a multiple of an index\'s move for a single day and reset daily, so over longer periods their results can differ a lot from that multiple and they can lose most of their value quickly. Read the fund\'s prospectus before trading. Not advice.';

// One row per symbol (first listing wins), grouped in the order above, with the day's data merged in.
export function grouped(data = [], list = LEVERAGED) {
  const seen = new Set(), by = new Map(data.map(d => [d.symbol, d]));
  const groups = GROUPS.map(g => ({ name: g, funds: [] }));
  for (const [symbol, name, leverage, underlying, group] of list) {
    if (seen.has(symbol)) continue; seen.add(symbol);
    const d = by.get(symbol) || {};
    groups.find(x => x.name === group)?.funds.push({ symbol, name, leverage, underlying, price: d.price ?? null, changePct: d.changePct ?? null, source: d.source ?? null, freshness: d.freshness ?? null, at: d.at ?? null });
  }
  return groups.filter(g => g.funds.length);
}
export const symbols = (list = LEVERAGED) => [...new Set(list.map(x => x[0]))];
