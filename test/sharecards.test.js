// Share cards (GROW-06): paper only, marked paper with the past-results line, percentages unless the member
// asks for dollars, no name or email, validated scanner lists, a public page and picture, and stop sharing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../src/billing/sharecards.js');
// Loaded before any test is declared, so the route test is registered before the runner can finish.
const { app } = await import('../server.js');
const SUM = { equity: 104210.5, startCash: 100000, positions: [{ symbol: 'AAPL', value: 30000 }, { symbol: 'MSFT', value: 20000 }, { symbol: 'ZZZ', value: 0 }] };

test('paper card: percentages by default, dollars only when asked, always paper and the past-results line', () => {
  const c = S.paperCard(SUM, { t: Date.UTC(2026, 11, 20) });
  assert.equal(c.returnPct, 4.21);
  assert.equal(c.positions, 2);
  assert.deepEqual(c.top.map(p => p.symbol), ['AAPL', 'MSFT']);
  assert.equal(c.money, undefined);
  assert.equal(c.equity, undefined);
  const svg = S.cardSvg(c);
  assert.match(svg, /PAPER · PRACTICE MONEY/);
  assert.match(svg, /Past results don&#39;t predict future results\./);
  assert.doesNotMatch(svg, /\$104/);
  const m = S.paperCard(SUM, { money: true });
  assert.equal(m.equity, 104210.5);
  assert.match(S.cardSvg(m), /\$104,211 today from \$100,000/);
  assert.throws(() => S.paperCard({ equity: 0, startCash: 0 }), /No paper account/);
});

test('scan card: title and symbols validated, at most ten, text escaped in the picture', () => {
  assert.throws(() => S.scanCard({ title: '', items: [{ symbol: 'AAPL' }] }), /title/);
  assert.throws(() => S.scanCard({ title: 'x', items: [{ symbol: '<script>' }] }), /empty/);
  const c = S.scanCard({ title: 'Big <b>movers</b>', items: Array.from({ length: 14 }, (_, i) => ({ symbol: 'ab' + i, why: 'up <i>' + i })), scanned: 500 });
  assert.equal(c.items.length, 10);
  assert.equal(c.items[0].symbol, 'AB0');
  const svg = S.cardSvg(c);
  assert.doesNotMatch(svg, /<b>|<i>/);
  assert.match(svg, /SCANNER · CANDIDATES ONLY/);
  assert.match(svg, /and 4 more/);
});

// ---------- the routes ----------
let server, base, cookie = '';
const call = async (path, body, method) => {
  const r = await fetch(base + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, body: j, text: t, type: r.headers.get('content-type') || '' };
};
before(async () => { await new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }); });
after(() => server?.close());

test('routes: sign-in needed; a paper card shares publicly without the email; stop sharing ends the link', async () => {
  assert.equal((await call('/api/share', { kind: 'paper' })).status, 401);
  await call('/api/auth/register', { email: 'share-cards@example.com', password: 'Str0ngPassword1', agree: true });
  assert.equal((await call('/api/share', { kind: 'other' })).status, 400);
  const r = await call('/api/share', { kind: 'paper' });
  assert.equal(r.status, 200);
  assert.match(r.body.url, /^\/s\/[A-Za-z0-9_-]{16}$/);
  assert.equal(r.body.card.money, undefined);
  const pg = await call(r.body.url);
  assert.equal(pg.status, 200);
  assert.match(pg.text, /paper \(practice\) account/);
  assert.match(pg.text, /noindex/);
  assert.doesNotMatch(pg.text, /share-cards@example\.com/);
  const svg = await call(r.body.image);
  assert.match(svg.type, /image\/svg\+xml/);
  assert.doesNotMatch(svg.text, /share-cards/);
  const s = await call('/api/share', { kind: 'scan', title: 'Unusual volume', items: [{ symbol: 'NVDA', why: '3x usual volume' }] });
  assert.equal(s.status, 200);
  assert.equal((await call('/api/share')).body.cards.length, 2);
  assert.equal((await call('/api/share/' + r.body.id, null, 'DELETE')).status, 200);
  assert.equal((await call(r.body.url)).status, 404);
  assert.equal((await call(r.body.image)).status, 404);
  assert.equal((await call('/s/../etc')).status, 404);
});
