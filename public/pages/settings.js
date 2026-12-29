// Settings (#/settings), with the tax settings card.
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
let h, routes, $, $$, EVENT_LABELS, LANGS, PREFS, RICH_STATES, act, api, chartSeen, currentLang, date, esc, form, helpOn, isPaid, money, refreshMe, render, setCalm, setLang, setTheme, showRecoveryCodes, toastsOn, unlockLabel;
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, $$, EVENT_LABELS, LANGS, PREFS, RICH_STATES, act, api, chartSeen, currentLang, date, esc, form, helpOn, isPaid, money, refreshMe, render, setCalm, setLang, setTheme, showRecoveryCodes, toastsOn, unlockLabel } = kit);
}
// Settings → Taxes: state, filing status and income set the rates automatically each year.
async function taxSettings(f) {
  const d = await api('/taxrates'), p = d.profile, r = d.rates;
  const pc = x => (x * 100).toFixed(x * 100 % 1 ? 2 : 0) + '%';
  $('#taxBox', f).innerHTML = `<div class="row"><label>State<select name="state"><option value="">Pick…</option>${d.states.map(s => `<option ${s === p.state ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>City (optional)<input name="city" value="${esc(p.city || '')}"></label></div>
    <div class="row"><label>Filing status<select name="filing">${Object.entries(d.filing).map(([k, t]) => `<option value="${k}" ${k === p.filing ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Yearly income before deductions ($)<input name="income" type="number" min="0" step="1000" value="${p.income || ''}"></label></div>
    <label class="check"><input type="checkbox" name="auto" ${p.auto !== false ? 'checked' : ''}> Set my rates automatically and update them every January</label>
    ${r ? `<div class="stats">${['Federal bracket', 'Long-term gains', 'State', 'Net investment income tax'].map((k, i) => `<div class="stat"><span>${k}</span><b>${[pc(r.federal), pc(r.longTerm), pc(r.stateRate), r.niit ? '3.8%' : 'None'][i]}</b></div>`).join('')}</div>
      <p class="mu small-print">${r.year} ${r.estimated ? 'rates estimated from last year\'s tables indexed for inflation (the official tables are added when the IRS publishes them)' : 'IRS tables'}; standard deduction ${money(r.standardDeduction)}. ${esc(r.stateNote)}. Estimates for planning, not tax advice.</p>` : ''}
    <div id="manualTax" ${p.auto !== false && p.state ? 'hidden' : ''}><div class="row"><label>Federal bracket (manual)<select name="bracket">${[0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37].map(b => `<option value="${b}" ${b === h.me().taxBracket ? 'selected' : ''}>${b * 100}%</option>`).join('')}</select></label><label>State rate % (manual)<input name="stateTax" type="number" step="0.1" value="${(h.me().stateTax * 100).toFixed(2)}"></label></div></div>
    <button>Save</button><div class="err"></div>`;
  f.auto.onchange = () => ($('#manualTax', f).hidden = f.auto.checked);
  act($('button', f), async () => {
    const v = form(f);
    if (v.auto) { if (!v.state) throw new Error('Pick your state'); await api('/taxrates', { method: 'PUT', body: { state: v.state, city: v.city, filing: v.filing, income: +v.income, auto: true } }); }
    else { if (v.state) await api('/taxrates', { method: 'PUT', body: { state: v.state, city: v.city, filing: v.filing, income: +v.income, auto: false } }); await api('/tax/settings', { body: { bracket: +v.bracket, stateTax: v.stateTax / 100 } }); }
    await refreshMe(); setTimeout(() => taxSettings(f), 300); return 'Saved';
  });
}

// BTOOL-01: the member's own Telegram chat. The card shows only while Telegram is available.
async function telegramCard(el) {
  const draw = d => {
    if (!d?.available || !el?.isConnected) return; el.hidden = false;
    el.innerHTML = `<h2>Telegram</h2><p class="mu">${d.linked ? `Linked to ${esc(d.name || 'your chat')}. Send HELP there for the list of commands.` : 'Ask for prices, set alerts and check your accounts in a Telegram chat, with the same commands as by text.'}</p>
      ${d.linked ? '<button type="button" class="ghost" id="tgOff">Unlink</button>' : '<button type="button" id="tgOn">Link Telegram</button>'}<div id="tgGo"></div><div class="err"></div>
      <p class="mu small-print">${d.hasPin ? 'Orders need' : 'To place orders, set a trading PIN in the Phone card first. Orders need'} your PIN. A real order is sent only after you review it and confirm. We delete your message with the PIN from the chat when Telegram lets us. Bot chats are not end-to-end encrypted, so Telegram can read them.</p>`;
    if (d.linked) act($('#tgOff', el), async () => { draw(await api('/telegram/link', { method: 'DELETE' })); return ''; });
    else act($('#tgOn', el), async () => {
      const r = await api('/telegram/link', { body: {} });
      $('#tgGo', el).innerHTML = `<p><a class="btn" href="${String(r.url).startsWith('https://t.me/') ? esc(r.url) : '#'}" target="_blank" rel="noopener noreferrer">Open Telegram and tap Start</a></p><p class="mu small-print">The link works once, for ${+r.minutes} minutes. Do not share it.</p><button type="button" class="ghost" id="tgDone">I tapped Start</button>`;
      act($('#tgDone', el), async () => { const n = await api('/telegram'); if (!n.linked) throw new Error('Not linked yet. Tap Start in Telegram, then try again.'); draw(n); return ''; });
      return '';
    });
  };
  draw(await api('/telegram').catch(() => null));
}
export function registerSettings(own, kit) {
  setup(kit);
  // ---------- settings ----------
  own.settings = async view => {
    const [integ, sessions, log] = await Promise.all([api('/integrations'), api('/auth/sessions'), api('/auth/audit')]);
    // Accounts created with Google have no password until they add one; they are not asked to type anything.
    const pw = h.me().hasPassword, confirmField = (what, id) => pw ? `<label>Password to ${what}<input type="password" id="${id}" autocomplete="current-password"></label>` : '';
    view.innerHTML = `<h1>Settings</h1>
    <div class="grid masonry">
      <div class="card" id="helpCard"><h2>Help for beginners</h2><label class="chk"><input type="checkbox" id="helpT" ${helpOn() ? 'checked' : ''}> Show help for beginners</label><p class="mu small-print">Switch it off to hide the beginner extras at once: the hint on the "i", the "?" next to words, the Get started page and the welcome cards on Home. The "i" next to each page title always stays, so help is one tap away.</p></div>
      <div class="card"><h2>Page guides</h2><label class="chk"><input type="checkbox" id="guidesT" ${(() => { try { return localStorage.getItem('qp_guides') !== 'off'; } catch { return true; } })() ? 'checked' : ''}> Point out the "i" on pages I have not opened yet</label><p class="mu small-print">Every page has a round "i" next to its title that explains how the page works. This switch only turns off the dot and the "New here? Tap i" hint; the "i" always stays.</p></div>
      <div class="card"><h2>News pop-ups</h2><label class="chk"><input type="checkbox" id="newsT" ${toastsOn() ? 'checked' : ''}> Show today's headlines about the stocks I own</label></div>
      <div class="card" id="pnlPrefs"><h2>Portfolio numbers</h2>
        <p class="mu" style="margin-top:0">How your account value changes on the screen.</p>
        <div style="display:grid;gap:6px">${[['live', 'Live: numbers update every minute while the page is open'], ['since', 'Since you last looked: the change since your last visit; numbers stay still while you look'], ['both', 'Both']].map(([k, t]) => `<label class="chk"><input type="radio" name="pnlMode" value="${k}" ${PREFS.portfolio.mode === k ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        <label class="chk" style="margin-top:12px;display:flex"><input type="checkbox" id="hideToday" ${PREFS.portfolio.hideToday ? 'checked' : ''}> Hide today's profit and loss</label>
        <p class="mu small-print">Checking every small move often leads to worse decisions. Many long-term investors hide today's number.</p></div>
      <div class="card" id="chartPrefs"><h2>Chart colors</h2>
        <p class="mu" style="margin-top:0">How your account charts are colored.</p>
        <div style="display:grid;gap:6px">${[['gainloss', 'Gain or loss: green while you are up on the period, red while you are down'], ['colorful', 'Colorful: the color follows what your money is doing (new high, near its high, pulling back, rebounding, sliding, deep loss) and blends from one to the next'], ['one', 'One color'], ['custom', 'A color I pick']].map(([k, t]) => `<label class="chk"><input type="radio" name="chartMode" value="${k}" ${(PREFS.chart.mode || 'gainloss') === k ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        <div id="chartColorL" ${PREFS.chart.mode === 'custom' ? '' : 'hidden'} style="margin-top:10px"><div class="colorpicks">${['#2563eb', '#0891b2', '#059669', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#0f172a'].map(c => `<button type="button" data-color="${c}" style="background:${c}" aria-label="${c}" class="${(PREFS.chart.color || '').toLowerCase() === c ? 'on' : ''}"></button>`).join('')}<label class="anycolor" title="Any color">Any color<input type="color" id="chartColor" value="${esc(PREFS.chart.color || '#2563eb')}"></label></div></div>
        <div class="swatches" ${PREFS.chart.mode === 'colorful' ? '' : 'hidden'} id="chartSw">${Object.values(RICH_STATES).map(v => `<span><i style="background:${v.color}"></i>${esc(v.label)}</span>`).join('')}</div></div>
      <div class="card" id="themeCard"><h2>Theme</h2><p class="mu" style="margin-top:0">How Brightolio looks on this device. Automatic follows your phone or computer.</p><div class="chips" role="radiogroup" aria-label="Theme">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${h.theme() === k}" class="${h.theme() === k ? 'on' : ''}" data-theme-pick="${k}">${t}</button>`).join('')}</div></div>
      <div class="card"><h2>Calm mode</h2><label class="chk"><input type="checkbox" id="calmT" ${document.body.classList.contains('calm') ? 'checked' : ''}> No flashing prices, colors or celebrations (recommended)</label>
        <p class="mu small-print">Trading decisions go better without constant movement on the screen. Your long-term results are on the <a href="#/longterm">Long-term view</a>.</p></div>
      <div class="card" id="language"><h2>Language</h2>
        <p class="mu">The language of the app on this device.</p>
        <label>Language<select id="langSel" data-no-tr>${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === currentLang() ? 'selected' : ''} lang="${k}">${v.name}${k === 'en' ? ' (original)' : k === 'yi' ? ' (full translation)' : ''}</option>`).join('')}</select></label>
        ${LANGS[currentLang()]?.simple ? '<p class="mu small-print">Simple translation: menus and main buttons are translated; the rest of the app stays in English.</p>' : ''}</div>
      <div class="card"><h2>Your brokerage</h2>
        <p class="mu">Connect the brokerage you use (Alpaca, Schwab, tastytrade, Tradier or TradeStation), or open a new account; we suggest Alpaca.</p>
        <a href="#/brokers"><button type="button">Choose your brokerage</button></a></div>
      <form class="card" id="qcf"><h2>QuantConnect</h2>
        <p class="mu">${integ.quantconnect.connected ? 'Connected as user ' + esc(integ.quantconnect.userId) : 'quantconnect.com → Account → API Access'}</p>
        <label>User id<input name="userId" autocomplete="off"></label><label>API token<input name="token" type="password" autocomplete="off"></label>
        <button>${integ.quantconnect.connected ? 'Replace' : 'Connect QuantConnect'}</button> ${integ.quantconnect.connected ? '<button type="button" class="ghost" data-dis="quantconnect">Disconnect</button>' : ''}<div class="err"></div></form>
      <div class="card" id="mfa"><h2>Two-factor authentication</h2>
        ${h.me().totpEnabled ? `<p class="pos">Enabled</p>${confirmField('disable', 'mfapw')}<button class="danger" id="mfaoff">Disable 2FA</button><div class="err"></div>`
          : `<p class="mu">Protect your account with an authenticator app (Google Authenticator, 1Password, Authy).</p><button id="mfaset">Set up 2FA</button><div class="err"></div><div id="mfabox"></div>`}</div>
      <form class="card" id="ph"><h2>Phone for SMS & hotline</h2>
        <p class="mu">${h.me().phone ? esc(h.me().phone) + (h.me().phoneVerified ? ' · verified' : ' · not verified') : 'Not set'}</p>
        <label>Mobile number<input name="phone" placeholder="+17185551234" value="${esc(h.me().phone || '')}"></label><button>Send code</button>
        <p class="mu small-print">By verifying this number you agree to get texts from Brightolio: sign-in codes, the alerts you set, replies to what you text us and, if you choose them, account-setup reminders. No marketing texts. Message frequency varies. Msg &amp; data rates may apply. Reply HELP for help, STOP to opt out. <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
        <label>Code<input name="code" inputmode="numeric"></label><button type="button" id="phv">Verify</button><div class="err"></div>
        <h3>Trading PIN</h3>${isPaid(h.me()) ? '' : `<p class="mu small-print">Trading by text and phone: <a href="#/funding">${esc(unlockLabel('Trading by text and phone'))}</a></p>`}${pw ? '' : '<p class="mu">Add a password in the Password card first.</p>'}<label>Account password<input type="password" name="pinpw"></label><label>New PIN (4-8 digits)<input name="pin" inputmode="numeric"></label><button type="button" id="pinb">Save PIN</button><div class="err"></div></form>
      <div class="card" id="tgMine" hidden></div>
      <form class="card" id="taxs"><h2>Taxes</h2><p class="mu" style="margin-top:0">Where you live and roughly what you earn set your tax rates automatically, and they update every January.</p>
        <div id="taxBox"><p class="mu">Loading…</p></div></form>
      <form class="card" id="pw"><h2>${pw ? 'Password' : 'Add a password'}</h2>${h.me().google ? '<p class="mu"><span class="pill">Google</span> Sign in with Google is connected.</p>' : ''}${h.me().github ? '<p class="mu"><span class="pill">GitHub</span> Sign in with GitHub is connected.</p>' : ''}
        ${pw ? '<label>Current<input type="password" name="current" autocomplete="current-password"></label>' : '<p class="mu">Add one to also sign in with your email and password.</p>'}<label>New<input type="password" name="next" autocomplete="new-password"></label><button>${pw ? 'Change password' : 'Save password'}</button><div class="err"></div>
        <p class="mu" style="font-size:var(--t-xs)">${pw ? 'Changing it signs out every other device.' : '10+ characters with upper, lower and a digit.'}</p></form>
    </div>
    <div class="card"><h2>Your data</h2><p class="mu">Download everything we store about you, or permanently delete your account.</p>
      <a href="/api/auth/export"><button type="button" class="ghost">Download my data</button></a>
      ${confirmField('delete your account', 'delpw')}<button class="danger" id="delacct">Delete my account</button><div class="err"></div></div>
    <div class="card tablewrap"><h2>Active sessions</h2><table><tr><th>IP address</th><th>Device</th><th>Signed in</th><th></th></tr>${sessions.map(s => `<tr><td data-no-fig>${esc(s.ip)}</td><td data-no-tr>${esc(s.ua.slice(0, 60))}</td><td>${date(s.createdAt)}</td><td>${s.current ? '<span class="pill">this device</span>' : `<button class="small ghost" data-s="${s.id}">Sign out</button>`}</td></tr>`).join('')}</table><div class="row" style="margin-top:10px;gap:8px;align-items:center"><button class="small ghost" id="signoutAll">Sign out on all devices</button><span class="mu small-print">Scheduled orders, alerts and automations keep running on Brightolio's servers after you sign out.</span></div></div>
    <div class="card tablewrap"><h2>Security log</h2><table><tr><th>When</th><th>Event</th><th>IP address</th></tr>${log.map(l => `<tr><td>${date(l.at)}</td><td>${esc(EVENT_LABELS[l.event] || l.event.replace(/_/g, ' '))}</td><td data-no-fig>${esc(l.ip || '')}</td></tr>`).join('')}</table></div>`;
    $('#langSel', view).onchange = async e => { if (e.target.value !== currentLang()) { await setLang(e.target.value); render(); } };
    act($('button', $('#qcf', view)), async () => { await api('/integrations/quantconnect', { body: form($('#qcf', view)) }); render.soon(800); return 'Connected'; });
    $$('[data-dis]', view).forEach(b => (b.onclick = async () => { await api('/integrations/' + b.dataset.dis, { method: 'DELETE' }); render(); }));
    if ($('#mfaset', view)) act($('#mfaset', view), async () => {
      const r = await api('/auth/totp/setup', { body: {} });
      $('#mfabox', view).innerHTML = `<p>Add this key to your authenticator app (or open the link on your phone):</p><pre>${esc(r.secret)}</pre><p><a href="${esc(r.uri)}">${esc(r.uri.slice(0, 40))}…</a></p>
        <label>Code from the app<input id="mfacode" inputmode="numeric" maxlength="6"></label><button id="mfaon">Turn on 2FA</button><div class="err"></div>`;
      act($('#mfaon', view), async () => { const r = await api('/auth/totp/enable', { body: { code: $('#mfacode', view).value } }); if (r.recoveryCodes) showRecoveryCodes(r.recoveryCodes); await refreshMe(); render(); });
    });
    if ($('#mfaoff', view)) act($('#mfaoff', view), async () => { const v = $('#mfapw', view)?.value || ''; await api('/auth/totp/disable', { body: { password: v, confirm: v } }); await refreshMe(); render(); });
    const ph = $('#ph', view);
    act($('button', ph), async () => { const r = await api('/phone', { body: { phone: ph.phone.value } }); await refreshMe(); return r.devCode ? `SMS is off on this server - your dev code is ${r.devCode}` : 'Code sent'; }, $$('.err', ph)[0]);
    act($('#phv', view), async () => { await api('/phone/verify', { body: { code: ph.code.value } }); await refreshMe(); return 'Phone verified'; }, $$('.err', ph)[0]);
    act($('#pinb', view), async () => { await api('/pin', { body: { password: ph.pinpw.value, pin: ph.pin.value } }); await refreshMe(); return 'PIN saved'; }, $$('.err', ph)[1]);
    taxSettings($('#taxs', view)); telegramCard($('#tgMine', view));
    act($('button', $('#pw', view)), async () => { await api('/auth/password', { body: form($('#pw', view)) }); if (!pw) { await refreshMe(); render.soon(1200); } return pw ? 'Password changed' : 'Password saved'; });
    $$('[data-s]', view).forEach(b => (b.onclick = async () => { await api('/auth/sessions/' + b.dataset.s, { method: 'DELETE' }); render(); }));
    const soa = $('#signoutAll', view); if (soa) soa.onclick = async () => { if (!confirm('Sign out on every device, this one included? Your scheduled orders keep running.')) return; await api('/auth/sessions/signout-all', { body: {} }).catch(() => {}); location.hash = '#/login'; location.reload(); };
    act($('#delacct', view), async () => {
      if (!confirm('Delete your account and all data permanently? This cannot be undone. Your Alpaca account is not affected.')) return;
      const v = $('#delpw', view)?.value || ''; await api('/auth/delete', { body: { password: v, confirm: v } }); location.href = '/';
    });
    if ($('#calmT', view)) $('#calmT', view).onchange = e => setCalm(e.target.checked);
    $$('[data-theme-pick]', view).forEach(b => (b.onclick = () => { setTheme(b.dataset.themePick); $$('[data-theme-pick]', view).forEach(x => { const on = x.dataset.themePick === h.theme(); x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); }));
    const savePnl = async () => { PREFS.portfolio = (await api('/prefs/portfolio', { method: 'PUT', body: { value: { ...PREFS.portfolio, mode: $('[name=pnlMode]:checked', view)?.value, hideToday: $('#hideToday', view).checked } } })).value; };
    $$('[name=pnlMode]', view).forEach(r => (r.onchange = savePnl));
    const saveChart = async () => {
      const mode = $('[name=chartMode]:checked', view)?.value || 'colorful';
      $('#chartColorL', view).hidden = mode !== 'custom'; $('#chartSw', view).hidden = mode !== 'colorful';
      PREFS.chart = (await api('/prefs/chart', { method: 'PUT', body: { value: { mode, color: $('#chartColor', view).value } } })).value;
      chartSeen.clear();
    };
    $$('[name=chartMode]', view).forEach(r => (r.onchange = saveChart)); if ($('#chartColor', view)) $('#chartColor', view).onchange = saveChart;
    $$('[data-color]', view).forEach(b => (b.onclick = () => { $('#chartColor', view).value = b.dataset.color; $$('[data-color]', view).forEach(x => x.classList.toggle('on', x === b)); saveChart(); })); if ($('#hideToday', view)) $('#hideToday', view).onchange = savePnl;
    if ($('#helpT', view)) $('#helpT', view).onchange = e => {
      try { e.target.checked ? localStorage.removeItem('qp_help') : localStorage.setItem('qp_help', 'off'); if (!e.target.checked) localStorage.setItem('qp_guides', 'off'); else localStorage.removeItem('qp_guides'); } catch {}
      document.body.classList.toggle('nohelp', !e.target.checked); render.navKey = null; render();
    };
    if ($('#guidesT', view)) $('#guidesT', view).onchange = e => { try { e.target.checked ? localStorage.removeItem('qp_guides') : localStorage.setItem('qp_guides', 'off'); } catch {} };
    if ($('#newsT', view)) $('#newsT', view).onchange = e => { try { localStorage.setItem('qp_news_toasts', e.target.checked ? '1' : '0'); } catch {} };
  };
}
