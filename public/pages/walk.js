// A limit order that walks on the practice account (E-12): the dialog on the Orders page. It starts at the middle of the
// bid and the ask and moves toward the other side, never past the member's worst price. Read back before it is placed.
import { WAITS, planWalk, suggest, lasts } from '../walk-core.js';

/** Opens the dialog; resolves true when an order was placed. */
export function walkOrder(H, { symbol = '', side = 'buy', qty = '' } = {}) {
  const { esc, money } = H, d = document.createElement('dialog'); d.className = 'secure okdlg lkd'; d.setAttribute('aria-labelledby', 'wkH');
  d.innerHTML = `<form><h2 id="wkH">Walk a limit order</h2><p class="mu">Starts in the middle of the bid and the ask, then moves toward the other side in small steps until it fills. It never goes past your worst price. Practice money, today only.</p>
    <div data-edit><fieldset><legend>Order</legend><div class="row"><label>Symbol<input name="symbol" value="${esc(symbol)}" required maxlength="15" autocapitalize="characters" autocomplete="off" data-no-tr></label><label>Side<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label><label>Shares<input name="qty" type="number" step="any" min="0" required inputmode="decimal"></label></div><p class="mu small-print" data-hint aria-live="polite"></p></fieldset>
      <fieldset><legend>How it moves</legend><div class="row"><label>Step $<input name="step" type="number" step="any" min="0" required inputmode="decimal"></label><label>Every<select name="secs">${WAITS.map(s => `<option value="${s}"${s === 10 ? ' selected' : ''}>${s < 60 ? `${s} seconds` : `${s / 60} minute${s > 60 ? 's' : ''}`}</option>`).join('')}</select></label><label>Worst price<input name="worst" type="number" step="any" min="0" required inputmode="decimal"></label></div></fieldset></div>
    <div data-read hidden></div><div class="err" role="alert"></div>
    <div class="row okbtns"><button type="button" class="ghost" data-back>Cancel</button><button data-go>Review the order</button></div></form>`;
  document.body.append(d);
  const f = d.querySelector('form'), $ = s => d.querySelector(s), err = $('.err'); let q = null, step = 0, done = false, ask = 0;
  const fill = () => { const s = q && suggest(f.side.value, q, q.symbol); if (s) { f.step.value = s.step; f.worst.value = s.worst; f.secs.value = s.secs; } };
  const look = async () => { const s = f.symbol.value.trim().toUpperCase(), my = ++ask; q = null; if (!s) return; const x = await H.api(`/desk/quote/${encodeURIComponent(s)}?account=paper`).catch(e => ({ error: e.message })); if (my !== ask || !d.isConnected) return;
    q = x.bid && x.ask ? { ...x, symbol: s } : null; const held = x.holding?.available || 0;
    $('[data-hint]').textContent = q ? `${s}: bid ${money(q.bid)}, ask ${money(q.ask)}.${held > 0 ? ` You own ${+held.toFixed(6)} free to sell.` : ''}` : x.error || `${s} has no live bid and ask right now. A walking order needs both.`; if (!step) fill(); };
  const show = s => { step = s; $('[data-edit]').hidden = !!s; $('[data-read]').hidden = !s; $('[data-back]').textContent = s ? 'Back' : 'Cancel'; $('[data-go]').textContent = s ? 'Place the order' : 'Review the order'; err.textContent = ''; };
  const val = () => { const v = Object.fromEntries(new FormData(f)); return { symbol: v.symbol.trim().toUpperCase(), side: v.side, qty: +v.qty, step: +v.step, secs: +v.secs, worst: +v.worst }; };
  f.symbol.onchange = look; f.side.onchange = fill; f.side.value = side; f.qty.value = qty; if (symbol) look();
  $('[data-back]').onclick = () => (step ? show(0) : d.close());
  f.onsubmit = async e => { e.preventDefault(); const o = val(), b = $('[data-go]'); err.textContent = '';
    if (!step) {
      let p; try { p = planWalk(o, q); } catch (x) { return (err.textContent = x.message); }
      $('[data-read]').innerHTML = `<h3 data-no-tr>${esc(o.symbol)}</h3><ul class="lkl"><li>${o.side === 'sell' ? 'Sell' : 'Buy'} ${o.qty}, starting near ${money(p.start)}</li><li>${p.steps ? `Moves ${money(p.step)} every ${p.secs} seconds, up to ${p.steps} step${p.steps === 1 ? '' : 's'} (${lasts(p.seconds)})` : 'Starts at your worst price, so it does not move'}</li><li>Never ${o.side === 'sell' ? 'below' : 'above'} ${money(p.worst)}: at most ${money(o.qty * Math.abs(p.worst - p.start))} worse than the start</li></ul><p class="mu">At the worst price it waits there until today’s close. It may not fill. Changing the order by hand stops the walk.</p>`; show(1); return b.focus();
    }
    b.disabled = true; try { await H.api('/paper/orders/walk', { body: o }); done = true; d.close(); } catch (x) { show(0); err.textContent = x.message; look(); } b.disabled = false; };
  return new Promise(r => { d.onclose = () => { d.remove(); r(done); }; d.showModal(); });
}
