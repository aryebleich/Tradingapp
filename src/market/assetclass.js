// What each position is, for the Positions view "Group by asset type" (POS-06): the asset (stocks, bonds,
// crypto, commodities), whether it is a single company or a fund (ETF or mutual fund), and its sector, or for
// a fund its category (Treasury bonds, short-term bonds, broad US market…). Built from the tables already in
// the app plus the SEC's company list and industry code (free, cached); nothing is guessed silently: a symbol
// that can't be placed says "Other".
import { ETF_CLASS, classify } from '../wealth/wealth.js';
import { ETFS, tickerCiks } from './fundamentals.js';
import { FUNDS } from '../wealth/invest.js';
import { isLeveraged } from '../rotation/blueprints.js';
import { sectorOf } from '../wealth/portfoliorisk.js';

// Bond funds by category. Treasury bills and money-market-like funds count as bonds (the cash end).
const BOND_CAT = {
  'Cash & T-bills': 'BIL SGOV SHV USFR TFLO CLTL GBIL BILS XBIL',
  'Short-term bonds': 'SHY VGSH SCHO SPTS BSV VCSH ISTB IGSB SPSB NEAR JPST MINT FLOT',
  'Treasury bonds': 'TLT IEF GOVT VGIT VGLT EDV SCHR SPTL ZROZ IEI TLH',
  'Total bond market': 'BND AGG SCHZ IUSB FXNAX VBTLX BIV BLV SPAB',
  'Corporate bonds': 'LQD VCIT VCLT IGIB SPIB USIG',
  'High-yield bonds': 'HYG JNK USHY SHYG SJNK',
  'Municipal bonds': 'MUB VTEB TFI SUB',
  'Inflation-protected bonds': 'TIP SCHP VTIP STIP',
  'International bonds': 'BNDX IAGG EMB BWX',
};
const BOND = {};
for (const [cat, list] of Object.entries(BOND_CAT)) for (const s of list.split(' ')) BOND[s] = cat;
const COMMOD = new Set('GLD IAU GLDM SLV PPLT PALL DBC PDBC USO UNG DBA CPER SGOL BAR'.split(' '));
const CRYPTO_FUNDS = new Set('IBIT FBTC GBTC ARKB BITB HODL ETHA FETH ETHE BITO'.split(' '));
// Stock funds the other tables don't name.
const STOCK_FUND = { DIA: 'Broad US market', IWM: 'Small companies', IJR: 'Small companies', VB: 'Small companies', IJH: 'Mid-size companies', VO: 'Mid-size companies', SCHB: 'Broad US market', SCHD: 'Dividend', VIG: 'Dividend', VYM: 'Dividend', DGRO: 'Dividend', NOBL: 'Dividend', VUG: 'Growth', SCHG: 'Growth', IWF: 'Growth', VTV: 'Value', IWD: 'Value', SCHX: 'Broad US market', RSP: 'Broad US market', XLY: 'Consumer', XLP: 'Consumer', XLI: 'Industrials', XLU: 'Utilities', XLB: 'Materials', XLC: 'Communication', XLRE: 'Real estate', SOXX: 'Technology', VGT: 'Technology', ARKK: 'Technology', IXUS: 'Broad world market', ACWI: 'Broad world market', VEU: 'Broad world market', SCHF: 'Broad world market' };
const FUNDISH = /\b(ETF|FUND|TRUST|ISHARES|SPDR|INDEX|PORTFOLIO|SHARES)\b/i;

// One set of sector names: the SEC industry code gives a few broader ones, renamed to match.
const SECTORS = new Set(['Technology', 'Health care', 'Financials', 'Communication', 'Consumer staples', 'Consumer discretionary', 'Industrials', 'Energy', 'Utilities', 'Real estate', 'Materials']);
const SAME = { Healthcare: 'Health care', Consumer: 'Consumer goods and retail' };
const cache = new Map();
const cleanSym = s => String(s || '').toUpperCase().trim().slice(0, 15);

// One symbol → { asset, vehicle, sector }. deps lets tests run without the SEC.
export async function classOf(symbol, deps = {}) {
  const s = cleanSym(symbol);
  if (cache.has(s) && !deps.fresh) return cache.get(s);
  const out = await place(s, deps);
  cache.set(s, out);
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return out;
}

async function place(s, deps) {
  const fund = (asset, sector) => ({ asset, vehicle: 'fund', sector: SAME[sector] || sector });
  if (s.includes('/')) return { asset: 'Crypto', vehicle: 'single', sector: 'Crypto' };
  if (CRYPTO_FUNDS.has(s)) return fund('Crypto', 'Crypto funds');
  if (BOND[s]) return fund('Bonds', BOND[s]);
  if (COMMOD.has(s)) return fund('Commodities', 'Gold & commodities');
  if (isLeveraged(s)) return fund('Stocks', 'Leveraged funds');
  const ec = ETF_CLASS[s]?.[0];
  if (ec === 'Bonds') return fund('Bonds', 'Total bond market');
  if (ec === 'Cash & T-bills') return fund('Bonds', 'Cash & T-bills');
  if (ec === 'Gold & commodities') return fund('Commodities', ec);
  if (ec) return fund('Stocks', ec);
  if (STOCK_FUND[s]) return fund('Stocks', STOCK_FUND[s]);
  if (FUNDS[s]) {
    const holds = String(FUNDS[s][2] || '');
    if (/stocks and bonds|% stocks/i.test(holds)) return fund('Stocks', 'Stocks and bonds mixed');
    if (/bond/i.test(holds)) return fund('Bonds', 'Total bond market');
    if (/treasury bills|cash/i.test(holds)) return fund('Bonds', 'Cash & T-bills');
    return fund('Stocks', /outside the US|world/i.test(holds) ? 'Broad world market' : /real estate/i.test(holds) ? 'Real estate' : /dividend/i.test(holds) ? 'Dividend' : 'Broad US market');
  }
  if (ETFS[s]) return fund('Stocks', 'Other stock funds');
  // A large company the app already knows (the S&P 500 lists): a single stock with its usual sector.
  const known = sectorOf(s);
  if (SECTORS.has(known)) return { asset: 'Stocks', vehicle: 'single', sector: known };
  // A company the SEC lists: a single stock unless its name says it is a fund.
  const ciks = await (deps.tickerCiks || tickerCiks)().catch(() => ({}));
  const hit = ciks[s] || ciks[s.replace('.', '-')];
  if (hit && FUNDISH.test(hit.name || '')) return fund('Stocks', 'Other stock funds');
  if (hit) {
    const [sector] = await (deps.classify || classify)(s).catch(() => ['Other']);
    return { asset: 'Stocks', vehicle: 'single', sector: SAME[sector] || sector || 'Other' };
  }
  // Alpaca names crypto pairs like BTCUSD; a company never ends up here, since the SEC list is checked first.
  if (/^[A-Z]{2,6}USDT?$/.test(s)) return { asset: 'Crypto', vehicle: 'single', sector: 'Crypto' };
  // Not a company the SEC lists: most such symbols are funds.
  return { asset: 'Stocks', vehicle: ciks && Object.keys(ciks).length ? 'fund' : 'single', sector: 'Other' };
}

// Many symbols, at most 200, six SEC look-ups at a time.
export async function classes(symbols, deps = {}) {
  const list = [...new Set((symbols || []).map(cleanSym).filter(x => /^[A-Z0-9][A-Z0-9./-]{0,14}$/.test(x)))].slice(0, 200);
  const out = {};
  for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map(async s => { out[s] = await classOf(s, deps); }));
  return out;
}
