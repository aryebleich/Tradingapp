// Asset and company profiles (ASSET-01, docs/ASSET_PROFILES_FEATURE.md): a short, plain description of what each
// company does or what each fund holds, keyed by ticker. Editorial summaries written for Brightolio: no prices, no
// forecasts and no opinions, so they do not go stale with the market. Add a ticker by adding an entry here; the
// drawer (public/pages/assetprofile.js) needs no change.
//
// needsReview: true marks an entry whose details were not confirmed against the issuer's own pages when it was
// written; the drawer says so, and docs/ASSET_PROFILES_FEATURE.md's checklist lists them for the owner.
export const ASSET_TYPES = ['Equity', 'Thematic/Sector ETF', 'Leveraged ETF', 'Fixed Income ETF'];
export const REVIEWED = '2026-12';

const E = (ticker, name, sector, headquarters, overview, keyProductsOrHoldings, extra = {}) =>
  ({ ticker, name, assetType: 'Equity', sector, headquarters, overview, keyProductsOrHoldings, riskBadge: null, ...extra });
const F = (ticker, name, assetType, sector, headquarters, overview, keyProductsOrHoldings, riskBadge = null, extra = {}) =>
  ({ ticker, name, assetType, sector, headquarters, overview, keyProductsOrHoldings, riskBadge, ...extra });

