// EMAIL-01: after signing up with an email and password, the member enters the 6-digit code we emailed.
export async function confirm(view, q, H) {
  const { $, api, act, esc } = H, d = await api('/auth/confirm-email');
  if (!d.needed) return H.done();
  view.innerHTML = `<div class="card auth confirmcard"><h1 class="auth-h">Check your email</h1>
    <p>We sent a 6-digit code to <b data-no-tr id="ceMail">${esc(d.email)}</b>. Enter it to finish your account.</p>
    <form id="ceForm"><label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" required></label><button>Confirm</button><div class="err" role="status"></div></form>
    <p class="mu">No email? Look in spam, or <button type="button" class="linkbtn" id="ceAgain">send a new code</button>.</p><div class="err" role="status" id="ceAgainMsg"></div>
    <details id="ceEdit"><summary>Wrong address?</summary><form><label>Your email<input name="email" type="email" autocomplete="email" required></label><button class="ghost">Change it and send a code</button><div class="err" role="status"></div></form></details>
    <p><button type="button" class="ghost small" id="ceOut">Sign out</button></p></div>`;
  const code = $('#ceForm input', view);
  const send = async () => { try { await api('/auth/confirm-email', { body: { code: code.value } }); } catch (e) { if (!/already confirmed/.test(e.message)) { code.select(); throw e; } } await H.done(); };
  act($('#ceForm button', view), send);
  code.oninput = () => { if (code.value.replace(/\D/g, '').length === 6 && !$('#ceForm button', view).disabled) $('#ceForm button', view).click(); };
  act($('#ceAgain', view), async () => { await api('/auth/confirm-email/resend', { body: {} }); code.value = ''; code.focus(); return 'A new code is on its way. The earlier one no longer works.'; }, $('#ceAgainMsg', view));
  act($('#ceEdit button', view), async () => { const r = await api('/auth/confirm-email/email', { body: { email: $('#ceEdit input', view).value } }); $('#ceMail', view).textContent = r.email; code.value = ''; $('#ceEdit', view).open = false; code.focus(); return ''; });
  $('#ceOut', view).onclick = () => $('#logout').click();
  code.focus();
}
// Admin → Users: the switch. Its words come from the server's admin answer.
export async function switchCard(box, { $, api, esc }) {
  const draw = (x, msg = '') => {
    box.innerHTML = `<h2>${esc(x.title)}</h2><label class="check"><input type="checkbox" ${x.on ? 'checked' : ''}> <span><b>${esc(x.name)}</b></span></label><p class="mu">${esc(x.about)}</p>${x.missing ? `<p class="banner">${esc(x.missing)}</p>` : ''}${x.waiting ? `<p class="mu">${x.waiting} waiting to confirm</p>` : ''}<div class="err" role="status"></div>`;
    const c = $('input', box), out = $('.err', box); if (msg) { out.className = 'ok'; out.textContent = msg; }
    c.onchange = async () => { c.disabled = true; try { const on = c.checked; draw(await api('/admin/email-confirm', { method: 'PUT', body: { on } }), on ? 'On. A test email is on its way to you.' : 'Off'); } catch (e) { c.checked = !c.checked; c.disabled = false; out.className = 'err'; out.textContent = e.message; } };
  };
  draw(await api('/admin/email-confirm')); box.hidden = false;
}
