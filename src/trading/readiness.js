// The paper-to-live checklist (READY-01): what a member has practiced and set up before trading real money.
// It informs and links; it never blocks an order and never says someone is ready to make money. It shows on the
// Day trading hub and in the review of the first order on a real-money account (src/trading/riskpreview.js).
import { one, all } from '../core/db.js';
import { getSetting } from '../core/settings.js';
import { roundTrips } from '../wealth/insights.js';

export const NEED = { trades: 20, days: 30 };
export const NOTE = 'A checklist of habits, not a promise: most day traders lose money, prepared or not. You decide when to use real money, and practice stays free.';

// Pure: the facts in, the list out.
export function checklist({ trades = 0, kept = 0, risk = {}, lesson = false, mfa = false }) {
  const item = (key, ok, name, note, href) => ({ key, ok: !!ok, name, note, href });
  const items = [
    item('trades', trades >= NEED.trades, `${NEED.trades} finished practice trades`, `${Math.min(trades, NEED.trades)} of ${NEED.trades} on the paper account`, '#/dashboard'),
    item('plan', kept >= NEED.days, `${NEED.days} days of keeping your plan`, `${Math.min(kept, NEED.days)} of ${NEED.days} days reviewed with the plan kept`, '#/daytrader'),
    item('loss', risk.maxDailyLossUsd > 0 || risk.maxDailyLossPct > 0, 'A daily loss limit', 'New buys stop for the day when you reach it', '#/risk'),
    item('size', risk.maxOrderUsd > 0 || risk.maxPositionPct > 0 || risk.riskPct > 0, 'A size limit', 'The largest order, position or loss per trade', '#/risk'),
    item('lesson', lesson, 'The basics lesson', 'A few minutes, with a short quiz', '#/learn'),
    item('mfa', mfa, 'Two-factor sign-in or a passkey', 'Protects the account that holds your money', '#/security'),
  ];
  return { items, done: items.filter(i => i.ok).length, total: items.length, note: NOTE };
}

export async function readiness(userId) {
  const [fills, plans, lessons, user, key, { getRisk }] = await Promise.all([
    all("SELECT * FROM fills WHERE user_id = ? AND account = 'paper' ORDER BY at, id", userId),
    all('SELECT plan, review FROM day_plans WHERE user_id = ? AND plan IS NOT NULL AND review IS NOT NULL', userId),
    getSetting(userId, 'lessons', {}), one('SELECT totp_enabled FROM users WHERE id = ?', userId),
    one('SELECT 1 x FROM passkeys WHERE user_id = ? LIMIT 1', userId), import('./risk.js')]);
  const kept = plans.filter(p => { try { return JSON.parse(p.review).kept; } catch { return false; } }).length;
  return checklist({ trades: roundTrips(fills).length, kept, risk: await getRisk(userId), lesson: !!lessons?.basics, mfa: !!user?.totp_enabled || !!key });
}
// For an order review: only on a real-money account that has never had an order from here.
export async function firstLive(userId, account, live) {
  if (!live || account === 'paper') return null;
  const seen = await all("SELECT detail FROM risk_log WHERE user_id = ? AND kind = 'order' AND detail LIKE ? LIMIT 1", userId, `%"account":${JSON.stringify(account)}%`);
  return seen.length ? null : readiness(userId);
}