const LIST = [
  // ---------- Individual equities ----------
  E('ANT', 'Anthropic, PBC (Class A)', 'AI: Foundation Models', 'San Francisco, California',
    'Anthropic builds large AI models, sold under the Claude name to businesses, developers and consumers. It earns money from subscriptions and from companies paying to use its models through its API and through cloud partners. Its Class A shares began trading on the Nasdaq in November 2026.',
    ['Claude AI models', 'Claude apps and subscriptions', 'Developer API', 'Claude Code', 'Cloud partner distribution']),
  E('CRWV', 'CoreWeave, Inc.', 'AI Cloud Infrastructure', 'Livingston, New Jersey',
    'CoreWeave rents out cloud computing built for artificial intelligence, running large clusters of NVIDIA GPUs in its own data centers. Its customers are AI labs and large technology companies that train and run AI models, usually on multi-year contracts.',
    ['GPU cloud compute', 'AI training and inference clusters', 'Data center capacity', 'Managed Kubernetes for AI']),
  E('AAON', 'AAON, Inc.', 'Industrials: HVAC Equipment', 'Tulsa, Oklahoma',
    'AAON designs and makes heating, ventilation and air-conditioning equipment, mostly for commercial buildings. A growing share of its sales is liquid cooling and air handling for data centers.',
    ['Rooftop HVAC units', 'Data center cooling (BasX)', 'Air handlers', 'Heat pumps']),
  E('NVDA', 'NVIDIA Corporation', 'AI, Cloud & Semiconductors', 'Santa Clara, California',
    'NVIDIA designs graphics processors and the systems built around them. Its data center chips and software are the most widely used hardware for training and running AI models; gaming, professional graphics and car computers make up the rest.',
    ['Data center GPUs', 'CUDA software platform', 'Networking (InfiniBand, Ethernet)', 'Gaming GPUs', 'Automotive AI']),
  E('INTC', 'Intel Corporation', 'Semiconductors', 'Santa Clara, California',
    'Intel designs and manufactures processors for PCs and servers, and is building a contract chip-making business (Intel Foundry) that makes chips for other companies. It runs its own factories in the US, Europe and Israel.',
    ['PC processors (Core)', 'Server processors (Xeon)', 'Intel Foundry', 'Networking and edge chips']),
  E('TSLA', 'Tesla, Inc.', 'Consumer: Electric Vehicles & Energy', 'Austin, Texas',
    'Tesla makes electric cars and sells energy storage and solar products. It also develops driver-assistance software, charging networks and humanoid robots.',
    ['Electric vehicles', 'Energy storage (Megapack, Powerwall)', 'Full Self-Driving software', 'Supercharger network']),
  E('LLYVA', 'Liberty Live Holdings, Inc. (Series A)', 'Media & Entertainment', 'Englewood, Colorado',
    'Liberty Live Holdings is a holding company split off from Liberty Media in December 2025. Its value comes mainly from its stake of roughly 30% in Live Nation Entertainment, the concert promoter and Ticketmaster owner, plus the hospitality company Quint and smaller investments. Its price tends to follow Live Nation\'s, with a discount or premium of its own.',
    ['Stake of about 30% in Live Nation Entertainment', 'Quint (event hospitality)', 'Other minority investments']),
  E('GOOGL', 'Alphabet Inc. (Class A)', 'Communication Services: Internet & AI', 'Mountain View, California',
    'Alphabet is the parent of Google. Most of its revenue comes from search and YouTube advertising; Google Cloud and subscriptions are growing, and it develops its own AI models (Gemini) and AI chips.',
    ['Google Search ads', 'YouTube', 'Google Cloud', 'Android and Chrome', 'Gemini AI']),
  E('SPCX', 'Space Exploration Technologies Corp. (SpaceX)', 'Industrials: Space, Satellite Internet & AI', 'Starbase, Texas',
    'SpaceX builds and launches rockets and spacecraft, and runs Starlink, the satellite internet service that brings in most of its revenue. It merged with the AI company xAI in early 2026 and listed on the Nasdaq in June 2026. Before April 2026 the symbol SPCX belonged to a SPAC fund, which now trades as SPCK.',
    ['Starlink satellite internet', 'Falcon 9 launches', 'Starship', 'Dragon spacecraft', 'xAI (Grok)']),
  E('AAPL', 'Apple Inc.', 'Technology: Consumer Hardware & Services', 'Cupertino, California',
    'Apple designs the iPhone, Mac, iPad and wearables, and earns a growing share of its profit from services such as the App Store, iCloud and Apple Pay that run on those devices.',
    ['iPhone', 'Services (App Store, iCloud, Apple Pay)', 'Mac', 'iPad', 'Wearables']),
  E('GM', 'General Motors Company', 'Consumer: Automobiles', 'Detroit, Michigan',
    'GM makes cars, trucks and SUVs under brands such as Chevrolet, GMC, Cadillac and Buick, and lends to car buyers through GM Financial. It is also building electric models.',
    ['Trucks and SUVs', 'Chevrolet, GMC, Cadillac, Buick', 'GM Financial', 'Electric vehicles']),
  E('V', 'Visa Inc.', 'Financials: Payments', 'San Francisco, California',
    'Visa runs one of the world\'s largest card payment networks. It does not lend money: banks issue Visa cards, and Visa earns fees for processing the payments between banks, shops and cardholders.',
    ['Card payment network (VisaNet)', 'Cross-border payments', 'Value-added services', 'Tap to pay']),
  E('META', 'Meta Platforms, Inc.', 'Communication Services: Social Media & AI', 'Menlo Park, California',
    'Meta owns Facebook, Instagram, WhatsApp and Messenger and earns almost all of its revenue from advertising on them. It also spends heavily on AI and on virtual and augmented reality (Reality Labs).',
    ['Facebook', 'Instagram', 'WhatsApp', 'Meta AI (Llama)', 'Reality Labs']),
  E('AMZN', 'Amazon.com, Inc.', 'Consumer & Cloud', 'Seattle, Washington',
    'Amazon runs the largest US online store and marketplace, and Amazon Web Services, the largest cloud computing provider. Advertising and Prime subscriptions are growing parts of the business.',
    ['Online store and marketplace', 'Amazon Web Services (AWS)', 'Advertising', 'Prime']),
  E('AVGO', 'Broadcom Inc.', 'Semiconductors & Infrastructure Software', 'Palo Alto, California',
    'Broadcom makes chips for networking, wireless and storage, including custom AI chips designed with large cloud companies, and sells infrastructure software such as VMware.',
    ['Custom AI accelerators', 'Networking chips', 'Wireless chips', 'VMware software']),
  E('VRT', 'Vertiv Holdings Co', 'Industrials: Data Center Infrastructure', 'Westerville, Ohio',
    'Vertiv makes the power and cooling equipment that keeps data centers running: backup power, power distribution and thermal management, including liquid cooling for AI servers.',
    ['Power systems and UPS', 'Thermal management and liquid cooling', 'Racks and enclosures', 'Services']),
  E('NUE', 'Nucor Corporation', 'Materials: Steel', 'Charlotte, North Carolina',
    'Nucor is the largest US steelmaker, mostly using electric arc furnaces that melt scrap. It makes steel bars, sheet, beams and plate, and steel products for construction.',
    ['Steel sheet and plate', 'Bars and beams', 'Steel joists and decking', 'Scrap recycling']),
  E('CVX', 'Chevron Corporation', 'Energy: Integrated Oil & Gas', 'Houston, Texas',
    'Chevron finds and produces oil and natural gas around the world and refines it into fuels and chemicals. Its results move with oil and gas prices.',
    ['Oil and gas production', 'Refining', 'Liquefied natural gas', 'Chemicals']),
  E('EXP', 'Eagle Materials Inc.', 'Materials: Building Materials', 'Dallas, Texas',
    'Eagle Materials makes cement, concrete, aggregates and wallboard, sold mainly to US builders and road projects.',
    ['Cement', 'Wallboard', 'Paperboard', 'Concrete and aggregates']),
  E('BRK.B', 'Berkshire Hathaway Inc. (Class B)', 'Financials: Conglomerate & Insurance', 'Omaha, Nebraska',
    'Berkshire Hathaway owns insurance companies such as GEICO, the BNSF railroad, utilities and many other businesses outright, and holds a large portfolio of public stocks.',
    ['Insurance (GEICO, reinsurance)', 'BNSF Railway', 'Berkshire Hathaway Energy', 'Stock portfolio']),
  E('AMD', 'Advanced Micro Devices, Inc.', 'Semiconductors', 'Santa Clara, California',
    'AMD designs processors and graphics chips for PCs, servers and game consoles, and data center AI accelerators that compete with NVIDIA. Its chips are made by contract manufacturers.',
    ['Data center AI accelerators (Instinct)', 'Server processors (EPYC)', 'PC processors (Ryzen)', 'Graphics (Radeon)', 'Console chips']),
  E('CB', 'Chubb Limited', 'Financials: Insurance', 'Zurich, Switzerland',
    'Chubb is one of the largest property and casualty insurers, covering businesses and wealthy households in many countries, with life and accident insurance in Asia.',
    ['Commercial property and casualty', 'Personal insurance', 'Agricultural insurance', 'Life insurance (Asia)']),
  E('DAL', 'Delta Air Lines, Inc.', 'Industrials: Airlines', 'Atlanta, Georgia',
    'Delta is one of the largest US airlines, flying passengers and cargo across the US and internationally from hubs such as Atlanta. Its loyalty program and premium cabins are important earners.',
    ['Passenger flights', 'SkyMiles loyalty program', 'Premium cabins', 'Cargo', 'Maintenance services']),
  E('KR', 'The Kroger Co.', 'Consumer Staples: Grocery', 'Cincinnati, Ohio',
    'Kroger runs one of the largest US supermarket chains under several regional names, with pharmacies, fuel centers and its own store brands.',
    ['Supermarkets', 'Store brands', 'Pharmacies', 'Fuel centers', 'Retail media']),
  E('DVA', 'DaVita Inc.', 'Health Care: Kidney Care', 'Denver, Colorado',
    'DaVita runs dialysis centers for people with kidney failure, mostly in the US. Much of its revenue comes from government insurance programs.',
    ['Dialysis centers', 'Home dialysis', 'Integrated kidney care']),
  E('NVR', 'NVR, Inc.', 'Consumer: Homebuilding', 'Reston, Virginia',
    'NVR builds homes under the Ryan Homes, NVHomes and Heartland Homes names, mainly in the eastern US, and runs a mortgage business for its buyers. It buys finished lots through options rather than owning much land.',
    ['Ryan Homes', 'NVHomes', 'Mortgage banking']),
  E('KHC', 'The Kraft Heinz Company', 'Consumer Staples: Packaged Food', 'Chicago, Illinois and Pittsburgh, Pennsylvania',
    'Kraft Heinz makes packaged foods and sauces sold in supermarkets worldwide, under brands such as Heinz, Kraft, Oscar Mayer and Philadelphia.',
    ['Heinz ketchup and sauces', 'Kraft', 'Oscar Mayer', 'Philadelphia cream cheese']),
  E('KO', 'The Coca-Cola Company', 'Consumer Staples: Beverages', 'Atlanta, Georgia',
    'Coca-Cola makes drink concentrates and brands and sells them to bottling partners around the world, who make and distribute the drinks.',
    ['Coca-Cola', 'Sprite and Fanta', 'Water and sports drinks', 'Coffee and tea']),
  E('LEN', 'Lennar Corporation', 'Consumer: Homebuilding', 'Miami, Florida',
    'Lennar is one of the largest US homebuilders, building and selling new homes across many states, with mortgage and title services for its buyers.',
    ['New homes', 'Mortgage services', 'Title services']),

  // ---------- Equity, thematic and leveraged ETFs ----------
  F('TQQQ', 'ProShares UltraPro QQQ', 'Leveraged ETF', 'Leveraged Nasdaq-100', 'ProShares (fund issuer)',
    'Aims for three times the daily return of the Nasdaq-100 index, before fees. The leverage resets every day, so over more than one day its return can differ a lot from three times the index, especially when prices swing.',
    ['Nasdaq-100 exposure through swaps and futures', 'Daily 3x leverage reset', 'Largest Nasdaq-100 companies'], '3x Daily Leveraged - Decay Risk'),
  F('AIPO', 'Defiance AI & Power Infrastructure ETF', 'Thematic/Sector ETF', 'AI Power Infrastructure', 'Defiance ETFs (fund issuer)',
    'Follows an index of US-listed companies that earn at least half their revenue from the power and grid build-out behind AI data centers. It holds about 85 to 90 companies, led by grid contractors and electrical equipment makers.',
    ['Quanta Services', 'Eaton', 'GE Vernova', 'Electrical equipment and grid builders', 'Power producers']),
  F('XLE', 'Energy Select Sector SPDR Fund', 'Thematic/Sector ETF', 'Energy', 'State Street Global Advisors (SPDR)',
    'Holds the energy companies in the S&P 500: oil and gas producers, refiners and equipment and services companies.',
    ['Exxon Mobil', 'Chevron', 'Oil and gas producers', 'Refiners', 'Oilfield services']),
  F('XLB', 'Materials Select Sector SPDR Fund', 'Thematic/Sector ETF', 'Materials', 'State Street Global Advisors (SPDR)',
    'Holds the materials companies in the S&P 500: chemicals, construction materials, metals and mining, and packaging.',
    ['Industrial gases', 'Chemicals', 'Metals and mining', 'Construction materials', 'Packaging']),
  F('AIQ', 'Global X Artificial Intelligence & Technology ETF', 'Thematic/Sector ETF', 'Artificial Intelligence', 'Global X (fund issuer)',
    'Holds companies around the world that develop or use artificial intelligence, and makers of the hardware AI runs on.',
    ['AI chipmakers', 'Cloud and software platforms', 'Internet companies using AI', 'Global holdings']),
  F('ROBT', 'First Trust Nasdaq Artificial Intelligence and Robotics ETF', 'Thematic/Sector ETF', 'AI & Robotics', 'First Trust (fund issuer)',
    'Follows an index of companies that build or use robotics and artificial intelligence, from automation equipment makers to software firms.',
    ['Robotics and automation', 'AI software', 'Industrial technology', 'Global holdings']),
  F('XLK', 'Technology Select Sector SPDR Fund', 'Thematic/Sector ETF', 'Technology', 'State Street Global Advisors (SPDR)',
    'Holds the technology companies in the S&P 500. A few very large companies make up a big share of the fund.',
    ['Apple', 'Microsoft', 'NVIDIA', 'Broadcom', 'Software and semiconductors']),
  F('IDGT', 'iShares U.S. Digital Infrastructure and Real Estate ETF', 'Thematic/Sector ETF', 'Digital Infrastructure', 'iShares by BlackRock (fund issuer)',
    'Holds about 25 to 30 US companies that own or run the physical backbone of the internet: data centers, cell towers and fiber networks, many of them real estate investment trusts, plus some networking hardware makers.',
    ['Equinix', 'Digital Realty', 'American Tower', 'Cell tower and fiber operators', 'Networking hardware makers']),
  F('XLV', 'Health Care Select Sector SPDR Fund', 'Thematic/Sector ETF', 'Health Care', 'State Street Global Advisors (SPDR)',
    'Holds the health care companies in the S&P 500: drugmakers, medical device makers, insurers and biotech companies.',
    ['Pharmaceuticals', 'Health insurers', 'Medical devices', 'Biotechnology']),
  F('DTCR', 'Global X Data Center & Digital Infrastructure ETF', 'Thematic/Sector ETF', 'Data Centers & Digital Infrastructure', 'Global X (fund issuer)',
    'Follows the Solactive Data Center REITs & Digital Infrastructure Index: up to 40 companies around the world that earn at least half their revenue from data centers, cell towers or network infrastructure.',
    ['Equinix', 'Digital Realty', 'American Tower', 'Crown Castle', 'Global data center operators']),
  F('VTI', 'Vanguard Total Stock Market ETF', 'Thematic/Sector ETF', 'Broad US Market', 'Vanguard (fund issuer)',
    'Holds nearly every US public company, large and small, weighted by size, in one low-cost fund.',
    ['About 3,500+ US companies', 'Large, mid and small caps', 'Low annual fee']),
  F('SOXL', 'Direxion Daily Semiconductor Bull 3X Shares', 'Leveraged ETF', 'Leveraged Semiconductors', 'Direxion (fund issuer)',
    'Aims for three times the daily return of an index of US-listed semiconductor companies, before fees. The leverage resets every day, so over more than one day its return can differ a lot from three times the index, and losses can be large and fast.',
    ['Semiconductor index exposure through swaps', 'Daily 3x leverage reset', 'Chipmakers and chip equipment'], '3x Daily Leveraged - Decay Risk'),
  F('XLP', 'Consumer Staples Select Sector SPDR Fund', 'Thematic/Sector ETF', 'Consumer Staples', 'State Street Global Advisors (SPDR)',
    'Holds the consumer staples companies in the S&P 500: makers and sellers of everyday goods such as food, drinks, household products and groceries.',
    ['Grocery and warehouse retailers', 'Beverages', 'Household products', 'Packaged food', 'Tobacco']),

  // ---------- Fixed income ETFs ----------
  F('BND', 'Vanguard Total Bond Market ETF', 'Fixed Income ETF', 'US Investment-Grade Bonds', 'Vanguard (fund issuer)',
    'Holds thousands of US investment-grade bonds: government, mortgage-backed and corporate, across many maturities. Bond prices fall when interest rates rise.',
    ['US Treasuries', 'Mortgage-backed securities', 'Corporate bonds', 'Low annual fee']),
  F('BIL', 'SPDR Bloomberg 1-3 Month T-Bill ETF', 'Fixed Income ETF', 'Short-Term US Treasuries', 'State Street Global Advisors (SPDR)',
    'Holds US Treasury bills that mature in one to three months, so its price barely moves; its income follows short-term interest rates.',
    ['US Treasury bills (1-3 months)']),
  F('AGG', 'iShares Core U.S. Aggregate Bond ETF', 'Fixed Income ETF', 'US Investment-Grade Bonds', 'iShares by BlackRock (fund issuer)',
    'Follows the broad US investment-grade bond market: Treasuries, mortgage-backed bonds and corporate bonds. Bond prices fall when interest rates rise.',
    ['US Treasuries', 'Mortgage-backed securities', 'Corporate bonds']),
  F('IEF', 'iShares 7-10 Year Treasury Bond ETF', 'Fixed Income ETF', 'Intermediate US Treasuries', 'iShares by BlackRock (fund issuer)',
    'Holds US Treasury bonds that mature in seven to ten years. Its price moves noticeably when interest rates change: down when rates rise, up when they fall.',
    ['US Treasury bonds (7-10 years)']),
];

export const PROFILES = Object.freeze(Object.fromEntries(LIST.map(p => [p.ticker, Object.freeze({ ...p, keyProductsOrHoldings: Object.freeze([...p.keyProductsOrHoldings]) })])));
export const SEED_TICKERS = LIST.map(p => p.ticker);
const norm = s => String(s || '').trim().toUpperCase().replace(/^BRK[-/]B$/, 'BRK.B');
export const profileFor = sym => PROFILES[norm(sym)] || null;

// The member's position context: value, share of the account, and a warning above 15% of it.
export const CONCENTRATION = 15;
export function positionContext(symbol, positions = [], total = 0) {
  const s = norm(symbol), p = positions.find(x => norm(x.symbol) === s);
  if (!p) return null;
  const value = Math.abs(+p.value || +p.marketValue || 0), weight = total > 0 ? value / total * 100 : null;
  return { value, qty: +p.qty || 0, weight, concentrated: weight != null && weight > CONCENTRATION };
}
