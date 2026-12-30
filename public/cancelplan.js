// Cancel or pause (GROW-07, src/billing/retention.js), from Plans & billing.
// Cancelling is never blocked or hidden: "Cancel my plan" is the first button and ends the plan at once, for the end
// of the paid period (PAY-06); the one question about why is optional (no answer goes straight on).
// Pause is offered next to it as a plain choice, never pre-selected.
export async function openCancel(h, again = () => location.reload()) {
  const { api, esc } = h;
  const d = document.createElement('dialog'); d.className = 'upgrade canceldlg';
  d.innerHTML = '<div class="top"><h2>Cancel or pause your plan</h2></div><div class="body"><p class="mu">Loading…</p></div>';
  document.body.append(d); d.showModal();
  d.addEventListener('close', () => d.remove());
  const body = d.querySelector('.body');
  let s; try { s = await api('/billing/retention'); } catch { s = { reasons: {}, months: [1, 2, 3], ask: false, pause: null }; }
  const day = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const p = s.pause;
  body.innerHTML = `
    ${p ? `<div class="banner" role="status">${p.scheduled ? `Billing pauses on <b>${esc(day(p.startsAt))}</b> (the end of the period you paid for) and resumes on <b>${esc(day(p.resumesAt))}</b>.` : `Your plan is paused. Billing resumes on <b>${esc(day(p.resumesAt))}</b>; until then you have the free plan.`}
      <div class="row" style="margin-top:8px"><button type="button" data-resume>Resume my plan now</button></div></div>` : ''}
    <h3>Cancel</h3>
    <p class="mu small-print">You keep the plan until the end of the period you paid for, and it does not renew. No fee and no call.</p>
    ${s.ask && Object.keys(s.reasons).length ? `<fieldset class="cx-reasons"><legend>Optional: what is the main reason? <span class="mu">(it helps us improve; you can skip it)</span></legend>
      ${Object.entries(s.reasons).map(([k, t]) => `<label class="chk"><input type="radio" name="reason" value="${esc(k)}"> ${esc(t)}</label>`).join('')}
      <label>Anything else? (optional)<textarea name="note" rows="2" maxlength="300"></textarea></label></fieldset>` : ''}
    <div class="row cx-acts"><button type="button" data-cancel>Cancel my plan</button><button type="button" class="ghost" data-keep>Keep my plan</button></div>
    ${p ? '' : `<h3>Or pause instead</h3>
    <p class="mu small-print">No charge while paused. You keep the plan until the end of the period you paid for, then the account uses the free plan until billing resumes. Resume any time.</p>
    <div class="row cx-acts"><label>Pause for<select name="months">${s.months.map(m => `<option value="${m}">${m} month${m > 1 ? 's' : ''}</option>`).join('')}</select></label><button type="button" class="ghost" data-pause>Pause billing</button></div>`}
    <div class="err" role="alert"></div>`;
  const err = body.querySelector('.err');
  const run = (sel, fn) => { const b = body.querySelector(sel); if (b) b.onclick = async () => { err.textContent = ''; b.disabled = true; try { await fn(); } catch (e) { err.textContent = e.message; b.disabled = false; } }; };
  run('[data-keep]', async () => d.close());
  run('[data-cancel]', async () => {
    const r = body.querySelector('[name=reason]:checked');
    // The answer is saved on a best-effort basis: a failure never stops the cancel.
    if (s.ask) await api('/billing/retention/reason', { body: r ? { reason: r.value, note: body.querySelector('[name=note]')?.value || '' } : { skip: true } }).catch(() => {});
    const x = await api('/billing/manage/cancel', { body: { on: true } });
    body.innerHTML = `<p><b>Your plan is cancelled.</b> You keep it until <b>${esc(day(x.until))}</b>, and it does not renew. You can take this back until then.</p><div class="row"><button type="button" data-close>Close</button></div>`;
    body.querySelector('[data-close]').onclick = () => { d.close(); again(); };
  });
  run('[data-pause]', async () => {
    const x = await api('/billing/retention/pause', { body: { months: +body.querySelector('[name=months]').value } });
    body.innerHTML = `<p>Done. Billing pauses on <b>${esc(day(x.startsAt))}</b> and resumes on <b>${esc(day(x.resumesAt))}</b>. You can resume any time from here.</p><div class="row"><button type="button" data-close>Close</button></div>`;
    body.querySelector('[data-close]').onclick = () => d.close();
  });
  run('[data-resume]', async () => { await api('/billing/retention/resume', { body: {} }); body.innerHTML = '<p>Your plan is active again.</p><div class="row"><button type="button" data-close>Close</button></div>'; body.querySelector('[data-close]').onclick = () => { d.close(); location.reload(); }; });
}
