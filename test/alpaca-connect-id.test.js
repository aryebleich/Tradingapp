// ALP-CONNECT-ID: Brightolio's Alpaca Connect client ID ships in code (it is public); Admin → Keys or the
// .env still wins; Connect stays off until the client secret is set, and no secret is ever in the repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const C = await import('../src/alpaca/connections.js');
const { run } = await import('../src/core/db.js');
const UID = (await run("INSERT INTO users (email, pass_hash, created_at) VALUES ('connect-id@example.com', 'x', 1)")).lastInsertRowid;

test('the built-in client ID is used when none is set, and a set one wins', async () => {
  const saved = { id: process.env.ALPACA_OAUTH_CLIENT_ID, secret: process.env.ALPACA_OAUTH_CLIENT_SECRET };
  delete process.env.ALPACA_OAUTH_CLIENT_ID; delete process.env.ALPACA_OAUTH_CLIENT_SECRET;
  assert.equal(C.oauthClientId(), '5a37615e4d4741041fbe5b32ff98269f');
  assert.equal(C.oauthEnabled(), false, 'off until the client secret is set');
  process.env.ALPACA_OAUTH_CLIENT_SECRET = 'set-in-admin';
  assert.equal(C.oauthEnabled(), true);
  assert.ok((await C.oauthStartUrl(UID)).includes('client_id=5a37615e4d4741041fbe5b32ff98269f'));
  process.env.ALPACA_OAUTH_CLIENT_ID = 'from-admin';
  assert.equal(C.oauthClientId(), 'from-admin');
  if (saved.id === undefined) delete process.env.ALPACA_OAUTH_CLIENT_ID; else process.env.ALPACA_OAUTH_CLIENT_ID = saved.id;
  if (saved.secret === undefined) delete process.env.ALPACA_OAUTH_CLIENT_SECRET; else process.env.ALPACA_OAUTH_CLIENT_SECRET = saved.secret;
});

test('no Alpaca client secret is written in the code', () => {
  const src = fs.readFileSync(new URL('../src/alpaca/connections.js', import.meta.url), 'utf8');
  assert.equal(/ALPACA_OAUTH_CLIENT_SECRET\s*\|\|\s*['"]/.test(src), false);
});

test('Connect logins are live by default; ALPACA_OAUTH_ENV=paper makes them practice logins', async () => {
  const saved = process.env.ALPACA_OAUTH_ENV;
  delete process.env.ALPACA_OAUTH_ENV;
  assert.equal(C.oauthEnv(), 'live');
  assert.ok((await C.oauthStartUrl(UID)).includes('env=live'));
  process.env.ALPACA_OAUTH_ENV = 'paper';
  assert.equal(C.oauthEnv(), 'paper');
  assert.ok((await C.oauthStartUrl(UID)).includes('env=paper'));
  if (saved === undefined) delete process.env.ALPACA_OAUTH_ENV; else process.env.ALPACA_OAUTH_ENV = saved;
});
