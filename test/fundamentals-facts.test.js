// The About card's company figures fall back to the company's own filings (companyfacts) when the
// all-company SEC frames file has no row for it. Checked against the stand-in SEC (test/mock-sec.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startSecMock } from './mock-sec.js';

let sec, F;
before(async () => {
  sec = await startSecMock(); process.env.SEC_DATA_URL = sec.url; process.env.SEC_WWW_URL = sec.url;
  F = await import('../src/market/fundamentals.js');
});
after(() => { sec?.close(); });

test("fundamentalsFromFacts reads revenue and earnings per share from the company's own filings", async () => {
  const fd = await F.fundamentalsFromFacts(789019);
  assert.ok(fd, 'figures found');
  assert.equal(fd.eps, 11.17);
  assert.ok(fd.revenue > 0);
  assert.equal(fd.source, 'company filings');
  const r = F.ratios(fd, 400);
  assert.equal(r.pe, 35.8);
});
