// BETA-01: the beta notice members see, and the one switch (Admin → Sections) that removes it everywhere:
// the app, sign-in and sign-up, the homepage and the welcome emails. On until an admin switches it off.
// Kept in the site settings, so every server process and the Android app read the same answer.
import { siteGet, siteSet } from './site.js';

const KEY = 'beta_notice';
export const BETA_TEXT = 'Brightolio is in beta, so some things may change or not work right. Check your orders with your broker, and tell us about any problem.';
export const betaOn = () => siteGet(KEY, true) !== false;
/** What members' screens show, or null when the notice is off. */
export const betaNotice = () => (betaOn() ? { label: 'Beta', text: BETA_TEXT } : null);
/** The line added to welcome emails (empty when off). */
export const betaLine = () => (betaOn() ? `\n\n${BETA_TEXT}` : '');
export const setBeta = on => siteSet(KEY, !!on);
export const betaView = () => ({
  title: 'Beta notice', on: betaOn(), name: 'Show that Brightolio is in beta', text: BETA_TEXT,
  about: 'One switch for every beta notice: the message in the app, sign-in and sign-up, the tag next to the logo, the homepage and the welcome emails. Switch it off and all of them go at once; screens that are already open follow within a few minutes.',
});
