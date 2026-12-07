// Companies by category (UX-01): the large US companies grouped by sector (health care, finance and so on),
// each with a plain line on what the sector holds, its sector fund's move today, and every company's price and
// move, so a member can browse by what a company does before looking at one. Information, not advice.
export const ABOUT = {
  Technology: 'Software, chips, computers and the cloud.',
  Communication: 'Search, social media, streaming, telecom and media.',
  'Consumer discretionary': 'What people buy when they have money to spare: cars, stores, travel, restaurants.',
  'Consumer staples': 'What people buy in any economy: food, drinks, household goods, discount stores.',
  'Health care': 'Drug makers, medical devices, health insurers and pharmacies.',
  Financials: 'Banks, payment networks, insurers, asset managers and exchanges.',
  Industrials: 'Railroads, aircraft and defense, machinery and business services.',
  Energy: 'Oil and gas: producers, refiners and pipelines.',
  Materials: 'Chemicals, steel, copper, fertilizer and industrial gases.',
  Utilities: 'Electricity and gas for homes and businesses; usually steady, often with dividends.',
  'Real estate': 'Warehouses, offices, towers and other property, mostly owned through REITs.',
};
const r2 = x => (x == null ? null : Math.round(x * 100) / 100);

// universe: symbols; sectorOf(sym); snaps: { SYM: { price, changePct } }; names: { SYM: name }; etfs: [[ETF, sector]].
// shares: { SYM: shares outstanding } (SEC filings) gives each company's market value for the treemap (UX-03).
export function groupCompanies({ universe, sectorOf, snaps = {}, names = {}, etfs = [], shares = {} }) {
  const etfOf = Object.fromEntries(etfs.map(([e, s]) => [s, e])), out = {};
  for (const sym of universe) {
    const sector = sectorOf(sym); if (!ABOUT[sector]) continue;
    (out[sector] ||= { name: sector, about: ABOUT[sector], etf: etfOf[sector] || null, etfChangePct: r2(snaps[etfOf[sector]]?.changePct), companies: [] })
      .companies.push({ symbol: sym, name: names[sym] || sym, price: r2(snaps[sym]?.price), changePct: r2(snaps[sym]?.changePct), marketCap: snaps[sym]?.price > 0 && shares[sym] > 0 ? Math.round(snaps[sym].price * shares[sym]) : null });
  }
  return Object.values(out).sort((a, b) => b.companies.length - a.companies.length || a.name.localeCompare(b.name));
}
