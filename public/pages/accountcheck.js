// Admin → Users: the account check (ACCT-01). Every word comes from the server (src/admin/accountcheck.js).
export function accountCheckCard(box, { $, $$, esc, api, act, date }) {
  act($('button', box), async () => {
    const d = await api('/admin/users/check'), out = $('.acout', box); let pick = '';
    const tone = { real: 'pos', test: 'warn', unsure: '', admin: '', own: '' };
    const draw = () => {
      const rows = d.rows.filter(r => !pick || r.label === pick);
      out.innerHTML = `<p class="mu">${esc(d.about)}</p><div class="stats">${d.stats.map(([k, v]) => `<div class="stat"><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>
        <h3>${esc(d.safetyTitle)}</h3>${d.safety.map(s => `<div class="acsafe"><b data-no-tr>${esc(s.email)}</b> <span class="pill">${esc(s.role)}</span><div class="mu">${s.facts.map(esc).join(' · ')}</div>${s.look.length ? `<ul class="plain">${s.look.map(x => `<li class="warnline">${esc(x)}</li>`).join('')}</ul>` : `<div class="pos">${esc(d.safetyOk)}</div>`}</div>`).join('')}
        <div class="chips">${d.filters.map(([k, t]) => `<button type="button" class="${k === pick ? 'on' : ''}" aria-pressed="${k === pick}" data-f="${esc(k)}">${esc(t)}</button>`).join('')}</div>
        ${rows.length ? `<div class="tablewrap"><table class="slim"><tr>${d.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map(r => `<tr><td data-no-tr>${esc(r.email)}</td><td><span class="pill ${tone[r.label] || ''}">${esc(r.labelText)}</span></td><td>${r.why.map(esc).join('. ') || '-'}</td><td>${esc(r.how)}</td><td>${date(r.joined)}</td><td>${r.lastSignIn ? date(r.lastSignIn) : esc(d.never)}</td></tr>`).join('')}</table></div>` : `<p class="mu">${esc(d.empty)}</p>`}${d.limit ? `<p class="mu">${esc(d.limit)}</p>` : ''}`;
      $$('[data-f]', out).forEach(b => (b.onclick = () => { pick = b.dataset.f; draw(); $(`[data-f="${pick}"]`, out).focus({ preventScroll: true }); }));
    };
    draw(); return '';
  });
}
