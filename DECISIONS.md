# DECISIONS.md

> **Update 2026-11-16:** the feature flag system was removed and the flagged features are permanently on (CHANGELOG_AI.md). Rows below that mention a flag describe the earlier design.

## 2027-01-01 · Practice orders keep market hours (E-13, E-14, Claude)

- Waiting practice orders fill only in regular hours unless the member ticks the box. Practice that fills at night at yesterday's close teaches something a brokerage never does.
- Market orders on the practice account still fill at any hour, so a new member can try one in the evening. The ticket already says so.
- No fill without a fresh bid and ask outside regular hours: the last price can be hours old.

## 2027-01-01 · Real money for the AI Portfolio Manager: Alpaca only, off until the owner turns it on (AIM-02, Claude)

- The owner asked for it. It is a second, separate portfolio with its own book, so simulated and real results never mix.
- **Alpaca only.** It needs shares in fractions, limit orders and an order ID of its own. The other linked brokers take whole shares only or report orders differently, and SnapTrade brokers need the member's confirmation for every order.
- **The 10% is of the whole account** and counts what it holds plus its open orders. Above it by more than a twentieth, it sells down. It pays only with cash that is there.
- **A difference between its records and the broker stops it** instead of being corrected by a guess.
- **Turning it off sells nothing.** The member decides about the shares.
- **AI sign-in:** only OpenRouter offers other sites a sign-in that gives a usable key. Claude doesn't allow it for other sites; no such offer was found for ChatGPT, Gemini, Groq or Grok. They use a key.

## 2027-01-01 · The AI Portfolio Manager decides by code; the AI can only say no (AIM-01, Claude)

The owner's 130 rules are limits, and a language model can't be trusted to keep a limit. So the plan, the score, the size and every check are arithmetic in src/aim/, and the AI reads only companies that already passed. It can stop a purchase and never make one. The book is simulated and has no code path to a broker, so a real-money version would be new work with its own review, not a switch.

## 2026-12-16 · The Oracle database only, Turso removed (owner)

Turso refused every read from 2026-12-01 to 16, so the scheduled merge of the data from before November 22 never ran. The owner chose to go on with the Oracle database only. The Turso code is removed (the scheduled merge, the merge steps and scripts, the pending flag and banners); this supersedes OR-14's "the old data is merged in after Turso's reset", OR-17, and OR-19 to OR-26. Nothing is deleted at Turso: the old data stays there, unreadable. `@libsql/client` stays as the SQLite driver, and `DATABASE_URL` stays for a self-hosted libSQL server (deploy/k8s), but `oracle.yml settings` drops it on the Oracle server.

## 2026-12-09 · No legal sign-off step (owner)

The owner asked to remove the sign-off system. Nothing waits for a legal sign-off any more: OWN-04 is closed, legal-flagged registry rows count as buildable gaps, and the Admin → Security → Legal gates card no longer asks for a signed review. Kept on purpose: each real-money switch (copy trading with real money, paid trade ideas, advice and the performance fee, per-trade broker pay, Daffy giving) stays off by default and needs the owner's password to turn on, with an audit entry, because switching them on moves real money; removing the switches would mean either deleting those features or turning real money on for everyone. LEGAL_REVIEW.md stays as notes.

## One design system (2026-12-03, Claude, UX-02)

- DS-1: one token source, src/core/design-tokens.js, generated into theme.css and site.css; no other stylesheet may define a colour token (test/design-tokens.test.js).
- DS-2: one brand: the blue-to-teal "professional palette" the public pages already used, now in the app too (it was indigo/violet). Light accent #1d4ed8 (one step darker than #2563eb, which failed AA on tinted nav and link surfaces in the page gate).
- DS-3: paper and live get their own colours; the home demo says "Sample data" in the paper colour instead of a pulsing green "LIVE".
- DS-4 (home): the top bar that repeated the headline is gone; its two sentences moved to the closing band (the homepage golden-sentences test keeps every sentence). The hero's email button is the filled primary. Phone tap targets are 44px.
- DS-6: every control on phones is at least 24 px (WCAG 2.5.8 minimum; 44 px stays the goal for primary actions). Re-baselined: the taller controls move some phone disclosures 111-181 px down, all present.
- DS-5 (page gate): re-baselined. The colour change is visual only; on phones the FAQ and other rows are taller, so disclosures sit 120–150px lower, all still present.

## Prices set by hand in Admin (2026-11-27, Claude, PRICE-01)

