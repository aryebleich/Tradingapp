// INBOX-01: #/inbox, every message the member was sent (alerts, order receipts, new-key notices,
// reports), newest first, read and unread. Opened from the bell in the top bar.
const KIND = { alerts: 'Alert', orders: 'Order', reports: 'Report', account: 'Account' };
const MUTE_NAMES = { alerts: 'Alerts (prices, news, volume, Reality Check)', reports: 'Reports (weekly brief, monthly books)', account: 'Account notices (billing, trial, brokerage application)' };
const FILTERS = [['', 'All'], ['unread', 'Unread'], ['alerts', 'Alerts'], ['orders', 'Orders'], ['reports', 'Reports'], ['account', 'Account']];
const ago = t => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};
export function registerInbox(routes, H) {
  const { $, esc, api } = H;
  routes.inbox = async (view, q) => {
    const f = FILTERS.some(([k]) => k === q.get('f')) ? q.get('f') : '';
    view.innerHTML = `<h1>Inbox</h1>
      <p class="mu">Every alert, order receipt and notice we sent you, kept here even when notifications are off.</p>
      <div class="card ibox">
        <div class="ibox-bar"><div class="ibox-f" role="tablist" aria-label="Show">${FILTERS.map(([k, n]) => `<a role="tab" href="#/inbox${k ? '?f=' + k : ''}" class="${k === f ? 'on' : ''}" aria-selected="${k === f}">${n}</a>`).join('')}</div>
          <button type="button" class="ghost small" id="ibAll">Mark all as read</button></div>
        <ul class="ibox-list" id="ibList"><li class="mu">Loading…</li></ul>
        <button type="button" class="ghost small" id="ibMore" hidden>Show older</button>
      </div>
      <details class="card ibox-prefs"><summary><b>Choose what the inbox keeps</b></summary>
        <p class="mu">Receipts for orders are always kept: they are how you would notice an order you did not place.</p>
        <form id="ibPrefs"><div id="ibKinds" class="mu">Loading…</div><button class="small" type="submit">Save</button> <span id="ibSaved" class="mu" role="status"></span></form></details>
      <p class="mu small-print">We keep your latest 300 messages. To get them on your phone as well, turn on notifications in <a href="#/settings">Settings</a>.</p>`;
    const list = $('#ibList', view), more = $('#ibMore', view);
    let last = 0, first = true;
    const item = m => `<li class="ibox-i${m.read ? '' : ' new'}" data-id="${m.id}"><a href="${esc(m.link || '#/dashboard')}" data-ib="${m.id}">
        <span class="ibox-dot" aria-hidden="true"></span>
        <span class="ibox-t"><b>${esc(m.title || 'Brightolio')}</b> <span class="pill">${KIND[m.kind] || 'Alert'}</span>${m.read ? '' : ' <span class="sr-only">unread</span>'}<br><span>${esc(m.body)}</span></span>
        <time class="mu" datetime="${new Date(m.at).toISOString()}" title="${esc(new Date(m.at).toLocaleString())}">${ago(m.at)}</time></a></li>`;
    async function load() {
      const p = new URLSearchParams({ limit: '30' });
      if (f === 'unread') p.set('unread', '1'); else if (f) p.set('kind', f);
      if (last) p.set('before', String(last));
      const d = await api('/inbox?' + p).catch(e => ({ error: e.message }));
      if (d.error) { list.innerHTML = `<li class="err">${esc(d.error)}</li>`; return; }
      if (first) list.innerHTML = '';
      first = false;
      if (!d.messages.length && !last) list.innerHTML = `<li class="mu ibox-empty">${f === 'unread' ? 'Nothing unread. You are all caught up.' : 'Nothing here yet. Price and news alerts, order receipts and notices about new keys will show up here.'}</li>`;
      else list.insertAdjacentHTML('beforeend', d.messages.map(item).join(''));
      if (d.messages.length) last = d.messages[d.messages.length - 1].id;
      more.hidden = !d.more;
    }
    const read = async body => { await api('/inbox/read', { body }).catch(() => null); dispatchEvent(new Event('qp:inbox')); };
    list.onclick = e => {
      const a = e.target.closest('a[data-ib]'); if (!a) return;
      const li = a.closest('li'); if (li.classList.contains('new')) { li.classList.remove('new'); read({ ids: [Number(a.dataset.ib)] }); }
    };
    $('#ibAll', view).onclick = async () => { await read({ all: true }); for (const li of list.querySelectorAll('li.new')) li.classList.remove('new'); if (f === 'unread') { last = 0; first = true; await load(); } };
    more.onclick = () => load();
    const prefs = await api('/inbox/prefs').catch(() => ({ mute: [], mutable: [] }));
    $('#ibKinds', view).innerHTML = (prefs.mutable || []).map(k => `<label class="ibox-kind"><input type="checkbox" name="keep" value="${esc(k)}" ${prefs.mute.includes(k) ? '' : 'checked'}> ${esc(MUTE_NAMES[k] || k)}</label>`).join('');
    $('#ibPrefs', view).onsubmit = async e => {
      e.preventDefault();
      const keep = new Set([...view.querySelectorAll('#ibKinds input:checked')].map(i => i.value));
      const r = await api('/inbox/prefs', { method: 'PUT', body: { mute: (prefs.mutable || []).filter(k => !keep.has(k)) } }).catch(err => ({ error: err.message }));
      $('#ibSaved', view).textContent = r.error ? r.error : 'Saved.';
    };
    await load();
  };
}
