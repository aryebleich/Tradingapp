// Settings → Emails (MAIL-01): which emails a member gets. Codes and security notices always come.
export async function mailChoices(el, H, from) {
  const d = from || await H.api('/email-choices'), esc = H.esc;
  el.innerHTML = `<h2>Emails</h2><p class="mu" style="margin-top:0">Choose what comes by email. Sign-in codes, password links and messages about your account and payments always come.</p>
    ${d.blocked ? `<div class="banner warn"><p style="margin:0 0 8px">${d.blocked === 'bounced' ? 'Our last email to you came back, so we stopped writing to your address.' : 'An email from us was marked as spam, so we stopped the optional ones.'}</p><button type="button" class="small" id="mcRetry">Try again with a test email</button></div>` : ''}
    ${d.choices.map(c => `<div style="margin:12px 0"><label class="check"><input type="checkbox" data-mc="${esc(c.k)}" ${c.on ? 'checked' : ''} aria-describedby="mc-${esc(c.k)}"> <b>${esc(c.name)}</b></label><p class="mu small-print" id="mc-${esc(c.k)}" style="margin:2px 0 0">${esc(c.about)}</p>
      ${c.often ? `<label class="mu" ${c.on ? '' : 'hidden'}>How often <select id="mcOften"><option value="daily" ${c.often === 'daily' ? 'selected' : ''}>Every trading day</option><option value="weekly" ${c.often === 'weekly' ? 'selected' : ''}>Once a week</option></select></label>` : ''}</div>`).join('')}
    <div class="mcmsg" role="status" aria-live="polite"></div>`;
  const msg = H.$('.mcmsg', el), save = async (body, focus) => {
    try { const n = await H.api('/email-choices', { method: 'PUT', body }); await mailChoices(el, H, n); H.$(focus, el)?.focus(); const m = H.$('.mcmsg', el); m.className = 'mcmsg ok'; m.textContent = 'Saved.'; }
    catch (e) { msg.className = 'mcmsg err'; msg.textContent = e.message; }
  };
  for (const c of H.$$('[data-mc]', el)) c.onchange = () => save({ [c.dataset.mc]: c.checked }, `[data-mc="${c.dataset.mc}"]`);
  const o = H.$('#mcOften', el); if (o) o.onchange = () => save({ often: o.value }, '#mcOften');
  const r = H.$('#mcRetry', el); if (r) H.act(r, async () => { await mailChoices(el, H, await H.api('/email-choices/retry', { body: {} })); return ''; }, msg);
}
