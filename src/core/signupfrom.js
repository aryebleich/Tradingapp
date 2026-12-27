// ACCT-02, ACCT-04: where an account was opened and where it is used: the Android app, a website browser, or a program
// that is not a browser. Written on the account itself when it is created (users.signup_from), with the first time it
// was used on the website (web_at) and in the app (app_at). Only the kind is kept, never the full browser name.
import { run, now } from './db.js';

export function signupFrom(ua) {
  const s = String(ua || '');
  if (/^BrightolioAndroid\/|\bBrightolioApp\//.test(s)) return 'app';
  if (!/^Mozilla\/5\.0 /.test(s) || /HeadlessChrome|PhantomJS|Electron|Playwright|Puppeteer|Selenium|bot\b|crawler|spider/i.test(s)) return 'script';
  return 'web';
}
// The app opens some sign-ins in the phone's browser and takes the person back after. That page leaves this short
// cookie (public/app.js), so what happens there counts as the app and not as the website.
const FOR_APP = /(?:^|;\s*)qp_from=app(?:;|$)/;
export function fromReq(req) {
  const from = signupFrom(req.headers?.['user-agent']);
  return { from: from === 'web' && FOR_APP.test(req.headers?.cookie || '') ? 'app' : from };
}
/** Notes the first use on the website or in the app; one write per account and place. Never holds up a page. */
export function noteUse(req, u) {
  if (u.web_at && u.app_at) return;
  const { from } = fromReq(req), col = { web: 'web_at', app: 'app_at' }[from];
  if (col && !u[col]) run(`UPDATE users SET ${col} = ? WHERE id = ? AND ${col} IS NULL`, now(), u.id).catch(e => console.warn('first use', e.message));
}
