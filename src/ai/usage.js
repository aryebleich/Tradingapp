// AI usage and caps per provider (AI-01, Admin → AI & privacy → "AI usage and caps").
// Every call the app makes to a language model is counted per provider and day: calls, input and output tokens
// and an estimated spend (tokens × the provider's rate per million tokens). Providers billed per use (Claude
// through ANTHROPIC_API_KEY, ChatGPT through OPENAI_API_KEY, Grok through XAI_API_KEY) get a monthly cap that is
// $0 until the owner raises it: a capped call is refused before it is sent, with the reason, and the existing
// provider chain (src/ai/llm.js) then tries the next provider, so the free ones (Groq, Gemini, OpenRouter, a
// self-hosted server) still answer. Free providers are counted but never capped. Grok also keeps its AI team cap
// (src/ai/ai-loop.js grokAllowed). Rates are estimates the owner can correct; spend shown is an estimate, not a bill.
import { one, all, run } from '../core/db.js';
import { siteGet, siteSet } from '../admin/site.js';

export const PAID = { anthropic: 'Claude (Anthropic)', openai: 'ChatGPT (OpenAI)', xai: 'Grok (xAI)' };
export const FREE_IDS = { groq: 'Groq', gemini: 'Google Gemini', openrouter: 'OpenRouter', custom: 'Custom server', codex: 'Codex (ChatGPT plan)' };
// US dollars per million tokens. Claude Opus 5.5 is $4 in and $20 out. OpenAI and xAI depend on the model the key
// uses, so their default is a deliberately high placeholder: until the owner enters the real rate, the cap is
// reached early rather than late.
export const DEFAULT_RATES = { anthropic: { in: 4, out: 20 }, openai: { in: 15, out: 60 }, xai: { in: 15, out: 60 } };
const KEY = 'aiUsage';
const MAX_CAP = 100000, MAX_RATE = 1000;

const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const month = (t = Date.now()) => day(t).slice(0, 7);
const num = (v, max) => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

export function settings() {
  const s = siteGet(KEY, null) || {};
  const caps = Object.fromEntries(Object.keys(PAID).map(id => [id, num(s.caps?.[id], MAX_CAP) ?? 0]));
  const rates = Object.fromEntries(Object.keys(PAID).map(id => [id, { in: num(s.rates?.[id]?.in, MAX_RATE) ?? DEFAULT_RATES[id].in, out: num(s.rates?.[id]?.out, MAX_RATE) ?? DEFAULT_RATES[id].out, set: s.rates?.[id] != null }]));
  return { caps, rates, changedBy: s.changedBy || null, changedAt: s.changedAt || null };
}
// Only known providers, only numbers in range; anything else is refused, not stored.
export async function setSettings(body = {}, user = null) {
  const cur = settings(), next = { caps: { ...cur.caps }, rates: Object.fromEntries(Object.entries(cur.rates).filter(([, r]) => r.set).map(([id, r]) => [id, { in: r.in, out: r.out }])) };
  for (const [id, v] of Object.entries(body.caps || {})) {
    if (!PAID[id]) throw bad('Unknown provider: ' + String(id).slice(0, 20)); const n = num(v, MAX_CAP); if (n == null) throw bad('A cap is a dollar amount from 0 to 100,000'); next.caps[id] = n;
  }
  for (const [id, r] of Object.entries(body.rates || {})) {
    if (!PAID[id]) throw bad('Unknown provider: ' + String(id).slice(0, 20));
    const i = num(r?.in, MAX_RATE), o = num(r?.out, MAX_RATE); if (i == null || o == null) throw bad('A rate is dollars per million tokens, from 0 to 1,000'); next.rates[id] = { in: i, out: o };
  }
  await siteSet(KEY, { ...next, changedBy: user?.email ? user.email.replace(/^(.).*(@.*)$/, '$1…$2') : null, changedAt: Date.now() });
  return settings();
}

