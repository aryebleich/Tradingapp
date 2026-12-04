// The Brightolio design system: the one set of colours, type sizes, spacing, radii, shadows, widths and
// icon sizes (UX-02, DESIGN_SYSTEM.md). scripts/tokens.mjs writes them into public/theme.css (the app)
// and public/site.css (the public pages) between the "tokens:start" and "tokens:end" markers;
// test/design-tokens.test.js fails when a copy is out of date, when another stylesheet defines a
// colour token again, or when a text colour misses WCAG AA. Edit values here only, then run
// `npm run tokens`. Before this file the same tokens lived in four places (styles.css, theme.css,
// site.css and layout.css), with later files silently overriding earlier ones.

// Colours. One brand for the app and the public pages: a calm blue-to-teal accent (it was the public
// pages' "professional palette"; the app used indigo and violet, and layout.css overrode the public
// pages back to indigo, so the two ends of the site looked like two products). Light mode keeps the
// D-9 contrast shades for gain, loss and warning.
export const COLORS = {
  light: {
    bg: '#f4f6fb', bg2: '#eceff7', card: '#ffffff', tx: '#0b1220', mu: '#5d6a85', bd: '#e2e7f0', input: '#ffffff',
    ac: '#1d4ed8', ac2: '#0e7490', gr: '#0d7b3d', rd: '#c03c40', warn: '#a25900',
    'gr-fill': '#15803d', 'rd-fill': '#d93036', 'ac-fill': '#2563eb',
    // Text on a 12-18% tint of its own colour (pills, risk badges) needs one step darker.
    'gr-ink': '#0b6d36', 'rd-ink': '#a83438', 'warn-ink': '#8e4e00', 'ac-ink': '#1e40af', 'cap-on-dark': '#9aa4bd',
    ink: '#061223', ink2: '#0b2140',
    // Paper (practice money) and live (real money): the two account modes, labelled everywhere.
    paper: '#6d3fd1', live: '#b42318',
  },
  dark: {
    bg: '#070a12', bg2: '#0d1220', card: '#0f1524', tx: '#e8ecf6', mu: '#8a96b0', bd: '#1c2436', input: '#0a0f1c',
    ac: '#60a5fa', ac2: '#22d3ee', gr: '#22c55e', rd: '#f05252', warn: '#f5b041',
    'gr-fill': '#15803d', 'rd-fill': '#d93036', 'ac-fill': '#2563eb',
    'gr-ink': '#22c55e', 'rd-ink': '#ff7a7a', 'warn-ink': '#f5b041', 'ac-ink': '#93c5fd', 'cap-on-dark': '#9aa4bd',
    ink: '#061223', ink2: '#0b2140',
    paper: '#b69cff', live: '#ff7b72',
  },
};
// The public pages sit on white, with their own band colour; everything else is shared.
// Public pages: white with soft slate bands in light mode, deep navy in dark mode.
export const SITE = { light: { bg: '#ffffff', bg2: '#f4f7fb', bd: '#e2e8f0', mu: '#5b6b82' }, dark: { bg: '#050b16', bg2: '#0a1424', card: '#0d1a2e', bd: '#1a2a42', mu: '#8fa1bb' } };

