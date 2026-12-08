// TREND-03: each connected agent (an MCP token) can have its own allowance on top of the shared
// boundaries (largest order, most per day, orders per day, symbols), and one "stop all agents"
// switch refuses every agent order until the member resumes.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { serve } = await import('./client.js');
const { run, one } = await import('../src/core/db.js');
const { cleanAllowance, parseAllowance, allowanceProblems } = await import('../src/ai/agentic.js');

test('allowance helpers: cleaning, parsing and the plain-words problems', () => {
  assert.equal(cleanAllowance(undefined), null);
  assert.equal(cleanAllowance({}), null, 'an empty allowance is stored as none');
  assert.deepEqual(cleanAllowance({ maxOrderUsd: '100', maxDailyUsd: '', symbols: 'spy, qqq, $$' }), { maxOrderUsd: 100, symbols: ['SPY', 'QQQ'] });
  assert.throws(() => cleanAllowance({ maxOrderUsd: -1 }), /between 0/);
  assert.throws(() => cleanAllowance({ maxOrdersPerDay: 'x' }), /between 0/);
  assert.equal(parseAllowance('not json'), null);
  assert.deepEqual(parseAllowance('{"maxOrderUsd":5}'), { maxOrderUsd: 5 });
  const o = { symbol: 'TSLA' };
  assert.deepEqual(allowanceProblems(null, o, 1e6), []);
  const p = allowanceProblems({ maxOrderUsd: 100, maxDailyUsd: 150, maxOrdersPerDay: 2, symbols: ['SPY'] }, o, 120, { spentToday: 50, ordersToday: 2 });
  assert.equal(p.length, 4);
  assert.match(p.join('; '), /not on this agent's symbol list/);
  assert.match(p.join('; '), /largest order \(\$100\)/);
  assert.match(p.join('; '), /daily allowance \(\$150\)/);
  assert.match(p.join('; '), /allowance is 2/);
  assert.deepEqual(allowanceProblems({ maxOrderUsd: 0 }, o, 0), [], 'a zero-dollar estimate passes a zero cap');
});

test('MCP: an order over the agent\'s allowance is refused with the reason; stop all agents blocks every agent', async () => {
  const s = await serve();
  try {
    const c = s.client();
    const u = await c.signup('allowance@example.com');
    await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", u.id);
    assert.equal((await c('/tokens', { name: 'Bad', allowance: { maxOrderUsd: -5 } })).status, 400);
    const capped = (await c('/tokens', { name: 'Capped', allowance: { maxOrderUsd: 100, maxOrdersPerDay: 5 } })).body;
    assert.deepEqual(capped.allowance, { maxOrderUsd: 100, maxOrdersPerDay: 5 });
    const free = (await c('/tokens', { name: 'Free' })).body;
    assert.equal(free.allowance, null);
    const listed = (await c('/agent')).body.tokens;
    assert.deepEqual(listed.find(t => t.name === 'Capped').allowance, { maxOrderUsd: 100, maxOrdersPerDay: 5 });

    const rpc = (tok, body) => fetch(s.base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) }).then(r => r.json());
    const call = async (tok, name, args) => JSON.parse((await rpc(tok, { method: 'tools/call', params: { name, arguments: args } })).result.content[0].text);

    // The agent sees its own allowance.
    const b = await call(capped.token, 'get_boundaries', {});
    assert.deepEqual(b.thisAgentAllowance, { maxOrderUsd: 100, maxOrdersPerDay: 5 });
    assert.equal(b.paused, false);

    // Over the allowance: blocked, with the reason, and recorded against that agent.
    const over = await call(capped.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 500 });
    assert.equal(over.status, 'blocked');
    assert.match(over.reason, /above this agent's largest order \(\$100\)/);
    assert.equal((await one('SELECT token_id FROM agent_orders WHERE id = ?', over.id)).token_id, (await c('/tokens')).body.find(t => t.name === 'Capped').id);
    // The same order from an agent without an allowance passes the allowance (only the shared boundaries apply).
    const other = await call(free.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 500 });
    assert.doesNotMatch(String(other.reason || ''), /this agent/);
    // Within the allowance: goes through.
    const under = await call(capped.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 50 });
    assert.notEqual(under.status, 'blocked', JSON.stringify(under));

    // Editing the allowance: the owner only, and an empty body clears it.
    const id = (await c('/tokens')).body.find(t => t.name === 'Capped').id;
    const stranger = s.client(); await stranger.signup('stranger@example.com');
    assert.equal((await stranger(`/tokens/${id}/allowance`, { maxOrderUsd: 1e6 }, 'PUT')).status, 404);
    const put = await c(`/tokens/${id}/allowance`, { maxOrderUsd: 10 }, 'PUT');
    assert.deepEqual(put.body.allowance, { maxOrderUsd: 10 }, JSON.stringify(put));
    assert.match((await call(capped.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 50 })).reason, /largest order \(\$10\)/);
    assert.equal((await c(`/tokens/${id}/allowance`, {}, 'PUT')).body.allowance, null);

    // Stop all agents: every agent's orders are refused, reads still work, and resuming restores them.
    assert.equal((await c('/agent/stop', { paused: true })).body.paused, true);
    for (const tok of [capped.token, free.token]) {
      const r = await call(tok, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 5 });
      assert.equal(r.status, 'blocked'); assert.match(r.reason, /all agents are stopped/);
    }
    assert.equal((await call(free.token, 'get_boundaries', {})).paused, true, 'reads still work');
    assert.ok(await one("SELECT 1 FROM audit_log WHERE user_id = ? AND event = 'agent_boundaries' AND detail LIKE '%\"paused\":true%'", u.id), 'stopping is audited');
    assert.equal((await c('/agent/stop', { paused: false })).body.paused, false);
    assert.notEqual((await call(free.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', notional: 5 })).status, 'blocked');
  } finally { s.close(); }
});
