// Event alerts (queue row ALERT-01, registry AL-05, N-13, AL-02): a member watches a symbol for
//   - news: a new headline about it (from the market-data news feed), once per headline;
//   - volume: a volume spike, today's volume so far at least `factor` times the 20-day average for the
//     same share of the session (so 11 AM is compared with an average 11 AM), once per day;
//   - insider (AL-07): a new open-market buy or sale on Form 4 (insider_tx, src/market/insiders.js);
//   - congress (I-03): a new trade in a House or Senate Periodic Transaction Report (congress_tx, src/market/congress.js).
// The insider and congress kinds read the app's own tables, so they work without a market-data source.
// Alerts go through the member's usual channels (src/messaging/notify-user.js: push on devices that turned it on,
// text on paid plans with a verified phone, otherwise email). One tap turns an alert off (active = 0),
// and nothing is sent for an alert that is off. Information, not advice.
import { all, run, one, now } from '../core/db.js';
import { LEV_ETFS } from '../../public/levorb-core.js';

// Leveraged and inverse funds always carry their risk note (LEV-06).
const LEVERAGED = new Set(LEV_ETFS.map(x => x.s));
export const LEV_NOTE = ' Leveraged fund: it resets daily and can lose value fast over several days; high risk, never a safe holding.';

export const KINDS = { news: 'News and company filings about it', keyword: 'A word or name in the news', volume: 'Volume spike', insider: 'Insider buy or sale (Form 4)', congress: 'Trade by a member of Congress' };
const MAX_PER_USER = 25;
const ok = s => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s);

export async function addAlert(userId, { symbol, kind, factor = 3 } = {}) {
  // A word alert keeps the word where the others keep the symbol.
  symbol = kind === 'keyword' ? String(symbol || '').trim().toLowerCase().replace(/\s+/g, ' ') : String(symbol || '').trim().toUpperCase();
  if (kind === 'keyword' ? !/^[\p{L}\p{N}][\p{L}\p{N} &.'\-]{2,39}$/u.test(symbol) : !ok(symbol)) throw Object.assign(new Error(kind === 'keyword' ? 'Enter a word or name of 3 to 40 letters' : 'Check the symbol'), { status: 400 });
  if (!Object.hasOwn(KINDS, kind)) throw Object.assign(new Error('Pick what to be alerted on'), { status: 400 });
  const f = Math.min(10, Math.max(1.5, +factor || 3));
  if ((await one('SELECT COUNT(*) n FROM event_alerts WHERE user_id = ? AND active = 1', userId)).n >= MAX_PER_USER) throw Object.assign(new Error(`Up to ${MAX_PER_USER} event alerts at a time.`), { status: 400 });
  await run(`INSERT INTO event_alerts (user_id, symbol, kind, factor, active, created_at) VALUES (?,?,?,?,1,?)
    ON CONFLICT(user_id, symbol, kind) DO UPDATE SET active = 1, factor = excluded.factor`, userId, symbol, kind, kind === 'volume' ? f : null, now());
  return listAlerts(userId);
}
export const listAlerts = userId => all('SELECT id, symbol, kind, factor, active, last_sent_at FROM event_alerts WHERE user_id = ? ORDER BY active DESC, symbol', userId);
export const setActive = (userId, id, on) => run('UPDATE event_alerts SET active = ? WHERE id = ? AND user_id = ?', on ? 1 : 0, +id, userId);

// Share of a regular session (9:30 to 16:00 New York) that has passed at t, from 0 to 1.
export function sessionShare(t = Date.now()) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t));
  const m = (+p.find(x => x.type === 'hour').value % 24) * 60 + +p.find(x => x.type === 'minute').value;
  return Math.min(1, Math.max(0, (m - 570) / 390));
}
// A spike: today's volume so far against the 20-day average scaled to the same share of the day.
export function isSpike(todayVolume, avgDailyVolume, share, factor) {
  if (!(todayVolume > 0 && avgDailyVolume > 0 && share >= 0.05)) return null; // the first 20 minutes are too noisy
  const expected = avgDailyVolume * share, ratio = todayVolume / expected;
  return ratio >= factor ? +ratio.toFixed(1) : null;
}

