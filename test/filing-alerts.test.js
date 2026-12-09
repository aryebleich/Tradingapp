// AL-07: insider and congressional filing alerts on a watched symbol. They read the app's own tables
// (insider_tx, congress_tx), so they run without a market-data source; each new filing row is sent once,
// never one older than the alert, and an alert that is off sends nothing.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const D = await import('../src/core/db.js');
const E = await import('../src/market/event-alerts.js');

test('insider and congress alerts: once per new filing, only open-market buys and sales', async () => {
  await D.ready;
  const t0 = Date.UTC(2026, 11, 1);
  const uid = Number((await D.run("INSERT INTO users (email, pass_hash, created_at) VALUES ('filing-alerts@example.com', 'x', ?)", t0)).lastInsertRowid);
  await E.addAlert(uid, { symbol: 'acme', kind: 'insider' });
  await E.addAlert(uid, { symbol: 'ACME', kind: 'congress' });
  await assert.rejects(E.addAlert(uid, { symbol: 'ACME', kind: 'rumor' }), /Pick what/);
  const alerts = await E.listAlerts(uid);
  assert.deepEqual(alerts.map(a => a.kind).sort(), ['congress', 'insider']);
  // Older than the alert: never sent.
  const ins = (acc, code, at) => D.run('INSERT INTO insider_tx (accession, line, symbol, insider, role, code, trade_date, filed, shares, price, value, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', acc, 0, 'ACME', 'Pat Lee', 'CEO', code, '2026-12-01', '2026-12-02', 1000, 50, 50000, at);
  await ins('old-1', 'P', 1);
  const sent = [], send = async (u, m) => { sent.push([u, m]); };
  const noData = { dataEnabled: () => false };
  assert.equal(await E.runEventAlerts(Date.now(), { D: noData, send }), 0);
  // New: a buy (sent), a grant (ignored), a congressional trade (sent).
  const at = Date.now() + 1000;
  await ins('new-1', 'P', at); await ins('new-2', 'A', at + 1);
  await D.run("INSERT INTO congress_tx (doc_id, line, chamber, member, symbol, tx, trade_date, filed, amount_text, at) VALUES ('2001', 0, 'House', 'Hon. Jane Smith', 'ACME', 'S (partial)', '2026-11-01', '2026-12-05', '$15,001 - $50,000', ?)", at);
  assert.equal(await E.runEventAlerts(Date.now(), { D: noData, send }), 2, 'works with market data off');
  const msgs = sent.map(x => x[1]).sort();
  assert.match(msgs[0], /^ACME congressional trade: Hon\. Jane Smith reported a partial sale of \$15,001 - \$50,000 on 2026-11-01 \(filed 2026-12-05\)\. Members report up to 45 days late\. Information, not advice/);
  assert.match(msgs[1], /^ACME insider buy: Pat Lee \(CEO\), \$50,000 on 2026-12-01\. Insiders file up to two business days late/);
  assert.ok(sent.every(x => x[0] === uid));
  // The same rows are not sent again; nothing is sent for an alert that is off.
  assert.equal(await E.runEventAlerts(Date.now(), { D: noData, send }), 0);
  for (const a of alerts) await E.setActive(uid, a.id, false);
  await ins('new-3', 'S', at + 5000);
  assert.equal(await E.runEventAlerts(Date.now(), { D: noData, send }), 0);
});
