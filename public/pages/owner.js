// Owner pages: Upgrades (business mode, Alpaca and GitHub plans, site version), money
// levers under Money & fees, Admins
// (emails and phones that sign in as admin), and Keys (every environment value, .env import and
// on this server). Admin pages stay in English.
import { md } from './studio.js';
import { yiddishVoice } from './voice-admin.js';
let H;
export function registerOwner(routes, helpers) {
  H = helpers;
  const guard = fn => (view, q) => (H.me()?.role === 'admin' ? fn(view, q) : (location.hash = '#/dashboard'));
  Object.assign(routes, {
    'admin-upgrades': guard(upgrades), 'admin-prices': guard(prices),
    // Older links: business mode and Alpaca plans are now under Upgrades; the money levers under Money & fees.
    'admin-business': guard(() => (location.hash = '#/admin-upgrades?tab=mode')), 'admin-alpaca': guard(() => (location.hash = '#/admin-upgrades?tab=alpaca')),
    'admin-money': guard(async view => { await H.adminPage(view, 'admin-money'); await moneyExtras(view); }), 'admin-phone': guard(phoneLine), 'admin-phoneaccts': guard(phoneAccounts), 'admin-ai': guard(aiPrivacy), 'admin-readme': guard(privateReadme), 'admin-admins': guard(admins), 'admin-keys': guard(keys), 'admin-security': guard(security) });
}

const modeHtml = (mode, ria, doneSteps) => `<div class="card"><h2>Business mode</h2>
    <div class="modes">
      <label class="mode ${mode.adviser ? '' : 'on'}"><input type="radio" name="mode" value="software" ${mode.adviser ? '' : 'checked'}><b>Software only</b> <span class="pill">${mode.adviser ? '' : 'Current'}</span>
        <span class="mu">No investment adviser license needed. Users choose and run their own strategies on their own brokerage accounts. The ready-made strategies and copied signals trade real money only when the user places or approves each order (automatic on paper). You earn from plans, deposit fees, referrals and partner commission, not from their profits.</span></label>
      <label class="mode ${mode.adviser ? 'on' : ''}"><input type="radio" name="mode" value="adviser" ${mode.adviser ? 'checked' : ''}><b>Registered investment adviser</b> <span class="pill">${mode.adviser ? 'Current' : ''}</span>
        <span class="mu">Turn on after your SEC or state registration is approved. Adds the performance fee (a share of new profits above the high-water mark) to every plan, monthly fee assessment and the fee pages, and lets the ready-made strategies and copied signals trade real accounts automatically.</span></label>
    </div>
    <div id="advBox" ${mode.adviser ? '' : 'hidden'}>
      <label>CRD number (from your Form ADV)<input name="crd" placeholder="e.g. 123456" value="${H.esc(ria.crd || '')}"></label>
      <label class="check"><input type="checkbox" name="registered"> The business is registered as an investment adviser, and performance fees go only to qualified clients (SEC Rule 205-3).</label>
    </div>
    <button id="saveMode">Save mode</button><div class="err"></div>
    <p class="mu small-print">Software only is the safe default: Brightolio is a tool, like charting or backtesting software. Keep the wording that way too: no "we will manage your money" and no personal recommendations.</p></div>

  <div class="card"><h2>Upgrade to a registered investment adviser</h2><p class="mu">${doneSteps} of ${ria.steps.length} steps done. Tick each one off as you finish it; switch the mode above when the registration is approved.</p>
    <div class="ob-bar"><i style="width:${Math.round(doneSteps / ria.steps.length * 100)}%"></i></div>
    <div class="riasteps">${ria.steps.map((x, i) => `<label class="check riastep ${x.done ? 'done' : ''}"><input type="checkbox" data-ria="${x.id}" ${x.done ? 'checked' : ''}><span><b>${i + 1}.</b> ${H.esc(x.text)} <a href="${x.link}" target="_blank" rel="noopener">Open ↗</a></span></label>`).join('')}</div></div>`;

