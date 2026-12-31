// A Google Cloud service account's key file (OWN-23): reading it and signing in with it. Nothing of it is put in an answer or a log.
import crypto from 'node:crypto';

export const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token', PLAY_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

/** The account in a key file, or null when it is not one. */
export function serviceAccount(raw) {
  try {
    const k = JSON.parse(raw), key = crypto.createPrivateKey(k.private_key);
    return k.type === 'service_account' && /^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/.test(k.client_email) && key.asymmetricKeyType === 'rsa' ? { email: k.client_email, key } : null;
  } catch { return null; }
}
/** The form Google's token address takes for this account and scope. */
export function signInBody(a, scope, t = Date.now()) {
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), s = Math.floor(t / 1000);
  const head = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iss: a.email, scope, aud: GOOGLE_TOKEN, iat: s, exp: s + 3600 })}`;
  const assertion = `${head}.${crypto.sign('RSA-SHA256', Buffer.from(head), a.key).toString('base64url')}`;
  return new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString();
}
