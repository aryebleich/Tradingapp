// ALP-SIGNUP: customers open their brokerage account on Alpaca's own site, then link it to Brightolio
// with Alpaca Connect (OAuth). Brightolio never collects account-opening details on this path, so no
// broker-dealer or adviser license is needed for it (Alpaca runs the application and approves it).
//   web   the "Open a brokerage account" page shows the two steps (on by default)
//   connect  members see Connect with Alpaca (off by default: Alpaca refuses sign-ins with "unknown client"
//         until it approves and publishes Brightolio's app; admins always see it, to test)
//   assistant  the step-by-step account-opening assistant (src/alpaca/assistant.js; off by default)
//   assistFill  Brightolio Assist may type into Alpaca's pages in the Android app (ASSIST-01; off by default)
//   assistText  Assist may text members who ticked it: payday reminders, one text if they stop partway (off by default)
//   text  texting OPEN or APPLY to Brightolio's number answers with the same two links (off by default;
//         needs a texting line: Twilio, or Telnyx with its keys and 10DLC registration)
// Switches: Admin → Brokerage accounts → "How accounts are opened".
import { siteGet, siteSet } from '../admin/site.js';
import { oauthEnabled, oauthEnv, oauthClientId, connectRedirectUri } from './connections.js';
import { one } from '../core/db.js';

export const ALPACA_SIGNUP_URL = 'https://app.alpaca.markets/signup';
export const DEFAULTS = { web: true, text: false, connect: false, assistant: false, assistFill: false, assistText: false };
export const settings = () => ({ ...DEFAULTS, ...(siteGet('alpacaSignup', {}) || {}) });
export async function saveSettings(b = {}) {
  const out = { ...settings() };
  for (const k of Object.keys(DEFAULTS)) if (k in b) out[k] = !!b[k];
  await siteSet('alpacaSignup', out);
  return out;
}
const base = () => (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
export const connectUrl = () => base() + '/app#/open-account';

// Texts that ask to open an account: OPEN, OPEN ACCOUNT, APPLY, NEW ACCOUNT, SIGN UP ALPACA.
export const asksToOpen = text => /^(open( an?)?( brokerage| alpaca)?( account)?|apply|new account|sign ?up alpaca|alpaca)$/i.test(String(text || '').trim().replace(/[.!?]+$/, ''));
export const textOn = () => settings().text;

export function textReply({ member = false } = {}) {
  // With the assistant on, one link is enough: it starts the guided steps, or picks up where the member stopped.
  if (settings().assistant) return `Open your brokerage account with Alpaca, Brightolio's broker partner. Our assistant walks you through every step: ${connectUrl()}?src=text${member ? '' : ' (create your Brightolio login first, it starts right after)'}\nAlpaca Securities LLC, member FINRA/SIPC, holds the account and approves it. Never text your Social Security number or a password. Reply STOP to opt out.`;
  const link = oauthEnabled() && settings().connect
    ? `2) When Alpaca approves it, link it to Brightolio: ${connectUrl()} (${member ? 'sign in, then' : 'create your Brightolio login, then'} tap Connect with Alpaca).`
    : '2) Linking it to Brightolio opens soon; we will text you when it does.';
  return `Open your brokerage account with Alpaca, Brightolio's broker partner:\n1) Apply on Alpaca's site: ${ALPACA_SIGNUP_URL}\n${link}\nAlpaca Securities LLC, member FINRA/SIPC, holds the account and approves it. Brightolio never asks for your SSN or ID by text. Reply STOP to opt out.`;
}

// Who may start a Connect sign-in: admins always (to test), members once the owner turns it on.
export const connectOpenFor = user => oauthEnabled() && (user?.role === 'admin' || settings().connect);

// The owner's note on Alpaca Connect, sent only by the admin route (Admin → Brokerage accounts), so it is
// in no page file that members can load.
export function adminNote({ redirectUri, clientId, env, linked, last }) {
  let why = ''; try { why = JSON.parse(last?.detail || '{}').reason || ''; } catch { /* no detail */ }
  return {
    title: 'Alpaca shows "unknown client"? It is the Publish switch',
    lines: [
      'The "Publish app" switch for Brightolio in your Alpaca dashboard (Alpaca Connect) decides whether Alpaca knows the app at all.',
      'Publish off: every sign-in stops at Alpaca with "unknown client", for practice and real money. Alpaca never sends the person back and does not check your client secret, so changing the secret does not help.',
      'Publish on: Alpaca shows its "Authorize Brightolio" page.',
      "Alpaca's approval is separate: Alpaca says it must approve the app before other people can trade real money through it.",
      'When Alpaca approves: 1) turn Publish on at Alpaca. 2) Connect your own account once (Account → Alpaca account). 3) Tick "Members can link" below. If you turn Publish off again, untick it too.',
    ],
    facts: [`Return address to register at Alpaca: ${redirectUri}`, `Client ID in use: ${clientId}`, `Sign-ins are for ${env === 'paper' ? 'practice accounts' : 'real-money accounts'}. Linked now: ${linked}.`,
      ...(last ? [`Last sign-in: ${last.event === 'alpaca_oauth_connected' ? 'connected' : `not finished (${why || 'failed'})`}`] : [])],
  };
}
// The Connect settings and the note, for the two admin pages that show them.
export async function adminSettings() {
  const last = await one("SELECT event, detail, at FROM audit_log WHERE event IN ('alpaca_oauth_connected', 'alpaca_oauth_failed') ORDER BY id DESC LIMIT 1");
  const linked = (await one("SELECT COUNT(*) n FROM credentials WHERE provider = 'alpaca_oauth'")).n;
  return { ...settings(), connectReady: oauthEnabled(), setup: oauthEnabled() ? null : 'Linking works once the Alpaca Connect client secret is in Admin → Keys (ALPACA_OAUTH_CLIENT_SECRET).', last: last ? { at: last.at } : null, note: adminNote({ redirectUri: connectRedirectUri(), clientId: oauthClientId(), env: oauthEnv(), linked, last }) };
}
