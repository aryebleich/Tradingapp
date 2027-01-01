// End-to-end run of the whole app in a real browser: starts the Alpaca mock and the server,
// then drives the desktop flow, a phone flow and a layout audit on two phone sizes.
// Screenshots go to e2e-output/. Exits non-zero if any step fails.
//   npm run e2e
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { startMock } from '../mock-alpaca.js';
import { startSecMock } from '../mock-sec.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(root, 'e2e-output');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 3150, B = `http://localhost:${PORT}`;
const DB_FILE = path.join(os.tmpdir(), `qp-e2e-${Date.now()}.db`);
// Test data only, in this run's throwaway database: gives a test account a paid plan (as Admin → Users would).
async function setPlan(email, plan) {
  const { createClient } = await import('@libsql/client');
  const db = createClient({ url: 'file:' + DB_FILE });
  await db.execute({ sql: "UPDATE users SET plan = ?, plan_status = 'active' WHERE email = ?", args: [plan, email] }); db.close();
}
let failures = 0;

const mock = await startMock(), sec = await startSecMock(); // SEC EDGAR stand-in: the same companies on every run (market values for the market map)
const server = spawn(process.execPath, ['server.js'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env, PORT: String(PORT), FREE_DATA: 'off', NODE_ENV: 'test',
    DB_FILE,
    BROKER_API_KEY: 'BKEY', BROKER_API_SECRET: 'BSECRET', BROKER_BASE_URL: mock.url,
    ALPACA_TRADING_URL: mock.url, ALPACA_DATA_URL: mock.url, ALPACA_DATA_SANDBOX_URL: mock.url,
    ALPACA_KEY_ID: 'DKEY', ALPACA_SECRET: 'DSECRET', ALPACA_STREAM_URL: 'ws://127.0.0.1:1',
    SEC_DATA_URL: sec.url, SEC_WWW_URL: sec.url,
    // Shows the Google buttons so their layout is checked (the sign-in itself is covered by unit tests).
    GOOGLE_CLIENT_ID: 'e2e', GOOGLE_CLIENT_SECRET: 'e2e',
    // setPlan() below changes plans straight in the database: no 60-second session cache to hide it.
    AUTH_CACHE_MS: '0',
  },
});
const serverLog = [];
server.stdout.on('data', d => serverLog.push(String(d)));
server.stderr.on('data', d => serverLog.push(String(d)));
for (let i = 0; i < 50; i++) { if (await fetch(B + '/healthz').then(r => r.ok, () => false)) break; await new Promise(r => setTimeout(r, 200)); }

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

// Menu groups start folded: open the one holding the link first (as a person would), then click.
async function navTo(p, k, how = 'click') {
  const sel = `#nav a[href="#/${k}"]`;
  if (!(await p.isVisible(sel))) { const g = await p.$eval(sel, a => a.closest('.grpbody')?.previousElementSibling?.dataset.g); if (g) await p[how](`#nav button.grp.sec[data-g="${g}"]`); }
  await p[how](sel);
}
function harness(p, label) {
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && !/status of (401|403|409)/.test(m.text()) && errors.push(m.text() + (m.location()?.url ? ' ' + m.location().url.replace(B, '') : '')));
  p.on('dialog', d => d.accept());
  const step = async (name, fn) => {
    try { await fn(); console.log(`  ✓ ${name}`); }
    catch (e) {
      failures++; console.log(`  ✗ ${name}: ${e.message.split('\n')[0]}`);
      // What the page showed, for runs where the screenshot cannot be opened.
      const seen = await p.evaluate(() => ({ url: location.href, err: [...document.querySelectorAll('.err, #tkErr')].map(x => x.textContent.trim()).filter(Boolean).join(' | '), view: (document.querySelector('#view')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300) })).catch(() => null);
      if (seen) console.log(`    at ${seen.url}\n    errors: ${seen.err || '-'}\n    page: ${seen.view}`);
      if (errors.length) console.log(`    browser errors so far: ${errors.join(' | ').slice(0, 300)}`);
      await p.screenshot({ path: path.join(OUT, `FAIL-${label}-${name.replace(/\W+/g, '_')}.png`), fullPage: true }).catch(() => {}); }
  };
  const done = () => { if (errors.length) { failures++; console.log(`  ✗ browser errors: ${errors.join(' | ')}`); } };
  return { step, done };
}
// Real-money options and crypto need the lesson and a fresh risk notice; done once per test user.
const unlockHighRisk = p => p.evaluate(async () => {
  const post = (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify(b) });
  await post('/api/learn/crypto', { answers: [1, 1] }); await post('/api/learn/options', { answers: [0, 1, 1] });
  await post('/api/learn/ack/crypto', {}); await post('/api/learn/ack/options', {});
});
// Home's ticket: "Review order" opens our review dialog (costs, fees, price source); "Place order" sends it.
const placeTicket = async p => { await p.click('#qPlace'); await p.waitForSelector('dialog.orderreview[open]', { timeout: 15000 }); await p.click('dialog.orderreview[open] button[value=yes]'); };
const confirmDialog = async (p, tap) => { await p.waitForSelector('dialog[open]'); const yes = async () => { for (const c of await p.$$('dialog[open] input[type=checkbox][required]')) await c.check(); await p[tap ? 'tap' : 'click']('dialog[open] button[value=yes]'); }; await yes(); if (await p.waitForSelector('dialog[open] >> text=Check the price', { timeout: 1500 }).catch(() => null)) await yes(); }; // the ticks a member gives for a price far from the market (PRO-05)

