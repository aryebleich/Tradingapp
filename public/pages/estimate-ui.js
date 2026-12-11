// The return estimate card (INVEST-01, src/wealth/estimate.js): shown only when the owner turned on
// "Return estimates" in Admin → Security → Legal gates. Used on #/robo (a model mix) and #/riskview
// (an account's own holdings). Always a range, with the method, assumptions, source and limits.
const money = v => '$' + Math.round(v).toLocaleString('en-US');
export async function showEstimate(H, box, mix, o = {}) {
  const info = await H.api('/estimate').catch(() => null);
  if (!info?.on) { box.innerHTML = ''; return; }
  box.className = 'card';
  box.innerHTML = `<h2>${o.title || 'What this mix could return: an estimate'}</h2>${o.intro ? `<p class="mu">${o.intro}</p>` : ''}
    <form class="row" id="eF"><label>Start with<input name="amount" type="number" min="0" step="100" value="${o.amount ?? 10000}"></label><label>Add each month<input name="monthly" type="number" min="0" step="10" value="200"></label><label>Years<input name="years" type="number" min="1" max="50" value="20"></label><button>Estimate</button></form>
    <div id="eOut" aria-live="polite"></div>`;
  const f = H.$('#eF', box), out = H.$('#eOut', box);
  const go = async e => {
    e?.preventDefault(); out.innerHTML = '<p class="mu">Working it out…</p>';
    try {
      const d = Object.fromEntries(new FormData(f)), r = await H.api('/estimate', { body: { mix, amount: +d.amount, monthly: +d.monthly, years: +d.years } });
      out.innerHTML = `<div class="grid">${[['Low (1 in 10 below)', r.end.low], ['Middle', r.end.middle], ['High (1 in 10 above)', r.end.high]].map(([k, v]) => `<div class="stat"><span>${k}</span><b>${money(v)}</b></div>`).join('')}</div>
        <p>After ${r.years} years, having put in ${money(r.putIn)}. In today's dollars (${r.inflation}% inflation a year): ${money(r.endAfterInflation.low)} to ${money(r.endAfterInflation.high)}, middle ${money(r.endAfterInflation.middle)}.</p>
        <p>A typical year: about ${r.yearly.typical}%. A bad year (1 in 20): ${r.yearly.badYear}% or worse. Chance of ending below what you put in: about ${r.chanceBelowPutIn}%.</p>
        <details><summary>How this is worked out</summary><p class="mu">${H.esc(r.method)}</p><ul class="mu">${Object.values(r.assumptions).map(a => `<li>${H.esc(a.name)}: ${a.mean}% a year on average, give or take ${a.sd}% (${H.esc(a.from)})</li>`).join('')}</ul><p class="mu">Source: ${H.esc(r.source)}.</p></details>${r.note ? `<p class="callout">${H.esc(r.note)}${o.risky ? ` ${H.esc(o.risky)}` : ''}</p>` : ''}
        <p class="mu small-print">${H.esc(r.limits)}</p>`;
    } catch (err) { out.innerHTML = `<p class="err">${H.esc(err.message)}</p>`; }
  };
  f.onsubmit = go; go();
}