// Money & fees: the money levers, referrals, ways the business earns and credits, under the
// overview figures (Admin → Money & fees).
// Stripe: is everything in place for customers to pay, and one button to finish the setup.
async function stripeCard(view) {
  const box = document.createElement('div'); box.className = 'card'; box.id = 'stripeCard';
  const h1 = view.querySelector('h1'); (h1?.nextElementSibling ? h1.nextElementSibling.after(box) : view.prepend(box));
  const draw = async (note = '') => {
    const s = await H.api('/admin/site/stripe').catch(e => ({ error: e.message }));
    const ok = v => (v ? '<span class="pill pos">Done</span>' : '<span class="pill warn">Missing</span>');
    const priceRows = Object.entries(s.prices || {}).map(([k, v]) => `<li>${ok(v)} <code>${H.esc(k)}</code></li>`).join('');
    const ev = s.lastEvent ? `${H.esc(s.lastEvent.type)} · ${new Date(s.lastEvent.at).toLocaleString()}${s.lastEvent.livemode ? '' : ' (test mode)'}` : 'none yet';
    box.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Stripe: plan payments</h2>${s.ready ? '<span class="pill pos">Customers can pay</span>' : s.keySet ? '<span class="pill warn">Setup not finished</span>' : '<span class="pill">Not connected</span>'}</div>
      ${!s.keySet ? '<p>Add <code>STRIPE_SECRET_KEY</code> in Admin → Keys, then come back here.</p>' : `
      <ul class="plain" style="margin:10px 0">
        <li>${ok(s.keySet)} Secret key · <b>${s.mode === 'live' ? 'live mode (real money)' : s.mode === 'test' ? 'test mode (no real money)' : 'mode unknown'}</b>${s.account ? ` · account ${H.esc(s.account.name || s.account.id)}` : ''}</li>
        ${s.account ? `<li>${ok(s.account.chargesEnabled)} Stripe lets this account take payments${s.account.chargesEnabled ? '' : ': finish the account details in the Stripe dashboard (business, bank account, identity)'}</li>` : ''}
        <li>${ok(s.webhookSecret && !s.webhook?.missing)} Webhook <code>${H.esc(s.webhookUrl)}</code>${s.webhook?.status && s.webhook.status !== 'enabled' ? ` (${H.esc(s.webhook.status)})` : ''}${s.webhook?.wrongUrl ? ` <span class="warn">Stripe sends to <code>${H.esc(s.webhook.url)}</code> instead; press the button to fix it.</span>` : ''}${s.webhook?.missingEvents?.length ? ` <span class="warn">Missing events: ${s.webhook.missingEvents.map(H.esc).join(', ')}; press the button to add them.</span>` : ''}</li>
        <li>${ok(s.onPage)} Payment form inside Brightolio${s.onPage ? '' : `: add <code>STRIPE_PUBLISHABLE_KEY</code> (pk_${s.mode === 'live' ? 'live' : 'test'}_…) in Admin → Keys. Until then Stripe's own page opens`}</li>
        <li>${ok(s.portal)} Billing portal (a fallback; members change the card, switch, cancel and get invoices in Plans &amp; billing)</li>
        <li>Plan prices<ul class="plain" style="margin:4px 0 0 18px">${priceRows}</ul></li>
        <li class="mu">Last event received: ${ev}${s.badSignature ? ` · last rejected (bad signature): ${new Date(s.badSignature.at).toLocaleString()}` : ''}</li></ul>
      ${s.error ? `<p class="err">${H.esc(s.error)}</p>` : ''}
      ${/^http:\/\/localhost/.test(s.siteUrl) ? '<p class="err">The site address is not known: set <code>PUBLIC_URL</code> in the server .env to your site\'s https address first.</p>' : ''}
      <p class="mu small-print">“Finish setup” creates (or updates) each plan on sale in Stripe with the prices from Admin → Prices, the webhook for ${s.events.length} events, and the billing portal, and saves their ids here (kept in the database). Running it again changes nothing that is already right. Plan prices come from the site's plan settings.</p>
      <div class="row"><button id="stripeSetup">${s.ready ? 'Check and update' : 'Finish setup'}</button></div><div id="stripeOut" class="mu">${note}</div>`}`;
    const b = box.querySelector('#stripeSetup');
    if (b) H.act(b, async () => { const r = await H.adminUnlocked('/admin/site/stripe/setup', { body: {} }); await draw(`<ul class="plain">${r.report.map(x => `<li>✓ ${H.esc(x)}</li>`).join('')}</ul>${r.saved.length ? `Saved: ${r.saved.map(H.esc).join(', ')}.` : 'Nothing needed saving.'}`); return 'Done'; }, box.querySelector('#stripeOut'));
  };
  await draw();
}
// The growth plan (GROW-01, docs/research/billion-plan.md): six steps, measured from the site's own numbers.
async function planCard(view) {
  const box = document.createElement('div'); box.className = 'card'; box.id = 'growPlan';
  const top = view.querySelector('.pagehead') || view.firstElementChild;
  if (top) top.after(box); else view.prepend(box);
  const money = v => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : H.money(v));
  const draw = p => {
    box.innerHTML = `<div class="dash-ch"><h2>The growth plan</h2><span class="pill">Step ${p.current} of 6</span></div>
      <p class="mu small-print" style="margin-top:0">From ready to take money to a billion-dollar value, measured from the site's own numbers. Ticks are for what only you can do. Nothing here turns a switch on.</p>
      <ol class="plain" style="display:grid;gap:10px;padding:0;margin:0;list-style:none">${p.stages.map(s => `<li class="card" style="margin:0;${s.id === p.current ? 'border-color:var(--accent,#2563eb)' : ''}">
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${s.id}. ${H.esc(s.title)}</b><span class="pill ${s.done ? 'pos' : s.id === p.current ? '' : 'mu'}">${s.done ? 'Done' : s.progress + '%'}</span></div>
        <p class="mu small-print" style="margin:4px 0">${H.esc(s.goal)}</p>
        <div style="height:6px;border-radius:3px;background:var(--line,#e5e7eb);overflow:hidden" role="img" aria-label="${s.progress}% done"><i style="display:block;height:100%;width:${s.progress}%;background:var(--accent,#2563eb)"></i></div>
        ${s.metric ? `<p class="small-print" style="margin:6px 0 0">${H.esc(s.metric.label)}: <b>${s.metric.money ? money(s.metric.now) : s.metric.now.toLocaleString('en-US')}</b> of ${s.metric.money ? money(s.metric.goal) : s.metric.goal.toLocaleString('en-US')}</p>` : ''}
        ${(s.checks || []).map(c => `<div class="small-print" style="margin-top:4px">${/Tick it here/.test(c.how) ? `<label class="chk"><input type="checkbox" data-plan="${H.esc(Object.entries(p.manual || {}).find(([, v]) => v === c.label)?.[0] || '')}" ${c.ok ? 'checked' : ''}> ${H.esc(c.label)}</label>` : `${c.ok ? '✓' : '○'} ${H.esc(c.label)} <span class="mu">· ${H.esc(c.how)}</span>`}</div>`).join('')}</li>`).join('')}</ol>
      <p class="mu small-print">Yearly revenue now ${money(p.value.arr)}. At the 3× to 10× revenue that growing finance apps are often valued at, that is roughly ${money(p.value.low)} to ${money(p.value.high)}: an estimate, not a price anyone has offered. $1M a year is about ${p.membersFor1M.toLocaleString('en-US')} members at $20 a month. The plan: docs/research/billion-plan.md.</p>`;
    box.querySelectorAll('[data-plan]').forEach(c => (c.onchange = async () => { c.disabled = true; try { draw(await H.api('/admin/plan-progress', { method: 'PUT', body: { key: c.dataset.plan, done: c.checked } })); } catch (e) { c.checked = !c.checked; c.disabled = false; alert(e.message); } }));
  };
  try { draw(await H.api('/admin/plan-progress')); } catch (e) { box.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
}
async function moneyExtras(view) {
  await planCard(view);
  await stripeCard(view);
  const [mode, sum, money, ria] = await Promise.all([H.api('/admin/site/mode'), H.api('/admin/summary'), H.api('/admin/site/money'), H.api('/admin/site/ria')]);
  const f = sum.funnel, m = money.settings, st = money.stats, doneSteps = ria.steps.filter(x => x.done).length;
  const ms = [...m.milestones, { at: '', bonus: '' }, { at: '', bonus: '' }].slice(0, Math.max(3, m.milestones.length));
  const el = document.createElement('div');
  el.innerHTML = `<form class="card" id="money"><h2>Money levers</h2>
    <div class="stats">
      <div class="stat"><span>Deposit fees collected</span><b>${H.money(st.depositFees)}</b></div>
      <div class="stat"><span>Partner commission (expected)</span><b>${H.money(st.commissions)}</b></div>
      <div class="stat"><span>Signups from referrals</span><b>${st.referredSignups}</b></div>
      <div class="stat"><span>Referred and paying</span><b>${st.referredPaying}</b></div></div>
    <h3>Deposit service fee</h3>
    <div class="row"><label>Percent of each deposit<input name="depositFeePercent" type="number" step="0.05" min="0" max="5" value="${m.depositFeePercent}"></label>
      <label>Plus a fixed fee ($)<input name="depositFeeFixed" type="number" step="0.25" min="0" max="25" value="${m.depositFeeFixed}"></label>
      <label>Cap per deposit ($, 0 = none)<input name="depositFeeCap" type="number" step="1" min="0" max="1000" value="${m.depositFeeCap}"></label></div>
    <p class="mu small-print">Shown to the customer before they pay. Example on $1,000: <b id="feeEx"></b>. Card rules and some states limit surcharges on credit cards; the fee is charged for the deposit service.</p>
    <h3>Referrals</h3>
    <div class="row"><label>Credit per paying friend ($)<input name="referralCredit" type="number" step="1" min="0" max="500" value="${m.referralCredit}"></label>
      <label>Extra free-trial days for invited friends<input name="friendTrialBonusDays" type="number" step="1" min="0" max="76" value="${m.friendTrialBonusDays}"></label></div>
    <div class="row">${ms.map((x, i) => `<label>Bonus at friends<input name="mAt${i}" type="number" min="1" value="${x.at}"></label><label>Bonus ($)<input name="mBonus${i}" type="number" min="0" value="${x.bonus}"></label>`).join('')}</div>
    <h3>Partner commission (Alpaca Broker API)</h3>
    <div class="row"><label>Type<select name="commissionType">${[['bps', 'Basis points of the order value'], ['notional', 'Dollars per order'], ['qty', 'Dollars per share']].map(([k, t]) => `<option value="${k}" ${m.commissionType === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Amount<input name="commissionValue" type="number" step="0.01" min="0" value="${m.commissionValue}"></label></div>
    <p class="mu small-print">Added to orders in brokerage accounts opened through Brightolio (Broker API); Alpaca collects it and pays it to you as the partner. 0 = off. Commission-free trading sells better, so keep it small (for example 5 bps), and check with Alpaca and a lawyer first: a per-trade fee can raise broker-dealer questions. Cash-interest and other revenue sharing is set in your contract with Alpaca.</p>
    <button>Save money levers</button><div class="err"></div></form>

  <div class="card tablewrap"><h2>Top referrers</h2><table><tr><th>User</th><th>Invited</th><th>Paying</th></tr>${money.leaders.map(l => `<tr><td data-no-tr>${H.esc(l.email)}</td><td>${l.invited}</td><td>${l.paying}</td></tr>`).join('') || '<tr><td colspan="3" class="mu">No referrals yet</td></tr>'}</table>
    <p class="mu small-print">Thank your best referrers personally; a free month of Pro costs you little and brings more friends.</p></div>

  <section class="card" id="crAdm"></section>

  <div class="card"><h2>Ways you earn now</h2><div class="stats">
    <div class="stat"><span>Monthly recurring revenue</span><b class="kpi">${H.money(f.mrr)}</b></div>
    <div class="stat"><span>Annual run rate</span><b>${H.money(f.arr)}</b></div>
    <div class="stat"><span>Paying users</span><b>${f.paying}</b></div>
    <div class="stat"><span>Signup → paying</span><b>${f.conversion}%</b></div></div>
    <div class="levers">${[
      ['Plans', 'Starter is free; every paid plan and credit pack is priced by you in Admin → Prices, with its currency and effective date; yearly is usually about 2 months free.', true],
      ['Free trial', 'Every paid plan starts with a free trial; invited friends get extra days, so they convert more often.', true],
      ['Live trading on every plan', 'Free users trade their own real accounts, so they connect a brokerage early. Automation (bots, webhooks, strategies on real money) is what they upgrade for.', true],
      ['Deposit service fee', `${m.depositFeePercent}%${m.depositFeeFixed ? ' + ' + H.money(m.depositFeeFixed) : ''}${m.depositFeeCap ? `, at most ${H.money(m.depositFeeCap)}` : ''} on card and bank deposits.`, m.depositFeePercent > 0 || m.depositFeeFixed > 0],
      ['Referrals', `${H.money(m.referralCredit)} per paying friend, plus bonuses at ${m.milestones.map(x => x.at).join(', ') || 'no'} friends.`, m.referralCredit > 0],
      ['Partner commission', m.commissionValue > 0 ? `${m.commissionValue} ${({ bps: 'bps', notional: '$ per order', qty: '$ per share' })[m.commissionType]} on Broker API accounts.` : 'Off.', m.commissionValue > 0],
      ['Automatic ready-made strategies on real money', mode.adviser ? 'On: library strategies and copied signals can trade real accounts by themselves.' : 'Paper only in software-only mode (managing real money automatically needs adviser registration). On real accounts users follow them by hand.', mode.adviser],
      ['Performance fee', mode.adviser ? 'On: assessed monthly above each account’s high-water mark.' : 'Off in software-only mode. Turn on registered-adviser mode once licensed.', mode.adviser],
    ].map(([t, d, on]) => `<div class="lever"><span class="dot ${on ? 'on' : ''}"></span><div><b>${t}</b><p class="mu">${d}</p></div></div>`).join('')}</div>
    <h3>Grow revenue</h3><ul class="tips">
      <li>Push the yearly plan: it is paid up front and cancels less.</li>
      <li>Use Admin → Overview: fix the funnel step with the biggest drop first (usually "Connected a brokerage").</li>
      <li>Offer Pro to users who hit their limits; the upgrade prompt opens on every limit.</li>
      <li>Open brokerage accounts for customers inside Brightolio (Broker API): each one can earn partner commission and the revenue share in your Alpaca contract.</li>
    </ul></div>`;
  view.append(el);
  import('./creators-admin.js').then(m => m.creatorsCard(H, H.$('#crAdm', el))).catch(e => { H.$('#crAdm', el).textContent = e.message; }); // GROW-08
  const mf = H.$('#money', view);
  const ex = () => { const p = +mf.depositFeePercent.value || 0, fx = +mf.depositFeeFixed.value || 0, cap = +mf.depositFeeCap.value || 0; let fee = 1000 * p / 100 + (p || fx ? fx : 0); if (cap) fee = Math.min(fee, cap); H.$('#feeEx', view).textContent = H.money(fee); };
  mf.oninput = ex; ex();
  H.act(H.$('button', mf), async () => {
    const v = H.form(mf);
    const milestones = ms.map((_, i) => ({ at: +v['mAt' + i], bonus: +v['mBonus' + i] })).filter(x => x.at > 0 && x.bonus > 0);
    await H.api('/admin/site/money', { method: 'PUT', body: { depositFeePercent: +v.depositFeePercent, depositFeeFixed: +v.depositFeeFixed, depositFeeCap: +v.depositFeeCap, referralCredit: +v.referralCredit, friendTrialBonusDays: +v.friendTrialBonusDays, milestones, commissionType: v.commissionType, commissionValue: +v.commissionValue } });
    H.render.soon(900);
    return 'Saved.';
  });
  creditsCard(view);
}

// The owner's own Alpaca account: Elite, trading plan, market data, options level, high-yield cash.
function alpacaHtml(d) {
  const bar = (v, max) => `<div class="ob-bar"><i style="width:${Math.min(100, Math.round(v / max * 100))}%"></i></div>`;
  const tile = (title, status, body, link, label, on) => `<div class="card aplan"><div class="row" style="justify-content:space-between;align-items:center"><h2>${title}</h2><span class="pill ${on ? 'pos' : ''}">${status}</span></div>${body}<div class="row" style="gap:8px"><a href="${link}" target="_blank" rel="noopener"><button type="button" class="${on ? 'ghost' : ''}">${label}</button></a><button type="button" class="ghost" data-rec="alpaca:${({ 'Alpaca Elite': 'elite', 'Trading plan': 'trading', 'Market data': 'data', Options: 'options', 'High-yield cash': 'cash' })[title]}">I upgraded this</button></div></div>`;
  const dash = 'https://app.alpaca.markets';
  return `<h2>Your Alpaca account</h2>
  ${!d.connected ? '<div class="card"><p class="mu">Connect your own Alpaca account (Brokerages, or ALPACA_KEY_ID / ALPACA_SECRET in Keys) to see where it stands.</p></div>' : d.error ? `<div class="card err">${H.esc(d.error)}</div>` : `
  <p class="mu">Account <b data-no-tr>${H.esc(d.accountNumber || '')}</b> · ${d.live ? 'live' : 'paper'} · equity ${H.money(d.equity)} · net deposits ${H.money(d.netDeposits)}. Alpaca changes these plans in its own dashboard: each button opens it (Home → your account → Plans &amp; Features). After you upgrade there, press <b>I upgraded this</b> to record it (the site version moves up).</p>
  <div class="grid">
    ${tile('Alpaca Elite', d.elite.unlocked ? 'Unlocked' : 'Not enabled', `<p class="mu">Deposit $30,000 or more to unlock Alpaca Elite and its perks.</p><p>Net deposit: <b>${H.money(d.netDeposits)}</b> / $30,000</p>${bar(d.netDeposits, 30000)}`, dash, d.elite.unlocked ? 'See Elite perks' : 'Discover Alpaca Elite', d.elite.unlocked)}
    ${tile('Trading plan', 'Commission-free', '<p class="mu">$30k deposit unlocks the new trading plan. $100k unlocks a lower margin rate, a free market data subscription and white-glove support.</p>' + bar(d.netDeposits, 100000), dash, 'Change trading plan', d.premium.unlocked)}
    ${tile('Market data', H.esc(d.marketData), '<p class="mu">Basic is the free IEX feed. Algo Trader Plus adds the full SIP feed (every US exchange) and more history. After upgrading, set ALPACA_STOCK_FEED=sip in Keys.</p>', dash, d.marketData.startsWith('Algo') ? 'Manage subscription' : 'Upgrade to Algo Trader Plus', d.marketData.startsWith('Algo'))}
    ${tile('Options', d.options.approved ? `Level ${d.options.approved}` : 'Disabled', `<p class="mu">Approved level ${d.options.approved}, trading level ${d.options.trading}. Level 1: covered calls and cash-secured puts. Level 2: buying calls and puts. Level 3: spreads.</p>`, dash, 'Upgrade your options level', d.options.approved >= 3)}
    ${tile('High-yield cash', 'Enroll at Alpaca', '<p class="mu">Interest on uninvested cash (about 3.56% APY at last check, rates change), with FDIC insurance through program banks up to $1,000,000. Terms on Alpaca.</p>', dash, 'Enroll in high-yield cash', false)}
  </div>`}`;
}

// ---------- Upgrades: business mode, Alpaca and GitHub in one place ----------
// Every upgrade asks for the word UPGRADE, and moves the site version up.
const UP_TABS = [['mode', 'Business mode'], ['alpaca', 'Alpaca'], ['github', 'GitHub'], ['history', 'Version history']];
async function upgrades(view, q) {
  const tab = UP_TABS.some(([k]) => k === q?.get('tab')) ? q.get('tab') : 'mode';
  const u = await H.api('/admin/site/upgrades');
  const sub = `<div class="chips" style="margin:6px 0 14px">${UP_TABS.map(([k, t]) => `<a href="#/admin-upgrades?tab=${k}"><button type="button" class="${k === tab ? 'on' : ''}">${t}</button></a>`).join('')}</div>`;
  const last = u.history[0];
  const head = `<h1>Admin</h1>${H.adminTabs('admin-upgrades')}<div class="card upgradehead"><div class="uphead"><div><h2 style="margin:0">Upgrades</h2>
    <p class="mu" style="margin:4px 0 0">Every change to how the business runs, in one place. Each one asks you to confirm, is logged, and moves the site version up.</p></div>
    <div class="ver"><span class="mu">Site version</span><b>${H.esc(u.version)}</b>${last ? `<span class="mu" style="font-size:var(--t-xs)">${H.esc(last.what)} · ${H.date(last.at)}</span>` : ''}</div></div></div>${sub}`;
  const card = (p, current, act) => `<div class="card aplan ${current ? 'cur' : ''}"><div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">${H.esc(p.name)}</h3><span class="pill ${current ? 'pos' : ''}">${current ? 'Current' : p.price ? `$${p.price}/month` : 'Free'}</span></div><p class="mu">${H.esc(p.text)}</p>${current ? '' : act}</div>`;
  let body = '';
  if (tab === 'mode') {
    const ria = await H.api('/admin/site/ria'), doneSteps = ria.steps.filter(x => x.done).length;
    body = modeHtml({ adviser: u.adviser }, ria, doneSteps).replace('<button id="saveMode">Save mode</button>', '<button id="saveMode">Apply business mode</button>');
  } else if (tab === 'alpaca') {
    body = alpacaHtml(await H.api('/admin/site/alpaca-plans'));
  } else if (tab === 'github') {
    const g = u.github;
    body = `<div class="card"><h2>GitHub</h2><p class="mu">${!g.configured ? 'Add GITHUB_TOKEN in Keys to see the current plan.' : g.login ? `Signed in to GitHub as <b data-no-tr>${H.esc(g.login)}</b>${g.plan ? ` · plan: <b>${H.esc(g.plan)}</b>` : ' (GitHub does not show the plan to this token)'}.` : 'GitHub did not answer for GITHUB_TOKEN; check the token in Keys.'} GitHub changes plans on its own billing page; after you switch there, record it here.</p>
      <a href="https://github.com/settings/billing/plans" target="_blank" rel="noopener"><button type="button" class="ghost">Open GitHub billing ↗</button></a></div>
      <div class="grid">${u.githubPlans.map(p => card(p, g.plan === p.id, `<button type="button" data-rec="github:${p.id}">I switched to ${H.esc(p.name)}</button>`)).join('')}</div>`;
  } else {
    body = `<div class="card tablewrap"><h2>Version history</h2><table><tr><th>Version</th><th>Change</th><th>When</th></tr>${u.history.map(h => `<tr><td><b>${H.esc(h.v)}</b></td><td>${H.esc(h.what)}</td><td class="mu">${H.date(h.at)}</td></tr>`).join('') || '<tr><td colspan="3" class="mu">No upgrades yet: the site is at v0.1.</td></tr>'}</table></div>`;
  }
  view.innerHTML = head + body;

  // Applies one upgrade after the password and UPGRADE check.
  const apply = async (payload, title, html) => {
    const ok = await H.secureConfirm({ admin: true, title, html, word: 'UPGRADE', okText: 'Upgrade' });
    if (!ok) return '';
    const r = await H.api('/admin/site/upgrades', { body: { ...payload, ...ok } });
    H.render.soon(900);
    return `Done. The site is now ${r.version}.`;
  };
  if (tab === 'mode') {
    const box = H.$('#advBox', view);
    H.$$('[name=mode]', view).forEach(r => (r.onchange = () => { box.hidden = r.value !== 'adviser' || !r.checked; }));
    H.act(H.$('#saveMode', view), async () => {
      const to = H.$('[name=mode]:checked', view).value;
      if ((to === 'adviser') === u.adviser) return 'That is already the current mode.';
      return apply({ kind: 'mode', to, registered: H.$('[name=registered]', view).checked, crd: H.$('[name=crd]', view).value },
        to === 'adviser' ? 'Switch to registered investment adviser' : 'Switch to software only',
        `<p class="mu">${to === 'adviser' ? 'Turns on the performance fee and lets the ready-made strategies and copied signals trade real accounts by themselves. Only with an approved SEC or state registration.' : 'Turns off the performance fee; ready-made strategies on real accounts go back to approve-each-trade.'}</p>`);
    });
    H.$$('[data-ria]', view).forEach(c => (c.onchange = async () => { await H.api('/admin/site/ria', { method: 'PUT', body: { id: c.dataset.ria, done: c.checked } }); H.render(); }));
  }
  H.$$('[data-rec]', view).forEach(b => H.act(b, () => { const [kind, to] = b.dataset.rec.split(':'); return apply({ kind, to }, `Record: ${b.closest('.aplan')?.querySelector('h2,h3')?.textContent || to}`, '<p class="mu">Records that you made this change in its own dashboard. Nothing is changed there from here.</p>'); }));
}

async function admins(view) {
  const a = await H.api('/admin/site/admins');
  const li = (v, builtIn, kind) => `<li><span data-no-tr dir="ltr">${H.esc(v)}</span> ${builtIn ? `<span class="pill">${builtIn}</span>` : `<button class="small ghost" data-rm-${kind}="${H.esc(v)}">Remove</button>`}</li>`;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-admins')}
  <div class="grid">
    <div class="card"><h2>Admin emails</h2><p class="mu">Signing in with any of these (password, Google or GitHub) opens Admin. To take access away from an account, use <a href="#/admin-users">Users</a> → Remove admin.</p>
      <ul class="adminlist">${a.builtIn.map(e => li(e, 'Owner', 'email')).join('')}${a.fromEnv.filter(e => !a.builtIn.includes(e)).map(e => li(e, 'ADMIN_EMAIL', 'email')).join('')}${a.added.map(e => li(e, '', 'email')).join('')}</ul>
      <form id="addEmail" class="row"><input name="email" type="email" placeholder="name@example.com" required><button>Add admin</button></form><div class="err"></div></div>
    <div class="card"><h2>Admin phones</h2><p class="mu">Sign in with a text-message code from these numbers at <code data-no-tr>/app#/login-phone</code> (not shown on the sign-in page). Needs Twilio for real texts.</p>
      <ul class="adminlist">${a.phones.builtIn.map(p => li(p, 'Owner', 'phone')).join('')}${a.phones.added.map(p => li(p, '', 'phone')).join('')}</ul>
      <form id="addPhone" class="row"><input name="phone" type="tel" placeholder="845 555 1234" required><button>Add phone</button></form><div class="err"></div></div>
  </div>`;
  H.act(H.$('#addEmail button', view), async () => { await H.api('/admin/site/admins', { body: { email: H.form(H.$('#addEmail', view)).email } }); H.render(); });
  H.act(H.$('#addPhone button', view), async () => { await H.api('/admin/site/admins', { body: { phone: H.form(H.$('#addPhone', view)).phone } }); H.render(); });
  H.$$('[data-rm-email]', view).forEach(b => H.act(b, async () => { await H.api('/admin/site/admins?email=' + encodeURIComponent(b.dataset.rmEmail), { method: 'DELETE' }); H.render(); }));
  H.$$('[data-rm-phone]', view).forEach(b => H.act(b, async () => { await H.api('/admin/site/admins?phone=' + encodeURIComponent(b.dataset.rmPhone), { method: 'DELETE' }); H.render(); }));
}

// Admin → Keys: every key the app knows, from the key store on this server (src/core/keystore.js).
// Values are typed into a password field and never come back: the page shows the last 4 characters,
// where each key comes from (Admin, the server .env, or missing), when it changed and by whom.
// Everything here needs a signed-in admin, and is in the audit log.
const SRC = { admin: ['pos', 'Admin'], env: ['', 'Server .env'], missing: ['warn', 'Missing'] };
const NEED = { required: ['neg', 'Required'], recommended: ['warn', 'Recommended'], optional: ['', 'Optional'] };
function keyDialog(k) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'keydlg';
    d.innerHTML = `<form method="dialog"><h2>${k.source === 'admin' ? 'Replace' : 'Add'} <code data-no-tr>${H.esc(k.name)}</code></h2>
      <p class="mu" style="margin-top:0">${H.esc(k.what)}</p>
      ${k.file ? `<label>Choose ${H.esc(k.file)}<input name="file" type="file" required></label><p class="mu small-print" data-fst role="status">Only the content of the file is saved.</p><input name="value" type="hidden">` : `<label>${k.secret ? 'New value (it is not shown again after saving)' : 'Value'}<input name="value" ${k.secret ? 'type="password" autocomplete="new-password"' : 'autocomplete="off"'} spellcheck="false" required data-no-tr ${!k.secret && k.value ? `value="${H.esc(k.value)}"` : ''}></label>`}
      ${k.url ? `<p class="mu small-print">Get one: <a href="${H.safeUrl(k.url)}" target="_blank" rel="noopener">${H.esc(new URL(k.url).host)} ↗</a></p>` : ''}
      <p class="mu small-print">Saved encrypted on this server and live at once, with no restart.${k.source === 'env' ? ' It takes over from the server .env value, which stays as the fallback.' : ''}</p>
      <div class="row" style="justify-content:flex-end;gap:8px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">Save</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { const v = d.querySelector('[name=value]').value; resolve(d.returnValue === 'yes' && v ? v : null); d.remove(); };
    // A key that is a file (OWN-23): read here, checked by the server when it is saved.
    const f = d.querySelector('[name=file]');
    if (f) {
      const st = d.querySelector('[data-fst]'), v = d.querySelector('[name=value]'), yes = d.querySelector('[value=yes]'); let n = 0; yes.disabled = true;
      f.onchange = async () => {
        const x = f.files[0], my = ++n; let bad = '', t = ''; v.value = ''; yes.disabled = true; st.className = 'mu small-print'; st.textContent = ''; if (!x) return;
        if (x.size > 15000) bad = 'That file is too big to be a key file.'; else try { t = await x.text(); JSON.parse(t); } catch { bad = "That file can't be read as a .json key file."; }
        if (my !== n) return; if (bad) { st.className = 'err'; st.textContent = bad; return; }
        v.value = t; yes.disabled = false; st.textContent = `${x.name} is ready to save.`;
      };
    }
    d.showModal(); setTimeout(() => d.querySelector(f ? '[name=file]' : '[name=value]').focus(), 30);
  });
}
async function keys(view) {
  const d = await H.adminUnlocked('/admin/keys');
  const when = t => (t ? new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
  const row = k => `<tr data-k="${H.esc(k.name)}" data-search="${H.esc((k.name + ' ' + k.what).toLowerCase())}">
    <td data-label="Key"><code data-no-tr>${H.esc(k.name)}</code><div class="mu small">${H.esc(k.what)}</div>${k.url ? `<a class="small" href="${H.safeUrl(k.url)}" target="_blank" rel="noopener">Get one ↗</a>` : ''}</td>
    <td data-label="Needed"><span class="pill ${NEED[k.need][0]}">${NEED[k.need][1]}</span></td>
    <td data-label="From"><span class="pill ${SRC[k.source][0]}">${SRC[k.source][1]}</span>${k.alsoInEnv ? '<div class="mu small">also in .env</div>' : ''}</td>
    <td data-label="Value" data-no-tr>${k.source === 'missing' ? '<span class="mu">-</span>' : k.file ? "File saved" : k.secret ? `<code>••••${H.esc(k.last4)}</code>` : `<code>${H.esc(k.value)}</code>`}</td>
    <td data-label="Changed">${k.changedAt ? `${when(k.changedAt)}<div class="mu small" data-no-tr>${H.esc(k.changedBy || '')}</div>` : '<span class="mu">-</span>'}</td>
    <td data-label="Check">${k.tested ? `<span class="pill ${k.tested.ok ? 'pos' : k.tested.ok === false ? 'neg' : ''}" title="${H.esc(k.tested.message || '')}">${k.tested.ok ? 'OK' : k.tested.ok === false ? 'Failed' : 'Unclear'}</span><div class="mu small">${when(k.tested.at)}</div>` : '<span class="mu">-</span>'}</td>
    <td data-label="" class="keyacts">${k.envOnly ? '<span class="mu small">Server .env only</span>' : `<button class="small" data-set>${k.source === 'admin' ? 'Replace' : 'Add'}</button>
      ${k.testable && k.source !== 'missing' ? '<button class="small ghost" data-test>Test</button>' : ''}
      ${k.source === 'admin' ? '<button class="small ghost" data-copy title="Also write it into the server .env, so it survives a database restore">Copy to .env</button><button class="small ghost danger" data-del>Remove</button>' : ''}`}</td></tr>`;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-keys')}
  <div class="card"><h2 style="margin-top:0">Keys</h2>
    <p class="mu" style="margin-top:0">Every key lives on this server, encrypted with ENCRYPTION_KEY. A key saved here works at once (no restart); without one, the server .env value applies. Values are never shown again after saving.</p>
    <div class="stats"><div class="stat"><span>Set in Admin</span><b>${d.counts.admin}</b></div><div class="stat"><span>From the server .env</span><b>${d.counts.env}</b></div><div class="stat"><span>Not set</span><b>${d.counts.missing}</b></div><div class="stat"><span>Needed and missing</span><b class="${d.missing.length ? 'neg' : 'pos'}">${d.missing.length}</b></div></div>
    ${(d.warnings || []).map(w => `<p class="banner warn" role="status">${H.esc(w)}</p>`).join('')}
    ${d.missing.length ? `<p class="banner warn">Missing: ${d.missing.map(m => `<code data-no-tr>${H.esc(m.name)}</code>${m.need === 'required' ? ' (required)' : ''}`).join(', ')}</p>` : ''}
    <div class="row" style="gap:8px;align-items:center"><input id="kq" type="search" placeholder="Find a key (name or what it does)" aria-label="Find a key" style="flex:1;min-width:200px">
      <label class="chk"><input type="checkbox" id="kmiss"> Only missing</label></div>
    <p class="mu small-print">Changing a key is written to the audit log and sends you a notification. "Copy to .env" also writes it into the server .env, so it survives restoring an older database.</p></div>
  ${d.groups.map(g => `<div class="card tablewrap keygroup"><h2>${H.esc(g.name)} <span class="mu small">${g.keys.filter(k => k.source !== 'missing').length} of ${g.keys.length} set</span></h2>
    <table class="keys stack"><thead><tr><th>Key</th><th>Needed</th><th>From</th><th>Value</th><th>Changed</th><th>Check</th><th></th></tr></thead><tbody>${g.keys.map(row).join('')}</tbody></table></div>`).join('')}
  <form class="card" id="addKey"><h2>Add another key</h2><p class="mu" style="margin-top:0">Any setting name in capitals (A–Z, 0–9, _).</p><div class="row"><input name="key" placeholder="NAME_IN_CAPITALS" aria-label="Key name" data-no-tr autocomplete="off"><input name="value" type="password" autocomplete="new-password" placeholder="Value" aria-label="Value" data-no-tr><button>Add</button></div><div class="err"></div></form>`;
  const find = () => { const q = H.$('#kq', view).value.trim().toLowerCase(), miss = H.$('#kmiss', view).checked;
    for (const tr of H.$$('tr[data-k]', view)) tr.hidden = (q && !tr.dataset.search.includes(q)) || (miss && !/Missing/.test(tr.querySelector('[data-label=From]').textContent));
    for (const c of H.$$('.keygroup', view)) c.hidden = !H.$$('tr[data-k]', c).some(tr => !tr.hidden); };
  H.$('#kq', view).oninput = find; H.$('#kmiss', view).onchange = find;
  const byName = n => d.groups.flatMap(g => g.keys).find(k => k.name === n);
  const go = (sel, fn) => H.$$(sel, view).forEach(b => H.act(b, () => fn(byName(b.closest('tr').dataset.k), b)));
  go('[data-set]', async k => { const v = await keyDialog(k); if (!v) return ''; await H.adminUnlocked('/admin/keys/' + k.name, { method: 'PUT', body: { value: v, rotate: k.source === 'admin' } }); H.render.soon(600); return `Saved ${k.name}.`; });
  go('[data-test]', async k => { const r = await H.adminUnlocked(`/admin/keys/${k.name}/test`, { body: {} }); H.render.soon(1200); if (r.ok === false) throw new Error(r.message); return r.message; });
  go('[data-copy]', async k => (await H.adminUnlocked(`/admin/keys/${k.name}/copy-env`, { body: {} })).message);
  go('[data-del]', async k => { if (!confirm(`Remove ${k.name} from Admin?${k.alsoInEnv ? ' The server .env value applies again.' : ' The feature that uses it stops working.'}`)) return ''; await H.adminUnlocked('/admin/keys/' + k.name, { method: 'DELETE' }); H.render(); return ''; });
  H.act(H.$('#addKey button', view), async () => { const f = H.form(H.$('#addKey', view)), n = f.key.trim().toUpperCase(); if (!n || !f.value) throw new Error('Enter a name and a value'); await H.adminUnlocked('/admin/keys/' + n, { method: 'PUT', body: { value: f.value } }); H.render.soon(600); return `Saved ${n}.`; });
}

// Phone line (IVR): settings, what callers hear, the Twilio links and the call log.
const LOGNAMES = { hotline_call: 'Call', hotline_order: 'Order', hotline_cancel_all: 'Cancel all orders', hotline_close_all: 'Close all positions', hotline_pin_failed: 'Wrong PIN', hotline_signup: 'Account opened by phone', hotline_ai: 'Asked the assistant', hotline_settings: 'Settings changed' };
async function phoneLine(view) {
  const d = await H.api('/admin/site/phone'), s = d.settings, c = d.counts;
  const tree = `Welcome: "${s.greeting}"
  New number → 1 open a free account (all on the call: caller-ID check or a call-back, then a 4-digit PIN)
  ▸ 1 Paper trading   ▸ 2 Live trading${s.freePaper ? ' (free plan: paper only)' : ''}
Main menu
  ▸ 1 Account info   ▸ 2 Positions   ▸ 3 Market clock   ▸ 4 Place a trade
  ▸ 5 Cancel open orders (PIN)   ▸ 6 Close ALL positions (confirm + PIN)
  ▸ 7 Ask the assistant (when AI is on)${s.yiddish ? '   ▸ 8 Yiddish / English' : ''}   ▸ 9 Switch paper/live   ▸ 0 Hang up
Trade
  ▸ Pick a stock: ${s.tickers.map((t, i) => `${i + 1} ${t}`).join(', ')}
  ▸ 1 buy / 2 sell ▸ shares + # (up to ${Number(s.maxQty).toLocaleString()}) ▸ 1 confirm / 2 cancel ▸ PIN ▸ market order`;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-phone')}
  <div class="card"><h2>Phone line</h2>
    <div class="stats"><div class="stat"><span>Number</span><b data-no-tr>${H.esc(d.number || 'not set')}</b></div><div class="stat"><span>Calls (30 days)</span><b>${c.hotline_call || 0}</b></div>
      <div class="stat"><span>Orders by phone</span><b>${c.hotline_order || 0}</b></div><div class="stat"><span>Accounts opened</span><b>${c.hotline_signup || 0}</b></div><div class="stat"><span>Wrong PINs</span><b class="${c.hotline_pin_failed ? 'neg' : ''}">${c.hotline_pin_failed || 0}</b></div></div>
    ${d.twilio ? '' : '<p class="banner">Twilio is not set up: add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM in <a href="#/admin-keys">Keys</a>.</p>'}
    <p class="${d.signed ? 'mu' : 'banner err'}">${d.signed ? '✓ Every request is checked against Twilio\'s signature (TWILIO_AUTH_TOKEN), so nobody else can drive the menus.' : 'Without TWILIO_AUTH_TOKEN the server refuses phone-line requests in production.'}</p>
    ${d.publicUrl ? '' : '<p class="banner">Set PUBLIC_URL in Keys: the signature check uses it, and it must match the address Twilio calls.</p>'}
    <p class="mu small-print">In Twilio → Phone Numbers → your number → Voice: "A call comes in" → Webhook (POST) <code data-no-tr>${H.esc(d.voiceUrl)}</code>, Call status changes → <code data-no-tr>${H.esc(d.statusUrl)}</code>. Messaging → <code data-no-tr>${H.esc(d.smsUrl)}</code>.</p></div>
  <form class="card" id="ivrf"><h2>Settings</h2>
    <label class="check"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> Phone line on</label>
    <label class="check"><input type="checkbox" name="allowSignup" ${s.allowSignup ? 'checked' : ''}> New callers can open a free account by phone</label>
    <label class="check"><input type="checkbox" name="freePaper" ${s.freePaper ? 'checked' : ''}> Free-plan callers may use the paper menu (you pay the call minutes)</label>
    <label>Greeting<input name="greeting" maxlength="200" value="${H.esc(s.greeting)}"></label>
    <label>Stocks for keys 1 to 9 (in order)<input name="tickers" value="${H.esc(s.tickers.join(', '))}" data-no-tr></label>
    <div class="row"><label>Most shares per order<input name="maxQty" type="number" min="1" max="10000" value="${s.maxQty}"></label>
      <label>Voice<select name="voice">${['Polly.Joanna', 'Polly.Matthew', 'Polly.Salli', 'Polly.Joey', 'woman', 'man'].map(v => `<option ${v === s.voice ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <button>Save</button><div class="err"></div></form>
  <div id="yiv"></div>
  <div class="card"><h2>What callers hear</h2><pre class="ivrtree" data-no-tr>${H.esc(tree)}</pre>
    <p class="mu small-print">Safety: a PIN on every action that changes an account, an extra confirmation before closing everything, ${Number(s.maxQty).toLocaleString()} shares at most per order, the account's own risk rules on every order, and the call ends after 3 wrong PINs (the owner of the number gets a text).</p></div>
  <div class="card tablewrap"><h2>Call log</h2><table><tr><th>When</th><th>What</th><th>Account</th><th>Details</th><th>From</th></tr>
    ${d.log.map(l => `<tr><td>${new Date(l.at).toLocaleString()}</td><td>${H.esc(LOGNAMES[l.event] || l.event)}</td><td data-no-tr>${H.esc(l.email || '-')}</td><td data-no-tr class="mu" style="font-size:var(--t-xs)">${H.esc(l.detail ? JSON.stringify(l.detail).slice(0, 120) : '')}</td><td data-no-tr>${H.esc(l.ip || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="mu">No calls yet</td></tr>'}</table></div>`;
  const f = H.$('#ivrf', view);
  H.act(H.$('button', f), async () => {
    await H.api('/admin/site/phone', { method: 'PUT', body: { enabled: f.enabled.checked, allowSignup: f.allowSignup.checked, freePaper: f.freePaper.checked, greeting: f.greeting.value, tickers: f.tickers.value, maxQty: f.maxQty.value, voice: f.voice.value } });
    H.render.soon(600); return 'Saved';
  });
  yiddishVoice(H.$('#yiv', view), H, s).catch(e => { H.$('#yiv', view).innerHTML = `<p class="err">${H.esc(e.message)}</p>`; });
}

// AI & privacy: which AI crawlers may read the public site, what AI tools may say about it, and
// what the app's own assistant may send to its AI provider.
async function aiPrivacy(view) {
  const [d, pw, st] = await Promise.all([H.api('/admin/site/ai'), H.api('/admin/site/pnlwhy'), H.api('/admin/ai/status')]), s = d.settings;
  const A = st.active, W = st.webhook, when = t => (t ? new Date(t).toLocaleString() : '-');
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-ai')}
  <div class="card" id="aiActive"><h2>Active AI provider</h2>
    ${st.warnings.map(w => `<p class="banner warn" role="status">${H.esc(w)}</p>`).join('')}
    <p class="mu" style="margin-top:0">The provider the app tries first. <b>Automatic</b> lets the app pick the best free one first. A change applies at once, with no restart.</p>
    <div class="row" style="gap:8px;align-items:end;flex-wrap:wrap">
      <label>Active provider<select id="aiActSel" data-no-tr>${[{ id: 'auto', name: 'Automatic (free first)' }, ...A.providers].map(p => `<option value="${H.esc(p.id)}" ${p.id === A.setting ? 'selected' : ''}>${H.esc(p.name)}</option>`).join('')}</select></label>
      <button type="button" id="aiActSave">Save</button><button type="button" class="ghost" id="aiActTest">Test the active provider</button><button type="button" class="ghost" id="aiChatTest">Test the chat</button>
    </div>
    <p class="mu small-print">Now in use: <b data-no-tr>${H.esc(A.inUse?.name || 'none')}</b>${A.inUse?.model ? ` <span data-no-tr>(${H.esc(A.inUse.model)})</span>` : ''}. If it fails, the next provider with a key answers.</p>
    <div id="aiActOut" role="status"></div>
    <div id="aiChatOut" role="status"></div>
    <h3>OpenAI webhook</h3>
    <p class="mu small-print">Enter this address in OpenAI's dashboard (Settings → Webhooks) and paste its signing secret into Keys as OPENAI_WEBHOOK_SECRET. OpenAI can send a test event from that page: it should appear below as the last event.</p>
    <table class="slim"><tr><th>Address</th><td><code data-no-tr>${H.esc(W.url)}</code></td></tr>
      <tr><th>Signing secret</th><td>${W.secretSet ? 'Set' : '<b class="neg">Not set</b>'}</td></tr>
      <tr><th>Last event</th><td>${W.lastEvent ? `${H.esc(W.lastEvent.type)} · ${H.esc(when(W.lastEvent.at))}` : 'None yet. Send a test event from OpenAI.'}</td></tr>
      <tr><th>Last signature refused</th><td>${W.lastBadSignature ? `${H.esc(W.lastBadSignature.reason)} · ${H.esc(when(W.lastBadSignature.at))}` : 'None'}</td></tr>
      <tr><th>Failures</th><td>${W.failures ? `${W.failures.count}: ${H.esc(W.failures.last)}` : 'None'}</td></tr></table>
    ${W.recent.length ? `<details><summary>Recent events (${W.recent.length})</summary><div class="tablewrap"><table class="slim"><tr><th>When</th><th>Event</th><th>Result</th></tr>${W.recent.map(e => `<tr><td>${H.esc(when(e.received_at))}</td><td data-no-tr>${H.esc(e.type)}</td><td>${H.esc(e.status)}${e.error ? ` · ${H.esc(e.error)}` : ''}</td></tr>`).join('')}</table></div></details>` : ''}
  </div>
  <div class="card" id="aiTest"><h2>The AI the app uses</h2>
    <p class="mu" style="margin-top:0">${d.ai ? `In use now: <b>${H.esc(d.ai.name)}</b> <span class="mu" data-no-tr>(${H.esc(d.ai.model)})</span>. When it fails, the next provider that has a key answers instead.` : 'No AI key is set. Add GEMINI_API_KEY (free at aistudio.google.com/apikey), GROQ_API_KEY, OPENROUTER_API_KEY or ANTHROPIC_API_KEY in <a href="#/admin-keys">Keys</a>.'}</p>
    <button type="button" id="aiTestB">Test the AI now</button><div id="aiTestOut"></div></div>
  <form class="card" id="pwf"><h2>AI P/L analysis on Home</h2>
    <p class="mu" style="margin-top:0">A box on every user's Home that explains what moved their profit or loss today: the market, their sectors, each holding and its news. It runs on the AI above; with none, a plain summary of the same numbers.</p>
    <label class="check"><input type="checkbox" name="on" ${pw.on ? 'checked' : ''}> Show it on Home</label>
    <p class="mu small-print">Refreshes by itself at most this often (minutes). Refreshing sooner costs ${pw.cost} credit${pw.cost === 1 ? '' : 's'} (set with the other credit prices in Money &amp; fees).</p>
    <div class="row">${['free', 'pro', 'elite', 'ultimate'].map(k => `<label>${({ free: 'Starter', pro: 'Pro', elite: 'Elite', ultimate: 'Ultimate' })[k]}<input type="number" min="5" max="10080" name="${k}" value="${pw.every[k]}"></label>`).join('')}</div>
    <button>Save</button><div class="err"></div></form>
  <div class="card"><h2>Where AI tools get information about Brightolio</h2>
    <ul class="tips">
      <li><b>The public website</b> (homepage, Terms, Privacy, Risk): AI crawlers such as Google's for Gemini read public pages. Block or allow each one below; the setting is published as <a href="/robots.txt" target="_blank" rel="noopener">robots.txt</a> and as a "no AI" header on every page.</li>
      <li><b>The code on GitHub</b>: <code data-no-tr>${H.esc(d.repo)}</code> is ${d.repoPublic === true ? '<b class="neg">public</b>: anyone, AI crawlers included, can read the code, the README and its history. Make it private in GitHub → Settings → General → Danger zone → Change visibility (GitHub Pages for a private repository needs a paid GitHub plan).' : d.repoPublic === false ? '<b class="pos">private</b>.' : 'public or private (add GITHUB_TOKEN in Keys to check here). If it is public, anyone can read the code, the README and its history.'}</li>
      <li><b>The app itself</b> (accounts, Admin, the API, webhooks) is never open to crawlers: ${d.privatePaths.map(p => `<code data-no-tr>${H.esc(p)}</code>`).join(' ')}. Signing in is always required.</li>
      <li>Blocking stops new reading. What a crawler took before stays with that company until it refreshes its data; Google lets site owners ask for removal in Search Console.</li></ul></div>
  <form class="card" id="aif"><h2>AI crawlers</h2>
    <div class="tablewrap"><table><tr><th>Company</th><th>Crawlers</th><th>Allowed to read the public pages</th></tr>
    ${Object.entries(d.crawlers).map(([k, c]) => `<tr><td><b>${H.esc(c.name)}</b>${c.note ? `<div class="mu" style="font-size:var(--t-xs)">${H.esc(c.note)}</div>` : ''}</td><td class="mu" style="font-size:var(--t-xs)" data-no-tr>${H.esc(c.agents.join(', '))}</td><td><label class="switch"><input type="checkbox" name="allow_${k}" aria-label="Allow ${H.esc(c.name)}" ${s.allow[k] ? 'checked' : ''}><i></i></label></td></tr>`).join('')}</table></div>
    <label class="check"><input type="checkbox" name="search" ${s.search ? 'checked' : ''}> Search engines (Google Search, Bing) may list the public pages</label>
    <h3>What AI tools may say (llms.txt)</h3>
    <label class="check"><input type="checkbox" name="llmsOn" ${s.llmsOn ? 'checked' : ''}> Publish this short description at <code data-no-tr>/llms.txt</code> for AI tools</label>
    <textarea name="llms" rows="3" aria-label="What AI tools may say (llms.txt)" maxlength="2000">${H.esc(s.llms)}</textarea>
    <p class="mu small-print">Only this text, nothing else. Emails, phone numbers and keys are removed from it automatically.</p>
    <h3>The app's AI assistant</h3>
    <p class="mu">Provider now: <b data-no-tr>${H.esc(d.ai ? d.ai.name : 'none set up')}</b>${d.ai?.free ? ' <span class="pill warn">free tier</span> Free tiers (for example Google Gemini\'s) may use what they receive to improve their products.' : ''}</p>
    <p class="mu">Always removed before anything is sent: email addresses, phone numbers, card and account numbers, and keys.</p>
    <label>Account figures (balances, positions) may go to the AI<select name="accountData">
      <option value="private" ${s.accountData === 'private' ? 'selected' : ''}>Only to providers that do not train on it (Claude or your own model)</option>
      <option value="never" ${s.accountData === 'never' ? 'selected' : ''}>Never</option>
      <option value="always" ${s.accountData === 'always' ? 'selected' : ''}>Always, free tiers included</option></select></label>
    <button>Save</button><div class="err"></div></form>
  <div class="card"><h2>robots.txt now</h2><pre class="ivrtree" data-no-tr id="robots">${H.esc(d.robots)}</pre></div>`;
  { const f = H.$('#pwf', view); H.act(f.querySelector('button'), async () => { await H.api('/admin/site/pnlwhy', { method: 'PUT', body: { on: f.on.checked, every: Object.fromEntries(['free', 'pro', 'elite', 'ultimate'].map(k => [k, +f[k].value])) } }); return 'Saved.'; }); }
  H.act(H.$('#aiChatTest', view), async () => {
    // Each AI provider with a key, asked the same tiny question as the chat, from this server: plain words, no key, no reply text.
    const r = await H.api('/admin/ai/diagnose', { body: {} });
    H.$('#aiChatOut', view).innerHTML = r.lines.length
      ? `<p class="mu small-print">Checked ${H.esc(r.at.replace('T', ' ').slice(0, 19))} UTC. Active setting: <b data-no-tr>${H.esc(r.active)}</b>.</p><ul class="tips">${r.providers.map(p => `<li class="${p.chat?.ok ? 'ok' : 'err'}"><b>${H.esc(p.name)}</b>: ${p.chat?.ok ? `the chat answered in ${p.chat.ms} ms` : `the chat failed. ${H.esc(p.chat?.reason || 'unknown')}${p.chat?.message ? ` <span class="mu small-print">(${H.esc(p.chat.message)})</span>` : ''}`}${p.models && !p.models.ok ? `<br><span class="mu small-print">Its model list: ${H.esc(p.models.text || 'failed')}.</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="banner err">No AI provider has a key yet. Add one in Keys.</p>';
    return '';
  });
  H.act(H.$('#aiActSave', view), async () => {
    const r = await H.api('/admin/ai/active', { body: { value: H.$('#aiActSel', view).value } });
    H.$('#aiActOut', view).innerHTML = `<p class="banner ok">Saved. The active provider is now ${H.esc(r.active)}.</p>`;
    return '';
  });
  H.act(H.$('#aiActTest', view), async () => {
    const r = await H.api('/admin/site/ai/test', { body: {} });
    const want = H.$('#aiActSel', view).value;
    const row = r.results.find(x => x.id === (want === 'auto' ? r.active?.provider : want)) || r.results[0];
    H.$('#aiActOut', view).innerHTML = row
      ? (row.ok ? `<p class="banner ok">${H.esc(row.name)} answered in ${row.ms} ms: "${H.esc(row.text || '')}"</p>` : `<p class="banner err">${H.esc(row.name)} did not answer: ${H.esc(row.error || 'no answer')}</p>`)
      : '<p class="banner err">No provider has a key yet. Add one in Keys.</p>';
    return '';
  });
  H.act(H.$('#aiTestB', view), async () => {
    const r = await H.api('/admin/site/ai/test', { body: {} });
    const hint = e => /API key not valid|API_KEY_INVALID|invalid api key|401|403/i.test(e) ? 'The key is wrong or was deleted: make a new one and save it in Keys (no spaces).' : /quota|exhausted|429/i.test(e) ? 'The free quota is used up for now; it refills (per minute and per day), or add a second provider.' : /not found|404|not supported/i.test(e) ? 'This model is not open to the key; the app now picks one that is.' : /location|region|country/i.test(e) ? 'Google does not offer the free Gemini API in the server\'s region; use Groq or OpenRouter as well.' : '';
    H.$('#aiTestOut', view).innerHTML = (r.results.length ? `<div class="tablewrap"><table class="slim"><tr><th>Provider</th><th>Model</th><th>Result</th><th class="num">Time</th></tr>${r.results.map(x => `<tr><td><b>${H.esc(x.name)}</b></td><td data-no-tr>${H.esc(x.model || '-')}</td><td>${x.ok ? `<span class="pill pos">works</span> <span class="mu">${H.esc(x.text)}</span>` : `<span class="pill warn">failed</span> <span data-no-tr>${H.esc(x.error)}</span>${hint(x.error) ? `<div class="mu small-print">${hint(x.error)}</div>` : ''}`}</td><td class="num">${(x.ms / 1000).toFixed(1)} s</td></tr>`).join('')}</table></div>` : '<p class="err">No AI key is set.</p>')
      + (r.gemini?.models ? `<p class="mu small-print">Gemini models this key can use: <span data-no-tr>${r.gemini.models.map(H.esc).join(', ')}</span>. To choose one, set GEMINI_MODEL in Keys.</p>` : r.gemini?.error ? `<p class="mu small-print">Gemini: <span data-no-tr>${H.esc(r.gemini.error)}</span></p>` : '')
      + (r.provider ? `<p class="mu small-print">AI_PROVIDER is set to <code data-no-tr>${H.esc(r.provider)}</code>; that provider goes first.</p>` : '');
    return '';
  });
  const f = H.$('#aif', view);
  H.act(H.$('button', f), async () => {
    const allow = Object.fromEntries(Object.keys(d.crawlers).map(k => [k, f['allow_' + k].checked]));
    const r = await H.api('/admin/site/ai', { method: 'PUT', body: { allow, search: f.search.checked, llmsOn: f.llmsOn.checked, llms: f.llms.value, accountData: f.accountData.value } });
    H.$('#robots', view).textContent = r.robots; return 'Saved';
  });
  aiUsageCard(view);
}
// AI usage and caps (AI-01, src/ai/usage.js): what each provider was used for today and this month, and the
// monthly cap of each one billed per use ($0 = off; the free providers answer instead). Last on the page: it
// loads after the rest. A change is audited.
async function aiUsageCard(view) {
  const el = document.createElement('div'); el.className = 'card'; el.id = 'aiUsage'; view.append(el);
  const tok = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
  const usd = n => '$' + (n < 1 && n > 0 ? n.toFixed(4) : n.toFixed(2));
  const STATE = { free: ['Free', ''], off: ['Off: cap $0', 'warn'], capped: ['Cap reached', 'neg'], on: ['On', 'pos'] };
  const draw = u => {
    const paid = u.providers.filter(p => p.paid);
    el.innerHTML = `<h2>AI usage and caps</h2>
      <p class="mu" style="margin-top:0">Calls, tokens and estimated spend per provider (${H.esc(u.month)}). Providers billed per use stay off until you give them a monthly cap; then the app stops using them when the cap is reached, and the free providers answer instead. Spend is an estimate from the rates below, not a bill.</p>
      <div class="tablewrap" tabindex="0" role="region" aria-label="AI usage"><table class="slim"><tr><th>Provider</th><th>State</th><th class="num">Calls today</th><th class="num">Calls this month</th><th class="num">Tokens in / out</th><th class="num">Spend this month</th><th class="num">Refused at cap</th></tr>
      ${u.providers.map(p => `<tr><td>${H.esc(p.name)}</td><td><span class="pill ${STATE[p.state][1]}">${STATE[p.state][0]}</span></td><td class="num">${p.today.calls}</td><td class="num">${p.month.calls}</td><td class="num">${tok(p.month.input)} / ${tok(p.month.output)}</td><td class="num">${p.paid ? `${usd(p.month.cost)} of ${usd(p.cap)}` : 'free'}</td><td class="num">${p.month.blocked}</td></tr>`).join('')}</table></div>
      <form id="aiUseF"><h3>Monthly caps and rates</h3><p class="mu small-print">Rates are US dollars per million tokens. Claude Opus 5.5 is $4 in and $20 out. OpenAI and xAI depend on the model your key uses: until you enter their real rates, a high placeholder makes the cap stop them early. Grok also needs its AI team cap (AI team → Work status).</p>
      <div class="tablewrap"><table class="slim"><tr><th>Provider</th><th>Monthly cap ($)</th><th>In, $ per 1M</th><th>Out, $ per 1M</th></tr>
      ${paid.map(p => `<tr><td>${H.esc(p.name)}${p.rate.set ? '' : ' <span class="mu small-print">(default rate)</span>'}</td><td><input name="cap_${p.id}" type="number" min="0" max="100000" step="1" value="${p.cap}" aria-label="${H.esc(p.name)} monthly cap"></td><td><input name="in_${p.id}" type="number" min="0" max="1000" step="0.01" value="${p.rate.in}" aria-label="${H.esc(p.name)} input rate"></td><td><input name="out_${p.id}" type="number" min="0" max="1000" step="0.01" value="${p.rate.out}" aria-label="${H.esc(p.name)} output rate"></td></tr>`).join('')}</table></div>
      <button type="button" id="aiUseSave">Save caps and rates</button> <span class="mu small-print">${u.changedAt ? `Last changed ${H.esc(new Date(u.changedAt).toLocaleString())}${u.changedBy ? ' by ' + H.esc(u.changedBy) : ''}.` : 'Never changed: every cap is $0.'}</span><div id="aiUseOut" role="status"></div></form>`;
    H.act(H.$('#aiUseSave', el), async () => {
      const f = H.$('#aiUseF', el), body = { caps: {}, rates: {} };
      for (const p of paid) { body.caps[p.id] = +f['cap_' + p.id].value; if (+f['in_' + p.id].value !== p.rate.in || +f['out_' + p.id].value !== p.rate.out) body.rates[p.id] = { in: +f['in_' + p.id].value, out: +f['out_' + p.id].value }; }
      if (paid.some(p => body.caps[p.id] > p.cap) && !confirm('Raising a cap lets the app spend up to that amount a month on that provider. Continue?')) return '';
      draw(await H.adminUnlocked('/admin/ai/usage', { method: 'PUT', body })); return '';
    }, H.$('#aiUseOut', el));
  };
  try { draw(await H.api('/admin/ai/usage')); } catch (e) { el.innerHTML = `<h2>AI usage and caps</h2><p class="err">${H.esc(e.message)}</p>`; }
}

// Private README: the full project guide, kept encrypted in the database and shown only here. The
// public README.md on GitHub is a separate public description and is never replaced by this text.
async function privateReadme(view, q) {
  const [d, dr] = await Promise.all([H.api('/admin/site/readme'), H.api('/admin/site/drive').catch(() => null)]);
  const dq = new URLSearchParams(location.hash.split('?')[1] || '').get('drive');
  const text = d.text;
  const when = t => (t ? new Date(t).toLocaleString() : 'never');
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-readme')}
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2>Private README</h2>
    <span class="pill">Preview · kept up to date by the code</span></div>
    <p class="mu" style="margin-top:0">Only admins see this: admin files, setup, legal information and integrations, and business information. It is put in order again at every push (repeated lines and sections taken out, the parts that come with the code refreshed), so it is shown to read, not to edit. Last put in order ${when(d.updatedAt)}.</p>
    ${text ? '' : `<p class="banner">Nothing saved yet. <button type="button" class="small" id="rmImport">Load the full guide</button> brings in the last full README (commit <code data-no-tr>${H.esc(d.fullRef.slice(0, 7))}</code>).</p>`}
    <div id="rmView" class="readme" data-no-tr data-keep-setup></div>
    <div class="row" style="margin-top:10px"><button type="button" class="ghost" id="rmDown">Download PDF</button></div><div class="err"></div></div>
  <div class="card" id="rmDrive"><h2>Google Drive</h2>
    ${dq ? `<p class="${dq === 'connected' ? 'banner' : 'banner err'}">${dq === 'connected' ? 'Google Drive is connected.' : H.esc(dq)}</p>` : ''}
    <p class="mu" style="margin-top:0">Saves the private README to your Google Drive as a PDF with page numbers at the bottom of every page. Later saves update the same file (Drive keeps the earlier versions). Brightolio can only see the files it saved itself.</p>
    ${!dr?.ready ? '<p class="banner">Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <a href="#/admin-keys">Keys</a> (the same Google app as "Sign in with Google").</p>'
      : dr.connected ? `<div class="row"><button type="button" id="rmDriveSave">Save to Drive</button>${dr.link ? ` <a href="${H.esc(dr.link)}" target="_blank" rel="noopener"><button type="button" class="ghost">Open in Drive ↗</button></a>` : ''} <button type="button" class="ghost small" id="rmDriveOff">Disconnect</button></div>
        <p class="mu small-print">${dr.savedAt ? 'Last saved ' + new Date(dr.savedAt).toLocaleString() + '.' : 'Not saved yet.'}</p>`
      : `<a href="/oauth/google-drive/start"><button type="button">Connect Google Drive</button></a>
        <p class="mu small-print">One-time: in Google Cloud Console → APIs & Services → Credentials → your OAuth client, add <code data-no-tr>${H.esc(dr.redirectUri)}</code> to Authorized redirect URIs, and enable the Google Drive API.</p>`}
    <div class="err"></div></div>
  <div class="card"><h2>Public README</h2><p class="mu" style="margin-top:0">The README on GitHub (<code data-no-tr>${H.esc(d.repo)}</code>) is a separate, public description written for Google and AI search: what Brightolio does, its features and common questions. It never contains this private README; a check after every push fails if it mentions admin, setup, keys, business figures or Yiddish Labs.</p></div>`;
  const ta = { value: text };
  H.$('#rmView', view).innerHTML = md(text);
  // The two sections built from the board change with every board update: live content, not figures (the page gate).
  // (The README's headings are drawn as bold lines, p.mdh with their level in data-h; it looked for h2 before and found none.)
  const isTop = n => n?.matches?.('p.mdh') && +n.dataset.h <= 2;
  for (const h of H.$$('#rmView p.mdh', view).filter(x => +x.dataset.h === 2 && /^(Active work|Admin setup, most important first)$/.test(x.textContent.trim()))) {
    const box = document.createElement('div'); box.dataset.noFig = ''; h.before(box);
    for (let n = h; n && !(n !== h && isTop(n));) { const next = n.nextElementSibling; box.append(n); n = next; }
  }
  // A PDF of the README, with page numbers at the bottom.
  H.$('#rmDown', view).onclick = async e => {
    const err = H.$('.err', e.target.closest('.card')); err.textContent = '';
    const r = await fetch('/api/admin/site/readme/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: '{}' });
    if (!r.ok) { err.textContent = (await r.json().catch(() => ({}))).error || 'Could not make the PDF'; return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'Brightolio private README.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (H.$('#rmImport', view)) H.act(H.$('#rmImport', view), async () => { await H.api('/admin/site/readme/import', { body: {} }); H.render.soon(600); return 'Loaded'; });
  if (H.$('#rmDriveSave', view)) H.act(H.$('#rmDriveSave', view), async () => {
    const r = await H.api('/admin/site/readme/drive', { body: {} });
    H.render.soon(1500); return `Saved to Drive (${r.pages} pages).`;
  });
  if (H.$('#rmDriveOff', view)) H.$('#rmDriveOff', view).onclick = async () => { if (confirm('Disconnect Google Drive?')) { await H.api('/admin/site/drive/disconnect', { body: {} }); H.render(); } };
}

// Credits (Admin → Business mode): monthly allowance per plan, what each extra costs, the packs
// for sale, usage in the last 30 days, and a gift to one user.
async function creditsCard(view) {
  const d = await H.api('/admin/site/credits').catch(() => null);
  if (!d || !document.body.contains(view)) return;
  const c = d.config, el = document.createElement('div');
  el.innerHTML = `<form class="card" id="crf"><h2>Credits</h2>
    <p class="mu" style="margin-top:0">Every plan gets credits each month (unused ones do not roll over); users buy packs for more. Bought credits never expire. Last 30 days: ${d.used.map(u => `${H.esc(d.labels[u.kind] || u.kind)} ${u.n}`).join(' · ') || 'no use yet'} · sold ${Number(d.sold30).toLocaleString()} credits.</p>
    <h3>Monthly credits by plan</h3><div class="row">${Object.entries(c.monthly).map(([k, v]) => `<label>${({ free: 'Starter', pro: 'Pro', elite: 'Elite', ultimate: 'Ultimate' })[k] || k}<input name="m_${k}" type="number" min="0" value="${v}"></label>`).join('')}</div>
    <h3>Cost in credits</h3><div class="row">${Object.entries(c.costs).map(([k, v]) => `<label>${H.esc(d.labels[k] || k)}<input name="c_${k}" type="number" min="0" value="${v}"></label>`).join('')}</div>
    <h3>Packs for sale</h3>${c.packs.map((p, i) => `<div class="row"><label>Credits<input name="p${i}_credits" type="number" min="1" value="${p.credits}"></label><span class="mu small-print">Price: ${p.price > 0 ? H.esc(new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency || 'USD' }).format(p.price)) : 'not set'} (<a href="#/admin-prices">Admin → Prices</a>)</span><input type="hidden" name="p${i}_id" value="${H.esc(p.id)}"></div>`).join('')}
    <button>Save credits</button><div class="err"></div></form>
  <form class="card" id="crg"><h2>Give credits</h2><div class="row"><label>User email<input name="email" type="email" required></label><label>Credits<input name="credits" type="number" min="1" value="500"></label><label>Note<input name="memo" value="Thank you!"></label></div><button>Give credits</button><div class="err"></div></form>`;
  view.append(...el.children);
  const f = H.$('#crf', view), g = H.$('#crg', view);
  H.act(H.$('button', f), async () => {
    const v = H.form(f);
    await H.api('/admin/site/credits', { method: 'PUT', body: { monthly: Object.fromEntries(Object.keys(c.monthly).map(k => [k, v['m_' + k]])), costs: Object.fromEntries(Object.keys(c.costs).map(k => [k, v['c_' + k]])), packs: c.packs.map((p, i) => ({ id: v[`p${i}_id`], credits: v[`p${i}_credits`] })) } });
    return 'Saved';
  });
  H.act(H.$('button', g), async () => { await H.api('/admin/site/credits/grant', { body: H.form(g) }); return 'Credits given'; });
}

// Phone & text accounts: everyone who opened an account by calling the hotline or by text, where
// each one stands, and the switches for new sign-ups by phone and by text.
async function phoneAccounts(view) {
  const d = await H.api('/admin/phone-accounts');
  const when = t => (t ? new Date(t).toLocaleDateString() : '-'), yes = (ok, t) => `<span class="pill ${ok ? 'pos' : 'warn'}">${t}</span>`;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-phoneaccts')}
  <div class="card"><h2 style="margin-top:0">Accounts opened by phone and by text</h2>
    <div class="stats"><div class="stat"><span>All</span><b>${d.totals.all}</b></div><div class="stat"><span>By text</span><b>${d.totals.text}</b></div><div class="stat"><span>By phone call</span><b>${d.totals.phone}</b></div><div class="stat"><span>No email yet</span><b>${d.totals.noEmail}</b></div><div class="stat"><span>No password yet</span><b>${d.totals.noPassword}</b></div></div>
    <form id="paSet" style="margin-top:12px"><label class="chk"><input type="checkbox" name="text" ${d.settings.text ? 'checked' : ''}> New people can open an account by text message</label>
      <label class="chk"><input type="checkbox" name="phone" ${d.settings.phone ? 'checked' : ''}> New callers can open an account on the phone line</label>
      <button class="small">Save</button><span class="ok"></span><div class="err"></div></form></div>
  <div class="card tablewrap"><table><tr><th>Opened</th><th>How</th><th>Phone</th><th>Email</th><th>Sign-in</th><th>Plan</th><th>Brokerage</th><th>Last activity</th><th></th></tr>
  ${d.accounts.map(a => `<tr data-id="${a.id}"><td>${when(a.openedAt)}</td><td>${a.how === 'text' ? 'Text' : 'Phone call'}</td><td data-no-tr dir="ltr">${H.esc(a.phone || '-')}${a.phone && !a.phoneVerified ? ' <span class="pill warn">not verified</span>' : ''}</td>
    <td data-no-tr dir="ltr">${a.email ? H.esc(a.email) : '<span class="mu">none</span>'}</td><td>${yes(a.hasPassword, a.hasPassword ? 'Password set' : 'No password')} ${a.hasPin ? yes(true, 'PIN') : ''}</td>
    <td>${H.esc(a.plan)}${a.planStatus ? ` <span class="mu">${H.esc(a.planStatus)}</span>` : ''}</td><td>${a.brokerage ? H.esc(a.brokerage) : '<span class="mu">-</span>'}</td><td>${when(a.lastActivity)}</td>
    <td class="nowrap">${a.email ? `${a.hasPassword ? '' : '<button class="small ghost" data-act="password-email">Send password link</button> '}<button class="small ghost" data-act="unlink">Remove phone</button>` : '<button class="small ghost" data-act="email">Add email</button>'}</td></tr>`).join('') || '<tr><td colspan="9" class="mu">No accounts opened by phone or text yet.</td></tr>'}
  </table></div><div class="err" id="paErr"></div>
  <p class="mu small-print">To delete an account or see its money, open <a href="#/admin-users">Users</a>. Phone line settings (greeting, voice, tickers) are in <a href="#/admin-phone">Phone line</a>; the conversations are in <a href="#/admin-comms">Calls, texts &amp; email</a>.</p>`;
  const f = H.$('#paSet', view);
  H.act(H.$('button', f), async () => { await H.api('/admin/phone-accounts/settings', { method: 'PUT', body: { text: f.text.checked, phone: f.phone.checked } }); return 'Saved'; }, H.$('.ok', f));
  H.$$('[data-act]', view).forEach(b => (b.onclick = async () => {
    const id = b.closest('tr').dataset.id, act = b.dataset.act, err = H.$('#paErr', view); err.textContent = '';
    let body = {};
    if (act === 'email') { const email = prompt('The customer\'s email address (a link to choose a password is sent to it):'); if (!email) return; body = { email }; }
    if (act === 'unlink' && !confirm('Remove the phone from this account? Texts and calls from that number will no longer reach it.')) return;
    b.disabled = true;
    try { await H.api(`/admin/phone-accounts/${id}/${act}`, { body }); H.render(); } catch (e) { b.disabled = false; err.textContent = e.message; }
  }));
}

// ---------- Admin → Security: "Require two-factor sign-in" (src/core/mfa-policy.js) ----------
// Off by default. A change is logged.
// Admin → Prices: the owner enters every plan and credit price, its currency and the date it takes effect.
// Nothing is priced until then (src/billing/prices.js); a change is audited.
const PRICE_LABELS = { 'plan:pro:month': 'Pro, monthly', 'plan:pro:year': 'Pro, yearly', 'plan:elite:month': 'Elite, monthly', 'plan:elite:year': 'Elite, yearly', 'plan:ultimate:month': 'Ultimate, monthly', 'plan:ultimate:year': 'Ultimate, yearly', 'plan:institutional:month': 'Institutional, from (a month)' };
async function prices(view) {
  const d = await H.adminUnlocked('/admin/prices');
  const fmt = p => (p ? new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency }).format(p.amount) : '—');
  const day = t => new Date(t).toLocaleDateString(), label = i => PRICE_LABELS[i] || (i.startsWith('credits:') ? `Credit pack ${i.slice(8)}` : i);
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-prices')}
  <div class="card"><h2>Prices</h2><p class="mu" style="margin-top:0">You set every price here, in its currency, with the date it takes effect. A plan or credit pack without a price shows "Price not set yet" and can't be bought. Stripe stays in test mode until you switch it live; after a change, run Money & fees → Stripe → Finish setup so test checkout uses the new price.</p>
    <div class="tablewrap" tabindex="0" role="region" aria-label="Prices"><table><thead><tr><th>What</th><th>Price now</th><th>Since</th><th>Next change</th></tr></thead><tbody>${d.prices.map(p => `<tr><td>${H.esc(label(p.item))}</td><td data-no-fig>${H.esc(fmt(p.current))}${!p.current && !p.upcoming.length && d.suggested?.[p.item] ? ` <button type="button" class="small ghost" data-sug="${H.esc(p.item)}">Fill in ${H.esc(fmt(d.suggested[p.item]))}</button>` : ''}</td><td data-no-fig>${p.current ? H.esc(day(p.current.effectiveAt)) : '—'}</td><td data-no-fig>${p.upcoming.length ? H.esc(`${fmt(p.upcoming[0])} from ${day(p.upcoming[0].effectiveAt)}`) : '—'}</td></tr>`).join('')}</tbody></table></div></div>
  <form class="card" id="priceForm"><h2>Set a price</h2>
    <div class="row"><label>What<select name="item">${d.prices.map(p => `<option value="${H.esc(p.item)}">${H.esc(label(p.item))}</option>`).join('')}</select></label>
      <label>Price<input name="amount" type="number" min="0.01" step="0.01" required></label>
      <label>Currency<select name="currency">${d.currencies.map(c => `<option>${c}</option>`).join('')}</select></label>
      <label>Takes effect<input name="effective" type="date" value="${new Date().toISOString().slice(0, 10)}" required></label></div>
    <p class="mu small-print">A price takes effect at the start of that day (UTC). Members on a plan keep the price Stripe charges them until their subscription changes.</p>
    <button>Save price</button> <span class="ok" role="status"></span><div class="err" role="alert"></div></form>
  <div class="card" id="stripeLive"><h2>Stripe live</h2><p class="mu" style="margin-top:0">${d.stripeLive ? '<b>On:</b> with a live Stripe key, checkout charges real money.' : '<b>Off:</b> only Stripe test keys work, so nothing is charged. A live key is refused until you switch this on.'}</p>
    <label class="chk"><input type="checkbox" id="stripeLiveOn" ${d.stripeLive ? 'checked' : ''}> Charge real money through Stripe</label><div class="err" role="alert"></div></div>`;
  const sl = H.$('#stripeLiveOn', view);
  sl.onchange = async () => {
    if (sl.checked && !confirm('Switch Stripe to live? With a live key, checkout will charge real money at the prices above.')) { sl.checked = false; return; }
    try { await H.api('/admin/prices/stripe-live', { method: 'PUT', body: { on: sl.checked } }); await prices(view); } catch (err) { sl.checked = !sl.checked; H.$('#stripeLive .err', view).textContent = err.message; }
  };
  const f = H.$('#priceForm', view);
  H.$$('[data-sug]', view).forEach(b => (b.onclick = () => { const s = d.suggested[b.dataset.sug]; f.item.value = b.dataset.sug; f.amount.value = s.amount.toFixed(2); f.currency.value = s.currency; H.$('.ok', f).textContent = 'Filled in, not saved yet. Once saved, the website offers it too.'; H.$('button', f).focus(); }));
  f.onsubmit = async e => {
    e.preventDefault(); H.$('.err', f).textContent = '';
    const v = H.form(f);
    try { await H.api('/admin/prices', { body: { item: v.item, amount: +v.amount, currency: v.currency, effectiveAt: Date.parse(v.effective + 'T00:00:00Z') } }); await prices(view); H.$('#priceForm .ok', view).textContent = 'Saved.'; }
    catch (err) { H.$('.err', f).textContent = err.message; }
  };
}
async function security(view) {
  const d = await H.adminUnlocked('/admin/security/mfa-policy');
  const p = d.policy, when = t => (t ? new Date(t).toLocaleString() : '');
  const noAdmin = !d.admins.withFactor;
  view.innerHTML = `<div class="pagehead"><h1>Security</h1><p class="mu" style="margin:4px 0 0">Sign-in security for every account.</p></div>
  <form class="card" id="mfaForm"><h2>Two-factor sign-in (2FA) for users <span class="pill ${p.required ? 'warn' : ''}">${p.required ? 'Required' : 'Optional'}</span></h2>
    <div role="radiogroup" aria-label="Two-factor sign-in" style="display:grid;gap:8px">
      <label class="chk"><input type="radio" name="mode" value="optional" ${p.required ? '' : 'checked'}> <span><b>Optional.</b> Users choose. Sign-in asks for a code only if they turned it on.</span></label>
      <label class="chk"><input type="radio" name="mode" value="required" ${p.required ? 'checked' : ''}> <span><b>Required.</b> Users must set up an authenticator app or a passkey to keep using the app.</span></label></div>
    <div class="row" id="mfaWho" ${p.required ? '' : 'hidden'}>
      <label>Who it applies to<select name="scope">${Object.entries(d.scopes).map(([k, v]) => `<option value="${k}" ${p.scope === k ? 'selected' : ''}>${H.esc(v)}</option>`).join('')}</select></label>
      <label>Days to set it up<input name="graceDays" type="number" min="0" max="90" value="${p.graceDays}"></label>
    </div>
    <p class="mu small-print" id="mfaHow" ${p.required ? '' : 'hidden'}>During those days, users see a banner with "Set up now". After that, they must set it up before using the app. New users get the same number of days from the day they join. The set-up page always stays open.</p>
    ${noAdmin ? '<p class="mu small-print">No admin has two-factor or a passkey yet. You can require it for users now; to require it for admins too, set one up for your own account first (Security page).</p>' : `<p class="mu small-print">${d.admins.withFactor} of ${d.admins.admins} admins have two-factor or a passkey.</p>`}
    <button>Save</button> <span class="ok" role="status"></span><div class="err" role="alert"></div>
    <p class="mu small-print">${p.changedAt ? `Last changed by ${H.esc(p.changedBy || 'an admin')} on ${H.esc(when(p.changedAt))}.` : 'Never changed: optional by default.'}</p>
  </form>
  <div class="card"><h2>Changes</h2>${d.log.length ? `<ul class="plain">${d.log.map(l => { let x = {}; try { x = JSON.parse(l.detail || '{}'); } catch {} return `<li>${H.esc(when(l.at))} · ${H.esc(l.email || 'admin')} · ${x.required ? `required (${H.esc(d.scopes[x.scope] || x.scope)}, ${x.graceDays} days to set it up)` : 'optional'}</li>`; }).join('')}</ul>` : '<p class="mu">No changes yet.</p>'}</div>`;
  // Legal gates: switches for the parts that move real money or sell trade ideas; off until the owner turns one on (no sign-off step since 2026-12-09).
  const lg = await H.api('/admin/security/legal-gates').catch(() => null);
  if (lg) {
    // GROW-05: everything a lawyer needs in one printable page, read live from the app.
    view.insertAdjacentHTML('beforeend', `<div class="card" id="legalPacket"><h2>Review packet for your lawyer</h2>
      <p class="mu" style="margin-top:0">One page with every switch and its state today, what each legal gate covers, the open questions from the legal review notes, and the disclosures visitors see. Print it or save it as a PDF to share. It changes nothing.</p>
      <div class="row"><a class="btn" href="/api/admin/legal-packet?format=html" target="_blank" rel="noopener">Open the packet</a><button type="button" class="ghost" id="packetPrint">Print it</button></div></div>`);
    H.$('#packetPrint', view).onclick = () => { const w = window.open('/api/admin/legal-packet?format=html', '_blank'); if (w) w.addEventListener('load', () => w.print(), { once: true }); };
    view.insertAdjacentHTML('beforeend', `<div class="card" id="legalGates"><h2>Legal gates</h2>
      <p class="mu" style="margin-top:0">Switches for parts of Brightolio that move real money or sell trade ideas. Each one is <b>off</b> until you turn it on here; no separate sign-off is needed. Turning one on or off is written to the log below. With a switch off, paper trading, paper copies, copies you approve trade by trade, free sharing and every member's own orders keep working.</p>
      <ul class="plain">${lg.gates.map(g => `<li style="margin-bottom:10px"><label class="chk"><input type="checkbox" data-gate="${H.esc(g.id)}" ${g.on ? 'checked' : ''}> <b>${H.esc(g.title)}</b> <span class="pill ${g.on ? 'warn' : ''}">${g.on ? 'On' : 'Off'}</span>${g.ownerOnly ? ' <span class="pill">Owner only</span>' : ''}</label>
        <div class="mu small-print" data-no-fig>${H.esc(g.what)} Review item ${H.esc(g.review)}${g.rows.length ? `; registry rows ${H.esc(g.rows.join(', '))}` : ''}.${g.changedAt ? ` Last changed ${H.esc(when(g.changedAt))}.` : ''}</div>${g.id === 'playBilling' ? '<button type="button" class="small ghost" id="playCheck">Check Google Play</button><div id="playCheckOut" aria-live="polite"></div>' : ''}</li>`).join('')}</ul>
      ${lg.adviser ? '' : '<p class="mu small-print">Copy trading and the performance fee also need registered-adviser mode (Admin → Upgrades → Business mode), which is off.</p>'}
      <div class="err" role="alert"></div></div>`);
    const box = H.$('#legalGates', view), pc = H.$('#playCheck', box);
    if (pc) pc.onclick = async () => {
      const out = H.$('#playCheckOut', box); pc.disabled = true; out.innerHTML = '<p class="mu small-print">Asking Google…</p>';
      try { const r = await H.api('/admin/security/play-check', { fresh: true }); out.innerHTML = `<ul class="plain">${r.steps.map(s => `<li><span class="pill ${s.ok === true ? 'ok' : s.ok === false ? 'bad' : 'warn'}">${s.ok === true ? 'Works' : s.ok === false ? 'Fix' : 'To do'}</span> <b>${H.esc(s.name)}</b><div class="mu small-print">${H.esc(s.text)}</div></li>`).join('')}</ul><p class="small-print">${r.ready ? 'Everything works. You can turn the switch on.' : 'Leave the switch off until every line says Works.'}</p>`; }
      catch (e) { out.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
      pc.disabled = false;
    };
    H.$$('[data-gate]', box).forEach(c => (c.onchange = async () => {
      H.$('.err', box).textContent = '';
      if (c.checked && !confirm('Turn this on? It affects real money for members.')) { c.checked = false; return; }
      try { await H.api('/admin/security/legal-gates/' + c.dataset.gate, { method: 'PUT', body: { on: c.checked } }); await security(view); }
      catch (err) { c.checked = !c.checked; H.$('.err', box).textContent = err.message; }
    }));
  }
  // AIM-02: the AI Portfolio Manager with real money: its limit, and the button that stops all of it.
  const am = await H.api('/admin/aim').catch(() => null);
  if (am) {
    const at = H.$('#legalGates', view) || view.lastElementChild, draw = (v, msg = '') => {
      H.$('#aimAdmin', view)?.remove(); at.insertAdjacentHTML('afterend', `<div class="card" id="aimAdmin"><h2>AI Portfolio Manager with real money <span class="pill ${v.stopped ? 'bad' : v.on ? 'warn' : ''}">${v.stopped ? 'All AI trading stopped' : v.on ? 'Switch on' : 'Switch off'}</span></h2>
        <p class="mu" style="margin-top:0">The switch "AI Portfolio Manager with real money" is above, in Legal gates. ${v.page ? '' : '<b>Members also need the switch "AI Portfolio Manager", which is off.</b> '}Now: ${v.running} running in ${v.accounts} account${v.accounts === 1 ? '' : 's'} of ${v.members} member${v.members === 1 ? '' : 's'}, ${H.money(v.invested)} invested, ${v.openOrders} open order${v.openOrders === 1 ? '' : 's'}.</p>
        <form id="aimCap" class="row"><label>The most it may manage in one account, in percent<input name="cap" type="number" inputmode="decimal" min="${v.limits.min}" max="${v.limits.max}" step="0.5" value="${v.cap}" required></label><button>Save</button></form>
        <p class="mu small-print">A lower limit counts at once: on the next trading day it sells down to it.</p>
        <div class="row">${v.stopped ? '<button type="button" id="aimGoOn">Let AI trading go on</button>' : '<button type="button" class="danger" id="aimStopAll">Stop all AI trading now</button>'}</div>
        <p class="mu small-print">Stopping cancels every open AI order, real and simulated. It sells nothing.</p><div class="ok" role="status">${H.esc(msg)}</div><div class="err" role="alert"></div></div>`);
      const b = H.$('#aimAdmin', view), act = async (fn, ok) => { H.$('.err', b).textContent = ''; try { const r = await fn(); draw(r, r.failed ? `Stopped. ${r.failed} account${r.failed === 1 ? '' : 's'} did not answer; canceling there is tried again every few minutes while the market is open.` : ok); } catch (e) { H.$('.err', b).textContent = e.message; } };
      H.$('#aimCap', b).onsubmit = e => { e.preventDefault(); act(() => H.api('/admin/aim/cap', { method: 'PUT', body: { cap: +e.target.cap.value } }), 'Saved.'); };
      const s = H.$('#aimStopAll', b), g = H.$('#aimGoOn', b); if (s) s.onclick = () => act(() => H.api('/admin/aim/stop', { body: {} }), 'Stopped. Every open order was canceled.'); if (g) g.onclick = () => act(() => H.api('/admin/aim/go', { body: {} }), 'AI trading goes on.');
    }; draw(am);
  }
  const f = H.$('#mfaForm', view), need = () => f.mode.value === 'required';
  H.$$('[name=mode]', f).forEach(r => (r.onchange = () => { H.$('#mfaWho', f).hidden = H.$('#mfaHow', f).hidden = !need(); }));
  f.onsubmit = async e => {
    e.preventDefault(); H.$('.err', f).textContent = ''; H.$('.ok', f).textContent = '';
    try {
      await H.api('/admin/security/mfa-policy', { method: 'PUT', body: { required: need(), scope: f.scope.value, graceDays: +f.graceDays.value } });
      await security(view); H.$('#mfaForm .ok', view).textContent = 'Saved.';
    } catch (err) { H.$('.err', f).textContent = err.message; }
  };
}
