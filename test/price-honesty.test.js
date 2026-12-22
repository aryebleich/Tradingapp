// PRICE-02 (docs/research/pricing-ladder-review.md): the plain facts next to the prices, and the
// credit cost shown before an AI action runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { appSource } from './app-source.js';
import { costText, showCost, creditCosts, forget } from '../public/credit-cost.js';

test('homepage (English and Yiddish): software not a broker, how to cancel, small-account note, renewal line on each paid plan', () => {
  const en = fs.readFileSync('public/index.html', 'utf8'), yi = fs.readFileSync('public/yi.html', 'utf8');
  assert.match(en, /Brightolio is software, not a broker\./);
  assert.match(en, /Cancel anytime, without a call or a fee:/);
  assert.match(en, /Manage billing &rarr; Cancel plan/);
  assert.match(en, /Starter and Pro cover what most small accounts need/);
  assert.equal((en.match(/class="renew"/g) || []).length, 1, 'Pro, the one paid plan');
  assert.doesNotMatch(en, /Ultimate|Elite/, 'the hidden plans are not offered');
  assert.doesNotMatch(en, /Unlimited scanners/, 'the real number is shown');
  assert.match(en, /<a href="#cancel">How to cancel<\/a>/);
  assert.match(en, /id="cancel"/);
  assert.equal((yi.match(/class="renew"/g) || []).length, 1);
  assert.match(yi, /נישט קיין ברוקער/);
  assert.doesNotMatch(yi, /Brightolio is software, not a broker/, 'translated');
  // No promised returns or pressure wording slipped in.
  assert.doesNotMatch(en, /limited time|only \d+ left|offer ends|guaranteed returns/i);
});

test('app Plans & billing: the same facts, the renewal price on each priced plan, an example from the Admin prices', () => {
  const app = appSource();
  assert.match(app, /function honestHtml\(plans = \{\}\)/);
  assert.match(app, /Renews at \$\{yearly \? m\(p\.yearly\) \+ ' a year' : m\(p\.monthly\) \+ ' a month'\} until you cancel/);
  assert.match(app, /\$\{honestHtml\(plans\)\}/);
  assert.match(app, /Brightolio is software, not a broker\./);
  assert.match(app, /id="cancelHow"/);
  // The example uses the cheapest priced plan, not a number in the code.
  assert.match(app, /priced\.yearly \/ 5000 \* 100/);
});

test('credit cost text, and showCost reads the costs once', async () => {
  assert.equal(costText(0), '');
  assert.equal(costText(1), 'Costs 1 credit');
  assert.equal(costText(5, 1234), 'Costs 5 credits · you have 1,234');
  forget();
  let calls = 0;
  const api = async path => { calls++; assert.equal(path, '/credits'); return { costs: { filing: 5, agent: 10, ai: 0 }, balance: { total: 40 } }; };
  const el = { isConnected: true, textContent: '', hidden: true };
  assert.equal(await showCost(el, api, 'filing'), 'Costs 5 credits · you have 40');
  assert.equal(el.hidden, false);
  const free = { isConnected: true, textContent: 'x', hidden: false };
  assert.equal(await showCost(free, api, 'ai'), '');
  assert.equal(free.hidden, true, 'a free action shows nothing');
  await creditCosts(api);
  assert.equal(calls, 1);
  forget();
  const down = async () => { throw new Error('offline'); };
  assert.deepEqual(await creditCosts(down), { costs: {}, total: null });
});

test('each credit-spending action shows its cost first; the filing summary no longer runs (and charges) on page load', () => {
  const research = fs.readFileSync('public/pages/riskpages.js', 'utf8');
  assert.match(research, /showCost\(H\.\$\('#fCost', view\), H\.api, 'filing'\)/);
  assert.match(research, /if \(sym0\) lookup\(sym0, '10-K', \{ summarize: false \}\);/);
  assert.match(fs.readFileSync('public/pages/studio.js', 'utf8'), /showCost\(H\.\$\('#svCost', view\), H\.api, 'agent'\)/);
  assert.match(appSource(), /showCost\(el, api, 'optimize'\)/);
});
