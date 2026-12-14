// The pure modules (no database, auth or network) that may run in the CPU pool, by the name callers
// use. One list for the worker threads (src/core/cpu-worker.js) and the inline fallback (src/core/cpu.js). The
// paths are written out, not built from the name, so scripts/move-modules.mjs keeps them right.
export const CPU_MODULES = new Map([
  ['engine', new URL('../trading/engine.js', import.meta.url).href],
  ['pairslive-math', new URL('../trading/pairslive-math.js', import.meta.url).href],
  ['cpu-tasks', new URL('./cpu-tasks.js', import.meta.url).href],
  ['baskets-math', new URL('../trading/baskets-math.js', import.meta.url).href],
  // Momentum Breakout (MB-01 to MB-05): the backtests, walk-forward and filter study.
  ['breakout', new URL('../../public/breakout-core.js', import.meta.url).href],
  // Leveraged ETF Opening Momentum Breakout (LEV-01): the backtest on 1-minute bars.
  ['levorb', new URL('../../public/levorb-core.js', import.meta.url).href],
]);
