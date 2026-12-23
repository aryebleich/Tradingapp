# BRK-STATE-01

Schwab and TradeStation sign-ins (src/ext/brokers.js oauthState, src/ext/routes.js oauthCallback) keep their state in one server process, and a signed-out browser can finish them. Done when: both use the connect_states table like Alpaca Connect, with tests for both cases.

Rules: AGENTS.md. One branch for this task: ai/task-brk-state-01. Every assistant continues from here and adds to Progress.

## Progress

### 2026-12-23 10:06 UTC · codex starts (run 51305256550)