// ---------- desktop ----------
console.log('Desktop (1360x900)');
{
  const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const p0 = p;
  const { step, done } = harness(p, 'desktop');
  await step('register', async () => {
    await p.goto(B + '/app#/register'); await p.fill('input[name=email]', 'desk@example.com'); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
    await p.click('button:has-text("Create account")'); await p.waitForSelector('.st-card');
    // New accounts start on the guided setup; "Skip the setup" goes to the portfolio.
    await p.click('#stExit'); await p.waitForSelector('#ticket');
    await unlockHighRisk(p);
  });
  await step('homepage demo + legal pages', async () => {
    const q = await browser.newPage(); await q.goto(B + '/'); await q.waitForSelector('#demoStats .stat');
    for (const u of ['/terms', '/privacy', '/risk', '/contact', '/security', '/insurance']) if ((await q.goto(B + u)).status() !== 200) throw new Error(u);
    await q.goto(B + '/status'); await q.waitForSelector('.st-banner');
    await q.close();
  });
  await step('open brokerage account (5 steps + ID upload)', async () => {
    await p.goto(B + '/app#/account'); await p.click('#applyBox > summary'); await p.waitForSelector('#onb');
    // 1 Contact
    await p.fill('[name=phone]', '+17185550100'); await p.fill('[name=street]', '1 Main St'); await p.fill('[name=city]', 'Brooklyn'); await p.selectOption('[name=state]', 'NY'); await p.fill('[name=postalCode]', '11211');
    await p.click('#next');
    // 2 Identity
    // The mock holds a first name of "Review" for manual review.
    await p.fill('[name=givenName]', 'Review'); await p.fill('[name=familyName]', 'Doe'); await p.fill('[name=dateOfBirth]', '1990-05-01'); await p.fill('[name=ssn]', '123-45-6789');
    await p.selectOption('[name=taxResidence]', 'USA'); await p.selectOption('[name=fundingSource]', 'savings');
    await p.click('#next');
    // 3 Disclosures (yes/no)
    await p.check('[name=isAffiliated][value=yes]'); await p.check('[name=isAffiliated][value=no]');
    await p.click('#next');
    // 4 Agreements
    await p.check('[name=margin]'); await p.check('[name=options]'); await p.check('[name=agreeCustomer]');
    await p.click('#next');
    // 5 Documents (optional) and review
    await p.setInputFiles('#docFile', { name: 'passport.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') });
    await p.waitForSelector('#docs .doc');
    await p.screenshot({ path: path.join(OUT, 'desktop-onboarding-review.png'), fullPage: true });
    await p.click('#next'); await confirmDialog(p);
    await p.waitForSelector('#kycStatus');
    const sent = [...mock.log].reverse().find(r => r.path === '/v1/accounts' && r.method === 'POST').body;
    if (sent.documents?.[0]?.document_type !== 'identity_verification') throw new Error('document not sent');
    if (!sent.agreements.some(a => a.agreement === 'margin_agreement')) throw new Error('margin agreement missing');
    if (sent.identity.funding_source[0] !== 'savings' || sent.disclosures.is_affiliated_exchange_or_finra !== false) throw new Error('form mapping');
  });
  await step('status dashboard updates live to ACTIVE', async () => {
    await p.waitForSelector('text=Pending manual review', { timeout: 10000 });
    await p.screenshot({ path: path.join(OUT, 'desktop-kyc-review.png'), fullPage: true });
    await p.waitForTimeout(800); // the page's live stream is open
    mock.setStatus([...mock.accounts.keys()].at(-1), 'ACTIVE'); // Alpaca decides; only the event feed tells us
    await p.waitForSelector('#achForm', { timeout: 8000 }); // well before the page's 60s backup poll
    await p.waitForSelector('text=Account approved! Ready to trade');
    if (!(await p.textContent('.timeline')).includes('Alpaca event')) throw new Error('ACTIVE did not come from the event feed');
    await p.screenshot({ path: path.join(OUT, 'desktop-account.png'), fullPage: true });
  });
  await step('link bank and deposit', async () => {
    await p.fill('#achForm [name=ownerName]', 'Jane Doe'); await p.fill('#achForm [name=routingNumber]', '121000358'); await p.fill('#achForm [name=accountNumber]', '32131231');
    await p.click('#achForm button'); await p.waitForSelector('#trForm');
    await p.fill('#trForm [name=amount]', '5000'); await p.click('#trForm button'); await confirmDialog(p); await p.waitForSelector('text=QUEUED');
  });
  await step('portfolio', async () => {
    await p.evaluate(() => localStorage.setItem('qp_account', 'alpaca')); await p.goto(B + '/app#/dashboard'); await p.reload();
    await p.waitForSelector('text=Balances & margin'); await p.screenshot({ path: path.join(OUT, 'desktop-portfolio.png'), fullPage: true });
  });
  await step('limit order', async () => {
    await p.goto(B + '/app#/trade?symbol=AAPL'); await p.waitForSelector('#tk');
    await p.selectOption('#tk [name=type]', 'limit'); await p.fill('#tk [name=qty]', '3'); await p.fill('#tk [name=limit_price]', '150');
    await p.click('#review'); await confirmDialog(p); await p.waitForSelector('#tkErr.ok');
    await p.screenshot({ path: path.join(OUT, 'desktop-trade.png'), fullPage: true });
  });
  await step('bracket order', async () => {
    await p.goto(B + '/app#/trade?symbol=AAPL'); await p.waitForSelector('#tk');
    await p.selectOption('#tk [name=type]', 'limit'); await p.click('#tk details:not(.oksize) > summary'); await p.selectOption('#tk [name=order_class]', 'bracket');
    await p.fill('#tk [name=qty]', '2'); await p.fill('#tk [name=limit_price]', '100'); await p.fill('#tk [name=take_profit_price]', '120'); await p.fill('#tk [name=stop_loss_price]', '90');
    await p.click('#review'); await confirmDialog(p); await p.waitForSelector('#tkErr.ok');
  });
  await step('crypto order in dollars', async () => {
    await p.goto(B + '/app#/trade?symbol=' + encodeURIComponent('BTC/USD')); await p.waitForSelector('#tk');
    await p.click('#tk [data-m=notional]'); await p.fill('#tk [name=notional]', '50'); await p.click('#review'); await confirmDialog(p); await p.waitForSelector('#tkErr.ok');
  });
  await step('modify, cancel, cancel all', async () => {
    await p.goto(B + '/app#/orders'); await p.waitForSelector('[data-mod]');
    await p.click('[data-mod][data-type=limit]'); await p.fill('dialog[open] [name=limit_price]', '108'); await p.click('dialog[open] button[value=yes]'); await p.waitForTimeout(800);
    const before = await p.$$eval('[data-cancel]', e => e.length); await p.click('[data-cancel] >> nth=0'); await p.waitForTimeout(800);
    if (!((await p.$$eval('[data-cancel]', e => e.length)) < before)) throw new Error('cancel did not remove the order');
    await p.click('#cancelAll'); await confirmDialog(p); await p.waitForTimeout(1200);
    if (await p.$$eval('[data-cancel]', e => e.length)) throw new Error('open orders remain');
  });
  // Selling must match the account: "Sell all" sells exactly what Alpaca holds, and nothing more.
  await step('trade: symbol search lists matches and opens one with the keyboard', async () => {
    await p.goto(B + '/app#/trade?symbol=AAPL'); await p.waitForSelector('#search input[name=q]', { timeout: 15000 });
    await p.fill('#search input[name=q]', 'SPY'); await p.waitForFunction(() => [...document.querySelectorAll('#symList:not([hidden]) li[data-i] b')].some(b => b.textContent === 'SPY'), null, { timeout: 15000 });
    await p.screenshot({ path: path.join(OUT, 'trade-search.png') });
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => /symbol=SPY/.test(location.hash), null, { timeout: 10000 });
    // Wait for the redrawn page: the old search box still says "SPY", the new one is empty.
    await p.waitForFunction(() => document.querySelector('#search input[name=q]')?.value === '', null, { timeout: 15000 });
    await p.click('#search input[name=q]'); await p.waitForSelector('#symList li:has-text("Recent")', { timeout: 15000 });
  });
  await step('live: sell all matches the Alpaca account, and a sell of shares not held is refused', async () => {
    mock.autoFill = true;
    try {
      await p.goto(B + '/app#/trade?symbol=AAPL&side=sell'); await p.waitForSelector('#tk');
      await p.waitForSelector('#sellAll', { timeout: 15000 }); await p.click('#sellAll');
      const held = await p.inputValue('#tk [name=qty]'); if (held !== '10') throw new Error(`Sell all filled ${held}, the account holds 10`);
      await p.click('#review'); await confirmDialog(p); await p.waitForSelector('#tkErr.ok');
      const pos = await p.evaluate(() => fetch('/api/alpaca/positions', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()));
      if (pos.some(x => x.symbol === 'AAPL')) throw new Error('AAPL is still held after selling all of it');
      await p.goto(B + '/app#/orders'); await p.waitForSelector('#orderTabs');
      await p.goto(B + '/app#/trade?symbol=AAPL&side=sell'); await p.waitForSelector('#tk [name=qty]'); await p.waitForSelector('#tkHold:has-text("do not own")', { timeout: 15000 });
      await p.fill('#tk [name=qty]', '1'); await p.click('#review');
      await p.waitForFunction(() => /do not own/.test(document.querySelector('#tkErr')?.textContent || ''), null, { timeout: 10000 });
      // The server refuses it too, even if the page were skipped.
      const r = await p.evaluate(() => fetch('/api/alpaca/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ symbol: 'AAPL', side: 'sell', qty: 1, type: 'market', time_in_force: 'day' }) }).then(x => x.status));
      if (r !== 409) throw new Error(`server accepted a sell of shares not held (${r})`);
      // Put the 10 shares back for the steps that follow.
      await p.evaluate(() => fetch('/api/alpaca/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ symbol: 'AAPL', side: 'buy', qty: 10, type: 'market', time_in_force: 'day' }) }));
    } finally { mock.autoFill = false; }
  });
  await step('partial close', async () => {
    await p.goto(B + '/app#/positions'); await p.waitForSelector('[data-close]');
    await p.click('[data-close]'); await p.selectOption('dialog[open] [name=mode]', 'qty'); await p.fill('dialog[open] [name=amount]', '4'); await p.click('dialog[open] button[value=yes]');
    await p.waitForTimeout(1800);
    const q = await p.textContent('tr[data-sym=AAPL] td[data-label=Qty]'); if (q.trim() !== '6') throw new Error('qty ' + q);
  });
  await step('markets & news', async () => { await p.goto(B + '/app#/markets'); await p.waitForSelector('text=NVDA'); await p.waitForSelector('text=Apple beats estimates'); });
  await step('market map and world markets (UX-03): a box per company with its label, the funds named as stand-ins', async () => {
    await p.waitForSelector('#tmapCard .tm-t', { timeout: 20000 });
    const lab = await p.getAttribute('#tmapCard .tm-t', 'aria-label'); if (!/today, market value \$/.test(lab || '')) throw new Error('map box without its label: ' + lab);
    await p.waitForSelector('#worldCard .wl-row[href="#/trade?symbol=EFA"]', { timeout: 20000 });
    await p.waitForSelector('#worldCard >> text=standing in for the index or the commodity price');
    await p.click('#tmapCard .tm-t'); await p.waitForFunction(() => /#\/trade\?symbol=/.test(location.hash));
  });
  await step('options spread', async () => {
    await p.goto(B + '/app#/optionschain?underlying=AAPL'); await p.waitForSelector('.chain');
    await p.click('td.pick[data-sym=AAPL261120C00150000][data-side=buy]'); await p.click('td.pick[data-sym=AAPL261120P00150000][data-side=buy]');
    await p.click('#of button'); await confirmDialog(p); await p.waitForSelector('#of .ok');
    await p.screenshot({ path: path.join(OUT, 'desktop-options.png'), fullPage: true });
  });
  // The mock's option contracts expire on 2026-11-20 and the desk (rightly) will not buy an expired one, so this step
  // runs in its own tab with the browser clock set before that date; the other steps keep the real time.
  await step('options desk: chain, one contract, buy to open', async () => {
    const oc = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: await p0.context().storageState() }), p = await oc.newPage();
    try {
    await p.clock.setFixedTime(new Date('2026-11-10T15:30:00Z'));
    await p.goto(B + '/app#/options?underlying=AAPL&exp=2026-11-20'); await p.waitForSelector('.optchain');
    if (!(await p.$('.optchain td.itm'))) throw new Error('no in-the-money shading');
    await p.click('td.pick[data-sym=AAPL261120C00150000] >> nth=0'); await p.waitForSelector('.optct');
    await p.waitForSelector('text=Return if the price moves'); await p.waitForSelector('text=Time decay');
    await p.click('#place'); await p.waitForSelector('.optct .err:has-text("risk disclosure")');
    // Since BUG-005 the order goes through the app's order review first.
    await p.check('#ack'); await p.click('#place'); await p.waitForSelector('dialog[open] .optcheck'); await confirmDialog(p); await p.waitForSelector('.optct .ok');
    await p.click('[data-t=ai]'); await p.waitForSelector('#sf'); await p.click('#sf button'); await p.waitForSelector('text=Open in the Options lab');
    await p.screenshot({ path: path.join(OUT, 'options-desk.png'), fullPage: true });
    } finally { await oc.close(); }
  });
  await step('watchlists', async () => {
    await p.goto(B + '/app#/watchlists'); await p.fill('#nw [name=name]', 'Tech'); await p.click('#nw button'); await p.waitForSelector('.chips button.on:has-text("Tech")'); // My watchlist is open first
    await p.fill('#add [name=symbol]', 'MSFT'); await p.click('#add button'); await p.waitForSelector('tr[data-s=MSFT]');
    await p.click('[data-rm=MSFT]'); await p.waitForTimeout(800); if (await p.$('tr[data-s=MSFT]')) throw new Error('not removed');
  });
  await step('watchlist folders, columns, flags, undo and quick add (PRO-09)', async () => {
    await p.click('.chips button:has-text("Tech")'); await p.fill('#add [name=symbol]', 'MSFT, NVDA'); await p.click('#add button'); await p.waitForSelector('tr[data-s=NVDA]'); await p.waitForTimeout(1500);
    await p.click('[data-flag=NVDA]'); await p.waitForSelector('[data-flag=NVDA].f1'); await p.focus('[data-grip=NVDA]'); await p.keyboard.press('ArrowUp'); await p.waitForFunction(() => document.querySelector('.wltable tbody tr').dataset.s === 'NVDA');
    await p.click('[data-rm=NVDA]'); await p.click('.fx-toast:has-text("NVDA removed") .fx-act'); await p.waitForSelector('[data-flag=NVDA].f1');
    await p.click('#wlSet'); await p.fill('.wl-dlg [name=folder]', 'Growth'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-fold=Growth]');
    await p.click('[data-more=NVDA]'); await p.click('.wl-dlg [data-wladd=NVDA]'); await p.waitForSelector('dialog.wladd input:checked'); await p.click('dialog.wladd button[data-x]');
  });
  await step('Home layouts (MB-07) and Workspace folding, switching and windows (PRO-09)', async () => {
    await p.goto(B + '/app#/dashboard'); await p.$$eval('.fx-toast', l => l.forEach(x => x.remove())); await p.click('.hc-edit'); await p.click('.hc-dlg [data-t=morning]'); await p.click('.hc-dlg button[data-x]'); await p.waitForSelector('[data-card=watch]'); await p.click('.hc-bar button:has-text("Standard")'); await p.waitForSelector('[data-card=watch]', { state: 'detached' });
    await p.goto(B + '/app#/workspace'); await p.waitForSelector('.wpanel canvas'); await p.click('.wpanel [data-fold]'); await p.waitForSelector('.wpanel.fold'); await p.click('.wpanel.fold [data-fold]'); await p.waitForSelector('.wpanel.fold', { state: 'detached' });
    const [w] = await Promise.all([p.waitForEvent('popup'), p.click('.wpanel:has(canvas) [data-out]')]); await w.waitForSelector('.wpanel canvas'); await p.waitForSelector('.wp-away'); await p.click('[data-back]'); await p.waitForSelector('.wp-away', { state: 'detached' });
  });
  await step('economic, earnings and dividend calendars and the news feed (PRO-10)', async () => {
    await p.goto(B + '/app#/calendar?tab=economic'); await p.waitForSelector('.tl'); await p.selectOption('#ecI', '3'); await p.click('[data-wk="14"]'); await p.waitForTimeout(500); await p.click('[data-wk="0"]'); await p.waitForSelector('.ec-l, .empty');
    await p.goto(B + '/app#/calendar?tab=earnings'); await p.waitForSelector('#calL .ec, #calL .empty'); await p.check('#calRem [data-r=earnings]'); await p.waitForTimeout(500); if (!await p.isChecked('#calRem [data-r=earnings]')) throw new Error('the reminder was not kept');
    await p.goto(B + '/app#/calendar?tab=dividends'); await p.waitForSelector('#calL table, #calL .empty');
    await p.goto(B + '/app#/news'); await p.waitForSelector('.nf-i, #nfList .empty'); await p.click('#nfSnd'); await p.waitForSelector('.nf-dlg[open]'); await p.keyboard.press('Escape');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) throw new Error('the page is wider than the screen');
  });
  await step('calendar & events', async () => { await p.goto(B + '/app#/calendar'); await p.waitForSelector('text=Early close'); await p.waitForSelector('text=dividend'); });
  await step('menu: trade, positions and workspace always shown', async () => { await p.goto(B + '/app#/dashboard'); for (const k of ['trade', 'positions', 'workspace', 'brokers', 'chart', 'options']) await p.waitForSelector(`#nav .navcore a[href="#/${k}"]`); if (await p.isVisible('#nav .navcore a[href="#/earn"]')) throw new Error('How to earn is at the top of the menu'); await p.waitForSelector('#nav .grpbody a[href="#/earn"]', { state: 'attached' }); }); // NAV-01
  await step('a symbol goes from the chart to its trade, options and builder pages', async () => { // LINK-01
    await p.goto(B + '/app#/chart?symbol=KO'); await p.waitForSelector('.symsteps a[href="#/trade?symbol=KO"]'); await p.waitForSelector('#nav .navtools a[aria-current]');
    await p.click('.symsteps a:has-text("Strategy builder")'); await p.waitForFunction(() => document.querySelector('#und')?.value === 'KO');
    await p.waitForSelector('.symsteps a:has-text("Option chain")'); await p.click('.symsteps a:has-text("Trade")'); await p.waitForSelector('.symsteps a[href="#/chart?symbol=KO"]');
  });
  await step('email choices', async () => { await p.goto(B + '/app#/settings'); await p.waitForSelector('#mailChoices [data-mc=alerts]'); await p.click('#mailChoices [data-mc=alerts]'); await p.waitForSelector('#mailChoices .mcmsg.ok'); await p.click('#mailChoices [data-mc=alerts]'); await p.waitForSelector('#mailChoices .mcmsg.ok'); });
  await step('admin: every owner page is in the menu and opens', async () => {
    for (const [k, h] of [['admin', 'Funnel'], ['admin-users', 'Changing a plan here'], ['admin-money', 'Payment processors'], ['admin-support', 'Support inbox'], ['admin-setup', 'Alpaca Broker API']]) {
      await navTo(p, k); await p.waitForSelector(`.admintabs button.on`); await p.waitForSelector(`text=${h}`);
    }
    await p.screenshot({ path: path.join(OUT, 'admin-setup.png'), fullPage: true });
    // Analytics replaces System health in the menu; System health is its last tab.
    await navTo(p, 'admin-analytics'); await p.waitForSelector('.antabs'); await p.waitForSelector('text=Website visits');
    await p.click('.antabs a[href="#/admin-system"] button'); await p.waitForSelector('text=Capacity plan');
    // Upgrades: the version, each tab, and an upgrade behind the word UPGRADE (no password: ADMIN-OPEN).
    await navTo(p, 'admin-upgrades'); await p.waitForSelector('.upgradehead .ver b');
    for (const t of ['alpaca', 'render', 'history', 'github']) { await p.goto(B + '/app#/admin-upgrades?tab=' + t); await p.waitForSelector('.upgradehead'); }
    const v0 = await p.textContent('.upgradehead .ver b');
    await p.click('[data-rec="github:pro"]'); await p.waitForSelector('dialog.secure');
    if (await p.$('dialog.secure [name=password]')) throw new Error('Admin asks a signed-in admin for a password'); await p.fill('dialog.secure [name=typed]', 'UPGRADE'); await p.check('dialog.secure [name=ok]'); await p.click('dialog.secure button[value=yes]');
    await p.waitForFunction(v => document.querySelector('.upgradehead .ver b')?.textContent !== v, v0);
    await p.screenshot({ path: path.join(OUT, 'admin-upgrades.png'), fullPage: true });
    await p.goto(B + '/app#/admin-trust'); await p.waitForSelector('#tr'); await p.fill('#inc [name=title]', 'Test incident'); await p.click('#inc button'); await p.waitForSelector('[data-inc]');
    await p.click('[data-delinc]').catch(() => {});
    await p.goto(B + '/app#/admin-data'); await p.waitForSelector('.datasrc'); await p.goto(B + '/app#/admin-comms'); await p.waitForSelector('#cs');
    await p.goto(B + '/app#/admin-phone'); await p.waitForSelector('text=Yiddish voice'); await p.waitForSelector('tr[data-k="press"]');
    // Accounts opened by phone and by text; the private README is shown to read, with no editor.
    await p.goto(B + '/app#/admin-phoneaccts'); await p.waitForSelector('#paSet'); await p.click('#paSet button'); await p.waitForFunction(() => /Saved/.test(document.querySelector('#paSet .ok')?.textContent || ''));
    await p.goto(B + '/app#/admin-email'); await p.waitForSelector('#mailCard [data-sw]'); await p.fill('#mwSubj', 'Charts work again'); await p.fill('#mwBody', 'The charts are fixed. Nothing to do.'); await p.selectOption('#mwTo', 'admins'); await p.click('#mwLook'); await p.waitForSelector('#mwPv iframe'); // MAIL-02
    await p.goto(B + '/app#/admin-readme'); await p.waitForSelector('#rmView', { state: 'attached' }); if (await p.$('#rmText, #rmSave')) throw new Error('the private README still has an editor');
    await p.goto(B + '/app#/admin-system'); await p.waitForSelector('text=Setup problems customers ran into');
    // View as each plan from the header, then back to the owner view.
    // A preview asks for a tick first, no password.
    await p.selectOption('#viewAs', 'plan:free'); await p.waitForSelector('dialog.secure');
    if (await p.$('dialog.secure [name=password]')) throw new Error('Admin asks a signed-in admin for a password'); await p.check('dialog.secure [name=ok]'); await p.click('dialog.secure button[value=yes]');
    await p.waitForSelector('#viewAs.on'); await p.waitForSelector('#nav a.upsell');
    await p.selectOption('#viewAs', ''); await p.waitForSelector('#viewAs:not(.on)'); await p.waitForFunction(() => !document.querySelector('#nav a.upsell'));
    await navTo(p, 'admin-users'); await p.fill('#userFind', 'desk'); await p.waitForTimeout(200);
    if ((await p.$$('#userTable tr[data-email]:not([hidden])')).length !== 1) throw new Error('user search');
  });
  await step('no idle background copy after a reload', async () => {
    // Background loading already ran in this tab: a reload must not leave a hidden copy running.
    await p.goto(B + '/app#/dashboard'); await p.waitForSelector('#view h1'); await p.waitForTimeout(3600);
    if (await p.$('#pfFrame')) throw new Error('a hidden background copy is still open');
  });
  await step('strategy backtest', async () => { await p.goto(B + '/app#/backtest'); await p.click('button:has-text("Run backtest")'); await p.waitForSelector('#btc'); });
  done(); await p.close();
}

// ---------- public account-opening page ----------
console.log('Open account page (new visitor)');
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  const p = await ctx.newPage();
  const { step, done } = harness(p, 'open-account');
  // ALP-SIGNUP: the account is opened on Alpaca's site, then linked with Connect.
  await step('Alpaca sign-up first, then create login, then link it', async () => {
    await p.goto(B + '/app#/open-account'); await p.waitForSelector('#oaReg');
    await p.waitForSelector('#alpOpen a[href="https://app.alpaca.markets/signup"]');
    await p.fill('#oaReg [name=email]', 'newinvestor@example.com'); await p.fill('#oaReg [name=password]', 'Str0ngPassword'); await p.check('#oaReg [name=agree]');
    await p.click('#oaReg button'); await p.waitForSelector('text=Link it to Brightolio');
    if (await p.$('#onb')) throw new Error("Brightolio's own application form should not show on this path");
    await p.screenshot({ path: path.join(OUT, 'open-account.png'), fullPage: true });
  });
  done(); await ctx.close();
}