// Type sizes (px). --t-2xl is the page h1; 12px is the smallest any disclosure may be (tests enforce it).
export const TYPE = { xs: 12, sm: 13.5, md: 15, lg: 18, xl: 22, '2xl': 28, '3xl': 36, display: 'clamp(34px, 5.2vw, 56px)' };
export const LEADING = { tight: 1.15, snug: 1.35, body: 1.55 };
// Spacing: a 4 px base, --s1 to --s8.
export const SPACE = [4, 8, 12, 16, 24, 32, 48, 64];
// Radii. --r and --r-sm keep their names; hundreds of rules use them.
export const RADII = { 'r-xs': '6px', 'r-sm': '11px', r: '16px', 'r-lg': '22px', 'r-pill': '999px' };
// Shadows: three levels.
export const SHADOWS = {
  light: { 'shadow-sm': '0 1px 2px rgba(16, 24, 40, .05)', shadow: '0 1px 2px rgba(16, 24, 40, .04), 0 4px 16px rgba(16, 24, 40, .06)', 'shadow-lg': '0 12px 40px rgba(16, 24, 40, .14)' },
  dark: { 'shadow-sm': '0 1px 2px rgba(0, 0, 0, .4)', shadow: '0 1px 2px rgba(0, 0, 0, .3), 0 6px 24px rgba(0, 0, 0, .25)', 'shadow-lg': '0 16px 48px rgba(0, 0, 0, .5)' },
};
export const SITE_SHADOW = { light: '0 1px 2px rgba(16, 24, 40, .04), 0 8px 24px rgba(16, 24, 40, .07)', dark: '0 8px 30px rgba(0, 0, 0, .35)' };
// Widths: the page and a comfortable reading line.
export const WIDTHS = { 'w-page': '1280px', 'w-read': '760px', 'w-site': '1180px' };
// Icons: inline line icons on a 24-unit grid, stroke 2, round caps and joins, currentColor, aria-hidden.
export const ICONS = { 'ic-sm': '16px', 'ic-md': '20px', 'ic-lg': '24px', 'ic-tile': '40px' };
// The smallest tap target on phones (WCAG 2.5.5).
export const TAP = '44px';
// Shared, theme-independent values. The button gradient is the same in both themes, so white text on
// it stays above 4.5:1; the focus ring is an outline, so it also shows in forced-colours mode.
export const FIXED = {
  grad: 'linear-gradient(135deg, #1d4ed8 0%, #0e7490 100%)',
  focus: '2px solid var(--ac)',
  acs: 'color-mix(in srgb, var(--ac) 12%, transparent)',
};

// Text colours that must reach WCAG AA (4.5:1) on their surfaces, in both themes.
export const CONTRAST = [
  ['tx', 'bg'], ['tx', 'card'], ['mu', 'bg'], ['mu', 'card'], ['mu', 'bg2'], ['ac', 'card'], ['ac', 'bg'],
  ['gr', 'card'], ['rd', 'card'], ['warn', 'card'], ['warn', 'bg'], ['paper', 'card'], ['live', 'card'],
];
// The colour tokens no other stylesheet may define again (the test checks styles.css and layout.css).
export const COLOR_NAMES = Object.keys(COLORS.light);

const vars = o => Object.entries(o).map(([k, v]) => `--${k}: ${v};`).join(' ');
const px = (o, prefix) => Object.fromEntries(Object.entries(o).map(([k, v]) => [prefix + k, typeof v === 'number' ? v + 'px' : v]));
// The CSS block for one stylesheet ('app' or 'site').
export function tokensCss(kind = 'app') {
  const site = kind === 'site';
  const light = { ...COLORS.light, ...(site ? SITE.light : {}) }, dark = { ...COLORS.dark, ...(site ? SITE.dark : {}) };
  const sl = { ...SHADOWS.light, ...(site ? { shadow: SITE_SHADOW.light } : {}) }, sd = { ...SHADOWS.dark, ...(site ? { shadow: SITE_SHADOW.dark } : {}) };
  const shared = [
    vars(Object.fromEntries(SPACE.map((v, i) => [`s${i + 1}`, v + 'px']))),
    vars(px(TYPE, 't-')), vars(px(LEADING, 'lh-')), vars(RADII), vars(WIDTHS), vars(ICONS) + ` --tap: ${TAP};`, vars(FIXED),
  ].join('\n  ');
  return [
    '/* tokens:start: generated by scripts/tokens.mjs from src/core/design-tokens.js (DESIGN_SYSTEM.md). Edit there, then run npm run tokens. */',
    `:root {\n  ${shared}\n  ${vars(light)}\n  ${vars(sl)}\n  color-scheme: light;\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) { ${vars(dark)} ${vars(sd)} color-scheme: dark; }\n}`,
    `:root[data-theme="dark"] { ${vars(dark)} ${vars(sd)} color-scheme: dark; }`,
    '/* tokens:end */',
  ].join('\n');
}
// WCAG contrast between two #rrggbb colours.
export function contrast(a, b) {
  const lum = h => { const c = h.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
