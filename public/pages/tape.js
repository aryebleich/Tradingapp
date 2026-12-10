// Time and sales (TAPE-01, registry T-08): the latest trades of the symbol on the Trade page, newest first,
// from GET /api/alpaca/data/tape. Each print shows its time, price and size. The colour is the tick test (a
// print above the one before it is an uptick, below a downtick, the same price keeps the last direction).
// For crypto, Alpaca's taker side is used when it is given. Size filters hide the small prints; a summary
// shows the volume, the volume-weighted price and how much traded on upticks against downticks. The tape
// stops moving while the pointer or the focus is on it, and refreshes every few seconds only while the
// page is visible. Stocks on the free IEX feed show that exchange's trades only, and the card says so.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const STOCK_SIZES = [0, 100, 1000, 10000];
export const CRYPTO_SIZES = [0, 0.1, 1, 10];
export const sizeLabel = n => (n === 0 ? 'All' : n >= 1000 ? `${n / 1000}K+` : `${n}+`);

// Pure: trades (newest first) → rows with the tick direction, then the size filter; and the summary of the
// rows shown. Direction is worked out on every trade, before filtering, so a big print keeps its true tick.
export function tapeRows(trades, { minSize = 0 } = {}) {
  const list = (trades || []).filter(t => t && +t.price > 0 && +t.size > 0);
  const old = [...list].reverse();
  let prev = null, dir = 'same';
  const rows = old.map(t => {
    if (t.side === 'buy' || t.side === 'sell') dir = t.side === 'buy' ? 'up' : 'down';
    else if (prev != null && t.price > prev) dir = 'up';
    else if (prev != null && t.price < prev) dir = 'down';
    prev = t.price;
    return { t: t.t, price: +t.price, size: +t.size, x: t.x || null, dir };
  }).reverse().filter(r => r.size >= minSize);
  const vol = rows.reduce((s, r) => s + r.size, 0), up = rows.filter(r => r.dir === 'up').reduce((s, r) => s + r.size, 0), down = rows.filter(r => r.dir === 'down').reduce((s, r) => s + r.size, 0);
  const vwap = vol ? rows.reduce((s, r) => s + r.price * r.size, 0) / vol : null;
  return { rows, summary: { count: rows.length, volume: vol, vwap, upPct: up + down ? Math.round(up / (up + down) * 100) : null } };
}

const num = (n, d) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const priceDp = p => (p >= 1 ? 2 : 4);
const sizeFmt = n => (Number.isInteger(n) ? n.toLocaleString('en-US') : num(n, n < 1 ? 4 : 2));
// One formatter for every row: toLocaleTimeString with options builds a new one each call (PERF-03).
const NY_TIME = new Intl.DateTimeFormat('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/New_York' });
const timeFmt = t => { const d = new Date(t); return isNaN(d) ? '' : NY_TIME.format(d); };

export function tapeCard(symbol) {
  return `<div class="card tape-card" id="tapeCard"><div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
    <h2 style="margin:0">Time &amp; sales</h2>
    <div class="chips tp-sizes" role="group" aria-label="Smallest size shown"></div></div>
    <p class="mu small-print tp-state" aria-live="polite" style="margin:6px 0">Loading <span data-no-tr>${esc(symbol)}</span>…</p>
    <div class="tp-sum small-print"></div>
    <div class="tablewrap tp-body"></div></div>`;
}

export function wireTape(card, { api, symbol, crypto = false, every = 3000 }) {
  if (!card) return () => {};
  const sizes = crypto ? CRYPTO_SIZES : STOCK_SIZES;
  let minSize = 0, held = false, timer = null, seq = 0, data = null, seen = new Set();
  try { const v = +localStorage.getItem('qp_tape_min_' + (crypto ? 'c' : 's')); if (sizes.includes(v)) minSize = v; } catch {}
  const st = card.querySelector('.tp-state'), body = card.querySelector('.tp-body'), sum = card.querySelector('.tp-sum'), chips = card.querySelector('.tp-sizes');
  const hold = on => { held = on; card.classList.toggle('tp-held', on); };
  card.addEventListener('pointerenter', () => hold(true)); card.addEventListener('pointerleave', () => hold(card.contains(document.activeElement)));
  card.addEventListener('focusin', () => hold(true)); card.addEventListener('focusout', e => { if (!card.contains(e.relatedTarget)) hold(false); });
  const drawChips = () => { chips.innerHTML = sizes.map(n => `<button type="button" class="chip${n === minSize ? ' on' : ''}" data-min="${n}" aria-pressed="${n === minSize}">${sizeLabel(n)}</button>`).join(''); };
  chips.addEventListener('click', e => {
    const b = e.target.closest('[data-min]'); if (!b) return;
    minSize = +b.dataset.min; try { localStorage.setItem('qp_tape_min_' + (crypto ? 'c' : 's'), String(minSize)); } catch {}
    drawChips(); draw(false);
  });
  const draw = (flash = true) => {
    if (!data) return;
    const { rows, summary: s } = tapeRows(data.trades, { minSize });
    if (data.error) { st.textContent = data.error; body.innerHTML = ''; sum.innerHTML = ''; return; }
    if (!data.trades.length) { st.textContent = 'No trades in the last few days from this feed.'; body.innerHTML = ''; sum.innerHTML = ''; return; }
    st.textContent = `${held ? 'Paused while you look. ' : ''}${data.feed === 'iex' ? 'IEX exchange trades only (free data feed). ' : ''}New York time.`;
    sum.innerHTML = s.count ? `<span>Volume <b>${sizeFmt(s.volume)}</b></span><span>VWAP <b>${num(s.vwap, priceDp(s.vwap))}</b></span>${s.upPct == null ? '' : `<span>On upticks <b class="pos">${s.upPct}%</b> · downticks <b class="neg">${100 - s.upPct}%</b></span>`}` : '';
    if (!rows.length) { body.innerHTML = `<p class="mu">No prints of ${sizeLabel(minSize).replace('+', '')} or more in the latest ${data.trades.length} trades.</p>`; return; }
    const big = sizes[Math.min(sizes.length - 1, 2)];
    body.innerHTML = `<table class="slim tp-t nostack"><thead><tr><th>Time</th><th class="num">Price</th><th class="num">Size</th>${crypto ? '' : '<th class="tp-x">Exch.</th>'}</tr></thead><tbody>${rows.slice(0, 60).map(r => {
      const k = r.t + r.price + r.size, fresh = flash && seen.size && !seen.has(k);
      return `<tr class="tp-${r.dir}${r.size >= big && big > 0 ? ' tp-big' : ''}${fresh ? ' tp-new' : ''}"><td>${timeFmt(r.t)}</td><td class="num">${num(r.price, priceDp(r.price))}</td><td class="num">${sizeFmt(r.size)}</td>${crypto ? '' : `<td class="tp-x mu">${esc(r.x || '')}</td>`}</tr>`;
    }).join('')}</tbody></table>`;
    seen = new Set(data.trades.map(t => t.t + t.price + t.size));
  };
  const load = async () => {
    const my = ++seq;
    try { const d = await api('/alpaca/data/tape?limit=200&symbol=' + encodeURIComponent(symbol)); if (my !== seq || !card.isConnected) return; data = { ...d, trades: d.trades || [] }; }
    catch (e) { if (my !== seq || !card.isConnected) return; data = { trades: [], error: e.message }; }
    if (!held) draw();
  };
  const tick = () => { if (!card.isConnected) return stop(); if (!document.hidden && !held) load(); };
  const stop = () => { clearInterval(timer); timer = null; };
  drawChips(); load(); timer = setInterval(tick, every);
  return stop;
}