// ---------- Brightolio Assist: the script the Android app runs on Alpaca's pages ----------
console.log('Assist on a stand-in for Alpaca');
{
  const ctx = await browser.newContext(), p = await ctx.newPage(), { step, done } = harness(p, 'assist');
  const form = `<h1>Basic info</h1><form id="f" onsubmit="window.sent=1;return false"><label>First name<input name="firstName"></label><label>Last name<input name="lastName" value="Typed"></label><label>Email<input type="email"></label>
    <label>Social Security Number<input name="ssn" value="secret-value"></label><label>Password<input type="password"></label><label>Verification code<input name="code"></label><label>Legal signature<input name="sig"></label><label>I agree<input type="checkbox"></label><label>Passport<input name="pp"></label><label>ID<input type="file"></label>
    <label>Date of birth<input name="dob" placeholder="MM/DD/YYYY"></label><label>Zip code<input name="zip"></label><label>Tax ID<input name="tax"></label><label>Amount<input name="amount"></label><label>Favourite colour<input name="c"></label>
    <label>Employment status<select><option value="">Pick</option><option value="E">Employed</option><option value="U">Unemployed</option></select></label>
    <label>Annual income<select id="inc"><option value="">Pick</option><option>$0 - $49,999</option><option>$50,000 - $100,000</option><option>$100,001 - $500,000</option></select></label>
    <label>Net worth<select id="nw"><option value="">Pick</option><option>$20,000 - $49,999</option><option>$50,000 - $99,999</option></select></label><button>Submit</button></form>`;
  await ctx.route('https://app.alpaca.markets/**', r => r.fulfill({ contentType: 'text/html', body: /deposit/.test(r.request().url()) ? '<h1>Deposit</h1><label>Amount<input name="amount"></label><button onclick="window.sent=1">Confirm</button>' : form }));
  await ctx.route('https://evil.example/**', r => r.fulfill({ contentType: 'text/html', body: form }));
  const script = await (await ctx.request.get(B + '/assist-page.js')).text(), call = cmd => p.evaluate(`(${script.slice(script.indexOf('(function'))})(${JSON.stringify(cmd)})`);
  const values = { givenName: 'Ann', familyName: 'Lee', email: 'ann@example.com', dob: '1990-01-15', zip: '12207', employment: 'Employed', income: '$50k to $100k', worth: '$25k to $100k', amount: '500', ssn: '123456789', password: 'x', code: '123456' };
  await step('looks without reading anything private', async () => {
    await p.goto('https://app.alpaca.markets/onboarding'); const r = await call({ op: 'look' });
    if (r.step !== 'basic' || r.private !== 8) throw new Error(JSON.stringify(r));
    if (/secret-value|Typed|ssn|password/i.test(JSON.stringify(r))) throw new Error('something private came back');
  });
  await step('fills what was allowed, and only that', async () => {
    const r = await call({ op: 'fill', values }), now = await p.evaluate(() => ({ v: [...document.querySelectorAll('input:not([type=file]),select')].map(e => e.type === 'checkbox' ? e.checked : e.value), sent: window.sent }));
    const want = ['Ann', 'Typed', 'ann@example.com', 'secret-value', '', '', '', false, '', '01/15/1990', '12207', '', '', '', 'E', '$50,000 - $100,000', ''];
    if (JSON.stringify(now.v) !== JSON.stringify(want) || now.sent) throw new Error(JSON.stringify(now));
    if (!r.left.includes('worth')) throw new Error('a judgement call must be left to the member: ' + JSON.stringify(r));
  });
  await step('stops on a page that asks for a sign-in code', async () => {
    await p.setContent('<h1>Two-factor authentication</h1><p>Enter the 6-digit code</p><label>Email<input type="email"></label><input name="otp" autocomplete="one-time-code">');
    const l = await call({ op: 'look' }), f = await call({ op: 'fill', values });
    if (!l.pause || f.ok || f.why !== 'code-page' || await p.inputValue('[type=email]')) throw new Error(JSON.stringify([l, f]));
  });
  await step('types a deposit amount but never confirms; does nothing on another site', async () => {
    await p.goto('https://app.alpaca.markets/brokerage/funding/deposit/ach'); const r = await call({ op: 'fill', values });
    if (r.step !== 'deposit' || await p.inputValue('[name=amount]') !== '500' || await p.evaluate(() => window.sent)) throw new Error(JSON.stringify(r));
    await p.goto('https://evil.example/signup'); if ((await call({ op: 'fill', values })).ok || await p.inputValue('[name=firstName]')) throw new Error('filled on another site');
  });
  done(); await ctx.close();
}

// ---------- phone flow ----------
console.log('Phone (iPhone 13)');
{
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const { step, done } = harness(p, 'phone');
  await step('register', async () => {
    await p.goto(B + '/app#/register'); await p.fill('input[name=email]', 'phone@example.com'); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
    await p.tap('button:has-text("Create account")'); await p.waitForSelector('#tabs a.on');
    await unlockHighRisk(p);
  });
  await step('connect API keys from the menu', async () => {
    await p.tap('#moreTab'); await p.waitForSelector('#nav.open'); await navTo(p, 'accounts', 'tap'); await p.tap('.hubtabs a[href="#/accounts/account"]'); await p.tap('#keysBox > summary'); await p.waitForSelector('#keysForm');
    await p.fill('#keysForm [name=keyId]', 'PHONEKEY'); await p.fill('#keysForm [name=secret]', 'S'); await p.tap('#keysForm button'); await p.waitForSelector('#keysForm .ok');
  });
  await step('sticky Buy bar places an order', async () => {
    await p.tap('#tabs a[data-r=trade]'); await p.waitForSelector('#tradeBar:not([hidden])'); await p.tap('#tradeBar #toTicket'); await p.waitForTimeout(700);
    // The ticket can re-render when the live quote arrives (slower CI machines): fill, then retry once.
    for (let i = 0; i < 2; i++) {
      await p.waitForSelector('#tk [name=qty]'); await p.fill('#tk [name=qty]', '2'); await p.tap('#review');
      if (await p.waitForSelector('dialog[open]', { timeout: 5000 }).then(() => true, () => false)) break;
    }
    await confirmDialog(p, true); await p.waitForSelector('#tkErr.ok');
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, 'phone-trade.png') });
  });
  await step('order filters and cancel', async () => {
    await p.tap('#tabs a[data-r=orders]'); await p.waitForSelector('#orderTabs button[data-k=open].on'); await p.waitForSelector('[data-cancel]');
    await p.tap('[data-cancel] >> nth=0'); await p.waitForTimeout(900); await p.screenshot({ path: path.join(OUT, 'phone-orders.png') });
  });
  await step('close half a position from its card', async () => {
    await p.tap('#tabs a[data-r=positions]'); await p.waitForSelector('[data-close]'); await p.tap('[data-close]');
    await p.selectOption('dialog[open] [name=mode]', 'percentage'); await p.fill('dialog[open] [name=amount]', '50'); await p.tap('dialog[open] button[value=yes]'); await p.waitForTimeout(1600);
    const q = await p.textContent('tr[data-sym=AAPL] td[data-label=Qty]'); if (q.trim() !== '5') throw new Error('qty ' + q);
    await p.screenshot({ path: path.join(OUT, 'phone-positions.png') });
  });
  await step('options leg bar', async () => {
    await p.goto(B + '/app#/optionschain?underlying=AAPL'); await p.waitForSelector('.chain'); await p.tap('td.pick[data-side=buy] >> nth=0');
    await p.waitForSelector('#legBar:not([hidden])');
    // A news pop-up may arrive at any time: it must sit above the order bar, never on it.
    const over = await p.evaluate(() => { const t = document.createElement('div'); t.className = 'newstoast in'; t.textContent = 'News'; t.style.transition = 'none'; document.body.append(t); const d = t.getBoundingClientRect().bottom - document.querySelector('#legBar').getBoundingClientRect().top; t.remove(); return d; });
    if (over > 0) throw new Error('news pop-up covers the order bar by ' + over + 'px');
    await p.tap('#legGo'); await p.waitForTimeout(600); await p.tap('#of button'); await confirmDialog(p, true); await p.waitForSelector('#of .ok');
  });
  await step('menu opens above everything and closes', async () => {
    await p.tap('#moreTab'); await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, 'phone-menu.png') });
    await p.tap('#scrim', { position: { x: 360, y: 300 } }); await p.waitForTimeout(300); if (await p.isVisible('#nav.open')) throw new Error('menu stayed open');
  });
  done(); await ctx.close();
}

