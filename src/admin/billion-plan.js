// The owner's growth plan (GROW-01, docs/research/billion-plan.md): six steps from "ready to take money"
// to a billion-dollar value, each measured from the site's own numbers where it can be, with a checkbox
// for what only the owner can do (a lawyer's review, raising money, hiring). Admin only.
// Nothing here turns anything on: the switches stay where the owner set them (Admin → Security → Legal
// gates, Admin → Plans & Stripe). The valuation line is an estimate from a revenue multiple, never a promise.
import express from 'express';
import { one } from '../core/db.js';
import { requireUser, requireAdmin } from '../core/auth.js';
import { siteGet, siteSet } from './site.js';
import { legalGate } from '../core/legal-gates.js';

export const PRICE = 20; // the plan's assumption: about $20 a month a member
// Revenue multiples for fast-growing finance apps vary widely; the card shows a range, not one number.
export const MULTIPLE = { low: 3, high: 10 };
// Owner-only items, ticked by hand on the card (stored in the site settings).
export const MANUAL = {
  lawyer: 'A lawyer reviewed member balances, deposits and the disclosures',
  broker: 'A signed agreement with a licensed broker for live trading (for example Alpaca)',
  device: 'The handheld terminal passed its legal review',
  raised: 'Raised investor money',
  team: 'Hired the first team members',
  markets: 'Opened a second market or country',
};

const pct = (x, goal) => Math.max(0, Math.min(100, Math.round((x / goal) * 100)));
// m: { paying, mrr, users, signups90, referred90, deposits, stripeLive, textLine, liveTrading, done: {key: true} }
export function stages(m) {
  const arr = (m.mrr || 0) * 12, d = m.done || {};
  const check = (label, ok, how) => ({ label, ok: !!ok, how });
  const list = [
    { id: 1, title: 'Get ready to take money', goal: 'Deposits on, lawyer review done, Stripe live',
      checks: [check('Member deposits switch on', m.deposits, 'Admin → Security → Legal gates → Member deposits'), check(MANUAL.lawyer, d.lawyer, 'Tick it here when done'), check('Stripe subscriptions live', m.stripeLive, 'Admin → Plans & Stripe')] },
    { id: 2, title: 'First 100 paying members', goal: '100 paying members: proof that people pay',
      metric: { label: 'Paying members', now: m.paying || 0, goal: 100 },
      checks: [check('The stock texting line is on (a reason to sign up)', m.textLine, 'Admin → Calls, texts & email')] },
    { id: 3, title: 'About $1M a year', goal: `About ${Math.round(1e6 / 12 / PRICE).toLocaleString('en-US')} members at $${PRICE} a month, mostly from referrals and content`,
      metric: { label: 'Yearly revenue (monthly × 12)', now: arr, goal: 1e6, money: true },
      checks: [check('At least a third of new members come from referrals (last 90 days)', m.signups90 >= 30 && m.referred90 / m.signups90 >= 1 / 3, `${m.referred90 || 0} of ${m.signups90 || 0} new members were referred`)] },
    { id: 4, title: 'Licensing and partners', goal: 'Live trading through a licensed broker; the handheld terminal after legal review',
      checks: [check(MANUAL.broker, d.broker, 'Tick it here when signed'), check('Live strategies switch on', m.liveTrading, 'Admin → Security → Legal gates'), check(MANUAL.device, d.device, 'Tick it here when done')] },
    { id: 5, title: '$10M to $100M a year', goal: 'Raise money, hire a team, open new markets',
      metric: { label: 'Yearly revenue', now: arr, goal: 10e6, money: true },
      checks: [check(MANUAL.raised, d.raised, 'Tick it here'), check(MANUAL.team, d.team, 'Tick it here'), check(MANUAL.markets, d.markets, 'Tick it here')] },
    { id: 6, title: 'Billion-dollar value', goal: 'Around $100M a year in revenue',
      metric: { label: 'Yearly revenue', now: arr, goal: 100e6, money: true } },
  ];
  for (const s of list) {
    const parts = [...(s.checks || []).map(c => (c.ok ? 100 : 0)), ...(s.metric ? [pct(s.metric.now, s.metric.goal)] : [])];
    s.progress = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
    s.done = parts.length > 0 && parts.every(p => p >= 100);
  }
  const current = list.find(s => !s.done)?.id || 6;
  // An estimate of what the business could be worth at a revenue multiple: a range, shown as an estimate.
  const value = { arr, low: arr * MULTIPLE.low, high: arr * MULTIPLE.high };
  return { stages: list, current, value, membersFor1M: Math.round(1e6 / 12 / PRICE), manual: MANUAL };
}

async function metrics() {
  const n = async (sql, ...a) => (await one(sql, ...a).catch(() => null))?.n || 0;
  const since = Date.now() - 90 * 864e5;
  const { revenueSummary } = await import('../trading/fees.js');
  const rev = await revenueSummary().catch(() => ({ mrr: 0 }));
  const { stripeLiveOn } = await import('../billing/stripe-client.js');
  const TL = await import('../messaging/textline.js');
  return {
    paying: await n("SELECT COUNT(*) n FROM users WHERE plan IS NOT NULL AND plan != 'free' AND (plan_status IS NULL OR plan_status IN ('active','trialing'))"),
    users: await n('SELECT COUNT(*) n FROM users'),
    signups90: await n('SELECT COUNT(*) n FROM users WHERE created_at >= ?', since),
    referred90: await n('SELECT COUNT(*) n FROM users WHERE created_at >= ? AND referred_by IS NOT NULL', since),
    mrr: +rev.mrr || 0,
    deposits: legalGate('memberDeposits'), liveTrading: legalGate('liveStrategies'),
    stripeLive: stripeLiveOn(), textLine: TL.lineOn(),
    done: siteGet('billionPlan', { done: {} })?.done || {},
  };
}

export const planRouter = (() => {
  const r = express.Router();
  r.use(requireUser, requireAdmin);
  r.get('/', async (req, res) => res.json(stages(await metrics())));
  // The owner ticks or unticks one owner-only item.
  r.put('/', async (req, res) => {
    const key = String(req.body?.key || '');
    if (!Object.hasOwn(MANUAL, key)) return res.status(400).json({ error: 'Unknown item' });
    const cur = siteGet('billionPlan', { done: {} }) || { done: {} };
    await siteSet('billionPlan', { done: { ...cur.done, [key]: req.body?.done === true } });
    res.json(stages(await metrics()));
  });
  return r;
})();
