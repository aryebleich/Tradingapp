// ACCT-02: what an account was opened with, kept in the sign-up's audit record: the Android app, a website browser,
// or a program that is not a browser. Only the kind is kept there, never the full browser name.
export function signupFrom(ua) {
  const s = String(ua || '');
  if (/^BrightolioAndroid\/|\bBrightolioApp\//.test(s)) return 'app';
  if (!/^Mozilla\/5\.0 /.test(s) || /HeadlessChrome|PhantomJS|Electron|Playwright|Puppeteer|Selenium|bot\b|crawler|spider/i.test(s)) return 'script';
  return 'web';
}
export const fromReq = req => ({ from: signupFrom(req.headers?.['user-agent']) });
