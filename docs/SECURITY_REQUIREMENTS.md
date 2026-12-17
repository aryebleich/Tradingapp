# Security requirements

The master plan's section 19 (docs/research/master-plan.md), mapped to what is in place. Each line points at its registry row (docs/FEATURE_REGISTRY.md, IDs SEC-01 to SEC-18), where the status is kept current. Nothing private here: no addresses, keys or account details.

| Requirement | Registry | In place | Still to do |
| --- | --- | --- | --- |
| AI spend caps | AI-01 | Every call to a per-use AI provider (Claude, ChatGPT, Grok) is checked against its monthly cap before it is sent and counted after (src/ai/usage.js: calls, tokens, estimated spend per day). Caps are $0 by default, so a key alone never costs money; a capped call is refused with the reason and the free providers answer. Changing a cap or rate is admin-only, needs the password step-up and is audited (PUT /api/admin/ai/usage). Inputs: known providers only, caps 0 to 100,000, rates 0 to 1,000 | — |
| Two-factor authentication and passkeys | SEC-01 | TOTP and recovery codes (src/core/auth.js), passkeys (src/core/security.js, WebAuthn), the site-wide "Require two-factor sign-in" switch with an admin lock-out check (src/core/mfa-policy.js), sign-in lockout and rate limits. The code step after the password (#/mfa) also takes a passkey or a recovery code (TRUST-02, 2026-12-08; before, its 6-digit numeric field could not take a recovery code). Passkey add and sign-in run in the mobile end-to-end test with a virtual authenticator | — |
| Encrypted financial information | SEC-02 | Broker keys and the key store encrypted with AES-256-GCM (src/core/crypto.js, src/core/keystore.js); passwords hashed with scrypt; HTTPS only | — |
| Secure brokerage connections | SEC-03 | OAuth for Schwab, tastytrade, Tradier, TradeStation, Alpaca; keys never shown again after saving | — |
| Fraud detection | SEC-04 | Stripe's own checks, sign-in lockout, rate limits, step-up before money moves | Alerts on unusual sign-ins and withdrawals, with a review queue |
| Account activity monitoring | SEC-05 | Sessions and sign-in history, sign out elsewhere (#/security), sign out on all devices (POST /api/auth/sessions/signout-all, audited; scheduled orders keep running) | — |
| DDoS protection | SEC-06 | Rate limits, load shedding and circuit breakers (src/core/reliability.js), the optional Cloudflare edge | Switch the edge on for the main address (owner) |
| Automated backups | SEC-07 | Daily copies of the database off the server (src/admin/backup.js) | — |
| Disaster recovery | SEC-08 | A restore path (oracle-migrate.yml, MIGRATION_ORACLE.md) | A restore drill on a schedule, with the result recorded |
| High-availability infrastructure | SEC-09 | One process per CPU core, a leader for background work, post-deploy rollback | A second server and failover |
| Real-time system monitoring | SEC-10 | The public status page (src/admin/trust.js), /healthz, the deep check and live-site workflows | — |
| Market data validation | SEC-11 | Every quote carries its source and age; stale data is flagged (src/trading/desk.js, src/market/datasources.js) | Cross-checks between two sources with an alert on a bad print |
| Duplicate order prevention | SEC-12 | Idempotency keys on broker calls, the durable order queue claims each order once (src/trading/orderqueue.js), one claim per scheduled run | — |
| Automated security testing | SEC-13 | release-gates.yml: npm audit, the secrets scan, the full test suite on every push; security.yml | — |
| User permission management | SEC-14 | Admin and member roles; owner-only pages refused by the server; per-agent permissions on MCP tokens (read, practice orders, real money; src/ai/mcp.js), stored hashed and revocable at once; each agent may have its own allowance (largest order, most per day, orders per day, symbols; checked on the server on top of the shared boundaries, editable only by its owner, audited), and one "stop all agents" switch refuses every agent order until resumed (TREND-03, audited as agent_boundaries) | Custom roles per team (E-13) |
| Regulatory reporting infrastructure | SEC-15 | Not needed while Brightolio is software only | Only with registration (Phase 6, L-MP3) |
| Market data licensing and access controls | SEC-16 | Data delay by plan (end of day, 15-minute delay, real time) in src/ai/aiplans.js; the data-source table in the registry; the dividend scanner (FEAT-01, GET /api/divscan) is sign-in only, rate limited (60 a minute), reads only whitelisted filters and sorts into parameterised SQL, shows free members the first 25 rows, and only an admin can rebuild it (POST /api/divscan/refresh) | "Delayed" on every delayed figure; licenses before paying customers see licensed data (OWN-06) |
| Subscription and billing management | SEC-17 | Plans, yearly billing, credits, Stripe Checkout and the billing portal, webhook safety (src/billing/stripe-events.js), all in test mode | Live billing waits for the owner |
| Customer support administration | SEC-18 | The support inbox and calls, texts and email in Admin | — |

## Rules every change follows

- Real money:
  - paper is the default;
  - real-money orders need step-up confirmation;
  - risk limits and the kill switch apply to every order, manual or automatic.
  - trading hotkeys (public/pages/hotkeys.js, HOTKEY-01) are off by default and never fire while the user types or while a dialog is open. On real money they need their own switch, and then every order goes through the review dialog and the server's step-up guard on /orders. Cancel all asks first; Close all uses the header's typed CLOSE confirmation, plus the password for real money. Keys exclude Ctrl/Cmd and plain letters.
  - chart drawings on the account (src/market/chartdrawings.js, CHART-01): signed-in users only, behind the CSRF guard; every query is scoped to the user's own id; the symbol and timeframe are checked against fixed patterns, and only known shapes with numeric points are stored (public/chartsync.js cleanDrawings, at most 200 per chart and 500 charts per user); saves are rate-limited (120 a minute). Pop-out windows share only a checked symbol over BroadcastChannel, same origin only.
  - the new member tools of 2026-12-07 (SCAN-02, AITOOLS-01 to 04): every route sits behind requireUser and reads only the member's own fills, positions and settings. Each is rate-limited per member: one-tap scans and scans share 30 an hour, the plain-words screener 60, why-it-matched 120, the risk checks, the coach and Your holdings today (GET /api/mybrief, AITOOLS-05) 60 each. Inputs are checked: the preset id against a fixed list, the symbol against a pattern, the screener text cut to 300 characters, the AI answer kept only where it names a known filter with numbers, and the risk settings 5 to 100%. News links go through H.safeUrl, and every page string is escaped. The after-close risk message goes only to members who turned it on.
  - Watch in plain words (AITOOLS-06, #/bots/agents): the text is read in the browser into a price alert or an alert-only scanner rule, and saved through the existing POST /api/alerts and POST /api/scanners, so their limits and the rule compiler's checks apply; it can never place an order. POST /api/alerts now rejects bad input with 400: the symbol must match the ticker pattern, the side must be above or below, and the price must be over 0 and under 10 million (before, any value was stored).
  - the price ladder (public/pages/ladder.js, LADDER-01) never sends an order: a click only fills the ticket's side, type and limit price through its own controls, and the order still goes through Review, the confirm and, on real money, the server's step-up. Prices are numbers from the quote, rendered as numbers; the ladder holds still under the pointer so a click never lands on a moved row.
  - toasts and other client effects (public/fx.js) escape every value they show and only link to the app's own pages.
  - members' own Daffy keys (GIVE-02, GET/POST/DELETE /api/wealth/daffy): signed-in members only; the key is checked with Daffy, stored AES-256-GCM encrypted in the member's settings, never returned (only its last 4 characters), used for GET calls only, and deleted on Disconnect. The Daffy cache is keyed by a hash of each key, so answers never cross members. Connecting is rate-limited (10 tries an hour per member) and audited.
  - overnight orders (NMS 23/5): an extended-hours Alpaca order is refused when the asset is not overnight_tradable or is overnight_halted, in both order paths; the nightly asset sync uses the platform's own keys and reads only.
  - the Senate eFD reader (I-03S) sends no account data; HTML from the Senate site is reduced to text before it is stored, and the page escapes every value.
- Messages to members (SEC-20, AL-15):
  - every real-money order and every new API key or AI-agent token sends a receipt; a token is never in a message;
  - the in-app inbox returns only the member's own messages, keeps links inside the app (#/...), escapes all text, and is rate limited (120 a minute).
- Dividends received (DIV-01): the Alpaca keys stay on the server (environment, Admin → Keys or the member's encrypted connection) and go only in the APCA-API-KEY-ID / APCA-API-SECRET-KEY headers; logs carry counts, ids and Alpaca's message, never a key. GET /api/divtrack and POST /api/divtrack/refresh need a session; a member reads and refreshes only their own account (any other source is 403), the site account only an admin; refresh is 4 a minute (CSRF header like every POST). Deleting an account deletes its dividends (user_id).
- Strategy stop orders (FIX-11): the momentum breakout places its resting stop orders on the paper account only; the runner reads and cancels them by order id and user id together, so it never touches another member's orders.
- Freeze reports (SEC-21): POST /api/client-perf takes counts and times by page only (no text, no user or address kept), from signed-in members, 6 a minute, at most 8 KB; only an admin can read them.
- Owner switches: the legal gates (LEGAL_REVIEW.md L-MP1 to L-MP4, L-DAFFY, L-INV1 return estimates, L-INV2 fund picker and L-LIVE1 strategies trading real money, L-DEV1 card funding on the trading terminal) stay off until the owner turns them on (no separate sign-off step since 2026-12-09). Turning one on asks for the owner's password and is recorded in the audit log.
- Secrets:
  - never printed, logged or committed;
  - checked only by their prefix and length.
- Per-use AI billing has a $0 cap until the owner raises it.
- The repository is public: nothing private goes into it.
- Guards that name protected files by path follow those files when they move:
  - Grok's patch check refuses changes to the key store, the keys catalog and the encryption module (scripts/ai-grok.mjs `FORBIDDEN`, now matching src/core/);
  - CI runs every suite when the database module changes (scripts/ci-select.mjs).
  - test/code-structure.test.js checks both guards, and checks that every src/ path named in workflows, deploy files and package scripts exists.
  - Modules move only with `npm run move` (docs/CODE_STRUCTURE.md). Between 09ca2e9 and b2fe239 (2026-12-03) the Grok guard did not match the moved encryption module; no AI loop run started in that window.
