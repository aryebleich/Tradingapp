// Admin overview tabs (adminPage): the owner's main admin screens.
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
let h, routes, $, $$, R, act, adminGroup, api, cls, date, esc, money, render, secureConfirm, shared;
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, $$, R, act, adminGroup, api, cls, date, esc, money, render, secureConfirm, shared } = kit);
}
// Admin → AI → Routing: how each message is routed, which model answered and how often it finished.
function routingCard(r) {
  const NEEDS = { quick: 'a short question: a fast, cheap model', reasoning: 'deep reasoning: a strong model', coding: 'code: a strong model', long: 'a long document: a model with a large context', finance: 'a calculation: a strong model', summary: 'a summary: a fast model', translation: 'a translation (Yiddish included): a model that knows the language', extraction: 'structured data: a model that answers in JSON', image: 'an image: a model that can see', general: 'anything else: the best fit' };
  const when = t => new Date(t).toLocaleString();
  const answered = (r.answered || []).map(x => `<tr><td data-no-tr>${esc(x.model)}</td><td>${esc(x.status)}</td><td>${x.n}</td><td>${Math.round(x.avgOut || 0)}</td></tr>`).join('');
  const decisions = (r.decisions || []).map(d => `<tr><td>${esc(when(d.at))}</td><td>${esc(d.need)}</td><td>${esc(d.reason || '')}</td><td>${d.blocked ? `${d.blocked} blocked` : ''}</td></tr>`).join('');
  return `<div class="card"><h2>Rules by need</h2><p class="mu" style="margin-top:0">The router reads each message, works out what it needs, and picks the best model that has a key. Expensive models are kept for hard tasks; free ones are used when they fit. A model whose terms do not allow member data never gets it.</p>
    <table class="tbl"><thead><tr><th>Need</th><th>Chosen for</th></tr></thead><tbody>${Object.entries(NEEDS).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h2>Models and their privacy rule</h2><table class="tbl"><thead><tr><th>Provider</th><th>Models</th><th>May receive member data</th></tr></thead><tbody>${(r.catalog || []).map(p => `<tr><td>${esc(p.name)}<br><span class="mu small-print" data-no-tr>key: ${esc(p.key)}</span></td><td>${p.models.map(m => esc(m.name) + (m.free ? ' (free)' : '')).join('<br>')}</td><td>${p.memberData ? 'Yes' : 'No: member data is blocked'}</td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h2>Which model answered, and how often it finished</h2>${answered ? `<table class="tbl"><thead><tr><th>Model</th><th>Status</th><th>Replies</th><th>Average output tokens</th></tr></thead><tbody>${answered}</tbody></table>` : '<p class="mu">No replies yet.</p>'}</div>
  <div class="card"><h2>Recent decisions</h2>${decisions ? `<table class="tbl"><thead><tr><th>When</th><th>Need</th><th>Why</th><th>Blocked</th></tr></thead><tbody>${decisions}</tbody></table>` : '<p class="mu">No decisions yet.</p>'}</div>`;
}
export async function adminPage(view, tab) {
  const [s, msgs, setup, routing] = await Promise.all([api('/admin/summary'), api('/admin/messages'), tab === 'admin-setup' ? api('/admin/setup') : null, tab === 'admin-routing' ? api('/admin/ai/routing') : null]);
  const total = (kind, status) => s.byKind.filter(x => x.kind === kind && (!status || x.status === status)).reduce((a, x) => a + x.total, 0);
  const f = s.funnel, steps = [['Signed up', f.signups], ['Connected a brokerage', f.connected], ['Placed a trade', f.traded], ['In free trial', f.trialing], ['Paying', f.paying]];
  const open = msgs.filter(m => m.status === 'open');
  const tabs = `<div class="chips admintabs">${adminGroup(tab).map(([k, t]) => `<a href="#/${k}"><button type="button" class="${k === tab ? 'on' : ''}">${t}${k === 'admin-support' && open.length ? ` <span class="pill warn">${open.length}</span>` : ''}</button></a>`).join('')}</div>`;
  const sections = {
    admin: () => `
  <div class="card"><h2>Revenue</h2><div class="stats">
    <div class="stat"><span>Monthly recurring revenue</span><b class="kpi">${money(f.mrr)}</b></div>
    <div class="stat"><span>Annual run rate</span><b>${money(f.arr)}</b></div>
    <div class="stat"><span>Revenue, last 30 days</span><b>${money(f.revenue30)}</b></div>
    <div class="stat"><span>Signup → paying</span><b>${f.conversion}%</b></div></div></div>
  <div class="card"><div class="stats">
    <div class="stat"><span>Users</span><b>${s.users.length}</b></div>
    <div class="stat"><span>Performance fees due</span><b>${money(total('performance_fee', 'due'))}</b></div>
    <div class="stat"><span>Open support messages</span><b>${open.length}</b></div>
    <div class="stat"><span>Deposits awaiting transfer</span><b>${s.pendingTransfers.length}</b></div></div></div>
  <div class="card" id="userSplit"><h2>Users by type and by where they use Brightolio</h2><p class="mu">Loading…</p></div>
  <div class="card"><h2>Funnel</h2><p class="mu" style="margin-top:0">${f.signups30} new signups in the last 30 days. Find the biggest drop and improve that step first.</p><div class="funnel">
    ${steps.map(([t, n]) => `<div class="bar"><span>${t}</span><i style="width:${f.signups ? Math.max(1, n / f.signups * 100) : 0}%"></i><b>${n}</b></div>`).join('')}</div></div>`,
    'admin-users': () => `
  <div class="card" id="emailConfirm" hidden></div>
  <div class="card" id="acctCheck"><h2>Account check</h2><div class="acout"></div><button type="button" class="ghost">Check accounts</button><div class="err"></div></div>
  <div class="card tablewrap"><div class="row" style="justify-content:space-between;align-items:center"><h2>Users</h2><input id="userFind" type="search" placeholder="Search email, nickname, bot, app…" style="max-width:260px;margin:0"></div><div class="row" id="userPick" style="align-items:end;margin-bottom:12px"></div>
    <div class="card" id="livePnlCard" style="margin:0 0 12px"><div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">Real-money results across users</h3><button class="small" id="livePnlLoad">Load live P&amp;L</button></div><div id="livePnlOut" class="mu">Totals of every user's connected real-money accounts: open (unrealized) and realized P&amp;L, today's change and equity. Paper accounts are left out.</div></div>
    <table id="userTable"><tr><th>Email</th><th>Nickname</th><th>Plan</th><th>Role</th><th>2FA</th><th>Phone</th><th>Joined</th><th></th></tr>${s.users.map(u => `<tr data-email="${esc(u.email + ' ' + u.nickname)}"><td data-no-tr>${esc(u.email)}${u.google ? ' <span class="pill">Google</span>' : ''}${u.github ? ' <span class="pill">GitHub</span>' : ''}<div data-who="${u.id}"></div></td><td data-no-tr class="mu">${esc(u.nickname)}</td>
      <td><select data-plan="${u.id}" style="margin:0;min-width:110px">${['free', 'pro', 'elite', 'ultimate'].map(p => `<option value="${p}" ${u.plan === p ? 'selected' : ''}>${{ free: 'Starter', pro: 'Pro', elite: 'Elite', ultimate: 'Ultimate' }[p]}</option>`).join('')}</select></td>
      <td>${u.role === 'admin' ? `<span class="pill">Admin</span>${u.id !== h.me().id ? ` <button class="small ghost" data-role="${u.id}" data-to="user">Remove admin</button>` : ''}` : `<button class="small ghost" data-role="${u.id}" data-to="admin">Make admin</button>`}</td>
      <td>${u.totp_enabled ? 'yes' : '-'}</td><td>${u.phone_verified ? 'yes' : '-'}</td><td>${date(u.created_at)}</td><td><button class="small ghost" data-more="${u.id}" aria-expanded="false">Details</button></td></tr><tr class="userMore" data-for="${u.id}" hidden><td colspan="8"><div class="mu">Loading…</div></td></tr>`).join('')}</table><div class="err" id="userErr"></div>
    <p class="mu" style="font-size:var(--t-xs)">Changing a plan here gives it without payment (for friends, testers or support cases). Paying customers change plans themselves under Plans &amp; billing.</p></div>`,
    'admin-money': () => `
  <div class="card"><div class="stats">
    <div class="stat"><span>Monthly recurring revenue</span><b>${money(s.mrr)}</b></div>
    <div class="stat"><span>Performance fees due</span><b>${money(total('performance_fee', 'due'))}</b></div>
    <div class="stat"><span>Performance fees collected</span><b>${money(total('performance_fee', 'collected'))}</b></div>
  </div><button id="assess">Assess performance fees now</button><div class="err"></div></div>
  <div class="card tablewrap"><h2>Fees due</h2><table>${s.feesDue.map(l => `<tr><td data-no-tr>${esc(l.email)}</td><td>${money(l.amount)}</td><td>${esc(l.memo)}</td><td><button class="small" data-l="${l.id}" data-s="collected">Mark collected</button> <button class="small ghost" data-l="${l.id}" data-s="waived">Waive</button></td></tr>`).join('') || '<tr><td class="mu">None</td></tr>'}</table></div>
  <div class="card tablewrap"><h2>Card deposits awaiting brokerage transfer</h2><table>${s.pendingTransfers.map(l => `<tr><td data-no-tr>${esc(l.email)}</td><td>${money(l.amount)}</td><td>${date(l.at)}</td><td><button class="small" data-l="${l.id}" data-s="transferred">Mark transferred</button></td></tr>`).join('') || '<tr><td class="mu">None</td></tr>'}</table></div>
  <div class="card tablewrap"><h2>Payment processors</h2><p class="mu" style="margin-top:0">What each way of taking a $500 deposit costs you. Your service fee: <b>${s.depositFee.percent}%${s.depositFee.fixed ? ' + ' + money(s.depositFee.fixed) : ''}</b> (DEPOSIT_FEE_PERCENT / DEPOSIT_FEE_FIXED) · collected so far ${money(s.depositFee.collected)}.</p>
    <table><tr><th>Method</th><th>Processor</th><th>Their price</th><th>Cost on $500</th><th>Status</th></tr>${s.payments.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.via)}</td><td>${esc(p.cost)}</td><td>${money(p.on500)}</td><td>${p.enabled ? '<span class="pill pos">On</span>' : '<span class="pill">Not set up</span>'}</td></tr>`).join('')}</table>
    <p class="mu" style="font-size:var(--t-xs)">Helcim's figure assumes a regulated (big-bank) debit card; cards from small banks and credit cards cost more. Card-network rules and some states limit surcharges on cards, so the service fee is shown up front and charged for the deposit service.</p></div><div id="treasuryBox"></div>`,
    'admin-support': () => {
      const done = msgs.filter(m => m.status !== 'open'), rows = (l, btn) => l.map(m => `<li style="padding:12px 0;border-top:1px solid var(--bd)"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px"><div style="min-width:0;overflow-wrap:anywhere"><b data-no-tr>${esc(m.subject || 'No subject')}</b><div class="mu small-print"><span data-no-tr>${esc(m.name)} &lt;<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>&gt;</span> · ${date(m.at)}${m.device ? ` · ${esc(m.device)}` : ''}${m.page ? ` · from <span data-no-tr>${esc(m.page)}</span>` : ''}</div></div>${btn(m)}</div><p data-no-tr style="white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0">${esc(m.body)}</p></li>`).join(''), list = h => `<ul style="list-style:none;margin:0;padding:0">${h}</ul>`;
      return `
  <div class="card"><h2>Support inbox</h2>${open.length ? list(rows(open, m => `<button class="small ghost" data-m="${m.id}">Done</button>`)) : `<p class="mu">No open messages.${done.length ? ' The ones you finished are below.' : ''}</p>`}</div>
  ${done.length ? `<details class="card" id="supDone"${open.length ? '' : ' open'}><summary><b>Done (${done.length})</b></summary>${list(rows(done, m => `<button class="small ghost" data-m="${m.id}" data-open="1">Open again</button>`))}</details>` : ''}`;
    },
    'admin-routing': () => routingCard(routing),
    'admin-setup': () => `
  <div class="card"><h2>Setup</h2><p class="mu" style="margin-top:0">The setup list, most important first. Values are kept encrypted on this server (Admin → Keys) and are never shown here. Admins: <b data-no-tr>${esc(setup.admins.join(', ') || 'none')}</b></p>
    ${(() => { const R = setup.ranked || { tasks: [], done: 0, total: 0, percent: 0 }, L = { blocker: 'Blocker', revenue: 'Unlocks revenue or users', quick: 'Quick win', nice: 'Nice to have' }; return `<div class="setup-progress"><div class="setup-bar" role="progressbar" aria-label="Setup progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${R.percent}"><i style="width:${R.percent}%"></i></div><p class="mu">${R.done} of ${R.total} done. Start at the top: the first items break the site or money flows if they are missing.</p></div><ol class="setup-tasks">${R.tasks.map(x => `<li class="setup-task ${x.status}"><span class="pill ${x.status === 'done' ? '' : 'warn'}">${x.status === 'done' ? 'Done' : x.status === 'attention' ? 'Needs attention' : 'Not started'}</span> <b>${x.rank}. ${esc(x.name)}</b> <span class="mu">${L[x.tier] || ''}</span><p class="mu">${esc(x.why)} About ${x.min} min.</p><code data-no-tr>${esc(x.env)}</code>${x.status === 'done' ? '' : ` <a class="btn ghost" href="${esc(x.go)}">Do it</a>`}</li>`).join('')}</ol>`; })()}
    ${setup.googleRedirects?.length ? `<details style="margin-top:10px"><summary>Sign-in return addresses (paste into Google and GitHub)</summary><p class="mu">Google Cloud console → APIs &amp; Services → Credentials → your OAuth client → <b>Authorized redirect URIs</b>: add each line.</p><pre data-no-tr style="white-space:pre-wrap">${esc(setup.googleRedirects.join('\n'))}</pre><p class="mu">GitHub → Settings → Developer settings → OAuth Apps → your app → <b>Authorization callback URL</b>:</p><pre data-no-tr>${esc(setup.githubRedirect)}</pre></details>` : ''}
    ${setup.emailError?.msg ? `<p class="banner err">Last email failed: ${esc(setup.emailError.msg)}</p>` : ''}
    <p><button class="ghost" id="testEmail">Send me a test email</button><span class="err"></span></p>
    <p class="mu small-print">Password-reset emails need RESEND_API_KEY and EMAIL_FROM on a domain you verified at resend.com (e.g. <span data-no-tr>Brightolio &lt;no-reply@yourdomain.com&gt;</span>). Without EMAIL_FROM, Resend's test sender only delivers to your own Resend address.</p>
    <p class="mu" style="font-size:var(--t-xs)">To change one, open <a href="#/admin-keys">Keys</a>. Changes take effect on the server without a restart.</p></div>`,
  };
  view.innerHTML = `<h1>Admin</h1>${tabs}${sections[tab]()}`;
  if ($('#treasuryBox', view)) import('./sponsored.js').then(m => m.treasuryCard($('#treasuryBox', view), shared)).catch(() => {});
  if ($('#testEmail', view)) act($('#testEmail', view), async () => `Sent to ${(await api('/admin/test-email', { body: {} })).to}. Check the inbox (and spam).`, $('#testEmail', view).nextElementSibling);
  if ($('#assess', view)) act($('#assess', view), async () => { const r = await api('/admin/assess-fees', { body: {} }); render.soon(1200); return `Assessed ${r.length} accounts, ${money(r.reduce((a, x) => a + (x.fee || 0), 0))} in new fees`; });
  $$('[data-l]', view).forEach(b => (b.onclick = async () => { await api('/admin/ledger/' + b.dataset.l, { body: { status: b.dataset.s } }); render(); }));
  $$('[data-m]', view).forEach(b => (b.onclick = async () => { await api('/admin/messages/' + b.dataset.m, { body: b.dataset.open ? { open: true } : {} }); render(); }));
  if ($('#emailConfirm', view)) import('./confirm-email.js').then(m => m.switchCard($('#emailConfirm', view), { $, api, esc })).catch(() => {});
  if ($('#userSplit', view)) import('./accountcheck.js').then(m => m.splitCard($('#userSplit', view), { esc, api })).catch(() => { $('#userSplit', view)?.remove(); });
  if ($('#acctCheck', view)) import('./accountcheck.js').then(m => { m.accountCheckCard($('#acctCheck', view), { $, $$, esc, api, act, date }); return m.markUsers(view, { $$, esc, api }); }).catch(() => {});
  const uerr = $('#userErr', view);
  const userCall = async (id, body) => { uerr.textContent = ''; try { await api('/admin/users/' + id, { body }); render(); } catch (e) { uerr.textContent = e.message; } };
  $$('[data-plan]', view).forEach(sel => (sel.onchange = () => userCall(sel.dataset.plan, { plan: sel.value })));
  $$('[data-role]', view).forEach(b => (b.onclick = async () => {
    // The answer stands next to the button: the line under a long list is off the screen.
    const say = t => { let e = b.parentElement.querySelector('.err'); if (!e) { e = document.createElement('div'); e.className = 'err'; e.setAttribute('role', 'alert'); b.after(e); } e.textContent = t; };
    b.disabled = true; try { await api('/admin/users/' + b.dataset.role, { body: { role: b.dataset.to } }); render(); } catch (e) { say(e.message); b.disabled = false; }
  }));
  if ($('#livePnlLoad', view)) act($('#livePnlLoad', view), async () => {
    const d = await api('/admin/users/live-pnl'), sg = x => `<b class="${cls(x)}">${money(x)}</b>`;
    $('#livePnlOut', view).innerHTML = d.count ? `<div class="stats"><div class="stat"><span>Users with real money</span><b>${d.count}</b></div><div class="stat"><span>Total P&amp;L</span>${sg(d.total)}</div><div class="stat"><span>Open (unrealized)</span>${sg(d.open)}</div><div class="stat"><span>Realized</span>${sg(d.realized)}</div><div class="stat"><span>Today</span>${sg(d.today)}</div><div class="stat"><span>Equity</span><b>${money(d.equity)}</b></div></div>
      <div class="tablewrap"><table class="slim"><tr><th>User</th><th class="num">Total</th><th class="num">Open</th><th class="num">Realized</th><th class="num">Today</th><th class="num">Equity</th></tr>${d.users.map(u => `<tr><td data-no-tr>${esc(u.email || '#' + u.userId)}${u.error ? ` <span class="err">${esc(u.error)}</span>` : ''}</td><td class="num">${sg(u.total)}</td><td class="num">${sg(u.open)}</td><td class="num">${sg(u.realized)}</td><td class="num">${sg(u.today)}</td><td class="num">${money(u.equity)}</td></tr>`).join('')}</table></div>` : 'No users have a real-money account connected yet.';
    return 'Loaded';
  });
  $$('[data-more]', view).forEach(b => (b.onclick = async () => {
    const id = b.dataset.more, row = $(`.userMore[data-for="${id}"]`, view), open = row.hidden;
    row.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (!open) return;
    const box = row.firstElementChild;
    const draw = async (fresh = false) => {
      const [u, p] = await Promise.all([api('/admin/users/' + id), api(`/admin/users/${id}/pnl${fresh ? '?fresh=1' : ''}`).catch(e => ({ error: e.message, accounts: [] }))]);
      const sg = x => (x == null ? '-' : `<b class="${cls(x)}">${money(x)}</b>`);
      box.innerHTML = `<div class="grid" style="gap:12px">
        <div><h3 style="margin:0 0 6px">Account</h3><ul class="plain"><li>Plan: <b>${esc(u.plan || 'free')}</b>${u.plan_status ? ` (${esc(u.plan_status)})` : ''}${u.plan_renews ? ` · renews ${date(u.plan_renews)}` : ''}</li><li>Last sign-in: ${u.lastLogin ? `${date(u.lastLogin.at)} (${esc(u.lastLogin.event)})` : '-'}</li><li>Signed in on ${u.sessions} device${u.sessions === 1 ? '' : 's'}</li><li>Credits: ${u.credits ?? '-'}</li><li>Paper account: ${u.paper ? `${money(u.paper.equity)} (${u.paper.positions} positions)` : '-'}</li><li>Connected: ${u.accounts.map(a => `${esc(a.name)} <span class="pill ${a.live ? 'warn' : ''}">${a.live ? 'real money' : 'paper'}</span>`).join(', ') || 'only the paper account'}</li>${u.stripe_customer ? `<li>Stripe customer: <code>${esc(u.stripe_customer)}</code></li>` : ''}</ul></div>
        <div><h3 style="margin:0 0 6px">Real-money P&amp;L</h3>${p.accounts?.length ? `<div class="stats"><div class="stat"><span>Total</span>${sg(p.total)}</div><div class="stat"><span>Open</span>${sg(p.open)}</div><div class="stat"><span>Realized</span>${sg(p.realized)}</div><div class="stat"><span>Today</span>${sg(p.today)}</div></div><table class="slim">${p.accounts.map(a => `<tr><td>${esc(a.name)}</td><td class="num">${a.error ? `<span class="err">${esc(a.error)}</span>` : `${sg(a.total)} · equity ${money(a.equity)}`}</td></tr>`).join('')}</table>` : `<p class="mu">${p.error ? esc(p.error) : 'No real-money account connected.'}</p>`}<button class="small ghost" data-fresh>Refresh</button></div></div>
        <div class="row" style="margin-top:10px;gap:8px"><button class="small ghost" data-signout>Sign out everywhere</button>${u.role === 'admin' ? '' : '<button class="small danger" data-del>Delete account…</button>'}</div><div class="err"></div>`;
      const err = $('.err', box);
      $('[data-fresh]', box).onclick = () => draw(true);
      $('[data-signout]', box).onclick = async () => { try { const r = await api(`/admin/users/${id}/signout`, { body: {} }); err.textContent = ''; $('[data-signout]', box).textContent = `Signed out (${r.sessions})`; } catch (e) { err.textContent = e.message; } };
      if ($('[data-del]', box)) $('[data-del]', box).onclick = async () => {
        const c = await secureConfirm({ admin: true, title: `Delete ${u.email}?`, html: `<p>This deletes the account and all its data (strategies, bots, alerts, paper account, connections, settings) for good.${u.stripe_customer ? ' Their Stripe subscription is cancelled now.' : ''} Brokerage accounts at the broker are not closed. The security and order audit logs are kept.</p>`, word: 'DELETE', okText: 'Delete account' });
        if (!c) return;
        try {
          const r = await api('/admin/users/' + id, { method: 'DELETE', body: { word: c.typed, password: c.password, confirm: c.confirm } });
          b.closest('tr').hidden = true; row.hidden = true;
          uerr.textContent = `Deleted ${r.email}.${r.stripe?.cancelled ? ` Cancelled ${r.stripe.cancelled} subscription(s).` : ''}${r.stripe?.error ? ' Stripe: ' + r.stripe.error : ''}`;
        } catch (e) { err.textContent = e.message; }
      };
    };
    try { await draw(); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }));
  if ($('#userFind', view)) $('#userFind', view).oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#userTable tr[data-email]', view).forEach(tr => (tr.hidden = !!q && !tr.dataset.email.toLowerCase().includes(q))); };
}

export function registerAdminMain(own, kit) {
  setup(kit);

}
