// AI-01: AI usage and caps per provider (src/ai/usage.js). Providers billed per use are off at a $0 cap,
// counted per day, refused with the reason at the cap, and the chain then answers from a free provider.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './client.js';

const U = await import('../src/ai/usage.js');
const { run } = await import('../src/core/db.js');
const S = await import('../src/admin/site.js');
let srv, mock, mockCalls = 0;
const T = Date.parse('2026-12-08T12:00:00Z');
before(async () => {
  srv = await serve(); await S.siteSet('aiUsage', null); await run('DELETE FROM ai_provider_usage');
  // A free OpenAI-compatible provider (Groq) on a local port, answering with usage like the real one.
  mock = http.createServer((req, res) => { mockCalls++; let b = ''; req.on('data', d => (b += d)).on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: '{"answer":"from groq"}' } }], usage: { prompt_tokens: 120, completion_tokens: 30 } })); }); });
  await new Promise(r => mock.listen(0, r));
});
after(async () => { await S.siteSet('aiUsage', null); await run('DELETE FROM ai_provider_usage'); srv?.close(); mock?.close(); delete process.env.GROQ_API_KEY; delete process.env.GROQ_BASE_URL; delete process.env.ANTHROPIC_API_KEY; });

test('every per-use provider starts with a $0 cap and is refused with a clear reason; free ones always pass', async () => {
  const s = U.settings();
  assert.deepEqual(s.caps, { anthropic: 0, openai: 0, xai: 0 });
  assert.deepEqual([s.rates.anthropic.in, s.rates.anthropic.out], [4, 20], 'Claude Opus 5.5: $4 in, $20 out per million');
  const c = await U.check('anthropic', T);
  assert.equal(c.ok, false); assert.match(c.reason, /billed per use and its monthly cap is \$0\. Raise it in Admin/);
  for (const id of ['groq', 'gemini', 'openrouter', 'custom', 'codex']) assert.equal((await U.check(id, T)).ok, true, id);
  await assert.rejects(U.gate('openai', T), e => e.status === 402 && e.capped === true && /ChatGPT/.test(e.message));
});

test('usage is counted per provider and day, spend from the rates; the cap stops the provider for the rest of the month', async () => {
  await U.setSettings({ caps: { anthropic: 1 } });
  assert.equal((await U.check('anthropic', T)).ok, true);
  await U.record('anthropic', { input: 100000, output: 20000 }, T); // 0.1M × $4 + 0.02M × $20 = $0.80
  assert.equal(Math.round((await U.spentThisMonth('anthropic', T)) * 100) / 100, 0.8);
  assert.equal(Math.round((await U.check('anthropic', T)).left * 100) / 100, 0.2);
  await U.record('anthropic', { input: 50000, output: 0 }, T); // + $0.20 = $1.00
  const c = await U.check('anthropic', T);
  assert.equal(c.ok, false); assert.match(c.reason, /reached this month's cap \(about \$1\.00 of \$1\.00\)/);
  assert.equal((await U.check('anthropic', Date.parse('2027-01-02T00:00:00Z'))).ok, true, 'a new month starts again');
  await U.record('groq', U.tokensOf({ prompt_tokens: 10, completion_tokens: 5 }), T);
  const sum = await U.summary(T), a = sum.providers.find(p => p.id === 'anthropic'), g = sum.providers.find(p => p.id === 'groq');
  assert.deepEqual([a.today.calls, a.month.input, a.month.output, a.state], [2, 150000, 20000, 'capped']);
  assert.deepEqual([g.paid, g.month.cost, g.state, g.cap], [false, 0, 'free', null], 'free providers: counted, no spend, no cap');
});

test('caps and rates accept only known providers and numbers in range', async () => {
  await assert.rejects(U.setSettings({ caps: { nope: 5 } }), /Unknown provider/);
  await assert.rejects(U.setSettings({ caps: { openai: -1 } }), /dollar amount/);
  await assert.rejects(U.setSettings({ rates: { openai: { in: 'x', out: 2 } } }), /per million tokens/);
  const s = await U.setSettings({ rates: { openai: { in: 2.5, out: 10 } } });
  assert.deepEqual([s.rates.openai.in, s.rates.openai.out, s.rates.openai.set], [2.5, 10, true]);
  assert.equal(s.caps.anthropic, 1, 'other settings are kept');
});

test('a capped Claude is skipped: the chain answers from the free provider, and both are counted', async () => {
  await run('DELETE FROM ai_provider_usage'); await S.siteSet('aiUsage', null); mockCalls = 0;
  process.env.ANTHROPIC_API_KEY = 'sk-test-not-used'; process.env.GROQ_API_KEY = 'gsk-test'; process.env.GROQ_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
  const L = await import('../src/ai/llm.js');
  const r = await L.jsonCall({ system: 'Answer in JSON.', user: 'Hello' });
  assert.deepEqual(r, { answer: 'from groq' }); assert.equal(mockCalls, 1);
  assert.match(L.lastErrors.anthropic.message, /monthly cap is \$0/, 'the reason is kept for Admin → Test the AI');
  const sum = await U.summary();
  assert.equal(sum.providers.find(p => p.id === 'anthropic').month.blocked, 1);
  assert.deepEqual([sum.providers.find(p => p.id === 'groq').month.calls, sum.providers.find(p => p.id === 'groq').month.input], [1, 120]);
  await assert.rejects(L.textWith('anthropic', { system: 's', user: 'u' }), e => e.status === 402, 'asking Claude by name gives the reason');
});

test('Admin: members never see it; changing caps needs the password step-up and is audited', async () => {
  const c = srv.client(); const a = await c.signup('aiusage-admin@example.com');
  await run("UPDATE users SET role = 'admin' WHERE id = ?", a.id);
  const m = srv.client(); await m.signup('aiusage-member@example.com');
  assert.equal((await m('/admin/ai/usage')).status, 403);
  const g = await c('/admin/ai/usage'); assert.equal(g.status, 200); assert.ok(g.body.providers.some(p => p.id === 'anthropic' && p.paid));
  const locked = await c('/admin/ai/usage', { caps: { anthropic: 25 } }, 'PUT');
  assert.notEqual(locked.body?.adminUnlock, true, 'ADMIN-NOSTEPUP: no second step for a signed-in admin');
  assert.equal((await c('/admin/server/unlock', { password: 'Str0ngPassword' })).status, 200);
  const ok = await c('/admin/ai/usage', { caps: { anthropic: 25 } }, 'PUT');
  assert.equal(ok.status, 200); assert.equal(ok.body.providers.find(p => p.id === 'anthropic').cap, 25);
  assert.equal((await c('/admin/ai/usage', { caps: { anthropic: 'lots' } }, 'PUT')).status, 400);
  const { one } = await import('../src/core/db.js');
  assert.ok(await one("SELECT 1 FROM audit_log WHERE user_id = ? AND event = 'ai_usage_caps'", a.id), 'audited');
});
