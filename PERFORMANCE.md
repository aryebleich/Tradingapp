# Performance

How Brightolio stays fast for many people at once on the Oracle server (2 cores, 12 GB, Always Free),
the targets, and the measurements.

## Targets

Checked by `scripts/perf-targets.mjs` at the end of every load test:

- p95 under **300 ms** for cached routes (static files, the app shell, and API answers served from a shared cache);
- p95 under **800 ms** for every other route;
- **no shed** answers and **no 5xx**;
- Lighthouse mobile performance **90+** on the sign-in page, the dashboard, the scanner and a stock page.

## How it is built

| Part | Where | What it does |
|---|---|---|
| One process per core | `cluster.js`, `src/core/bus.js`, `deploy/vm/compose.yml` | The leader (port 3000) holds everything stateful: jobs, streams, webhooks, sign-in, orders and Admin. The helpers (3001+) serve pages, static files and the rest of the API. Caddy spreads requests across them. |
| CPU pool | `src/core/cpu.js`, `src/core/cpu-worker.js`, `src/core/cpu-tasks.js`, `src/trading/baskets-math.js` | Backtests, the optimizer, Monte Carlo, walk-forward, basket backtests, the landing-page demo and the pairs and dividend math run in worker threads (pure modules only), so a long calculation never delays anybody's page. `CPU_THREADS` sets the size. |
| Shared caches | `src/core/memo.js` (`dbCached`) | Database-backed cache with a memory front. Data that lives 5 minutes or more is served stale while one refresh runs. |
| Shared cache for market-wide data | `src/core/shared-cache.js` | Movers, most actives and the latest news are kept 60 s; the last answer is served for 10 more minutes while one refresh runs. A desk quote is shared per symbol for 1 s. |
| Time limit on every outside call | `src/core/fetch-timeout.js` | `FETCH_TIMEOUT_MS`, default 30 s. |
| Load shedding | `src/core/reliability.js` | Optional routes are refused first when the server is overloaded. Response times per route appear in `/internal/load` and Admin → Hosting. |
| Indexes | `src/core/db.js` | 131 indexes. READS_AUDIT.md lists the reads they serve. |

## The load test

`.github/workflows/load-test.yml` (manual) runs `scripts/loadtest-live.mjs` against the Oracle server's own address:

1. A real browser opens 9 common pages with the paper-only load-test account and records every GET.
2. 200 simulated people replay those calls for 60 s.

It never places an order. Lighthouse runs too, through `scripts/lighthouse-live.mjs`.

## Measurements

### 2026-11-25, commit de9ee64 (before the shared market-data cache)

- **Throughput:** 34,949 requests in 61 s, 568 per second, by 200 people.
- **Response times:** p50 71 ms, p95 1,207 ms, p99 1,485 ms (API p95 1,280 ms, static p95 226 ms, pages p95 137 ms).
- **Errors:** 0 errors, 0 shed, no 5xx. There were 1,285 answers of 429: the per-user market-data limit on the one test account.
- **Server:** 2 cores, load 0.04 before and 0.05 after. The heap grew from 36 MB to 158 MB, and event-loop lag stayed around 10 ms. The CPU was idle: the slow routes were waiting on outside data providers.
- **Targets missed:**
  - `/api/desk/quote/:x`: p95 about 1.7 s (a provider call on every request);
  - `/api/alpaca/data/{movers,most-actives,news}` and `/api/news/sentiment`: p95 about 1.3–1.4 s (no cache: every call went to Alpaca);
  - `/api/stock/AAPL/card`: p95 4.7 s (a cold cache on the first calls);
  - `/api/market/overview`: p95 392 ms;
  - the font file: p95 364 ms.
- **Lighthouse:** did not run, because the script passed `npx --yes lighthouse@12` as a single program name. Fixed.
- **Changes that followed:** the shared market-data cache (above), the shared 1-second desk quote, and the Lighthouse fix.

### 2026-11-25, commit 8431f8f (the shared market-data cache)

- **Throughput:** 200 people, no errors and no shed answers (all targets on errors met). The server's CPU stayed idle (load 0.1).
- **Fixed by the shared cache:** movers, most actives and news now meet their targets; `/api/news/sentiment` went from 1.4 s to 288 ms at p95.
- **Lighthouse (now running):**
  - mobile: sign-in 98, dashboard 95, scanner 95, stock page 95;
  - desktop: 92 to 100;
  - accessibility 100 everywhere. The mobile target (90+) is met.
- **Still missed:**
  - `/api/desk/quote/:x`: p50 1.2 s. The shared quote lived 1 s, shorter than one provider call, so everyone still waited, and the bid/ask call was not shared.
  - `/api/market/overview`: p95 6.2 s. Its rows were cached 30 s with no in-flight sharing, so on expiry every waiting user refetched all 22 symbols.
  - A few static files at 320–490 ms p95, the network time from the GitHub runner.
- **Changes that followed:**
  - the desk quote and its bid/ask are fetched together, kept 1 s and shown for 2 s more while one refresh runs;
  - the overview rows use the shared cache (30 s, then 2 minutes stale while refreshing).