// The job (every 10 minutes). D: the market-data module; send(userId, text): the notifier. Returns the count sent.
export async function runEventAlerts(t = Date.now(), { D, send } = {}) {
  send ||= async (userId, msg) => (await import('../messaging/notify-user.js')).notifyUser(userId, msg);
  const rows = await all('SELECT * FROM event_alerts WHERE active = 1');
  if (!rows.length) return 0;
  let sent = await filingAlerts(rows, t, send) + await feedAlerts(rows, t, send);
  D ||= await import('../alpaca/data.js');
  if (D.dataEnabled && !D.dataEnabled()) return sent;
  // News: one request for every watched symbol; a headline is sent once per alert (last_key keeps the newest id).
  const newsRows = rows.filter(r => r.kind === 'news');
  if (newsRows.length) {
    const items = await D.news({ symbols: [...new Set(newsRows.map(r => r.symbol))].join(','), limit: 50 }).catch(() => []);
    for (const r of newsRows) {
      const fresh = items.filter(n => (n.symbols || []).includes(r.symbol) && String(n.id) > String(r.last_key || '') && Date.parse(n.created_at || 0) >= r.created_at).sort((a, b) => String(a.id).localeCompare(String(b.id)));
      if (!fresh.length) continue;
      const last = fresh[fresh.length - 1];
      if (!(await run('UPDATE event_alerts SET last_key = ?, last_sent_at = ? WHERE id = ? AND active = 1 AND COALESCE(last_key, \'\') = ?', String(last.id), t, r.id, r.last_key || '')).changes) continue;
      await send(r.user_id, `${r.symbol} news: ${String(last.headline || '').slice(0, 140)}${fresh.length > 1 ? ` (+${fresh.length - 1} more)` : ''}. Information, not advice. Turn this alert off in Alerts.`).catch(() => {});
      sent++;
    }
  }
  // Volume: only during the session, once per symbol and day.
  const volRows = rows.filter(r => r.kind === 'volume'), share = sessionShare(t), day = new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  if (volRows.length && share > 0 && share < 1) {
    const syms = [...new Set(volRows.map(r => r.symbol))];
    const [snaps, hist] = await Promise.all([D.snapshots(syms).catch(() => ({})), D.bars(syms, { timeframe: '1Day', start: new Date(t - 40 * 864e5).toISOString().slice(0, 10), limit: 1000 }).catch(() => ({}))]);
    for (const r of volRows) {
      if (r.last_key === day) continue;
      const past = (hist[r.symbol] || []).filter(b => String(b.t).slice(0, 10) < day).slice(-20);
      const avg = past.length >= 10 ? past.reduce((a, b) => a + (+b.v || 0), 0) / past.length : 0;
      const ratio = isSpike(+snaps[r.symbol]?.dailyBar?.v || 0, avg, share, r.factor || 3);
      if (!ratio) continue;
      if (!(await run('UPDATE event_alerts SET last_key = ?, last_sent_at = ? WHERE id = ? AND active = 1 AND COALESCE(last_key, \'\') != ?', day, t, r.id, day)).changes) continue;
      await send(r.user_id, `${r.symbol} volume spike: about ${ratio}x its usual volume for this time of day. Volume alone says nothing about direction.${LEVERAGED.has(r.symbol) ? LEV_NOTE : ''} Information, not advice.`).catch(() => {});
      sent++;
    }
  }
  return sent;
}

