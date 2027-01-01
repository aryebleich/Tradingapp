# Code structure

Where code lives, so a new file has one obvious home. The server modules were 190 files in one flat `src/` folder; they are moving into domain folders (UX-02, 2026-12-03), one group per commit, with every reference rewritten by `npm run move -- old=new ...` (scripts/move-modules.mjs) and the full test suite run before each push.

## Top level

| Folder | What is in it |
| --- | --- |
| `server.js`, `cluster.js` | The web server (routes wired here) and the multi-core starter |
| `src/` | Server modules, by domain (below) |
| `public/` | The browser app: `app.html` + `app.js` (shell, router, Home, ticket), `pages/` (one module per page or section), `i18n/` (Yiddish), the public site (`index.html`, `site.css`, `site.js`), and the shared stylesheets (`styles.css`, `theme.css`, `layout.css`) |
| `test/` | `node --test` suites (`*.test.js`), `e2e/` (Playwright flows), `layout/` (the page gate), `golden/` (baselines) |
| `scripts/` | Repo tools: the AI loop board, registry, tokens, clean check, mover, maintenance |
| `docs/` | Plans, architecture, registry, research, archive |
| `ai/` | The AI team board (status.json, prompts, requests, task notes) |
| `android/`, `device/` (on its branch), `edge/`, `deploy/`, `security/`, `i18n/`, `data/` | Apps and hosting pieces |

## `src/` folders

| Folder | Domain | Examples |
| --- | --- | --- |
| `src/billing/` | Plans, prices, Stripe, credits, trials, add-ons, sponsored listings | `prices.js`, `payments.js`, `stripe-events.js`, `credits.js` |
| `src/trading/` | Orders, brokers, the order desk, paper trading, fees, margin, options, automation engines | `brokers.js`, `desk.js`, `paperorders.js`, `fees.js` |
| `src/market/` | Market data and research: sources, quotes, calendars, fundamentals, scanners, news | `datasources.js`, `market-calendar.js`, `scanner.js` |
| `src/ai/` | AI features and the assistant: chat, agents, AI picks and funds, the MCP server, the AI team loop | `assistant.js`, `mcp.js`, `aitrading.js` |
| `src/wealth/` | Investing and planning: long-term plans, retirement, tax, statements, values investing | `invest.js`, `retirement.js`, `tax.js` |
| `src/messaging/` | Notifications, email, SMS, voice, push, the phone hotline | `notify.js`, `comms.js`, `webpush.js` |
| `src/admin/` | Owner tools: admin pages' server side, analytics, SEO, hosting, backups, setup | `server-admin.js`, `analytics.js`, `backup.js` |
| `src/core/` | Platform: database, settings, auth and security, jobs and scheduler, caches, keys, time | `db.js`, `auth.js`, `jobs.js`, `keystore.js` |
| `src/aim/` | The AI Portfolio Manager (AIM-01): and with real money (AIM-02) | `rules.js` (the limits), `live.js` (the only file there that reaches a broker), `research.js`, `engine.js`, `routes.js`, `rulebook.js` |
| `src/alpaca/`, `src/ext/`, `src/rotation/`, `src/tradetools/`, `src/business/`, `src/aichat/`, `src/sms-voice/`, `src/routes/` | Existing feature folders, kept |

Rules:
- A new server module goes into the folder of its domain; `src/` itself takes no new files (test/code-structure.test.js).
- Paths to repo folders (public/, research/, edge/) come from `fromRoot()` in src/core/paths.js, never from `..` segments, so a module keeps working when it moves. The CPU pool names its modules in src/core/cpu-modules.js.
- Moving files: always with `npm run move`, never by hand, so imports, `new URL(...)`, file reads in tests, workflows and the docs (FEATURE_REGISTRY.md file columns included) stay right.
- Browser code: one module per page or section in `public/pages/`; shared helpers for the order tickets are in `public/pages/orderdesk.js`.
- Colours, type, spacing and sizes come only from `src/core/design-tokens.js` (DESIGN_SYSTEM.md).

## Progress

All 190 loose modules are in their folders (2026-12-03, eight commits: billing, trading, market, ai, wealth, then messaging, admin and core together). `src/` itself holds only folders; test/code-structure.test.js keeps it that way.

Found and fixed on the way: the CPU pool built module paths from names (now src/core/cpu-modules.js), five modules built repo paths from `..` (now src/core/paths.js), and two guards named protected files by pattern: Grok's patch check (keystore, keys catalog, crypto) and the CI rule that runs everything when the database module changes. Both now match the new paths, and a test checks the Grok guard.
