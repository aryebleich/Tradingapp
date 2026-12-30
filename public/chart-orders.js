// The member's own trading on the chart (E-19, X-04): the average cost with the open gain or loss, working orders as lines
// that can be dragged to a new price, and a mark on the bar of every buy and sell. A drag always asks before it is sent.
import { fontPx } from './display.js';
import { usd, orderText, warningsOf, toTick } from './order-core.js';
import * as OK from './orderkit.js';

const n4 = x => (+(+x).toFixed(4)).toLocaleString('en-US', { maximumFractionDigits: 4 });
const kept = new Map(), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const read = (api, account, sym, fresh) => { const k = account + ' ' + sym, h = kept.get(k); if (!fresh && h && Date.now() - h.at < 4000) return h.p; const p = api(`/orders/chart?account=${encodeURIComponent(account)}&symbol=${encodeURIComponent(sym)}`); kept.set(k, { at: Date.now(), p }); p.catch(() => kept.delete(k)); return p; };
const NAME = { limit_price: 'Limit', stop_price: 'Stop' }, ROLE = { target: 'Target', stop: 'Stop', entry: 'Entry' };

export class OrderLayer {
  constructor(panel, H) { Object.assign(this, { p: panel, H, d: null, drag: null, tags: [], seq: 0 }); }
  get account() { const a = this.H.state?.account || 'paper'; return a === 'smart' ? 'paper' : a; }
  async load(fresh = false) {
    const sym = this.p.sym, my = ++this.seq; if (!this.H.me()) { this.d = null; return; }
    if (this.d && this.d.symbol !== sym) this.d = null;
    try { const d = await read(this.H.api, this.account, sym, fresh); if (my !== this.seq || sym !== this.p.sym) return; this.d = d; this.bins = null; } catch { if (my === this.seq) this.d = null; }
    if (!this.drag?.wait) this.drag = null; this.p.draw(); this.onLoad?.(this.d);
  }
  // Every line: an order with a limit and a stop has two.
  lines() {
    return (this.d?.orders || []).flatMap(o => [['stop_price', o.stopPrice], ['limit_price', o.limitPrice]].filter(([, v]) => v > 0).map(([f, price]) => ({ o, f, price, fixed: this.d.viewOnly || o.locked || o.type === 'trailing_stop' })));
  }
  /** The line or its label under the pointer. */
  hit(m, G, px = 6) {
    const t = this.tags.find(t => m.x >= t.x && m.x <= t.x + t.w && Math.abs(m.y - t.y) <= Math.max(px, 9)); if (t) return { ...t.l, tag: true };
    return this.lines().filter(l => !l.fixed).map(l => ({ l, d: Math.abs(G.Y(l.price) - m.y) })).filter(x => x.d <= px).sort((a, b) => a.d - b.d)[0]?.l || null;
  }
  start(l, m) { this.drag = { ...l, from: m.y, was: l.price }; }
  move(m, G) { const d = this.drag; if (!d || d.wait) return; if (!d.fixed && (d.moved || Math.abs(m.y - d.from) > 3)) { d.moved = true; d.price = toTick(G.P(Math.max(G.top, Math.min(G.priceH - 1, m.y))), this.p.sym); } }
  async end() {
    const d = this.drag; if (!d) return; const { o, f } = d;
    if (!d.moved || d.price === d.was) { this.drag = null; if (d.tag) await this.edit(o); return this.p.draw(); }
    d.wait = true; const last = this.p.real.at(-1)?.c, next = { ...o, [f === 'limit_price' ? 'limitPrice' : 'stopPrice']: d.price };
    const look = warningsOf({ symbol: this.p.sym, side: o.side, type: o.type, limit: next.limitPrice, stop: next.stopPrice }, { price: last }).filter(w => w.level === 'stop');
    let done = false;
    const yes = await OK.ask({ title: `Move the ${o.role === 'target' ? 'target' : NAME[f].toLowerCase()} to ${usd(d.price)}?`, ok: 'Move it', html: `<p><b>${o.side === 'sell' ? 'Sell' : 'Buy'} ${n4(o.qty)} ${esc(this.p.sym)}</b></p><div class="kv"><span>From</span><span>${usd(d.was)}</span><span>To</span><span><b>${usd(d.price)}</b></span>${last ? `<span>From the last price</span><span>${((d.price / last - 1) * 100).toFixed(2)}%</span>` : ''}</div>${OK.lookHtml(look, { offer: true })}${o.role === 'entry' ? '<p class="mu small-print">The target and the stop move by the same amount.</p>' : ''}` });
    if (yes) { try { await OK.changeOrder(this.H.api, this.account, o.id, { [f]: d.price, ...OK.ticked(look) }); done = true; } catch (e) { this.p.say(e.message); } }
    this.drag = null; if (done) await this.load(true); else this.p.draw();
  }
  cancel() { if (this.drag && !this.drag.wait) this.drag = null; }
  async edit(o) { if (this.d?.viewOnly || o.locked || !OK.canEdit(this.account)) return; if (await OK.editOrder(this.H.api, this.account, { ...o, symbol: this.p.sym })) this.load(true); }

