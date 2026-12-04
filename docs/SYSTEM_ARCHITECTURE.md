# System architecture

How the parts of Brightolio fit together. The feature-level map is docs/FEATURE_REGISTRY.md; performance details are in PERFORMANCE.md; hosting history is in MIGRATION_ORACLE.md. Nothing private is in this file (no addresses, accounts or keys).

## In one picture

```
 Browser / Android app / installable web app
   public/app.html + app.js (the shell: sign-in, menu, router, shared helpers)
   public/pages/*.js (one module per area, loaded lazily)   public/sw.js (cache of static files)
        │  HTTPS: JSON under /api, live updates over Server-Sent Events
        ▼
 Optional Cloudflare edge (edge/worker.js): caching, a backup copy for reads, rate limits
        ▼
 Caddy (TLS) → server.js on the Oracle VM
   cluster.js: one Node.js process per CPU core (src/core/bus.js roles: web workers + one leader)
   src/core/cpu.js: a worker-thread pool for backtests, optimizers and other heavy math
        │
        ├── src/core/db.js: libSQL (a SQLite file on the VM's disk); src/admin/backup.js copies it off the server
        ├── Brokers: src/trading/brokers.js (Alpaca and the built-in paper simulator), src/ext/brokers.js
        │   (Schwab, tastytrade, Tradier, TradeStation), src/alpaca/* (Trading, Broker and Data APIs)
        ├── Market data: src/market/datasources.js (quotes and history from several providers, in the
        │   owner's order), src/market/streams.js (WebSocket feeds), src/market/fundamentals.js (SEC XBRL)
        ├── AI: src/ai/llm.js (one place for every model; free providers first), src/ai/router.js,
        │   src/ai/ai-loop.js caps ($0 by default for per-use billing)
        ├── Payments: src/billing/stripe-client.js, src/billing/stripe-events.js (test mode until the owner)
        └── Messaging: src/messaging/notify.js, src/messaging/notify-user.js, src/sms-voice/* (texts, calls, email)
```

## The modules, by product