// The news feed (PRO-10): company filings about a watched symbol, and a watched word in a filing's or an agency's title or in a
// headline. Everything first seen since the alert's last message (or since it was made), one message per alert and run.
export async function feedAlerts(rows, t, send, { headlines } = {}) {
  const mine = rows.filter(r => r.kind === 'news' || r.kind === 'keyword'); if (!mine.length) return 0; const N = await import('./newsfeed.js'), from = r => Math.max(+r.last_sent_at || 0, r.created_at || 0), since = Math.max(t - 864e5, Math.min(...mine.map(from)));
  const items = await N.seenSince(since, t).catch(() => []), heads = mine.some(r => r.kind === 'keyword') ? (await (headlines || N.headlines)(null, 50).catch(() => ({ items: [] }))).items.map(x => ({ ...x, seen: x.at })) : []; let sent = 0;
  for (const r of mine) {
    const word = r.kind === 'keyword' ? new RegExp(`(^|[^\\p{L}\\p{N}])${r.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu') : null;
    const hits = (word ? [...items, ...heads].filter(x => word.test(x.title)) : items.filter(x => x.symbols.includes(r.symbol))).filter(x => x.seen > from(r)).sort((a, b) => b.at - a.at); if (!hits.length) continue;
    if (!(await run('UPDATE event_alerts SET last_sent_at = ? WHERE id = ? AND active = 1 AND COALESCE(last_sent_at, 0) = ?', t, r.id, +r.last_sent_at || 0)).changes) continue; r.last_sent_at = t;
    await send(r.user_id, `${word ? `"${r.symbol}" in the news` : `${r.symbol} filing`}: ${hits[0].title.slice(0, 140)}${hits.length > 1 ? ` (+${hits.length - 1} more)` : ''}. ${hits[0].source}. Information, not advice. Turn this alert off in Alerts.`).catch(() => {}); sent++;
  }
  return sent;
}

// Insider and congressional filings: rows stored since the alert's last one (by the time they were
// read, `at`), never older than the alert itself. One message per alert and run, with a count.
const fmtUsd = v => '$' + Math.round(v).toLocaleString('en-US');
export async function filingAlerts(rows, t, send) {
  let sent = 0;
  for (const r of rows.filter(x => x.kind === 'insider' || x.kind === 'congress')) {
    const since = Math.max(+r.last_key || 0, r.created_at || 0);
    const fresh = r.kind === 'insider'
      ? await all("SELECT insider, role, code, shares, price, value, trade_date, at FROM insider_tx WHERE symbol = ? AND code IN ('P', 'S') AND at > ? ORDER BY at, accession, line LIMIT 20", r.symbol, since)
      : await all('SELECT member, tx, amount_text, trade_date, filed, at FROM congress_tx WHERE symbol = ? AND at > ? ORDER BY at, doc_id, line LIMIT 20', r.symbol, since);
    if (!fresh.length) continue;
    const top = Math.max(...fresh.map(x => x.at));
    if (!(await run('UPDATE event_alerts SET last_key = ?, last_sent_at = ? WHERE id = ? AND active = 1 AND COALESCE(last_key, \'\') = ?', String(top), t, r.id, r.last_key || '')).changes) continue;
    const f = fresh[0], more = fresh.length > 1 ? ` (+${fresh.length - 1} more)` : '';
    const text = r.kind === 'insider'
      ? `${r.symbol} insider ${f.code === 'P' ? 'buy' : 'sale'}: ${String(f.insider || 'an insider').slice(0, 60)}${f.role ? ` (${String(f.role).slice(0, 40)})` : ''}, ${f.value ? fmtUsd(f.value) : `${f.shares} shares`} on ${f.trade_date || 'a recent day'}${more}. Insiders file up to two business days late. Information, not advice. Turn this alert off in Alerts.`
      : `${r.symbol} congressional trade: ${String(f.member || 'a member').slice(0, 60)} reported a ${({ P: 'purchase', S: 'sale', 'S (partial)': 'partial sale', E: 'exchange' })[f.tx] || 'trade'} of ${f.amount_text || 'an undisclosed amount'} on ${f.trade_date || 'a recent day'} (filed ${f.filed || 'recently'})${more}. Members report up to 45 days late. Information, not advice. Turn this alert off in Alerts.`;
    await send(r.user_id, text).catch(() => {});
    sent++;
  }
  return sent;
}
