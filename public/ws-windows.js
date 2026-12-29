// U-08 (docs/PRO_SPEC.md): Workspace panels in windows of their own, for a second or third screen. The windows and the board talk
// over a BroadcastChannel of this browser (nothing leaves it): a symbol changed in one changes in the other. Where each
// window stood is kept on this device, so it opens there again.
const KEY = 'qp_ws_windows', LAYOUT = new Set(['x', 'y', 'w', 'h', 'o', 'f', 'u']);
/** What a panel shows, without where it stands. */
export const content = p => JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !LAYOUT.has(k)).sort(([a], [b]) => (a < b ? -1 : 1))));
const num = v => (Number.isFinite(+v) ? Math.round(+v) : 0);
export const cleanWindows = l => (Array.isArray(l) ? l : []).filter(x => x && [x.p, x.b].every(v => typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v))).slice(-40).map(x => ({ p: x.p, b: x.b, x: num(x.x), y: num(x.y), w: Math.max(260, num(x.w) || 640), h: Math.max(200, num(x.h) || 460), open: x.open === true }));
const read = () => { try { return cleanWindows(JSON.parse(localStorage.getItem(KEY))); } catch { return []; } };
const write = l => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-40))); } catch { /* a private window */ } };
const put = (p, more) => { const l = read(), i = l.findIndex(x => x.p === p), x = cleanWindows([{ ...(i >= 0 ? l.splice(i, 1)[0] : { p }), ...more }])[0]; if (x) write([...l, x]); };

/**
 * pop: the panel this window shows, or null for the board. panels(): the open board's panels. boardId(): its id.
 * onEdit(boardId, panels): another window changed what they show. onState(ids): panels that left or came back.
 * alone(boardId, panels): this window's change, when no board is open to keep it.
 */
export function windows({ pop, panels, boardId, exists, onEdit, onState, alone }) {
  const can = !pop && typeof BroadcastChannel === 'function' && matchMedia('(min-width: 900px) and (pointer: fine)').matches, bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('bo-workspace') : null, here = new Set(), last = new Map(), waits = new Map();
  const learn = () => { last.clear(); for (const p of panels()) last.set(p.id, content(p)); }, post = m => { try { bc?.postMessage(m); } catch { /* closed */ } };
  if (bc) bc.onmessage = ({ data: m }) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'edit' && Array.isArray(m.l)) { if (!pop) post({ t: 'ack', n: m.n }); onEdit(m.b, m.l); learn(); }
    if (m.t === 'ack') { clearTimeout(waits.get(m.n)); waits.delete(m.n); }
    if (pop) { if (m.t === 'ping') post({ t: 'here', p: pop }); if (m.t === 'close' && m.p === pop) window.close(); return; }
    if (m.t === 'here' && !here.has(m.p)) { here.add(m.p); put(m.p, { open: true }); onState([m.p]); }
    if (m.t === 'gone') { here.delete(m.p); setTimeout(() => { if (here.has(m.p)) return; put(m.p, { open: false }); onState([m.p]); }, 1200); } // a reload says "here" again within a second
  };
  const open = (p, b) => {
    const was = read().find(x => x.p === p.id), w = was?.w || 720, h = was?.h || 500, x = was ? was.x : screenX + 60, y = was ? was.y : screenY + 80;
    const win = window.open(`${location.pathname}#/workspace?pop=${p.id}&board=${b}`, 'bo_' + p.id, `popup,width=${w},height=${h},left=${x},top=${y}`); if (!win) return false;
    put(p.id, { b, x, y, w, h, open: true }); here.add(p.id); return true;
  };
  let place = 0;
  if (pop) {
    let was = ''; const keep = () => { const g = { x: screenX, y: screenY, w: innerWidth, h: innerHeight }, k = JSON.stringify(g); if (k !== was) { was = k; put(pop, { b: boardId(), ...g, open: true }); } };
    keep(); place = setInterval(keep, 2000); addEventListener('pagehide', () => { keep(); post({ t: 'gone', p: pop }); }); post({ t: 'here', p: pop });
  } else post({ t: 'ping' });
  learn();
  return {
    can, learn, out: id => !pop && here.has(id), open,
    back(id) { here.delete(id); put(id, { open: false }); post({ t: 'close', p: id }); onState([id]); },
    /** Windows that were open when the browser closed and are not now. */
    lost: () => (can ? read().filter(x => x.open && !here.has(x.p) && exists(x.b, x.p)) : []), forget: id => put(id, { open: false }),
    changed() {
      const l = panels().filter(p => last.get(p.id) !== content(p)); learn(); if (!l.length || (!pop && !here.size)) return; const n = Math.random().toString(36).slice(2), b = boardId(), copy = structuredClone(l); post({ t: 'edit', b, l: copy, n });
      if (pop) waits.set(n, setTimeout(() => { waits.delete(n); alone(b, copy); }, 500));
    },
    stop() { clearInterval(place); waits.forEach(clearTimeout); if (bc) { bc.onmessage = null; if (!pop) bc.close(); } },
  };
}
/** A change from another window put on the boards: only what the panels show, never their place. Returns the panels that changed. */
export function applyEdits(board, list, clean) {
  const out = []; for (const z of list.slice(0, 24)) { const p = board?.panels.find(q => q.id === z?.id), n = p && clean({ ...z, x: p.x, y: p.y, w: p.w, h: p.h }); if (!n || n.t !== p.t || content(n) === content(p)) continue; for (const k of Object.keys(p)) if (!LAYOUT.has(k) && !(k in n)) delete p[k]; for (const [k, v] of Object.entries(n)) if (!LAYOUT.has(k)) p[k] = v; out.push(p); }
  return out;
}
