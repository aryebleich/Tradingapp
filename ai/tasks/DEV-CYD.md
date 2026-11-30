# DEV-CYD

Device stream (branch ai/task-device; the owner's ESP32-2432S028R "Cheap Yellow Display", blank). Part 1 research (docs/device/board-research.md), Part 2 bring-up firmware in device/esp32-cyd/ (blink test, touch test with calibration, then the minimum app: paper portfolio value, 5-symbol watchlist, paper "Buy 1 share" with a confirm step), Part 3 Admin → Devices → Flash (Web Serial and esptool-js, SHA-256 before and after, a firmware registry with stable and beta, Recover, audit log, a revocable token per device, OTA later), Part 4 device routes (register, watchlist prices, paper trade through src/risk.js, token and rate limit). Paper only. Done when the owner's bench test (docs/device/bench-test.md) passes each step and the flashing page writes and verifies a build.

Rules: AGENTS.md. One branch for this task: ai/task-dev-cyd. Every assistant continues from here and adds to Progress.

## Progress

### 2026-11-30 11:39 UTC · codex starts (run 46411221414), taken over from claude
