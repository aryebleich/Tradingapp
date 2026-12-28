// The intraday margin meter (MARGIN-02, src/trading/margin-room.js): on the Day trading hub and the Margin center.
export const LEVELS = { ok: ['Plenty of room', 'pos'], watch: ['Keep an eye on it', 'warn'], tight: ['Little room left', 'neg'], over: ['No room left', 'neg'] };
export async function marginRoom(el, H, { account = null, pick = true } = {}) {
  const esc = H.esc, usd = v => (v < 0 ? '−' : '') + H.money(Math.abs(v)), url = extra => '/invest/margin/room?' + new URLSearchParams({ account: acct, ...extra });
  let acct = account || H.state.account || 'paper';
  const accts = pick ? await H.accounts(false, true).catch(() => []) : [];
  const stat = (k, v, s = '') => `<div class="stat"><span>${k}</span><b>${v}</b>${s ? `<small class="mu">${s}</small>` : ''}</div>`;
  const meter = m => { const [w, tone] = LEVELS[m.level]; return `<div class="dt-meter mr-${m.level}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, m.usedPct)}" aria-label="${m.usedPct}% of your equity is required"><span style="width:${Math.min(100, m.usedPct)}%"></span></div><p class="dt-level"><b class="${tone}">${w}</b> <span class="mu">${m.usedPct}% of your equity is required</span></p>`; };
  const draw = async () => {
    const d = await H.api(url({})).catch(e => ({ error: e.message })); if (!el.isConnected) return;
    const picker = pick && accts.length ? `<label class="inline">Account <select data-mracct>${H.accountOptions(accts, acct)}</select></label>` : '';
    if (d.error) { el.innerHTML = `<h2>Intraday margin room</h2>${picker}<p class="err">${esc(d.error)}</p>`; wire(); return; }
    const m = d.now;
    el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Intraday margin room</h2>${picker}</div>
      ${meter(m)}<div class="stats">${stat('Room left', usd(m.room))}${stat('Required', usd(m.required), d.estimated ? 'estimated at 30%' : 'from your broker')}${stat('Borrowed', usd(m.loan))}${stat('Lowest seen today', usd(d.low.room), new Date(d.low.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</div>
      <p>${m.borrowed ? (m.level === 'over' ? 'Your equity is below what is required. Add money or close positions; your broker may close them for you.' : m.fallPct != null ? `If everything you hold fell about <b>${m.fallPct}%</b>, there would be no room left.` : 'You have borrowed money or a short position, so watch this during the day.') : 'You have not borrowed and have no short position, so a margin deficit can\'t happen now.'}</p>
      <form class="grid2" data-mrf><label>Try an order<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label><label>Symbol<input name="symbol" maxlength="15" autocapitalize="characters" autocomplete="off" required data-no-tr></label><label>Shares<input name="qty" type="number" inputmode="decimal" min="0.0001" step="any" required></label><div><button class="ghost">Show the change</button></div></form><p class="err" role="alert"></p><div data-mrout aria-live="polite"></div>
      <details><summary>What the rule means</summary><ul class="plain">${d.rules.map(([k, v]) => `<li><b>${esc(k)}:</b> ${esc(v)}</li>`).join('')}</ul></details>
      <p class="mu small-print">${d.estimated ? 'This account\'s broker does not send its requirement here, so it is an estimate. ' : ''}The lowest room is the lowest seen while you had a page like this open. Your broker's own figure always decides.</p>`;
    wire();
  };
  const wire = () => {
    const s = el.querySelector('[data-mracct]'), f = el.querySelector('[data-mrf]'); if (s) s.onchange = () => { acct = s.value; draw(); }; if (!f) return;
    f.onsubmit = e => e.preventDefault();
    H.act(f.querySelector('button'), async () => {
      if (!f.reportValidity()) return '';
      const out = el.querySelector('[data-mrout]'); out.innerHTML = '';
      const d = await H.api(url(Object.fromEntries(new FormData(f)))), o = d.order, a = d.after;
      out.innerHTML = `${meter(a)}<div class="stats">${stat('Order value', usd(o.value), `at ${usd(o.price)}`)}${stat('Room after', usd(a.room), `${a.room - d.now.room >= 0 ? '+' : '−'}${H.money(Math.abs(a.room - d.now.room))}`)}${stat('Borrowed after', usd(a.loan))}</div><p class="mu small-print">Assumes ${Math.round(o.rate * 100)}% is required for <span data-no-tr>${esc(o.symbol)}</span>${o.leveraged ? ' because it is a leveraged fund, which is a high-risk product' : ''}. Brokers can ask for more. Nothing was sent.</p>`; return '';
    }, el.querySelector('.err'));
  };
  await draw();
}
