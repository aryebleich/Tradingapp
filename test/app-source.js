// The app's own source as one text, for tests that check what app.js says: app.js and the page files that
// were moved out of it to keep the first download small (APP-01). Add a file here when more is moved.
import fs from 'node:fs';
export const MOVED_FROM_APP = ['taxes', 'labs', 'schedule', 'billing', 'settings', 'admin-main'].map(f => `public/pages/${f}.js`);
const root = new URL('../', import.meta.url);
export const appSource = () => ['public/app.js', ...MOVED_FROM_APP].map(f => fs.readFileSync(new URL(f, root), 'utf8')).join('\n');