| Product (master plan) | Main modules | Pages |
| --- | --- | --- |
| Terminal | src/trading/brokers.js, src/trading/desk.js, src/trading/paperorders.js, src/trading/orderqueue.js, src/trading/execution.js, src/trading/optionsdesk.js, src/trading/options.js | trading.js, orderdesk.js, public/chart.js, optionsdesk.js, optionslab.js |
| AI | src/ai/llm.js, src/ai/chat.js, src/ai/aitrading.js, src/ai/aitools.js, src/ai/chartcopilot.js, src/market/research.js, src/ai/aiplans.js, src/ai/aiaccess.js | studio.js, aitools.js, aitrade.js |
| Scanner | src/market/scanner.js, src/trading/engine.js (rule language), src/market/plainresearch.js, src/market/stock.js, src/ai/aisignals.js | signals.js, growth.js |
| AutoTrade | src/trading/engine.js, src/trading/playbooks.js, src/rotation/*, src/ai/aibots.js, src/trading/signals.js, src/core/scheduler.js, src/core/jobs.js, src/trading/risk.js | strategies.js, playbooks.js, build.js |
| Portfolio | src/trading/consolidate.js, src/wealth/insights.js, src/wealth/portfoliorisk.js, src/wealth/tax.js, src/wealth/taxpilot.js, src/wealth/money.js, src/wealth/income.js, src/wealth/retirement.js | riskpages.js, money.js, retirement.js, wealth.js |
| Intelligence | src/market/intel.js, src/market/institutions.js, src/market/events.js, src/market/sentiment.js, src/market/rates.js, src/market/fundamentals.js | stock.js, invest.js |
| Social and Marketplace | src/trading/profiles.js, src/trading/fleet.js, src/market/market.js | social.js, profile.js |
| Academy | src/trading/lessons.js, the guides | guides.js, guides-more.js, glossary.js, start.js |
| Developer Cloud | src/core/apiv1.js, src/ai/mcp.js, src/ai/agentic.js, src/trading/code.js, src/trading/quantconnect.js | — |
| Enterprise | src/business/*, src/wealth/books.js, src/wealth/statement.js (pieces only) | business.js |
| Security | src/core/auth.js, src/core/security.js, src/core/mfa-policy.js, src/core/crypto.js, src/core/keystore.js, src/core/reliability.js, src/admin/trust.js | protect.js, owner.js |

## Data flow

1. **A quote:**
   - the browser asks /api/desk or a page route;
   - the server takes the first working source in the owner's order (src/market/datasources.js), caches it briefly, and labels it with its source and age;
   - live prices come over src/market/streams.js and the live channel (SSE).
2. **An order:**
   - the order ticket checks the session, the holding and the costs (src/trading/desk.js);
   - the server checks the risk limits, the kill switch, the pattern-day-trader rule and maintenance mode (src/trading/risk.js, src/trading/pdt.js);
   - real-money orders need step-up confirmation (stepUpGuard in server.js);
   - automated orders go through the durable queue (src/trading/orderqueue.js) with an idempotency key, then to the member's own broker.
   - Paper is the default; paper and live never mix (src/trading/routingcheck.js checks it after every deploy).
3. **An automation:**
   - a strategy, bot or Playbook is saved with its rules;
   - the scheduler (src/core/scheduler.js, src/core/jobs.js) claims each time slot once across processes;
   - it evaluates the rules on fresh data and places orders as in step 2, or asks for approval;
   - every run is logged with its reason.
4. **An AI answer:**
   - the page calls the AI route, which checks the plan's daily allowance and credits (src/billing/credits.js) and what the AI may see (src/ai/aiaccess.js);
   - src/ai/llm.js calls the first available provider;
   - the answer comes back with its sources. AI never places a real order on its own: it prepares one, and the member confirms.

## Hosting

- **Server:** one Oracle Cloud VM (MIGRATION_ORACLE.md) runs Caddy and the app under systemd, with the database file on the VM's disk.
- **Deploys:**
  - every push to main runs release-gates.yml (audit, secrets scan, syntax, clean check, unit, end-to-end, the page gate, browser suites);
  - then deploy.yml, then the post-deploy checks, which roll back if the live site fails.
- **Address:** app.brightolio.com points to the VM. The optional Cloudflare edge (edge/) can sit in front.
- **Background work:**
  - one leader process per server runs the scheduler and the streams;
  - web workers serve requests;
  - heavy math runs in the CPU pool (PERFORMANCE.md).
- **Backups:** src/admin/backup.js copies the database off the server; oracle-migrate.yml can restore.

## Brokers

Members connect their own accounts:
- **Alpaca:** API keys, OAuth, or accounts opened through the Broker API.
- **Schwab, tastytrade, Tradier and TradeStation:** OAuth (src/ext/brokers.js).

Keys are encrypted at rest (AES-256-GCM, src/core/crypto.js). Brightolio never holds client money: orders go to the member's own broker. The paper simulator (src/trading/brokers.js) is the default account.

## AI

- **One place:** src/ai/llm.js is the only place that calls a model.
- **Order of providers:** free providers come first (Groq, Gemini), then the paid ones the owner set up (OpenAI, Anthropic, xAI), each behind a monthly cap that is $0 by default for per-use billing (src/ai/ai-loop.js, Admin → AI team).
- **Without a model:** every AI feature has a plain fallback that says so.
- **Rules for every answer:**
  - it explains its reasoning;
  - it shows the data and sources it used and how sure it is (registry A-19);
  - it never promises profits.

## Jobs

| Job | Where | When |
| --- | --- | --- |
| Scheduled orders, bots, price alerts, equity snapshots | src/core/scheduler.js | every minute in the leader |
| Playbooks, AI picks, AI signals, scans | src/core/jobs.js, src/market/scanner.js, src/market/newspicks.js, src/ai/aisignals.js | their own schedules, claimed once |
| Status checks | src/admin/trust.js | every 5 minutes |
| Backups | src/admin/backup.js | daily |
| The AI loop | .github/workflows/ai-loop.yml | hourly |

## Where things are decided

- DECISIONS.md: architectural and product decisions.
- ASSUMPTIONS.md: assumptions.
- AGENTS.md: the development rules.
