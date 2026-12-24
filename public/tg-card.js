// An admin card whose words and state come from the server (TG-01, src/messaging/telegram.js).
export async function tgCard(el, H, from) {
  const c = from || await H.api('/admin/telegram').catch(() => null); if (!c || !el.isConnected) { if (!c) el.remove(); return; }
  const L = c.labels, b = (k, ghost) => `<button type="button" class="small${ghost ? ' ghost' : ''}" data-tg="${k}">${H.esc(L[k])}</button>`;
  el.innerHTML = `<h2>${H.esc(c.title)}</h2><p>${c.pills.map(([ok, t]) => `<span class="pill ${ok ? 'pos' : 'warn'}">${H.esc(t)}</span>`).join(' ')}</p><p class="mu">${H.esc(c.about)}</p>${c.todo ? `<p class="banner">${H.esc(c.todo)}</p>` : ''}
    <div class="row">${c.has ? b('link', c.linked) : ''}${c.linked ? b('test', true) : ''}${c.has && (c.linked || c.on) ? b(c.on ? 'off' : 'on', c.on) : ''}${c.linked ? b('unlink', true) : ''}</div><div id="tgOpen" aria-live="polite"></div><div class="err" role="alert"></div>`;
  const err = el.querySelector('.err'), on = (k, f) => { const x = el.querySelector(`[data-tg=${k}]`); if (x) H.act(x, f, err); };
  on('link', async () => {
    const r = await H.api('/admin/telegram/link', { body: {} }), box = el.querySelector('#tgOpen');
    box.innerHTML = `<div class="row"><a class="btnlink" href="${H.esc(r.url)}" target="_blank" rel="noopener noreferrer">${H.esc(L.open)}</a>${b('check', true)}</div>`;
    const was = c.linked; on('check', async () => { const n = await H.api('/admin/telegram/check', { body: {} }); if (n.pending || (!was && !n.linked)) throw new Error(L.waiting); tgCard(el, H, n); return ''; });
    return '';
  });
  on('test', async () => { await H.api('/admin/telegram/test', { body: {} }); return 'Sent'; });
  for (const k of ['on', 'off']) on(k, async () => { tgCard(el, H, await H.api('/admin/telegram', { method: 'PUT', body: { on: k === 'on' } })); return ''; });
  on('unlink', async () => { tgCard(el, H, await H.api('/admin/telegram/link', { method: 'DELETE' })); return ''; });
}
// A card whose words, state and buttons all come from the server (VON-01).
export async function buttonCard(el, H, path, from) {
  const c = from || await H.api(path).catch(() => null); if (!c || !el.isConnected) { if (!c) el.remove(); return; }
  el.innerHTML = `<h2>${H.esc(c.title)}</h2><p>${c.pills.map(([ok, t]) => `<span class="pill ${ok ? 'pos' : 'warn'}">${H.esc(t)}</span>`).join(' ')}</p><p class="mu">${H.esc(c.about)}</p>${c.todo ? `<p class="banner">${H.esc(c.todo)}</p>` : ''}
    <div class="row">${c.buttons.map(b => `<button type="button" class="small ghost" data-b="${H.esc(b.id)}">${H.esc(b.label)}</button>`).join('')}</div>${(c.copy || []).map((x, i) => `<label>${H.esc(x.label)}<textarea readonly rows="${x.value.includes('\n') ? 5 : 1}" data-no-tr dir="ltr" style="font-family:monospace;font-size:13px">${H.esc(x.value)}</textarea></label><button type="button" class="small ghost" data-copy="${i}">Copy</button>`).join('')}<p role="status">${H.esc(c.note || '')}</p><div class="err" role="alert"></div>`;
  for (const b of el.querySelectorAll('[data-copy]')) H.act(b, async () => { await navigator.clipboard.writeText(c.copy[+b.dataset.copy].value); return 'Copied'; }, el.querySelector('.err'));
  for (const b of c.buttons) H.act(el.querySelector(`[data-b="${b.id}"]`), async () => { buttonCard(el, H, path, await H.api(b.path, { method: b.method, body: b.body })); return ''; }, el.querySelector('.err'));
}