export const costOf = (id, input = 0, output = 0, s = settings()) => (PAID[id] ? ((+input || 0) * s.rates[id].in + (+output || 0) * s.rates[id].out) / 1e6 : 0);
export async function spentThisMonth(id, t = Date.now()) {
  return +((await one('SELECT COALESCE(SUM(cost), 0) c FROM ai_provider_usage WHERE provider = ? AND day LIKE ?', id, month(t) + '%'))?.c || 0);
}

// Before a call: may this provider be used now? Free providers always may.
export async function check(id, t = Date.now()) {
  if (!PAID[id]) return { ok: true };
  const s = settings(), cap = s.caps[id];
  if (!(cap > 0)) return { ok: false, reason: `${PAID[id]} is billed per use and its monthly cap is $0. Raise it in Admin → AI & privacy → AI usage and caps.` };
  const used = await spentThisMonth(id, t);
  if (used >= cap) return { ok: false, reason: `${PAID[id]} reached this month's cap (about $${used.toFixed(2)} of $${cap.toFixed(2)}). It starts again next month, or raise the cap in Admin.` };
  return { ok: true, left: cap - used };
}
// The same check as an error: 402 is in the chain's retry list, so the next provider answers instead.
export async function gate(id, t = Date.now()) {
  const c = await check(id, t);
  if (!c.ok) { await bump(id, t, { blocked: 1 }); throw Object.assign(new Error(c.reason), { status: 402, code: 'ai_cap', capped: true }); }
}

async function bump(id, t, { calls = 0, input = 0, output = 0, cost = 0, blocked = 0 }) {
  await run(`INSERT INTO ai_provider_usage (provider, day, calls, input_tokens, output_tokens, cost, blocked) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (provider, day) DO UPDATE SET calls = calls + excluded.calls, input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens, cost = cost + excluded.cost, blocked = blocked + excluded.blocked`,
  String(id).slice(0, 20), day(t), calls, input, output, cost, blocked);
}
// After a call: count it. Never throws (a failed count must not fail the member's request).
export async function record(id, { input = 0, output = 0 } = {}, t = Date.now()) {
  try { input = Math.max(0, Math.round(+input || 0)); output = Math.max(0, Math.round(+output || 0)); await bump(id, t, { calls: 1, input, output, cost: costOf(id, input, output) }); } catch { /* counting is best effort */ }
}
// Usage from the shapes the providers answer with (Anthropic: input_tokens/output_tokens; OpenAI-compatible: prompt_tokens/completion_tokens).
export const tokensOf = u => ({ input: u?.input_tokens ?? u?.prompt_tokens ?? u?.inputTokens ?? 0, output: u?.output_tokens ?? u?.completion_tokens ?? u?.outputTokens ?? 0 });

// Admin: today and this month per provider, with each paid provider's cap and rate.
export async function summary(t = Date.now()) {
  const s = settings(), d = day(t), m = month(t);
  const rows = await all('SELECT provider, day, calls, input_tokens, output_tokens, cost, blocked FROM ai_provider_usage WHERE day LIKE ? ORDER BY provider', m + '%');
  const ids = [...new Set([...Object.keys(PAID), ...rows.map(r => r.provider)])];
  const sum = list => list.reduce((a, r) => ({ calls: a.calls + r.calls, input: a.input + r.input_tokens, output: a.output + r.output_tokens, cost: a.cost + r.cost, blocked: a.blocked + r.blocked }), { calls: 0, input: 0, output: 0, cost: 0, blocked: 0 });
  const providers = ids.map(id => {
    const mine = rows.filter(r => r.provider === id), today = sum(mine.filter(r => r.day === d)), monthT = sum(mine);
    return { id, name: PAID[id] || FREE_IDS[id] || id, paid: !!PAID[id], today, month: monthT, cap: PAID[id] ? s.caps[id] : null, rate: PAID[id] ? s.rates[id] : null,
      state: !PAID[id] ? 'free' : !(s.caps[id] > 0) ? 'off' : monthT.cost >= s.caps[id] ? 'capped' : 'on' };
  });
  return { day: d, month: m, providers, changedBy: s.changedBy, changedAt: s.changedAt };
}
