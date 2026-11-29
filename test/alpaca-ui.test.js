// ALP-02: Alpaca shown one way on every page: the yellow Alpaca button with its mark, and "Contact Alpaca"
// to Alpaca's own support (Alpaca runs the brokerage accounts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { alpacaButton, contactAlpacaButton, ALPACA_SUPPORT, ALP_MARK } = await import('../public/alpaca-ui.js');

test('Contact Alpaca: the yellow Alpaca button with its mark, to Alpaca support in a new tab', () => {
  const b = contactAlpacaButton();
  assert.match(b, /^<a href="https:\/\/alpaca\.markets\/support" target="_blank" rel="noopener"><button type="button" class="alpbtn"><svg class="alp-mark"/);
  assert.match(b, /<span>Contact Alpaca<\/span><span class="sr-only"> \(opens Alpaca's site in a new tab\)<\/span>/);
  assert.equal(ALPACA_SUPPORT, 'https://alpaca.markets/support');
  assert.doesNotMatch(alpacaButton('Manage', '#/account'), /target=/, 'an in-app link stays in the app');
  const css = fs.readFileSync('public/theme.css', 'utf8');
  assert.match(css, /\.alpbtn \{[^}]*background: #fcd72b !important; color: #111 !important;/, 'black on Alpaca yellow');
});

test('the pages use the one Alpaca module, with no copy of the mark of their own', () => {
  for (const f of ['public/pages/brokers.js', 'public/pages/trading.js']) {
    const s = fs.readFileSync(f, 'utf8');
    assert.match(s, /from '\.\.\/alpaca-ui\.js';/, f);
    assert.match(s, /contactAlpacaButton\(\)/, f);
    assert.ok(!s.includes(ALP_MARK.slice(40, 120)), `${f}: no inline copy of the Alpaca mark`);
  }
});
