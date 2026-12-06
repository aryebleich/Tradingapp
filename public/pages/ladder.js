// Price ladder (LADDER-01, registry T-16): price levels around the current price with the bid and ask sizes,
// on the Trade page (practice money and the other brokerages in pages/simple.js; Alpaca in pages/trading.js).
//  • Stocks and ETFs: the best bid and ask only (top of book). Alpaca's data has no US stock depth, so no row
//    pretends to show more. Crypto: the full order book from /api/alpaca/data/orderbook, grouped per row.
//  • A click on Buy or Sell fills the order ticket with a limit order at that row's price. It never sends
//    anything: the ticket's Review button and its confirm still come first, as for any order.
//  • The ladder stops moving while the pointer or the keyboard focus is on it, so a row never shifts under a click.
//    It refreshes every few seconds otherwise, only while the page is visible.
const NICE = [1, 2, 2.5, 5];

// A round step near a target size: 0.01, 0.02, 0.025, 0.05, 0.1… Stocks at $1 or more trade in whole cents.
export function niceStep(target, min = 0.01) {
  if (!(target > 0)) return min;
  const p = 10 ** Math.floor(Math.log10(target));
  const s = NICE.map(n => n * p).find(x => x >= target - 1e-12) || 10 * p;
  return Math.max(min, +s.toPrecision(6));
}
export const decimalsOf = step => Math.min(8, (String(+(+step).toPrecision(6)).split('.')[1] || '').length);
// The default row size: about 0.02% of the price, in whole cents at $1 or more, hundredths of a cent below.
export const stepFor = price => niceStep(price * 0.0002, price >= 1 ? 0.01 : 0.0001);
const fix = (n, d) => +n.toFixed(d);

// The rows from the highest price down: { price, bid, ask, isBid, isAsk, isLast }. Book sizes are grouped per row:
// a bid counts on the row at or below its price, an ask on the row at or above it, so a row never shows a size
// at a better price than the book offers.
export function ladderRows({ last, bid, ask, step, rows = 8, book = null }) {
  const ref = bid > 0 && ask > 0 ? (bid + ask) / 2 : last;
  if (!(ref > 0) || !(step > 0)) return [];
  const d = decimalsOf(step), k = n => Math.round(n / step);
  const down = p => Math.floor(p / step + 1e-9), up = p => Math.ceil(p / step - 1e-9);
  const centre = k(ref), sizes = { b: new Map(), a: new Map() };
  const bids = book?.bids?.length ? book.bids : bid > 0 ? [{ price: bid, size: book?.bidSize ?? null }] : [];
  const asks = book?.asks?.length ? book.asks : ask > 0 ? [{ price: ask, size: book?.askSize ?? null }] : [];
  for (const x of bids) if (x.price > 0) { const i = down(x.price); sizes.b.set(i, (sizes.b.get(i) || 0) + (+x.size || 0)); }
  for (const x of asks) if (x.price > 0) { const i = up(x.price); sizes.a.set(i, (sizes.a.get(i) || 0) + (+x.size || 0)); }
  const bestBid = bid > 0 ? down(bid) : null, bestAsk = ask > 0 ? up(ask) : null, lastRow = last > 0 ? k(last) : null;
  const out = [];
  for (let i = centre + rows; i >= centre - rows; i--) {
    if (i <= 0) break;
    out.push({ price: fix(i * step, d), bid: sizes.b.has(i) ? sizes.b.get(i) : null, ask: sizes.a.has(i) ? sizes.a.get(i) : null, isBid: i === bestBid, isAsk: i === bestAsk, isLast: i === lastRow });
  }
  return out;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const size = n => (n == null ? '' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : n >= 100 ? Math.round(n).toLocaleString('en-US') : +n.toPrecision(4) + '');
const px = (p, d) => p.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });

