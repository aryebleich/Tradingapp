// POS-08: a closed position leaves every positions list right away, however it was closed. While a list is on screen this
// asks what the account still holds (GET /api/positions/held, a small answer) and takes out the rows that are gone, also
// when a full redraw has to wait because the person is typing or has a box open.
const norm = s => String(s || '').toUpperCase().replace('/', '');
const setOf = held => new Set(Object.keys(held || {}).map(norm));

/** The rows of `shown` ({ symbol, account? }) that nobody holds any more. A row without an account (several accounts added
 *  together) is gone only when every account answered. An account that did not answer never loses a row. */
export function goneFrom(shown, accounts) {
  const sets = new Map(Object.entries(accounts || {}).map(([id, a]) => [id, a && a.held && !a.error ? setOf(a.held) : null]));
  const everyone = sets.size > 0 && [...sets.values()].every(Boolean);
  return shown.filter(r => {
    const s = norm(r.symbol); if (!s) return false;
    if (r.account) { const h = sets.get(r.account); return !!h && !h.has(s); }
    return everyone && ![...sets.values()].some(h => h.has(s));
  });
}
/** Which accounts hold something else than in the answer before (a new position, more or fewer shares). */
export function changedSince(before, after) {
  const sig = a => JSON.stringify(Object.entries(a.held).map(([s, q]) => [norm(s), q]).sort());
  return Object.keys(after || {}).filter(id => before?.[id]?.held && after[id]?.held && sig(before[id]) !== sig(after[id]));
}
/** How long until the next question: close together just after an order, further apart when it fails. */
export function nextIn(every, sinceWrite, fails) {
  if (fails) return Math.min(60e3, every * 2 ** fails);
  return sinceWrite < 5e3 ? Math.min(every, 700) : sinceWrite < 30e3 ? Math.min(every, 2000) : every;
}

let wroteAt = -1e9; const kicks = new Set();
/** An order or a close was just sent: the lists on screen look at once, and more often for half a minute. */
export function wrote() { wroteAt = Date.now(); kicks.forEach(k => k()); }
if (typeof document !== 'undefined') {
  document.addEventListener('qp:orders', wrote);
  document.addEventListener('bo:holdings', wrote); // an order ran on the server: a schedule, a bot, a text, another device
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kicks.forEach(k => k()); });
}

/** Watches one list for as long as `el` is on the page.
 *  accounts: ids. shown(): its rows ({ symbol, account? }); by default every [data-held] inside el, whose element is removed.
 *  onGone(rows): takes the rows out. onChange(rows gone): afterwards, and also when something else about the holdings changed. */
export function watchHeld({ api, el, accounts, shown, onGone, onChange = () => {} }) {
  const ids = [...new Set((accounts || []).filter(Boolean))].slice(0, 12); if (!el || !ids.length) return () => {};
  const mine = () => [...el.querySelectorAll('[data-held]')], born = Date.now();
  shown ||= () => mine().map(n => ({ symbol: n.dataset.held, account: n.dataset.heldAcct || undefined, node: n }));
  onGone ||= rows => rows.forEach(r => r.node?.remove());
  let timer = null, busy = false, again = false, off = false, seen = false, last = null, every = 4000, fails = 0;
  const stop = () => { off = true; clearTimeout(timer); kicks.delete(kick); };
  const plan = ms => { clearTimeout(timer); if (!off) timer = setTimeout(ask, ms); };
  const kick = () => { if (busy) again = true; else plan(0); };
  async function ask() {
    if (off) return;
    // A page that is drawn in the background is put on the screen a moment later; one that never is, is let go.
    if (el.isConnected) seen = true; else if (seen || Date.now() - born > 60e3) return stop(); else return plan(150);
    if (document.hidden) return; // looks again when the tab is back (visibilitychange)
    busy = true; again = false;
    // Only what was on screen before the question was sent: a position bought meanwhile is not in this answer yet.
    const before = new Set(shown().map(r => (r.account || '') + '|' + norm(r.symbol)));
    try {
      const d = await api('/positions/held?accounts=' + ids.map(encodeURIComponent).join(',')); if (off) return;
      if (!el.isConnected) return stop();
      fails = 0; every = Math.max(1000, +d.every || 4000);
      const gone = goneFrom(shown().filter(r => before.has((r.account || '') + '|' + norm(r.symbol))), d.accounts), moved = changedSince(last, d.accounts);
      last = { ...last, ...Object.fromEntries(Object.entries(d.accounts).filter(([, a]) => a.held)) };
      if (gone.length) onGone(gone);
      if (gone.length || moved.length) onChange(gone);
    } catch { fails++; } finally { busy = false; if (!off) plan(again ? 0 : nextIn(every, Date.now() - wroteAt, fails)); }
  }
  kicks.add(kick); plan(0); return stop;
}