### 2026-11-25, commit 6e124e1 (desk quote and overview share one refresh)

- **Throughput:** 200 people; 0 errors, 0 shed, no 5xx. Server load 0.05, heap 155 MB, event-loop lag about 10 ms.
- **From the test runner (p95):**
  - `/api/desk/quote/:x` 131 ms (was 2 s); the server's own p95 is 10 ms;
  - `/api/market/overview` 224 ms (was 6.2 s);
  - movers, most actives and news: the server's own p95 is 3–130 ms;
  - every API route is under its target.
- **The only miss:** the 48 KB font file at 334 ms p95 against 300 ms. That is transfer time from the GitHub runner, not server work.
- **Lighthouse:** not rerun (the previous run passed: mobile 95–98).

## Still to do

- Measure stock-card traffic by symbol to tune the initial warmup set. The active server leader now prepares AAPL, MSFT, NVDA and AMZN when platform market data is configured. Request workers share the resulting database cache. Expired or unavailable warmup entries follow the standard card path. Verify the effect under an authorized load test.
- ~~The font: 48 KB, just over 300 ms p95.~~ Done 2026-12-10 (PERF-02): 29 KB, see below.
- Run the load test through app.brightolio.com once the DNS points straight at the server.

## 2026-12-10 · A smaller first download (APP-01, Claude)

The JavaScript a browser must fetch before the app can draw a page (app.js and everything it imports up front):

| | Before | After |
| --- | --- | --- |
| app.js | 305,033 B (95 KB gzip) | 200,479 B (65 KB gzip), −34% |
| First-load JavaScript (app.js and its static imports) | 26 files, 648 KB (221 KB gzip) | 20 files, 392 KB (140 KB gzip), −40% (−36% gzip) |

- These pages moved out of app.js into lazy files that load the first time they open: Taxes (pages/taxes.js); Backtest, Bots and QuantConnect (labs.js); Scheduled trades, Text, Hotline, Android and Referrals (schedule.js); Plans and billing (billing.js); Settings with the tax settings (settings.js); and the owner's main admin tabs (admin-main.js).
- The trading pages (pages/trading.js, 120 KB, with the price ladder and the time-and-sales card) load the first time Trade, Positions, Orders, Markets, Watchlists, Calendar or the Alpaca Home opens. The hidden-frame prefetch still warms them after the first page.
- The code is the same: an extractor parsed app.js and moved whole statements unchanged. ME, CFG and the theme are read through the page kit (they change while the app runs), and lazyRoutes now calls a module's own page, so a wrapper added later (Settings, Android) cannot call itself. The text of every moved page was compared in Chromium against the old build: the same.

## 2026-12-10 · A smaller Inter (PERF-02, Claude)

The preloaded font was the only miss of the load test (48 KB, 334 ms p95 from the runner against 300 ms). `scripts/font-subset.py` (fontTools, run by hand) rebuilds both Inter files:

| File | Before | After |
| --- | --- | --- |
| inter-latin.woff2 (preloaded on every page) | 48,256 B | 28,992 B (−40%) |
| inter-latin-ext.woff2 (only for pages with those letters) | 85,068 B | 55,804 B (−34%) |

- The weight axis is limited to 400–800 (what site.css declares and the app uses; it was 100–900).
- Only the layout features the app uses are kept: tabular numbers, kerning, accents (mark, mkmk), calt, ccmp and locl. Hinting is dropped.
- Every character in each file's unicode-range is still there, so every language renders as before. The characters dropped all lie outside the declared ranges, where the browser never uses these files anyway. Yiddish and Hebrew use Rubik and Noto Sans Hebrew, which are unchanged.
- Check: the same text in 13 Latin scripts at weights 400 to 800 renders with the same line widths in Chromium, old against new. test/font-subset.test.js guards the sizes, the weight range and the tabular figures.
- At the runner's measured throughput, 29 KB is roughly 200 ms p95, under the 300 ms target; the next load test confirms it.

## 2026-12-08 · Effects on touch screens and small devices (Claude, owner request)

The turning border (`fx-beam`) animates a CSS custom property inside a conic gradient plus a blurred copy; both repaint every frame and cannot run on the compositor. On touch screens and low-end devices (`pointer: coarse`, 2 cores, 2 GB or Data Saver) the border is now still and unblurred, the shimmer and pulses stop, and the header's backdrop blur is off. Everywhere, the decorative animations pause while the page scrolls or an order is in flight. See CHANGELOG_AI.md FX-SAFE and test/fx.test.js.

## PERF-03: every page fast, and none freezes (2026-12-10, Claude)

Measured in Chromium with a 4x CPU slowdown (about a mid-range phone). Each of the 146 routes in the registry was opened from the menu, using the mock Alpaca account. The scripts are in the session notes; the numbers:

