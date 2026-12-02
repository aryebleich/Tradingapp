# Brightolio Development Context
**Last Updated:** December 1, 2026  
**Purpose:** This file is the permanent context document that Claude Code (and any AI coding agent) should read at the start of every session related to Brightolio.

---

## 1. Project Overview

**Brightolio** is a professional trading platform focused on:
- Stock market trading
- Cryptocurrency (especially Bitcoin) trading
- Secure payment & deposit features
- Hardware terminal integration

**Core Goal:** Build a high-end, professional-grade trading experience that competes with the best global platforms (TradingView, Binance, Interactive Brokers, Robinhood, eToro, etc.) while offering dedicated physical trading terminals.

**Website:** app.brightolio.com

---

## 2. Hardware Strategy (Two Parallel Tracks)

### Track A – High-End Prototype (Current Alibaba Request)

**Specification confirmed for 1-unit prototype:**

- **SoC:** Rockchip RK3568
- **Memory:** 4 GB RAM + 64 GB eMMC
- **OS:** Android 16 BSP (preferred)
- **Display:** 4.0" IPS, 720×1280, 10-point capacitive touch
- **Scanner:** 1D/2D Imager
- **NFC:** 13.56 MHz with EMV contactless
- **Card Reader:** Mount + cable + bracket for buyer-supplied PCI PTS-certified module
- **Connectivity:** 4G LTE (global bands), Dual-band Wi-Fi, Bluetooth 5.x, Multi-GNSS (GPS/GLONASS/BeiDou/Galileo)
- **Battery:** 5,000 mAh with UN38.3 test report
- **Biometrics:** Fingerprint module – Android Class 3 (strong) with BiometricPrompt integration
- **Excluded:** No printer, No face recognition
- **Durability:** IP54 target, 1.2 m drop rating
- **Quantity:** 1 unit (prototype)

**Status:** Proforma invoice requested from manufacturer.

### Track B – Compact Mini POS Style (Inspired by Z81)

**Reference device (Z81 Mini POS):**
- 3.1" screen (480×800)
- Very compact (~93 × 64 × 25.5 mm, ~150g)
- Android 13 (original)
- 2/3GB RAM + 16/32GB storage
- 2800 mAh battery
- NFC + optional fingerprint + camera scanner
- 4G + Dual-band Wi-Fi + BT 5.0 + GPS

**Custom Brightolio Mini Version Goals:**
- Same compact pocket-sized form factor
- Upgraded to preferably Android 14/15 (Android 16 if manufacturer can deliver)
- Higher RAM (4GB preferred)
- No fingerprint (for first prototype)
- No face recognition
- Optimized for Brightolio trading interface
- Clean matte black industrial design

**Android Version Strategy:**
- Android 13 is no longer receiving security updates (as of early 2026)
- Preferred path: Android 14 or 15 for faster availability and lower cost
- Ideal path: Android 16 for maximum future-proofing and security
- Always request the highest stable Android version the manufacturer can deliver with good BSP support

---

## 3. Software Vision – Make Brightolio World-Class

Claude Code should treat the following as the long-term product direction when implementing features.

### 3.1 Core Product Principles
- Professional first, retail-friendly second
- Extremely clean and fast interface
- Institutional-grade charting and data quality
- Strong security and compliance mindset
- Seamless hardware + software experience
- Global market coverage (US, Europe, Asia, Crypto)

### 3.2 High-Priority Feature Ideas (Worldwide Trading App Trends 2025–2026)

**A. Professional Trading Experience**
- Advanced charting (TradingView-level or better): multiple timeframes, drawing tools, indicators, multi-chart layouts
- Order types: Market, Limit, Stop, Stop-Limit, Trailing Stop, OCO, Bracket orders
- Depth of Market (DOM) / Level 2 data
- Time & Sales
- One-click / hotkey trading
- Portfolio analytics (P&L, exposure, risk metrics)
- Watchlists with smart alerts
- **Interactive Asset & Company Overview** (click any ticker → detailed company/fund profile drawer) — see `docs/ASSET_PROFILES_FEATURE.md`