- PAUSE-01 (2026-12-22): a paused day blocks opening orders, never a sell of something held or a buy-back of a short; when the positions can't be read, a sell goes through and a buy does not. Rebalances skip the whole day, so nothing is sold without its replacement being bought. Orders the member approves or starts by hand carry `byHand` and still run. If earnings dates can't be read, nothing is paused for them, and the page says when they are missing. The Fed's 2027 dates are its calendar as revised on November 12, 2026 (no decision in October; December moved to November 16-17).
- LOOK-01 (2026-12-22, the owner asked for a 2027 look): the change is one block at the end of public/layout.css, so it can be removed in one piece. Home's key numbers are one strip led by the account value; tables are flat lists on wide screens; symbols are bold text instead of blue underlined links. No text, control or disclosure was removed. WATCH-01: new lists are saved on Brightolio for everyone; lists already at Alpaca stay there and show beside them.
- PLAN-01 (2026-12-22, the owner's order): one paid plan for now. Pro is $9.00 a month and has everything Elite and Ultimate had; those two and Institutional are hidden, not deleted (ONE_PLAN in src/billing/sale.js). No yearly price was given, so none is offered. The $9.00 was entered once by the server as a dated, audited price row, only because Pro had never had a price; Admin → Prices stays the only place to change it (PR-1). The Stripe live switch was left to the owner: it starts real charges and needs the live key and the password. The plan list now says 50 scanners and 25 AI agents, the real limits, where it said "Unlimited".
- PR-1: no plan or credit price is in the code any more. src/billing/prices.js keeps every price the owner enters in Admin → Prices: the item (each paid plan by month and year, Institutional's "from" price, each credit pack), the amount, the currency and the date it takes effect. Each change is a new row, so the history stays. PLANS.monthly, yearly and currency (src/trading/fees.js) and each credit pack's price read the price in force. Without one, the plan or pack shows "Price not set yet" (Institutional: "Price on request") and can't be bought. Checkout refuses an unpriced plan (checkPlanPrice). Stripe setup skips unpriced plans and uses each price's currency. The homepage reads the same data from /api/public/prices. A change needs the password step-up and is audited (price_set). This replaces MP-3's prices in the code; MP-3's ladder stays in docs/research/growth-plan.md as a proposal.
- PR-2: "Stripe live" is a switch in Admin → Prices, off by default. While it is off, a live Stripe key is refused even in production, so nothing is charged until the owner switches it on (stripe_live_changed is audited). The other two guards were already in place and stay as they were: live-money trading needs the member's own opt-in and step-up, and messages are only simulated until the owner adds a provider key. So the real email/text "switch" is the provider key in Admin → Keys.
- PR-3: tests that need prices enter them through the same setPrice the Admin page uses (test/prices-fixture.js), so the app code never carries one.
- PR-4 (page gate): a fresh server has no prices, so the baseline of the homepage, Plans & billing, Money & fees, the README overview and the AI team page now shows none. Re-measured after review.

## Loop autonomy (2026-11-27, Claude, LOOP-01)

- LA-1 (GitHub settings, checked through the API): auto-merge is on, squash merges are allowed, merged branches are deleted, and main has no branch protection or rulesets, so none of these block the loop. The Actions workflow permissions ("Read and write" and "Allow GitHub Actions to create and approve pull requests") could not be read or changed from here: the session's proxy refuses that path, and GitHub never gives a workflow's built-in token the administration permission those settings need. This is the single blocker, listed as OWN-08. Until then, a run that GitHub refuses a pull request no longer fails: it pushes the task branch and starts release-gates.yml on it, which merges the branch into main without a pull request once every gate passes. A second GitHub rule stays: the built-in token can never push changes to `.github/workflows/`, so a branch that edits a workflow is merged by a run with workflow rights (Claude Code, Codex or the owner).
- LA-2 (no owner-approved gate): OWNER_PATHS, OWNER_WORDS and needsOwner are gone from scripts/ai-loop.mjs, the approval step is gone from release-gates.yml, and AGENTS.md no longer has the exception. Every change, workflow and billing changes included, merges and deploys once the gates pass. Real money stays protected by the product itself: Stripe test mode until the owner switches it live in Admin, live trading and real emails or texts off behind Admin switches, and prices only from Admin → Prices.
- LA-3 (Owner later): the owner's items (OWN-01 to OWN-08) are in one "Owner later" section. None of them blocks a task; each only turns on something that stays off until then.
- LA-4 (Unfinished tasks): `npm run ai:status` rebuilds an "Unfinished tasks" table at the top of AI_HANDOFF.md. It lists active, paused and blocked rows and ready rows whose newest hand-off isn't done, with owner, branch, last update and next action, and `--check` fails when it is stale. Every session continues its first row.
- LA-5 (batch pull requests): Grok and Codex collect open task branches into `BATCH-<date>: open tasks`, listing `- <ID> #<n>` lines (scripts/ai-batch.mjs). After the merge, .github/workflows/batch-close.yml closes only the listed, still-open sub-pull-requests, with a link, and deletes their branches. The description reaches the script through the environment, so it can't inject shell commands.

## Master plan (2026-11-26, Claude, MP-01)

- MP-1 (documents, no copies): the master plan is saved as given in docs/research/master-plan.md, with a note at the top that its prices and revenue figures are proposals to test. Of the eight documents it suggests, only four were missing and are new: docs/MASTER_ROADMAP.md, docs/FEATURE_REGISTRY.md, docs/SYSTEM_ARCHITECTURE.md and docs/SECURITY_REQUIREMENTS.md. The rest map to what exists: AI_HANDOFF.md (the board) and ai/status.json (CURRENT_STATUS), AGENTS.md (DEVELOPMENT_RULES), and docs/research/growth-plan.md, which now holds the one revenue strategy (its "Revenue" section merges the plan's revenue table). All are linked from AGENTS.md, the README overview (src/admin/readme-overview.js "Plan documents") and the paste-in prompts.
- MP-2 (the registry): one row per feature of the plan's 19 sections (287 rows), each checked in the code: status (done, partial, missing), where it lives, what is missing to be professional, the product, the plan tier, a flag (legal, licensed, delayed, member) and value/effort (1–5 each). The summary and the 20 biggest gaps are generated by scripts/registry.mjs so they can't drift; gaps leave out legal and licensed rows, which wait for a sign-off or a license. test/feature-registry.test.js fails when a route (from CORE, NAV, HUBS, ADMIN_GROUPS, BIZ_NAV and lazyRoutes in public/app.js) or a public/pages file is not listed, when a listed route is gone, when a row is malformed, when a legal row is missing from LEGAL_REVIEW.md, or when the summary is stale. Trade-off: statuses are a judgment from reading the code; a row can be corrected by any assistant with a pointer to the file.
- MP-3 (one price ladder): Starter (Free) $0; **Pro $14.99** a month ($149 a year); **Elite $39.99** ($399); **Ultimate $89.99** ($899); **Institutional from $499 a month** on an annual contract, sales-led with no self-serve checkout yet. It replaces $53, $109 and $320. Reasons:
  - The research (docs/research/pricing.md, Option C) recommends Pro $12–15 and Elite $39–49. Pro sits next to TradingView Essential ($14.95), the price a retail trader compares first. Elite sits next to TradingView Plus ($34.95), with automation and AI on top. Ultimate stays below TradingView Premium plus a bot platform.
  - The master plan's $19.99 / $49.99 / $99.99 are, in its own words, proposals to test. Its average of $49 per paying member is reachable with this ladder through Elite, Ultimate, credits and Institutional, without a higher entry price that would slow conversion on a brand-new product.
  - The app's names stay (Starter, Pro, Elite, Ultimate). Members, Stripe products, the "Unlock with ..." labels and the Yiddish translations already use them, and renaming would make "Pro" mean a different plan. The master plan's Plus, Pro and Elite map to Pro, Elite and Ultimate, and the registry's tier column uses the app's names.
  - Yearly is about 10× monthly (two months free), as before. The credits (monthly allowances 100 / 1,000 / 3,000 / 10,000, packs of 500 for $5, 3,000 for $25, 12,000 for $80) are unchanged and still cheaper inside a plan than in packs.
  - Consistency is enforced by test/price-ladder.test.js (the plan table, the revenue strategy, the homepage, the labels and the credits).
  - Stripe stays in test mode. Nothing live changes. Checkout now refuses a saved Stripe price whose amount no longer matches the plan (checkPlanPrice in src/billing/stripesetup.js), so after this change test checkout waits until the owner runs Admin → Money & fees → Stripe → Finish setup, which creates the new test prices and retires the old ones.
  - **Before going live, the owner approves:** the four prices above, the Institutional "from $499" line, and running Finish setup with the live key.
- MP-4 (legal and data gates): four switches in Admin → Security → Legal gates (src/core/legal-gates.js), all off until the owner signs off (OWN-04). They are L-MP1 copy trading with real money, L-MP2 paid trade ideas, L-MP3 personalized advice and a cut of trades, and L-MP4 per-trade broker pay. Turning one on needs the password step-up and writes `legal_gate_changed` to the audit log. Where adviser mode already guarded something (automatic real-money copies of channels, shared Playbooks and ready-made strategies, the performance fee), the gate is added on top, so both are needed. The partner commission on Broker API orders is now added only with L-MP4 on. Nothing paid exists yet for L-MP2, so its gate is the switch future listings must check. Free sharing, paper copies and trade-by-trade approval stay open. Data that needs a license is flagged `licensed` in the registry, and its Data sources table records each source and its terms. Free and allowed sources are used first (SEC EDGAR, FINRA's free files, the congressional disclosures, the member's own broker), and delayed data is labelled delayed (registry SEC-16 tracks the labels still missing).
- MP-5 (the queue by phases): new rows in AI_HANDOFF.md by the master plan's phases, highest value first, each with a done-when line, a suggested assistant and a registry link. Phase 1: APP-02, AI-04, DATA-01, CHART-01, HOTKEY-01. Phase 2: SCAN-01, SCAN-02, ALERT-01, JRN-01, FUND-01, next to the existing FEAT-01..03. Grok: RES-04 and RES-05. A new board state, `later`, holds later-phase and low-value rows (OPT-01, TAPE-01, REPLAY-01, SOC-01, ACAD-01, ENT-01, MKT-01, NATIVE-01, and the older internal rows TICK-01, AI-02, AI-03, CHAT-04, QA-01, PARTA-1, APP-01, PERF-02, DEV-01). The loop never picks a `later` row, so about 20 rows stay ready. REV-01, REV-02 and TRUST-01 are done (the status page already existed). New owner items: OWN-06 (data licenses) and OWN-07 (approve the prices, then Stripe live).
- MP-5b (page gate): the page footer is no longer failed for moving down. It always sits at the end of the page, and it moved whenever the content above grew (the AI work board grows with every hand-off). Its presence, visibility and readability are still checked (test/layout/compare.mjs, `footer` from run.mjs).
- MP-6 (apps: the installable web app first): one installable web app serves iPhone, iPad, Windows and Mac now (Safari "Add to Home Screen", Edge and Chrome "Install"), next to the existing Android app. A native iPhone app or a desktop wrapper (Electron, Tauri) would add three builds, store reviews and fees for little gain today, so it is the later row NATIVE-01, taken only if the web app falls short (for example widgets or background refresh). Push uses standard Web Push with VAPID, built on node:crypto with no new dependency (src/messaging/webpush.js). The keys are made once and kept encrypted in the key store. Push is opt-in per device and per kind, free, and links only to Brightolio pages. Offline, the service worker keeps only the app page and the member's watchlists, marked offline, and signing out empties that copy. Trading needs a connection.
- MP-7 (AI evidence, AI-04): every AI answer carries an `evidence` block from one helper (src/ai/ai-evidence.js): the data it used in plain words, its cited sources (web links only), a confidence level and a fixed "not investment advice, no AI or strategy can promise a profit" line. The confidence comes from what the answer was built on, never from the model's own claim: high for two or more current data reads, medium for one, low for a general answer. Answers from plain rules are at most medium. The chat, stock summaries, "Why your P/L moved" and the AI tools carry it now; picks, signals and the options strategist follow in AI-04B.


## Part A (2026-11-24): product, money, AI and admin

### A2: language at Get started, applied at once and saved to the account
- A-2.1: The language is chosen on the first Get started screen as large buttons, one per language the app has (English, English in plain words, Yiddish, and the other translated languages). The same choice is in the top bar and in Settings.
- A-2.2: The browser's language pre-selects a choice when the app has it ("ji" counts as Yiddish). Otherwise English. Detection never picks "English in plain words".
- A-2.3: Switching no longer reloads the page. The translator remembers each text node's English original (and each translated attribute), so switching back restores it exactly and switching to Yiddish turns the page right-to-left in place.
- A-2.4: The choice is saved to the account (`pref:lang`, validated against the list of languages the app has). At sign-in the saved account choice wins over this device's choice. Trade-off: a language picked on a new device before signing in is replaced by the account's choice after sign-in.
- A-2.5: "English in plain words" is offered as asked, but it only switches the page direction and keeps the standard English text. The plain-word copy for the rest of the app is not written yet, and the entry says so in the code. This is a known gap, not finished work.
- A-2.6: The sign-up page does not have its own chooser yet. The Get started page (the first screen) does, and the top bar and Settings keep the same choice.

### A5: one private overview, public files checked
- A-5.1: The private overview is the existing Admin → README, which is stored encrypted in the database and rebuilt from the code (src/admin/readme-overview.js, src/admin/readme-auto.js). Building a second store would duplicate it, so the tab is now called Overview and nothing new is stored in the repo.
- A-5.2: The AI rebuild of the overview after each push (asked in A5) is not built in this step. The code-built overview already regenerates on every deploy and on each open, which covers "only what is active now" without a model. An AI polish step needs a provider key in CI and is left for later, gated behind that key.
- A-5.3: Outdated top-level files moved to docs/archive/: AUDIT, BUG_REPORT, COPY_CHANGES, DESIGN_DECISIONS, LAYOUT_TEST_RESULTS, NEEDS_REVIEW, PLAN_GROWTH, STRUCTURE_AUDIT. Code comments that name them now point there. ASSUMPTIONS.md, FEATURES.md, PRO_REVIEW.md, LEGAL_REVIEW.md and COMPLIANCE_REVIEW.md stay at the top, because code and tests refer to them as live documents.
- A-5.4: A scan of the public top-level documents for server addresses, sslip names, Oracle references and personal emails found nothing.

### A6: ranked setup list
- A-6.1: The list is built from the existing setup check (the names and on/off state of each setting) by src/admin/setup-tasks.js. Values are never part of it.
- A-6.2: Ranking: blockers (ENCRYPTION_KEY, persistent storage, admin email, Node version, the Alpaca market data key, email reset-password keys, the sender domain) first, then revenue and user growth (Stripe, Google sign-in, broker and Alpaca connect), then quick wins, then nice-to-haves. Within a tier, the quicker tasks come first. Done tasks sort last.
- A-6.3: Each open task has a "Do it" link to the admin page that changes it. The page no longer says "from Render": it describes the Oracle server and Admin → Keys.
- A-6.4: Not done in this step: the setup assistant inside the admin AI chat (it needs the chat's tool layer and step-up confirmation, see A6 in the brief). The ranked list it will use is ready (nextTasks in src/admin/setup-tasks.js).

## Admin AI, smart and complete (2026-11-24)

### Part 1: the chat crash and ChatGPT as a provider
- AI-1.1: The crash came from the chat page replacing its whole message form when no model was listed, then setting handlers on the removed Stop button. The form is now kept; the message is shown above it and the box and Send are disabled. Every element lookup returns an empty stand-in when missing, so no handler can throw on null. When /status fails the page shows the real error with a Retry button.
- AI-1.2: OpenAI is a full provider (src/ai/llm.js): id openai, "ChatGPT (OpenAI)", base https://api.openai.com/v1, key OPENAI_API_KEY (already in the key catalogue), streaming, tool calls and JSON output, and it is listed in the chat config.
- AI-1.3: The model comes from OPENAI_MODEL. When it is not set, the newest chat model that the key can list (GET /v1/models, cached 6 hours) is used. Reason: the OpenAI changelog could not be read from this environment (DNS failed), so no model name is hard-coded that might be wrong or retired. The owner can pin one with OPENAI_MODEL.
- AI-1.4: Parameters: max_completion_tokens instead of max_tokens; no custom temperature (reasoning models accept only the default; the default is fine for every model). A 400 that names a rejected parameter is retried once without it.
- AI-1.5: Errors: 401 names OPENAI_API_KEY in Admin → Keys without showing the key; insufficient_quota says the account is out of credit (not a rate limit); other 429s say rate-limited; other statuses pass the API's message through redacted. OpenAI's messages are not rewritten by the shared "key refused" wrapper.
- AI-1.6: Redaction: the streaming path for OpenAI-compatible providers now redacts system and message text too (it did not before). OPENAI_BASE_URL (not a secret) exists only so tests can use a fake server.
- AI-1.7: Not verified here: the chat page's no-model state in a real browser (it needs a signed-in admin on the live site). It is part of the live check.

### Part 2: the system picks the best AI for each need (partly)
- AI-2.1: The model catalogue is src/ai/catalog.json: strengths, tier, memberData (may the provider receive member data), free or paid, and prices. Prices are null where they are not verified: the router then treats the model as mid-cost and says so in the code. I did not check current prices or each provider's terms this session (the web fetch that would have checked OpenAI's pages could not reach the host). Those values must be verified before the cost limits (Part 3) rely on them.
- AI-2.2: Free tiers default to memberData false, because their terms usually let the provider use prompts to improve its models. Paid providers default to true only where their API terms say so; the owner should confirm this per provider before member data is sent to a new one.
- AI-2.3: Classification is by rules first, in order: image, code, translation, summary, structured data, a calculation (numbers, %, $), a long text, reasoning words, a short question, then general. The tiny-model check for unclear cases is not built; a general question simply gets the best fit.
- AI-2.4: Scoring: fit for the need (a model listed for the need scores far higher); hard needs (reasoning, coding, long, finance) favour strong models, the other needs favour small ones; a strong model is kept back from easy needs; free models get a bonus for easy needs and only +1 for hard ones, so a hard task keeps the strong model; unknown prices get a small caution penalty.
- AI-2.5: Health comes from the last real calls: a provider that refused its key or ran out of quota (401, 402, 403) is skipped for 15 minutes; a 5xx is skipped for 5 minutes; a 429 is only ranked lower. Fallback inside a request is the existing chain in src/ai/llm.js.
- AI-2.6: Member data: the chat sends member: false (it has no member data flag yet). When a feature sends member data, it must pass member: true, which removes providers that may not receive it. Other AI features still use the existing chain and are not yet routed; that is the next step.
- AI-2.7: Chat: "Auto (best for each message)" is first and the default when at least one real provider has a key. Under each answer: which model answered, why, and the token count. "Retry with a stronger model" uses Claude, then ChatGPT. Per-feature fixed models and cost caps are not built yet.
- AI-2.8: Decisions are recorded (last 200) and shown in Admin → AI → Routing with the rules, the privacy rule per provider, which models answered and how often they finished (from real chat replies).

## OpenAI: active provider, key checks, and the webhook receiver (2026-11-24)

### Part 1: the keys are in the right place
- OAI-1.1: I cannot read the saved values from this environment (they are encrypted on the Oracle server, and only prefixes may be looked at). So the check runs where the keys are: at start, the key store moves any value saved under an API-key name that starts with whsec_ to its signing-secret name (OPENAI_API_KEY → OPENAI_WEBHOOK_SECRET), once; it only logs names. A value already in the signing-secret name is not overwritten.
- OAI-1.2: Saving a value is checked by prefix: a whsec_ value is refused in an API-key field, and an sk- value in a signing-secret field, each with the name it belongs in. Other providers' formats (for example sk-ant- and gsk_) are not refused, because their prefixes are not the same rule.
- OAI-1.3: Warnings: if the OpenAI API key is missing (or was a signing secret), Admin → Keys and Admin → AI show the exact message from the brief. A missing signing secret is also reported. The API key is never sent to OpenAI when it starts with whsec_ (src/ai/llm.js).
- OAI-1.4: OPENAI_WEBHOOK_SECRET added to the catalogue (group AI, optional).

### Part 2: OpenAI as the active AI
- OAI-2.1: The active provider is stored as AI_PROVIDER in the key store (Admin → AI → Active AI provider), so it applies at once with no restart. "Automatic" removes it. Choosing a provider without a key is refused.
- OAI-2.2: When set to openai and the key is real, OpenAI is tried first; the next provider with a key answers when it fails (the existing chain in src/ai/llm.js). Automatic keeps the free providers first, as before.
- OAI-2.3: The router prefers the active provider by +4 where it lists the need (never where it is weak), and the admin chat marks it "(active)".
- OAI-2.4: I did not set the active provider on the live site myself: that is part of the post-deploy steps, which need the live server.

### Part 3: the webhook receiver
- OAI-3.1: POST /api/webhooks/openai is registered before the API router, so it has no login and no CSRF check, and reads the raw body.
- OAI-3.2: Standard Webhooks signing is checked by hand (webhook-id, webhook-timestamp, webhook-signature; HMAC-SHA256 of "id.timestamp.body" with the base64 key after whsec_). I did not use the openai SDK's unwrap: the SDK is not a dependency here, and the manual check is short and tested. Events older than 5 minutes are refused with 400; a bad signature is 400; several signatures (key rotation) are accepted if one matches.
- OAI-3.3: Each event id is stored once (openai_events); a repeat is answered as a duplicate. The answer goes out before the work, which runs after it.
- OAI-3.4: response.completed fetches the response and finishes its job (and the waiting chat answer; the owner is told if they asked). response.failed/cancelled/incomplete mark the job failed with the reason, and the chat answer offers Retry. batch.completed downloads the results file into the job; batch.failed/expired/cancelled mark it and tell the admins.
- OAI-3.5: "Run in background" in the admin chat starts a background response (store on, background mode) and shows a waiting note; it completes through the webhook.
- OAI-3.6: Admin → AI shows the webhook address, whether the secret is set, the last event, the last refused signature, failures, and recent events. The "send a test" step is done in OpenAI's dashboard, which the page explains.
- OAI-3.7: Not built: a batch submission UI (the batch handling is in the receiver; nothing in the app starts a batch yet).

## Seven phases (2026-11-24)

### Phase 1: keys on the Oracle server, managed from Admin

| # | Decision | Reason |
|---|---|---|
| KS-1 | **A `secrets` table in the app's SQLite file**, one row per key: the value encrypted with AES-256-GCM under `ENCRYPTION_KEY` (the existing `encrypt()`), the last 4 characters, who changed it and when, and the last test. | One place on the server's own disk, included in every backup, unreadable without the master key. |
| KS-2 | **`secret(name)`: the key store first, then the environment.** A saved key is also written to `process.env`, so the many places that read `process.env` directly see it at once; every worker re-checks a version (count and newest change) every 3 seconds. | Live in every worker with no restart or redeploy, without rewriting hundreds of reads in one go; new code calls `secret()`. |
| KS-3 | **`ENCRYPTION_KEY` and host settings never go in** (also the database settings and Node's own options). | The master key cannot encrypt itself, and a bad host setting from a browser could lock the app out of its data. |
| KS-4 | **Values never reach a browser**: Admin shows the last 4 characters of secrets (plain settings such as addresses in full). The old `.env` export of real values now answers 410; the old masked view showed the first 3 characters too and now shows the last 4 only. | As asked: entered once in a password field, never shown again. |
| KS-5 | **Admin plus step-up for all of Keys** (the existing 15-minute password and 2FA unlock of Admin → Database), also for the older save, import and Stripe setup endpoints. One audit entry and one owner email per change; the email never holds the value. | Keys are the most powerful thing in Admin. |
| KS-6 | **Test calls** are read-only requests to each provider (a list of models, the account, one quote); the answer is scrubbed of the value. | A real check without side effects. |
| KS-7 | **"Copy to the server .env"** writes an encrypted request on the data volume; the host's update script decrypts it inside the app container and pipes the lines into `migrate.sh set-env` with no restart. Not through the `oracle-migrate` workflow input. | Workflow inputs are visible in a run's details, so a value must never pass through one; this reuses the same set-env step on the server. |
| KS-8 | The older encrypted blob of saved settings (`site_settings.env`) is moved into the table once at start. | Nothing saved earlier is lost. |

## One disclaimer, the mobile website, the Android app (2026-11-23)

| # | Decision | Reason |
|---|---|---|
| D-FOOT-1 | **The `<footer>` in public/app.html is the app's only copy** of the legal links and disclaimer, signed in and out, desktop and phone, with every rule for it in layout.css (hidden until the app knows who is signed in, never in popouts, above the tab bar with the safe area). The menu's `.navfoot` and the sign-up page's repeated sentence are gone; the sign-up page keeps its risk and security links. | Three style sheets fought over it (theme.css hid it, layout.css showed it, styles.css set it again) and the menu built a second copy, so signed-in users saw it twice. One copy in one place cannot drift. |
| D-FOOT-2 | Guarded twice: `test/footer.test.js` (no second copy in any app source, footer rules only in layout.css) and the mobile suite (the disclaimer counted on every page in the browser, signed in and out, English and Yiddish; hidden copies count too). | A source test catches a copy before it ships; the browser test catches one built at run time or translated. A hidden copy is one CSS rule away from showing twice. |
| D-MOB-1 | **44 px for the app's own controls** (header, tab bar, menu, the title's "i" and gear, page tabs) on phones and on every touch screen (`pointer: coarse`, so a phone held sideways too); fields 16 px on touch screens; checkbox rows 44 px on touch screens only. Page content keeps the theme's sizes (D-13). | These are the controls used on every page. Growing all content buttons pushed disclosures 100–290 px lower (D-13); touch-only checkbox rows leave desktop layouts and the golden gate (mouse) unchanged. |
| D-MOB-2 | Phone header: icons only; the connection badge leaves it except its **LIVE** warning; the owner's "View as" picker shows only while in use. | At 375 px the header ran off the screen (search and theme cut off). The mode button already says paper or live; a real-money warning must stay in view. |
| D-MOB-3 | The background-loading card sits under the side menu and above the tab bar on phones. | It covered the menu's last items. |
| D-MOB-4 | **Mobile suite** `test/e2e/mobile.mjs`: 6 phone sizes (360–414 portrait, 740 landscape), dark and Yiddish on two, plus the phone flows; its own CI job. `--base URL` is read-only (no account created; signs in only with the SMOKE test account), run by `live-mobile.yml`. Small targets inside page content are reported, not failed. | Every page and the main flows on real phone sizes in every push; the live check can never change data or write to a customer. |
| D-MOB-5 | **One minified style sheet** for the app page (built at start with the JS bundle), and `html.was-in` when the page request carries a session cookie (only its presence is read), so the header and menu hold their place from the first paint. | The dashboard's mobile score was 88–89: three render-blocking unminified sheets and a 0.074 layout shift on every load. Now 90 (sign-in 95), accessibility and best practices 100. |
| D-MOB-6 | The "i" joins a page's title as soon as the title is drawn, not after the page's data. | On a slow phone Research and Compare had no "i" for 8+ s (it also failed CI before this work). |
| AN-1 | The Android app talks to **https://app.brightolio.com** whenever `APP_URL` is empty, Render or sslip (the variable still holds the Render address). | The main address, served by the Oracle server; the old fallback was the raw server address and the default the Render one. |
| AN-2 | A **503 with `shed`** is retried quietly up to 3 times (Retry-After, max 8 s, growing), then a calm note with Try again; same rules and wording as the website, unit-tested. | The server refuses only non-critical calls and a refused call did not run, so a retry never doubles an order. |
| AN-3 | The disclaimer and the four links appear **once in the app** (More → About), worded exactly as the site's footer; a JVM test reads app.html and fails on a difference or a second use. | Same wording everywhere; the old app text named one broker and differed from the site. |
| AN-4 | Edge to edge with safe-drawing insets on every screen, Back returns to Home first (and cancels two-factor), wrapping chips at large font sizes, Try again when offline. | Android 15 draws apps edge to edge; without insets the sign-in screen sat under the status bar and the keyboard covered fields. |
| AN-5 | **Google Play upload only on a manual run with "Upload to Google Play" ticked**; pushes build, run the unit tests and refresh the APK download. | Nothing should reach Play by accident from an ordinary push. |
| D-DEP-1 | **Live verification uses the main address** (https://app.brightolio.com) when `APP_URL` is empty, Render or the server's direct address. Only `/healthz` and `/internal` calls (deploy.yml, the scheduler) keep the direct address. | The server answers pages on its direct address with a 301 to the main one, so the smoke test failed every check and rolled back every release to one old image. |
| D-DEP-2 | **A rollback that does not help is undone**: if the previous version fails the same smoke test, the new version goes back in and the run fails for a person to look at. | A broken check, address or outside service must not keep old code running silently for hours, as it did here. |

## Finishing the move to Oracle Cloud (2026-11-23)

Supersedes OR-12 (no rollback to Turso any more: restore a backup or rebuild the server instead) and
OR-13 (Render is no longer a standby app but a redirect).

| # | Decision | Reason |
|---|---|---|
| OR-14 | The site runs now on a **fresh database with every id counter at 10,000,000** (82 tables rebuilt with AUTOINCREMENT while empty), and the old data is merged in after Turso's reset. | Turso blocks reads and syncs until December 1; waiting would keep the site down, and getting around the block (or paying for overages) is not allowed. Separate id ranges make the later merge clash-free. |
| OR-15 | **Render serves no app**: `src/render-redirect.js` answers every path with a 301 to the same path on Oracle (only the path and query are kept; `//host` paths go to `/`), `/healthz` 200 for Render's check. render.yaml starts it with no build. It is also **the first import of server.js**, so a Render service that still runs `node server.js` redirects too and never opens a database or starts the app. | Old links and bookmarks keep working; nothing can run twice; it works whether or not Render follows render.yaml. |
| OR-16 | Workflows use the Oracle address: `APP_URL` only when it is set and is not the Render address, else `https://<ORACLE_HOST with dashes>.sslip.io`. The Render deploy hook is used only by the manual `render-redirect.yml`. A failed live check goes back to the server's previous image over SSH. | The workflow token cannot change repository variables, so nothing may depend on `APP_URL` being updated. |
| OR-17 | The moved banner comes from `/auth/me` (`notices`) while `TURSO_MERGE_PENDING=1`; per-person notices are a `user_settings` row `notice`, shown as a banner with a close button. Never email or text. | There is no in-app notification table; `notifyUser` sends email or SMS, which the merge must never do. |
| OR-18 | `POST /internal/check-trade`: a check account on the reserved `.invalid` domain, made directly in the database (no welcome email), buys and sells 1 SPY on paper. Verify uses it; during maintenance the trade must be refused. | There are no SMOKE_* secrets, and a check must never email anyone. |
| OR-19 | **The scheduled merge** runs every 6 hours from 2026-12-01 00:30 UTC, gated by the date and by `TURSO_MERGE_PENDING` on the server; on success it turns itself off through the API. Failures share one issue (comments after the first). | The brief; 6 hours keeps retries cheap and the issue list clean. |
| OR-20 | **The merge is rehearsed on a copy while the site stays up**; only then is the app stopped for the real merge, after an exact copy (SHA-256 checked). `turso-merge` itself works on a copy and replaces the live file only after every check. | Two independent guarantees that a failure leaves the live file exactly as it was; the site is down only for the seconds of the real merge. |
| OR-21 | **Same person** = same email, else phone, Google or GitHub id. The old account keeps id and history; the new account's rows move to it; on a clash the old row stays (its paper account, its history), except settings tables, where the newer value wins; the newer password and two-factor are kept; one `account_merged` audit row each. | The brief: one account, nothing lost, the person signs in with what they used last. |
| OR-22 | **Paused, not changed**: each automation is switched off exactly the way its job checks it (`active`, `enabled`, `deployed`, `daily`, `mode='manual'`, `status='paused'`, `paused=1`), and the previous value is kept in `merge_paused`. Scheduled orders whose time passed get "missed, not run (server move)". | Nothing runs late or by surprise, and every setting can be put back exactly. |
| OR-23 | **No silent loss**: `INSERT OR IGNORE` is checked by counting: any old row that does not land (other than live site settings) stops the merge. Cleared token columns take their column default (e.g. `locked_until` 0), not NULL. | A NOT NULL or UNIQUE failure would otherwise drop rows quietly (found by the tests: old accounts were being skipped). |
| OR-24 | Not copied: sessions, app handoffs, reset/verification links, phone codes, caches, job slots, the old `maintenance` and `hosting` site settings. A marker (`old_data_merged_at`) makes a second run change nothing. | Everyone signs in again; the live server's own settings win; reruns are safe. |
| OR-25 | **Before deleting anything**: the final copy of `pull.db`, encrypted like the backups, checked by decrypting it, kept 90 days on the server (and off-site when set). The Turso database is deleted only by matching its host name to the old `DATABASE_URL`, tokens revoked first; without `TURSO_API_TOKEN`, one issue with the three dashboard steps. | The brief; never delete the wrong database. |
| OR-26 | **Turso-only code is marked `merge-only`** and removed after the merge by `scripts/old-db-cleanup.sh` in one commit (tested: the suite passes after it). Workflow files keep their merge steps (inert), because a workflow's own token may not edit workflow files. Turso wording everywhere else (examples, labels, private README, privacy page, setup checklist) was replaced now; the libSQL client stays for the local file and for a shared server (deploy/k8s). | The merge tooling is needed until December; everything else had no reason to wait. |

## Load shedding and the memory leak (2026-11-23)

| # | Decision | Reason |
|---|---|---|
| LS-1 | **Fix the leak at its source**: SEC company facts are trimmed (only the ~30 figures the app reads, 10-K/10-Q of the last 12 years, 8 fields per row) before they are cached, under a new key (`sec:facts2:`); the old `sec:facts:` rows are deleted at start and the file is compacted once when most of it is free. | Whole documents were 7–9 MB each and filled the heap to 941 of 1048 MB and the database to 553 MB; raising limits alone would only have moved the crash. |
| LS-2 | `dbCached`'s memory front holds at most 64 MB of JSON (`MEM_CACHE_MAX_MB`) and never a value over 1 MB (logged once per key prefix). | A size cap, not just a count cap (2000 entries), so no cached value can fill the heap again. |
| LS-3 | The heap limit is **V8's real `heap_size_limit`** (`HEAP_LIMIT_MB` overrides), and the Oracle container runs with `--max-old-space-size=1536` (2 GB container). | 450 MB was Render's; on the VM V8 lets the heap grow towards its own limit before collecting, so 450 MB said "full" while the process had room. |
| LS-4 | **Only API calls can be shed.** Everything else (pages, the app shell, scripts, styles, images, fonts, the manifest, the service worker, Google sign-in) is critical; orders, risk, security, sign-in and webhooks stay critical as before. | A page that does not load is worse than any slowness, and static files cost almost nothing to serve. |
| LS-5 | **Hysteresis**: a level turns on only after the load stayed at or above it for 5 s (`SHED_SUSTAIN_MS`) and off after 3 s below (`SHED_CALM_MS`), sampled every 500 ms; the event-loop delay is the p90 of the last 2 s (not 10 s). Tests and drills that pin the load skip the wait. | One garbage-collection pause or slow query must not turn people away for 10 seconds. |
| LS-6 | A refused call gets `Retry-After` of 3–5 s (spread out). The front end retries it quietly up to 3 times (`public/shed-retry.js`), then shows "This is taking longer than usual. Trying again…" with a Try again button on the page, never an error popup. A browser opening a refused address directly gets a small HTML page that reloads itself. | The server is busy, not the market; people should not see raw JSON or a scary message. |
| LS-7 | `MAX_INFLIGHT` default 400 (was 200), `LAG_LIMIT_MS` 500, `SHED_AT` 0.85, all settings in `.env.example`; `/internal/load` and oracle-migrate `diagnose-load` show the parts of the load. | The VM has 2 CPUs and 2 GB for the app alone, more than Render's free instance; the diagnosis made the cause visible in minutes. |
| LS-8 | update.sh counts a deploy only when the app container runs the **new image ID** and answers /healthz. Otherwise it tries one more recreate after 10 s, then rolls back. oracle-migrate gains `deploy-now` (a deploy in the open, with its log and the app's start-up log). | The old container also answers /healthz, so a failed recreate was logged "Deployed" while 4-hour-old code kept running, and none of the fixes were live until a forced deploy. |

## One address: app.brightolio.com (2026-11-23)

| # | Decision | Reason |
|---|---|---|
| OR-27 | `PUBLIC_URL=https://app.brightolio.com` on the server, and a 301 from its other addresses (GET/HEAD only; not /healthz, /internal, localhost or posts). | Google sign-in is registered for that address only; one address also keeps cookies and links together. |
| OR-28 | While app.brightolio.com's DNS points at Render, Render **forwards** it to the Oracle app with the edge secret and `x-edge-host` (Caddy replaces X-Forwarded-Host), after the server confirms the secret. Only requests plainly for `*.onrender.com` are redirected to app.brightolio.com. | The VM has no Cloudflare token, so the DNS could not be changed from here; Cloudflare does not pass the custom host name the way the first version assumed, which caused a short redirect loop (fixed in a910bd3). |
| OR-29 | The server's redirect is on only while `PUBLIC_URL/internal/edge-check` answers with this process's boot id (checked every 5 minutes). | A redirect to an address that does not reach the server could loop; this makes that impossible. |
| OR-30 | Deploys take a lock (flock), remove renamed leftover containers, and retry then roll back a failed start; `repair` step. | The timer's deploy and a workflow's deploy collided and left the app down for a few minutes. |

## Move to Oracle Cloud Always Free (2026-11-23)

| # | Decision | Reason |
|---|---|---|
| OR-1 | The database becomes **one SQLite file on the VM's boot volume** (`/opt/brightfolio/data/quantpocket.db`, `DB_FILE=/app/data/quantpocket.db` in the container), with WAL, `busy_timeout=5000`, `synchronous=NORMAL`. `PERSISTENT_DISK=1` tells the start-up check and `/healthz/full` that this file lasts. | Turso's read limit took production down; a local file has no read bill and one server needs no network database. WAL lets readers run during writes; NORMAL is safe with WAL (at most the last transaction lost on a power cut, never corruption). |
| OR-2 | **Copy by sync, not by reads**: `scripts/turso-pull.mjs` is a libSQL embedded replica (`syncUrl` = Turso) that only calls `sync()` until no frames are left, then `integrity_check` and row counts on the file alone. Fallback b: `turso db export` with a `TURSO_API_TOKEN` secret. Fallback c: say that switching overages on briefly costs a few cents. | Turso blocks SQL reads over the limit; replica syncs are billed separately. Not waiting for the reset was the brief. |
| OR-3 | **Hourly `VACUUM INTO` backups made by the app**, each checked with `integrity_check` before it counts; 48 hourly, 30 daily (the first backup of each day), 10 manual. The daily one is gzipped, AES-256-GCM encrypted (key from `BACKUP_KEY`, else `ENCRYPTION_KEY`) and PUT to an Object Storage **pre-authenticated request URL** (`OCI_BACKUP_PAR_URL`); without it the status says "no off-site copy". | `VACUUM INTO` is SQLite's own consistent online copy, so the live file is never copied while it changes. A write-only PAR needs no OCI SDK or API keys in the app. |
| OR-4 | **Host actions are request files.** The app (user 1000, read-only container) writes `data/.deploy-request`, `.restart-request` or `.restore-request`; `update.sh` (root, every 2 minutes) carries them out and logs to `data/host-actions.log` and `data/.host.json`. `update.sh` now installs its own newer copy and `compose.yml`. | Giving the container the Docker socket would give it root on the VM. A 2-minute delay is fine for these actions. |
| OR-5 | `restore.sh` checks the backup alone first, keeps the current file (`.before-restore-<time>`), swaps, removes `-wal`/`-shm`, and puts the kept file back if the app does not answer. | A restore must never leave the server worse than before. |
| OR-6 | **Maintenance mode** (`MAINTENANCE=1`, or the run-time switch from Admin or `/internal/maintenance`): the scheduler returns `paused`, `placeOrder` and paper limit/stop orders answer 503 with a plain message, every API answer carries `X-Maintenance: 1` and the app shows a banner. The switch is kept in memory first, so it works while the database refuses. | The brief: no trading while the data moves. |
| OR-7 | **`STANDBY=1` is final**: such a server never runs jobs, whatever its database's hosting settings say. Render gets it at run time from `/internal/standby` (and saved on Render through its API when `RENDER_API_KEY` is set there). | After the move Render and Oracle no longer share a database; Render's Turso copy is old, and once the read limit resets Render would otherwise trade on stale data. |
| OR-8 | **`/healthz` runs no query.** It reports what the app's own statements saw last (`dbHealth()`); `/healthz/full` still queries. | A health check that reads spends reads, and a restart (Render's answer to a failing check) does not fix a database outage; it made the VM's deploy roll back while Turso refused reads. |
| OR-9 | **Admin step-up for server settings**: `/api/admin/server/*` needs the admin role and a password (plus 2FA when on) confirmed in the last 15 minutes for this session (`POST /unlock`); restore also needs the typed word RESTORE. Answers 403 (not 401, which signs the app out). Every action is in the audit log. Keys are reported by name and set/missing only. | The brief; the existing `secureConfirm` dialog is reused. |
| OR-10 | **The migration runs as `oracle-migrate.yml` + `deploy/vm/migrate.sh`.** The VM script reads its own `CRON_SECRET` from `.env`, so the workflow never handles it; Render calls use the `CRON_SECRET` secret. `set-env` masks every value and also reads `ORACLE_SET_ENV` (a secret), because workflow inputs are visible in the run's details. | Never print a secret; inputs are not secret. |
| OR-11 | Verify fails on: `/internal/verify` problems (schema, credentials not opening with this `ENCRYPTION_KEY`, no users, missing required keys), fewer rows than copied in any lasting table (sessions, job runs and caches may shrink), a failed login, or an order not refused while maintenance is on. The paper trade itself runs right after maintenance is off. | Orders are refused during maintenance by design, so a real paper trade can only be checked after it. |
| OR-12 | `switch-db` comments the Turso lines out (`#TURSO# DATABASE_URL=…`) instead of deleting them, and `oracle.yml settings` keeps that state. | Going back is one sed (`rollback`). |
| OR-13 | Render stays as a **standby that serves pages only** (maintenance and STANDBY on); neither Render nor the Turso database is deleted. | The brief; it is the way back. |

## AI team Chat (branch `feature/ai-team-chat`)

| # | Decision | Reason |
|---|---|---|
| C-1 | Stack as found: Express 5, libSQL (SQL in `src/core/db.js` `MIGRATIONS`), vanilla-JS pages under `public/pages/`, admin pages under `#/admin-*`, the AI team at Admin → AI team (`#/admin-agents`, `src/ai/aiteam.js`). | Match the existing code. |
| C-2 | The Chat is a **new job type next to** the AI team's task jobs, not a change to them: new tables, new routes (`/api/admin/aichat/*`), a new page (`#/admin-aichat`). The only touch to the AI team page is a "Chat" card that appears when the server allows it. `ai_team_jobs` and `runJob` are untouched. | Rule 4. |
| C-3 | **Permission.** The app has no per-admin permissions, so a new one is added: "AI team chat". The owner always has it; other admins only when the owner grants it (`PUT /api/admin/aichat/access`). Checked on the server on every request: non-admins get 403 from the existing admin guard, admins without the permission get 403 from the chat router. | Rule 1 without changing core auth. |
| C-4 | **Flag** `ai_team_chat` in the existing flag system, **off**. Off: every chat route answers 404 (after the 403 checks), the card is not shown. | Rule 5. |
| C-5 | **Models**: the providers already configured in `src/ai/llm.js` (Claude via the Anthropic SDK already in `package.json`, and the OpenAI-compatible Gemini / Groq / OpenRouter / custom). A model appears only if it has a key, is listed in `src/aichat/config.json` `models`, and, if `adminModels` names the admin, is in their list. | "Use the provider already configured"; "limited to models the admin is allowed to use". |
| C-6 | **Thinking**: on Claude (claude-opus-5-5) with `thinking: { type: "adaptive", display: "summarized" }` (checked against the bundled Claude API reference); the summarised thinking streams separately. Other providers have no thinking: the control is hidden. | "If the model supports extended thinking, enable it". |
| C-7 | **Streaming**: server-sent events over the POST response (`start`, `thinking`, `thinking_done`, `text`, `done`, `error`), read with a streaming `fetch`. Stop = the browser aborts the request (the server sees the closed connection and aborts the model call), plus `POST /messages/:id/stop`. | A POST body is needed, which `EventSource` cannot send. |
| C-8 | **Status values**: `streaming` while writing, then `complete`, `stopped` or `error`. Partial text is saved about every second and kept on stop or error. | Requirement; nothing is lost if the server restarts mid-reply. |
| C-9 | **Retry / regenerate** replace the last assistant reply. **Editing** an earlier user message makes a **new conversation** (a branch) holding everything before it, titled "… (edited)"; the original stays unchanged. | Simplest branching that never loses history. |
| C-10 | **Storage**: `ai_chat_conversations` (id UUID, owner, title, model, times), `ai_chat_messages` (role, content, status, model, input/output tokens, times), `ai_chat_thinking` (message id, thinking text, duration), kept apart so it can be deleted on its own (`DELETE /conversations/:id/thinking`). Thinking is never in `content` or in "Copy". | Requirement 5. |
| C-11 | **Retention**: 90 days since a conversation was last used (`retentionDays` in the config); purged at most hourly while the chat is used. | Requirement default. |
| C-12 | **System prompt** lives in `src/aichat/config.json`, read by the server only; it is never sent to the browser (tested). Changing it means editing the file and redeploying. | Requirement 6. |
| C-13 | **Limits**: 10 messages per minute per admin (in memory), 300,000 tokens per admin per UTC day (input + output from the provider's usage, or a four-characters-per-token estimate when it reports none). At the limit: 429 with the reset time. | Defaults in the config. |
| C-14 | **History sent to the model**: the last 40 messages; failed or empty replies are skipped and neighbouring messages of the same role are joined. | Keeps requests valid for the provider and within size. |
| C-15 | **Markdown**: a new small renderer (`public/pages/chatmd.js`, ~110 lines) that escapes everything first and emits a fixed set of tags; links only http(s)/mailto, `target="_blank" rel="noopener noreferrer"`; simple highlighting for JS/TS/JSON, Python, shell and SQL. An unclosed code fence renders as a code block so streaming does not jump. The existing studio renderer was not reused (no tables or fences, depends on page state). | Rule 3 without a dependency. |
| C-16 | **No new dependency.** | Rule in the brief. |
| C-17 | **Logs**: one JSON line per failure with conversation id, message id, model and error code; never message or thinking text (tested). | Requirement 6. |
| C-18 | **Test model**: a scripted model (`fake`, `fake-plain`) exists only when `NODE_ENV=test` and `AI_CHAT_FAKE_MODEL` are both set, for the tests. It cannot appear in production. | Tests without a real AI service. |
| C-19 | The chat opens as a new conversation; earlier ones are in the list. On phones (≤ 860 px) the list is a drawer. | Predictable start; mobile requirement. |
| C-20 | **Accessibility**: polite live region for "replying / complete / stopped / interrupted" (not tokens); `<details>` for the thinking block (keyboard and screen-reader native, collapsed by default); focus moves to Stop while streaming, to Retry after an error, into the drawer when it opens and back when it closes; cursor and pulse stop under reduced motion. | WCAG 2.2 AA. |
| C-21 | Work is on branch `feature/ai-team-chat`; nothing merged or deployed. | Rule 6. |

Choices and assumptions made without asking, with the reason. Trading-tools work on branch `feature/trading-tools`.

| # | Decision | Reason |
|---|---|---|
| D-1 | Stack is Express 5, Node 26 (22 until 2026-12-29), libSQL, a vanilla-JS single-page app; users are retail traders and investors (equities, ETFs, options, crypto) on Alpaca accounts, with paper trading as the default. | Read from `package.json`, `server.js`, the menu and the brokerage code. |
| D-2 | "Staging" is the feature branch plus a separate staging service (DECISIONS D-6, release package). Nothing is merged to `main` (which deploys to production) and nothing is deployed. | There is no staging environment in the repository; `main` auto-deploys. |
| D-3 | **No competitor comparison.** The gap table compares with the standard tool categories listed in the brief and names no competitor. | Rule 4: competitor claims must be verified against public sources and cited; public documentation could not be fetched from this environment, so the comparison is left out rather than guessed. |
| D-4 | Built: position size, risk / reward with ATR stop, sector heatmap, two AI explainers. Not built: economic calendar (no release-dates data source; dates must not be invented), guardrails on the existing AI tools (they are existing features; changing them is outside "new tools" and needs review). | Highest-value gaps that need no new data source and touch no order, margin or account logic. |
| D-5 | One flag per tool (`tools_sizing`, `tools_rr`, `tools_heatmap`, `ai_portfolio_explainer`, `ai_indicator_explainer`) in the existing flag system, all off. A tool that is off answers 404; the menu entry appears only when at least one is on for the user. | Rule: behind flags, default off; independent rollout and rollback per tool. |
| D-6 | "Internal users first" happens on staging (flags at 100% there). In production the existing flag system rolls out by percentage of user ids; it cannot target named people. | Adding role targeting would change the flag system shared by other features. |
| D-7 | Read-only only: user-typed numbers, daily bars (`dailyBars`), Alpaca snapshots, and the existing read-only positions endpoint for "Fill from my positions". No order, draft order, margin, balance or auth code is touched. | Hard rule 1. No order-placing module was needed. |
| D-8 | Data labels: Alpaca IEX feed = "one exchange, can differ"; SIP = consolidated; no market data = delayed / end-of-day (heatmap off). Each price shows its age. | Rule: a clear data-delay indicator. The feed setting (`ALPACA_STOCK_FEED`) decides the wording; nothing is assumed live. |
| D-9 | Sector heatmap uses the eleven Select Sector SPDR funds as proxies for S&P 500 sectors. | A fixed, public list of tickers; their prices come from the feed. |
| D-10 | AI tools explain facts the server computed; the AI never sees raw account data unless Admin → AI & privacy allows account data for that provider (`mayShareAccount`); otherwise a rule-based explanation is used and labelled "written from fixed rules, not by AI". | Rule 2 and the existing privacy setting. |
| D-11 | The advice filter is deterministic regular expressions on the question and on the answer (and key points, and the rule-based text), plus a strict system prompt. | Transparent, testable, no extra service. Its limit (new phrasings can slip through) is handled by the compliance log, the kill switch, staged rollout and a growing adversarial test set. |
| D-12 | Compliance log stores a keyed hash of the user, the redacted question and answer, outcome, reason, model, time; never holdings or balances. Retention `AI_LOG_RETENTION_DAYS`, default 1,095 days (3 years). | "Log for compliance review without storing personal financial data beyond what is needed." Three years is a placeholder for the firm's record-keeping rule [PLACEHOLDER: retention period from legal]. |
| D-13 | Kill switch: `AI_TOOLS_KILL` (env) and an admin switch per tool or "all", both checked on every request. | Rule: server-side, immediate. |
| D-14 | Analytics use the existing `count(kind, key)` schema: `tool`, `ai_tool`, `ai_latency`; page views come from existing route tracking. | Rule 6: existing schema, no new tracker. |
| D-15 | Disclaimer component on every tab; copy states what the tool does, that it is not advice or an order, and that capital is at risk. No superlatives or promises in any copy. | Rules 2 and 3. |
| D-16 | Accessibility checked with Playwright scripts (labels, names, unique ids, table headers, disclaimer role, 24 px targets, keyboard flow, live region, phone width, light and dark), not an axe dependency. Heatmap direction is shown with ▲ / ▼ and numbers, not colour alone. | WCAG 2.2 AA without a new dependency; a manual screen-reader pass is still on the checklist. |
| D-17 | **No new dependency.** | Rule 8. Everything uses existing modules (`ta.js`, `llm.js`, `aiaccess.js`, `alpaca/data.js`). |
| D-18 | Rate limits: 120 requests per 10 minutes per user per tool. | Protects the data and AI providers; generous for a person. |
| D-19 | Position sizes round down to whole lots with a tiny tolerance (1e-9) so floating-point results like 9.999999999 count as 10. | Shown by a test; never rounds up past the risk budget. |
| D-20 | Backtests and simulations: none were added. The tools only calculate from user inputs and read-only prices. | Rule 5 needs no new handling here. |

## Four-phase job: clock, page help, OFI lab, live pairs (2026-11-22)

### Phase 1: Home clock

- C-1: **One market calendar for the server and the browser.** The calendar moved from src/market/market-calendar.js to public/market-calendar.js, unchanged (it has no imports, so the browser loads it as a module). src/market/market-calendar.js now only re-exports it, so the old server imports keep working.
  - src/trading/desk.js had its own hard-coded holiday and early-close lists for 2026–2027. They are gone; `HOLIDAYS` and `EARLY_CLOSE` are now built from the shared rules for older callers.
  - The date picker (clock.js) and the schedule's first-day rule (when.js) use the same file, so they no longer fetch /api/trading-calendar. The route stays for anything else that calls it.
- C-2: **One label, from one function.** `marketStatus()` in the shared calendar returns the status and the label ("Market closed: weekend · opens Monday 9:30 AM", "Market open · closes 4:00 PM", and so on). It is used by /desk/session, the Home clock, the order desk strip and the Market overview badge.
  - On weekends and holidays the next open names the weekday, as in the brief's examples; on evenings it says "tomorrow" when it is.
  - An early-close day says "closes 1:00 PM (early close)", and after hours end at 5 PM that day instead of 8 PM.
- C-3: **The clock never shows "open" before the server answers.** The shared calendar gives the state at once, and the /desk/session answer replaces it until the next open or close (this covers unscheduled closures listed in EXTRA_CLOSED on the server).
- C-4: **One clock and one timer.** `homeClock()` removes every #homeClock in the document and stops the previous timer before it draws. The timer lives in one module-level object (`CLOCK`), each loop only continues while it is the current clock, and it stops on leaving Home.
  - The clock is made once, right after the title. The extra "move it into the title row" call is gone.
  - On Home, the quick ticket's order desk strip leaves out its market-status part, so only the clock shows it. On the Trade page the strip keeps it.
- C-5: **Yiddish patterns were broken in the browser.** `public/i18n.js` called function patterns through `String.replace`, which passes `(match, group1, …)`. Every translation file writes them as `m => m[1]`, so they printed wrong letters. The app now passes the match array, which fixes every existing function pattern, and the clock labels are translated in public/i18n/yi-clock.js.
- C-6: **Where translations live.** i18n/ only holds the retired Yiddish label export (`RETIRED` in src/admin/readme-auto.js); the live translations are in public/i18n/, which is where new text goes.

### Phase 2: Page help (the "i")

- H-1: **The guide moved from the page to a panel behind an "i".**
  - `addInfo(view, route)` in pages/guides.js draws a round "i" inside the page title, before the gear: title, then "i", then gear. It is the same size as the gear.
  - It is idempotent, and a watcher in app.js puts it back when a page redraws its own title, so a page always has exactly one.
  - The old `pageGuide()` is kept as a no-op for older callers, and Home's empty guide slot is gone.
- H-2: **The panel is a `<dialog>`: a drawer on the right on desktop, a sheet from the bottom on phones.**
  - It is mirrored in right-to-left languages: the drawer opens on the left.
  - A drawer keeps the page visible beside the help, which reads more professional than a centered pop-up on a wide screen. On a phone a bottom sheet is the platform's norm.
  - It is a modal dialog, so focus stays inside. It closes with ✕, Esc or a click on the backdrop, and focus returns to the "i".
- H-3: **First-time hint instead of an open card.** A page not yet opened shows a dot on its "i" (a gentle pulse, off under reduced motion) and, once, "New here? Tap i". Opening the panel marks the page as seen (the same `qp_guide_<route>` key as before, so pages people already dismissed stay quiet).
  - The Settings switches (`qp_guides`, `qp_help`) now only turn off the hint, never the "i"; the wording in Settings says so.
- H-4: **Every page has guide text.** 41 menu pages and tabs had none. Short plain-language guides were written for them in pages/guides-more.js, merged into the guides; an existing guide wins.
- H-5: **What moved and what stayed.**
  - Moved to the panel, through `<template data-info>` (a page can add its own beginner notes to its panel this way):
    - the Investing toolkit's per-tab lesson card;
    - Portfolio & risk's "Why it matters" note.
  - Stayed on the page, because none of them is beginner help:
    - the Playbooks API reference (technical reference);
    - the security lessons (they are that page's content);
    - the admin error explainer;
    - "The risks in plain words" and every risk or legal disclosure.

### Phase 3: Order flow (OFI) lab

- O-1: **Place in the menu:** Automate → Pairs & stat arb (the "Quant lab" pages: Pairs trading, Statistical arbitrage) gets a third tab, "Order flow (OFI) lab" (`#/pairs/ofi`).
- O-2: **One copy of the math.** The math lives in public/hfofi.js, re-exported by src/market/hfofi.js (the same pattern as the market calendar), so the browser and the server run the same code. The R project's functions are in research/hf-ofi/R/ofi.R; test/hfofi.test.js checks the JavaScript against numbers exported from R (R/export_expected.R) to 6 decimal places:
  - the first 60 values and the sums of every factor;
  - all 32 regressions;
  - the thresholds;
  - the positions and the gross and net statistics in and out of sample.
- O-3: **The original hf.Rmd is not in the repository**, so the brief is the specification. Where the brief left a choice, this is what was decided (in the README and the report too):
  - VOI and OFI start at the second update;
  - OFI-N is right-aligned (NA until N values);
  - "rolling differences" means each factor minus its value N updates earlier;
  - the position decided at an update earns the mid return to the next update;
  - percentiles are R type 7.
- O-4: **The look-ahead fix.** The 20th/80th percentiles come from the in-sample part (default: the first half) only, and the out-of-sample part is traded with them. A test shows that changing the out-of-sample data does not move the thresholds.
- O-5: **Costs.** Every change of position pays a fee (1 bp of the price by default) plus slippage (1 tick of size 1).
  - Statistics are shown gross and net: trades, hit rate, average per trade, total, max drawdown.
  - Sharpe = mean / sd of per-update returns × √(updates per day × 252), with updates per day = the updates in the session.
  - On the synthetic sample the strategy makes money gross and loses net, in and out of sample. The report and the page show that as it is.
- O-6: **Data.**
  - The real file (data/df_rb2305_am1.Rds) is git-ignored; the report stops with a clear message without it, or uses the synthetic sample (seeded, R/make_sample.R), which every figure labels.
  - The app accepts CSV only (RDS is an R format a browser cannot read), up to 20 MB, checked in the browser before reading.
  - Alpaca quotes come from the new `quotesRange()` (US equities, labelled so on the page), for 5–120 minutes of a trading day; weekends and holidays are refused with the shared calendar.
- O-7: **Downloads.** The R project is zipped on the fly by a small zip writer (no new dependency), without any data or rendered output. The PDF rendered from the sample is committed at research/hf-ofi/out/hf.pdf.
- O-8: **R was installed in this container** (R 4.3, tidyverse, rmarkdown, patchwork, RcppRoll, conflicted, pandoc and LaTeX from apt), and the report rendered.
  - paletteer is not packaged for apt, so it is an optional dependency; without it the report uses a fixed Tableau palette.
  - pdflatex needed the symbols − ≥ ≤ × √ Δ · declared in the report header.
- O-9: **Simulation only.** The lab never places orders, and the page shows the brief's academic-exercise line at the top and at the end.

### Phase 4: Live ratio pair bots

- P-1: **A second model in the pairs engine, not a separate project.** "Statistical (OLS z-score)" stays in src/trading/pairs.js (daily bars, once a day). The new "Live ratio" model is in src/trading/pairslive-math.js (pure functions) and src/trading/pairslive.js (engine and routes). Both use placeOrder, the risk checks and the order queue, and the new page reuses the pair scanner for suggestions and the OLS daily backtest for the side-by-side comparison.
  - The Python project's design was not in the repository, so its description was turned into exact rules:
    - beta = mean(A) / mean(B) over the history window;
    - volatility ratio = sd(% changes of A) / sd(% changes of B);
    - divergence = A / (beta × B) − 1, in percent;
    - enter at ±entry%, exit inside ±exit% (or when it crosses over), stop at ±stop%;
    - the legs are sized by the volatility ratio (A gets 1 / (1 + ratio) of the money, B the rest), so both carry about the same risk.
- P-2: **Live data.** History comes from 1-minute closes (Alpaca bars, standing in for midpoints). Live prices are quote midpoints from the Alpaca stream: `watch()` lets the server follow symbols like a browser does, on the one shared connection. When the stream is quiet or not available (another brokerage, no data key), the last price is polled at each run.
  - Settings: the history window (30–1,440 minutes), the bar length (1, 5 or 15 minutes), recalculation every 1–15 minutes, and the thresholds.
- P-3: **Accounts.** The picker lists only the member's connected accounts (accountsFor), and every order goes placeOrder → checkOrder → order queue.
  - Before Start: the account must be connected and shorting allowed. That means margin switched on, even on Paper, because the practice account follows the same rule. On Alpaca the account must allow shorting and each symbol must be shortable and easy to borrow; another brokerage must support short sales. Otherwise nothing starts and the page lists why.
- P-4: **Two legs.** Buying power and every risk limit are checked for both legs before either is sent. The short leg goes first, as it is the one most likely to be refused.
  - If the second leg fails, the first is closed at once; if it fills partly, the first is reduced to the same fraction. The member is notified.
  - A close that fails stays in the bot's state and is retried at the next run.
- P-5: **Limits.**
  - Per pair: max loss and max position.
  - Per member: a daily loss over all live-ratio bots, and orders per minute (PAIRS_LIVE_MAX_ORDERS_PER_MIN, default 20, for brokers' rate limits).
  - The pattern-day-trader rule on real margin accounts under $25,000.
  - The kill switch: the bot pauses, and it sends no orders, because checkOrder blocks automated sells too. The member closes by hand.
  - Hours: regular hours on trading days only (the shared calendar from Phase 1), no new positions and everything closed `closeBeforeMin` minutes before the close (1 PM on early-close days) unless "hold overnight" is on. Closing never waits for history: a bug found in the session test, fixed.
- P-6: **Paper first.** A new bot is always created on Paper. Moving it to real money needs, as for Playbooks:
  - Pro;
  - a connected account;
  - an intraday backtest in the last 30 days;
  - at least PAIRS_LIVE_MIN_PAPER_DAYS trading days on Paper (default 5);
  - no open positions;
  - the step-up check, the password, and an explicit "I understand" confirm.
  It then waits stopped until the member presses Start.
- P-7: **Intraday backtest.** It uses Alpaca bars at the chosen bar length over 3–30 days, refits the model on past bars only, and charges a fee, slippage and a yearly borrow fee on the short leg. It is shown next to the OLS model's daily walk-forward backtest for the same pair, and labelled hypothetical.
- P-8: **Settings documentation.** The two new variables are in render.yaml and the private README (src/admin/readme-auto.js, Admin → README). The public README.md is checked after every push to name no setting or key (scripts/readme-check.mjs), so they are not there.
- P-9: **The clean check keeps research/.** The R project is used offline and as a download, not imported by the app. The Phase 3 push had failed the CI clean check for that reason, which stopped the deploy for that push.

## Growth features: plan, data and menu (2026-11-22)

- G-1: **Plan names.** The brief asks for Free, Pro and Premium; the product has Starter, Pro, Elite and Ultimate (prices and Stripe products exist). Free = Starter and Pro = Pro; Premium means Elite and Ultimate, shown as one "Premium" tier label next to the plan names on the pricing page. No plan was renamed, so subscriptions and Stripe prices are unchanged.
- G-2: **One stock page.** It extends the Stock & fund analyzer (`#/analyze?symbol=`) with sections: Overview, Valuation, Fundamentals, Earnings, Dividends, Technicals, Supply & demand. A section is chosen with `&view=`, so old links keep working. No second stock page was made. Data: `src/market/stock.js` (SEC company facts and submissions, bars, quotes, Finnhub when keyed).
- G-3: **Menu placement** (STRUCTURE_AUDIT.md, "Growth features"):
  - Research → Stock & fund analyzer: the stock page, plus a "Compare" tab (`#/analyze/compare`).
  - Research → Scanners: a "Growth at a price" tab (`#/scanner/valuescan`).
  - Research → Research & news: "Rates vs stocks" (`#/research/rates`).
  - Track & plan → Risk: "Diversification" (`#/riskview/diversify`).
  - Automate → Alerts & signals: "AI morning picks" (`#/signals/newspicks`).
  - Automate → Bots: "AI intraday" (`#/bots/intraday`).
  - Invest → Portfolios: the AI tab is renamed "AI long/short portfolios".
  - Invest → Investing toolkit: "Passive investing" (`#/wealth/passive`) and "Dividends & income" (`#/wealth/dividends`).
  - Trade tools: "Active trading desk" (`#/active`), a new entry (the group goes from 6 to 7 items).
  - Funds compare lives on Low-cost funds, and futures specs on Futures, bonds & more.
- G-4: **Honest limits.**
  - No market depth: top of book only, said on the page.
  - Buy and sell volume is estimated from where bars close.
  - No futures or mutual-fund trading through the connected broker: research and paper, the closest ETF, and the brokers that do trade them.
  - No HFT: an "AI intraday" engine every 5 minutes within rate limits and the pattern-day-trader rule.
  - Forward P/E and expected EPS only with a Finnhub key; the next earnings date is estimated without one.
- G-5: **Naming (LEGAL_REVIEW.md).** "AI hedge funds" becomes "AI long/short portfolios" in the menu and on the page. They are rule-based portfolios in the member's own account, not funds, not pooled money, and not regulated products. The route `#/aifunds` stays.

- G-6: **What free members see (the sample before the paywall).** Free members see the real thing with less of it, never a fake preview:
  - stock page: two years of statements instead of five, and no AI summary;
  - supply & demand: no volume profile;
  - diversification: one suggestion of up to three;
  - dividends: safety scores for the first three holdings;
  - AI morning picks and AI intraday: the picks, the rules and the full record are free to read; using AI morning picks is Pro (real money Elite), using AI intraday is Elite, as PLAN_GROWTH.md set;
  - saved scanner filters and alerts: Pro.
  Each locked part names the plan that unlocks it and opens the upgrade window (the server answers 402 with `upgrade` and `feature`).
- G-7: **AI morning picks.** Ranked at 9:00 New York time from today's headlines and the pre-market move of 30 large US stocks. They are placed at 9:35 (automatic mode) or when the member approves. All are closed by 15:50 or at the stop.
  - Guards, all on the server: the kill switch, once a day, the daily budget (never above cash), the per-stock limit, a stop under each entry, the daily loss limit and the pattern-day-trader rule.
  - The practice account is the default. A real account needs the Elite plan, the password and the step-up check.
  - The public record keeps every pick and its open-to-close result, losses included, and shows the hit rate, the losing picks and the worst day.
- G-8: **AI intraday is a separate, ready-made engine, not a second copy of Bots.** The existing intraday bots (src/market/scanner.js) run rules the member writes, every 15 minutes or hourly. AI intraday is one fixed, published rule set (20-bar average, last bar and RSI 50–70 to enter; stop, target, RSI above 75 or back under the average to exit). It shares placeOrder, the kill switch and the risk limits with Bots and sits in the same Bots hub.
  - It runs every 5 minutes at the fastest (each member picks 5–60), with one decision per stock per run, so it is never called high-frequency trading.
  - Limits: new positions only from 9:45 to 15:45, everything closed at 15:50. Plus a minimum time between orders, a daily order cap, a cap per position and on open positions, a stop, a target, the daily loss limit and the pattern-day-trader rule (checked before a buy, so a protective sell is never blocked).
  - The kill switch stops buys, never a protective sell.
  - The ex-dividend option holds a stock from the dividend list overnight only when its ex-date is the next trading day. The page says the price usually drops by about the dividend that day.
- G-9: **AI long/short portfolios.** Each position is capped at 25% by default (the member can choose 10–50%) and the excess stays in cash.
  - Every weekly turn records the value, so the page shows the real record and its largest fall.
  - The backtest is labelled hypothetical. It covers about 6 months, because the rules need over a year of history to start; it assumes 0.05% cost per change and is compared with SPY.
  - Fees in plain words: no management or performance fee; brokerage borrow fees, margin interest and options costs still apply.
  - Approving real-account trades now passes the step-up check.
- G-10: **Mutual funds: the closest ETF.** Index mutual funds map to an ETF on the same index or market. For target-date and actively managed funds the ETF is only "similar in mix" or "similar in style", and the compare table says an active fund cannot be copied.
- G-11: **Futures stay research and practice only** (Alpaca has no futures).
  - Equity-index expiries are computed exactly (third Friday of the quarter), with the usual roll about 8 days before.
  - For the other contracts only the contract months are shown; their last-trading and first-notice days are left to the exchange calendar instead of being guessed.
  - The list of brokerages that offer futures names no fees or approvals.
- G-12: **Dividends & income.** Payments come from Alpaca corporate actions when market data is set up (funds included), otherwise from the dividend per share in SEC annual reports. The source is shown on each row.
  - The monthly forecast repeats the last 12 months of payments. Holdings with only a yearly figure are listed under the chart and counted in the yearly total, never spread over invented months.
  - Reminders the day before an ex-dividend date or an earnings report are opt-in.
- G-13: **Active trading desk.** It uses the brokerage's own day-trade count where Alpaca reports one; otherwise it says the brokerage keeps the official count. The risk line is "Day trading is risky and often loses money", with no statistic Brightolio cannot source.

- G-14: **Free / Pro / Premium on Plans & billing.** Each plan card and the comparison header show the tier (Free under Starter, Premium under Elite and Ultimate). A second group of rows, "Research and AI", lists the growth features by plan. A test keeps each row equal to the server's own check (for example, AI intraday is Elite, and free members get one diversification suggestion).
  - The homepage table is unchanged, because homepage copy waits for sign-off (LEGAL_REVIEW.md L18).
  - Annual plans and the trial were already on the page (P2-5, P2-6).
- G-15: **Linking.** Each stock-page section links to its matching tools:
  - Valuation → the scanner, Rates vs stocks and Compare;
  - Earnings → the calendar;
  - Dividends → the member's dividend income and DRIP;
  - Technicals → the full chart and AI intraday.
  Scanner matches can be saved as an Alpaca watchlist in one click; without a connection the page says watchlists live in Alpaca and links to Accounts. Saved filters already alert daily.
- G-16: **Upgrade prompts stay at the point of need** (P2-8). Every new paid action returns 402 with `upgrade` and `feature`, which opens the upgrade window naming the plan. No banners were added.

## Pro polish: trust and revenue (2026-11-20)

- P2-1: The review (PRO_REVIEW.md) found a mature landing page and pricing. The weak points were smaller and closer to the money: the upgrade window, the plan choice inside the app, sign-up, the first steps on Home, page titles and three accessibility failures. Those were fixed first; a rebuild of what works was not attempted.
- P2-2: No new marketing claims on the homepage. LEGAL_REVIEW.md L9–L12 show that a redesigned homepage was held back for legal sign-off. This round only adds a header link to the existing Security section and, under the final sign-up box, the footer's own first risk sentence (L13). Product screenshots, a shorter phone layout and customer stories are listed in PRO_REVIEW.md for after sign-off; customer stories only with real, consenting members.
- P2-3: "Most popular" became "Recommended" in the app and on the homepage. Nothing in the code backs "most popular", so it was an unverifiable claim; "Recommended" is an honest editorial label. A test keeps "Most popular" out.
- P2-4: The comparison table has one source for the app (src/trading/fees.js COMPARE, served in /config), and a test keeps it equal to the homepage's table (scripts/home.py MATRIX), so the two can never disagree. It is open by default for Starter members and folded for members who already pay.
- P2-5: Yearly prices are shown as the monthly amount, large, with "billed $530 yearly" right under it, so the yearly charge is never hidden. In Monthly view each card says "or $44.17/month billed yearly".
- P2-6: The upgrade window offers the next plan up from the member's own, with that plan's real prices from /config. It replaces the hard-coded $29 fallback and the "Pro feature" title that was wrong for Pro members. Monthly is selected by default, and the yearly choice is the member's.
  - The trial is offered only to members who have not used one.
  - A payment problem, or the top plan, gets a plain message with no sales pitch.
- P2-7: Members who already pay (active, trialing or past_due) change plan in the Stripe billing portal. The app sends them there, and /billing/checkout refuses a second subscription (409). Before, a second checkout started a second subscription while the first kept billing. The portal must allow plan switches (NEEDS_REVIEW.md N-16).
- P2-8: Upgrade prompts stay at the moment a paid feature is used (the server's 402), with no banners added elsewhere: an honest prompt at the point of need, never a random interruption.
- P2-9: Sign-up has an `h1` and a short panel of facts already on the site (plan data, Security page, the not-a-broker line, the risk link). Logged as L14 for sign-off. This resolves N-4 for Create account (N-17).
- P2-10: Page titles use the menu or tab name, so they match what the member clicked, rather than the h1, which can include a pill such as "Paper".
- P2-11: Badge contrast is fixed by mixing the colour toward the text colour in the shared layer (layout.css), so it holds in light and dark themes without touching the theme palette.
- P2-12: Empty states use one `.empty` component with the next step. On Home, the step jumps to the ticket. Others: "No orders here" on Orders, and "Nothing billed yet" on Billing history.
- P2-13: Get started now leads to the first trade, then the first strategy, then a backtest, with security steps after. The first-trade step jumps to the ticket and puts the cursor in Symbol. After the first practice trade, one "Next step" line points to the strategy library until it is opened.
- P2-14: The performance-fee rate per plan is not shown at the point of choice. It is charged only in registered-adviser mode (off by default), members see their own rate, and the owner made the rates private (test/batch22). Recorded for an owner decision (N-15).
- P2-15: A menu error when the session ended mid-load (signed out in another tab) was fixed: render stops and the 401 handler's sign-in page shows.

## Equalize positions: choose the holdings (2026-11-20)

- E-1: Money for the included holdings. Without "cash to keep", it is what they are worth together now. With "cash to keep", it is the account value less that cash and less the excluded holdings' value. In both cases it is split evenly among them. Excluded holdings are never passed to the planner, so it cannot place an order for one.
- E-2: The server validates `exclude`: it must be a list, at most 500 entries, upper-cased and de-duplicated, and every symbol must be held in the account. Otherwise the request is refused with "Not held in this account: …". Excluding an option or a short is accepted and changes nothing, because they are never traded anyway.
- E-3: The run rebuilds the plan on the server from the account and the exclude list. An `orders` field sent by the browser is dropped. The password and "I understand" step is unchanged (secureConfirm only gained an optional onOpen hook to update its own content).
- E-4: Remembered exclusions are kept per account on the server (setting `equalize:exclude`), so they follow the user across devices. They are saved when the user changes a box (preview with remember) and when trades are placed. Symbols no longer held are dropped. A remembered list that would leave fewer than two holdings is not applied automatically.
- E-5: "Reset to all" shows only while something is left out. It does the same as Select all, and the next recount saves the empty list.
- E-6: Recount is debounced by 350ms with a sequence number, so a late answer never overwrites a newer choice. While it runs, the button says "Updating…" and is disabled, and Enter cannot place trades.
- E-7: With fewer than two boxes ticked, nothing is sent to the server. The summary says "Pick at least two holdings" and the button is disabled with the same words.
- E-8: When the remembered list leaves nothing to trade, the dialog still opens (with "No trades needed"), so the user can tick holdings back in. Without exclusions the old "Every holding already has about the same amount" message is kept.
- E-9: The sticky footer shows "To buy" and "To sell" totals (from the server plan) above Cancel and Place.
- E-10: Translations: Yiddish strings and patterns in public/i18n/yi-equalize.js, and the button and label words in the eight simple languages. i18n/yiddish-labs is a retired one-time translation workspace (README RETIRED list), so it was not changed.

## Home: one layout for every account, priority order (2026-11-19)

- H-1: One renderer for every account type. Practice and the other brokerages read `/account` (homeBasic); Alpaca reads `/alpaca/account`, `/alpaca/positions` and `/alpaca/portfolio/history` (homeAlpaca), so it keeps intraday history, margin numbers and today's change per position. `#/portfolio` now redirects to Home.
- H-2: The task text was cut off after "follow DESIGN_" and "Push deploy". I read these as "follow DESIGN_SYSTEM.md" and "push to main, which deploys".
- H-3: Time ranges are 1D, 1W, 1M, 3M, 6M, 1Y and All. 6M was kept because Alpaca already had it and removing a range would drop a feature. Practice accounts have only one point a day, so their ranges filter the daily history, and 1D compares with the day before. The choice is remembered in this browser (qp_period), and `?period=` still works.
- H-4: Total P/L means "since the account started" for practice and the other brokerages (as before), and "unrealized P/L on what you hold" for Alpaca, which reports no starting value. The tile's tooltip says which.
- H-5: "Open positions" became a count next to the Positions heading. The positions table keeps its data in 6 columns, so it fits the wide column without scrolling: quantity and average cost sit under the symbol, the P/L percentage under the P/L. It shows the 10 largest, with "All N positions →" when there are more.
- H-6: Today's change per position: a new `dayPl` on `/account` positions, from market-data snapshots (last price against the previous close). It is computed only when market data is on, and shows "-" otherwise. Alpaca uses its own intraday P/L.
- H-7: The sort order is remembered in this browser (qp_home_sort), because it is a viewing convenience.
- H-8: "Action needed" combines pending strategy approvals and "trading is blocked" (Alpaca) in one banner. Other pages keep their approvals banner (approvalsBanner, now built from approvalItems).
- H-9: Hiding "Get started" is saved to the account (the portfolio preference onboardHidden) as well as this browser, so it stays hidden on every device. Settings now saves the portfolio preference with the existing value spread first, so it never clears that flag.
- H-10: The account switcher in the title row lists the accounts you can trade. With several Alpaca accounts it adds "All accounts" and your groups, which open the All accounts page; this replaces the Alpaca "This account / All accounts / groups" chips. The header's Paper/Live switch is unchanged.
- H-11: The Alpaca "Market is open · closes 4 PM" line was dropped, because the title-row clock shows the New York time and session for every account.
- H-12: Alpaca accounts now have the quick ticket on Home (it already supports Alpaca orders, including real-money confirmation) and Recent orders. The Cancel button in Recent orders shows only for practice orders, because it cancels through the practice-order route.
- H-13: Skeletons: My day reserves 290px and Why my P/L moved 370px, the heights measured in the browser with a few positions, and Recent orders 132px. A P/L card for many holdings can grow taller than its slot; only the Balances & margin card below it in the right column moves then.
- H-14: Resizing the window redraws only the chart (an event Home listens to). It used to redraw the whole page, except on Alpaca, which redrew its own chart.
- H-15: Values under half a cent are shown as zero, because float leftovers showed "-$0.00".
- H-16: The Home spacing rule targeted `#view > .dash`, which never matched (pages sit in a wrapper inside #view). It is now `#view .dash`, so the 16px gaps apply.

## App structure: menu by goal, merged pages, redirects (2026-11-18)

- M-1: The audit (STRUCTURE_AUDIT.md) lists all 94 pages. Its sources are the code, FEATURES.md, the page guides and a browser crawl of every page against the mock broker, because the guides describe what each page is for in the members' words.
- M-2: Six member groups named for what members want to do (Research, Trade tools, Invest, Automate, Track & plan, Account & help), 5 to 7 entries each, so they fall inside the 6–8 groups and ~8 items asked for. The everyday Core list (Home … Market overview) is unchanged, because the phone tab bar and new members rely on it.
- M-3: A "merge" is a page with tabs whose tabs stay separate pages (HUBS in public/app.js): each tab keeps its own code, data, settings, query string and gear, so nothing is moved or rewritten and nothing can be lost. This is the pattern Marketplace and My business already used.
- M-4: Tab addresses are `#/<entry>/<tab>` (for example `#/bots/aibots`). A `?tab=` query could not be used, because many pages already use `tab` for their own tabs (AI bots, Investing toolkit, Learn, Insights…).
- M-5: Old addresses redirect with location.replace (the Back button does not loop), and the query string is kept (`#/aibots?tab=mine` → `#/bots/aibots?tab=mine`). The first tab of each merged page keeps its old address (`#/bots`), so the busiest pages never redirect.
- M-6: Bots = My bots, AI bots and Forecasts & AI agents. AI hedge funds went to Portfolios rather than Bots, because the page builds and holds a long/short portfolio. Signal fleet went to Alerts & signals rather than Bots, because it sends signals to accounts.
- M-7: Strategies = Strategy library, Playbooks and Backtest. The shared strategies and AI bots stay in the Marketplace, where members expect everything they can copy, and they are linked both ways (Related rows, plus "All shared strategies in the Marketplace →").
- M-8: Signals = Alerts to trades, AI signals and Signal fleet. Signal channels stay in the Marketplace (shared by members) and are linked from all three.
- M-9: Portfolios = rule-based Portfolios, Automated portfolios (robo), AI hedge funds and Rules across accounts, because all four hold a target mix and rebalance. Institutional portfolios went to Research & news: 13F holdings are research, not something you invest in.
- M-10: Risk = Portfolio & risk, Risk controls and Margin center. Short selling stays in Trade tools (it plans a trade) and links to Margin center and Risk controls.
- M-11: Research & news = Plain-language research, News & sentiment, Market intelligence and Institutional portfolios. Stock & fund analyzer = Analyzer and Earnings vs expectations, because the analyzer already shows earnings. AI assistant = Assistant and AI tools.
- M-12: Developers = Developer API, Agents & API, Code lab, Cloud algorithms and the new Alpaca AI & CLI tools tab. It sits in Automate, because a sixth or seventh group for 2–4 developer pages would be nearly empty. Pairs & stat arb (the old Quant lab trading pages) sits there too.
- M-13: Investing = Investing toolkit (Habits & tools, S&P 500 plan, Low-cost funds) and Futures, bonds & more (Futures, funds & savings; Bonds, rates & crypto; Tokenized securities). Long-term view went to Performance, because it reports results rather than offering a way to invest. Execution & routing also went to Performance (fill quality).
- M-14: Accounts = All accounts, Choose your brokerage and Alpaca account. Taxes = Taxes and Tax autopilot, and the autopilot tab hides while that add-on is off, as its menu entry did. Security & protection = Security & help and Investor protection. Text commands and Phone hotline became one Phone & text page, because they opened with the same setup card.
- M-15: Split: Bonds, rates & crypto held two jobs. Its developer half (Alpaca MCP server, trading CLI, the owner's Broker MCP, connecting AI agents) moved, unchanged, to a new page `#/alpaca-dev`, the Alpaca AI & CLI tools tab of Developers. The investor half keeps a one-line pointer to it.
- M-16: Settings was not split. It is long, but it already has a section jump menu and page-specific settings already live behind each page's gear. Splitting it into pages would break the links into its sections.
- M-17: The Playbooks page's own tab strip dropped its Developer API tab, because Developer API is now a tab of Developers and showed the Playbooks tabs there. The strip now wraps on phones (it overflowed at 375px).
- M-18: Tab labels reuse the pages' existing menu names, so search words, the README overview check and the existing Yiddish and simple translations still match. The only new names are the six groups, the merged entries, "My bots", "Alpaca AI & CLI tools" and the Related link texts.
- M-19: Breadcrumbs: the app has none. The tab strip names the merged page (aria-label) and the menu highlights its entry, and search lists every tab as "Group › Entry", so that covers where you are. I did not add a breadcrumb row, because it would push every page's content down.
- M-20: Related links sit at the end of each page (a "Related" row, one line), because placing them at the top would move every page's content and disclosures down. The exceptions are a single strategy and a single Playbook: their Related row sits at the top and jumps to their own backtest, run settings (the bot) and sharing (Marketplace listing or Playbook library), as asked.
- M-21: AI signals link to the alert-to-trade setup with one sentence under the signals table, not a link per row: alert-to-trade is a single setup (a webhook), not something set per signal.
- M-22: Translations: Yiddish for every new string (public/i18n/yi-structure.js). In the eight simple-translation languages I added rows only for the new group and entry names, because simple.js translates menus and page names only and never had the old page names either.
- M-23: Internal links that still point to old addresses (for example `#/backtest?run=1` from the bot list) are left as they are and go through the redirect, because rewriting dozens of links would add risk and change nothing for members. Only the two self-checks on a page's own address (Backtest, Cloud algorithms) were changed to accept both forms.
- M-24: Retirement & IRAs: its two tables were not in a scrolling box and made the page 1,307px wide at 1280px. They are now wrapped (found by the click-through; it was there before this change).
- M-25: Admin groups and My business are unchanged and still separate. Only the owner sees them, and the owner-only check now runs on the page a route draws, so a tab address cannot reach an owner page.

## Standing checks and Playbooks (2026-11-17)

- C-1: Check 1 is the workflow named "CI" (web-ci.yml): changed .js/.mjs syntax, the tests picked by scripts/ci-select.mjs (tests importing a changed module or touched test files, plus core, security, health, and order/money/auth/payment tests when those files change; the whole suite when package.json, the lockfile, server.js or src/core/db.js change), security and clean checks, and scripts/boot-check.mjs (server.js against the mock broker, /healthz).
- C-2: The full e2e left Check 1 (it takes ~12 minutes) and runs in the deep check; e2e.yml still runs on push in parallel and does not gate the deploy.
- C-3: deploy.yml reverts the deployed commit on main (a new revert commit, never a force-push) and opens an issue when the live /healthz/routing check fails; it never reverts a revert, and starts CI on the revert because workflow-token pushes start no workflows.
- C-4: deep-check.yml runs after "Deploy to Render" succeeds on main: full tests, e2e, npm audit (high), then the Claude Code bug hunt over the diff since the last commit tagged deep-checked-*; one at a time (concurrency group), skipped when a newer commit is on main, stops with an issue after 3 Deepfix/Autofix commits in a row, writes BUG_REPORT.md.
- P-1: Block-based strategies are called "Playbooks". They are stored in user_strategies with template_id 'playbook' (no new table), so they share the engine, Reality Check, trailing stops, strategy_runs and the daily model record.
- P-2: One JSON format (src/rotation/playbook-core.js) for the editor, the AI builder, the backtester (engine.js kind 'playbook') and the executor; conditions use only the indicators in src/rotation/indicators.js; a vote condition ("k of n") keeps the existing designs convertible.
- P-3: Validation lists every problem at once; a ticker is "real" when price history loads for it (unknown tickers are rejected before saving AI output or deploying).
- P-4: Versions are a JSON column (user_strategies.versions, last 50); deploy and publish need a backtest of the current version.
- P-5: Playbooks run 20 minutes before each day's real close (13:00 on early-close days), never in the last 5 minutes, at most once a day (claim key playbook:<id>:<day>); a rebalance day the server slept through is logged as expired and the user notified the next morning; nothing is ever traded late.
- P-6: The old strategy runner (runAuto) and the strategies list skip Playbooks, so nothing runs twice and the strategies page shows only its own kinds.
- P-7: Copies of ready-made or shared Playbooks follow real accounts by approval unless the business runs in adviser mode, the same rule as the ready-made strategies.
- P-8: The library seed is the public blueprints with their example tickers, converted to Playbooks; pullback and macro designs have no Playbook equivalent and are left out; the owner-only original strategies are never published.
- P-9: Three reports from different people hide a library entry until an admin restores or unpublishes it.
- P-10: Discovery filters on backtested drawdown (low 15%, medium 30%, high any; 5 points tighter under 3 years) and leaves out leveraged funds unless risk is high; it is labelled education, not advice.

- P-11: The editor moves blocks by drag and drop and by buttons and Alt+Up/Down (keyboard and phones); undo/redo keeps 100 steps in the page; the server re-checks every save, so the editor's live check is a convenience.
- P-12: Votes ("k of n") come from converted designs and are shown read-only in the editor (edited in the JSON); new conditions are single comparisons.
- P-13: Playbooks live in the Automation menu; the Library, Discover and Developer API are tabs on the same page. (Since 2026-11-18: Automate → Strategies → Playbooks; Developer API is a tab of Developers, see M-17.)
- A-1: Business account types (LLC, partnership, family office) are account metadata with entity name and type, offered only where BROKER_SUPPORT allows: the practice account now; no live broker connection in Brightolio is confirmed for entity accounts, so none is offered there until the owner sets BROKER_ACCOUNT_TYPES. IRA labels stay available on every account, as before.
- K-1: API keys share the api_tokens table with the agent tokens (kind 'api' vs 'agent', additive columns); the agent token list, count and MCP sign-in only see kind 'agent'.
- K-2: Scopes: read (always), write (create, edit, backtest), trade (deploy, pause, resume, skip, rebalance, close); per-key limit 1-600 requests a minute; revoked keys are kept, marked revoked.
- K-3: Real-money deploy, resume, rebalance and close are refused over the API (403): they need the website's step-up confirmation, which an API key cannot give. Practice-account trading works over the API through the same handlers and placeOrder.
- K-4: The docs are the in-app page #/developers (/developers redirects there), built from public/openapi.json, so the docs and the spec cannot drift apart.
- U-1: The Scheduled trades page redraws itself after saving only while it is still open; a late redraw used to wipe the page the user had moved to (found by the Playbooks e2e).

## Scheduled trades (2026-11-16)

- S-1: US market calendar computed from the NYSE rules (holidays, observed days, 13:00 early closes, a list for unscheduled closures) in src/market/market-calendar.js, so no yearly table needs updating; used by the session checks, repeats, "before the close", "next open" and the date picker.
- S-2: Every scheduled order has a grace window (default 15 min, shorter for "N minutes before the close"); missed by more, it expires with a note and a notification and is never sent late; a repeating order moves to its next run.
- S-3: The window counts from the order's time, or from the next open when the market is closed then, so an order timed before the open runs at the open (as before) and is not treated as late.
- S-4: "At the close" and "at the next open" use Alpaca's closing and opening auction orders (time in force cls / opg, whole shares, sent 30 and 50 minutes ahead, before the 15:50 and 9:28 cut-offs taken from Alpaca's order documentation as known; the docs could not be fetched from this environment). Paper and other brokers have no auction order: the review screen says so and a timed market order is sent instead.
- S-5: The existing test that ran a 10-day-late scheduled order now uses an order 5 minutes late: the double-run assertion is unchanged, and sending a 10-day-late order is exactly what the new rule forbids (covered by test/schedule.test.js).
- S-6: POST /schedule on any account other than the practice account goes through stepUpGuard, the same check as /orders.
- S-7: The calendar endpoint is /api/trading-calendar (the /api/market router requires sign-in; the calendar is public data).
- S-8: The "When" fieldset sets min-width: 0 and its chips wrap: a fieldset's default minimum width made the order desk wider than a phone screen, which pushed the sticky Trade bar off-screen.
- S-9: POST /schedule/preview returns an incomplete or past choice as {error} (shown on the form), not as HTTP 400; POST /schedule still refuses it with 400. The "At a date and time" picker starts on the next weekday whose 9:30 open is still ahead.
- S-10: The e2e gives its throwaway test account the Pro plan only around the scheduling steps (written straight into that run's temporary database, as Admin → Users would), then sets it back to free so the later free-plan checks are unchanged; the Close later step buys its own paper position first.
- S-11: Run history is a JSON column (scheduled_orders.history, newest last, at most 50 entries) added with ALTER TABLE, not a new table, to keep the database change to additive ALTER TABLE entries; last_result is kept and holds the latest line, so older screens still work.
- S-12: Schedule notifications go through src/messaging/notify-user.js (text for verified paid users with credits, otherwise email) on create, edit, run, failure, expiry and end date.
- S-13: Edit (PUT /schedule/:id) re-runs the same validation as create and is conditional on the run time it read, so it cannot collide with a run in progress; a finished or cancelled schedule cannot be edited. Step-up applies when the schedule is on, or is moved to, a real-money account.
- S-14: Pausing needs no step-up (it makes an order safer); resuming a real-money schedule does. A resumed order whose time passed by more than its window expires (never sent late).
- S-15: An end date applies to repeating schedules only and ends after that New York day; a run after it is never scheduled.
- S-16: A price condition ('above' / 'below' a level) is checked with the last price when the order runs; not met, nothing is sent, the history says why and the user is told; with no price available it fails safe (nothing sent).
- S-17: Scale-out closes the position in 2 to 10 steps, 5 minutes to a day apart: each step sells an equal part of what is held at that moment (the last step the rest), so no step can exceed the position; if the position is gone, the schedule ends with a note. A scale-out never uses the closing auction (its later steps run at other times) and never repeats.
- S-18: Stop, stop-limit, trailing-stop and bracket orders are now read by placeOrder itself (advancedOf in src/trading/brokers.js), so the order desk's existing routes are unchanged and scheduled orders reach them through placeOrder with source 'schedule' and every guard; limitOf still rejects these types on its own (an existing test relies on it). Shares only; brackets take whole shares and need take-profit above stop-loss for a buy (below for a sell).
- S-19: On the practice account, scheduled stop and stop-limit orders go to its existing order book (src/trading/paperorders.js); trailing-stop and bracket orders are Alpaca only, and other brokers get a clear refusal. These types are never auction orders: "At the close" / "At the next open" send them as timed orders, and the review says so.
## Deploys

- D-1 (2026-11-16): released flag removal, permanent layout layer, Chat, planning tools, AI explainers, comms drawer for users with a number, previous homepage kept, post-deploy smoke/rollback workflows; merge commit f392309; gates npm test 354/0, e2e 435 exit 0, security:check 0; no revert. The page-snapshot gate still flags Admin → SEO (Feature flags card gone) and the owner to-do list (flag steps gone): intentional, snapshot update for those two pages left for the owner.
- D-2 (2026-11-17): released scheduled trades slices 1-2 (market calendar with holidays and early closes, grace window and expiry, Alpaca auction orders, step-up on real-money schedules, the When choice on the quick ticket, order desk, positions and Scheduled trades page, clock and date pickers, Close later); merge commit 12e1b50; gates npm test 365/0, e2e 438 exit 0, security:check 0; CI, e2e, Deploy to Render (routing and database checks) and Verify live site (smoke plus 15-minute watch) passed; no revert. Follow-up aa35073 removed a node_modules symlink committed by mistake in c71fc5f. Not done: the signed-in paper schedule/edit/cancel/run check on the live site, because the SMOKE_EMAIL / SMOKE_PASSWORD repo secrets are empty and the live host is not reachable from this environment; the same flows are covered by test/schedule.test.js and the e2e against the mock broker.
- D-3 (2026-11-17): released scheduled trades part 3 release A (edit and pause, end date, run history, notifications via notify-user); merge commit f02d0e2; gates npm test 368/0, e2e 439 exit 0, security:check 0; CI, e2e and Deploy to Render (routing and database checks) passed; its live-site watch was cancelled when D-4 deployed 12 minutes later, and D-4's watch covered the same site; no revert.
- D-4 (2026-11-17): released release B (price condition, scale-out closes, a3d3fb6) and release C (stop, stop-limit, trailing-stop and bracket orders through placeOrder, f1f2a34) together as b089e52, to save one 15-minute pipeline cycle; gates npm test 373/0, e2e 440 exit 0, security:check 0; CI, e2e, Deploy to Render (routing and database checks) and Verify live site (smoke plus 15-minute watch) passed; no revert. The signed-in paper schedule/edit/cancel/run check on the live site is still not possible from here (SMOKE_EMAIL / SMOKE_PASSWORD secrets empty, live host unreachable); the same flows run in the e2e against the mock broker on every push.
- D-5 (2026-11-17): applied the previous session's three unpushed commits from patches 0001-0003 (fast Check 1 + deep check + revert-on-failed-live-check CI; Playbooks backend; Playbooks UI, business accounts, developer API v1) on main e108c38 with git am (clean, no conflicts) and pushed straight to main as the owner asked; local gates before push: npm test 389 pass / 0 fail / 3 todo, security-check and the new boot-check passed; e2e left to CI.

## Three assistants on one board (2026-11-26, Claude)

| ID | Decision |
| --- | --- |
| AI3-1 | **Three assistants, one loop.** Claude, Codex and Grok follow the same five steps in AGENTS.md: catch up, claim one row, small tested pushes, hand off with one next action, record. One rulebook keeps hand-offs exact whoever takes them. |
| AI3-2 | **Who does what best.** Claude: big multi-file changes and careful reviews. Codex: focused coding, tests, CI. Grok: market, news and pricing research and second opinions; it writes notes rather than code. This is a "Suggested" column, not a lock: any assistant may take a ready row when the others are idle. |
| AI3-3 | **Claims expire 3 hours after their last update**, and the next assistant writes "taken over from …". It is long enough for one working session and short enough that a usage limit never blocks a task for a day. |
| AI3-4 | **AI_HANDOFF.md stays the human board; ai/status.json is generated from it** (scripts/ai-status.mjs, `npm run ai:status`, plus the AI status workflow as a safety net). There is one source, so the two never disagree. The JSON is deterministic, so a test can tell whether it is out of date. |
| AI3-5 | **Both files are public** and say so. test/ai-status.test.js fails on anything that looks like a key, a token, an email address, an IP address or the server's own address, in the board, the JSON, AGENTS.md and the prompts. The server's IP was taken out of the board for that reason. |
| AI3-6 | **Web chats claim nothing.** Without push access, an assistant ends with a patch and a hand-off block in the board's exact format. The owner pastes them into Claude Code or Codex, which commits them. No half-claimed rows are left by chats that can't push. |
| AI3-7 | **The queue is ranked by revenue and trust against effort** (PRO_REVIEW.md §6, docs/archive/PLAN_GROWTH.md and the open briefs). It is sorted active, paused, ready by priority, blocked, done this week. Older rows go to docs/archive/AI_HANDOFF-history.md, so the board stays short. |
| AI3-8 | **Grok is an AI provider behind its cap.** XAI_API_KEY, base https://api.x.ai/v1, model from XAI_MODEL (default grok-4-latest, the current alias). It joins providers() (admin chat, router, AI team) only once its monthly cap is above $0, so a key alone never costs money. memberData is false until xAI's data terms are verified. |
| AI3-9 | **Caps per assistant, $0 by default for per-use billing** (src/ai/ai-loop.js, Admin → AI team → Work status). Claude through CLAUDE_CODE_OAUTH_TOKEN uses the owner's subscription and may run at $0; Claude on ANTHROPIC_API_KEY, Codex and Grok need a raised cap. Each run counts at its per-run ceiling, so the month's total can't pass the cap even without exact metering. Exact token metering is AI-01. |
| AI3-10 | **One automatic task at a time** (ai-loop.yml, concurrency without cancelling). Each run claims on main, works on ai/<assistant>-<task>-<run>, and opens a pull request; the gates are started explicitly, because a push with the built-in token starts no workflow. A claimed row updated less than 3 hours ago is never taken, even the same assistant's own, because an interactive session may be on it. |
| AI3-11 | **Cross-review before merge.** release-gates.yml merges ai/claude-* and ai/codex-* only on its second run with reviewed=true, which the review job starts once the other assistant finds no blocking problem (Codex reviews Claude; Claude reviews Codex, or Claude itself when Codex has no cap). Blocking findings send the row back to ready with the PR named. Grok adds a non-blocking market and product review when billing, trading or AI-pick files change. The run name "(reviewed)" keeps the second run from starting a new review. |
| AI3-12 | **At a usage limit a row is paused with its reset time** (5 hours for Claude, 1 hour otherwise, unless the provider says). Any other failure puts the row back to ready, so the next run or another assistant continues. Grok only writes notes under docs/research/ (path and content checked: no emails, addresses or key-like text). |
| AI3-13 | **No paid keys needed** (2026-11-26, owner's request). Claude runs on the owner's subscription (CLAUDE_CODE_OAUTH_TOKEN). Codex runs through its GitHub integration on the ChatGPT plan: the loop opens a task pull request with a brief (ai/tasks/<ID>.md) and comments `@codex …`. Grok runs on grok.com with its GitHub connection, and its result comes back through the AI hand-off inbox. The per-use keys stay optional behind the $0 caps. |
| AI3-14 | **The `@codex` comments come from the owner's token when one is set** (CODEX_MENTION_TOKEN). Codex answers mentions from people who use Codex, and a comment from the workflow's bot may be ignored. Without the token the loop still comments, and the board tells the owner to repeat the line if Codex stays silent. Codex through GitHub is preferred over its API key, because it isn't billed per use. |
| AI3-15 | **Codex's review verdict is read from its own words.** "Didn't find any major issues" (in a review or a comment from the Codex bot, CODEX_BOT_LOGIN overrides the name) starts the gates again with reviewed=true. Anything else sends the row back to ready, naming the pull request. A Codex task row stays `active` while Codex works, and is marked done "in review" once its pushes pass the gates. |
| AI3-16 | **The AI hand-off inbox accepts only issues from people with write access** (the owner, members and collaborators; the repo is public, so anyone can open an issue, and the owner works from more than one GitHub account). It takes a hand-off and a docs/research/ note, never a patch: patches go through Claude Code or Codex, which test them. The same public-safety check as the board (findPrivate, now shared from scripts/ai-status.mjs) and the board's test run before the commit. |

## Two-factor sign-in policy (2026-11-26, Claude)

| ID | Decision |
| --- | --- |
| SEC-1 | **"Require two-factor sign-in" is a site setting (`mfaPolicy`), off by default** (src/core/mfa-policy.js, Admin → Security). While it is off, nothing changes: members may still turn on an authenticator app or add a passkey, and sign-in asks for a code only if they did. |
| SEC-2 | **The scope is one of three:** admins, live-trading accounts, or everyone. "Live" means an account with a connected real-money brokerage (accountsFor()), and it covers admins too, since they can turn live trading on for others. Passkeys always count as two-factor. |
| SEC-3 | **Grace period** (0–90 days, 7 by default). It starts when the policy was turned on, or when the member joined if that was later. During it, members in scope see a banner with the date and "Set up now". After it, the API answers 403 `mfaSetupRequired` and the app opens Settings → Security. The sign-in, set-up, Security and sign-out routes always answer, so nobody is locked out. |
| SEC-4 | **The switch needs admin plus the password step-up** (the Admin unlock already used for Keys and the server settings). It is written to the audit log (`mfa_policy_changed`), and the page shows who changed it and when. Turning it on is refused (409) while no admin has two-factor or a passkey, so the owner sets one up first. Every scope covers admins. |
| SEC-5 | **Recovery codes:** ten one-time codes, made when someone first turns on the authenticator app or adds a passkey, if they don't have any yet. They are shown once and stored as hashes, and one works in place of the authenticator code at sign-in (audited). |

## The page gate's baseline after the redesign (2026-11-26, Claude, QA-02)

| ID | Decision |
| --- | --- |
| QA2-1 | **Reviewed before regenerating.** The gate on main against the 2026-11-16 baseline found 131 distinct differences. 32 were "missing", 1 "no longer visible" and 3 "moved below the fold"; the rest are disclosures that are still there but sit further down, because content was added above them. Each one was checked against the code and the decisions before the baseline was written. |
| QA2-2 | **The "Good to know" lines are guide text, moved into the "i" panel on purpose** (H-1 and H-5, 2026-11-22). The baseline had counted them as disclosures. Every risk and legal disclosure stayed on the page (H-5); the footer disclaimer, the not-advice lines on scores and AI, and "The risks in plain words" are unchanged. |
| QA2-3 | **The other differences were intended:** the admin menus (new tabs such as Routing, Database and Security); the new homepage hero; the privacy page naming Oracle Cloud instead of Render; and the plan comparison and AI credits on Plans & billing, which add figures. No plan price or fee changed. |
| QA2-4 | **Real regressions were fixed, not written into the baseline:** on Retirement, two account dropdowns had no label and three scrolling tables couldn't be reached by keyboard (axe). |
| QA2-5 | **The gate is stable from day to day.** The browser clock is fixed (FIXED_DAY, set on each context), and numbers inside a date (a last sign-in, a day picker) aren't counted as figures. A date is never a price, fee or balance, and the old baseline failed on every new day. test/layout/baseline.mjs writes a new baseline only from a run without failed pages, and its note asks for this review first. |

## The chain and deploy-right-away (2026-11-26, Claude, TEAM-03)

| ID | Decision |
| --- | --- |
| CH-1 | **One branch per task** (`ai/task-<id>`) with its brief and progress note (`ai/tasks/<ID>.md`). Whichever assistant continues reads it, so a task is never started over. |
| CH-2 | **Chain order:** Claude, Grok, Codex (research rows: Grok first). The chain skips an assistant that has no key or plan, has no room under its cap, is waiting for its reset, or failed 3 tries on this task. When all three are at their limits the task waits for the first reset (hourly schedule). |
| CH-3 | **Reset times live on the public board** (the Assistants table, "Reset (UTC)"). The estimate is 5 hours for Claude and Codex and 1 hour for Grok, unless the provider says otherwise. A wrong guess only costs one extra hourly check. |
| CH-4 | **Grok codes behind its cap.** It reads the brief, the progress note and the files it asks for, writes a patch, and gets 3 tries to pass npm test and the clean check. Its patches may never touch workflows, the board, AGENTS.md, the legal and compliance reviews, `.env` files or the key store (scripts/ai-grok.mjs FORBIDDEN). |
| CH-5 | **Deploy right away:** release-gates.yml merges the task pull request itself (squash) once every gate passes, then starts the deploy; post-deploy.yml rolls back if the live site fails. I used the gates' own merge rather than GitHub's auto-merge setting, which would need repository settings and branch protection. |
| CH-6 | **The owner-approved label** holds a pull request that touches workflows, LEGAL_REVIEW.md, COMPLIANCE_REVIEW.md, secrets (key store, `.env`), billing going live (Stripe code or live-mode words) or live-money trading (brokers, execution, risk, broker connections). The gates label it `needs-owner-approval`. |
| CH-7 | **The cross-review comes after the merge.** Codex reviews Claude's work (`@codex review` on the merged pull request); Claude reviews Codex's and Grok's (claude-code-action). Blocking findings become `FIX-nn` at the top of the queue, which replaces the old "review before merge" hold. |

## PAPER-02 (2026-11-29): paper for everyone

The owner asked that everyone can run the advanced algorithms and AI strategies in paper mode. Decision: on the practice account the free plan runs the strategy optimizer (with its credits), AI morning picks, AI intraday trading and automatic AI-signal trades. Plans differ in limits (how many, how often, credits) and in real money (Pro for a real account, Elite for real-money AI automation, always with the password and step-up). Reason: people should see a strategy work, losses included, before paying; nothing on paper costs anyone money.

## 2026-11-30 · Menu: what is combined (Claude, owner request)

Combined only where two entries did the same job: Workspace into Chart (both chart layouts), and the Weekly brief into Performance (a summary of it). Plans & billing joins the main list so it is always shown. Not combined:
- Settings with Security & protection: a second row of tabs on Settings.
- Get started with How to earn: Get started hides itself after setup.

Old addresses redirect to the tabs, so no link breaks.

## 2026-12-03 · Maintenance never pauses trading (owner)

The owner: "Never pause trading because of development or construction; remove the line on top that says Brightolio is under maintenance."
- Maintenance mode no longer refuses orders (live or paper), and no longer pauses the scheduler, bots, Playbooks, equalize or the pair engines.
- The pages show no maintenance banner.
- The switch stays as a note in Admin → Database and /internal/verify.
- oracle-migrate.yml's verify step now expects the paper trade to go through with maintenance on.

Risk accepted: an order placed while the database is being copied could miss the copy. Database moves are rare, and are run outside market hours.

## 2026-12-04 · Live-UI effects and Calm mode (owner request, Claude)

- The owner asked for the live price flash, a turning gradient border ("beam"), a ticker tape, count-up numbers, toasts and sparklines (public/fx.js).
- **Calm mode is now off unless the user turns it on.** Before, it was on by default, which hid every price flash. It stays in Settings and still stops the flashes.
- "Reduce motion" on the device stops every turning, pulsing and scrolling effect.
- The beam uses one colour, the accent blue/cyan, and never green or red: those colours mean gains and losses.
- On the landing page, only the main call to action has the beam.
- Toasts report what the brokerage answered (filled, sent, rejected) and the user's own price alerts. They never invent urgency, and they close by themselves after about 4 seconds.

## CHART-01 · linked charts and drawings on the account (2026-12-07, Claude)

- Three links, each a toggle on the 2- and 4-chart layouts: **symbol** (off by default, so the usual setup of four symbols stays), **timeframe** (on by default, as before; off gives each pane its own and the timeframe buttons set the active pane) and **crosshair** (on). Turning a link on makes every pane agree with the active one.
- The linked crosshair marks the bar that *holds* the time under the pointer, so a daily pane follows an hourly one. Panes that don't cover that time show nothing.
- Drawings are stored per user, symbol and timeframe in their own table (not user_settings), so one chart's save never rewrites the others. The device keeps a copy so a pane opens drawn at once; the account wins when both have drawings, and drawings found only on the device are sent up once (no drawing is lost by the move).
- Co-pilot and automatic drawings stay unsaved: they are worked out again from the chart.

## LADDER-01 · price ladder (2026-12-06, Claude)
- The ladder only fills the ticket (side, Limit, price); the ticket's Review and confirm still send the order. It never posts anything itself.
- Stocks show the best bid and ask only, with the feed named (IEX is not the consolidated NBBO); US stock depth needs a licensed feed (OWN-06). Crypto shows the full book, grouped per row: bids at or below their price, asks at or above, never better than the book.
- It holds still while pointed at, focused or just tapped, and redraws only when its rows change, so a row never moves under a click.
- Placed at the end of the Trade pages so no disclosure moves down (the page gate's 100 px rule); pinning it beside the ticket is a later option.

## SEC-09 · the backup Oracle server (2026-12-14, Claude, owner request)
- A warm standby, not two servers serving at once: SQLite has one writer, and two live copies would split orders and accounts. The backup holds a copy and is promoted only by a person (switch or failover); no automatic failover, because a network blip would otherwise move the site and lose up to 30 minutes of data.
- The copy goes every 30 minutes through GitHub Actions (both SSH keys are already there; nothing new on the servers), encrypted on the main server with the shared ENCRYPTION_KEY, so GitHub only carries encrypted bytes.
- Roles live on the servers (REPLICA=1), not in GitHub variables: after a switch nothing has to be renamed, and a copy can only go into a server marked as the copy (snapshot-in refuses otherwise).
- The copy turns every visitor away (503 with a link) instead of serving stale pages: an order placed on a copy that is about to be overwritten would be lost or sent twice.
- Only the server the main address reaches runs jobs once a failover has happened: a server that sees the main address answered by the other server stops its jobs, so an old main server coming back never runs a bot twice.
- The DNS record moves by hand (an issue says which), or by itself once a Cloudflare token is added: no DNS key exists today.
- 2026-12-22 (BRKT-01): the two starting bracket templates are labelled as examples, not suggestions. A template never sizes an order with borrowed money. With the kill switch on, a practice stop or target that is already waiting still sells, as at a brokerage; new buys stay blocked.
- 2026-12-22 (ADMIN-OPEN, the owner's order): a signed-in admin has full access to Admin with no second password, code or Google question. This replaces the step-up parts of KS-5, OR-9, SEC-4 and KEYS-GOOGLE. Kept: the admin role on every route, sign-in sessions only (no API keys), the audit log, hidden key values, a plain confirm and a typed word for what cannot be undone, and the confirmations before real-money trades.
- 2026-12-22 (STAGE-01): a list sends its sells first, so their money can pay for the buys. An order leaves the list before it is sent: after a crash one order can be missing from the list, but none can be sent twice. When a brokerage gives no clear answer, the order comes back marked "check your open orders first". Up to 20 orders per account; stocks and funds only, simple and bracket orders.
- 2026-12-23 (ALP-CONNECT-02): an Alpaca Connect sign-in finishes only in a browser signed in to Brightolio as the member who started it, and is saved only after the account could be read. Alpaca's 401 reaches our pages as 409, because a 401 from us means "signed out of Brightolio".
- 2026-12-23 (ACCT-01): a test application is always a made-up person (the server replaces the identity, whatever the form sends) and goes only to Alpaca's sandbox address. Test accounts are kept apart (broker_tests) and belong to no member. Closing accounts and moving money stay at Alpaca, not in Admin.
- 2026-12-23 (ACCT-02): Brightolio does not type into Alpaca's site for the customer. A web page can't, and a browser on our server that did would hold people's Social Security numbers and passwords. Fully automatic opening is what Alpaca's Broker API is for (our 5-step form already sends it); until those keys exist, the helper copies the answers.
- 2026-12-23 (ACCT-03): the assistant stores no questionnaire answers at all, not even the income range; nothing in the app uses it yet. Reminders and deposit notices go out only while its Admin switch is on.
- 2026-12-23 (ASSIST-01): Assist types only in the Android app, from a script inside the APK, behind its own switch until Alpaca agrees in writing. Connect stays in the phone's browser tab. When no single list option clearly fits, the member picks.
- 2026-12-23 (BRK-STATE-01): every brokerage sign-in uses src/core/connect-state.js. A sign-in never finishes in a signed-out browser, and errors go back as codes, never as text.
- 2026-12-23 (EARNW-01): the options check warns and never blocks. An estimated earnings date is called an estimate, and simulated prices are never used for the usual earnings move.
- 2026-12-23 (ASSIST-03): Assist never handles two-factor codes; it pauses. The support letter is sent by the member from their own email, since Alpaca has no form we can prefill. Gains for a month show "Not known" when Brightolio has no recorded trades, instead of zero.
- 2026-12-23 (RISK-02): blocked orders are announced once per rule and New York day, and only for automations. By inbox and push, so it costs nothing.
- 2026-12-23 (EXPORT-01): a week runs Saturday to Friday. Open lots are shown before wash-sale adjustments, and the page says so.
- 2026-12-23 (GAP-01): long side only, and no plan until the price trades above the range high; inside the range the page offers a price alert.
- 2026-12-23 (SIMCOST-01): cost presets are our own round numbers (0.03, 0.15 and 0.5% a side), not a broker's quote. Ruin means half the money gone from the high.
- 2026-12-23 (TG-01): Telegram is for admins only and is read by asking (getUpdates) instead of a webhook, so there is no new public address. The bot takes no commands and places no orders.
- 2026-12-23 (WALK-01): pages with fixed rules get a period-by-period check, not one called "out-of-sample", because nothing is fitted there and that name would claim too much.
- 2026-12-23 (ALERT-04): a dragged alert is saved only after "Move alert", so a slip of the finger can't change it. A trend alert keeps its own copy of the line, so deleting the drawing doesn't silently remove the alert.
- 2026-12-23 (SMS-CONSENT): the pages promise no marketing texts. Any promotional text later needs new wording and its own consent first.
- 2026-12-23 (VON-01): the Vonage switch starts on because the owner asked for it. The missing keys keep it silent, and it texts admins only, so members' texts still go through Twilio or Telnyx.
- 2026-12-24 (HOME-02E): one shared paper book instead of one per member, so the record can't be restarted to look better. The AI explains and never picks. Dividends are booked on the ex-dividend date and wait in cash until the next monthly rebuild; the two comparison funds put theirs back in at once.
- 2026-12-24 (VON-02): automatic replies on the Vonage number reuse the text line's rules (src/messaging/textline.js), so both numbers have the same locks. Alerts and notices still go only to admins from this number.
- 2026-12-24 (SECT-01): a switched-off section is hidden, not blocked in the API, because Home and other pages share the same data routes and running bots must keep working. Admins see the same menu as members, so the video shows the real thing, and can still open a hidden page by its address.
- 2026-12-24 (HOME-03): the owner asked for a shorter homepage, so the test that kept every old sentence now covers the Yiddish page only. The English page has a word limit, a list of stock phrases it may not use, and the risk facts it must keep.
- 2026-12-24 (PAY-01): the return from Stripe confirms the plan with Stripe itself; the webhook stays the main path and the only writer of the billing history.
- 2026-12-24 (PLAY-01): the owner asked for every Android release to reach Play Console by itself. Automatic uploads are fixed to internal testing; closed testing or production still takes a run by hand.
- 2026-12-24 (VON-03): the status address goes with each text instead of into the Vonage account's settings. It needs no dashboard page and changes nothing else in the account.
- 2026-12-24 (PLAY-02): Google Play uploads use keyless sign-in, limited to this repository, instead of a service-account key kept as a secret.
- 2026-12-24 (ERR-02): error monitoring stays on our own server instead of an outside service, so no member data goes to a third party. Only mistakes in the code are sent, never server answers or offline errors.
- 2026-12-25 (HOME-02F): Brightolio doesn't offer or advertise high-frequency trading. It teaches why speed is out of reach with a simulator, and points members to slower styles.
- 2026-12-25 (SEC-ADMIN): sign-up still doesn't ask members to confirm their email; only admin access needs a proven address.
- 2026-12-25 (BETA-01, ACCT-01): the beta notice starts on, because the owner asked for it to be shown. Account labels are hints with their reasons; removing an account stays a decision by hand.
- 2026-12-25 (SEC-ADMIN): the owner must never be locked out of Admin, so no code takes admin access away by itself. Only an admin does, by hand.
- 2026-12-25 (SEC-27): the owner chose the three questions, asking at sign-in and before big changes, and Google as the way back in. This replaces the no-second-step rule of 2026-12-22 for admins who saved answers. Answers are typed only in Admin, never in a chat or the repository.
- 2026-12-25 (AKO-01): Akoya accounts are view only and never appear among the accounts a member can trade from. Akoya's test accounts are made up, so only admins see them and they never count in a net worth. The firms offered are a setting (AKOYA_PROVIDERS), because Akoya shows its IDs only after sign-up.
- 2026-12-25 (PAY-03): a plan or credit pack paid from a bank counts only once Stripe reports the money arrived. If the first payment fails, the subscription is cancelled, so nothing is taken later. Renewals, and the first charge after a free trial, keep the plan on while the payment clears; a failure then stops it.
- 2026-12-25 (PAY-04): texts to the owner and texts to members have separate switches, both off, because the owner's can start before the carrier campaign covers members. Members choose payment texts themselves with a tick that is empty at first. The owner's texts name a member by number.
- 2026-12-27 (ACCT-04): where an account was opened is written on the account at sign-up, never guessed. "Not sure" became "Signed up only", which states what the account did. An older account with no record says "Not recorded" until its next visit; accounts from before the first Android build (2026-10-30) are Website.
- 2026-12-27 (SNAP-01): SnapTrade links outside brokers for Pro only, never the five brokers Brightolio links directly (those cost nothing per member). Every order is confirmed by the member against the broker's own estimate, so strategies, bots, texts and Close all cannot use these accounts for now. The broker list comes from SnapTrade, not from a list here. "Reconnect" makes a new link instead of repairing the old one, so a link sent to somebody else can never give the sender that person's account. After Pro ends, links stay three days, then are deleted at SnapTrade, which bills per linked member. Webhooks up to two days old are accepted, because retries start after 30 minutes and a message only causes a fresh read.
- 2026-12-27 (BTOOL-01): The free plan shows one linked broker on Every broker; linking through SnapTrade stays Pro, because SnapTrade bills for every linked member. Bright Cash rounds whole shares up, so the cash asked for is reached, and shows the real total before the confirm. Its cash level only sends a notice: no sale ever starts by itself. An order list is good for four minutes, because SnapTrade's own order check lasts five. Practice and real accounts never share one list.
- 2026-12-27 (BTOOL-01 part 2): On a linked broker nothing sells by itself, not even a trailing stop: the member gets a notice and confirms, and the pages say a price can fall further first. Buys never count on unsettled sales. For 24 hours after its own orders a strategy trusts its own share count, because brokers can be slow to show new shares and a second buy must not come from that. Changing a strategy's account to or from a linked broker starts its share count again.
- 2026-12-27 (BTOOL-01 part 3): The word that sends a real order by text is CONFIRM with the PIN, not YES, because YES is an everyday answer and already has other uses in texting. Telegram replies cost no credits, because sending them costs nothing. Journal trades get a name made from the trade itself, because SnapTrade's own transaction ID can be missing or change. Verified results count all real accounts of a member, keep the record when someone leaves, and leave out a gain over 25% in one day; losses always count. A day on which a broker gives no deposit list is not saved, so a deposit can never look like a gain.
- 2026-12-27 (FREEZE-04): a request to a data provider is not repeated after a full wait, and each kind of data has its own gate, so slow options data can't switch off stock prices. A refusal (4xx) or a rate limit never closes a gate. Orders are not affected: they keep their own circuit breakers.
- 2026-12-27 (REPLAY-01, WATCH-01): the replay practice never reaches the server, so it can't be mistaken for an order. Account alerts are free, because they protect money; the daily report is Pro. Neither uses email or text.
- 2026-12-27 (CARD-01): the test card has its own Stripe key and never uses the billing key, which may be live. Its refills never sell in a real account, because the card's money is pretend. Stripe gets a made-up cardholder, so no member data leaves the site for a test.
- 2026-12-28 (SNAP-02): a bot on a linked broker proposes and never places, because the member confirms every order there. The review is worked out again when it is opened, so an old notice can't bring an old order. An order the broker did not clearly answer counts as bought, so it is not bought twice.
- 2026-12-28 (EMAIL-01): replaces the 2026-12-13 decision that members never confirm their email, at the owner's request. It is a code and not a link, because a link could be clicked by the wrong person. It asks only accounts made while the switch is on.
- 2026-12-28 (FREEZE-03): while a data source is late, the ticket shows the last good price with its time, at most 10 minutes old, and no bid or ask, because an old spread would mislead a cost estimate. The page is never sent an old price without saying so, and orders don't use it.
- 2026-12-28 (MARGIN-02): the meter never blocks an order and never says an account is safe. It uses the broker's requirement when there is one, and otherwise a labelled 30% estimate, because brokers set their own house requirement and switch to the new rule at different times.
- 2026-12-28 (TREND-05): a panel is a checked rule over a fixed list of figures, not generated code, so its numbers can always be explained and an AI answer can't run anything. Words that can't be checked are shown as not used instead of being guessed at.
- 2026-12-28 (GROW-08): creators earn only the plan credit every member gets for an invited subscriber. Pay per trade or per funded account is what regulators fined, so it is not offered.
- 2026-12-28 (BRK-01): no broker rate is built into the site, because published lists disagree. An admin enters each one from the broker's own page, and it is hidden after 45 days.
- 2026-12-28 (TREND-06): panel alerts go to the app and push only, so an active list can't use up a member's text credits.
- 2026-12-28 (WS-01): "in place of watchlist" means the Workspace takes the Watchlists spot in the menu; Watchlists stays as the tab beside it, because no feature is removed.
- 2026-12-28 (TREND-07): a rule's past is always shown beside all days of the same stocks, never as a score or a "works" label.
- 2026-12-29 (SEC-30): requiring two-factor applies first to users, not admins, so the switch can never lock the owner out; including admins stays a separate choice that needs an admin with a second factor.
- 2026-12-29 (WS-03): Workspace boards have no limit a member meets; the server stops at 1,000 boards and 5 MB a save so one account can't fill the database. The map colors a short position by the price's move and says in its label what it meant for the member.
- 2026-12-29 (SEC-32): Node.js 26 rather than 24, because 24 is already in maintenance and ends a year earlier (April 2028 against April 2029). 22 and 24 stay allowed for local work.
- 2026-12-29 (PRO-01): a broker is "live" on the public pages when a member can link it today (Schwab and TradeStation need Brightolio's app keys); the owner can override each. Public price charts stay off until a data license covers them (OWN-06).
- 2026-12-29 (PRO-02): live prices stay on Server-Sent Events, one stream per tab, not a WebSocket: prices only flow to the browser, and it reconnects by itself through every proxy. Indicators are worked out in full when a bar changes instead of bar by bar: each takes at most 11 ms on 5,000 bars, and a full pass can't drift.
- 2026-12-29 (PRO-03): the menu has a ninth group, Invest, next to the eight the owner listed, because long-term investing pages fit none of them. Text size scales the type tokens, not the browser's zoom, so phone layouts keep their width. The order checks inform; the server still decides, so a check that can't load never blocks an order.
- 2026-12-29 (PRO-04): paid plans show up to 8 charts per layout (it was 4), because the owner's list asks for 6 and 8-chart grids and there is one paid plan. New drawings show on every timeframe; the ones from before stay on the timeframe they were drawn on. Indicator alerts are checked on finished bars only, so they come a few minutes later but never on a value that then changes. A quiet chart is described ("No trades for N minutes"), never called a halt, because the price source doesn't report halts.
- 2026-12-29 (PRO-05): price protection is on for everyone at 10% through the market and only asks a person to confirm; an automation is refused, because nobody is there to look. A low buy limit or a high sell limit gives nothing away, so it is never held. When the price or the halt list can't be read, nothing is held back. On a real brokerage a change is sent as a change; the brokerage gives the order a new number.
- 2026-12-29 (PRO-06): the bottom bar follows the owner's spec (Watchlist, Charts, Trade, Positions, Orders) and keeps Menu as a sixth tab, so every page stays reachable; members are told once and can keep the earlier bar. A connection counts as weak on 2G, on 3G under 0.7 Mbps, with the browser's data saver, or when the middle of the last answers took over 1.8 seconds; a fast connection with a long delay does not. A swipe never starts on a chart, a form or the edge of the screen.
- 2026-12-29 (PRO-07): conditions that need price bars are read for the 300 most traded stocks (150 with a script) that pass the other conditions, and the page says so when there are more. A missing figure never counts as a match. Crossings, patterns and scripts use finished bars only. The first run of a saved scan only remembers what already matches. A scan that matches over 400 stocks sends no alerts. Automatic buying from a saved scan is off unless ticked, and stops at 5 buys a day.
- 2026-12-29 (PRO-08): option prices are labeled delayed unless the full quote feed is switched on. With two expirations the risk graph ends on the first, and the later contract is valued by the model. Chances use the implied volatility of the legs and a normal-ish price model, and say so. Pages ask for the rows on screen every 5 seconds in market hours; the server asks the market at most once per contract in that time, whoever is looking. A credit is a negative limit price in the builder, as at the brokerage.
- 2026-12-29 (PRO-09): the sync stream carries only which topic changed; each screen reads the content again through its normal route. The latest change wins, with the replaced version kept, instead of merging. Each screen keeps its own open board. Panel windows are plain browser windows linked through a BroadcastChannel; browsers allow opening them only after a press, hence the Reopen button. Swiping a watchlist row starts as right = trade, left = alert, and neither sends anything.
- 2026-12-29 (PRO-10): release dates come from the agencies' own calendars, read daily; a dated list in src/market/econ.js stands in for months they don't give, and each row says which it was. Forecasts are never made up: without a licensed source the column stays empty. Filings are explained by their official item number, not by AI. An earnings date worked out from past reports is always marked as an estimate and never triggers a reminder.
- 2026-12-29 (MAIL-01): the sender's plain text stays the source and the page is made from it, so no sender writes HTML. The first link of a paragraph's own line becomes the button only when it points to this site. Opening an unsubscribe link changes nothing, because mail scanners open links; the button or the mail app's own unsubscribe does. A bounce stops everything except codes; a spam report stops only the optional kinds. A new-sign-in notice for a known browser on another network goes out at most once a day, because phones change networks often. The practice account sends no order emails.
- 2026-12-29 (MAIL-02): a group email is sent in small lots by a job, so it survives a restart, can be stopped, and goes on the next day when the free daily limit is near. One group email at a time. Emails to one person go out at once and are kept in the business inbox like any reply.
- 2026-12-29 (NAV-01): seven places don't fit the bar of a small phone, so Workspace took Watchlist's place (the owner asked for that swap earlier for the menu); Watchlists stays one tap further. Admin → Sections can still switch these pages off, so the owner keeps that control.
- 2026-12-29 (BROK-01): brokers are marked with their letters in our own style; their logos are trademarks and need each broker's permission. The list of all brokers follows the Free and Pro rule of Every broker. A card lists what works here, not everything the broker offers. Real and test money are never added together.
- 2026-12-29 (EXEC-03): one-tap orders work on practice and test money only. Every real-money order keeps its review, so nothing is sent by a slip. A saved order keeps no price, because yesterday's price would be wrong today.
- 2026-12-29 (PAY-05): embedded Checkout, not our own card form. Stripe keeps the card fields, 3D Secure, wallets, bank payments and promotion codes, and the webhook stays the one place that turns a plan on.
- 2026-12-29 (PAY-06): when a switch cannot be paid, Stripe is told to leave the plan as it was (error_if_incomplete), so nobody ends up with an unpaid change.
- 2026-12-29 (LINK-01): the shortcuts of Charts and Options show only while that section is open, and every other link is in the pages. The menu keeps its entries, names and order.
- 2026-12-29 (BOOKS-01): Business Books uses the journal of Bookkeeping for expenses and contributions, and computes Stripe from its balance transactions instead of posting them. Income typed into Bookkeeping is shown beside the profit, not added, because it can be the same money. Disputes are taken off income.
- 2026-12-29 (QBO-01): Business Books stays the main record; a text saves there first and then in QuickBooks. PROFIT and EXPENSES answer from Business Books, because it has the Stripe figures. The owner's QuickBooks uses its own key names (BOOKS_QBO_*), so saving them never switches on the members' QuickBooks.
- 2026-12-29 (BROK-02): brokers are listed by what they offer and what can be linked, then by the alphabet. No scores or "best" labels, because that would read as advice. A fact the sources disagree on shows "See its page".
- 2026-12-30 (Claude, PRO-11): the no-code builder writes Brightolio Script instead of having its own engine, and a shared link shows a snapshot, so a later change by its maker never changes what others see.
- 2026-12-30 (Claude, BOOKS-02): only sure things are sorted without asking (a rule, a recurring bill, one matching entry with the same payee). Everything else waits with a suggestion, and nothing is deleted for the owner. Bank income counts in profit only once the owner marks it as income.
- 2026-12-30 (Claude, BOOKS-03): nothing worked out is stored; every total is replayed from the list of transactions, so one correction fixes all that follows. A sale of more than the books hold is flagged and counted as 0 gain, never guessed. Splits, mergers, spin-offs and assignments in a broker's file are listed for a person. src/wealth/tax.js stays as it is for members' own tax page.
- 2026-12-30 (Claude, BOOKS-04): daily values use prices as they were (unadjusted), because the books hold the real number of shares on each day; benchmarks use prices with dividends. Money that comes in counts from the morning, money that leaves from the evening. Concentration limits warn on the page only, with no email or text. International prices, more news and statement reading need a paid provider, so they wait (OWN-06).
- 2026-12-30 (Claude, QBO-02): QuickBooks itself is the record of what was sent (entry numbers), not a list here, so a restore or a second server can't double an entry. The daily run only adds entries; a day's difference is a correcting entry on that day. The owner's books use the site's one Intuit app unless separate BOOKS_QBO keys are saved.
- 2026-12-30 (Claude, BOOKS-05): a bookkeeper's entry that waits is left out of every figure until the owner approves. There is no public link to the books; sharing is by invited accountant or by file. Only splits and new names are added with one press; a merger or spin-off needs the owner's figures.
- 2026-12-30 (Claude, SUP-02, LOOP-03): the owner said yes to both. A contact message keeps only the kind of device, the browser's name and the path of our own page, never an internet address or anything after the `?`. The loop's pause covers new runs and reviews; tests, deploys and the repair of a failed run go on.
- 2026-12-30 (Claude, WS-02): a shared board travels inside its link, so the server stores nothing and no link can be guessed. Notes, lists, saved panels and the account stay out, also when somebody writes such a link by hand. The board is added only after the member presses the button. Lines on Workspace charts are for looking; moving an order stays on the full chart, with its review.
- 2026-12-30 (Claude, E-07): linked orders on the practice account: cancelling one cancels both, as brokers do; a pair whose order would fill at once is refused, because nothing would be left to link; two sells share the same shares. On Alpaca accounts the Trade page already sends the broker's own OCO (a target and a stop); a pair of two entries is not offered there, because the broker does not link those.
- 2026-12-30 (Claude, Android): the website's in-page payment form (PAY-05/06) is not put inside the Android app. Google Play's payments policy covers paying for digital subscriptions inside an app from the Play Store, so Plans & billing in the app keeps opening the website until the owner chooses Play's billing or an alternative billing program (OWN-23).
- 2026-12-30 (Claude, E-12): a walking limit order on the practice account fills only at the bid or ask its limit reaches, never at the last price, so practice results are not better than a real order's. It needs a fresh bid and ask and regular hours, takes at most 200 steps, and three may walk at a time. On brokerage accounts it waits: every step there is a changed order at the broker, which needs its own limits and an Admin switch that starts off.
- 2026-12-30 (Claude, Android, OWN-23): the owner chose Google Play Billing for the Play Store app. The app never grants a plan: every purchase goes to the server, which checks it with Google and acknowledges it (docs/PLAY_BILLING.md). The website keeps Stripe.
- 2026-12-30 (Claude, BROK-03): notes on a broker's keys link only to the broker's own site or snaptrade.com, and Brightolio has no key field for a SnapTrade broker. Vanguard UK is no longer taken for Vanguard (US).
- 2026-12-30 (Claude, BROK-03): the owner approved the broker setup notes for members. They are on by default in the code, and the Admin switch still turns them off. Every other tool across brokers still starts off.
- 2026-12-31 (Claude, LETF-02): the owner turned on the longer leveraged ETF card for members. It is on by default in the code, like the broker setup notes, and the Admin switch still turns it off.
- 2026-12-31 (Claude, X-05): the automatic order limits are off until a member sets them, so nothing that runs today changes. An order the broker refuses still counts toward the daily limit, so an automation that repeats itself is stopped too.
