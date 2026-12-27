// The question dialog in front of the owner's pages, and the form that saves the answers (SEC-27).
// Every word comes from the server (src/admin/adminquestions.js).
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
let open = null, skipped = null;
const google = () => { const w = /^#\/admin(-[a-z]+)?$/.test(location.hash.split('?')[0]) ? location.hash.split('?')[0] : '#/admin'; location.href = '/auth/google/reauth?to=' + encodeURIComponent(w); };
// One dialog at a time: calls that arrive together wait for the same answer. After Cancel, reads on the same
// page don't ask again until the page changes.
export function askQuestion(q, write, send) {
  if (open) return open;
  if (!write && skipped === location.hash) return Promise.resolve(false);
  open = new Promise(done => {
    const input = el('input', { name: 'answer', type: 'password', autocomplete: 'off', required: true, maxLength: 100 }), err = el('div', { className: 'err', role: 'alert' });
    const ok = el('button', { textContent: q.ok }), no = el('button', { type: 'button', className: 'ghost', textContent: q.cancel }), g = el('button', { type: 'button', className: 'ghost', textContent: q.google });
    const row = el('div', { className: 'row' }, no, ok); row.style.cssText = 'justify-content:flex-end;margin-top:14px';
    const f = el('form', {}, el('h2', { textContent: q.title }), el('p', { textContent: q.question }), el('label', {}, q.label, input), err, row, g, el('p', { className: 'mu small-print', textContent: q.note }));
    const d = el('dialog', { className: 'secure askdlg' }, f); let right = false;
    f.onsubmit = async e => { e.preventDefault(); ok.disabled = true; err.textContent = ''; try { await send(input.value); right = true; d.close(); } catch (x) { err.textContent = x.message; input.value = ''; input.focus(); } ok.disabled = false; };
    no.onclick = () => d.close(); g.onclick = google;
    d.onclose = () => { d.remove(); skipped = right ? null : location.hash; done(right); };
    document.body.append(d); d.showModal(); input.focus();
  }).finally(() => { open = null; });
  return open;
}
// `always`: on Admin → Security the card stays, to change or stop; elsewhere it shows until answers are saved.
export async function questionCard(view, api, always) {
  const PATH = '/admin/secret-questions', d = await api(PATH).catch(() => null);
  if (!d || !view.isConnected || (d.set && !always) || view.querySelector('.askcard')) return;
  const box = el('section', { className: 'card askcard' });
  const draw = (d, edit) => {
    const err = el('div', { className: 'err', role: 'alert' }), run = async (btn, opts) => { btn.disabled = true; err.textContent = ''; try { draw(await api(PATH, opts)); } catch (x) { err.textContent = x.message; btn.disabled = false; } };
    box.replaceChildren(...[el('h2', { textContent: d.title }), d.note && el('p', { className: 'ok', role: 'status', textContent: d.note }), el('p', { className: 'mu', textContent: d.about })].filter(Boolean));
    if (d.blocked) { box.append(el('p', { textContent: d.blocked })); return; }
    if (d.set && !edit) {
      const c = el('button', { type: 'button', textContent: d.change }), off = el('button', { type: 'button', className: 'ghost', textContent: d.off });
      c.onclick = () => draw({ ...d, note: null }, true); off.onclick = () => confirm(d.offConfirm) && run(off, { method: 'DELETE' });
      box.append(el('div', { className: 'row' }, c, off), err); return;
    }
    const b = el('button', { textContent: d.save }), f = el('form', { autocomplete: 'off' }, ...d.questions.map(q => el('label', {}, q.text, el('input', { name: q.id, required: true, minLength: 2, maxLength: 100, autocomplete: 'off' }))), el('p', { className: 'mu small-print', textContent: d.hint }), b, err);
    f.onsubmit = e => { e.preventDefault(); run(b, { method: 'PUT', body: { answers: Object.fromEntries(new FormData(f)) } }); };
    box.append(f);
  };
  draw(d); const at = view.querySelector('.admintabs') || view.querySelector('.pagehead') || view.querySelector('h1'); at ? at.after(box) : view.prepend(box);
}
