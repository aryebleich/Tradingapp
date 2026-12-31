// The four business numbers of docs/research/growth-plan.md "Measurement" (MEAS-01, Admin → Analytics → Business):
//   conversion   members who signed up in the period and pay now (or are in a paid trial)
//   AI credits   paying members who bought an AI credit pack in the period (the attach rate)
//   churn        paying members who went back to free in the period, out of those paying at its start
//   surprise     support messages in the period about an unexpected charge, per 100 paying members
// The math is in small pure functions (tested); the reads are plain SQL on the app's own tables. Plan changes
// were not kept before MEAS-01, so they are recorded from then on (plan_changes); churn before that is unknown.
import { one, all, run, now } from '../core/db.js';

const DAY = 864e5;
export const SINCE_RECORDED = '2026-12-08';
// Words members use when a charge surprised them. Deliberately broad: the number is a signal to read the messages.
export const SURPRISE = /\b(charg(e|ed|es|ing)|overcharg|bill(ed|ing)?|refund|double[- ]?charg|unexpected|surprise|didn'?t (expect|sign up|agree|authori[sz]e)|unauthori[sz]ed|cancel(l?ed)? but|still (being )?charged)\b/i;
export const isSurprise = m => SURPRISE.test(`${m?.subject || ''} ${m?.body || ''}`);

const ratio = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null); // a percentage with one decimal, or null
export const conversion = ({ signups, converted }) => ({ signups, converted, pct: ratio(converted, signups) });
export const attach = ({ paying, bought }) => ({ paying, bought, pct: ratio(bought, paying) });
// Paying at the start = paying now − newly paying in the period + those who left in it (never below those who left).
export function churn({ payingNow, newPaid, cancelled }) {
  const start = Math.max(cancelled, payingNow - newPaid + cancelled);
  return { start, cancelled, pct: ratio(cancelled, start) };
}
export const surprise = ({ tickets, paying }) => ({ tickets, paying, per100: paying > 0 ? Math.round((tickets / paying) * 1000) / 10 : null });

export const PAID_STATUS = "plan <> 'free' AND COALESCE(plan_status, 'active') IN ('active', 'trialing', 'past_due')";

// Plan history: call around any change to users.plan. Rows whose plan did not change are not written.
export async function trackPlans(where, args, change, source = 'stripe') {
  const before = await all(`SELECT id, plan FROM users WHERE ${where}`, ...args);
  const r = await change();
  for (const b of before) {
    const a = await one('SELECT plan FROM users WHERE id = ?', b.id);
    if (a && a.plan !== b.plan) await run('INSERT INTO plan_changes (user_id, from_plan, to_plan, source, at) VALUES (?,?,?,?,?)', b.id, b.plan || 'free', a.plan || 'free', source, now());
  }
  return r;
}

export async function measures(days = 30, t = now()) {
  const since = t - days * DAY;
  const signups = (await one('SELECT COUNT(*) n FROM users WHERE created_at >= ?', since)).n;
  const converted = (await one(`SELECT COUNT(*) n FROM users WHERE created_at >= ? AND ${PAID_STATUS}`, since)).n;
  const paying = (await one(`SELECT COUNT(*) n FROM users WHERE ${PAID_STATUS}`)).n;
  const bought = (await one(`SELECT COUNT(DISTINCT l.user_id) n FROM credit_ledger l JOIN users u ON u.id = l.user_id WHERE l.kind = 'purchase' AND l.delta > 0 AND l.at >= ? AND ${PAID_STATUS.replace(/plan/g, 'u.plan')}`, since)).n;
  const anyBought = (await one("SELECT COUNT(DISTINCT user_id) n FROM credit_ledger WHERE kind = 'purchase' AND delta > 0 AND at >= ?", since)).n;
  // Paid changes only: a plan the owner grants or removes in Admin (source 'admin') is not a sale or a cancellation.
  const changes = await all("SELECT from_plan, to_plan FROM plan_changes WHERE at >= ? AND source IN ('stripe', 'play')", since);
  const newPaid = changes.filter(c => c.from_plan === 'free' && c.to_plan !== 'free').length, cancelled = changes.filter(c => c.from_plan !== 'free' && c.to_plan === 'free').length;
  const msgs = await all('SELECT subject, body FROM messages WHERE at >= ?', since);
  const first = (await one('SELECT MIN(at) at FROM plan_changes'))?.at || null;
  return {
    days, conversion: conversion({ signups, converted }), attach: { ...attach({ paying, bought }), anyBought },
    churn: churn({ payingNow: paying, newPaid, cancelled }), surprise: { ...surprise({ tickets: msgs.filter(isSurprise).length, paying }), messages: msgs.length },
    planHistoryFrom: first, recordedSince: SINCE_RECORDED,
  };
}
