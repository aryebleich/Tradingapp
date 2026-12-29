// CH-02 (docs/PRO_SPEC.md): the drawings of one symbol and timeframe, shared by every chart that shows them. A change is
// kept on this device at once and sent to the account right after. When the account changed meanwhile (another device or tab),
// the two are merged by drawing, so nothing is lost. A failed save is tried again until it works, and says so on the chart.
import * as CS from './chartsync.js';
import { steps, merge3 } from './chart-shapes.js';

const RETRY = [4e3, 15e3, 60e3], read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: the account still has them */ } };
// Drawings from before they had ids get one from their content, the same on every device.
const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 12).padEnd(8, '0'); };
export const withIds = l => CS.cleanDrawings(l).map(d => (d.id ? d : { id: hash(JSON.stringify([d.type, d.a, d.b])), ...d }));

export class Drawings {
  constructor({ api, on, sym, tf, changed, note }) {
    Object.assign(this, { api, on, sym, tf, changed, note, key: `qp_draw:${sym}:${tf}`, steps: steps(), base: [], at: null, dirty: false, fails: 0 });
    const k = read(this.key); this.old = Array.isArray(k); // the format before PRO-04: a plain list, drawn on this timeframe only
    this.list = withIds(this.old ? k.map(d => ({ ...d, only: true })) : k?.d); if (!this.old && k) { this.base = withIds(k.b); this.dirty = !!k.dirty; }
  }
  keep() { write(this.key, { d: this.list, b: this.base, dirty: this.dirty }); }
  async load() {
    if (!this.on) return;
    try {
      const r = await this.api(`/chart/drawings?symbol=${encodeURIComponent(this.sym)}&tf=${this.tf}`), theirs = withIds(r.drawings); this.at = r.updatedAt || 0;
      if (this.old) { const p = CS.pickDrawings(r.drawings, this.list); this.old = false; if (p.upload) { this.dirty = true; } else this.list = theirs; }
      else this.list = this.dirty ? merge3(this.base, this.list, theirs) : theirs;
      this.base = theirs; this.keep(); this.changed(this); if (this.dirty) this.send();
    } catch { /* offline or signed out: the copy on this device stays */ }
  }
  /** A new list. from: another timeframe of the same symbol passes on what all timeframes share (it saves it itself). */
  set(list, { step = true, from = false } = {}) {
    if (step && !from) this.steps.mark(this.list); this.list = list; if (!from) this.dirty = true; this.keep(); this.changed(this, from); if (from) return;
    clearTimeout(this.t); this.t = setTimeout(() => this.send(), 250);
  }
  undo() { const l = this.steps.undo(this.list); if (l) this.set(l, { step: false }); return !!l; }
  redo() { const l = this.steps.redo(this.list); if (l) this.set(l, { step: false }); return !!l; }
  async send() {
    clearTimeout(this.t); this.t = 0; if (!this.on || !this.dirty) return; if (this.busy) { this.again = true; return; } this.busy = true; const sent = this.list;
    try {
      if (this.at == null) this.at = (await this.api(`/chart/drawings?symbol=${encodeURIComponent(this.sym)}&tf=${this.tf}`)).updatedAt || 0;
      const r = await this.api('/chart/drawings', { method: 'PUT', body: { symbol: this.sym, tf: this.tf, drawings: sent, base: this.at } });
      this.at = r.updatedAt || 0; this.base = sent; this.dirty = this.list !== sent; this.fails = 0; this.note(''); this.keep();
    } catch (e) {
      if (e.status === 409 && !/up to/.test(e.message)) { try { const r = await this.api(`/chart/drawings?symbol=${encodeURIComponent(this.sym)}&tf=${this.tf}`), theirs = withIds(r.drawings); this.list = merge3(this.base, this.list, theirs); this.base = theirs; this.at = r.updatedAt || 0; this.keep(); this.changed(this); this.again = true; } catch { this.fails++; } }
      else { this.fails++; this.note(e.message); if (e.status >= 400 && e.status < 500 && e.status !== 429) this.fails = 99; }
      if (this.fails && this.fails < 99) this.t = setTimeout(() => this.send(), RETRY[Math.min(this.fails, RETRY.length) - 1]);
    }
    this.busy = false; if (this.again || (this.dirty && !this.t && this.fails < 99 && !this.fails)) { this.again = false; this.send(); }
  }
  stop() { if (this.t) { clearTimeout(this.t); this.t = 0; } if (this.dirty && this.fails < 99) this.send(); }
}
