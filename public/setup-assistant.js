// The setup assistant in the AI chat (ONB-01). A new member who opens the assistant, or anyone who asks
// "help me set up" / "how do I get started", gets a checklist card inside the chat: the language (chosen
// right there), what brings them here, a first practice purchase, two-factor login and text alerts. Each
// step links to the screen that does it, and is ticked from what the account and the guided setup already
// know. It is worked out in the browser: no AI key, credit or message to the server is needed.
export const SETUP_ASK = /\b(set (?:me )?up (?:my )?(?:account|profile)|setup (?:my )?account|account setup|help me (?:set ?up|start|get started)|get(?:ting)? started|onboard(?:ing)?|where (?:do|should) i (?:start|begin)|how do i (?:start|begin)|new here|first steps)\b/i;

// me: the signed-in user (H.me()); start: the guided setup's saved answers (pages/start.js startState);
// langSaved: whether the member has picked a language (not just the browser default).
export function setupSteps({ me = null, start = {}, langSaved = false } = {}) {
  return [
    { key: 'lang', label: 'Choose your language', done: !!langSaved, picker: true },
    { key: 'goal', label: 'Tell us what brings you here', done: !!start.goal, href: '#/start?step=1' },
    { key: 'buy', label: 'Make a first practice purchase (not real money)', done: !!start.bought, href: '#/start?step=3' },
    { key: '2fa', label: 'Turn on two-factor login', done: !!me?.totpEnabled, href: '#/settings' },
    { key: 'phone', label: 'Add your phone for text alerts (optional)', done: !!me?.phoneVerified, href: '#/settings' },
  ];
}
export function setupCardHtml(steps, { esc, langs, current }) {
  const left = steps.filter(s => !s.done).length;
  const picker = `<select class="setup-lang" aria-label="Language" data-no-tr>${Object.entries(langs).map(([k, v]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`;
  return `<div class="setup-card"><b>${left ? `Let's set up your account: ${left} step${left === 1 ? '' : 's'} left` : 'Your account is set up 🎉'}</b>
    <ol class="plain setup-steps">${steps.map(s => `<li data-step="${s.key}" class="${s.done ? 'done' : ''}"><span aria-hidden="true">${s.done ? '✓' : '○'}</span> ${s.picker ? `${esc(s.label)}: ${picker}` : s.done ? esc(s.label) : `<a href="${s.href}">${esc(s.label)}</a>`}</li>`).join('')}</ol>
    <span class="mu small-print">Everything here uses practice money until you connect a real account. Ask me anything along the way.</span></div>`;
}
