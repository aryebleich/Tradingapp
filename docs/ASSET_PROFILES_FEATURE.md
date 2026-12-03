# Asset & Underlying Company Overview Feature

**Status:** Ready for implementation  
**Priority:** High  
**Owner request date:** December 1, 2026  
**Target:** Portfolio, Watchlist, Search results, and any ticker display across the app

---

## Goal

Allow users to click any ticker symbol (in portfolio, watchlist, search results, or elsewhere) and instantly view a clean, professional profile of the underlying company or fund.

This is a core professional research feature expected in modern trading platforms.

---

## 1. Data Schema

Create a structured dataset (preferably `src/data/assetProfiles.js` or a JSON file that can later move to a database table).

Every entry is keyed by ticker and must support two main categories:

- **Individual Equities**
- **ETFs** (Thematic, Sector, Leveraged, Fixed Income)

### Required Fields

```js
{
  ticker: "NVDA",                          // string
  name: "NVIDIA Corporation",              // full legal / fund name
  assetType: "Equity",                     // "Equity" | "Thematic/Sector ETF" | "Leveraged ETF" | "Fixed Income ETF"
  sector: "AI, Cloud & Semiconductors",    // high-level category
  headquarters: "Santa Clara, California", // city/state/country for equities, or Fund Issuer for ETFs
  overview: "2–3 sentence summary...",     // core business model / strategy
  keyProductsOrHoldings: [                 // 3–5 items
    "Data center GPUs",
    "CUDA platform",
    "Automotive AI",
    "Gaming GPUs"
  ],
  riskBadge: null                          // or e.g. "3x Daily Leveraged - Decay Risk"
}
```

### Asset Type Values
- `"Equity"`
- `"Thematic/Sector ETF"`
- `"Leveraged ETF"`
- `"Fixed Income ETF"`

### riskBadge Examples
- `"3x Daily Leveraged - Decay Risk"` (TQQQ, SOXL, etc.)
- `"2x Daily Leveraged - Decay Risk"`
- `"Pre-IPO / Private Equity"` (if ever used)
- `null` for normal equities and most ETFs

---

## 2. UI / UX Requirements

### Trigger
- Every ticker symbol in the **portfolio table**, **watchlist**, **search results**, and other ticker displays must be clickable.
- Optionally show a small `(i)` info icon next to the ticker for clarity.

### Display
Open a **slide-over drawer** (preferred on desktop) or a clean **modal** (mobile-friendly).

### Drawer / Modal Layout (top to bottom)

1. **Header**
   - Large ticker badge
   - Full name
   - Asset Type pill
   - Sector tag

2. **Risk Callout (conditional)**
   - If `riskBadge` exists → show a prominent amber/warning banner at the top explaining the risk (especially daily leverage reset / decay).

3. **Business / Fund Overview**
   - The 2–3 sentence `overview` text in clean readable typography.

4. **Core Revenue Drivers / Top Holdings**
   - Render `keyProductsOrHoldings` as clean tags or a compact bulleted list.

5. **User Position Context (if owned)**
   - If the user currently holds this ticker:
     - Show current dollar value of the position
     - Show % of total portfolio
     - Show a concentration warning if the position is > 15% of the portfolio
     - Optionally note heavy overlap with existing thematic ETFs

### Fallback Behavior
- If the ticker is not yet in the local dataset:
  - Show a graceful loading skeleton
  - Attempt to fetch basic metadata from the existing market data API
  - If still unavailable → show a clean fallback card with ticker + “Profile coming soon”

### Design Notes
- Must match the existing dark professional theme of Brightolio
- Fully responsive (desktop drawer + mobile bottom sheet / modal)
- Modular so new tickers can be added easily without touching UI code

---

## 3. Initial Seed Tickers (Must be populated)

### Individual Equities
`ANT`, `CRWV`, `AAON`, `NVDA`, `INTC`, `TSLA`, `LLYVA`, `GOOGL`, `SPCX`, `AAPL`, `GM`, `V`, `META`, `AMZN`, `AVGO`, `VRT`, `NUE`, `CVX`, `EXP`, `BRK.B`, `AMD`, `CB`, `DAL`, `KR`, `DVA`, `NVR`, `KHC`, `KO`, `LEN`

### Equity / Thematic / Leveraged ETFs
`TQQQ`, `AIPO`, `XLE`, `XLB`, `AIQ`, `ROBT`, `XLK`, `IDGT`, `XLV`, `DTCR`, `VTI`, `SOXL`, `XLP`

### Fixed Income ETFs
`BND`, `BIL`, `AGG`, `IEF`

---

## 4. Implementation Guidance for Claude Code

1. Create `src/data/assetProfiles.js` (or equivalent) with the schema above and seed the listed tickers with high-quality, accurate overviews.
2. Make ticker symbols clickable across portfolio, watchlist, and search.
3. Build a reusable `AssetProfileDrawer` (or Modal) component.
4. Wire user position context from the existing portfolio data.
5. Add concentration warning logic (>15%).
6. Keep the component fully theme-consistent and mobile-friendly.
7. After implementation, update `docs/FEATURE_REGISTRY.md` with a new row for this feature.

---

## 5. Success Criteria

- Clicking any seeded ticker opens a polished profile drawer within 200ms (local data).
- Risk badges appear correctly on leveraged products.
- Owned positions show allocation + concentration warning when applicable.
- Unknown tickers degrade gracefully.
- New tickers can be added by only editing the data file.

---

**End of Feature Specification**

---

## Implementation notes (Claude, 2026-12-02, ASSET-01)

- **Data:** `src/market/asset-profiles.js` (not `src/data/`: the repository ignores every `data/` folder, the database folder) holds all 46 seed tickers in the schema above. Profiles have no prices or forecasts, so they do not go stale with the market. To add a ticker, add one entry; the drawer needs no change.
- **Route:** `GET /api/asset-profile/:sym` (signed in) returns the profile and, for leveraged funds, the site's standard leveraged-ETF risk note. Without a profile, it returns the stock card's name for the fallback card.
- **Trigger:** the logo next to every ticker in the app is now an "About AAPL" button: on Positions, Home, Watchlists, Market Overview (including the leveraged list), Orders and every other table. A ticker without a logo gets its first letter. Search results have an "About" button next to each stock or fund. Ticker links still go to Trade.
- **Drawer:** `public/pages/assetprofile.js`, a slide-over on desktop and a bottom sheet on phones. Esc and the backdrop close it, and focus returns to the button. It shows the risk banner, the overview, the core revenue drivers or main holdings, and your position (value, share of the account, shares), with a concentration warning above 15%.
- **Tests:** `test/asset-profiles.test.js`.

### For the owner to confirm

These seed tickers could not be confirmed when written and show "still being checked" in the drawer (`needsReview: true`):
- **ANT**, **SPCX**, **AIPO**: the issuer or company was not confirmed, so the profile says to check the name on the trade ticket.
- **LLYVA** (Liberty Live, Series A), **IDGT** (iShares U.S. Digital Infrastructure and Real Estate ETF), **DTCR** (Global X Data Center & Digital Infrastructure ETF): written, but not checked against the issuer's own page.

Correct an entry and remove its `needsReview` flag in the data file.
