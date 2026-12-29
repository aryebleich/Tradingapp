// P-03, P-05 (docs/PRO_SPEC.md): one live-price connection for the whole tab. Every part of a page that
// wants live prices asks here; the symbols of all of them share one stream, so two cards showing the same
// stock never open two. The server holds one upstream feed for everyone and fans it out (src/alpaca/stream.js).
//   - Prices that arrive together are drawn once per screen refresh, the newest per symbol.
//   - The connection closes in a background tab or with the phone's screen off, and opens again on return.
//   - A dropped connection comes back by itself, waiting longer after each failure (1 s up to 1 minute).
//   - On a weak connection the server sends every 2 seconds instead of twice a second (MB-06, net.js).
//   - `set` changes the symbols (a list that scrolls follows only the rows on screen).
import { weak, onWeak } from './net.js';
export const MAX = 30, HIDE_MS = 5000, SETTLE_MS = 60, SHRINK_MS = 4000;

// Pure: every wanted symbol once, the newest asker first (its symbols win when there are more than the server takes).
export function wantedOf(subs, max = MAX) {
  const out = new Set();
  for (const s of [...subs].reverse()) for (const x of s.symbols) { if (out.size >= max) return [...out]; out.add(x); }
  return [...out];
}
export const waitMs = (fails, rnd = Math.random) => Math.round(Math.min(60e3, 1000 * 2 ** Math.min(fails, 6)) * (0.75 + rnd() * 0.5));

// env is the browser; tests pass a stand-in.
export function createHub(env = {}) {
  const w = { ES: globalThis.EventSource, doc: globalThis.document, frame: f => (globalThis.requestAnimationFrame || (g => setTimeout(g, 16)))(f), later: (f, ms) => setTimeout(f, ms), cancel: t => clearTimeout(t), weak, onWeak, ...env };
  const subs = new Set();
  let es = null, old = null, have = new Set(), fails = 0, timer = null, due = 0, hideT = null, asleep = false, off = false, light = false, pending = new Map(), raf = false, state = null;

  const tell = on => { state = on; for (const s of subs) s.state(on); };
  const shut = x => { if (x) { x.onmessage = x.onerror = null; x.close(); } };
  const drop = () => { shut(old); shut(es); es = old = null; have = new Set(); };
  const draw = () => {
    raf = false; const p = pending; pending = new Map();
    for (const s of subs) for (const x of s.symbols) { const u = p.get(x); if (u) { try { s.fn(u); } catch (e) { console.error(e); } } }
  };
  const plan = ms => { const at = Date.now() + ms; if (timer && due <= at) return; w.cancel(timer); due = at; timer = w.later(() => { timer = null; sync(); }, ms); };
  function sync() {
    const want = wantedOf(subs);
    if (!want.length || asleep) { drop(); return; }
    const slow = !!w.weak();
    if (es && slow === light && want.every(x => have.has(x)) && have.size === want.length) return;
    // The old connection goes on until the new one says hello, so no price is missed in between.
    shut(old); old = es; if (old) old.onerror = null;
    const next = new w.ES('/api/alpaca/stream?symbols=' + encodeURIComponent(want.join(',')) + (slow ? '&pace=slow' : ''));
    light = slow; es = next; have = new Set(want); off = false;
    next.onmessage = e => {
      fails = 0; if (state !== true) tell(true);
      let l; try { l = JSON.parse(e.data); } catch { return; }
      for (const u of l) if (u?.symbol) pending.set(u.symbol, { ...pending.get(u.symbol), ...u });
      if (!raf && pending.size) { raf = true; w.frame(draw); }
    };
    next.addEventListener('hello', e => { if (es !== next) return; shut(old); old = null; try { const on = !!JSON.parse(e.data).live; fails = 0; tell(on); if (!on) { off = true; drop(); } } catch { /* a line it can't read */ } });
    // The browser retries a short drop by itself (still connecting); a refused one is closed and retried here.
    next.onerror = () => { if (es !== next) return; if (state !== false) tell(false); if (next.readyState === 2) { drop(); plan(waitMs(fails++)); } };
  }
  const onVis = () => {
    if (w.doc.hidden) { w.cancel(hideT); hideT = w.later(() => { asleep = true; drop(); }, HIDE_MS); }
    else { w.cancel(hideT); if (asleep) { asleep = false; plan(0); } }
  };
  w.doc?.addEventListener?.('visibilitychange', onVis);
  // MB-06: a weak connection gets the slower, smaller stream, and the full one again when it is better.
  w.onWeak(() => { if (es) plan(SHRINK_MS); });

  return {
    subscribe(symbols, fn, onState = () => {}) {
      const clean = l => new Set([...l].filter(Boolean)), s = { symbols: clean(symbols), fn, state: onState };
      if (typeof w.ES !== 'function') { onState(false); return { set() {}, stop() {} }; }
      subs.add(s);
      if (off && !es) onState(false); else if (es && state === true) onState(true);
      if (s.symbols.size) plan(SETTLE_MS);
      return {
        set(l) { const n = clean(l), more = [...n].some(x => !have.has(x)); if (n.size === s.symbols.size && [...n].every(x => s.symbols.has(x))) return; s.symbols = n; plan(more ? SETTLE_MS : SHRINK_MS); },
        stop() { if (subs.delete(s)) plan(subs.size ? SHRINK_MS : SETTLE_MS); },
      };
    },
    stats: () => ({ parts: subs.size, symbols: [...have], open: !!es, asleep, state }),
  };
}
export const hub = createHub();

// The rows of a list that are on screen (plus one screen above and below) are the ones that stay live.
// rows: elements; symOf(el) gives a row's symbol. Returns a function that stops watching.
export function followVisible(rows, symOf, sub) {
  if (typeof IntersectionObserver !== 'function') { sub.set(rows.map(symOf)); return () => {}; }
  const seen = new Set(), io = new IntersectionObserver(l => { for (const e of l) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); sub.set([...seen].map(symOf)); }, { rootMargin: '100% 0px' });
  rows.forEach(r => io.observe(r));
  return () => io.disconnect();
}
