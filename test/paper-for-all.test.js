// PAPER-02 (owner item 7): everyone, the free plan included, can run the advanced algorithms and AI
// strategies on the practice (paper) account. Paid plans change limits and real money, never paper access.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

let srv, free;
before(async () => {
  srv = await serve();
  await srv.client().signup('paper-for-all-owner@example.com'); // the first account is the owner (an admin, every plan)
  free = srv.client(); const u = await free.signup('paper-for-all@example.com');
  const me = (await free('/auth/me')).body; assert.notEqual(me?.user?.role ?? me?.role, 'admin', 'a real free member'); assert.ok(u);
});
after(() => srv?.close());

test('a free member starts each advanced tool on the practice account', async () => {
  const ok = async (what, r) => assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.body).slice(0, 160)}`);
  await ok('strategy optimizer', await free('/backtest', { symbol: 'SPY', entry: 'SMA({10,20}) crosses_above SMA({100,200})', exit: 'SMA(20) crosses_below SMA(100)' }));
  await ok('AI morning picks', await free('/newspicks/settings', { enabled: true, mode: 'auto', budget: 500, perStock: 200 }, 'PUT'));
  await ok('AI intraday trading', await free('/intraday/settings', { enabled: true }, 'PUT'));
  await ok('automatic AI-signal trades', await free('/aisignals/auto', { enabled: true, account: 'paper' }, 'PUT'));
  const plan = (await free('/aisignals')).body;
  assert.ok(plan, 'the AI signals page loads');
});

test('real money still needs the paid plan and the password', async () => {
  const refused = r => assert.ok([401, 402].includes(r.status), `refused (step-up 401 or plan 402), got ${r.status}`);
  refused(await free('/newspicks/settings', { live: true, account: 'alpaca' }, 'PUT'));
  refused(await free('/intraday/settings', { live: true, account: 'alpaca' }, 'PUT'));
  assert.equal((await free('/aisignals/auto', { enabled: true, account: 'alpaca' }, 'PUT')).status, 402);
});
