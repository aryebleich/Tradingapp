// I-03: congressional trades from the House Clerk's Periodic Transaction Reports. The yearly index
// (a ZIP with <year>FD.txt) lists every PTR; each PTR PDF is read for its transactions: the ticker,
// buy or sale, the trade and notification dates and the amount range as filed. Paper filings with
// no text are listed, not dropped. Every row links to the official filing.
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const zlib = (await import('node:zlib')).default;
const { serve } = await import('./client.js');
const D = await import('../src/core/db.js');
const C = await import('../src/market/congress.js');

// A ZIP with deflated entries (no CRC: the reader does not check it).
function makeZip(files) {
  const locals = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = zlib.deflateRawSync(raw), nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, nb, data); central.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 8); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
// A PDF whose page draws each line with Tj (and one with a TJ array), deflated like the Clerk's PDFs.
function makePdf(lines) {
  const esc = s => s.replace(/[\\()]/g, m => '\\' + m);
  const body = 'BT /F1 9 Tf 40 760 Td 11 TL\n' + lines.map((l, i) => (i === 1 ? `[(${esc(l.slice(0, 8))}) -20 (${esc(l.slice(8))})] TJ T*` : `(${esc(l)}) Tj T*`)).join('\n') + '\nET';
  const data = zlib.deflateSync(Buffer.from(body, 'latin1'));
  return Buffer.concat([Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Page >>\nendobj\n4 0 obj\n<< /Length ' + data.length + ' /Filter /FlateDecode >>\nstream\n'), data, Buffer.from('\nendstream\nendobj\n%%EOF')]);
}
const PTR = [
  'Clerk of the House of Representatives',
  'Periodic Transaction Report',
  'ID Owner Asset Transaction', 'Type', 'Date Notification', 'Date', 'Amount Cap.', 'Gains >', '$200?',
  'SP Apple Inc. - Common Stock (AAPL) [ST] P 01/05/2026 02/10/2026 $1,001 - $15,000',
  'F S : New',
  'D : Bought in a managed account',
  'Microsoft Corporation - Common',
  'Stock (MSFT) [ST] S (partial) 03/02/2026 03/10/2026 $15,001 -',
  '$50,000',
  'F S : New',
  'JT NVIDIA Corporation (NVDA) [OP] E 03/03/2026 03/12/2026 Over $50,000,000',
];
const INDEX = 'Prefix\tLast\tFirst\tSuffix\tFilingType\tStateDst\tYear\tFilingDate\tDocID\n'
  + 'Hon.\tSmith\tJane\t\tP\tCA12\t2026\t3/12/2026\t20012345\n'
  + 'Hon.\tDoe\tJohn\tJr.\tP\tTX02\t2026\t3/14/2026\t8012346\n'
  + 'Hon.\tRoe\tAnn\t\tO\tNY01\t2026\t3/1/2026\t10012347\n';

test('parseIndex: only PTR filings, from the text or the XML index', () => {
  const r = C.parseIndex(INDEX);
  assert.deepEqual(r.map(x => [x.docId, x.name, x.state, x.filed]), [['20012345', 'Hon. Jane Smith', 'CA12', '2026-03-12'], ['8012346', 'Hon. John Doe Jr.', 'TX02', '2026-03-14']]);
  const xml = '<?xml version="1.0"?><FinancialDisclosure><Member><Prefix>Hon.</Prefix><Last>Smith</Last><First>Jane</First><Suffix/><FilingType>P</FilingType><StateDst>CA12</StateDst><Year>2026</Year><FilingDate>3/12/2026</FilingDate><DocID>20012345</DocID></Member></FinancialDisclosure>';
  assert.equal(C.parseIndex(xml)[0].docId, '20012345');
});

test('unzip and pdfText read the formats the Clerk publishes', () => {
  const z = C.unzip(makeZip({ '2026FD.txt': INDEX, '2026FD.xml': '<x/>' }));
  assert.equal(z['2026FD.txt'].toString(), INDEX);
  const text = C.pdfText(makePdf(PTR));
  assert.match(text, /Apple Inc\. - Common Stock \(AAPL\) \[ST\] P 01\/05\/2026/);
  assert.match(text, /Periodic Transaction Report/); // the TJ line, joined
  assert.throws(() => C.unzip(Buffer.from('nope')), /Not a ZIP/);
});

test('parsePtr: ticker, owner, type, dates, amount range and asset name', () => {
  const tx = C.parsePtr(C.pdfText(makePdf(PTR)));
  assert.deepEqual(tx.map(x => [x.symbol, x.owner, x.tx, x.tradeDate, x.low, x.high, x.asset]), [
    ['AAPL', 'SP', 'P', '2026-01-05', 1001, 15000, 'Apple Inc. - Common Stock'],
    ['MSFT', null, 'S (partial)', '2026-03-02', 15001, 50000, 'Microsoft Corporation - Common Stock'],
    ['NVDA', 'JT', 'E', '2026-03-03', 50000001, null, 'NVIDIA Corporation'],
  ]);
  assert.equal(tx[2].assetType, 'OP');
  assert.deepEqual(C.parsePtr('no transactions here'), []);
  assert.equal(C.lagDays('2026-01-05', '2026-03-12'), 66);
});

test('ingest: stores filings once, reads each PTR once, keeps paper filings visible', async () => {
  await D.ready;
  const calls = [], files = { [C.indexUrl(2026)]: makeZip({ '2026FD.txt': INDEX }), [C.ptrUrl(2026, '20012345')]: makePdf(PTR), [C.ptrUrl(2026, '8012346')]: Buffer.from('%PDF-1.4 scanned image only %%EOF') };
  const fetchBuf = async u => { calls.push(u); if (!files[u]) throw new Error('404'); return files[u]; };
  const t = Date.UTC(2026, 2, 20);
  const r = await C.ingest(t, { fetchBuf });
  assert.deepEqual(r, { added: 2, read: 2 });
  const again = await C.ingest(t, { fetchBuf });
  assert.deepEqual(again, { added: 0, read: 0 }, 'the second run reads nothing new');
  assert.equal(calls.filter(u => /ptr-pdfs/.test(u)).length, 2);
  const now = Date.now; Date.now = () => Date.UTC(2026, 2, 25);
  try {
    const all = await C.list({ days: 365 });
    assert.equal(all.rows.length, 3);
    const a = all.rows.find(x => x.symbol === 'AAPL');
    assert.deepEqual([a.member, a.state, a.owner, a.tx, a.amount, a.filed, a.lagDays, a.late], ['Hon. Jane Smith', 'CA12', 'Spouse', 'Purchase', '$1,001 - $15,000', '2026-03-12', 66, true]);
    assert.match(a.url, /ptr-pdfs\/2026\/20012345\.pdf$/);
    assert.deepEqual(all.paper.map(p => p.member), ['Hon. John Doe Jr.'], 'the scanned filing is listed with its link');
    assert.match(all.note, /45 days/);
    assert.deepEqual((await C.list({ days: 365, tx: 'S' })).rows.map(x => x.symbol), ['MSFT']);
    assert.deepEqual((await C.list({ days: 365, symbol: 'nvda' })).rows.map(x => x.tx), ['Exchange']);
    assert.deepEqual((await C.list({ days: 365, member: 'smith', minAmount: 10000 })).rows.map(x => x.symbol), ['MSFT', 'NVDA']);
    await assert.rejects(C.list({ symbol: '<x>' }), /Invalid symbol/);
  } finally { Date.now = now; }
});

test('route: signed in only; bad symbols refused', async () => {
  const s = await serve();
  try {
    assert.equal((await s.client()('/congress')).status, 401);
    const c = s.client(); await c.signup('congress@example.com');
    const r = await c('/congress?days=730');
    assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.rows)); assert.match(r.body.note, /STOCK Act/);
    assert.equal((await c('/congress?symbol=' + encodeURIComponent('<x>'))).status, 400);
  } finally { s.close(); }
});
