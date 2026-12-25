// Admin → Sections (SECT-01): a switch for every section. Every word comes from the server (src/admin/sections.js).
export function registerSections(routes, H) {
  const { $, $$, esc, api, act } = H, PATH = '/admin/sections';
  routes['admin-sections'] = async view => {
    if (H.me()?.role !== 'admin') { location.hash = '#/dashboard'; return; }
    const draw = d => {
      const L = d.labels, was = !!$('.secgroups', view), opened = new Set($$('details.secgrp', view).filter(e => e.open).map(e => e.id));
      const sw = (keys, on, name, locked) => `<label class="switch-row" title="${esc(locked || '')}"><input type="checkbox" role="switch" data-keys="${esc(keys.join(' '))}" aria-label="${esc(name)}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}></label>`;
      const row = (x, cls = '') => `<div class="secrow ${cls}"><div><b>${esc(x.name)}</b>${x.locked || x.note ? `<small class="mu">${esc(x.locked || x.note)}</small>` : ''}</div><a href="#/${esc(x.key)}" aria-label="${esc(`${L.open}: ${x.name}`)}">${esc(L.open)}</a>${sw([x.key], x.on, x.name, x.locked)}</div>`;
      const item = x => {
        if (!x.tabs) return row(x);
        const on = x.tabs.filter(t => t.on).length, id = 'sec-' + x.key;
        return `<div class="secrow"><details class="secgrp" id="${esc(id)}" ${(was ? opened.has(id) : on && on < x.tabs.length) ? 'open' : ''}><summary><b>${esc(x.name)}</b> <span class="mu">${on} / ${x.tabs.length}</span></summary>${x.tabs.map(t => row(t, 'sub')).join('')}</details>
          ${sw(x.tabs.filter(t => !t.locked).map(t => t.key), on > x.tabs.filter(t => t.locked).length, `${x.name}: ${L.all}`)}</div>`;
      };
      view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-sections')}<div class="card" data-seckeep><h2>${esc(d.beta.title)}</h2><div class="secrow"><div><b>${esc(d.beta.name)}</b><small class="mu">${esc(d.beta.text)}</small></div><label class="switch-row"><input type="checkbox" role="switch" id="betaSw" aria-label="${esc(d.beta.name)}" ${d.beta.on ? 'checked' : ''}></label></div><p class="mu">${esc(d.beta.about)}</p><div class="err" role="alert"></div></div>
        <div class="card" data-seckeep><h2>${esc(d.title)}</h2><p><span class="pill ${d.offCount ? 'warn' : 'pos'}" role="status">${esc(d.state)}</span></p><p class="mu">${esc(d.about)}</p>
        <div class="row">${d.presets.map(p => `<button type="button" class="small ghost" data-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('')}</div><div class="err" role="alert"></div></div>
        <div class="secgroups" data-seckeep>${d.groups.map(g => `<section class="card"><h2>${esc(g.name)}</h2>${g.note ? `<p class="mu">${esc(g.note)}</p>` : ''}${g.items.map(item).join('')}</section>`).join('')}</div>`;
      const err = $$('.err', view)[1], sw1 = $('#betaSw', view);
      const save = async body => { const n = await api(PATH, { method: 'PUT', body }); await H.refreshMe(); if (view.isConnected) draw(n); H.redrawMenu(); };
      sw1.onchange = async () => { sw1.disabled = true; try { await save({ beta: sw1.checked }); $('#betaSw', view)?.focus({ preventScroll: true }); } catch (e) { sw1.checked = !sw1.checked; sw1.disabled = false; $('.err', view).textContent = e.message; } };
      $$('input[data-keys]', view).forEach(i => (i.onchange = async () => {
        i.disabled = true;
        try { await save({ pages: i.dataset.keys.split(' '), on: i.checked }); $$('input[data-keys]', view).find(x => x.dataset.keys === i.dataset.keys && x.getAttribute('aria-label') === i.getAttribute('aria-label'))?.focus({ preventScroll: true }); }
        catch (e) { i.checked = !i.checked; i.disabled = false; err.textContent = e.message; }
      }));
      $$('[data-preset]', view).forEach(b => act(b, async () => { const p = d.presets.find(x => x.id === b.dataset.preset); if (confirm(p.confirm)) await save({ preset: p.id }); return ''; }, err));
    };
    draw(await api(PATH));
  };
}
