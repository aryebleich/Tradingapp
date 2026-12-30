// PRO-10 (docs/PRO_SPEC.md M-01 to M-05): the economic, earnings and dividend calendars, the news feed, word alerts and the
// reminder the day before. Local stand-ins only: a made-up SEC, agency calendars and market data.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as C from '../public/events-core.js';
import { startMock } from './mock-alpaca.js';
import { startSecMock as startSec } from './mock-sec.js';

const alp = await startMock(), sec = await startSec();
const files = { '/bls.ics': 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;TZID=US-Eastern:20270114T083000\r\nSUMMARY:Consumer Price\r\n  Index\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20270105T100000\r\nSUMMARY:Job Openings and Labor Turnover Survey\r\nEND:VEVENT\r\nEND:VCALENDAR',
  '/bea.json': JSON.stringify({ 'Gross Domestic Product': { release_dates: ['2027-01-28T13:30:00+00:00'] }, 'GDP by State': { release_dates: ['2027-01-29T13:30:00+00:00'] } }),
  '/graph/fredgraph.csv': 'observation_date,PAYEMS,CPIAUCSL\n2025-10-01,100,200\n2026-09-01,150000,205\n2026-10-01,150100,210\n2026-11-01,150250,211' };
const web = http.createServer((q, r) => { const f = files[q.url.split('?')[0]]; r.writeHead(f ? 200 : 404); r.end(f || ''); }); await new Promise(r => web.listen(0, '127.0.0.1', r)); const W = `http://127.0.0.1:${web.address().port}`;
Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: alp.url, SEC_DATA_URL: sec.url, SEC_WWW_URL: sec.url, BLS_ICS_URL: W + '/bls.ics', BEA_DATES_URL: W + '/bea.json', FRED_URL: W });
const { serve } = await import('./client.js'), srv = await serve(), c = srv.client(); await c.signup('calnews@example.com');
const N = await import('../src/market/newsfeed.js'), E = await import('../src/market/econ.js'), M = await import('../src/market/mydates.js'), A = await import('../src/market/event-alerts.js'), db = await import('../src/core/db.js');
after(() => { srv.close(); alp.close(); sec.close(); web.close(); });
const uid = (await db.one("SELECT id FROM users WHERE email = 'calnews@example.com'")).id;

