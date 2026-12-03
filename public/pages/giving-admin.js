// Admin → Giving (src/wealth/daffy.js): the owner's Daffy fund, with the key from Admin → Keys. The fund balance, recent
// donations, contributions and gifts, and a charity search by name or EIN. Giving from here (real charitable money)
// shows only with the Admin switch "Giving through Daffy from the site" on, and asks for a confirm first.
let H;
export function registerGivingAdmin(routes, helpers) { H = helpers; routes['admin-giving'] = page; }

const money = x => (x == null ? '-' : H.money(x));
const when = t => (t ? H.date(t) : '-');

async function page(view) {
  if (H.me()?.role !== 'admin') { location.hash = '#/dashboard'; return; }
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-giving')}<div class="card"><p class="mu">Loading your Daffy fund…</p></div>`;
  let d; try { d = await H.api('/admin/daffy'); } catch (e) { view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-giving')}<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const tabs = H.adminTabs('admin-giving');
  if (!d.configured) {
    view.innerHTML = `<h1>Admin</h1>${tabs}<div class="card"><h2 style="margin-top:0">Giving with Daffy</h2>
      <p>Add your Daffy API key in <a href="#/admin-keys">Admin → Keys</a> (Giving → DAFFY_API_KEY). Create it at daffy.org → Settings → Developers; it is shown once there and can be revoked.</p>
      <p class="mu" style="margin-bottom:0">Optional: DAFFY_USERNAME, your public Daffy name. The key stays a secret (only its last 4 characters show).</p></div>`;
    return;
  }
  const b = d.balance, err = d.errors || {};
  // One message when Daffy could not be reached at all; otherwise a line under the part that failed.
  const errs = Object.values(err), down = errs.length >= 5 && new Set(errs).size === 1;
  const errLine = k => (err[k] && !down ? `<p class="mu small-print">Daffy did not send this: ${H.esc(err[k])}</p>` : '');
  const tbl = (rows, head, row, empty) => (rows == null ? '' : rows.length ? `<div class="tablewrap"><table><tr>${head}</tr>${rows.map(row).join('')}</table></div>` : `<p class="mu">${empty}</p>`);
  view.innerHTML = `<h1>Admin</h1>${tabs}
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Your Daffy fund</h2>
    <span class="mu">${d.username ? `@${H.esc(d.username)}` : ''}${d.profile?.name ? ` · ${H.esc(d.profile.name)}` : ''}</span></div>
    ${down ? `<p class="banner warn" role="status" style="margin-top:12px">Could not reach Daffy: ${H.esc(errs[0])}. Check the key with Test in <a href="#/admin-keys">Admin → Keys</a>.</p>` : ''}
    ${b ? `<div class="stats" style="margin-top:12px"><div class="stat"><span>Fund value</span><b>${money(b.amount)}</b></div><div class="stat"><span>Available to give</span><b>${money(b.available)}</b></div>
      <div class="stat"><span>Invested</span><b>${money(b.portfolio)}</b></div><div class="stat"><span>Pending deposits</span><b>${money(b.pending)}</b></div></div>` : ''}
    ${errLine('balance')}
    ${d.profile?.causes?.length ? `<p class="mu small-print" style="margin-bottom:0">Your causes: ${d.profile.causes.map(H.esc).join(', ')}</p>` : ''}
  </div>
  <div class="card"${down ? ' hidden' : ''}><h2 style="margin-top:0">Donations</h2>
    ${tbl(d.donations, '<th>Date</th><th>Charity</th><th class="num">Amount</th><th>Status</th>', x => `<tr><td>${when(x.at)}</td><td>${H.esc(x.charity?.name || '-')}${x.charity?.ein ? ` <span class="mu small-print">EIN ${H.esc(x.charity.ein)}</span>` : ''}</td><td class="num">${money(x.amount)}</td><td>${H.esc(x.status || '-')}</td></tr>`, 'No donations yet.')}
    ${errLine('donations')}</div>
  <div class="card"${down ? ' hidden' : ''}><h2 style="margin-top:0">Contributions and gifts</h2>
    ${tbl(d.contributions, '<th>Date</th><th>Type</th><th class="num">Amount</th><th>Status</th>', x => `<tr><td>${when(x.at)}</td><td>${H.esc(x.type || 'Contribution')}</td><td class="num">${money(x.amount)}</td><td>${H.esc(x.status || '-')}</td></tr>`, 'No contributions made with this key.')}
    ${errLine('contributions')}
    ${tbl(d.gifts, '<th>Date</th><th>Gift</th><th class="num">Amount</th><th>Status</th>', x => `<tr><td>${when(x.at)}</td><td>${H.esc(x.name || 'Gift')}</td><td class="num">${money(x.amount)}</td><td>${H.esc(x.status || '-')}</td></tr>`, 'No gifts yet.')}
    ${errLine('gifts')}</div>
  <div class="card"><h2 style="margin-top:0">Find a charity</h2>
    <form id="gvF" class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap"><label style="flex:1 1 240px">Name or EIN<input name="q" maxlength="80" placeholder="Khan Academy, or 26-1544963"></label><button>Search</button></form>
    <div id="gvOut"></div>
    <p class="mu small-print" style="margin-bottom:0">${d.givingOn ? `Giving is on: pick a charity to donate from your fund (at least $${d.min}).` : 'Giving from here is off (Admin → Security → Legal gates → "Giving through Daffy from the site"). You can still give on daffy.org.'}</p>
  </div>`;
  const out = H.$('#gvOut', view);
  H.$('#gvF', view).onsubmit = async e => {
    e.preventDefault();
    const q = H.form(e.target).q.trim(); out.innerHTML = '<p class="mu">Searching…</p>';
    const r = /^\d{2}-?\d{7}$/.test(q) ? await H.api('/admin/daffy/charities/' + encodeURIComponent(q)).then(x => (x.ok ? { ok: true, items: [x.charity] } : x)) : await H.api('/admin/daffy/charities?q=' + encodeURIComponent(q));
    if (!r.ok) { out.innerHTML = `<p class="err">${H.esc(r.error || 'No answer')}</p>`; return; }
    out.innerHTML = r.items.length ? `<ul class="plain">${r.items.filter(Boolean).map(c => `<li style="padding:6px 0;border-top:1px solid var(--bd)"><b>${H.esc(c.name || '-')}</b> <span class="mu small-print">EIN ${H.esc(c.ein || '-')}${c.city ? ` · ${H.esc(c.city)}, ${H.esc(c.state || '')}` : ''}</span>
      ${d.givingOn && c.ein ? ` <button type="button" class="small" data-give="${H.esc(c.ein)}" data-name="${H.esc(c.name || '')}">Give…</button>` : ''}</li>`).join('')}</ul>` : '<p class="mu">No charity found.</p>';
    H.$$('[data-give]', out).forEach(btn => (btn.onclick = () => give(btn.dataset.give, btn.dataset.name, d.min)));
  };
}

// The donation: an amount and an optional note, then the app's confirm dialog with the details; nothing is sent before.
async function give(ein, name, min) {
  const f = window.prompt(`Amount in US dollars to give to ${name} (at least $${min}):`, String(min));
  const amount = +String(f || '').replace(/[$,\s]/g, '');
  if (!amount) return;
  if (!(amount >= min)) { alert(`The smallest Daffy donation is $${min}.`); return; }
  const ok = await H.secureConfirm({ title: 'Give through Daffy?', html: `<p>Give <b>${H.money(amount)}</b> to <b>${H.esc(name)}</b> (EIN ${H.esc(ein)}) from your Daffy fund.</p><p class="mu">This is real money from your donor-advised fund. It cannot be undone here.</p>`, word: 'GIVE', okText: 'Give' });
  if (!ok) return;
  try {
    const r = await H.api('/admin/daffy/donations', { body: { ein, amount, confirm: true } });
    alert(r.ok ? `Donation sent: ${H.money(amount)} to ${name}.` : r.error || 'Daffy refused it.');
    H.render();
  } catch (e) { alert(e.message); }
}