  draw(g, G, C, right) {
    this.tags = []; const d = this.d, b = this.p.bars; if (!d || !b.length) return;
    const F = (n, w = '') => { g.font = `${w} ${fontPx(n)}px Inter, system-ui, sans-serif`; }, up = C('--gr'), dn = C('--rd'), ink = C('--tx'), card = C('--card'), last = this.p.real.at(-1).c;
    g.save();
    // fills, one mark for each bar and side
    const key = `${b.length}:${b[0].t}:${b.at(-1).t}`; if (this.bins?.key !== key) { const m = new Map(); for (const f of d.fills) { if (f.at < b[0].t) continue; let lo = 0, hi = b.length - 1; while (lo < hi) { const x = (lo + hi + 1) >> 1; if (b[x].t <= f.at) lo = x; else hi = x - 1; } const k = lo + f.side, e = m.get(k) || { i: lo, side: f.side, qty: 0, cost: 0 }; e.qty += f.qty; e.cost += f.qty * f.price; m.set(k, e); } this.bins = { key, list: [...m.values()] }; }
    for (const f of this.bins.list) {
      if (f.i < G.from || f.i >= G.to) continue; const buy = f.side !== 'sell', x = G.X(f.i), y = Math.max(G.top + 8, Math.min(G.priceH - 8, buy ? G.Y(b[f.i].l) + 12 : G.Y(b[f.i].h) - 12)), s = buy ? 1 : -1;
      g.beginPath(); g.moveTo(x, y - 6 * s); g.lineTo(x - 6, y + 5 * s); g.lineTo(x + 6, y + 5 * s); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = card; g.lineWidth = 3; g.stroke(); g.fillStyle = buy ? up : dn; g.fill();
    }
    // lines and their labels; labels too close together are moved apart, their lines stay on the price
    const rows = this.lines().map(l => { const mv = this.drag?.o.id === l.o.id && this.drag.f === l.f; return { l, y: G.Y(mv ? this.drag.price : l.price), price: mv ? this.drag.price : l.price, col: l.o.side === 'sell' ? dn : up, dash: l.o.waiting ? [2, 4] : [7, 4], mv, text: `${ROLE[l.o.role] || `${l.o.side === 'sell' ? 'Sell' : 'Buy'} ${NAME[l.f].toLowerCase()}`} ${n4(l.o.qty)}${l.o.trailPct ? ` trail ${l.o.trailPct}%` : l.o.trailPrice ? ` trail ${usd(l.o.trailPrice)}` : ''}${l.o.waiting && G.w > 560 ? ' (waits for the entry)' : ''}` }; });
    const p = d.position; if (p?.avgPrice > 0) { const pl = (last - p.avgPrice) * p.qty; rows.push({ y: G.Y(p.avgPrice), price: p.avgPrice, col: C('--ac'), dash: [], pl, text: `${p.qty < 0 ? 'Short ' : ''}${n4(Math.abs(p.qty))} at avg` }); }
    // Up to two orders above and two below the prices on screen keep a label with an arrow at the edge.
    const byY = rows.sort((a, z) => a.y - z.y), over = byY.filter(r => r.l && r.y < G.top - 1).slice(-2), under = byY.filter(r => r.l && r.y > G.priceH + 1).slice(0, 2);
    over.forEach(r => { r.off = '↑ '; r.y = G.top + 10; }); under.forEach((r, i) => { r.off = '↓ '; r.y = G.priceH - 10 - 20 * (under.length - 1 - i); });
    F(11, '600'); let prev = -99;
    for (const r of [...over, ...byY.filter(r => !r.off && r.y >= G.top - 1 && r.y <= G.priceH + 1), ...under]) {
      if (!r.off) { g.strokeStyle = r.col; g.lineWidth = r.mv ? 2 : 1.4; g.setLineDash(r.dash); g.beginPath(); g.moveTo(G.axisL, r.y); g.lineTo(right, r.y); g.stroke(); g.setLineDash([]); }
      const t = `${r.off || ''}${r.text} ${usd(r.price)}`, extra = r.pl == null ? '' : `  ${r.pl >= 0 ? '+' : ''}${usd(r.pl)}`, w1 = g.measureText(t).width, w = w1 + g.measureText(extra).width + 14, x = G.axisL + 6, y = Math.min(G.priceH - 10, Math.max(prev + 20, r.y, G.top + 10)); prev = y;
      g.fillStyle = card; g.strokeStyle = r.col; g.lineWidth = r.mv ? 2 : 1; g.beginPath(); if (g.roundRect) g.roundRect(x, y - 9, w, 18, 5); else g.rect(x, y - 9, w, 18); g.fill(); g.stroke();
      g.fillStyle = ink; g.textAlign = 'left'; g.fillText(t, x + 7, y + 4); if (extra) { g.fillStyle = r.pl >= 0 ? up : dn; g.fillText(extra, x + 7 + w1, y + 4); }
      if (r.l) this.tags.push({ l: r.l, x, y, w });
    }
    g.restore();
  }
  /** What was bought or sold in a bar, for the read-out. */
  at(i) { return (this.bins?.list || []).filter(f => f.i === i).map(f => `  · ${f.side === 'sell' ? 'sold' : 'bought'} ${n4(f.qty)} at ${usd(f.cost / f.qty)}`).join(''); }
  // The same orders as a list beside the chart, for keyboards, screen readers and small screens.
  listHtml() {
    const d = this.d; if (!d || (!d.orders.length && !d.position)) return ''; const can = !d.viewOnly && OK.canEdit(this.account);
    return `<div class="card chorders"><h2>Yours in ${esc(this.p.sym)}</h2>${d.position ? `<p>${d.position.qty < 0 ? 'Short ' : ''}${n4(Math.abs(d.position.qty))} at ${usd(d.position.avgPrice)} on average${d.position.price ? `, <span class="${d.position.pnl >= 0 ? 'pos' : 'neg'}">${usd(d.position.pnl)}</span>` : ''}${d.viewOnly ? '' : ' <button type="button" class="small ghost" data-coclose>Close it</button>'}</p>` : ''}${d.orders.length ? `<ul class="plain">${d.orders.map(o => `<li><span>${esc(orderText(o))}${o.waiting ? ' <span class="mu">(waits for the entry)</span>' : ''}</span>${can && !o.locked ? `<span class="okacts"><button type="button" class="small ghost" data-coedit="${esc(o.id)}">Change</button> <button type="button" class="small ghost" data-cocancel="${esc(o.id)}">Cancel</button></span>` : ''}</li>`).join('')}</ul><p class="mu small-print">Drag a line on the chart to move its price.</p>` : ''}</div>`;
  }
  wireList(el, err) {
    const of = id => this.d.orders.find(o => o.id === id), run = async (b, f) => { b.disabled = true; try { await f(); } catch (e) { err(e.message); } b.disabled = false; this.load(true); };
    el.querySelectorAll('[data-coedit]').forEach(b => (b.onclick = () => this.edit(of(b.dataset.coedit))));
    el.querySelectorAll('[data-cocancel]').forEach(b => (b.onclick = () => run(b, () => OK.cancelOrder(this.H.api, this.account, b.dataset.cocancel))));
    const c = el.querySelector('[data-coclose]'); if (c) c.onclick = () => run(c, () => OK.closeSymbol(this.H.api, this.account, { ...this.d.position, symbol: this.p.sym }, { live: this.d.live }));
  }
}
