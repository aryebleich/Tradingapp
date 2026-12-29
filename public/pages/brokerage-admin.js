// Admin → Brokerage accounts (ACCT-01): every Alpaca account opened or linked through Brightolio, a test of
// the opening flow, and how accounts are opened. Data: src/admin/brokerage.js. English only.
let H;
export function registerBrokerageAdmin(routes, helpers) {
  H = helpers;
  routes['admin-brokerage'] = view => (H.me()?.role === 'admin' ? page(view) : (location.hash = '#/dashboard'));
}
const KIND = { opened: 'Opened here', linked: 'Linked (Connect)', keys: 'API keys' };
const MODE = { off: ['No Broker API keys', ''], sandbox: ['Alpaca sandbox (test accounts)', ''], live: ['Real accounts', 'warn'] };
const tone = t => (t === 'ok' ? 'pos' : t === 'bad' || t === 'warn' ? 'warn' : '');
const who = e => (/\.invalid$/i.test(e || '') ? 'No email (opened by text or phone)' : e || '');
const nice = s => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

async function page(view) {
  const d = await H.api('/admin/brokerage'), t = d.totals, [mode, mc] = MODE[d.mode], s = d.signup;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-brokerage')}
  <div class="pagehead"><div><h2 style="margin:0">Brokerage accounts</h2><p class="mu">Alpaca accounts opened or linked through Brightolio. Alpaca holds and approves every account; money, transfers and closing an account are handled at Alpaca.</p></div></div>
  <div class="stats"><div class="stat"><span>Opened here</span><b>${t.opened}</b></div><div class="stat"><span>Active</span><b>${t.active}</b></div><div class="stat"><span>Linked</span><b>${t.linked + t.keys}</b></div><div class="stat"><span>Need attention</span><b class="${t.action ? 'neg' : ''}">${t.action}</b></div></div>
  <section class="card" id="baList"><div class="ba-tools"><h2>Accounts</h2>
      <label class="ba-find"><span class="sr-only">Search by email or account ending</span><input type="search" id="baQ" placeholder="Email or last 4"></label>
      <label class="ba-kind"><span class="sr-only">Show</span><select id="baK"><option value="">All accounts</option>${Object.entries(KIND).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}<option value="action">Need attention</option></select></label></div>
    <div id="baRows"></div>
    <p class="mu small-print">An account a customer opens on Alpaca's own site appears here once they link it. Balances and identity details are never shown.</p></section>
  <section class="card" id="baTest"><div class="ba-tools"><h2>Test the opening flow</h2><span class="pill ${mc}">${mode}</span></div>
    <p class="mu">Check every step a new customer goes through. Tests use a made-up person and only Alpaca's sandbox: no real application, no money, no message to anyone.</p>
    <div class="ba-steps">
      <div><h3>1. Check the connections</h3><p class="mu">Alpaca's sign-up page, Connect, the member switch and the Broker API.</p><button type="button" id="baChk">Run checks</button><div class="err"></div></div>
      <div><h3>2. See it as a customer</h3><p class="mu">The page a new visitor gets. The preview creates no login.</p><a href="#/open-account?preview=1"><button type="button" class="ghost">Open the preview</button></a></div>
      <div><h3>3. Send a test application</h3><p class="mu">Walk through the full form, or send one with the made-up details already filled in.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" id="baRun">Send a test</button><a href="#/open-account?test=1"><button type="button" class="ghost">Fill in the form</button></a></div><div class="err"></div></div>
    </div>
    <div id="baOut" aria-live="polite"></div></section>
  ${d.funnel[0].n ? `<section class="card"><h2>Where people stop</h2><p class="mu">Members who reached each step of the assistant. Counts only.</p><ul class="ba-fun">${d.funnel.map(f => `<li><span>${H.esc(f.name)}</span><progress max="${d.funnel[0].n}" value="${Math.min(f.n, d.funnel[0].n)}"></progress><b>${f.n}</b></li>`).join('')}</ul></section>` : ''}
  <section class="card" id="snapAdm" hidden></section>
  <section class="card" id="btAdm" hidden></section>
  <section class="card" id="pkAdm" hidden></section>
  <section class="card" id="dcAdm" hidden></section>
  <form class="card" id="alps"><h2>How accounts are opened</h2>
    <p class="mu" style="margin-top:0">Customers open the account on Alpaca's own site, then link it to Brightolio with Alpaca Connect. Brightolio never collects their account details on this path.</p>
    ${s.setup ? `<p class="banner">${H.esc(s.setup)}</p>` : ''}
    <label class="check"><input type="checkbox" name="web" ${s.web !== false ? 'checked' : ''}> "Open a brokerage account" sends people to Alpaca's sign-up, then Connect (off: Brightolio's own application form)</label>
    <label class="check"><input type="checkbox" name="connect" ${s.connect ? 'checked' : ''}> Members can link their Alpaca account. Read the note below first. Admins always see it, to test.</label>
    <label class="check"><input type="checkbox" name="assistant" ${s.assistant ? 'checked' : ''}> Account-opening assistant: eight guided screens from start to first trade, with one reminder and a deposit notice by text or email. Off by default; <a href="#/open-account?assistant=1">try it yourself</a>.</label>
    <label class="check"><input type="checkbox" name="assistFill" ${s.assistFill ? 'checked' : ''}> Brightolio Assist may type into Alpaca's pages in the Android app, after the member's tap. Get Alpaca's written OK first. Off: Copy buttons everywhere. <a href="#/assist">See Assist</a>.</label>
    <label class="check"><input type="checkbox" name="assistText" ${s.assistText ? 'checked' : ''}> Assist may text members who tick the box: payday reminders, and one text the next day if they stop partway. Off: inbox, push and email only.</label>
    <label class="check"><input type="checkbox" name="text" ${s.text ? 'checked' : ''}> By text: OPEN or APPLY answers with Alpaca's sign-up link and the Connect link (needs a working texting line)</label>
    <button>Save</button><div class="err"></div>${note(s)}</form>`;

  const snap = H.$('#snapAdm', view), drawSnap = x => { // SNAP-01; the words come from the server
    snap.hidden = false; snap.innerHTML = `<div class="ba-tools"><h2>${H.esc(x.title)}</h2><span class="pill ${x.tone}">${H.esc(x.state)}</span></div>${x.next.length ? `<ol>${x.next.map(t => `<li>${H.esc(t)}</li>`).join('')}</ol>` : ''}
      <table class="slim">${x.facts.map(([k, v]) => `<tr><td>${H.esc(k)}</td><td class="num"><b>${H.esc(/^\d{4}-.*Z$/.test(v) ? new Date(v).toLocaleString() : String(v))}</b></td></tr>`).join('')}</table>
      ${x.test ? `<p class="${x.test.ok ? 'ok' : 'err'}" role="status">${H.esc(x.test.text)}</p>` : ''}${x.button ? `<button type="button" class="ghost">${H.esc(x.button)}</button><div class="err"></div>` : ''}`;
    if (x.button) H.act(H.$('button', snap), async () => { drawSnap(await H.api('/admin/snaptrade/test', { body: {} })); return ''; });
  };
  H.api('/admin/snaptrade').then(x => snap.isConnected && drawSnap(x)).catch(() => {});

  const dc = H.$('#dcAdm', view), drawCard = x => { // CARD-01; the words come from the server
    dc.hidden = false; dc.innerHTML = `<div class="ba-tools"><h2>${H.esc(x.title)}</h2><span class="pill ${x.tone}">${H.esc(x.state)}</span></div>${x.next.length ? `<ol>${x.next.map(t => `<li>${H.esc(t)}</li>`).join('')}</ol>` : ''}
      <table class="slim">${x.facts.map(([k, v]) => `<tr><td>${H.esc(k)}</td><td class="num"><b>${H.esc(String(v))}</b></td></tr>`).join('')}</table>${x.test ? `<p class="${x.test.ok ? 'ok' : 'err'}" role="status">${H.esc(x.test.text)}</p>` : ''}
      ${x.button ? `<div class="row" style="gap:8px"><button type="button" class="ghost">${H.esc(x.button)}</button><a href="${H.esc(x.page)}"><button type="button" class="ghost">Open the card page</button></a></div><div class="err"></div>` : ''}<h3>Before real cards</h3><ul>${x.needs.map(t => `<li>${H.esc(t)}</li>`).join('')}</ul>`;
    if (x.button) H.act(H.$('button', dc), async () => { drawCard(await H.api('/admin/debit-card/test', { body: {} })); return ''; });
  };
  H.api('/admin/debit-card').then(x => dc.isConnected && drawCard(x)).catch(() => {});

  const bt = H.$('#btAdm', view), drawTools = x => { // BTOOL-01
    bt.hidden = false; bt.innerHTML = `<h2>${H.esc(x.title)}</h2><p class="mu">${H.esc(x.about)}</p>${x.tools.map(t => `<div class="btrow"><label class="check"><input type="checkbox" data-t="${H.esc(t.id)}" ${t.on ? 'checked' : ''}> <span><b>${H.esc(t.name)}</b>${t.tag ? ` <span class="pill warn">${H.esc(t.tag)}</span>` : ''}<br><span class="mu">${H.esc(t.what)}</span></span></label><a href="${H.esc(t.page)}">Open</a></div>`).join('')}<div class="err" role="status"></div>`;
    H.$$('[data-t]', bt).forEach(c => { c.onchange = async () => { c.disabled = true; try { drawTools(await H.api('/admin/broker-tools/' + c.dataset.t, { method: 'PUT', body: { on: c.checked } })); H.$('.err', bt).className = 'ok'; H.$('.ok', bt).textContent = 'Saved'; } catch (e) { c.checked = !c.checked; c.disabled = false; H.$('.err', bt).textContent = e.message; } }; });
  };
  H.api('/admin/broker-tools').then(x => bt.isConnected && drawTools(x)).catch(() => {});

  const pk = H.$('#pkAdm', view), PK = [['apy', 'Interest on cash, % a year', 'number'], ['from', 'Cash that earns nothing, $', 'number'], ['needs', 'What it needs (plan, minimum)', 'text'], ['ira', 'IRA match, %', 'number'], ['iraNeeds', 'What the match needs', 'text'], ['currencies', 'Currencies', 'text'], ['foreign', 'Foreign exchanges', 'text'], ['url', 'Link to the broker\'s page', 'url'], ['checked', 'Date you checked it', 'date']];
  const drawPerks = (x, open) => { // BRK-01
    pk.hidden = false; pk.innerHTML = `<h2>${H.esc(x.title)}</h2><p class="mu">${H.esc(x.about)}</p>${x.rows.map(r => `<details data-pk="${H.esc(r.id)}" ${open === r.id ? 'open' : ''}><summary>${H.esc(r.name)} <span class="pill ${r.state === 'Shown' ? 'pos' : r.state === 'Check again' ? 'warn' : ''}">${H.esc(r.state)}</span></summary><form class="grid2">${PK.map(([k, t, ty]) => `<label>${t}<input name="${k}" type="${ty}" ${ty === 'number' ? 'step="any" min="0" inputmode="decimal"' : ty === 'date' ? `max="${x.today}"` : 'maxlength="300"'} value="${H.esc(String(r[k] ?? ''))}" ${k === 'url' ? `placeholder="https://${H.esc(r.site)}/"` : ''}></label>`).join('')}<div><button>Save</button></div></form><div class="err" role="status"></div></details>`).join('')}`;
    H.$$('[data-pk]', pk).forEach(s => { const f = H.$('form', s), o = H.$('.err', s); f.onsubmit = e => e.preventDefault(); H.act(H.$('button', f), async () => { drawPerks(await H.api('/admin/broker-perks/' + s.dataset.pk, { method: 'PUT', body: Object.fromEntries(new FormData(f)) }), s.dataset.pk); const n = H.$(`[data-pk="${s.dataset.pk}"] .err`, pk); n.className = 'ok'; n.textContent = 'Saved'; return 'Saved'; }, o); });
  };
  H.api('/admin/broker-perks').then(x => pk.isConnected && drawPerks(x)).catch(() => {});

  const rows = H.$('#baRows', view), q = H.$('#baQ', view), k = H.$('#baK', view);
  const draw = () => {
    const f = q.value.trim().toLowerCase();
    const list = d.accounts.filter(a => (!k.value || (k.value === 'action' ? a.action : a.kind === k.value)) && (!f || who(a.email).toLowerCase().includes(f) || String(a.last4 || '').toLowerCase().includes(f)));
    rows.innerHTML = !d.accounts.length ? '<p class="ba-empty">No accounts yet. The first one shows here as soon as a customer applies or links an account.</p>' : !list.length ? '<p class="ba-empty">No account matches.</p>'
      : `<ul class="ba-list">${list.slice(0, 200).map(a => `<li data-k="${a.kind}" data-u="${a.userId}"><div class="ba-main"><b data-no-tr>${H.esc(who(a.email))}</b><span class="mu">${KIND[a.kind]}${a.last4 ? ` · ending ${H.esc(a.last4)}` : ''}${a.at ? ` · ${H.date(a.at)}` : ''}</span></div>
        <div class="ba-state"><span class="pill ${a.action ? 'warn' : a.status === 'ACTIVE' || a.status === 'LINKED' ? 'pos' : ''}">${H.esc(nice(a.status))}</span><span class="pill ${a.live ? 'warn' : ''}">${a.live ? 'Live' : 'Test'}</span></div>
        <div class="ba-act"><button type="button" class="small ghost" data-check>Check now</button>${a.kind === 'linked' ? '<button type="button" class="small ghost" data-unlink>Unlink</button>' : ''}</div><div class="ba-more" hidden></div><div class="err"></div></li>`).join('')}</ul>${list.length > 200 ? `<p class="mu small-print">Showing 200 of ${list.length}. Search to narrow it down.</p>` : ''}`;
    H.$$('li[data-u]', rows).forEach(li => {
      const base = `/admin/brokerage/${li.dataset.k}/${li.dataset.u}`, more = H.$('.ba-more', li), err = H.$('.err', li);
      H.act(H.$('[data-check]', li), async () => {
        const r = await H.api(base + '/check', { body: {} });
        more.hidden = false;
        more.innerHTML = `<p><span class="pill ${tone(r.info.tone)}">${H.esc(r.info.title)}</span> <span class="mu">Alpaca status: ${H.esc(nice(r.status))}</span></p>${li.dataset.k === 'opened' ? '' : `<p class="mu">${H.esc(r.info.detail)}</p>`}${r.assets?.length ? `<p class="mu">Enabled: ${H.esc(r.assets.map(nice).join(', '))}</p>` : ''}${r.history?.length ? `<ol class="timeline">${r.history.slice().reverse().map(e => `<li><b>${H.esc(nice(e.status_to))}</b>${e.reason ? ` <span class="mu">${H.esc(e.reason)}</span>` : ''}<div class="mu">${H.date(e.at)}</div></li>`).join('')}</ol>` : ''}`;
        return '';
      }, err);
      const u = H.$('[data-unlink]', li);
      if (u) H.act(u, async () => { if (!confirm(`Remove this Alpaca link from Brightolio for ${who(li.querySelector('b').textContent)}? Their trading through Brightolio stops. Nothing changes at Alpaca, and they can link it again.`)) return ''; await H.api(base, { method: 'DELETE' }); H.render(); return ''; }, err);
    });
  };
  q.oninput = draw; k.onchange = draw; draw();

  const out = H.$('#baOut', view);
  if (d.tests.length) out.innerHTML = `<details><summary>Last tests</summary>${d.tests.map(x => testHtml(x)).join('')}</details>`;
  H.act(H.$('#baChk', view), async () => {
    const { checks } = await H.api('/admin/brokerage/checks', { body: {} });
    out.innerHTML = `<h3>Checks</h3><ul class="ba-checks">${checks.map(c => `<li><span class="pill ${c.ok === true ? 'pos' : c.ok === false ? 'warn' : ''}">${c.ok === true ? 'OK' : c.ok === false ? 'Fix' : 'Look'}</span><div><b>${H.esc(c.name)}</b><p class="mu">${H.esc(c.detail)}${c.link ? ` <a href="${H.esc(c.link)}" target="_blank" rel="noopener">Open it</a>` : ''}</p></div></li>`).join('')}</ul>`;
    return '';
  });
  H.act(H.$('#baRun', view), async () => { await showTest(out, await H.api('/admin/brokerage/test', { body: {} }), H); return ''; });
  const alps = H.$('#alps', view);
  H.act(H.$('button', alps), async () => { const v = H.form(alps); await H.api('/admin/comms/alpaca-signup', { method: 'PUT', body: { web: !!v.web, text: !!v.text, connect: !!v.connect, assistant: !!v.assistant, assistFill: !!v.assistFill, assistText: !!v.assistText } }); H.render.soon(500); return 'Saved'; });
}

// The note on Alpaca's side of the setup comes from the server, for admins only (src/alpaca/signup.js adminNote).
function note(s) {
  const n = s.note; if (!n) return '';
  return `<details style="margin-top:14px"><summary><b>${H.esc(n.title)}</b></summary>${n.lines.map(l => `<p>${H.esc(l)}</p>`).join('')}
    <p class="mu" style="overflow-wrap:anywhere">${n.facts.map(l => H.esc(l)).join('<br>')}${s.last ? `<br>${H.date(s.last.at)}` : ''}</p></details>`;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const testHtml = t => `<div class="ba-test"><p><span class="pill ${tone(t.info.tone)}">${esc(nice(t.status))}</span> Test account${t.last4 ? ` ending ${esc(t.last4)}` : ''} <span class="mu">${new Date(t.at).toLocaleString()}</span></p><ol class="timeline">${t.track.slice().reverse().map(e => `<li><b>${esc(nice(e.status))}</b><div class="mu">${new Date(e.at).toLocaleString()}</div></li>`).join('')}</ol></div>`;
// Shows a test and follows it until Alpaca's sandbox decides (at most 2 minutes, or until the page changes).
export async function showTest(out, r, helpers) {
  if (!r.sent) { out.innerHTML = `<p class="banner" role="status">${esc(r.message)}</p>`; return; }
  let t = r.test; const until = Date.now() + 120e3;
  const draw = () => { out.innerHTML = `<h3>${t.status === 'ACTIVE' ? 'The opening flow works' : t.done ? 'The test ended without an active account' : 'Application received by the sandbox'}</h3><p class="mu">${t.status === 'ACTIVE' ? "Alpaca's sandbox took the application, approved it and opened the account." : t.done ? "Look at the status below and at Alpaca's sandbox dashboard." : 'Waiting for the decision…'}</p>${testHtml(t)}`; };
  draw();
  (async () => {
    while (!t.done && out.isConnected && Date.now() < until) {
      await new Promise(ok => setTimeout(ok, 2500));
      if (!out.isConnected) return;
      try { t = (await helpers.api(`/admin/brokerage/test/${t.id}/check`, { body: {} })).test; draw(); } catch { /* asked again in a moment */ }
    }
    if (!t.done && out.isConnected) out.insertAdjacentHTML('beforeend', '<p class="mu">No decision yet. It stays under "Last tests" in Admin → Brokerage accounts.</p>');
  })();
}

// "Fill in the form": the real application form with a made-up person. The server replaces the identity again.
export function testForm(view, helpers, draw) {
  view.innerHTML = `<p class="banner">Test with a made-up person. Any name, address, Social Security number, email or phone typed here is replaced before sending, and only Alpaca's sandbox can receive it. <a href="#/admin-brokerage">Back to Admin</a></p><div id="testBox"></div>`;
  const box = view.querySelector('#testBox');
  const data = { givenName: 'Test', familyName: 'Applicant', dateOfBirth: '1990-01-15', street: '20 N San Mateo Dr', city: 'San Mateo', state: 'CA', postalCode: '94401', phone: '+14155550100', email: 'test@example.com', ssn: '666-10-1000' };
  draw(box, { data, send: async body => {
    const r = await helpers.api('/admin/brokerage/test', { body });
    box.innerHTML = '<section class="card" aria-live="polite"></section>'; scrollTo(0, 0);
    await showTest(box.firstElementChild, r, helpers);
  } });
}