export function ladderTable(rows, { step, depth = false } = {}) {
  if (!rows.length) return '<p class="mu">No price yet for this symbol.</p>';
  const d = decimalsOf(step), max = Math.max(1, ...rows.map(r => Math.max(r.bid || 0, r.ask || 0)));
  const bar = (n, side) => (n ? `<i class="ld-bar ${side}" style="width:${Math.max(4, Math.round((n / max) * 100))}%" aria-hidden="true"></i>` : '');
  return `<table class="ladder" data-labeled aria-label="Price ladder"><thead><tr><th scope="col"><span class="sr-only">Buy</span></th><th scope="col" class="num">Bid size</th><th scope="col" class="num">Price</th><th scope="col">Ask size</th><th scope="col"><span class="sr-only">Sell</span></th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.isBid ? 'ld-bb' : ''} ${r.isAsk ? 'ld-ba' : ''} ${r.isLast ? 'ld-last' : ''}">
      <td><button type="button" class="ld-btn buy" data-ld="buy" data-px="${r.price}" aria-label="Buy limit at ${px(r.price, d)}">B</button></td>
      <td class="num ld-bid">${bar(r.bid, 'b')}<span>${size(r.bid)}</span></td>
      <td class="num ld-px" data-no-tr>${px(r.price, d)}${r.isLast ? ' <span class="ld-tag">last</span>' : ''}</td>
      <td class="ld-ask">${bar(r.ask, 'a')}<span>${size(r.ask)}</span></td>
      <td><button type="button" class="ld-btn sell" data-ld="sell" data-px="${r.price}" aria-label="Sell limit at ${px(r.price, d)}">S</button></td></tr>`).join('')}
    </tbody></table>
    <p class="mu small-print" style="margin:6px 0 0">${depth ? 'Full order book, grouped per row.' : 'Best bid and ask only: US stock depth (Level II) is not part of this data.'} A click fills the ticket with a limit order; nothing is sent until you review it.</p>`;
}

export function ladderCard(symbol) {
  return `<div class="card ladder-card" id="ladderCard"><div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
    <h2 style="margin:0">Price ladder</h2>
    <div class="chips ld-steps" role="group" aria-label="Row size"></div></div>
    <p class="mu small-print ld-state" aria-live="polite" style="margin:6px 0">Loading <span data-no-tr>${esc(symbol)}</span>…</p>
    <div class="tablewrap ld-body"></div></div>`;
}

// Fill an order ticket (the Alpaca ticket in trading.js or the quick ticket in app.js) through its own controls,
// so it reacts exactly as if the user had clicked: side, then Limit, then the limit price. The amount typed stays.
export function fillTicket(root, { side, price, symbol }) {
  if (!root) return false;
  const formOf = () => (root.matches?.('form') ? root : root.querySelector('form'));
  let f = formOf(); if (!f) return false;
  const qty = f.qty?.value || '';
  if (symbol && f.symbol && f.symbol.value.trim().toUpperCase() !== symbol) { f.symbol.value = symbol; f.symbol.dispatchEvent(new Event('input', { bubbles: true })); }
  const sideBtn = root.querySelector(`[data-s="${side}"]`);
  if (sideBtn && !sideBtn.classList.contains('on')) sideBtn.click();
  f = formOf();
  if (f.type && f.type.value !== 'limit') { f.type.value = 'limit'; f.type.dispatchEvent(new Event('change', { bubbles: true })); }
  f = formOf();
  if (!f.limit_price) return false;
  if (f.qty && !f.qty.value && qty) f.qty.value = qty;
  f.limit_price.value = String(price);
  f.limit_price.dispatchEvent(new Event('input', { bubbles: true }));
  (f.qty && !f.qty.value ? f.qty : f.limit_price).focus?.();
  return true;
}

// Wire the card: load the quote (or the crypto book), redraw, and hand clicks to the ticket.
// opts: { api, symbol, account, ticket: () => element, crypto, every = 3000, onLeave }
export function wireLadder(card, opts) {
  if (!card) return () => {};
  const { api, symbol, account = 'paper', crypto = false, every = 3000 } = opts;
  let step = null, auto = true, held = false, timer = null, seq = 0, lastRows = [], depth = false;
  const body0 = card.querySelector('.ld-body'); if (body0) body0.dataset.html = '';
  const state = card.querySelector('.ld-state'), body = card.querySelector('.ld-body'), steps = card.querySelector('.ld-steps');
  const hold = on => { held = on; card.classList.toggle('ld-held', on); };
  card.addEventListener('pointerenter', () => hold(true)); card.addEventListener('pointerleave', () => hold(card.contains(document.activeElement)));
  // A tap on a phone comes with no hover first: hold still for a moment from the touch itself.
  let tapT = null; card.addEventListener('pointerdown', () => { hold(true); clearTimeout(tapT); tapT = setTimeout(() => hold(card.matches(':hover') || card.contains(document.activeElement)), 4000); });
  card.addEventListener('focusin', () => hold(true)); card.addEventListener('focusout', e => { if (!card.contains(e.relatedTarget)) hold(false); });
  const drawSteps = base => {
    const list = [...new Set([base, niceStep(base * 2.01, base), niceStep(base * 4.5, base), niceStep(base * 9.5, base)])];
    steps.innerHTML = list.map(s => `<button type="button" data-step="${s}" class="${s === step ? 'on' : ''}">${s < 1 ? '¢' + +(s * 100).toFixed(4) : '$' + s}</button>`).join('');
    steps.querySelectorAll('[data-step]').forEach(b => (b.onclick = () => { step = +b.dataset.step; auto = false; load(true); }));
  };
  const load = async force => {
    if (!force && (held || document.hidden)) return;
    const my = ++seq;
    const [q, book] = await Promise.all([
      // Stocks: the desk quote (price, best bid and ask, the feed). Crypto: the order book and the snapshot price.
      crypto ? api('/alpaca/data/snapshots?symbols=' + encodeURIComponent(symbol)).then(sn => ({ price: sn?.[symbol]?.price ?? sn?.[symbol]?.latestTrade?.p ?? null })).catch(() => null)
        : api(`/desk/quote/${encodeURIComponent(symbol)}?account=${encodeURIComponent(account)}`).catch(() => null),
      crypto ? api('/alpaca/data/orderbook?symbol=' + encodeURIComponent(symbol)).catch(() => null) : null,
    ]);
    if (my !== seq || !card.isConnected) return;
    const bids = book?.bids || [], asks = book?.asks || [];
    const bid = bids[0]?.price || q?.bid, ask = asks[0]?.price || q?.ask, last = q?.price || (bid && ask ? (bid + ask) / 2 : null);
    if (!(last > 0)) { state.textContent = 'No live price right now. The ladder shows when a quote comes in.'; return; }
    if (auto || !step) { const s = stepFor(last); if (s !== step) { step = s; drawSteps(s); } } else if (!steps.children.length) drawSteps(stepFor(last));
    depth = bids.length > 1 || asks.length > 1;
    lastRows = ladderRows({ last, bid, ask, step, rows: 8, book: depth ? { bids, asks } : { bidSize: q?.bidSize, askSize: q?.askSize } });
    const html = ladderTable(lastRows, { step, depth });
    if (html !== body.dataset.html) { body.innerHTML = html; body.dataset.html = html; } // unchanged rows stay the same buttons
    steps.querySelectorAll('[data-step]').forEach(b => b.classList.toggle('on', +b.dataset.step === step));
    state.textContent = `${q?.source ? q.source + ' · ' : ''}${q?.feed && !depth && bid && ask ? q.feed + ' · ' : ''}${bid && ask ? `spread ${(ask - bid).toFixed(decimalsOf(step))}` : 'no bid or ask now: rows around the last price'}`;
  };
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-ld]'); if (!b) return;
    const ok = fillTicket(opts.ticket?.(), { side: b.dataset.ld, price: +b.dataset.px, symbol });
    state.textContent = ok ? `${b.dataset.ld === 'buy' ? 'Buy' : 'Sell'} limit at ${b.dataset.px} is in the ticket. Check the amount, then Review.` : 'Open the order ticket first.';
    if (ok) opts.ticket?.()?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  });
  load(true);
  timer = setInterval(() => load(false), every);
  const stop = () => clearInterval(timer);
  opts.onLeave?.(stop);
  return stop;
}