- **Time to draw:** every route draws in under 1 s. The slowest are #/dashboard (820 ms), #/portfolio (473 ms), #/positions (466 ms) and #/trade (431 ms). #/admin-keys waits for the password confirmation, as designed.
- **Longest task:** #/ofi took 216 ms, #/intel 86 ms and #/dashboard 54 ms. Every other route has no task over 50 ms.
- **#/ofi fix:** the OFI analysis (and parsing an uploaded file) now runs in a module worker (public/workers/ofi-worker.js). If no worker can start, it runs on the page as before. The longest task fell from 216 ms to 79 ms; what is left is drawing the charts.
- **Time limits:** every API call from the app (apiCall, through fetchWithin in public/shed-retry.js) now has one. Reads stop after 45 s; changes stop after 2 minutes with a message that the change may still have gone through, so nobody sends an order twice. The request is cancelled, not left open.
- **Menu (second part):** the side menu was rebuilt from scratch on every page change, because the page was part of its cache key. Now a page change only moves the highlight and opens the page's group; the menu is rebuilt only when the plan, add-ons, account or trading mode change. At 4x CPU, the app's own drawing time on a page change fell from 97 to 69 ms on #/intel and from 129 to 38 ms on #/dashboard (CPU profile, self time).
- **Formatters:** money() and money0() in public/app.js and the time column of the trade tape (public/pages/tape.js) built a new Intl formatter on every call (toLocaleString with options does that); each is now built once. The output is the same (checked for zero, negatives, NaN, strings, null and very large numbers).
- **CI budget:** test/e2e/run.mjs (npm run e2e, in release-gates.yml) now opens #/dashboard, #/positions, #/trade, #/markets, #/intel, #/strategies, #/breakout, #/ofi, #/orders and #/wealth at 1280 px and fails when a page takes over 4 s to draw or blocks the page for over 250 ms in one task. The budgets are loose on purpose: CI machines are slower and shared; they catch a freeze, not a few milliseconds.

## 2026-12-25 · The Android app speed check (PERF-05, Claude)

- **The check.** android/app/src/shots/.../Speed.kt opens Home, Markets, Activity, a stock page and Home again against the local fake API (FakeApi.kt). For each screen it measures the time until its data is in and drawn, and the API calls it made, each with a budget: 1 s and 8 to 12 calls per screen, and 6 s for the first start, which also loads the app's code on the build machine. The Android app workflow runs it before publishing or uploading to Google Play; over budget fails the run, and the table goes to the run's summary. The times are from the build machine's Java runtime, not from a phone: the check catches a screen that starts doing more work.
- **First run (local):** Home first start 1674 ms / 10 calls; Markets 420 ms / 6; Activity 203 ms / 3; stock page 205 ms / 5; back to Home 201 ms / 5.
- **What it found and fixed.** Every visit to a tab loaded everything again behind placeholders, because a screen forgot its data when the user left it. The main screens' loads (Home, Markets, Activity: account, watchlist prices and charts, news, movers, orders, alerts) now keep their last answer in memory (LoadedCache in Repo.kt, cleared on sign-out). Coming back shows it at once and refreshes quietly. Back to Home went from 8 calls behind placeholders to its data on screen at once, refreshed with 5.
- **The cold start on a phone.** android/app/src/main/baseline-prof.txt is the app's own ahead-of-time profile: Android compiles the app's code at install instead of running it interpreted on the first starts (Compose ships its own; profileinstaller installs both, also for the downloaded APK).
- **Seen, left as it is:** a new install copies the phone's watchlist to the account once, one call per symbol (6 with the defaults). It runs in the background and doesn't hold up the screen.

## 2026-12-27: when a data provider hangs (FREEZE-04)

- Test: a local server whose data provider accepts requests and never answers, opened over HTTP/2 as in production. Before: /api/market/overview 42 s, /api/stock/:symbol/card 39 to 43 s, /api/desk/quote 44 s, others 30 s. After, once the outage is 25 seconds old: 113 of 136 member pages settle within 9 s; the slowest are /api/desk/quote and /api/market/overview/world (16 to 24 s, in the background).
- Those two were fixed on 2026-12-28 (FREEZE-03, below).

## 2026-12-28: the quote and the market lists while a provider hangs (FREEZE-03)

- `sharedSoon` (src/core/shared-cache.js): the shared cache with one short wait for the whole load. When the source is late or down it gives the last good answer with `late: true` and its time; a load that is already late is not waited for again.
- Server times, provider hanging after a good answer. /api/desk/quote: 24.0 s, then 8.0 s before; 3.5 s, then 7 ms after. With no earlier answer: a clear 503 after 3.5 s, then at once. /api/market/overview/world with nothing cached: about 4 s.

### 2026-12-29, PRO-02 (local, headless Chrome, processor slowed 4 times)

- **Longest pause while a page loads:** dashboard 83 ms, four charts 132 ms, market overview 55 ms, workspace and watchlists none over 50 ms.
- **Indicators, 5,000 bars, full speed:** all 129 together 443 ms before, 192 ms after; slowest 168 ms before, 11 ms after.
- **A page opened before:** drawn from saved numbers about 0.15 s after the app starts.
- Not measured: a real low-end phone, and live prices during market hours.