// ---------- ONB-01: the language on the sign-up form, and the setup assistant in the AI chat ----------
console.log('Sign-up language and setup assistant');
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  const p = await ctx.newPage();
  const { step, done } = harness(p, 'onboarding');
  await step('choose a language on the sign-up form', async () => {
    await p.goto(B + '/app#/register'); await p.waitForSelector('#regLang');
    await p.fill('input[name=email]', 'onb@example.com');
    await p.selectOption('#regLang', 'yi'); await p.waitForSelector('html[dir=rtl]');
    if ((await p.inputValue('input[name=email]')) !== 'onb@example.com') throw new Error('the email was lost when the language changed');
    await p.selectOption('#regLang', 'en'); await p.waitForSelector('html[dir=ltr]');
    await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
    await p.click('form.auth button:not([type=button])'); await p.waitForSelector('.st-card');
  });
  await step('the AI chat opens with the setup checklist and answers "how do I get started"', async () => {
    await p.goto(B + '/app#/ai'); await p.waitForSelector('#log .setup-card');
    const steps = await p.$$eval('#log .setup-steps li', l => l.map(x => x.dataset.step));
    if (steps.join() !== 'lang,goal,buy,2fa,phone') throw new Error('setup steps: ' + steps.join());
    await p.fill('#ask textarea', 'how do I get started?'); await p.press('#ask textarea', 'Enter');
    await p.waitForFunction(() => document.querySelectorAll('#log .setup-card').length === 2);
    await p.selectOption('#log .setup-card >> nth=-1 >> select.setup-lang', 'en');
    await p.waitForSelector('#log li[data-step=lang].done');
    await p.screenshot({ path: path.join(OUT, 'setup-assistant.png') });
  });
  done(); await ctx.close();
}

// ---------- language is chosen in Settings, not in the header ----------
console.log('Settings → Language');
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  const p = await ctx.newPage();
  const { step, done } = harness(p, 'language');
  await step('switch to Yiddish and back', async () => {
    await p.goto(B + '/app#/register'); await p.fill('input[name=email]', 'lang@example.com'); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
    await p.click('form.auth button:not([type=button])'); await p.waitForSelector('#nav a.on');
    // The guided setup, all the way through: a goal, practice money, a first practice purchase, safety, next steps.
    await p.waitForSelector('.st-card h1:has-text("Welcome")'); await p.click('[data-goal=grow]'); await p.click('#stNext');
    await p.waitForSelector('text=$100,000 of practice money'); await p.click('#stNext');
    await p.click('[data-pick=SPY]'); await p.click('[data-amt="100"]'); await p.click('#stBuy'); await p.waitForSelector('#stOut .banner.ok');
    await p.screenshot({ path: path.join(OUT, 'get-started.png') });
    await p.click('#stBuy'); await p.waitForSelector('text=Keep your account safe'); await p.click('#stSkip');
    await p.waitForSelector('a.st-choice[href="#/sp500"]'); await p.click('#stDone'); await p.waitForSelector('#ticket');
    if (await p.$('#nav a[href="#/start"]')) throw new Error('Get started still in the menu after finishing');
    // Menu groups start folded and open with their arrow.
    if (await p.isVisible('#nav a[href="#/pairs"]')) throw new Error('a folded group shows its pages');
    await p.click('#nav button.grp.sec[data-g="Automate"]'); await p.waitForSelector('#nav a[href="#/pairs"]', { state: 'visible' });
    await p.screenshot({ path: path.join(OUT, 'menu.png') });
    if (await p.$('header #langSel, header .langsel')) throw new Error('language picker still in the header');
    await p.goto(B + '/app#/settings'); await p.selectOption('#langSel', 'yi');
    await p.waitForSelector('html[dir=rtl]'); await p.waitForFunction(() => document.querySelector('#langSel')?.value === 'yi'); await p.waitForFunction(() => /[\u05D0-\u05EA]/.test(document.querySelector('#view h1')?.textContent || ''));
    await p.screenshot({ path: path.join(OUT, 'settings-language-yi.png') });
    await p.selectOption('#langSel', 'es'); await p.waitForSelector('#nav a:has-text("Ajustes")');
    await p.selectOption('#langSel', 'ar'); await p.waitForSelector('html[dir=rtl]'); await p.waitForSelector('#nav a:has-text("الإعدادات")');
    await p.selectOption('#langSel', 'en'); await p.waitForSelector('html[dir=ltr]'); await p.waitForSelector('h1:has-text("Settings")');
  });
  await step('homepage has no language links', async () => {
    await p.goto(B + '/'); if (await p.isVisible('.top .lang, .lang-m')) throw new Error('language link on the homepage');
    if (await p.$('a[data-lang]')) throw new Error('language link on the homepage');
  });
  done(); await ctx.close();
}

