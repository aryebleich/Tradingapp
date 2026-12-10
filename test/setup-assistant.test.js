// ONB-01: the language at sign-up and the setup assistant in the AI chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const S = await import('../public/setup-assistant.js');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const LANGS = { en: { name: 'English' }, yi: { name: 'אידיש' } };

test('the checklist is ticked from the account and the guided setup', () => {
  const none = S.setupSteps({});
  assert.deepEqual(none.map(s => s.key), ['lang', 'goal', 'buy', '2fa', 'phone']); assert.ok(none.every(s => !s.done));
  const all = S.setupSteps({ me: { totpEnabled: true, phoneVerified: true }, start: { goal: 'grow', bought: true }, langSaved: true });
  assert.ok(all.every(s => s.done));
  const html = S.setupCardHtml(none, { esc, langs: LANGS, current: 'en' });
  assert.match(html, /5 steps left/); assert.match(html, /<select class="setup-lang"/); assert.match(html, /href="#\/start\?step=3"/); assert.match(html, /practice money/);
  assert.match(S.setupCardHtml(all, { esc, langs: LANGS, current: 'yi' }), /set up 🎉/);
});

test('"help me set up" and similar questions open the checklist; market questions do not', () => {
  for (const q of ['Help me set up my account', 'how do I get started?', 'Where should I begin', "I'm new here", 'onboarding please']) assert.ok(S.SETUP_ASK.test(q), q);
  for (const q of ['What is the price of AAPL?', 'Build a breakout strategy', 'Is NVDA a setup?', 'Which setups worked best?']) assert.equal(S.SETUP_ASK.test(q), false, q);
});

test('the sign-up form has the language picker, the chat shows the checklist without calling the AI', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), studio = fs.readFileSync(new URL('../public/pages/studio.js', import.meta.url), 'utf8');
  const reg = app.slice(app.indexOf('routes.register = async'), app.indexOf("routes['login-phone']"));
  assert.match(reg, /id="regLang"/); assert.match(reg, /setLangHere\(rl\.value\)/);
  assert.match(studio, /if \(!msgs\.length && !startDone\(\)\) msgs\.push\(\{ role: 'assistant', setup: true/);
  assert.match(studio, /SETUP_ASK\.test\(text\)[^\n]*return; \}/);
  assert.match(studio, /msgs\.filter\(m => !m\.setup\)/, 'the checklist is never sent to the AI');
  assert.match(fs.readFileSync(new URL('../test/e2e/run.mjs', import.meta.url), 'utf8'), /#regLang/, 'the e2e sign-up covers the language picker');
});
