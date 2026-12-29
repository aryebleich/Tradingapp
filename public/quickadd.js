// A-08 (docs/PRO_SPEC.md): add a symbol to any watchlist from any screen: the button next to a symbol ([data-wladd]), the profile of
// a stock, the search, or Shift+W for the symbol being looked at. A tick adds it, taking the tick away removes it.
import { byFolder } from './watch-core.js';
import { symbolOf } from './tabbar.js';
import { toast } from './fx.js';

export async function quickAdd(H, symbol, opener = document.activeElement) {
  const esc = H.esc, sym = String(symbol || '').trim().toUpperCase(); document.querySelector('dialog.wladd')?.remove();
  const d = document.createElement('dialog'); d.className = 'wladd'; d.setAttribute('aria-labelledby', 'waH');
  d.innerHTML = `<h2 id="waH">${sym ? `<span data-no-tr>${esc(sym)}</span> in your watchlists` : 'Add to a watchlist'}</h2>${sym ? '' : '<label>Symbol<input name="sym" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="20" placeholder="AAPL" data-no-tr></label>'}<div data-l><p class="mu">Loading</p></div>
    <form class="row" data-new><input name="name" maxlength="64" placeholder="New watchlist name" aria-label="New watchlist name"><button class="small">Create and add</button></form><div class="err" role="status"></div><div class="row" style="justify-content:flex-end"><a href="#/watchlists" data-x>Open watchlists</a><button type="button" class="small" data-x>Done</button></div>`;
  document.body.append(d); d.onclose = () => { d.remove(); opener?.isConnected && opener.focus?.(); }; d.addEventListener('click', e => { if (e.target.closest('[data-x]')) d.close(); }); d.showModal();
  const box = d.querySelector('[data-l]'), err = d.querySelector('.err'), now = () => sym || symbolOf(d.querySelector('[name=sym]').value); let lists = [];
  const draw = () => {
    const s = now(), group = ([f, l]) => `${f ? `<h3 data-no-tr>${esc(f)}</h3>` : ''}${l.map(w => `<label class="chk"><input type="checkbox" value="${esc(w.id)}" ${w.assets.some(a => a.symbol === s) ? 'checked' : ''} ${s ? '' : 'disabled'}> <span data-no-tr>${esc(w.name)}</span> <span class="mu">${w.assets.length}</span></label>`).join('')}`;
    box.innerHTML = byFolder(lists).map(group).join('');
  };
  try { lists = await H.api('/watchlists'); draw(); } catch (e) { box.textContent = e.message; return; }
  d.querySelector('[name=sym]')?.addEventListener('input', draw); d.querySelector('[name=sym]')?.focus();
  box.onchange = async e => {
    const c = e.target, w = lists.find(x => x.id === c.value), s = now(); if (!w || !s) return; c.disabled = true; err.textContent = '';
    try { const r = c.checked ? await H.api(`/watchlists/${encodeURIComponent(w.id)}/assets`, { body: { symbol: s } }) : await H.api(`/watchlists/${encodeURIComponent(w.id)}/assets/${encodeURIComponent(s)}`, { method: 'DELETE' }); lists = lists.map(x => (x.id === w.id ? { ...x, ...r } : x)); document.dispatchEvent(new CustomEvent('bo:watch', { detail: w.id })); }
    catch (x) { c.checked = !c.checked; err.textContent = x.message; } c.disabled = false; draw(); box.querySelector(`[value="${CSS.escape(w.id)}"]`)?.focus();
  };
  d.querySelector('[data-new]').onsubmit = async e => {
    e.preventDefault(); const name = e.target.name.value.trim(), s = now(); err.textContent = ''; if (!s) { err.textContent = 'Enter a symbol first.'; return; } if (!name) { e.target.name.focus(); return; }
    try { const w = await H.api('/watchlists', { body: { name, symbols: [s] } }); d.close(); toast({ title: `${s} added to ${w.name}`, href: '#/watchlists?id=' + encodeURIComponent(w.id) }); document.dispatchEvent(new CustomEvent('bo:watch', { detail: w.id })); } catch (x) { err.textContent = x.message; }
  };
}
/** The small star button for a symbol; the click is handled for the whole app below. */
export const addButton = (esc, s, text = 'Watchlist') => `<button type="button" class="small ghost wlb" data-wladd="${esc(s)}" aria-label="Add ${esc(s)} to a watchlist"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100-4.400-4.300 6.100-.9z"/></svg>${text ? `<span>${esc(text)}</span>` : ''}</button>`;
export function wireQuickAdd(H) {
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-wladd]'); if (!b || !H.me()) return; e.preventDefault(); e.stopPropagation(); quickAdd(H, b.dataset.wladd === '*' ? current() : b.dataset.wladd, b); });
  addEventListener('keydown', e => { if (e.key !== 'W' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || !H.me() || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea,select,[contenteditable]')) return; e.preventDefault(); quickAdd(H, current()); });
}
const current = () => { const q = new URLSearchParams(location.hash.split('?')[1] || ''), s = symbolOf(q.get('symbol')); if (s) return s; try { return symbolOf(localStorage.getItem('qp_symbol')); } catch { return ''; } };
