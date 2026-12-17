// Dividends received (DIV-01): Alpaca DIV and DIVNRA activities saved by id (no duplicates, status
// changes kept), paged by the last id, rate limits waited out, withholding linked to its dividend,
// totals by month and year, the live stream's events, and the page's API closed to other members.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { all, run } from '../src/core/db.js';
import { normalize, joinTax, totals, withBackoff, parseSse, syncSource, save } from '../src/wealth/divtrack.js';

const { app } = await import('../server.js');
let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());

const div = (i, o = {}) => ({ id: `2024${String(i).padStart(4, '0')}::d${i}`, activity_type: 'DIV', activity_sub_type: 'CDIV', symbol: i % 2 ? 'KO' : 'T', qty: '10', per_share_amount: '0.5', net_amount: '5', date: `2024-${String(1 + (i % 12)).padStart(2, '0')}-15`, status: 'executed', ...o });

test('normalize: the REST and the stream shapes; other activity types are ignored', () => {
  const a = normalize({ ...div(1), activity_sub_type: undefined, activity_subtype: 'roc', details: { parent_id: 'p1' } });
  assert.deepEqual([a.kind, a.symbol, a.sub_type, a.parent_id, a.net_amount, a.qty, a.per_share_amount], ['DIV', 'KO', 'ROC', 'p1', 5, 10, 0.5]);
  assert.equal(normalize({ id: 'x', activity_type: 'FILL' }), null);
  assert.equal(normalize({ activity_type: 'DIV' }), null);
});

test('tax withheld: linked by parent_id, else by symbol and day; net = amount - tax; canceled left out of the totals', () => {
  const rows = [
    { id: 'a', kind: 'DIV', symbol: 'KO', date: '2024-03-01', net_amount: 10, status: 'executed' },
    { id: 'b', kind: 'DIV', symbol: 'T', date: '2024-03-01', net_amount: 4, status: 'executed' },
    { id: 'c', kind: 'DIV', symbol: 'T', date: '2025-01-02', net_amount: 6, status: 'canceled' },
    { id: 'w1', kind: 'DIVNRA', symbol: 'KO', date: '2024-03-05', net_amount: -1.5, parent_id: 'a', status: 'executed' },
    { id: 'w2', kind: 'DIVNRA', symbol: 'T', date: '2024-03-01', net_amount: -0.6, status: 'executed' },
    { id: 'w3', kind: 'DIVNRA', symbol: 'MSFT', date: '2024-03-01', net_amount: -9, status: 'executed' },
  ];
  const j = joinTax(rows), by = Object.fromEntries(j.rows.map(r => [r.id, r]));
  assert.deepEqual([by.a.tax, by.a.net, by.b.tax, by.b.net], [1.5, 8.5, 0.6, 3.4]);
  assert.equal(j.unlinked.length, 1);
  const t = totals(j.rows);
  assert.deepEqual(t.all, { amount: 14, tax: 2.1, net: 11.9, count: 2 });
  assert.deepEqual(t.byYear.map(y => y.period), ['2024']);
  assert.deepEqual(t.byMonth[0], { period: '2024-03', amount: 14, tax: 2.1, net: 11.9, count: 2 });
});

test('rate limits: waits longer each time, then gives up; other errors are not retried', async () => {
  const waits = [], sleep = ms => { waits.push(ms); };
  let n = 0;
  assert.equal(await withBackoff(async () => { if (++n < 3) throw Object.assign(new Error('slow down'), { alpacaStatus: 429 }); return 'ok'; }, { sleep }), 'ok');
  assert.equal(waits.length, 2); assert.ok(waits[1] > waits[0]);
  await assert.rejects(withBackoff(async () => { throw Object.assign(new Error('x'), { alpacaStatus: 429 }); }, { sleep, tries: 3 }), /x/);
  let m = 0;
  await assert.rejects(withBackoff(async () => { m++; throw Object.assign(new Error('bad request'), { alpacaStatus: 422 }); }, { sleep }), /bad request/);
  assert.equal(m, 1);
});

