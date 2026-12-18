# What brings retail investors to a new trading app, and realistic paid-plan numbers (GROW-04)

Research for growth plan steps 3 and 5 (docs/research/billion-plan.md). Written 2026-12-18 by Claude
(taken over from Codex). Every figure below is from a named source, with its caveats; none is a
promise or a forecast for Brightolio. Sources are listed at the end.

## Short answer

- **Where new investors learn:** the internet and social media. In the FINRA Foundation's 2024 investor
  survey, 45% of investors get financial advice from the internet and 24% from social media; among
  investors under 35, about 60% name social media as a source, and 26% of all investors say a
  finfluencer's recommendation drove an investment decision.
- **What makes them pick an app:** app and website quality now matter as much as fees (Investment
  Trends study, October 2025). Brightolio's free paper account and tools are the product to show, not
  a price cut.
- **What a $15–$30 plan can expect:** for apps that offer a free trial of 5 days or more, the median
  trial-to-paid rate is about 45% (RevenueCat). Measured from downloads, it is about 2% for freemium
  apps and about 11% for apps with a hard paywall, by day 35 (RevenueCat 2026). Monthly churn for
  consumer subscriptions is about 5–7% (Recurly).
- **What it costs elsewhere:** buying funded brokerage accounts is expensive (one trade-press guest
  quoted about €1,500 per funded account in Germany, for CFD brokers), and the trade press agrees that
  retention now beats paid acquisition. Brightolio spends no money (AGENTS.md), so the plan below uses
  free channels only.

## 1. The channels, ranked for Brightolio

