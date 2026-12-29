// PAY-05: the payment form on the page behind the UPGRADE text link (src/messaging/paytexts.js).
import { mountForm } from './payform.js';
const box = document.getElementById('pay'), say = t => { const p = document.createElement('p'); p.setAttribute('role', 'status'); p.textContent = t; box.replaceChildren(p); };
const inner = document.createElement('div'); box.append(inner);
mountForm(inner, { id: box.dataset.id, secret: box.dataset.secret, key: box.dataset.key }, () => say('Thank you. Your plan turns on in a minute. You can close this page.'))
  .then(() => box.querySelector('p')?.remove())
  .catch(() => say('The payment form did not open. Nothing was charged. Text UPGRADE for a new link, or open Plans & billing.'));