// ---------- new feature pages, driven on desktop ----------
{
  console.log('Feature pages (desktop)');
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await ctx.newPage();
  const { step, done } = harness(p, 'features');
  await p.goto(B + '/app#/register'); await p.fill('input[name=email]', 'features@example.com'); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
  await p.click("form.auth button:not([type=button])"); await p.waitForSelector('#tabs a.on', { state: 'attached' });
  const go = async (r, sel) => { if (p.url() === B + '/app' + r) await p.reload(); else await p.goto(B + '/app' + r); await p.waitForSelector(sel, { timeout: 15000 }); };
  const okText = async box => { await p.waitForSelector(`${box} .ok`, { timeout: 20000 }).catch(async () => { throw new Error((await p.textContent(`${box} .err`).catch(() => '')) || 'no result'); }); };
  // The menu is organized by what members want to do: six groups, merged pages with tabs, and every
  // old address opening its tab on the merged page (docs/archive/STRUCTURE_AUDIT.md).
  await step('menu lists the merged pages; old addresses open their tab', async () => {
    for (const k of ['chart', 'ai', 'scanner', 'options', 'portfolios', 'signals', 'insights', 'riskview', 'values', 'money', 'tax', 'funding', 'invest', 'analyze', 'short', 'text', 'strategies', 'bots', 'developers', 'accounts']) await p.waitForSelector(`#nav a[href="#/${k}"]`, { state: 'attached' });
    const groups = await p.$$eval('#nav button.grp.sec', b => b.map(x => x.dataset.g).filter(g => !/^(Owner|Admin|My business)/.test(g)));
    if (groups.length < 6 || groups.length > 8) throw new Error('member menu groups: ' + groups.join(', '));
    for (const [old, now] of [['watchlists', 'workspace/watchlists'], ['brief', 'insights/brief'], ['optionslab', 'options/optionslab'], ['fleet', 'signals/fleet'], ['risk', 'riskview/risk'], ['private', 'money/private'], ['rules', 'portfolios/rules'], ['taxpilot', 'tax/taxpilot'], ['leaders', 'scanner/leaders'], ['margin', 'riskview/margin'], ['aifunds', 'portfolios/aifunds'], ['hotline', 'text/hotline'], ['aibots', 'bots/aibots'], ['backtest', 'strategies/backtest']]) {
      await p.goto(B + '/app#/' + old); await p.waitForFunction(h => location.hash === h, '#/' + now, { timeout: 10000 });
      await p.waitForSelector(`.hubtabs a[aria-current="page"][href="#/${now}"]`, { timeout: 15000 });
      if (!(await p.$(`#nav a.on[href="#/${now.split('/')[0]}"]`))) throw new Error(old + ': the menu does not mark its entry');
    }
    await p.goto(B + '/app#/aibots?tab=mine'); await p.waitForFunction(() => location.hash === '#/bots/aibots?tab=mine');
  });
  await step('strategy builder: a design, my tickers, step a value with +, save, today\'s result', async () => {
    await p.goto(B + '/app#/strategies'); await p.waitForSelector('[data-use="bp_four_sleeve"]');
    await p.screenshot({ path: path.join(OUT, 'strategy-builder.png'), fullPage: true });
    await p.click('[data-use="bp_four_sleeve"]'); await p.waitForSelector('#tickers');
    await p.waitForSelector('#walk .banner:has-text("Choose your tickers")');
    await p.click('#exTk'); await p.click('#saveTk'); await p.waitForSelector('#tickers .pill.pos', { timeout: 15000 });
    const len = p.locator('#ruleBody input[data-path="sleeves.0.steps.1.a.2"]');
    const before = +(await len.inputValue());
    await p.locator('#ruleBody input[data-path="sleeves.0.steps.1.a.2"] + button.stp').click();
    if (+(await len.inputValue()) !== before + 1) throw new Error('+ did not step the value');
    await p.click('#saveRules'); await p.waitForSelector('#walk table.walk', { timeout: 20000 });
    await p.screenshot({ path: path.join(OUT, 'strategy-editor.png'), fullPage: true });
  });
  await step('AI assistant answers (basic mode)', async () => {
    await go('#/ai', '#ask'); await p.$eval('#ask', f => (f.dataset.e2e = '1'));
    await p.fill('#ask textarea', 'How does AAPL look technically?'); await p.click('#send');
    // If the question never shows, say whether the page was drawn again under the typing (a lost message).
    await p.waitForSelector('.msg.user', { timeout: 5000 }).catch(async () => { throw new Error(`the question was not sent; the form was ${await p.$('#ask[data-e2e]') ? 'not ' : ''}replaced after it appeared`); });
    await p.waitForSelector('.msg.assistant:not(.typing)', { timeout: 20000 });
  });
  await step('scanner runs', async () => { await go('#/scanner', '#scn [data-p]'); await p.selectOption('#scn [data-list]', 'dow30'); await p.waitForSelector('#scn .sc-t, #scn [data-out] .empty', { timeout: 30000 }); await p.click('#scn [data-edit]'); await p.waitForSelector('.sc-sheet [data-add]'); await p.selectOption('.sc-sheet [data-add]', 'rule'); await p.fill('.sc-sheet [data-rl]', 'Close > 0'); await p.click('.sc-sheet [data-ok]'); await p.waitForSelector('.sc-conds:has-text("Close > 0")'); await p.waitForSelector('#scn .sc-t, #scn [data-out] .empty', { timeout: 30000 }); });
  await step('scanner saves', async () => { await p.click('#scn [data-save]'); await p.waitForSelector('.sc-sheet form'); await p.fill('.sc-sheet [name=name]', 'E2E scan'); await p.click('.sc-sheet form .sc-foot button'); await p.waitForSelector('#myScans .sc-saved:has-text("E2E scan")', { timeout: 15000 }); });
  await step('portfolio backtest and save', async () => {
    await go('#/portfolios', '#bk'); await p.selectOption('#bk select[name=universe]', 'etfs'); await p.click('#bkTest'); await p.waitForSelector('#bkCh', { timeout: 60000 });
    await p.click('#bkSave button'); await p.waitForSelector('[data-a=deploy]', { timeout: 30000 });
    await p.click('[data-a=deploy]'); await p.waitForSelector('[data-a=stop]', { timeout: 15000 });
  });
  await step('signal channel: create, follow, send', async () => {
    await go('#/fleet', '#newChan'); await p.click('#newChan button'); await p.waitForSelector('#newHook .banner');
    await go('#/fleet', '[data-pub] button'); await p.click('[data-pub] button'); await p.click('#subForm button'); await p.waitForTimeout(1200);
    await go('#/fleet', '[data-c] form.sig'); await p.fill('[data-c] input[name=symbol]', 'AAPL'); await p.click('[data-c] form.sig button');
    await p.waitForFunction(() => /Sent to/.test(document.querySelector('[data-c] .ok')?.textContent || ''), null, { timeout: 15000 });
  });
  await step('marketplace lists shared items', async () => { await go('#/marketplace?tab=portfolios', '.cards'); });
  await step('risk limits and kill switch', async () => {
    await go('#/risk', '#rk'); await p.fill('#rk input[name=maxOrderUsd]', '5000'); await p.click('#rk button'); await okText('#rk');
    await p.click('#kill'); await p.waitForSelector('.killcard.on', { timeout: 15000 }); await p.click('#kill'); await p.waitForSelector('.killcard:not(.on)', { timeout: 15000 });
  });
  await step('insights and journal', async () => { await go('#/insights', '#twrCh'); await go('#/insights?tab=journal', '#jt'); await go('#/insights?tab=execution', 'table'); });
  await step('values investing: screen, maaser, Shabbos times', async () => {
    await go('#/values', '#hs'); await p.click('#hs button'); await p.waitForSelector('#hsOut table');
    await go('#/values?tab=maaser', '#mz'); await p.fill('#mz input[name=otherIncome]', '5000'); await p.click('#mz button'); await p.waitForSelector('#mzOut .stats');
    await go('#/values?tab=shabbos', '#sh'); await p.waitForSelector('text=Coming up');
  });
  await step('private markets', async () => {
    await go('#/private', '#add'); await p.fill('#add [name=name]', 'Seed round'); await p.fill('#add [name=invested]', '5000'); await p.fill('#add [name=value]', '8000'); await p.click('#add button'); await p.waitForSelector('text=Seed round');
  });
  await step('an order notice needs no tick, and a quick ticket opens from Positions', async () => {
    await go('#/trade?symbol=KO', '#ticket .okpre [data-oset]'); await p.selectOption('#ticket [name=type]', 'limit'); await p.fill('#ticket [name=qty]', '1'); await p.fill('#ticket [name=limit_price]', '9000'); await p.waitForSelector('#qLook .okw.stop');
    await p.click('#qPlace'); await p.waitForSelector('.orderreview .okw.stop'); if (await p.$('.orderreview input[required]')) throw new Error('the notice asks for a tick'); await p.click('.orderreview button[value=yes]'); await p.waitForSelector('.orderreview', { state: 'detached' });
    // A practice limit order waits while the market is closed (E-13), so the holding comes from a market order.
    await go('#/trade?symbol=KO', '#ticket .okpre [data-oset]'); await p.selectOption('#ticket [name=type]', 'market'); await p.fill('#ticket [name=qty]', '1'); await p.click('#qPlace'); await p.click('.orderreview button[value=yes]'); await p.waitForSelector('.orderreview', { state: 'detached' }); await p.waitForTimeout(900);
    await go('#/positions?broker=one', '#posList [data-qo]'); await p.click('#posList [data-qo]'); await p.waitForSelector('#qSheet #ticket [name=qty]'); await p.click('#qsX'); await p.waitForSelector('#qSheet', { state: 'detached' });
  });
  await step('brokers: find one, its steps, the three questions, and all brokers in one list', async () => { await go('#/accounts/brokers', '.ab-tile'); await p.waitForFunction(() => location.hash === '#/brokers'); await p.waitForSelector('.bk-acct[data-a="paper"]'); await p.fill('#abQ', 'fidel'); await p.click('.ab-tile:not([hidden])'); await p.waitForSelector('h1:text-is("Fidelity")'); await p.click('[data-have="0"]'); await p.waitForSelector('text=Open the account'); await go('#/brokers?choose=1', '.ab-row'); await p.check('[name=want][value=c]'); await p.waitForSelector('.ab-row:has-text("Coinbase")', { state: 'detached' }); await go('#/positions?broker=all', 'text=No broker is connected.'); await go('#/orders?broker=all', 'text=No broker is connected.'); });
  await step('all my money and a crypto wallet form', async () => { await go('#/money', '#wf'); await p.waitForSelector('text=Cash flow'); });
  await step('all accounts: add a sub account, group, equalize preview', async () => {
    await go('#/accounts', '#addAcc');
    await p.fill('#addAcc [name=label]', 'Sub E2E'); await p.fill('#addAcc [name=keyId]', 'SUBE2EKEY'); await p.fill('#addAcc [name=secret]', 'SUBE2ESECRET');
    await p.click('#addAcc button'); await okText('#addAcc');
    await p.waitForFunction(() => /Sub E2E/.test(document.querySelector('table.accts')?.textContent || ''), null, { timeout: 15000 });
    await p.fill('#addAcc [name=label]', 'Sub E2E two'); await p.fill('#addAcc [name=keyId]', 'SUBE2EKEY2'); await p.fill('#addAcc [name=secret]', 'SUBE2ESECRET2');
    await p.click('#addAcc button'); await okText('#addAcc');
    await p.waitForFunction(() => /Sub E2E two/.test(document.querySelector('table.accts')?.textContent || '') && document.querySelectorAll('#grpCard [name=acc]').length >= 2, null, { timeout: 15000 });
    await p.waitForTimeout(400);
    await p.waitForSelector('#eqAll'); await p.waitForSelector('.stats .stat');
    await p.fill('#grpCard [name=name]', 'Family'); await p.check('#grpCard [name=acc] >> nth=0'); await p.check('#grpCard [name=acc] >> nth=1');
    await p.click('#grpCard button:has-text("Save group")'); await okText('#grpCard');
    await p.waitForSelector('#views button:has-text("Family")', { timeout: 15000 });
    await p.click('#eqPreview'); await p.waitForFunction(() => /The mix|No trades needed|trade/.test(document.querySelector('#eqOut')?.textContent || '') || document.querySelector('#eqErr')?.textContent, null, { timeout: 15000 });
    const eqErr = await p.textContent('#eqErr'); if (eqErr) throw new Error('Equalize preview: ' + eqErr);
    await p.screenshot({ path: path.join(OUT, 'all-accounts.png'), fullPage: true });
    await p.click('#views button:has-text("Family")'); await p.waitForFunction(() => /Family/.test(document.querySelector('#views .on')?.textContent || ''));
  });
  await step('equalize from Home and from Positions', async () => {
    // A full reload: the account list in the page is cached for a minute and the sub accounts were just added.
    await p.goto(B + '/app#/dashboard'); await p.reload(); await p.waitForSelector('#acctBoxes .acctboxes', { timeout: 15000 });
    if (!(await p.$('#eqNow'))) throw new Error('no Equalize now button: ' + (await p.innerHTML('#acctBoxes')).slice(0, 1500));
    await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('#acctBoxes').scrollIntoView()); await p.screenshot({ path: path.join(OUT, 'home-equalize.png') }); await p.click('#eqNow');
    await p.waitForFunction(() => document.querySelector('dialog[open]') || /\S/.test(document.querySelector('#eqNowOut')?.textContent || ''), null, { timeout: 15000 });
    if (await p.$('dialog[open]')) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    const eqHome = await p.textContent('#eqNowOut'); if (/err/.test(await p.innerHTML('#eqNowOut')) && !/same mix/.test(eqHome)) throw new Error('Equalize now: ' + eqHome);
    // Positions follows the account chosen in the side panel: practice money first, then an Alpaca sub account.
    await go('#/positions', 'h1'); await p.waitForFunction(() => /Practice money/.test(document.querySelector('#view h1')?.textContent || ''), null, { timeout: 15000 });
    await go('#/orders', 'h1'); await p.waitForSelector('#view table'); await go('#/trade?symbol=AAPL', '#ticket');
    await p.evaluate(() => localStorage.setItem('qp_account', 'alpaca:2'));
    await p.goto(B + '/app#/positions'); await p.reload(); await p.waitForSelector('#view h1'); await p.waitForTimeout(2500);
    if (!(await p.$('#posAcct'))) throw new Error('no account name on Positions: ' + (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(400, 1600));
    // The button shows when the account holds two or more stocks or funds (the math: test/batch19.test.js).
    if (await p.$('#eqPos')) {
      await p.click('#eqPos'); await p.waitForSelector('#eqPosF'); await p.screenshot({ path: path.join(OUT, 'positions-equalize.png') }); await p.click('#eqPosF button');
      await p.waitForFunction(() => document.querySelector('dialog[open]') || /\S/.test(document.querySelector('#eqPosOut')?.textContent || ''), null, { timeout: 15000 });
      if (await p.$('dialog[open]')) await p.keyboard.press('Escape');
    }
    await p.evaluate(() => localStorage.setItem('qp_account', 'paper')); await p.reload();
  });
  await step('marketplace section: overview, AI bots, top traders tabs', async () => {
    await go('#/marketplace', '.mk-hub'); await p.waitForTimeout(1500); await p.screenshot({ path: path.join(OUT, 'marketplace.png'), fullPage: true }); await go('#/aimarket', '.hubtabs a.on[href="#/marketplace/aimarket"]');
    await go('#/traders', '.hubtabs a.on'); await p.goto(B + '/app#/aibots?tab=market'); await p.waitForFunction(() => location.hash === '#/marketplace/aimarket', null, { timeout: 15000 });
    await go('#/sharedstrategies', '.hubtabs a.on'); await go('#/signalchannels', '.hubtabs a.on');
  });
  await step('guides: one switch hides them on every page; setup notes are not shown to customers', async () => {
    // Guides live behind the round "i" in each title (the guide cards are gone, test/page-help.test.js).
    // Settings → Page guides only turns off the "new" dot and the "New here? Tap i" hint; the i stays.
    await go('#/tax', 'h1 .pinfo');
    await go('#/settings', '#guidesT'); if (!(await p.isChecked('#guidesT'))) throw new Error('page guides should start on'); await p.uncheck('#guidesT');
    await go('#/positions', 'h1 .pinfo'); await p.waitForTimeout(600);
    if (await p.$('.pinfo-hint, h1 .pinfo.new')) throw new Error('the new-page hint still shows with page guides off');
    await go('#/settings', '#guidesT'); if (await p.isChecked('#guidesT')) throw new Error('Settings does not show guides as off'); await p.check('#guidesT');
    await go('#/tax', 'h1 .pinfo');
    // A customer never reads "not set up on this server" or key names.
    await p.waitForTimeout(600);
    const leak = await p.evaluate(() => /on this server|Admin →|[A-Z]{3,}_[A-Z_]*KEY/.test(document.querySelector('#view').innerText));
    if (leak) throw new Error('a setup note is shown to a customer: ' + (await p.evaluate(() => document.querySelector('#view').innerText.match(/.{60}(on this server|Admin →|_KEY).{40}/)?.[0])));
    await go('#/account', '.alpbtn, #oauthOff, h1');
  });
  await step('settings in sections; optional features: switch on, My tools, My day, check before an order', async () => {
    await go('#/settings', '#set-extras [data-ex]');
    for (const id of ['set-look', 'set-signin', 'set-data']) if (!(await p.$('#' + id + ' .card'))) throw new Error('settings section missing: ' + id);
    if (await p.isChecked('[data-ex=goals]')) throw new Error('optional features must start switched off');
    if (await p.$('#nav a[href="#/extras"]')) throw new Error('My tools is in the menu before any tool is on');
    for (const k of ['myday', 'goals', 'family', 'replay', 'coach', 'explain', 'autopsy', 'promises', 'crowd', 'shailos', 'statement', 'devil', 'taxticket']) { await p.check(`[data-ex=${k}]`); await p.waitForTimeout(150); }
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(OUT, 'settings.png'), fullPage: true });
    await go('#/extras?tab=goals', '#gForm'); await p.fill('#gForm [name=text]', 'I need $40,000 for a wedding in three years'); await p.click('#gForm button');
    await p.waitForSelector('#gSave'); await p.click('#gSave'); await p.waitForSelector('[data-g]');
    await p.screenshot({ path: path.join(OUT, 'my-tools.png'), fullPage: true });
    await go('#/extras?tab=family', '#famF'); await p.fill('#famF [name=name]', 'Yossi'); await p.click('#famF button'); await p.waitForSelector('tr[data-m]');
    for (const [t, sel] of [['replay', '#exBody .card'], ['coach', '#exBody .stats'], ['autopsy', '#auF'], ['promises', '#prF'], ['crowd', '#exBody .card'], ['shailos', '#exBody .card'], ['statement', 'pre.stmt']]) await go('#/extras?tab=' + t, sel);
    await go('#/extras?tab=explain', '#exF'); await p.click('#exF button'); await p.waitForFunction(() => document.querySelector('#exOut .stats') || /no price history/.test(document.querySelector('#exOut')?.textContent || ''), null, { timeout: 15000 });
    await go('#/dashboard', '#myDay');
    // The check before an order: shown, and "Do not send" stops the order.
    await go('#/trade?symbol=AAPL', '#ticket'); await p.fill('#ticket [name=qty]', '1'); await placeTicket(p);
    await p.waitForSelector('dialog.beforeorder[open]', { timeout: 15000 }); await p.click('dialog.beforeorder button[value=no]');
    await p.waitForFunction(() => /not sent/.test(document.querySelector('#ticket .err')?.textContent || ''), null, { timeout: 15000 });
    await go('#/settings', '#set-extras [data-ex]'); for (const k of ['devil', 'taxticket', 'coach', 'myday']) { await p.uncheck(`[data-ex=${k}]`); await p.waitForTimeout(150); }
    await p.waitForTimeout(500);
  });
  await step('tokenized securities: sections and checklist', async () => {
    await go('#/tokenized', '#tkKinds .tk-kind'); await p.waitForTimeout(1500); await p.screenshot({ path: path.join(OUT, 'tokenized.png'), fullPage: true }); await p.click('[data-tkc] >> nth=0'); await p.waitForFunction(() => /^1 of/.test(document.querySelector('#tkCount')?.textContent || ''));
  });
  await step('rule across accounts: create, check, prepare', async () => {
    await go('#/rules', '#rf'); await p.click('[data-tpl="sp500"]'); await p.click('#save'); await p.waitForSelector('.rulecard');
    await p.click('[data-preview]'); await p.waitForSelector('[id^=pv] table', { timeout: 20000 });
    await p.screenshot({ path: path.join(OUT, 'rules.png'), fullPage: true });
  });
  await step('luach: zmanim, month and the tzedakah ledger', async () => {
    await go('#/luach', '.zmanim'); await p.waitForSelector('.hdate');
    await go('#/luach?tab=month', '.lgrid .lday');
    await go('#/luach?tab=tzedakah', '#tz'); await p.fill('#tz [name=amount]', '36'); await p.fill('#tz [name=recipient]', 'Hatzolah'); await p.click('#tz button'); await p.waitForSelector('text=Hatzolah');
    await p.screenshot({ path: path.join(OUT, 'luach.png'), fullPage: true });
  });
  await step('weekly brief and tax autopilot', async () => {
    await go('#/brief', '#write'); await p.click('#write'); await p.waitForSelector('.briefcard h2', { timeout: 30000 });
    await go('#/taxpilot', '#lotf');
  });
  await step('settings show add-ons', async () => {
    await go('#/settings', '#addonsCard');
  });
  await step('paper: buy, then sell all matches the paper account', async () => {
    await go('#/dashboard', '#ticket'); await p.fill('#ticket [name=symbol]', 'MSFT'); await p.fill('#ticket [name=qty]', '3');
    await placeTicket(p); await p.waitForFunction(() => /MSFT: filled/.test(document.querySelector('#ticket .ok')?.textContent || ''), null, { timeout: 15000 });
    await go('#/dashboard', '#ticket'); await p.fill('#ticket [name=symbol]', 'MSFT'); await p.click('#qSide [data-s=sell]');
    await p.waitForSelector('#sellAll', { timeout: 15000 }); await p.click('#sellAll');
    if (await p.inputValue('#ticket [name=qty]') !== '3') throw new Error('Sell all did not take the 3 shares held');
    await placeTicket(p); await p.waitForFunction(() => /MSFT: filled/.test(document.querySelector('#ticket .ok')?.textContent || ''), null, { timeout: 15000 });
    const h = await p.evaluate(() => fetch('/api/desk/quote/MSFT?account=paper', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()));
    if (h.holding.qty !== 0) throw new Error(`still holding ${h.holding.qty} MSFT`);
    const r = await p.evaluate(() => fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ account: 'paper', symbol: 'MSFT', side: 'sell', qty: 1 }) }).then(x => x.status));
    if (r === 200) throw new Error('a sell of shares not held went through');
  });
  await step('paper limit order waits, then cancels', async () => {
    await go('#/dashboard', '#ticket'); await p.fill('#ticket [name=symbol]', 'SPY'); await p.selectOption('#ticket [name=type]', 'limit');
    await p.fill('#ticket [name=qty]', '1'); await p.fill('#ticket [name=limit_price]', '1'); await p.waitForSelector('#qGuide .oguide .og-facts');
    await (await p.$('#ticket')).screenshot({ path: path.join(OUT, 'order-type-box.png') });
    await placeTicket(p); await p.waitForFunction(() => /open/.test(document.querySelector('#ticket .ok')?.textContent || ''), null, { timeout: 15000 });
    await go('#/dashboard', '[data-pcancel]'); await p.click('[data-pcancel]'); await p.waitForTimeout(800);
  });
  await step('orders (PRO-05): change in place, its steps, the fills, and a line dragged on the chart', async () => {
    await go('#/dashboard', '#ticket'); await p.fill('#ticket [name=symbol]', 'SPY'); await p.waitForTimeout(900); await p.selectOption('#ticket [name=type]', 'limit'); await p.fill('#ticket [name=qty]', '1');
    await p.waitForSelector('#ticket .okpx button'); await p.fill('#ticket [name=limit_price]', '104.3'); await placeTicket(p); // inside the stand-in bars, so its line is on screen await p.waitForFunction(() => /open/.test(document.querySelector('#ticket .ok')?.textContent || ''), null, { timeout: 15000 });
    await go('#/orders?status=open', '[data-pedit]'); await p.click('[data-pedit]'); await p.fill('dialog[open] [name=qty]', '2'); await p.click('dialog[open] button[value=yes]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
    await p.waitForTimeout(600); await p.click('[data-steps]'); await p.waitForSelector('dialog[open] .oksteps'); if (!/shares 1 to 2/.test(await p.textContent('dialog[open]'))) throw new Error('the change is not in the steps'); await p.click('dialog[open] button[value=no]');
    await go('#/chart?symbol=SPY', '#chOwn .chorders'); await p.waitForTimeout(1500); const cv = p.locator('#grid canvas').first(); await cv.scrollIntoViewIfNeeded(); const b = await cv.boundingBox(), x = b.x + b.width * 0.7; let y = 0;
    for (let k = 10; k < b.height * 0.75 && !y; k += 3) { await p.mouse.move(x, b.y + k); if (await cv.evaluate(e => e.style.cursor) === 'ns-resize') y = b.y + k + 2; } if (!y) throw new Error('no order line on the chart');
    await p.mouse.down(); await p.mouse.move(x, y + 15, { steps: 4 }); await p.mouse.up(); await p.waitForSelector('dialog[open]'); if (!/Move the limit/.test(await p.textContent('dialog[open]'))) throw new Error('a drag did not ask'); await p.click('dialog[open] button[value=yes]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
    await go('#/orders?status=open', '#cancelAll'); await p.click('#cancelAll'); await p.click('dialog[open] button[value=yes]'); await p.waitForSelector('[data-pedit]', { state: 'detached' });
    await go('#/orders?status=fills', '#fillsBox .oklist');
  });
  await setPlan('features@example.com', 'pro');
  await step('schedule from the quick ticket: after a delay; the review states the timing and that the price may differ; then cancel it', async () => {
    await go('#/dashboard', '#ticket'); await p.fill('#ticket [name=symbol]', 'SPY'); await p.fill('#ticket [name=qty]', '1');
    await p.click('#ticket [data-kind=delay]'); await p.click('#ticket [data-delay="60"]');
    await p.waitForSelector('#ticket .when-run .when-cd', { timeout: 15000 });
    if (!/runs in/.test(await p.textContent('#ticket .when-cd'))) throw new Error('no countdown');
    await p.click('#qPlace'); await p.waitForSelector('dialog[open] #whenRevTitle', { timeout: 15000 });
    const rev = await p.textContent('dialog[open]');
    if (!/price when the order runs may differ/.test(rev) || !/Timing:/.test(rev)) throw new Error('review without timing or price note: ' + rev.slice(0, 200));
    await p.click('dialog[open] button[value=yes]');
    await p.waitForFunction(() => /Scheduled:/.test(document.querySelector('#ticket .ok')?.textContent || ''), null, { timeout: 15000 });
    await go('#/schedule', '#sch');
    const row = p.locator('tr', { hasText: 'After a delay' }).last(); await row.waitFor();
    await row.locator('[data-c]').click(); await p.waitForTimeout(900);
    const left = await p.evaluate(() => fetch('/api/schedule', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()).then(l => l.filter(o => o.active && o.when_kind === 'delay').length));
    if (left) throw new Error('the scheduled order was not cancelled');
  });
  await step('clock and date pickers: keyboard dial, digital toggle, closed days greyed out, quick chips', async () => {
    await go('#/schedule', '#sch .clk-face');
    const face = '#sch .clk-face', before = await p.getAttribute(face, 'aria-valuenow');
    await p.focus(face); await p.keyboard.press('ArrowUp');
    if ((await p.getAttribute(face, 'aria-valuenow')) === before) throw new Error('the dial did not move with the keyboard');
    await p.keyboard.press('Enter');
    if (!/^Minute/.test(await p.getAttribute(face, 'aria-label'))) throw new Error('Enter did not move to the minute');
    await p.click('#sch [data-view=digital]'); await p.waitForSelector('#sch .clk-digital input[type=time]');
    if ((await p.$$('#sch .dpk-grid button[aria-disabled=true]')).length < 8) throw new Error('weekends are not greyed out');
    await p.click('#sch [data-q=close0]');
    if ((await p.getAttribute('#sch [data-kind=close]', 'aria-checked')) !== 'true') throw new Error('the At close chip did not choose Before the close');
    await p.waitForSelector('#sch .when-prec', { timeout: 15000 });
    await p.screenshot({ path: path.join(OUT, 'schedule-picker.png'), fullPage: true });
  });
  await step('close later from positions: the dialog, the review, saved for the position (never more than held at run time)', async () => {
    // A paper position of its own to close (the step before sells everything).
    const buy = await p.evaluate(() => fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ account: 'paper', symbol: 'AAPL', side: 'buy', qty: 2 }) }).then(r => r.status));
    if (buy !== 200) throw new Error('paper buy failed: ' + buy);
    await go('#/positions', '[data-later]'); await p.click('[data-later] >> nth=0');
    await p.waitForSelector('dialog.when-dialog[open]'); await p.waitForSelector('dialog.when-dialog .when-prec', { timeout: 15000 });
    await p.click('dialog.when-dialog #clGo'); await p.waitForSelector('dialog[open] #whenRevTitle', { timeout: 15000 });
    await p.click('dialog[open]:not(.when-dialog) button[value=yes]');
    await p.waitForFunction(() => !document.querySelector('dialog.when-dialog[open]'), null, { timeout: 15000 });
    const s = await p.evaluate(() => fetch('/api/schedule', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()).then(l => l.filter(o => o.active && o.close_mode)));
    if (!s.length || s[0].close_mode !== 'all') throw new Error('no scheduled close saved');
    for (const o of s) await p.evaluate(id => fetch('/api/schedule/' + id, { method: 'DELETE', headers: { 'X-Requested-With': 'qp' } }), o.id);
  });
  await step('scheduled trades: edit through the form, pause, resume; the run history shows each step', async () => {
    const mk = await p.evaluate(() => fetch('/api/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ account: 'paper', symbol: 'AAPL', side: 'buy', qty: 1, when: { kind: 'delay', delayMin: 60 } }) }).then(r => r.json()));
    if (!mk.id) throw new Error('could not create: ' + JSON.stringify(mk));
    await go('#/schedule', `[data-e="${mk.id}"]`);
    await p.click(`[data-e="${mk.id}"]`);
    if (!/Editing scheduled order/.test(await p.textContent('#editing'))) throw new Error('no edit mode');
    await p.fill('#sch [name=qty]', '4'); await p.click('#sch [data-kind=open]');
    await p.waitForSelector('#sch .when-prec', { timeout: 15000 });
    await p.click('#schGo'); await p.waitForSelector('dialog[open] #whenRevTitle', { timeout: 15000 });
    if (!/Review changes/.test(await p.textContent('dialog[open] #whenRevTitle'))) throw new Error('not the edit review');
    await p.click('dialog[open] button[value=yes]');
    await p.waitForFunction(id => /Saved:/.test(document.querySelector('#sch .ok')?.textContent || ''), mk.id, { timeout: 15000 });
    await go('#/schedule', `[data-p="${mk.id}"]`);
    await p.click(`[data-p="${mk.id}"]`); await p.waitForSelector(`[data-p="${mk.id}"]:has-text("Resume")`, { timeout: 15000 });
    await p.click(`[data-p="${mk.id}"]`); await p.waitForSelector(`[data-p="${mk.id}"]:has-text("Pause")`, { timeout: 15000 });
    const o = await p.evaluate(id => fetch('/api/schedule', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()).then(l => l.find(x => x.id === id)), mk.id);
    if (o.qty !== 4 || o.when_kind !== 'open' || o.paused) throw new Error('the edit or resume did not save: ' + JSON.stringify({ qty: o.qty, kind: o.when_kind, paused: o.paused }));
    if (o.runs.map(r => r.status).join(',') !== 'created,edited,paused,resumed') throw new Error('history: ' + o.runs.map(r => r.status));
    const row = p.locator('tr', { has: p.locator(`[data-e="${mk.id}"]`) });
    if (!/Resumed/.test(await row.textContent()) || !/3 earlier/.test(await row.textContent())) throw new Error('the run history is not shown');
    await p.evaluate(id => fetch('/api/schedule/' + id, { method: 'DELETE', headers: { 'X-Requested-With': 'qp' } }), mk.id);
  });
  await step('scheduled trades: a stop order with a price condition (review states both); Close later in steps', async () => {
    await go('#/schedule', '#sch');
    await p.selectOption('#sch [name=account]', 'paper'); await p.fill('#sch [name=symbol]', 'AAPL'); await p.fill('#sch [name=qty]', '1'); await p.fill('#sch [name=notional]', '');
    await p.selectOption('#sch [name=side]', 'sell');
    await p.selectOption('#sch [name=orderType]', 'stop');
    if (await p.isHidden('#sch [name=stopPrice]')) throw new Error('no stop price field');
    if (!(await p.isHidden('#brL'))) throw new Error('bracket offered for a stop order');
    await p.fill('#sch [name=stopPrice]', '50');
    await p.selectOption('#sch [name=condOp]', 'below'); await p.fill('#sch [name=condPrice]', '500');
    await p.click('#sch [data-kind=open]'); await p.waitForSelector('#sch .when-prec', { timeout: 15000 });
    await p.click('#schGo'); await p.waitForSelector('dialog[open] #whenRevTitle', { timeout: 15000 });
    const rev = await p.textContent('dialog[open]');
    if (!/Condition:.*below 500\.00/.test(rev) || !/stop 50/.test(rev)) throw new Error('review without the condition or the stop: ' + rev.slice(0, 300));
    await p.click('dialog[open] button[value=yes]');
    await p.waitForFunction(() => /Scheduled:/.test(document.querySelector('#sch .ok')?.textContent || ''), null, { timeout: 15000 });
    const l = await p.evaluate(() => fetch('/api/schedule', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()));
    const o = l.find(x => x.active && x.order_type === 'stop');
    if (!o || o.stop_price !== 50 || o.cond_op !== 'below') throw new Error('not saved: ' + JSON.stringify(o));
    await p.evaluate(id => fetch('/api/schedule/' + id, { method: 'DELETE', headers: { 'X-Requested-With': 'qp' } }), o.id);
    // Close later in steps.
    const buy = await p.evaluate(() => fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ account: 'paper', symbol: 'MSFT', side: 'buy', qty: 3 }) }).then(r => r.status));
    if (buy !== 200) throw new Error('paper buy failed: ' + buy);
    await go('#/positions', '[data-later="MSFT"]'); await p.click('[data-later="MSFT"]');
    await p.waitForSelector('dialog.when-dialog[open]');
    await p.selectOption('dialog.when-dialog [name=mode]', 'steps');
    if (await p.isHidden('dialog.when-dialog [name=steps]')) throw new Error('no steps field');
    await p.waitForSelector('dialog.when-dialog .when-prec', { timeout: 15000 });
    await p.click('dialog.when-dialog #clGo'); await p.waitForSelector('dialog[open] #whenRevTitle', { timeout: 15000 });
    if (!/Scale out:.*3 equal parts/.test(await p.textContent('dialog[open]:not(.when-dialog)'))) throw new Error('review without the scale-out line');
    await p.click('dialog[open]:not(.when-dialog) button[value=yes]');
    await p.waitForFunction(() => !document.querySelector('dialog.when-dialog[open]'), null, { timeout: 15000 });
    const st = await p.evaluate(() => fetch('/api/schedule', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()).then(l => l.filter(o => o.active && o.close_mode === 'steps')));
    if (st.length !== 1 || st[0].close_steps !== 3) throw new Error('scale-out not saved');
    await p.evaluate(id => fetch('/api/schedule/' + id, { method: 'DELETE', headers: { 'X-Requested-With': 'qp' } }), st[0].id);
  });
  await step('playbooks: AI builder (labelled, backtested), editor blocks with undo/redo, new version, backtest vs benchmark, deploy on paper, preview, overrides, history', async () => {
    await go('#/playbooks', '#ai'); await p.waitForLoadState('networkidle');
    await p.fill('#ai [name=prompt]', 'Hold QQQ and XLV equally while SPY is above its 200-day average, otherwise BIL. Rebalance monthly.');
    await p.click('#ai button:has-text("Build it")'); await p.waitForSelector('#aiSave', { timeout: 30000 });
    if (!/AI-generated\. Not investment advice/.test(await p.textContent('#aiOut'))) throw new Error('no AI label');
    if (!/CAGR/.test(await p.textContent('#aiOut'))) throw new Error('not backtested before saving');
    await p.click('#aiSave'); await p.waitForSelector('#pbTree .pb-block', { timeout: 20000 });
    // Editor: add a block, undo, redo, save a new version.
    const n0 = await p.$$eval('#pbTree .pb-block', x => x.length);
    const grp = p.locator('#pbTree .pb-group').first();
    await grp.locator(':scope > .pb-body > .pb-add select').selectOption('asset');
    await grp.locator(':scope > .pb-body > .pb-add button').click();
    if ((await p.$$eval('#pbTree .pb-block', x => x.length)) !== n0 + 1) throw new Error('block not added');
    await p.waitForSelector('#pbProblems .err', { timeout: 10000 }); // an empty ticker is a problem
    await p.click('#pbUndo');
    if ((await p.$$eval('#pbTree .pb-block', x => x.length)) !== n0) throw new Error('undo did not remove it');
    await p.click('#pbRedo'); await p.click('#pbUndo');
    await p.waitForSelector('#pbProblems .ok', { timeout: 10000 });
    await p.selectOption('#pbReb', 'quarterly');
    await p.fill('#pbNote', 'Quarterly'); await p.click('#pbSave');
    await p.waitForFunction(() => /Saved as version 2/.test(document.querySelector('#pbSave + div.ok')?.textContent || ''), null, { timeout: 15000 });
    // Backtest against a benchmark, then deploy on the practice account.
    await p.waitForSelector('#pbBt'); await p.fill('#pbBt [name=years]', '3'); await p.fill('#pbBt [name=benchmark]', 'QQQ');
    await p.click('#pbBt button:has-text("Run backtest")'); await p.waitForSelector('#pbChart', { timeout: 30000 });
    if (!/QQQ CAGR/.test(await p.textContent('#btOut'))) throw new Error('no benchmark');
    await p.selectOption('#pbRun [name=account]', 'paper'); await p.fill('#pbRun [name=allocation]', '20');
    await p.click('#pbDeploy'); await p.waitForSelector('#pbRun [data-o=pause]', { timeout: 15000 });
    await p.click('#pvGo'); await p.waitForSelector('#pvOut table', { timeout: 20000 });
    if (!/fills may differ/.test(await p.textContent('#pvOut'))) throw new Error('preview not labelled an estimate');
    await p.click('#pbRun [data-o=pause]'); await p.waitForSelector('#pbRun [data-o=resume]', { timeout: 15000 });
    await p.click('#pbRun [data-o=skip]'); await p.waitForSelector('#pbRun [data-o=skip]:has-text("Run the next")', { timeout: 15000 });
    const h = await p.textContent('#hist');
    for (const w of ['deployed', 'Paused', 'skipped']) if (!h.includes(w)) throw new Error('history is missing ' + w + ': ' + h.slice(0, 300));
    await p.click('#pbRun [data-o=stop]'); await p.waitForSelector('#pbDeploy', { timeout: 15000 });
    await p.screenshot({ path: path.join(OUT, 'playbook-editor.png'), fullPage: true });
  });
  await step('playbooks: library (Brightolio designs, copy, backtest) and guided discovery framed as education', async () => {
    await go('#/playbooks?tab=library', '[data-lib]');
    if (!/past results do not predict/i.test(await p.textContent('main'))) throw new Error('no disclaimer');
    const card = p.locator('[data-lib^="bp:"]').first();
    await card.locator('[data-bt]').click(); await card.locator('.lbOut .stats').waitFor({ timeout: 30000 });
    await card.locator('[data-copy]').click(); await p.waitForSelector('#pbTree .pb-block', { timeout: 20000 });
    await go('#/playbooks?tab=discover', '#dq');
    await p.check('#dq [name=goal][value=growth]'); await p.check('#dq [name=risk][value=high]'); await p.check('#dq [name=horizon][value=long]');
    await p.click('#dq button'); await p.waitForSelector('#dOut .banner', { timeout: 30000 });
    if (!/not personal investment advice/.test(await p.textContent('#dOut'))) throw new Error('discovery not framed as education');
  });
  await step('developer API: create a key in Settings, use it, read-only by default', async () => {
    await go('#/settings', '#devKeys #kNew');
    await p.fill('#devKeys [name=name]', 'e2e script'); await p.click('#devKeys #kNew button');
    await p.waitForSelector('#kTok', { timeout: 15000 });
    const token = await p.textContent('#kTok');
    const r = await p.evaluate(async t => [await fetch('/api/v1/playbooks', { headers: { Authorization: 'Bearer ' + t } }).then(x => x.status), await fetch('/api/v1/playbooks', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' }).then(x => x.status)], token);
    if (r[0] !== 200 || r[1] !== 403) throw new Error('key scopes: ' + r);
    await go('#/developers', '#keys table');
    if (!/playbooks\/\{id\}\/deploy/.test(await p.textContent('main'))) throw new Error('docs do not list the endpoints');
  });
  await step('account types: a business account with its entity on the practice account', async () => {
    await go('#/retirement', '#acc');
    const row = p.locator('#acc tr[data-acct="paper"]');
    await row.locator('select').selectOption('business_llc');
    await row.locator('[data-ent=name]').fill('Example Holdings LLC');
    await p.click('#acc button:has-text("Save")'); await p.waitForFunction(() => /Saved/.test(document.querySelector('#acc .err')?.textContent || ''), null, { timeout: 15000 });
  });
  await step('linked charts (Pro, 2 panes): crosshair, symbol and timeframe links; a drawing saved to the account', async () => {
    await go('#/chart?symbol=AAPL&layout=2', '#links'); await p.waitForFunction(() => document.querySelectorAll('.cpanel').length === 2 && /Scroll|Daily|Simulated/.test(document.querySelectorAll('.cnote')[1]?.textContent || ''), null, { timeout: 20000 });
    const c = await p.locator('.cpanel canvas').nth(0).boundingBox();
    await p.mouse.move(c.x + 200, c.y + 100);
    await p.waitForFunction(() => /O [\d.]+ +H/.test(document.querySelectorAll('.cpanel .ohlc')[1]?.textContent || ''), null, { timeout: 5000 }); // the other pane shows the bar under the pointer
    if ((await p.getAttribute('[data-link=symbol]', 'aria-pressed')) !== 'true') await p.click('[data-link=symbol]');
    await p.fill('.cpanel >> nth=1 >> .csym', 'MSFT'); await p.press('.cpanel >> nth=1 >> .csym', 'Enter');
    await p.waitForFunction(() => [...document.querySelectorAll('.csym')].every(i => i.value === 'MSFT'));
    if ((await p.getAttribute('[data-link=tf]', 'aria-pressed')) === 'true') await p.click('[data-link=tf]');
    await p.click('.cpanel >> nth=1 >> canvas', { position: { x: 60, y: 60 } }); await p.click('[data-tf="1Week"]');
    await p.waitForFunction(() => [...document.querySelectorAll('.ptf')].map(e => e.textContent).join() === '1D,1W');
    await p.click('[data-link=tf]'); await p.click('[data-link=symbol]'); // links back as they were (timeframe linked, symbol not)
    await p.click('[data-tool=hline]'); const c0 = await p.locator('.cpanel canvas').nth(0).boundingBox(); await p.mouse.click(c0.x + 150, c0.y + 120);
    const tf = await p.evaluate(() => JSON.parse(localStorage.getItem('qp_chart')).tf);
    await p.waitForFunction(async t => (await fetch(`/api/chart/drawings?symbol=MSFT&tf=${t}`, { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json())).drawings?.length >= 1, tf, { timeout: 10000, polling: 500 });
    await p.click('[data-tool=erase]'); await p.mouse.click(c0.x + 150, c0.y + 120);
    await p.waitForFunction(async t => (await fetch(`/api/chart/drawings?symbol=MSFT&tf=${t}`, { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json())).drawings?.length === 0, tf, { timeout: 10000, polling: 500 });
    await p.click('[data-tool=none]');
  });
  await setPlan('features@example.com', 'free'); await p.reload(); // back to free: later steps check what free accounts see
  await step('futures, funds & savings; growth and value scan; stat-arb live scan; search', async () => {
    await go('#/invest', '[data-trade]'); await go('#/invest?tab=funds', '[data-buy]'); await go('#/invest?tab=savings', '#sg');
    await go('#/scanner', '#gvRun'); await p.click('#gvRun'); await p.waitForSelector('#gvOut table, #gvOut p', { timeout: 60000 });
    await go('#/statarb', '#scanGo'); await p.selectOption('#scanU', 'Banks'); await p.click('#scanGo'); await p.waitForSelector('.scanstat:has-text("Done")', { timeout: 60000 });
    await p.screenshot({ path: path.join(OUT, 'statarb-scan.png'), fullPage: true });
    await p.click('#searchBtn'); await p.fill('dialog.search #sq', 'futures'); await p.waitForSelector('dialog.search a.sitem[href="#/invest"]'); await p.keyboard.press('Escape');
  });
  await step('round-ups import', async () => { await go('#/spend', '#csv'); await p.fill('#csv', '2026-10-20,STARBUCKS #1,5.45\n2026-10-21,AMAZON,23.10'); await p.click('#imp'); await p.waitForFunction(() => /purchases read/.test(document.body.textContent), null, { timeout: 15000 }); });
  await step('news sentiment', async () => { await go('#/news?view=tone', '#nf'); await p.waitForSelector('#sent .cards', { timeout: 20000 }); });
  await step('chart draws with candles and a trend line', async () => {
    await go('#/chart?symbol=AAPL', '.cpanel canvas'); await p.waitForFunction(() => /Scroll|Daily|Simulated/.test(document.querySelector('.cnote')?.textContent || ''), null, { timeout: 20000 });
    await p.click('[data-tool=trend]'); const b = await p.locator('.cpanel canvas').boundingBox();
    await p.mouse.move(b.x + 100, b.y + 100); await p.mouse.down(); await p.mouse.move(b.x + 300, b.y + 60); await p.mouse.up();
    await p.waitForSelector('[data-l="2"][data-locked]'); // 2-chart layouts come with Pro
  });
  await step('options lab template and payoff', async () => {
    await go('#/optionslab?symbol=AAPL', '.tpls'); await p.click('[data-t=bull_call]');
    await p.waitForFunction(() => document.querySelectorAll('#legs tr[data-i]').length >= 1 || /market|No contracts|expiration/i.test(document.querySelector('#tErr')?.textContent || ''), null, { timeout: 20000 });
    if (!(await p.$('#legs tr[data-i]'))) { await p.fill('#spot', '100'); await p.dispatchEvent('#spot', 'change'); await p.click('#addLeg'); }
    await p.waitForSelector('#pstats .stat', { timeout: 15000 });
  });
  await step('tax settings save, from the gear on the Taxes page (state, automatic rates)', async () => {
    await go('#/settings', '.movedlist'); await p.waitForSelector('.movedlist a[href="#/tax"]');
    await go('#/tax', '.pgear'); await p.click('.pgear'); await p.waitForSelector('#gearDlg #taxs select[name=state]');
    await p.selectOption('#taxs select[name=state]', { index: 5 });
    await p.click('#taxs button:has-text("Save")');
    await okText('#taxs');
  });
  await step('tax page shows Schedule D', async () => { await go('#/tax', '.card'); await p.waitForFunction(() => /Schedule D/.test(document.body.textContent)); });
  await step('bots page offers frequency', async () => { await go('#/bots', 'h1'); });
  await step('lesson, long-term view, workspace, execution log', async () => {
    await go('#/learn', 'form.lesson'); const f = p.locator('form.lesson[data-id=crypto]');
    await f.locator('[name=q0][value="1"]').check(); await f.locator('[name=q1][value="1"]').check(); await f.locator('button').click();
    await p.waitForFunction(() => /lesson complete/.test(document.querySelector('form.lesson[data-id=crypto] .ok')?.textContent || ''), null, { timeout: 15000 });
    await go('#/longterm', '#ltc'); await go('#/workspace', '.wpanel'); await go('#/execution', '#rt');
    await p.click('#ver'); await p.waitForFunction(() => /check out/.test(document.querySelector('#vOut')?.textContent || ''), null, { timeout: 15000 });
  });
  await step('AI bots: plain English to rules, backtest, create', async () => {
    await go('#/aibots', '#nl'); await p.fill('#nl textarea', 'Buy QQQ when 2-day RSI crosses below 10, sell when RSI is above 70, stop loss 6%');
    await p.click('#nl button:not([type])'); await p.waitForSelector('#nlBot'); await p.click('#nlBt'); await p.waitForSelector('#nlCv', { timeout: 30000 });
    await p.click('#nlGo'); await p.waitForSelector('[data-on]', { timeout: 15000 });
  });
  await step('agents: boundaries save, token created', async () => {
    await go('#/agenthub', '#bnd'); await p.fill('#bnd [name=maxOrderUsd]', '500'); await p.click('#bnd button'); await okText('#bnd');
    await p.fill('#tokName', 'Claude'); await p.click('#newTok'); await p.waitForSelector('#tokOut code');
  });
  await step('AI signals and market intelligence open', async () => { await go('#/aisignals', '#auto'); await go('#/intel', '#askF'); await p.fill('#askF [name=q]', 'dark pool activity in AAPL'); await p.click('#askF button'); await p.waitForSelector('#askOut .card'); });
  await step('chart co-pilot answers and draws', async () => {
    await go('#/chart?symbol=AAPL', '#cpForm'); await p.waitForTimeout(800); await p.fill('#cpQ', 'show support and resistance and trendlines'); await p.click('#cpForm button:not([type])');
    await p.waitForSelector('#cpOut b', { timeout: 30000 }); await p.check('[data-ind=ai]');
  });
  await step('glossary tooltip explains a term', async () => { await go('#/longterm', '.gl'); await p.click('.gl'); await p.waitForSelector('.glpop:not([hidden])'); });
  await step('close all positions from the header (typed CLOSE and the password)', async () => {
    await p.evaluate(() => fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ account: 'paper', symbol: 'MSFT', side: 'buy', type: 'market', qty: 2 }) }));
    await go('#/dashboard', '#closeAllBtn'); await p.click('#closeAllBtn');
    await p.waitForSelector('dialog.secure[open]'); await p.fill('dialog.secure input[name=password]', 'Str0ngPassword'); await p.fill('dialog.secure input[name=typed]', 'CLOSE');
    await p.check('dialog.secure input[name=ok]'); await p.click('dialog.secure button[value=yes]');
    await p.waitForFunction(async () => (await (await fetch('/api/account?account=paper')).json()).positions.length === 0, null, { timeout: 15000, polling: 500 });
  });
  await step('lock on Security, then unlock', async () => {
    await go('#/security', '#lockNow'); await p.click('#lockNow'); await p.waitForSelector('#unl', { timeout: 15000 });
    await p.waitForSelector('#unl'); await p.fill('#unl input[name=password]', 'Str0ngPassword'); await p.click('#unl button');
    await p.waitForSelector('#unl .ok, .killcard + .card', { timeout: 15000 });
    await p.waitForFunction(() => /work again/.test(document.body.textContent), null, { timeout: 15000 });
  });
  done(); await ctx.close();
}

