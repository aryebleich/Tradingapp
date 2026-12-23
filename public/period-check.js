// "Did it hold up?" (WALK-01): a backtest's result line cut into equal, back-to-back periods, so one lucky stretch
// can't hide behind a good total. The rules are the same in every period, so this is a consistency check:
// it can't show whether the rules were chosen because they fit this past, and the text says so.
const good = v => Number.isFinite(v) && v > 0;
// values and bench: one point per step, oldest first (money or an index, always above zero). dates: optional labels.
export function periodCheck(values, { bench = null, dates = null, parts = 4 } = {}) {
  const v = (values || []).map(Number), n = v.length; if (n < parts * 5 + 1 || !v.every(good)) return null;
  const b = bench?.length === n && bench.every(x => x != null && good(+x)) ? bench.map(Number) : null, d = dates?.length === n ? dates.map(x => String(x).slice(0, 10)) : null;
  const ret = (a, i, j) => (a[j] / a[i] - 1) * 100, rows = [];
  for (let k = 0; k < parts; k++) { const i = Math.round(k * (n - 1) / parts), j = Math.round((k + 1) * (n - 1) / parts); rows.push({ from: d?.[i] ?? null, to: d?.[j] ?? null, ret: ret(v, i, j), bench: b ? ret(b, i, j) : null }); }
  const gains = rows.filter(r => r.ret > 0).length;
  return { rows, gains, beat: b ? rows.filter(r => r.ret > r.bench).length : null, steady: gains >= Math.ceil(parts * 0.75) };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pc = x => `${x > 0 ? '+' : ''}${x.toFixed(1)}%`, cls = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
export function periodHtml(values, { benchName = 'Buy and hold', ...opts } = {}) {
  const c = periodCheck(values, opts), n = c?.rows.length; if (!c) return '<p class="mu small-print">Too little history for a period-by-period check.</p>';
  return `<div class="pdcheck"><h3>Did it hold up? <span class="pill ${c.steady ? 'pos' : 'warn'}">Gained in ${c.gains} of ${n} periods</span></h3>
    <table class="slim"><tr><th>Period</th><th class="num">Strategy</th>${c.beat == null ? '' : `<th class="num">${esc(benchName)}</th>`}</tr>${c.rows.map((r, i) => `<tr><td>${r.from ? `${esc(r.from)} to ${esc(r.to)}` : `Part ${i + 1} of ${n}`}</td><td class="num ${cls(r.ret)}">${pc(r.ret)}</td>${r.bench == null ? '' : `<td class="num ${cls(r.bench)}">${pc(r.bench)}</td>`}</tr>`).join('')}</table>
    <p class="mu small-print">${c.beat == null ? '' : `Ahead of ${esc(benchName)} in ${c.beat} of ${n}. `}The same rules over ${n} equal stretches of the test. It shows whether the result leans on one good stretch. It can't show whether the rules were picked because they fit this past, so try them on practice money before real money.</p></div>`;
}
