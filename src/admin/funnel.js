// Admin → Analytics → Funnel (GROW-02, docs/research/billion-plan.md step 2): from a first visit to a paid plan.
// One group of members, the ones who signed up in the period, followed through the steps:
//   visit        visitors to the public pages in the period (one per address and browser a day, so a person
//                who comes back on three days counts three times: the first rate is a floor, not exact)
//   sign-up      members who signed up in the period
//   paper trade  of them, those with at least one practice (paper) fill
//   trial        of them, those who started a free trial or a paid plan (trial_used, or a paid plan now)
//   paid         of them, those on a paid plan now (active or past due, not still in the trial)
// Each step's rate is the share of the step before it. The biggest drop is the in-app step (sign-up onward)
// with the lowest rate: the one to fix first. The visit step is shown but not ranked, since its count is an estimate.
import { one } from '../core/db.js';

const DAY = 864e5;
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);
export const STEPS = [['visit', 'Visited the site'], ['signup', 'Signed up'], ['trade', 'Placed a first paper trade'], ['trial', 'Started a free trial'], ['paid', 'Paying']];
// What to try for each drop: honest changes only (no countdowns, no fake scarcity, nothing hidden).
export const FIXES = {
  signup: 'Make the first screen of the site say plainly what Brightolio does, and let visitors try a paper trade before signing up.',
  trade: 'Shorten the way to a first practice trade: the guided setup on Portfolio and the ticket on the same screen.',
  trial: 'After the first practice trade, show what a paid plan adds and its price from Admin → Prices, with the free trial and how to cancel.',
  paid: 'Before the trial ends, remind members of the date and the price, and ask those who cancel why (Admin → Support).',
};

// counts: { visit, signup, trade, trial, paid } → the five steps with rates and the step to fix first.
export function steps(counts) {
  const list = STEPS.map(([k, name], i) => {
    const n = Math.max(0, Math.round(+counts[k] || 0)), prev = i ? Math.max(0, Math.round(+counts[STEPS[i - 1][0]] || 0)) : null;
    return { key: k, name, n, rate: i ? pct(n, prev) : null, ofSignups: i >= 1 ? pct(n, +counts.signup || 0) : null };
  });
  const ranked = list.slice(2).filter(s => s.rate != null).sort((a, b) => a.rate - b.rate);
  const worst = ranked[0] || null;
  return { steps: list, biggestDrop: worst ? { key: worst.key, name: worst.name, rate: worst.rate, fix: FIXES[worst.key] } : null, visitRate: list[1].rate };
}

export async function funnelReport(days = 30, t = Date.now()) {
  const since = t - days * DAY, sinceDay = new Date(since).toISOString().slice(0, 10);
  const n = async (sql, ...a) => (await one(sql, ...a).catch(() => null))?.n || 0;
  const cohort = 'SELECT id FROM users WHERE created_at >= ?';
  const counts = {
    visit: await n("SELECT COUNT(*) n FROM traffic_visitors WHERE kind = 'web' AND day >= ?", sinceDay),
    signup: await n('SELECT COUNT(*) n FROM users WHERE created_at >= ?', since),
    trade: await n(`SELECT COUNT(DISTINCT user_id) n FROM fills WHERE account = 'paper' AND user_id IN (${cohort})`, since),
    trial: await n("SELECT COUNT(*) n FROM users WHERE created_at >= ? AND (trial_used = 1 OR (plan <> 'free' AND COALESCE(plan_status, 'active') IN ('active', 'trialing', 'past_due')))", since),
    paid: await n("SELECT COUNT(*) n FROM users WHERE created_at >= ? AND plan <> 'free' AND COALESCE(plan_status, 'active') IN ('active', 'past_due')", since),
  };
  // GROW-03: how many of the period's sign-ups came through a member's invite link.
  const referred = await n('SELECT COUNT(*) n FROM users WHERE created_at >= ? AND referred_by IS NOT NULL', since);
  return { days, since: sinceDay, ...steps(counts), referred: { n: referred, pct: pct(referred, counts.signup) } };
}
