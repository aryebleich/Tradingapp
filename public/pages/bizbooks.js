// BOOKS-01: Business Books (#/bizbooks), only for the owner. The month at the top drives everything on the page.
// The figures come from GET /api/biz/owner (src/business/ownerbooks.js); this file only shows them.
const today = () => new Date().toLocaleDateString('en-CA');
const nameOf = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const step = (m, n) => { const d = new Date(m + '-15T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const keyOf = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

export async function bizBooks(H, el, shrink) {
  const esc = H.esc, B = (p, o) => H.api('/biz/owner' + p, o), usd = v => (v < 0 ? '−' : '') + H.money(Math.abs(v));
  let month = '', d, editing = null, alive = true; H.onLeave?.(() => { alive = false; });
  const row = (t, v, cls = '') => `<tr class="${cls}"><td>${t}</td><td class="num">${usd(v)}</td></tr>`, tile = (t, v, c = '', sub = '') => `<div class="stat"><span>${t}</span><b class="${c}">${usd(v)}</b>${sub ? `<small class="mu">${sub}</small>` : ''}</div>`;
  const load = async () => { try { d = await B('/' + (month ? '?month=' + month : '')); if (!alive) return; month = d.month; draw(); } catch (e) { if (alive) el.innerHTML = `<div class="card"><h2>Business Books</h2><p class="mu">${esc(e.message)}</p></div>`; } };
  function stripeLine() {
    const s = d.stripe; if (!s.ready) return `<p class="mu">${esc(s.note)}</p>`;
    const at = s.at ? ` Read ${new Date(s.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '', cents = v => H.money(v / 100);
    return `${s.mode === 'test' ? '<span class="pill warn">Stripe test data</span> ' : ''}${s.error ? `<span class="pill warn">Not read</span> ${esc(s.error)} <span class="mu">${esc(s.why || '')}</span>` : s.ok ? `<span class="pill pos">Matches Stripe</span> Every movement added up equals your Stripe balance (${s.rows.map(r => esc(r.currency === 'usd' ? cents(r.stripe) : `${r.stripe} ${r.currency.toUpperCase()} units`)).join(', ') || '$0.00'}).`
      : `<span class="pill neg">Does not match Stripe</span> ${s.rows.filter(r => r.stripe !== r.books).map(r => `Stripe says ${cents(r.stripe)}, the movements add up to ${cents(r.books)} (${esc(r.currency.toUpperCase())}).`).join(' ')} Press Read Stripe again.`}${at}`;
  }
  function draw() {
    const m = d.current, s = m.stripe, e = editing ? d.expenses.find(x => x.id === editing) : null, now = d.today.slice(0, 7), date0 = month === now ? d.today : month + '-01';
    el.innerHTML = `<div class="bb-top"><h2>Business Books</h2><div class="bb-month"><button type="button" class="small ghost" data-mo="-1" aria-label="Month before">‹</button><label><span class="sr-only">Month</span><input type="month" id="bbM" value="${month}" min="2015-01" max="${now}"></label><button type="button" class="small ghost" data-mo="1" aria-label="Month after" ${month >= now ? 'disabled' : ''}>›</button></div></div>
    <div class="card"><div class="stats">${tile('Sales', s.sales, '', `${s.count} payment${s.count === 1 ? '' : 's'}`)}${tile('Refunds', s.refunds)}${tile('Stripe fees', s.fees)}${tile('Paid out to your bank', s.payouts)}${tile('Expenses', m.expenses, '', 'with Stripe fees')}${tile('Profit', m.net, H.cls(m.net))}</div>
      <p class="small-print bb-check" role="status">${stripeLine()} ${d.stripe.ready ? '<button type="button" class="small ghost" id="bbSync">Read Stripe again</button>' : ''}</p>${d.otherCurrencies.length ? `<p class="mu small-print">Not in these totals: movements in ${esc(d.otherCurrencies.join(', '))}.</p>` : ''}<p class="err" id="bbErr" role="alert"></p></div>
    <div class="grid">
      <div class="card"><h2>Profit and loss, ${nameOf(month)}</h2><table class="slim nostack">
        ${row('Stripe sales', s.sales)}${m.bankIncome ? row('Other income from the bank', m.bankIncome) : ''}${s.refunds ? row('Refunds', -s.refunds) : ''}${s.disputes ? row('Disputes', -s.disputes) : ''}${row('<b>Income</b>', m.income)}
        ${row('Stripe fees', -s.fees)}${m.categories.map(c => row(esc(c.name), -c.amount)).join('')}${row('<b>Expenses</b>', -m.expenses)}${row(`<b>${m.net < 0 ? 'Loss' : 'Profit'}</b>`, m.net)}</table>
        <h3>Not part of profit</h3><table class="slim nostack">${row('Your own money put in', m.contributions)}${row('Payouts to your bank', s.payouts)}${s.deposits ? row('Deposits that belong to members', s.deposits) : ''}${s.other ? row('Other Stripe movements', s.other) : ''}</table>
        ${m.otherIncome ? `<p class="mu small-print">Bookkeeping also has ${usd(m.otherIncome)} of income this month (invoices or bank lines). It is not added here, because it can be the same money as the Stripe sales.</p>` : ''}</div>
      <form class="card" id="bbX"><h2>${e ? 'Change expense' : 'Add an expense'}</h2>
        <div class="row"><label>Date<input name="date" type="date" required value="${esc(e?.date || date0)}" max="${today() > d.today ? today() : d.today}"></label><label>Amount<input name="amount" inputmode="decimal" required placeholder="0.00" value="${e ? e.amount.toFixed(2) : ''}"></label></div>
        <label>Vendor<input name="vendor" required maxlength="80" autocomplete="off" value="${esc(e?.vendor || '')}"></label>
        <div class="row"><label>Category<select name="category">${d.categories.map(c => `<option value="${esc(c.code)}" ${(e?.category || '6400') === c.code ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><label>Paid with<select name="from">${Object.entries(d.from).map(([k, t]) => `<option value="${k}" ${(e?.from || 'bank') === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
        <p class="mu small-print" id="bbOwn" hidden>This also counts as money you put into the business.</p>
        <label>Note (optional)<input name="note" maxlength="200" value="${esc(e?.note || '')}"></label>
        <label>Receipt, photo or PDF${e?.receipt ? ' (a new one replaces the old one)' : ' (optional)'}<input type="file" name="file" accept="image/*,application/pdf"></label>
        <div class="row"><button type="submit">${e ? 'Save changes' : 'Save expense'}</button>${e ? '<button type="button" class="ghost" id="bbStop">Cancel</button>' : ''}</div><div class="err" role="alert"></div></form>
    </div>
    <div class="card"><h2>Expenses, ${nameOf(month)}</h2>${d.expenses.length ? `<div class="tablewrap"><table class="slim"><tr><th>Date</th><th>Vendor</th><th>Category</th><th class="num">Amount</th><th>Paid with</th><th></th></tr>${d.expenses.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.vendor)}${x.inQuickBooks ? ' <span class="pill">In QuickBooks</span>' : ''}${x.note ? `<br><small class="mu">${esc(x.note)}</small>` : ''}</td><td>${esc(x.categoryName)}</td><td class="num">${usd(x.amount)}</td><td>${esc(d.from[x.from] || '')}</td><td class="nowrap">${x.receipt ? `<a class="btnlink" href="/api/biz/owner/receipts/${x.receipt}" target="_blank" rel="noopener" aria-label="Receipt of ${esc(x.vendor)}">Receipt</a> ` : ''}<button type="button" class="small ghost" data-edit="${x.id}" aria-label="Change ${esc(x.vendor)}">Change</button> <button type="button" class="small ghost" data-del="expenses/${x.id}" data-what="${esc(x.vendor)}, ${usd(x.amount)}">Delete</button></td></tr>`).join('')}</table></div>` : '<p class="mu">No expenses this month.</p>'}</div>
    <div class="grid">
      <div class="card"><h2>Money you put in</h2><p class="mu small-print">Your own money for the business. It is never counted as income.</p>
        <form id="bbC"><div class="row"><label>Date<input name="date" type="date" required value="${esc(date0)}"></label><label>Amount<input name="amount" inputmode="decimal" required placeholder="0.00"></label></div><label>Note (optional)<input name="note" maxlength="200"></label><button type="submit">Save</button><div class="err" role="alert"></div></form>
        ${d.contributions.length ? `<table class="slim nostack">${d.contributions.map(x => `<tr><td>${esc(x.date)}${x.note ? `<br><small class="mu">${esc(x.note)}</small>` : ''}</td><td class="num">${usd(x.amount)}</td><td class="num"><button type="button" class="small ghost" data-del="contributions/${x.id}" data-what="${usd(x.amount)}">Delete</button></td></tr>`).join('')}</table>` : ''}</div>
      <form class="card" id="bbF"><h2>For your accountant</h2><div class="row"><label>From<input type="month" name="from" value="${month.slice(0, 4)}-01" max="${now}"></label><label>To<input type="month" name="to" value="${month}" max="${now}"></label></div>
        <div class="row"><button type="submit" value="quickbooks">QuickBooks file (CSV)</button><button type="submit" class="ghost" value="profit">Profit and loss (CSV)</button></div><div class="err" role="alert"></div>
        <details class="small-print"><summary>How to bring it into QuickBooks Online</summary><ol><li>Settings (gear) → Import data → Journal entries, then choose the file.</li><li>Match the columns; they have QuickBooks' own names. Dates are month/day/year.</li><li>The account names must exist in QuickBooks first: <span id="bbA" class="mu">open this to see them</span></li></ol><p class="mu">Import each month once. A second import adds the same entries again. Expenses already sent to QuickBooks from Pending receipts are left out.</p></details></form>
    </div>
    <div class="card"><h2>Month by month</h2><div class="tablewrap" tabindex="0" role="region" aria-label="Month by month"><table class="slim nostack"><tr><th>Month</th><th class="num">Sales</th><th class="num">Refunds</th><th class="num">Stripe fees</th><th class="num">Payouts</th><th class="num">Expenses</th><th class="num">Profit</th><th class="num">You put in</th></tr>${[...d.months].reverse().filter(x => x.month === month || x.stripe.net || x.stripe.sales || x.stripe.payouts || x.expenses || x.contributions).map(x => `<tr><td><button type="button" class="small ghost" data-m="${x.month}">${nameOf(x.month)}</button></td><td class="num">${usd(x.stripe.sales)}</td><td class="num">${usd(x.stripe.refunds)}</td><td class="num">${usd(x.stripe.fees)}</td><td class="num">${usd(x.stripe.payouts)}</td><td class="num">${usd(x.expenses)}</td><td class="num ${H.cls(x.net)}">${usd(x.net)}</td><td class="num">${usd(x.contributions)}</td></tr>`).join('')}</table></div><p class="mu small-print">Months follow your Stripe account's time zone (${esc(d.tz)}). Expenses include the Stripe fees. Disputes are taken off the income. This is bookkeeping, not tax advice.</p></div>`;
    wire();
  }
  function wire() {
    const $ = q => el.querySelector(q), all = q => [...el.querySelectorAll(q)], go = m => { month = m; editing = null; load(); };
    $('#bbM').onchange = ev => { if (/^\d{4}-\d{2}$/.test(ev.target.value)) go(ev.target.value); };
    all('[data-mo]').forEach(b => (b.onclick = () => go(step(month, +b.dataset.mo)))); all('[data-m]').forEach(b => (b.onclick = () => { go(b.dataset.m); scrollTo(0, 0); }));
    const err = m => { const x = $('#bbErr'); if (x) { x.textContent = m; x.scrollIntoView({ block: 'nearest' }); } };
    if ($('#bbSync')) $('#bbSync').onclick = async ev => { ev.target.disabled = true; ev.target.textContent = 'Reading…'; try { await B('/sync', { body: { all: true } }); await load(); } catch (x) { err(x.message); ev.target.disabled = false; ev.target.textContent = 'Read Stripe again'; } };
    all('[data-edit]').forEach(b => (b.onclick = () => { editing = +b.dataset.edit; draw(); $('#bbX').scrollIntoView({ block: 'center' }); $('#bbX [name=amount]').focus({ preventScroll: true }); }));
    all('[data-del]').forEach(b => (b.onclick = async () => { if (!confirm(`Delete ${b.dataset.what}?`)) return; b.disabled = true; try { await B('/' + b.dataset.del, { method: 'DELETE' }); editing = null; await load(); } catch (x) { err(x.message); b.disabled = false; } }));
    if ($('#bbStop')) $('#bbStop').onclick = () => { editing = null; draw(); };
    const x = $('#bbX'), own = () => { $('#bbOwn').hidden = x.from.value !== 'own'; }; x.from.onchange = own; own();
    // Saving keeps its own key, so a second press or a retry never saves the same thing twice.
    const send = (f, make) => { const key = keyOf(); f.onsubmit = async ev => { ev.preventDefault(); const b = f.querySelector('[type=submit]'), out = f.querySelector('.err'); if (b.disabled) return; b.disabled = true; out.textContent = ''; try { await make(key); editing = null; await load(); } catch (y) { out.textContent = y.message; b.disabled = false; } }; };
    send(x, async key => {
      const file = x.file.files[0], receipt = !file ? null : file.type === 'application/pdf' ? await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('That file could not be read')); r.readAsDataURL(file); }) : await shrink(file);
      const body = { date: x.date.value, vendor: x.vendor.value, category: x.category.value, amount: x.amount.value, from: x.from.value, note: x.note.value, receipt, key };
      const saved = x.date.value.slice(0, 7); await (editing ? B('/expenses/' + editing, { method: 'PUT', body }) : B('/expenses', { body })); if (saved <= d.today.slice(0, 7)) month = saved;
    });
    const c = $('#bbC'); send(c, async key => { await B('/contributions', { body: { date: c.date.value, amount: c.amount.value, note: c.note.value, key } }); if (c.date.value.slice(0, 7) <= d.today.slice(0, 7)) month = c.date.value.slice(0, 7); });
    const f = $('#bbF'), span = () => `?from=${f.from.value}&to=${f.to.value}`;
    f.onsubmit = async ev => { ev.preventDefault(); const b = ev.submitter || f.querySelector('[type=submit]'), out = f.querySelector('.err'); out.textContent = ''; if (f.to.value < f.from.value) { out.textContent = 'The first month must come before the last one.'; return; } location.href = `/api/biz/owner/${b.value === 'profit' ? 'profit' : 'quickbooks'}.csv${span()}`; };
    const names = async () => { const a = $('#bbA'); try { const r = await B('/accounts-needed' + span()); a.textContent = r.accounts.join(', ') || 'nothing in these months yet'; } catch (y) { a.textContent = y.message; } };
    f.querySelector('details').ontoggle = ev => { if (ev.target.open) names(); }; f.from.onchange = f.to.onchange = () => { if (f.querySelector('details').open) names(); };
  }
  await load();
}
