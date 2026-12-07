// AIP-01 (docs/research/ai-picks-review.md): the three honesty parts shown at the top of every AI picks page,
// above the picks themselves: the not-advice line, a record strip that counts the losses (never a win rate
// alone), and a short plain-English note on how the list is made. No DOM work: the pages insert the string.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sg = x => `${x > 0 ? '+' : ''}${(+x).toFixed(2)}%`;

// The record as one line. r: { days|weeks, picks?, hitRate?, losses, avg?, worst, unit }.
export function recordLine(r) {
  if (!r || !(r.count > 0)) return `No completed ${r?.unit || 'day'}s yet. Every ${r?.unit || 'day'}, losses included, will be counted here as it happens.`;
  const u = r.count === 1 ? r.unit : r.unit + 's', parts = [`${r.count} ${u}`];
  if (r.hitRate != null) parts.push(`${r.hitRate}% of picks gained`);
  parts.push(`${r.losses} losing ${r.lossUnit || r.unit}${r.losses === 1 ? '' : 's'}`);
  if (r.avg != null) parts.push(`average ${sg(r.avg)}`);
  if (r.worst != null) parts.push(`worst ${r.unit} ${sg(r.worst)}`);
  return `Record so far: ${parts.join(' · ')}. Includes every loss.`;
}

export function honestyHtml({ note, record, method, how = 'How this list is made' }) {
  return `<aside class="card aihonest" role="note" aria-label="About these AI picks">
    <p class="aih-note"><b>${esc(note)}</b></p>
    <p class="aih-rec" data-no-tr>${esc(recordLine(record))}</p>
    <details class="aih-how"><summary>${esc(how)}</summary><p class="small-print">${esc(method)}</p></details>
  </aside>`;
}
