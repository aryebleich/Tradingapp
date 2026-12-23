// The longest-hold reminder for leveraged ETFs (LEV-11): the member picks a number of days; when a leveraged fund
// has been held that long, one message goes to the inbox and by push. It never sells anything.
import { all, now } from '../core/db.js';
import { getSetting, setSetting } from '../core/settings.js';
import { pushToUser } from '../messaging/webpush.js';
import { mine } from './levdecay.js';

export const MAX_DAYS = 365;
export const holdDays = async userId => { const d = +(await getSetting(userId, 'levHold', 0)); return d >= 1 && d <= MAX_DAYS ? d : 0; };
export async function saveHold(userId, days) {
  const d = Number(days || 0);
  if (!Number.isInteger(d) || d < 0 || d > MAX_DAYS) throw Object.assign(new Error(`Pick 1 to ${MAX_DAYS} days, or 0 to turn it off`), { status: 400 });
  await setSetting(userId, 'levHold', d); return d;
}
export async function runHoldReminders(t = now()) {
  let n = 0;
  for (const { user_id: id } of await all("SELECT user_id FROM user_settings WHERE k = 'levHold' AND v NOT IN ('0', 'null')")) {
    const max = await holdDays(id); if (!max) continue;
    const held = await mine(id, t), sent = await getSetting(id, 'levHoldSent', {}), key = p => `${p.account}|${p.symbol}|${p.since}`;
    const due = held.filter(p => p.days >= max && !sent[key(p)]);
    // Only what is still held is remembered, so a fund bought again later gets its own reminder.
    const next = Object.fromEntries(held.filter(p => sent[key(p)] || due.includes(p)).map(p => [key(p), 1]));
    if (JSON.stringify(next) !== JSON.stringify(sent)) await setSetting(id, 'levHoldSent', next);
    for (const p of due) {
      await pushToUser(id, { title: `${p.symbol}: held ${p.days} days`, body: `You asked to be told after ${max} day${max === 1 ? '' : 's'}. Leveraged funds reset daily, so a long hold can drift from the index and lose money even when it ends flat. Nothing was sold; the decision is yours.`, url: '/app#/tradetools?tab=decay', kind: 'alerts' }).catch(() => {}); n++;
    }
  }
  return n;
}
