// DATA-01 (src/market/datalicense.js): the exchanges' non-professional questions, asked once before licensed
// real-time prices, and the owner's monthly usage report in Admin → Market data. Loaded only when needed.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let open = null; // one dialog at a time: parallel requests wait for the same answer

// Resolves true once the member signed as a non-professional user, false otherwise.
// After "Not now" the questions wait 10 minutes (prices that need them just show the message), so they never nag.
let declinedAt = 0;
export function attestDialog(api) {
  if (open) return open;
  if (Date.now() - declinedAt < 10 * 60e3) return Promise.resolve(false);
  open = (async () => {
    const me = await api('/datalicense/me');
    const d = document.createElement('dialog'); d.className = 'upgrade data-attest';
    d.innerHTML = `<div class="top"><h2>Real-time prices: a few questions</h2><div>The stock exchanges ask every user these before showing their real-time prices.</div></div>
      <form class="body" method="dialog">${me.questions.map(q => `<fieldset class="da-q"><legend>${esc(q.text)}</legend>
        <label class="chk"><input type="radio" name="${esc(q.key)}" value="no" required> No</label> <label class="chk"><input type="radio" name="${esc(q.key)}" value="yes"> Yes</label></fieldset>`).join('')}
        <label>Your full name, as your signature<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label>
        <p class="mu small-print">Answering "yes" to any question makes you a professional user under the exchanges' rules; professional real-time access needs a separate agreement. Delayed prices stay available either way.</p>
        <div class="row" style="justify-content:flex-end"><button type="button" class="ghost" value="no">Not now</button><button type="submit">Sign and continue</button></div><div class="err" role="alert"></div></form>`;
    document.body.append(d);
    const f = d.querySelector('form'), err = d.querySelector('.err');
    const result = await new Promise(done => {
      d.querySelector('button[value=no]').onclick = () => { declinedAt = Date.now(); d.close(); done(false); };
      d.addEventListener('cancel', () => { declinedAt = Date.now(); done(false); });
      f.onsubmit = async e => {
        e.preventDefault(); err.textContent = '';
        const answers = Object.fromEntries(me.questions.map(q => [q.key, f.elements[q.key].value === 'yes']));
        try { const r = await api('/datalicense/attest', { body: { answers, name: f.elements.name.value } }); d.close(); done(r.kind === 'nonpro'); }
        catch (x) { err.textContent = x.message; }
      };
      d.showModal();
    });
    d.remove();
    return result;
  })().finally(() => { open = null; });
  return open;
}

// Admin → Market data: the switch state, the licensed feeds in use, attestations and this month's counts.
export async function adminCard(box, H) {
  if (!box) return;
  const draw = async m => {
    let r; try { r = await H.api('/datalicense/admin' + (m ? '?month=' + encodeURIComponent(m) : '')); } catch (x) { box.innerHTML = `<div class="card"><p class="err">${esc(x.message)}</p></div>`; return; }
    const feeds = Object.entries(r.byFeed);
    box.innerHTML = `<div class="card"><h2>Licensed data: attestations and monthly use</h2>
      <p class="mu" style="margin-top:0">${r.on ? '<span class="pill pos">On</span>' : '<span class="pill">Off</span>'} The "Licensed real-time market data" switch is in Admin → Security → Legal gates. Licensed feed in use now: <b>${r.feedsNow.length ? esc(r.feedsNow.join(', ')) : 'none (free IEX or delayed prices)'}</b>.</p>
      <div class="stats"><div class="stat"><span>Non-professional attestations</span><b>${r.attestations.nonpro}</b></div><div class="stat"><span>Professional answers</span><b>${r.attestations.pro}</b></div>
        ${feeds.map(([f, v]) => `<div class="stat"><span>${esc(f.toUpperCase())} members in ${esc(r.month)}</span><b>${v.members}</b><small class="mu">${v.requests} ${v.requests === 1 ? "request" : "requests"}</small></div>`).join('')}</div>
      <div class="row" style="align-items:end"><label>Month<input type="month" id="dlMonth" value="${esc(r.month)}"></label><a class="btn ghost" id="dlCsv" href="/api/datalicense/admin?format=csv&month=${encodeURIComponent(r.month)}" download>Download the usage report (CSV)</a></div>
      <p class="mu small-print">One row per member and feed for the month, for the vendor's usage report. Members are listed by account number only.</p></div>`;
    const mi = box.querySelector('#dlMonth'); if (mi) mi.onchange = () => draw(mi.value);
  };
  await draw();
}
