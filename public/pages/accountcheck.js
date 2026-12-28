// Admin → Users: who opened each account and with what, in the list (ACCT-02), and the account check (ACCT-01). Every word comes from the server (src/admin/accountcheck.js).
const TONE = { real: 'pos', test: 'warn', bot: 'warn' };
export async function markUsers(view, { $$, esc, api }) {
  const cells = $$('[data-who]', view); if (!cells.length) return;
  const check = await api('/admin/users/check'), by = new Map(check.rows.map(r => [String(r.id), r]));
  for (const c of cells) { const r = by.get(c.dataset.who); if (r) { c.innerHTML = `<span class="pill ${TONE[r.label] || ''}" title="${esc(r.why.join('. '))}">${esc(r.labelText)}</span> <span class="pill" title="Opened in: ${esc(r.made)}">${esc(r.usesText)}</span>`; const d = c.closest('tr').dataset; d.email += ` ${r.labelText} ${r.made} ${r.usesText}`; d.type = r.label; d.uses = r.uses; } }
  filters(view, check.split, esc);
}
// The two lists over the user table: type, and app, website or both. A number on the Overview opens them filled in.
function filters(view, s, esc) {
  const box = view.querySelector('#userPick'), find = view.querySelector('#userFind'); if (!box || !find) return;
  const q = new URLSearchParams(location.hash.split('?')[1] || ''), list = (id, label, l) => `<label>${label}<select id="${id}"><option value="">All</option>${l.map(([k, t]) => `<option value="${esc(k)}" ${q.get(id === 'pickType' ? 'type' : 'uses') === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  box.innerHTML = list('pickType', 'Type', s.types) + list('pickUses', 'Uses', s.uses) + '<span class="mu" id="pickCount" role="status"></span>';
  const type = box.querySelector('#pickType'), uses = box.querySelector('#pickUses');
  const draw = () => { const w = find.value.trim().toLowerCase(); let n = 0; for (const tr of view.querySelectorAll('#userTable tr[data-email]')) { const d = tr.dataset, on = (!w || d.email.toLowerCase().includes(w)) && (!type.value || d.type === type.value) && (!uses.value || d.uses === uses.value); tr.hidden = !on; if (on) n++; else { const more = tr.nextElementSibling; if (more?.matches('.userMore')) more.hidden = true; tr.querySelector('[data-more]')?.setAttribute('aria-expanded', 'false'); } } box.querySelector('#pickCount').textContent = `${n} shown`; };
  find.oninput = type.onchange = uses.onchange = draw; draw();
}
export async function splitCard(box, { esc, api }) {
  const s = await api('/admin/users/split'), link = (n, type, uses) => (n ? `<a href="#/admin-users?${new URLSearchParams({ ...(type ? { type } : {}), ...(uses ? { uses } : {}) })}">${n}</a>` : '0');
  box.innerHTML = `<h2>${esc(s.title)}</h2><div class="tablewrap"><table><tr><th>${esc(s.head)}</th>${s.uses.map(([, t]) => `<th>${esc(t)}</th>`).join('')}<th>${esc(s.allText)}</th></tr>${s.rows.map(r => `<tr><td><b>${esc(r.text)}</b></td>${r.n.map((n, i) => `<td${n ? '' : ' class="zero"'}>${link(n, r.type, s.uses[i][0])}</td>`).join('')}<td><b>${link(r.all, r.type, '')}</b></td></tr>`).join('')}</table></div>${s.note ? `<p class="mu small-print">${esc(s.note)}</p>` : ''}`;
}
export function accountCheckCard(box, { $, $$, esc, api, act, date }) {
  act($('button', box), async () => {
    const d = await api('/admin/users/check'), out = $('.acout', box); let pick = '';
    
    const draw = () => {
      const rows = d.rows.filter(r => !pick || r.label === pick);
      out.innerHTML = `<p class="mu">${esc(d.about)}</p><div class="stats">${d.stats.map(([k, v]) => `<div class="stat"><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>
        <h3>${esc(d.safetyTitle)}</h3>${d.safety.map(s => `<div class="acsafe"><b data-no-tr>${esc(s.email)}</b> <span class="pill">${esc(s.role)}</span><div class="mu">${s.facts.map(esc).join(' · ')}</div>${s.look.length ? `<ul class="plain">${s.look.map(x => `<li class="warnline">${esc(x)}</li>`).join('')}</ul>` : `<div class="pos">${esc(d.safetyOk)}</div>`}</div>`).join('')}
        <div class="chips">${d.filters.map(([k, t]) => `<button type="button" class="${k === pick ? 'on' : ''}" aria-pressed="${k === pick}" data-f="${esc(k)}">${esc(t)}</button>`).join('')}</div>
        ${rows.length ? `<div class="tablewrap"><table class="slim"><tr>${d.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map(r => `<tr><td data-no-tr>${esc(r.email)}</td><td><span class="pill ${TONE[r.label] || ''}">${esc(r.labelText)}</span></td><td>${r.why.map(esc).join('. ') || '-'}</td><td>${esc(r.made)}</td><td>${esc(r.usesText)}</td><td>${esc(r.how)}</td><td>${date(r.joined)}</td><td>${r.lastSignIn ? date(r.lastSignIn) : esc(d.never)}</td></tr>`).join('')}</table></div>` : `<p class="mu">${esc(d.empty)}</p>`}${d.limit ? `<p class="mu">${esc(d.limit)}</p>` : ''}`;
      $$('[data-f]', out).forEach(b => (b.onclick = () => { pick = b.dataset.f; draw(); $(`[data-f="${pick}"]`, out).focus({ preventScroll: true }); }));
    };
    draw(); return '';
  });
}
