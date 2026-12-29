// The email card (MAIL-01). Its words, state and samples all come from the server (src/messaging/email.js).
const LOOK = { delivered: ['pos', '✓'], sent: ['', '→'], delayed: ['warn', '…'], bounced: ['neg', '✕'], complained: ['neg', '!'], failed: ['neg', '✕'], blocked: ['neg', '✕'] };
export async function mailCard(el, H, from) {
  const d = from || await H.api('/admin/email').catch(() => null); if (!d || !el.isConnected) { if (!d) el.remove(); return; }
  const w = d.words, esc = H.esc, S = s => `<span class="pill ${LOOK[s]?.[0] ?? ''}">${LOOK[s]?.[1] ?? ''} ${esc(s)}</span>`, again = async p => mailCard(el, H, await p), keep = [...H.$$('details[open]', el)].map(x => x.dataset.k);
  const counts = c => Object.entries(c).map(([k, n]) => `${S(k)} ${n}`).join(' ') || '<span class="mu">None yet</span>', D = (k, title, body) => `<details data-k="${k}" ${keep.includes(k) ? 'open' : ''}><summary>${esc(title)}</summary>${body}</details>`;
  el.innerHTML = `<h2>${esc(w.title)}</h2><p class="mu">${esc(w.about)}</p>${!d.ready || !d.sender ? `<p class="banner">${esc(w.noKey)}</p>` : ''}
    ${d.ready && !d.hook ? `<div class="banner"><p style="margin:0 0 8px">${esc(w.hookTodo)}</p><button type="button" class="small" data-m="connect">${esc(w.connect)}</button></div>` : ''}
    <div class="stats"><div class="stat"><span>${esc(w.day)}</span><div>${counts(d.day)}</div></div><div class="stat"><span>${esc(w.month)}</span><div>${counts(d.month)}</div></div>${d.quota ? `<div class="stat"><span>Used today</span><b>${d.quota.used} of ${d.quota.of}</b></div>` : ''}</div>
    <h3>${esc(w.kinds)}</h3><p class="mu small-print">${esc(w.kindsAbout)}</p>
    ${d.switches.map(s => `<div style="margin:10px 0"><label class="check"><input type="checkbox" data-sw="${esc(s.k)}" ${s.on ? 'checked' : ''}> <b>${esc(s.name)}</b></label><p class="mu small-print" style="margin:2px 0 0">${esc(s.about)}</p></div>`).join('')}
    ${d.switches.every(s => s.on) ? '' : `<button type="button" class="small ghost" data-m="all">${esc(w.allOn)}</button>`}<div class="err" role="status" aria-live="polite"></div>
    ${D('look', w.look, `<div class="row"><label>Email<select id="mlKind">${d.samples.map(k => `<option>${esc(k)}</option>`).join('')}</select></label><button type="button" class="small ghost" data-m="test">${esc(w.send)}</button></div><iframe id="mlView" sandbox title="${esc(w.look)}" style="width:100%;height:560px;border:1px solid var(--bd);border-radius:12px;background:#fff"></iframe>`)}
    ${D('blocked', `${w.blocked} (${d.blocked.length})`, `<p class="mu small-print">${esc(w.blockedAbout)}</p>${d.blocked.map(b => `<p class="row" style="align-items:center"><span data-no-tr style="overflow-wrap:anywhere">${esc(b.email)}</span> ${S(b.reason)} <button type="button" class="small ghost" data-un="${esc(b.email)}" aria-label="${esc(w.unblock)}: ${esc(b.email)}">${esc(w.unblock)}</button></p>`).join('')}`)}
    <div class="row"><label>${esc(w.address)}<input id="mlAddr" maxlength="160" value="${esc(d.address)}" autocomplete="off"></label><button type="button" class="small ghost" data-m="address">${esc(w.saveAddress)}</button></div>
    ${d.ready && !d.hook ? D('hook', w.manualTitle, `<ol>${w.manual.map((x, i) => `<li>${esc(x)}${i === 1 ? `<br><code data-no-tr style="overflow-wrap:anywhere">${esc(d.hookUrl)}</code>` : ''}</li>`).join('')}</ol>`) : ''}`;
  const err = H.$('.err', el), on = (k, f, out = err) => { const b = H.$(`[data-m=${k}]`, el); if (b) H.act(b, async () => (await f()) || '', out); }, v = id => H.$(id, el).value, put = body => H.api('/admin/email/switch', { method: 'PUT', body });
  for (const c of H.$$('[data-sw]', el)) c.onchange = async () => { try { await again(put({ k: c.dataset.sw, on: c.checked })); H.$(`[data-sw="${c.dataset.sw}"]`, el)?.focus(); } catch (e) { c.checked = !c.checked; err.className = 'err'; err.textContent = e.message; } };
  on('all', () => again(put({ k: 'all', on: true }))); on('connect', () => again(H.api('/admin/email/connect', { body: {} })));
  const look = async () => { const k = v('#mlKind'), f = H.$('#mlView', el); f.srcdoc = (await H.api('/admin/email/sample/' + k)).html; }, box = H.$('[data-k=look]', el);
  H.$('#mlKind', el).onchange = () => look().catch(() => {}); box.ontoggle = () => { if (box.open) look().catch(() => {}); };
  on('test', async () => `Sent to ${(await H.api('/admin/email/test', { body: { k: v('#mlKind') } })).to}`);
  for (const b of H.$$('[data-un]', el)) H.act(b, async () => { await again(H.api('/admin/email/unblock', { body: { email: b.dataset.un } })); return ''; }, err);
  on('address', async () => { await again(H.api('/admin/email/address', { method: 'PUT', body: { address: v('#mlAddr') } })); dispatchEvent(new Event('qp:mail')); });
}