test('sync: pages by the last id, saves each dividend once, updates a changed status, records the sync', async () => {
  const source = 'site';
  await run('DELETE FROM dividend_activities WHERE source = ?', source);
  let divs = Array.from({ length: 230 }, (_, i) => div(i));
  const nra = [{ id: 'n1', activity_type: 'DIVNRA', symbol: 'KO', net_amount: '-0.75', date: divs[1].date, status: 'executed' }];
  const calls = [];
  const fetchPage = async (type, q) => {
    calls.push({ type, token: q.page_token, after: q.after });
    if (calls.length === 2) throw Object.assign(new Error('rate limited'), { alpacaStatus: 429 }); // one 429 mid-way
    const list = type === 'DIV' ? divs : nra;
    const from = q.page_token ? list.findIndex(x => x.id === q.page_token) + 1 : 0;
    return list.slice(from, from + q.page_size);
  };
  const deps = { fetchPage, sleep: () => {} };
  const r1 = await syncSource(source, { deps });
  assert.deepEqual([r1.ok, r1.added, r1.changed], [true, 231, 0]);
  const divCalls = calls.filter(c => c.type === 'DIV');
  assert.deepEqual(divCalls.map(c => c.token), [undefined, divs[99].id, divs[99].id, divs[199].id], 'page_token = the last id; the rate-limited page is asked again');
  assert.equal(divCalls[0].after, undefined, 'the first sync reads everything');
  // A re-run adds nothing; a canceled dividend is updated in place.
  divs = divs.map((d, i) => (i === 5 ? { ...d, status: 'canceled' } : d));
  calls.length = 0;
  const r2 = await syncSource(source, { deps: { fetchPage: async (t, q) => (t === 'DIV' ? fetchPage(t, { ...q }) : nra), sleep: () => {} } });
  assert.deepEqual([r2.added, r2.changed], [0, 1]);
  assert.ok(calls[0].after, 'later syncs re-read a recent window only');
  const rows = await all('SELECT id, status FROM dividend_activities WHERE source = ?', source);
  assert.equal(rows.length, 231);
  assert.equal(rows.find(x => x.id === divs[5].id).status, 'canceled');
  // A failure is recorded with Alpaca's message, and the rows stay.
  const r3 = await syncSource(source, { deps: { fetchPage: async () => { throw Object.assign(new Error('forbidden'), { alpacaStatus: 403 }); }, sleep: () => {} } });
  assert.equal(r3.ok, false);
  assert.equal((await all('SELECT ok, error FROM dividend_sync WHERE source = ?', source))[0].error, 'forbidden');
});

test('the live stream: server-sent events are parsed across chunks and DIV/DIVNRA saved at once', async () => {
  const got = [];
  let rest = parseSse(': keep-alive\n\ndata: {"id":"s1","activity_type":"DIV","activity_subtype":"SDIV","symbol":"KO","net_amount":"2","date":"2024-07-01","status":"executed"}\n\ndata: {"id":"s2","activity_ty', x => got.push(x));
  rest = parseSse(rest + 'pe":"DIVNRA","symbol":"KO","net_amount":"-0.3","date":"2024-07-01","details":{"parent_id":"s1"}}\n\n', x => got.push(x));
  assert.equal(rest, ''); assert.deepEqual(got.map(x => x.id), ['s1', 's2']);
  for (const e of got) await save('site', e);
  const r = await all("SELECT id, sub_type, parent_id FROM dividend_activities WHERE source = 'site' AND id IN ('s1','s2') ORDER BY id");
  assert.deepEqual(r.map(x => [x.id, x.sub_type, x.parent_id]), [['s1', 'SDIV', null], ['s2', null, 's1']]);
});

test('the API: signed in only, a member sees only their own account, refresh is limited', async () => {
  let cookie = '';
  const c = async (path, body) => {
    const r = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  assert.equal((await c('/divtrack')).status, 401);
  await c('/auth/register', { email: 'first-admin@example.com', password: 'Str0ngPassword' }); // the first account is the admin
  cookie = '';
  const reg = await c('/auth/register', { email: 'divmember@example.com', password: 'Str0ngPassword' });
  const me = reg.body.user;
  await run("INSERT INTO dividend_activities (source, user_id, id, kind, symbol, net_amount, date, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?)", 'u:' + me.id, me.id, 'm1', 'DIV', 'PG', 3.2, '2024-02-02', 'executed', Date.now());
  const v = await c('/divtrack');
  assert.equal(v.status, 200);
  assert.deepEqual(v.body.rows.map(r => r.id), ['m1']);
  assert.equal(v.body.totals.all.net, 3.2);
  if (me.role !== 'admin') assert.equal((await c('/divtrack?source=site')).status, 403);
  assert.equal((await c('/divtrack?source=u:1')).status, me.id === 1 ? 200 : 403);
  const r = await c('/divtrack/refresh', {});
  assert.equal(r.status, 409, 'no Alpaca account connected'); assert.match(r.body.error, /Connect an Alpaca account/);
  JSON.stringify(v.body).includes('APCA') && assert.fail('no key or header in the answer');
});
