// TREND-01: each connected AI agent (an MCP token) has its own permissions: read, paper (practice
// orders) and live (real-money orders, still checked against the user's boundaries and plan). New
// tokens default to read + paper; tokens from before scopes keep full access; revoking stops the agent.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { serve } = await import('./client.js');
const { run, one } = await import('../src/core/db.js');
const { scopeFor, cleanScopes, parseScopes, DEFAULT_SCOPES } = await import('../src/ai/mcp.js');

test('scope helpers: the scope each call needs, defaults and parsing', () => {
  assert.equal(scopeFor('get_account'), 'read');
  assert.equal(scopeFor('place_paper_order'), 'paper');
  assert.equal(scopeFor('submit_order', {}), 'paper');
  assert.equal(scopeFor('submit_order', { account: 'paper' }), 'paper');
  assert.equal(scopeFor('submit_order', { account: 'alpaca' }), 'live');
  assert.deepEqual(DEFAULT_SCOPES, ['read', 'paper']);
  assert.deepEqual(cleanScopes(undefined), ['read', 'paper']);
  assert.deepEqual(cleanScopes(['live', 'bogus', 'read']), ['read', 'live']);
  assert.equal(cleanScopes([]), null);
  assert.deepEqual(parseScopes(null), ['read', 'paper', 'live'], 'tokens from before scopes keep their access');
  assert.deepEqual(parseScopes('["read"]'), ['read']);
  assert.deepEqual(parseScopes('not json'), []);
});

test('MCP tokens: per-agent permissions are enforced on tools/list and tools/call, and revoking disconnects', async () => {
  const s = await serve();
  try {
    const c = s.client();
    const u = await c.signup('scopes@example.com');
    await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", u.id);
    assert.equal((await c('/tokens', { name: 'Nothing', scopes: [] })).status, 400, 'at least one permission');
    const readOnly = (await c('/tokens', { name: 'Reader', scopes: ['read'] })).body;
    assert.deepEqual(readOnly.scopes, ['read']);
    const def = (await c('/tokens', { name: 'Default' })).body;
    assert.deepEqual(def.scopes, ['read', 'paper']);
    const listed = (await c('/tokens')).body;
    assert.deepEqual(listed.find(t => t.name === 'Reader').scopes, ['read']);
    assert.deepEqual((await c('/agent')).body.tokens.find(t => t.name === 'Default').scopes, ['read', 'paper']);

    const rpc = (tok, body) => fetch(s.base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const names = async tok => (await rpc(tok, { method: 'tools/list' })).body.result.tools.map(t => t.name);
    const call = async (tok, name, args) => (await rpc(tok, { method: 'tools/call', params: { name, arguments: args } })).body.result;

    // Read only: no order tools listed, and calling one is refused with the reason.
    const r = await names(readOnly.token);
    assert.ok(r.includes('get_account') && r.includes('get_quote'));
    assert.ok(!r.includes('place_paper_order') && !r.includes('submit_order'));
    const refused = await call(readOnly.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', qty: 1 });
    assert.equal(refused.isError, true); assert.match(refused.content[0].text, /"paper" permission/);
    assert.equal((await one("SELECT COUNT(*) n FROM agent_orders WHERE user_id = ?", u.id)).n, 0, 'nothing was submitted');
    assert.notEqual((await call(readOnly.token, 'get_account', {})).isError, true);

    // Default (read + paper): practice orders work, real-money orders are refused before the boundaries.
    assert.ok((await names(def.token)).includes('submit_order'));
    const paper = await call(def.token, 'place_paper_order', { symbol: 'SPY', side: 'buy', qty: 1 });
    assert.notEqual(paper.isError, true, JSON.stringify(paper));
    const live = await call(def.token, 'submit_order', { account: 'alpaca', symbol: 'SPY', side: 'buy', qty: 1, reason: 'test' });
    assert.equal(live.isError, true); assert.match(live.content[0].text, /"live" permission/);

    // A token from before scopes (scopes NULL) keeps every tool.
    const legacy = (await c('/tokens', { name: 'Old' })).body;
    await run("UPDATE api_tokens SET scopes = NULL WHERE hint = ? AND user_id = ?", legacy.token.slice(-4), u.id);
    assert.ok((await names(legacy.token)).includes('submit_order'));

    // Revoking disconnects at once.
    const id = (await c('/tokens')).body.find(t => t.name === 'Default').id;
    await c('/tokens/' + id, null, 'DELETE');
    assert.equal((await rpc(def.token, { method: 'ping' })).status, 401);
    assert.equal((await rpc(readOnly.token, { method: 'ping' })).status, 200, 'other agents stay connected');
  } finally { s.close(); }
});

test('the Agents & API page asks for permissions and shows them; real money is off by default', async () => {
  const fs = await import('node:fs');
  const page = fs.readFileSync('public/pages/aitrade.js', 'utf8');
  assert.match(page, /<input type="checkbox" value="read" checked>/);
  assert.match(page, /<input type="checkbox" value="paper" checked>/);
  assert.match(page, /<input type="checkbox" value="live">/);
  assert.match(page, /body: \{ name: H\.\$\('#tokName', view\)\.value, scopes, allowance: /);
  assert.match(page, /<th>Permissions<\/th>/);
});
