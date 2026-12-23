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
