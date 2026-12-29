// Text message when the user has a verified phone and a paid plan, otherwise email.
import { isPaid } from '../trading/fees.js';
import { one } from '../core/db.js';
import { sendSms, sendEmail } from './notify.js';
import { trySpend } from '../billing/credits.js';
export async function notifyUser(userId, msg) {
  // Devices that turned on push notifications get it there too (free, no credits; src/messaging/webpush.js).
  await import('./webpush.js').then(W => W.pushToUser(userId, { body: msg, url: '/app', kind: 'alerts' })).catch(() => {});
  const u = await one('SELECT email, phone, phone_verified, role, plan, plan_status FROM users WHERE id = ?', userId);
  // Text-message alerts are a paid feature; the free plan gets them by email.
  // Each text costs a credit; without credits the alert goes by email instead.
  // An admin whose updates go by Vonage (VON-01) already got this as a text: email it too, not a second text.
  const texted = u?.role === 'admin' && await import('./vonage.js').then(V => V.covers(userId)).catch(() => false);
  if (!texted && u?.phone && u.phone_verified && isPaid(u) && await trySpend({ ...u, id: userId }, 'sms', { memo: 'alert' }).catch(() => false)) await sendSms(u.phone, msg).catch(e => console.warn('sms', e.message));
  else if (u?.email) await sendEmail(u.email, 'Brightolio: ' + msg.slice(0, 60), msg, { kind: 'alerts', userId }).catch(e => console.warn('email', e.message));
}
