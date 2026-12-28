// FREEZE-04: when an outside data provider stops answering, a page must not wait for it again and again. Each provider
// (or kind of data) has its own gate: after two waits that ran out, or four outages, with no answer in between, requests
// fail at once for 10 seconds. Then one request at a time checks whether it is back; the first answer opens the gate.
const gates = new Map(), OPEN_MS = 10e3, WINDOW_MS = 60e3;
export const dataGates = () => [...gates].map(([name, g]) => ({ name, open: g.until > Date.now(), fails: g.fails.length }));
/** 0: the provider answered (a refusal counts). 1: an outage. 2: a wait that ran out. */
export function outage(e) {
  if (e?.name === 'TimeoutError' || e?.timedOut) return 2;
  if (e?.alpacaStatus) return e.alpacaStatus >= 500 ? 1 : 0;
  return e?.status ? (e.status >= 500 ? 1 : 0) : e instanceof TypeError || e?.name === 'AbortError' ? 1 : 0; // fetch() throws a TypeError when the network fails
}
export async function gated(name, fn) {
  let g = gates.get(name); if (!g) gates.set(name, g = { fails: [], until: 0, probing: false });
  const probe = g.until > 0;
  if (probe && (Date.now() < g.until || g.probing)) throw Object.assign(new Error('Market data is not answering right now. It is tried again in a few seconds.'), { status: 503, dataDown: true });
  if (probe) g.probing = true;
  try { const r = await fn(); g.fails = []; g.until = 0; return r; }
  catch (e) {
    const w = outage(e), t = Date.now(); if (!w) { g.fails = []; g.until = 0; throw e; }
    g.fails = g.fails.filter(x => t - x < WINDOW_MS); for (let i = 0; i < w; i++) g.fails.push(t);
    if (probe || g.fails.length >= 4) g.until = t + OPEN_MS;
    throw e;
  } finally { if (probe) g.probing = false; }
}
