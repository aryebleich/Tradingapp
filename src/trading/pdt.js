// The pattern-day-trader rule (FINRA 4210) and its end. Until June 4, 2026, a margin account under $25,000 could
// make at most 3 day trades (buy and sell the same stock the same day) in any 5 trading days. The SEC approved
// FINRA's amendment on April 14, 2026 (Regulatory Notice 26-10); from June 4, 2026 the $25,000 minimum and the
// day-trade count are gone, replaced by intraday margin standards that each broker applies to buying power.
// So the engines no longer block day trades; the broker's own buying-power checks still apply (and a broker may
// still phase its new intraday margin system in). The old rule stays here for dates before the change (backtests).
export const PDT_EQUITY = 25000, PDT_MAX = 3;
export const PDT_ENDED = '2026-06-04';
export const PDT_ENDED_TEXT = 'The pattern-day-trader rule ($25,000 minimum, 3 day trades in 5 days) ended on June 4, 2026. Your broker now applies intraday margin rules to day-trading buying power instead.';
const dayOf = t => new Date(t - 5 * 3600e3).toISOString().slice(0, 10);
export const pdtInForce = (t = Date.now()) => dayOf(t) < PDT_ENDED;
// dayTrades: day trades already made in the last 5 trading days.
export function pdtAllowed({ account, equity, margin = true, dayTrades = 0, t = Date.now() }) {
  if (account === 'paper') return { ok: true, why: 'practice account' };
  if (!pdtInForce(t)) return { ok: true, why: 'the pattern-day-trader rule ended on June 4, 2026; the broker\'s intraday margin rules apply' };
  if (!margin) return { ok: true, why: 'cash account' };
  if (equity >= PDT_EQUITY) return { ok: true, why: 'account at or above $25,000' };
  if (dayTrades >= PDT_MAX) return { ok: false, why: `Pattern-day-trader rule: ${dayTrades} day trades in the last 5 trading days on a margin account under $25,000. No more day trades until one drops off.` };
  return { ok: true, why: `${PDT_MAX - dayTrades} day trade${PDT_MAX - dayTrades === 1 ? '' : 's'} left in this 5-day window` };
}