test('times and periods: summer and winter clocks, the month or week a report is about', () => {
  assert.equal(new Date(C.momentOf('2027-01-13', '08:30', 'America/New_York')).toISOString(), '2027-01-13T13:30:00.000Z'); assert.equal(new Date(C.momentOf('2027-07-14', '08:30', 'America/New_York')).toISOString(), '2027-07-14T12:30:00.000Z'); assert.equal(new Date(C.momentOf('2027-02-04', '14:15', 'Europe/Berlin')).toISOString(), '2027-02-04T13:15:00.000Z');
  assert.deepEqual(['jobs', 'jolts', 'gdp', 'claims', 'fomc'].map(k => C.refOf(k, '2027-01-07')), ['2026-12-01', '2026-11-01', '2026-10-01', '2027-01-02', null]); assert.equal(C.refOf('claims', '2026-11-25'), '2026-11-21'); assert.equal(C.refLabel('gdp', '2026-10-01'), 'Q4 2026');
  const p = [['2025-10-01', 100], ['2026-09-01', 104], ['2026-10-01', 105]]; assert.equal(C.figure(p, 'yoy', '2026-10-01').toFixed(1), '5.0'); assert.equal(C.figure(p, 'chg', '2026-10-01'), 1); assert.equal(C.figure(p, 'mom', '2026-09-01'), null, 'a missing month is not guessed');
});
test('the official calendar replaces our list for the months it covers, and a future report shows no result', async () => {
  const d = E.daysOf('2027-01-01', '2027-02-28', E.parseIcs(files['/bls.ics'])); assert.deepEqual(d.filter(x => x.id === 'cpi').map(x => [x.day, x.official]), [['2027-01-14', true], ['2027-02-11', false]]); assert.deepEqual(E.parseBea(JSON.parse(files['/bea.json'])), { gdp: ['2027-01-28'] });
  assert.ok(E.daysOf('2026-11-20', '2026-11-30').some(x => x.id === 'claims' && x.day === '2026-11-25'), 'Thanksgiving: claims come on Wednesday');
  const r = await E.economicCalendar('2026-12-29', '2027-01-31', Date.parse('2026-12-29T15:00:00Z')), jobs = r.events.find(e => e.id === 'jobs'); assert.deepEqual([jobs.day, jobs.past, jobs.figures[0].actual, jobs.figures[0].prior, jobs.figures[0].priorFor, jobs.forecast], ['2027-01-08', false, null, 150, 'Nov 2026', null]); assert.ok(r.events.some(e => e.id === 'fomc' && e.day === '2027-01-27')); assert.deepEqual(r.days.map(x => x.day), ['2027-01-01', '2027-01-18']);
  const api = await c('/events/economic?from=2027-01-01&days=400'); assert.equal(api.status, 200); assert.equal(api.body.to, '2027-02-14', 'at most 45 days'); assert.equal((await c('/events/economic?from=2027-99-99')).status, 200);
  assert.equal((await srv.client()('/events/economic')).status, 401);
});
const ATOM = `<feed><entry><title>8-K - APPLE INC</title><link rel="alternate" href="${'https://www.sec.gov'}/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm"/><summary type="html">&lt;b&gt;Filed:&lt;/b&gt; &lt;br&gt;Item 9.01: Exhibits &lt;br&gt;Item 5.02: Departure &lt;br&gt;Item 2.02: Results</summary><updated>${new Date(Date.now() - 60e3).toISOString()}</updated><category term="8-K"/></entry><entry><title>8-K - NOBODY</title><link href="https://www.sec.gov/Archives/edgar/data/999/x/0000000999-26-000001-index.htm"/><updated>${new Date().toISOString()}</updated><category term="8-K"/></entry></feed>`;
test('filings and agency releases: read, explained in plain words, kept once, found by symbol and by word', async () => {
  const f = N.parseFilings(ATOM, new Map([[320193, { name: N.nice('APPLE INC'), symbols: ['AAPL'] }]])); assert.equal(f.length, 1, 'a filer with no listed stock is left out'); assert.equal(f[0].title, 'Apple Inc: results reported and 1 more'); assert.match(f[0].summary, /published its earnings.*manager/); assert.equal(f[0].source, 'SEC filing');
  const rss = N.parseRss(`<rss><item><title><![CDATA[Fed & banks <b>x</b>]]></title><link>https://www.federalreserve.gov/a.htm</link><pubDate>${new Date(Date.now() - 1e6).toUTCString()}</pubDate><description>One &amp; two</description></item><item><title>bad</title><link>javascript:alert(1)</link><pubDate>${new Date().toUTCString()}</pubDate></item></rss>`, 'Federal Reserve', 'fed'); assert.deepEqual(rss.map(x => [x.title, x.summary]), [['Fed & banks x', 'One & two']], 'only https links');
  assert.equal((await N.keep([...f, ...rss])).length, 2); assert.equal((await N.keep(f)).length, 0, 'the same filing is kept once');
  const all = (await c('/newsfeed')).body; assert.ok(['filing', 'official', 'news'].every(k => all.items.some(i => i.kind === k))); assert.equal(all.live, false, 'the licensed stream is off');
  assert.deepEqual((await c('/newsfeed?scope=sym&symbols=aapl&kinds=filing')).body.items.map(i => i.symbols), [['AAPL']]); assert.equal((await c('/newsfeed?scope=sym&symbols=ZZZZ&kinds=filing')).body.items.length, 0); assert.equal((await c('/newsfeed?kinds=filing,official&q=banks')).body.items.length, 1); assert.equal((await c('/newsfeed?kinds=filing,official&q=%25')).body.items.length, 0, '% is a character, not a wildcard');
  assert.ok((await c('/newsfeed?scope=lists&kinds=filing')).body.items.length === 1, 'the default watchlist has AAPL'); assert.equal((await srv.client()('/newsfeed')).status, 401);
});
test('a word alert and a filing alert: one message each, never twice', async () => {
  assert.equal((await c('/event-alerts', { symbol: 'x', kind: 'keyword' })).status, 400); assert.equal((await c('/event-alerts', { symbol: 'Results  Reported', kind: 'keyword' })).status, 200); assert.equal((await c('/event-alerts', { symbol: 'AAPL', kind: 'news' })).status, 200);
  await db.run('UPDATE event_alerts SET created_at = 1000'); const got = [], rows = () => db.all('SELECT * FROM event_alerts WHERE active = 1'), send = async (u, m) => got.push(m), opt = { headlines: async () => ({ items: [] }) };
  assert.equal(await A.feedAlerts(await rows(), Date.now(), send, opt), 2); assert.match(got.join('\n'), /"results reported" in the news: Apple Inc/); assert.match(got.join('\n'), /AAPL filing: Apple Inc/); assert.equal(await A.feedAlerts(await rows(), Date.now(), send, opt), 0);
});
test('earnings and dividends of what a member follows, and the reminder the day before', async () => {
  const e = (await c('/events/earnings?scope=lists')).body; assert.equal(e.calendar, false); assert.ok(e.rows.every(r => r.estimated), 'without a calendar every date is an estimate and says so');
  const d = await M.dividendList(uid, { scope: 'lists' }, Date.parse('2026-11-02T15:00:00Z')); assert.deepEqual(d.rows.map(r => [r.symbol, r.ex, r.rate, r.cash]), [['AAPL', '2026-11-07', 0.26, null]]);
  assert.equal((await c('/events/dividends?scope=<b>')).body.scope, 'mine'); assert.equal((await c('/events/marks/%3Cb%3E')).status, 400); assert.equal((await c('/events/marks/AAPL')).body.dividends[0].ex, '2026-11-07');
  assert.deepEqual((await c('/events/reminders')).body, { earnings: false, dividends: false, lists: false }, 'off until turned on'); assert.deepEqual((await c('/events/reminders', { earnings: true, dividends: 'yes', lists: true, x: 1 }, 'PUT')).body, { earnings: true, dividends: false, lists: true });
  const got = [], opt = { send: async (u, m) => got.push(m), list: async () => ({ rows: [{ symbol: 'AAPL', date: '2027-01-04', when: 'after the close' }, { symbol: 'MSFT', date: '2027-01-04', estimated: true }, { symbol: 'NVDA', date: '2027-01-05' }] }) };
  assert.equal(await M.runReminders(Date.parse('2027-01-01T21:00:00Z'), opt), 0, 'a holiday'); assert.equal(await M.runReminders(Date.parse('2026-12-31T15:00:00Z'), opt), 0, 'before 3 PM');
  const t = Date.parse('2026-12-31T21:00:00Z'); assert.equal(await M.runReminders(t, opt), 1); assert.match(got[0], /^Earnings Monday: AAPL \(after the close\)\./); assert.equal(await M.runReminders(t + 3600e3, opt), 0, 'once a day');
});
test('what a member picks is cleaned, and the sound rings only for it', async () => {
  const v = (await c('/prefs/news', { value: { kinds: ['filing', 'zz', 'constructor'], sound: true, soundFor: 'aapl, <x>', words: ['Fed', 'a', 'FED'] } }, 'PUT')).body.value; assert.deepEqual(v, { kinds: ['filing'], sound: true, soundFor: ['AAPL'], words: ['fed'] });
  assert.ok(C.rings(v, { title: 'The Fed waits', symbols: [] }) && C.rings(v, { title: '', symbols: ['AAPL'] })); assert.equal(C.rings(v, { title: 'Other', symbols: ['MSFT'] }), false); assert.equal(C.rings({ ...v, sound: false }, { title: 'Fed', symbols: [] }), false);
});
