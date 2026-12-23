// TradingView set-up (TVPACK-01): pick a strategy, copy its message, test it on the practice account.
// Facts about TradingView's own screens: docs/research/tradingview-pack.md.
export const PACK = [
  { id: 'script', name: 'A strategy script', about: 'Any Pine strategy. TradingView fills in the side and size itself.', when: 'The strategy itself. One alert covers buys and sells.', msgs: [['Buys and sells', '{ "ticker": "{{ticker}}", "action": "{{strategy.order.action}}", "quantity": "{{strategy.order.contracts}}", "sentiment": "{{strategy.market_position}}" }']], note: 'Set this webhook\'s order size to "Use the size in the alert", or its own size is used.' },
  { id: 'cross', name: 'Moving average cross', about: 'In when the fast average rises above the slow one, out when it falls below.', when: 'Make two alerts: fast average "Crossing Up" slow average, and "Crossing Down".', two: true },
  { id: 'rsi', name: 'RSI bounce', about: 'In when RSI climbs back above 30, out when it falls below 70 again.', when: 'Make two alerts on RSI: "Crossing Up" 30, and "Crossing Down" 70.', two: true },
  { id: 'breakout', name: 'Price breakout', about: 'In when the price rises above a level you choose, out when it falls below your stop.', when: 'Make two alerts on the price: "Crossing Up" your level, and "Crossing Down" your stop.', two: true },
  { id: 'vwap', name: 'VWAP reclaim', about: 'In when the price crosses back above VWAP, out when it loses it.', when: 'Add VWAP to the chart. Make two alerts: price "Crossing Up" VWAP, and "Crossing Down" VWAP.', two: true },
];
export const messages = p => p.msgs || [['Buy alert', '{ "ticker": "{{ticker}}", "action": "buy" }'], ['Exit alert', '{ "ticker": "{{ticker}}", "action": "exit" }']];
// What TradingView would send for one symbol, so a test runs on the same message.
export const filled = (msg, symbol = 'AAPL') => msg.replaceAll('{{ticker}}', symbol).replaceAll('{{strategy.order.action}}', 'buy').replaceAll('{{strategy.order.contracts}}', '1').replaceAll('{{strategy.market_position}}', 'long');

export function tvGuide(el, H, hook) {
  let at = PACK[0];
  const draw = () => {
    const M = messages(at);
    el.innerHTML = `<h2>Set up TradingView</h2><p class="mu">Four steps. TradingView offers webhooks on its paid plans and asks for two-factor sign-in on your TradingView account. Check its current plan list first.</p>
      <ol class="tvs"><li><b>Choose what to follow.</b><div class="chips">${PACK.map(p => `<button type="button" data-p="${p.id}" class="${p === at ? 'on' : ''}" aria-pressed="${p === at}">${H.esc(p.name)}</button>`).join('')}</div><p class="mu">${H.esc(at.about)}</p></li>
      <li><b>Create the alert in TradingView.</b><p class="mu">Press Alert on the chart. ${H.esc(at.when)} Choose "Once Per Bar Close", so a price that only touches the level doesn't trade.</p></li>
      <li><b>Paste the message.</b>${M.map(([n, m], i) => `<div class="tvm"><span class="mu">${H.esc(n)}</span><pre>${H.esc(m)}</pre><button type="button" class="small ghost" data-m="${i}">Copy</button></div>`).join('')}${at.note ? `<p class="mu">${H.esc(at.note)}</p>` : ''}</li>
      <li><b>Paste your webhook URL.</b><p class="mu">In the alert's notification settings, tick Webhook URL and paste it there.</p>${hook ? `<button type="button" class="small ghost" id="tvUrl">Copy the URL of ${H.esc(hook.name)}</button>` : '<p class="mu">Create a webhook on this page first.</p>'}</li></ol>
      ${hook ? '<div class="row"><button type="button" id="tvTest">Test on the practice account</button></div><p class="mu small-print">Sends the first message for AAPL to your practice account only. No real money is used, whatever accounts the webhook has.</p><p role="status" id="tvSaid"></p><div class="err"></div>' : ''}
      <p class="mu small-print">These are common examples, not advice. A signal can lose money.</p>`;
    el.querySelectorAll('[data-p]').forEach(b => (b.onclick = () => { at = PACK.find(p => p.id === b.dataset.p); draw(); el.querySelector(`[data-p="${at.id}"]`).focus({ preventScroll: true }); }));
    const copy = (b, text) => { const was = b.textContent; b.onclick = async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Select the text and copy it'; } setTimeout(() => (b.textContent = was), 1500); }; };
    el.querySelectorAll('[data-m]').forEach(b => copy(b, M[+b.dataset.m][1]));
    if (!hook) return;
    copy(el.querySelector('#tvUrl'), hook.url);
    H.act(el.querySelector('#tvTest'), async () => {
      const r = await H.api(`/signals/hooks/${hook.id}/test`, { body: { message: filled(M[0][1]), paper: true } }), x = r.results?.[0];
      if (r.status !== 'ok') throw new Error(r.error || x?.error || 'The test did not go through');
      el.querySelector('#tvSaid').textContent = `It works: ${x.side} ${x.qty != null ? +(+x.qty).toFixed(4) + ' shares' : H.money(x.notional)} of AAPL in your practice account.`; return '';
    }, el.querySelector('.err'));
  };
  draw();
}
