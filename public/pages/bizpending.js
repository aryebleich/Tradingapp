// QBO-01: Pending receipts (#/bizpending), only for the owner: what came in by text and still waits for a yes, what did not
// reach QuickBooks yet, and what happened. The set-up words come from the server (src/business/textbooks.js).
const STATE = { new: 'Being fetched', reading: 'Being read', waiting: 'Waits for your yes', asking: 'Amount not readable', duplicate: 'Looks like one you already have', failed: 'Photo did not come through', saving: 'Being saved' };

export async function bizPending(H, el) {
  const esc = H.esc, T = (p, o) => H.api('/biz/owner/texts' + p, o), when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  let d, alive = true, note = new URLSearchParams(location.hash.split('?')[1] || '').get('qbo') || ''; if (note === 'connected') note = 'QuickBooks is connected.'; H.onLeave?.(() => { alive = false; });
  const load = async () => { try { d = await T('/'); if (alive) draw(); } catch (e) { if (alive) el.innerHTML = `<div class="card"><h2>Pending receipts</h2><p class="mu">${esc(e.message)}</p></div>`; } };
  const item = x => {
    const busy = ['new', 'reading', 'saving'].includes(x.status);
    return `<form class="card bp-item" data-item="${x.id}"><div class="bp-head"><h3>${esc(x.vendor || (x.kind === 'spent' ? 'Expense by text' : 'Receipt photo'))}</h3><span class="pill ${x.status === 'waiting' ? '' : 'warn'}">${STATE[x.status] || esc(x.status)}</span>${x.replyFailed ? '<span class="pill warn">The reply did not go out</span>' : ''}<span class="mu small-print">${when(x.at)}</span></div>
      <div class="bp-body">${x.photo ? `<a href="/api/biz/owner/texts/${x.id}/photo" target="_blank" rel="noopener"><img src="/api/biz/owner/texts/${x.id}/photo" alt="The receipt photo; opens larger" loading="lazy"></a>` : ''}
      ${busy ? '<p class="mu">Nothing to do yet.</p>' : `<div class="bp-form"><div class="row"><label>Date<input name="date" type="date" required value="${esc(x.date || d.today)}" max="${d.today}"></label><label>Amount<input name="amount" inputmode="decimal" required placeholder="0.00" value="${x.total ? (+x.total).toFixed(2) : ''}"></label></div>
        <div class="row"><label>Vendor<input name="vendor" required maxlength="80" autocomplete="off" value="${esc(x.vendor || '')}"></label><label>Category<select name="category">${d.categories.map(c => `<option value="${esc(c.code)}" ${(x.category || '6990') === c.code ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
        ${x.tax ? `<p class="mu small-print">Tax on the receipt: ${H.money(x.tax)}, part of the amount.</p>` : ''}<div class="row"><button type="submit">Save expense</button><button type="button" class="ghost" data-drop>Don't save</button></div></div>`}</div><div class="err" role="alert"></div></form>`;
  };
  function draw() {
    const s = d.setup;
    el.innerHTML = `<h2>Pending receipts</h2>${note ? `<p class="card" role="status">${esc(note)}</p>` : ''}
    ${d.items.length ? d.items.map(item).join('') : '<div class="card"><p class="mu">Nothing is waiting. Text a receipt photo to your Brightolio number, or SPENT 25 Vonage texting.</p></div>'}
    ${d.notSent.length ? `<div class="card"><h2>Not in QuickBooks yet</h2><p class="mu small-print">Saved in Business Books.${d.canSend ? '' : ' They can be sent once QuickBooks is connected and on.'}</p><table class="slim nostack">${d.notSent.map(e => `<tr><td>${esc(e.vendor)}<br><small class="mu">${esc(e.date)}</small></td><td class="num">${H.money(e.amount)}</td><td class="num">${d.canSend ? `<button type="button" class="small ghost" data-send="${e.id}" aria-label="Send ${esc(e.vendor)} to QuickBooks">Send</button>` : ''}</td></tr>`).join('')}</table><p class="err" id="bpS" role="alert"></p></div>` : ''}
    <div class="grid"><div class="card" id="bpSet"><h2>Texts and QuickBooks</h2><p>${s.pills.map(([ok, t]) => `<span class="pill ${ok ? 'pos' : 'warn'}">${esc(t)}</span>`).join(' ')}</p>${s.todo.map(t => `<p class="small-print">${esc(t)}</p>`).join('')}
      ${d.quickbooks.connected ? `<details id="bpMap" ${d.needsMap ? 'open' : ''}><summary>QuickBooks accounts</summary><div class="mu">Loading…</div></details>` : ''}
      <div class="row bp-btns">${s.buttons.map((b, i) => `<button type="button" class="small ghost" data-b="${i}">${esc(b.label)}</button>`).join('')}</div><div id="bpOut" role="status"></div></div>
    <div class="card"><h2>What happened</h2>${d.log.length ? `<div class="bp-log" tabindex="0" role="region" aria-label="What happened"><table class="slim nostack">${d.log.map(l => `<tr><td class="mu">${when(l.at)}</td><td>${esc(l.what)}</td><td class="num mu">${l.item ? '#' + l.item : ''}</td></tr>`).join('')}</table></div>` : '<p class="mu">Nothing yet.</p>'}</div></div>`;
    wire(s);
  }
  function wire(s) {
    const $ = q => el.querySelector(q), all = q => [...el.querySelectorAll(q)];
    all('[data-item]').forEach(f => {
      const err = f.querySelector('.err'), run = async (b, fn) => { b.disabled = true; err.textContent = ''; try { note = (await fn()) || ''; await load(); } catch (e) { err.textContent = e.message; b.disabled = false; } };
      f.onsubmit = ev => { ev.preventDefault(); const b = f.querySelector('[type=submit]'); if (!b || b.disabled) return; run(b, async () => (await T(`/${f.dataset.item}/approve`, { body: { date: f.date.value, amount: f.amount.value.replace(/[$,\s]/g, ''), vendor: f.vendor.value, category: f.category.value } })).words); };
      const x = f.querySelector('[data-drop]'); if (x) x.onclick = () => { if (confirm('Drop this one? Its photo is deleted too.')) run(x, () => T('/' + f.dataset.item, { method: 'DELETE' }).then(() => 'Dropped. Nothing was saved.')); };
    });
    all('[data-send]').forEach(b => (b.onclick = async () => { b.disabled = true; try { note = (await T('/send/' + b.dataset.send, { body: {} })).words; await load(); } catch (e) { $('#bpS').textContent = e.message; b.disabled = false; } }));
    all('[data-b]').forEach(b => (b.onclick = async () => {
      const a = s.buttons[+b.dataset.b], out = $('#bpOut'); if (a.sure && !confirm(a.sure)) return; b.disabled = true; out.className = 'mu'; out.textContent = 'Working…';
      try {
        const r = await T(a.path, { method: a.method, body: a.body || {} }); if (r.url) { location.href = r.url; return; }
        if (r.lines) { out.className = ''; out.innerHTML = `<ul class="bp-check">${r.lines.map(l => `<li><span class="pill ${l.ok ? 'pos' : 'warn'}">${l.ok ? 'OK' : 'Look'}</span> ${esc(l.text)}</li>`).join('')}</ul>`; b.disabled = false; } else { note = ''; await load(); }
      } catch (e) { out.className = 'err'; out.textContent = e.message; b.disabled = false; }
    }));
    const m = $('#bpMap'); if (m) { const fill = async () => { if (!m.open || m.dataset.done) return; m.dataset.done = 1; const box = m.querySelector('div'); try {
      const l = await T('/quickbooks/accounts'), sel = (k, t, f) => `<label>${t}<select name="${k}"><option value="">Pick one</option>${l.filter(f).map(a => `<option value="${esc(a.id)}" ${d.quickbooks.map[k] === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>`;
      box.className = ''; box.innerHTML = `<form>${sel('bank', 'Expenses are paid from', a => a.type === 'Bank')}${sel('card', 'Paid with the credit card', a => a.type === 'Credit Card')}${sel('other', 'When no category matches', a => /Expense|Cost of Goods/.test(a.type))}<button type="submit" class="small">Save accounts</button><div class="err" role="alert"></div></form>`;
      box.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const f = ev.target; try { await T('/quickbooks/map', { method: 'PUT', body: { bank: f.bank.value, card: f.card.value, other: f.other.value } }); note = 'Accounts saved.'; await load(); } catch (e) { f.querySelector('.err').textContent = e.message; } };
    } catch (e) { box.textContent = e.message; m.dataset.done = ''; } }; m.ontoggle = fill; fill(); }
  }
  await load();
}
