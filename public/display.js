// U-09: how the whole app looks: text size, spacing, contrast and motion, next to the theme. The choices are
// attributes on <html>; the design tokens (src/core/design-tokens.js) and theme.css do the rest, so every page
// follows them. Kept on this device; the account remembers the last choice for a new device (prefs/display).
const KEY = 'qp_display';
export const CHOICES = {
  text: [['s', 'Small', 0.92], ['m', 'Normal', 1], ['l', 'Large', 1.125], ['xl', 'Larger', 1.25], ['xxl', 'Largest', 1.4]],
  space: [['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']],
  contrast: [['auto', 'Like my device'], ['normal', 'Normal'], ['high', 'High contrast']],
  motion: [['auto', 'Like my device'], ['reduce', 'Reduced']],
  swR: [['trade', 'Trade'], ['alert', 'Alert'], ['chart', 'Chart'], ['flag', 'Color flag'], ['off', 'Nothing']], // MB-09: a swipe on a watchlist row
  swL: [['trade', 'Trade'], ['alert', 'Alert'], ['chart', 'Chart'], ['flag', 'Color flag'], ['off', 'Nothing']],
  bar: [['trade', 'Watchlist and Charts'], ['home', 'Home first']], // MB-08 (tabbar.js)
};
export const DEFAULTS = { text: 'm', space: 'normal', contrast: 'auto', motion: 'auto', bar: 'trade', swR: 'trade', swL: 'alert' };
// Only known values; anything else falls back to the default.
export const clean = v => Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, CHOICES[k].some(([id]) => id === v?.[k]) ? v[k] : d]));
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const hasOwn = () => !!stored();
let now = clean(stored());
export const get = () => ({ ...now });
export const textScale = () => CHOICES.text.find(([id]) => id === now.text)[2];
// Text drawn on a chart grows too, up to a fifth, so the price scale still fits its column.
export const fontPx = n => Math.round(n * Math.min(1.2, Math.max(1, textScale())) * 2) / 2;
export const calm = () => now.motion === 'reduce' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const highContrast = () => now.contrast === 'high' || (now.contrast === 'auto' && typeof matchMedia === 'function' && matchMedia('(prefers-contrast: more)').matches);

export function apply() {
  if (typeof document === 'undefined') return;
  const d = document.documentElement.dataset;
  const put = (k, v) => { if (v) d[k] = v; else delete d[k]; };
  put('text', now.text !== 'm' && now.text); put('space', now.space !== 'normal' && now.space);
  put('contrast', highContrast() && 'high'); put('motion', calm() && 'reduce'); put('bar', now.bar === 'home' && 'home');
}
export function set(patch, { keep = true } = {}) {
  now = clean({ ...now, ...patch });
  if (keep) try { localStorage.setItem(KEY, JSON.stringify(now)); } catch {}
  apply();
  // Charts are drawn on a canvas: they draw again at the new size.
  if (typeof dispatchEvent === 'function') dispatchEvent(new Event('resize'));
  return get();
}
if (typeof document !== 'undefined') {
  apply();
  for (const q of ['(prefers-reduced-motion: reduce)', '(prefers-contrast: more)']) matchMedia(q).addEventListener?.('change', apply);
}

// The card in Settings → Display and language.
export function displayCard({ esc, onChange = () => {} }) {
  const el = document.createElement('div'); el.className = 'card displaycard'; el.id = 'displayCard';
  const field = (k, label, list, cur) => `<fieldset class="dc-f"><legend>${label}</legend><div class="seg" role="radiogroup" aria-label="${label}">${list.map(([id, name]) => `<button type="button" role="radio" data-f="${k}" data-v="${id}" aria-checked="${id === cur}" tabindex="${id === cur ? 0 : -1}" class="${id === cur ? 'on' : ''}">${esc(name)}</button>`).join('')}</div></fieldset>`;
  const draw = () => {
    el.innerHTML = `<h2>Text size, spacing and contrast</h2>
      ${field('text', 'Text size', CHOICES.text, now.text)}${field('space', 'Spacing', CHOICES.space, now.space)}${field('contrast', 'Contrast', CHOICES.contrast, now.contrast)}${field('motion', 'Motion', CHOICES.motion, now.motion)}${field('bar', 'Bar at the bottom of a phone', CHOICES.bar, now.bar)}
      ${field('swR', 'Swipe a watchlist row to the right', CHOICES.swR, now.swR)}${field('swL', 'Swipe a watchlist row to the left', CHOICES.swL, now.swL)}
      <p class="mu">Changes show at once, on every page. <button type="button" class="small ghost" data-reset>Back to normal</button></p>`;
  };
  const pick = (k, v) => { set({ [k]: v }); onChange(get()); draw(); el.querySelector(`[data-f="${k}"][data-v="${v}"]`)?.focus(); };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (b) return pick(b.dataset.f, b.dataset.v);
    if (e.target.closest('[data-reset]')) { set(DEFAULTS); onChange(get()); draw(); }
  });
  el.addEventListener('keydown', e => {
    const b = e.target.closest('[data-f]'), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!b || !step) return;
    e.preventDefault(); const all = [...b.parentElement.children], next = all[(all.indexOf(b) + step + all.length) % all.length]; pick(next.dataset.f, next.dataset.v);
  });
  draw(); return el;
}