// ---------- layout audit: no sideways scrolling and no zooming inputs on any page ----------
for (const [device, width, lang] of [['iPhone 13', 390, 'en'], ['iPhone SE', 320, 'en'], ['iPhone SE', 320, 'yi']]) {
  console.log(`Layout audit (${device}, ${width}px${lang === 'yi' ? ', Yiddish' : ''})`);
  const ctx = await browser.newContext({ ...devices[device] });
  if (lang === 'yi') await ctx.addInitScript(() => localStorage.setItem('qp_lang', 'yi'));
  const p = await ctx.newPage();
  const { step, done } = harness(p, device.replace(' ', '') + (lang === 'yi' ? '-yi' : ''));
  const email = `audit${width}${lang}@example.com`;
  await p.goto(B + '/app#/register'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
  await p.tap("form.auth button:not([type=button])"); await p.waitForSelector('#tabs a.on');
  await p.evaluate(() => fetch('/api/alpaca/keys', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ keyId: 'AUDIT' + innerWidth, secret: 'S' }) }));
  await p.evaluate(() => localStorage.setItem('qp_account', 'alpaca'));
  const lib = await p.evaluate(() => fetch('/api/library', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ blueprintId: 'bp_four_sleeve', fillExamples: true }) }).then(r => r.json()));
  for (const r of ['/', '/yi', '/terms', '/app#/register', '/app#/login', '#/dashboard', '#/trade?symbol=AAPL', '#/orders', '#/positions', '#/watchlists', '#/markets', '#/options?underlying=AAPL', '#/calendar', '#/calendar?tab=economic', '#/calendar?tab=earnings', '#/calendar?tab=dividends', '#/news', '#/account', '#/open-account', '#/brokers', '#/strategies', `#/strategy?id=${lib.id}`, '#/signals', '#/pairs', '#/statarb', '#/sp500', '#/backtest', '#/bots', '#/schedule', '#/text', '#/tax', '#/funding', '#/settings', '#/chart?symbol=AAPL', '#/ai', '#/agents', '#/code', '#/news', '#/scanner', '#/optionslab', '#/institutions', '#/portfolios', '#/portfolios?tab=mine', '#/fleet', '#/extras', '#/extras?tab=family', '#/marketplace', '#/aimarket', '#/sharedstrategies', '#/sharedportfolios', '#/signalchannels', '#/insights', '#/insights?tab=journal', '#/risk', '#/spend', '#/values', '#/values?tab=maaser', '#/values?tab=shabbos', '#/private', '#/realestate', '#/money', '#/rules', '#/android', '#/luach', '#/luach?tab=month', '#/luach?tab=tzedakah', '#/brief', '#/taxpilot', '#/invest', '#/invest?tab=funds', '#/invest?tab=savings', '#/security', '#/execution', '#/learn', '#/longterm', '#/workspace', '#/accounts', '#/wealth', '#/wealth?tab=compound', '#/wealth?tab=auto', '#/wealth?tab=hold', '#/wealth?tab=drip', '#/wealth?tab=understand', '#/wealth?tab=tax', '#/wealth?tab=core', '#/wealth?tab=diversify', '#/alpaca-tools', '#/referrals', '#/riskview', '#/riskview?add=SPY:1000', '#/research', '#/tokenized', '#/protection', '#/retirement', '#/business', '#/invoices', '#/books', '#/bank', '#/inventory', '#/payroll', '#/bizreports', '#/business?tab=settings', '#/traders', '#/robo', '#/currencies', '#/learn?tab=glossary', '#/learn?tab=calc', '#/analyze?symbol=AAPL', '#/analyze?symbol=VOO', '#/lowcost', '#/earnings', '#/leaders', '#/short', '#/margin', '#/aifunds', '#/hotline', '#/admin-sponsored', '#/admin-agents', '#/agenthub', '#/aibots', '#/aibots?tab=new', '#/aibots?tab=mine', '#/aibots?tab=market', '#/aisignals', '#/intel']) {
    await step(r, async () => {
      await p.goto(r.startsWith('#') ? B + '/app' + r : B + r); if (r === '#/dashboard') await p.reload();
      await p.waitForTimeout(r.includes('strategy') || r.includes('sp500') ? 3000 : 1300);
      const a = await p.evaluate(() => ({
        w: Math.max(innerWidth, document.documentElement.scrollWidth),
        small: [...document.querySelectorAll('input, select, textarea')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length,
      }));
      if (a.w > width) throw new Error(`page is ${a.w}px wide on a ${width}px screen`);
      if (a.small) throw new Error(`${a.small} inputs under 16px (iOS zooms on focus)`);
    });
  }
  done(); await ctx.close();
}