| Rank | Channel | Why it fits | What it needs | Risk |
| --- | --- | --- | --- | --- |
| 1 | Search (Google, Bing, AI answers) | People search "AAPL dividend", "best dividend stocks", "leveraged ETF risk". The site already serves a sitemap, IndexNow and llms.txt (src/admin/seo.js), but only for its fixed pages | Public, indexable pages per ticker and per scanner, built from data the site already has | Licensed data on public pages: delayed or free sources only (OWN-06) |
| 2 | Referrals | Already built (GROW-03, #/referrals); the funnel shows the referred share | Share cards that look good in a feed | None new |
| 3 | Creators and finfluencers | Where under-35 investors learn | A creator program (links, share cards, a page that explains the rules) | Paid or prepared posts count as the firm's communications under FINRA Rule 2210 (Notices 10-06, 17-18) and FINRA has settled cases over unbalanced influencer posts. Brightolio isn't a broker-dealer, but the same honesty rules are the safe line: no promised returns, a clear "paid partnership" label, paper results marked as paper. Needs legal review before any paid deal |
| 4 | Newsletters and the weekly brief | The weekly brief exists (src/wealth/brief.js, N-12 partial) | A public sign-up page and a web archive of past briefs (indexable) | Real emails stay off until the owner turns them on |
| 5 | Communities (Reddit, Discord, X) | Where people ask "which app" | Nothing to build; the owner or a person posts. Shared paper portfolios help | Spam rules of each site; never fake posts or reviews |
| 6 | Paid ads and app-store ads | Fast but costly | Money | Not allowed now (no spending) |

## 2. Realistic numbers for a $15–$30 plan

| Measure | Benchmark | Source and caveat |
| --- | --- | --- |
| Trial → paid (trial of 5+ days) | median about 45% | RevenueCat trial insights; all categories, mobile apps, opt-in trials |
| Trial → paid, general range | 38–54% | Adapty State of Paywalls 2026; general table |
| Download → paid by day 35 | about 2.1% freemium, 10.7% hard paywall | RevenueCat State of Subscription Apps 2026 (2025 data) |
| Monthly churn, consumer subscriptions | about 5–7% | Recurly churn benchmarks (B2C about 6.8%; older 2019 median 5.2%); not finance-specific |
| Social-media users and fraud | among those targeted, 68–69% of social media users and finfluencer followers lost money vs 26–29% of others | FINRA Foundation brief, 2026 |

No public benchmark for investing-tool subscriptions (TradingView, Seeking Alpha and similar) was found;
those companies don't publish churn. Treat the above as the range to test against Admin → Analytics →
Funnel (GROW-02), which measures Brightolio's own rates.

**What the numbers mean for step 3 (about 4,167 members at $20 a month):** with 6% monthly churn, about
250 members leave each month at that size, so the site needs about 250 new paying members a month just
to stay level. At a 2% download-to-paid rate (freemium), that is about 12,500 new sign-ups a month; at
the referral and trial rates above it is fewer. Lowering churn by one point (6% to 5%) is worth as much
as about 2,000 extra sign-ups a month. This is arithmetic on the benchmarks, not a forecast.

## 3. What this means for the product (the rows queued)

1. **SEO-02: public ticker pages** (`/stock/<TICKER>`): server-rendered, indexable, with the free and
   delayed data the site already has (company profile, SEC fundamentals, dividends, the leveraged ETF
   risk note where it applies), a "Try it on paper" link, and the pages in the sitemap. The biggest free
   channel, and it reuses existing data. Marked delayed; no licensed real-time data on public pages.
2. **GROW-06: share cards** for paper results and scanner lists: an image and a link that look right in a
   feed, always marked "paper" and "past results don't predict future results", never showing money
   amounts unless the member chooses.
3. **GROW-07: churn view and cancel reasons:** Admin → Analytics adds monthly churn, a one-question
   reason when a member cancels (optional, cancel never blocked or hidden), and a pause option. Churn is
   the cheapest number to move.
4. **GROW-08: creator program, research first:** a page with the rules for creators (label paid
   partnerships, no promised returns, paper results marked as paper) and referral links per creator,
   behind a legal-gate switch that is off by default (needs-legal-review).
5. **N-12 follow-up:** a public archive of the weekly brief (no personal data) so the brief is also a
   search page; sending stays off until the owner turns on real email.

## Rules that stay

No promised returns, no fake reviews or posts, no countdowns or fake scarcity, no hidden cancellation;
paper trading by default; prices only from Admin → Prices; no money spent on ads.

## Sources

- FINRA Foundation, NFCS Investor Survey report (2025): https://www.finrafoundation.org/sites/finrafoundation/files/2025-11/NFCS_Investor_Survey_Report_White_Paper.pdf
- FINRA Foundation, research brief on social media and finfluencers (2026): https://finrafoundation.org/sites/finrafoundation/files/2026-03/FINRA_Foundation_Research_Brief_Social_Media_Finfluencers.pdf
- FINRA news release (2025): https://www.finra.org/media-center/newsreleases/2025/new-finra-foundation-research-examines-shifting-investor-behaviors
- FINRA, social media influencers sweep update: https://www.finra.org/rules-guidance/guidance/sweep-letters-and-updates/update-social-media-influencers-customer-acquisition-related-information
- FINRA Regulatory Notice 17-18: https://www.finra.org/rules-guidance/notices/17-18
- RevenueCat, trial conversion insights: https://revenuecat.com/blog/growth/app-trial-conversion-rate-insights/
- RevenueCat, subscription app benchmarks 2026: https://www.revenuecat.com/blog/growth/subscription-app-trends-benchmarks-2026.md
- Adapty, State of Paywalls 2026: https://adapty.io/blog/app-store-conversion-rate/
- Recurly, churn benchmarks: https://www.recurly.com/research/churn-rate-benchmarks
- Finance Magnates, investors leave brokers over apps, not fees (Investment Trends, 2025): https://www.financemagnates.com/forex/analysis/investors-ditch-brokers-over-bad-websites-and-apps-not-high-fees/
- FinanceFeeds podcast on broker growth economics: https://financefeeds.com/ff-podcast-stanislav-galandzovskyi-on-the-new-economics-of-broker-growth/