**B. Crypto + Traditional Finance Convergence**
- Unified portfolio view (stocks + crypto + cash)
- Instant crypto deposits/withdrawals
- On-ramp / off-ramp (fiat ↔ crypto)
- Bitcoin and major altcoins with advanced order types
- On-chain analytics integration (optional later)

**C. AI & Smart Features (Current Industry Trend)**
- AI trade ideas / market summaries
- Natural language order entry (“Buy 0.5 BTC at market”)
- Smart risk warnings
- Personalized dashboard based on user behavior
- Sentiment analysis from news + social

**D. Mobile & Hardware Excellence**
- Perfect experience on the 4.0" and 3.1" dedicated terminals
- Gesture-optimized UI for small screens
- Offline mode with queueing of orders (when connection returns)
- Biometric (fingerprint) quick unlock + trade confirmation on high-end model
- NFC payment / deposit flow

**E. Social & Community (Growing Trend)**
- Optional copy-trading / signal following
- Public or private trade ideas sharing
- Leaderboards (optional, opt-in)
- Educational content hub

**F. Professional Tools**
- Multi-account support
- Paper trading / demo mode
- Advanced order management (working orders, filled, cancelled)
- Tax reporting export
- API access for power users
- Webhook / trading bot integration

**G. Trust & Compliance**
- Clear fee transparency
- Strong 2FA + biometric options
- Session management and device control
- Audit logs
- Regulatory-ready architecture (prepare for licenses)

### 3.3 UX / Design Direction
- Dark theme as primary (professional trading standard)
- Extremely high information density without clutter
- Customizable layouts
- Fast keyboard and hotkey support
- Consistent design language across web, mobile, and hardware terminals
- Micro-interactions that feel premium
- Accessibility support

### 3.4 Technical Direction
- Modern frontend (React / Next.js or equivalent high-performance stack)
- Real-time data via WebSockets
- Strong state management
- Optimistic UI updates
- Excellent error handling and reconnection logic
- Modular architecture so hardware terminal app and web app can share core logic
- Progressive Web App capabilities where useful

---

## 4. Immediate Development Priorities (For Claude Code)

When implementing, prioritize in this order:

1. **Solid core trading interface** (charts + order ticket + positions)
2. **Real-time market data reliability**
3. **Clean authentication + security foundation**
4. **Interactive Asset & Company Overview** (see `docs/ASSET_PROFILES_FEATURE.md`) — high owner priority
5. **Responsive design that works beautifully on small 3.1–4.0" screens**
6. **Hardware terminal optimized mode** (larger touch targets, simplified navigation when needed)
7. **Deposit / payment flow** (including future NFC)
8. **Portfolio & performance analytics**
9. **AI-assisted features** (start simple)

---

## 5. Hardware + Software Integration Notes

- The dedicated terminals should feel like a native extension of Brightolio, not a generic Android device running a browser.
- Consider a kiosk / locked-down mode for the terminals.
- Fingerprint on the high-end model should be used for:
  - Device unlock
  - Sensitive actions (withdrawals, large orders)
- NFC should support:
  - Contactless deposits (future)
  - Possible card payments
- Always design the UI so it remains usable even on the smaller 3.1" class screens.

---

## 6. Instructions for Claude Code

When you start any Brightolio-related task:

1. Read this entire file first.
2. Read `docs/ASSET_PROFILES_FEATURE.md` if working on research / portfolio / ticker-related UI.
3. Treat the hardware specifications above as the current physical product roadmap.
4. Prefer solutions that work well on both web and the small dedicated terminals.
5. Aim for professional, institutional-quality results rather than consumer-toy features.
6. When suggesting or implementing new features, align them with current global trading platform standards (2025–2026).
7. Keep security and reliability as non-negotiable.

---

**End of Context Document**
