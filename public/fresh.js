// How fresh a price is, said the same way on every page (DATA-01; registry SEC-16 and T-01). Every price
// that isn't real time carries "Delayed" or "End of day" and its source, so nobody trades on a stale number
// thinking it is live. The levels match src/market/datasources.js FRESH (realtime, realtime-iex, delayed, close),
// plus closed (the market is shut), synthetic (made-up practice data) and unknown.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const FRESH_WORDS = Object.freeze({
  realtime: 'Real-time',
  'realtime-iex': 'Real-time (IEX)',
  delayed: 'Delayed up to 15 min',
  close: 'End of day',
  closed: 'Market closed: last price',
  synthetic: 'Simulated prices',
  unknown: 'Delayed: last known price',
});
const WHY = {
  'realtime-iex': 'Real time from the IEX exchange only, a few percent of US volume; other venues may differ.',
  delayed: 'Up to about 15 minutes behind the market.',
  close: 'The last daily close, not a live price.',
  closed: 'The market is closed; this is the last price traded.',
  synthetic: 'Made-up practice data: no market-data source is set up.',
  unknown: 'How fresh this price is is not known, so treat it as delayed.',
};

// f: a level ('close'), or the server's { level, label }; source: the data provider's name.
export function freshLevel(f) {
  const level = typeof f === 'string' ? f : f?.level;
  return Object.hasOwn(FRESH_WORDS, level) ? level : 'unknown';
}
export function freshText(f, source = '') {
  return FRESH_WORDS[freshLevel(f)] + (source ? ' · ' + source : '');
}
export function freshBadge(f, source = '') {
  const level = freshLevel(f);
  return `<span class="fresh ${level}" data-fresh title="${esc(WHY[level] || FRESH_WORDS[level])}">${esc(freshText(level, source))}</span>`;
}
