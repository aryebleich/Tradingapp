// Command bar (Ctrl+K / "/"): besides searching, it understands a few plain commands and turns them
// into actions. A trade command only opens the ticket filled in; nothing is ever placed from here.
//   buy 10 AAPL · sell $500 TSLA · buy AAPL · sell all NVDA · chart MSFT · options SPY · news AAPL · watch NVDA
//   dark mode · light mode · orders · positions
const SYM = '([A-Za-z][A-Za-z0-9.]{0,9}(?:[/-][A-Za-z]{2,5})?)';
const AMT = '(\\$\\s?[\\d,]+(?:\\.\\d{1,2})?|[\\d,]*\\.?\\d+)';
const TRADE = new RegExp(`^(buy|sell)\\s+(?:${AMT}\\s+(?:shares?\\s+(?:of\\s+)?|of\\s+)?)?${SYM}$`, 'i');
const SELL_ALL = new RegExp(`^sell\\s+all\\s+(?:of\\s+)?(?:my\\s+)?${SYM}$`, 'i');
const LOOK = new RegExp(`^(chart|options|news|quote)\\s+${SYM}$`, 'i');
const WATCH = new RegExp(`^(?:watch|(?:add\\s+to\\s+)?watchlist)\\s+${SYM}$`, 'i');
const up = s => String(s).toUpperCase();
const enc = encodeURIComponent;
const fmtAmt = a => (a.dollars ? `$${a.value.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(a.value) ? 0 : 2, maximumFractionDigits: 2 })}` : `${a.value.toLocaleString('en-US', { maximumFractionDigits: 6 })} share${a.value === 1 ? '' : 's'}`);

// The amount in a command: "$500" (dollars) or "10" (shares); null when it isn't a positive number.
export function parseAmount(s) {
  if (s == null) return null;
  const dollars = /^\$/.test(s.trim()), value = +s.replace(/[$,\s]/g, '');
  return value > 0 && value < 1e9 ? { dollars, value } : null;
}

// What the typed text means as a command, most likely first. Each one is { kind, label, sub, url }
// or { kind: 'theme', label, sub, theme }. An empty list means "just search".
export function parseCommand(q) {
  const t = String(q || '').trim().replace(/\s+/g, ' ');
  if (!t || t.length > 60) return [];
  let m;
  if ((m = t.match(SELL_ALL))) {
    const s = up(m[1]);
    return [{ kind: 'trade', label: `Sell all ${s}`, sub: 'Opens the ticket with your whole position; you review it before anything is sent', url: `#/trade?symbol=${enc(s)}&side=sell&all=1` }];
  }
  if ((m = t.match(TRADE))) {
    const side = m[1].toLowerCase(), amt = m[2] ? parseAmount(m[2]) : null, s = up(m[3]);
    if (m[2] && !amt) return [];
    const p = new URLSearchParams({ symbol: s, side });
    if (amt) p.set(amt.dollars ? 'notional' : 'qty', String(amt.value));
    return [{ kind: 'trade', label: `${side === 'buy' ? 'Buy' : 'Sell'} ${amt ? fmtAmt(amt) + ' of ' : ''}${s}`, sub: 'Opens the ticket filled in; you review it before anything is sent', url: '#/trade?' + p }];
  }
  if ((m = t.match(WATCH))) { const s = up(m[1]); return [{ kind: 'watch', label: `Add ${s} to a watchlist`, sub: 'Choose the lists', symbol: s, url: '#/watchlists' }]; }
  if ((m = t.match(LOOK))) {
    const what = m[1].toLowerCase(), s = up(m[2]);
    const url = { chart: `#/chart?symbol=${enc(s)}`, options: `#/options?symbol=${enc(s)}`, news: `#/news?symbols=${enc(s)}`, quote: `#/trade?symbol=${enc(s)}` }[what];
    return [{ kind: 'go', label: `${what[0].toUpperCase() + what.slice(1)} ${s}`, sub: 'Open', url }];
  }
  const l = t.toLowerCase();
  if (/^(dark|night)( mode| theme)?$/.test(l)) return [{ kind: 'theme', label: 'Dark theme', sub: 'On this device', theme: 'dark' }];
  if (/^(light|day)( mode| theme)?$/.test(l)) return [{ kind: 'theme', label: 'Light theme', sub: 'On this device', theme: 'light' }];
  if (/^(auto|system)( mode| theme)?$/.test(l)) return [{ kind: 'theme', label: 'Automatic theme', sub: 'Follows your device', theme: 'auto' }];
  return [];
}

// After the Trade page draws: fill the ticket from the address (side, shares or dollars). The page
// itself already reads the symbol; this never submits anything.
export function prefillTicket(view, q) {
  const side = q.get('side'), qty = parseAmount(q.get('qty')), notional = parseAmount(q.get('notional')), all = q.get('all') === '1';
  if (side !== 'sell' && side !== 'buy' && !qty && !notional) return;
  const fire = el => el.dispatchEvent(new Event('input', { bubbles: true }));
  let tries = 0;
  const step = () => {
    if (!view.isConnected) return;
    const sideBtn = view.querySelector(`#qSide [data-s="${side}"]`);
    if (sideBtn && !sideBtn.classList.contains('on')) sideBtn.click();
    const modeBtn = notional || all ? view.querySelector('[data-m="notional"]:not(.on)') : null;
    if (modeBtn) { modeBtn.click(); return setTimeout(step, 150); }
    const box = notional || all ? view.querySelector('[name="notional"]') : view.querySelector('[name="qty"]');
    if (!box) { if (++tries < 30) setTimeout(step, 150); return; }
    if (notional) { box.value = notional.value.toFixed(2); fire(box); }
    else if (qty) { box.value = String(qty.value); fire(box); }
    else if (all && side === 'sell') setTimeout(() => view.querySelector('[data-max]')?.click(), 1200); // after the holding has loaded
    // A plan's stop and target (GAP-01) open the bracket on the ticket. For today only; the review still comes first.
    const sl = +q.get('stop'), tp = +q.get('target'), brk = view.querySelector('[name="brk_on"]');
    if (sl > 0 && tp > 0 && side === 'buy' && brk) {
      if (!brk.checked) { brk.checked = true; brk.dispatchEvent(new Event('change', { bubbles: true })); }
      for (const [n, v] of [['brk_sl', sl], ['brk_tp', tp]]) { const i = view.querySelector(`[name="${n}"]`); i.value = String(v); fire(i); }
      const tif = view.querySelector('[name="brk_tif"]'); if (tif) tif.value = 'day';
    }
    box.closest('form, .ticket, #ticket')?.scrollIntoView?.({ block: 'nearest' });
  };
  step();
}