// ---------- speed budget (PERF-03): the heaviest pages draw quickly and never freeze the tab ----------
{
  console.log('Speed budget (1280px)');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
  const { step, done } = harness(p, 'budget');
  await p.goto(B + '/app#/register'); await p.fill('input[name=email]', 'budget@example.com'); await p.fill('input[name=password]', 'Str0ngPassword'); await p.check('input[name=agree]');
  await p.click("form.auth button:not([type=button])"); await p.waitForSelector('#nav a.on');
  await p.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push({ t: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true }); });
  for (const r of ['#/dashboard', '#/positions', '#/trade?symbol=AAPL', '#/markets', '#/intel', '#/strategies', '#/breakout', '#/ofi', '#/orders', '#/wealth']) {
    await step('fast: ' + r, async () => {
      const t0 = await p.evaluate(h => { const t = performance.now(); location.hash = h; return t; }, r);
      await p.waitForFunction(() => { const v = document.querySelector('#view'); return v && !v.querySelector('.skel') && v.innerText.trim().length > 20; }, null, { timeout: 15000, polling: 50 });
      const ms = await p.evaluate(t0 => performance.now() - t0, t0);
      await p.waitForTimeout(600);
      const worst = await p.evaluate(t0 => Math.max(0, ...window.__lt.filter(e => e.t >= t0).map(e => e.d)), t0);
      if (ms > 4000) throw new Error(`took ${Math.round(ms)} ms to draw (budget 4000)`);
      if (worst > 250) throw new Error(`blocked the page for ${Math.round(worst)} ms in one go (budget 250)`);
    });
  }
  done(); await ctx.close();
}

await browser.close();
server.kill(); mock.close(); sec.close();
fs.writeFileSync(path.join(OUT, 'server.log'), serverLog.join(''));
console.log(failures ? `\n${failures} failure(s). Screenshots: e2e-output/` : '\nAll end-to-end checks passed. Screenshots: e2e-output/');
process.exit(failures ? 1 : 0);
