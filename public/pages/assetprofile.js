// The asset and company profile drawer (ASSET-01, docs/ASSET_PROFILES_FEATURE.md). Opens from the "About" button next to
// any ticker (the logo, app.js attachLogos): a slide-over on desktop, a bottom sheet on phones. Header (ticker, name,
// asset type, sector), a risk banner on leveraged funds, the overview, key products or holdings, and the member's own
// position with a concentration warning above 15% of the account. Esc or the backdrop closes it; focus returns to the
// button that opened it. Information, not advice.
import { addButton } from '../quickadd.js';
const CONCENTRATION = 15;
let open = null;

export function positionContext(symbol, positions = [], total = 0) {
  const s = String(symbol).toUpperCase(), p = positions.find(x => String(x.symbol).toUpperCase() === s);
  if (!p) return null;
  const value = Math.abs(+p.value || +p.marketValue || 0), weight = total > 0 ? value / total * 100 : null;
  return { value, qty: +p.qty || 0, weight, concentrated: weight != null && weight > CONCENTRATION };
}

const typeClass = t => ({ 'Leveraged ETF': 'warn', 'Fixed Income ETF': 'fi', Equity: 'eq' }[t] || 'etf');

export async function openAssetProfile(H, symbol, opener = document.activeElement) {
  close();
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return;
  const back = document.createElement('div'); back.className = 'apback';
  const d = document.createElement('aside'); d.className = 'apdrawer'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'apTitle'); d.tabIndex = -1;
  d.innerHTML = `<div class="ap-top"><span class="ap-tk" data-no-tr>${H.esc(sym)}</span><button type="button" class="ghost small ap-x" aria-label="Close">✕</button></div>
    <h2 id="apTitle" class="ap-name"><span class="skel-line"></span></h2><div class="ap-body"><div class="skel"><div></div><div></div><div class="w60"></div></div></div>`;
  document.body.append(back, d);
  requestAnimationFrame(() => { back.classList.add('on'); d.classList.add('on'); });
  const prevFocus = opener;
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { // keep focus inside the drawer
      const f = [...d.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]')]; if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  open = { back, d, onKey, prevFocus };
  back.onclick = close; d.querySelector('.ap-x').onclick = close;
  d.focus();

  const [r, acct] = await Promise.all([
    H.api('/asset-profile/' + encodeURIComponent(sym)).catch(e => ({ error: e.message })),
    H.api('/account?light=1&account=' + encodeURIComponent(H.state?.account || 'paper')).catch(() => null),
  ]);
  if (!d.isConnected) return;
  const p = r.profile, name = p?.name || r.fallback?.name || sym;
  d.querySelector('.ap-name').textContent = name;
  const pos = acct ? positionContext(sym, acct.positions || [], +acct.equity || 0) : null;
  const posHtml = pos ? `<section class="ap-sec"><h3>Your position</h3><div class="stats ap-stats"><div class="stat"><span>Value</span><b>${H.money(pos.value)}</b></div><div class="stat"><span>Share of the account</span><b>${pos.weight == null ? '-' : pos.weight.toFixed(1) + '%'}</b></div><div class="stat"><span>Shares</span><b>${Number.isInteger(pos.qty) ? pos.qty.toLocaleString('en-US') : H.num(pos.qty, 4)}</b></div></div>
    ${pos.concentrated ? `<p class="banner warn" role="note"><b>Concentrated.</b> This holding is ${pos.weight.toFixed(1)}% of the account, more than ${CONCENTRATION}%. A single position this size moves the whole account; consider whether that is what you want.</p>` : ''}</section>` : '';
  const body = d.querySelector('.ap-body');
  if (r.error) { body.innerHTML = `<p class="err">${H.esc(r.error)}</p>`; return; }
  if (!p) {
    body.innerHTML = `${r.risk ? `<div class="banner warn ap-risk" role="note"><b>High risk.</b> ${H.esc(r.risk)}</div>` : ''}<section class="ap-sec"><p>Profile coming soon. ${r.fallback?.name ? `This is <b>${H.esc(r.fallback.name)}</b>.` : ''}</p>
      <p class="mu small-print">The full stock page has its price history, figures from filings where there are any, and news.</p></section>${posHtml}
      <div class="ap-actions"><a class="btn-link" href="#/analyze?symbol=${encodeURIComponent(sym)}">Full stock page →</a><a class="btn-link" href="#/trade?symbol=${encodeURIComponent(sym)}">Trade</a></div>`;
  } else {
    body.innerHTML = `<div class="ap-pills"><span class="pill ap-type ${typeClass(p.assetType)}">${H.esc(p.assetType)}</span><span class="pill">${H.esc(p.sector)}</span></div>
      ${p.riskBadge ? `<div class="banner warn ap-risk" role="note"><b>${H.esc(p.riskBadge)}.</b> ${H.esc(r.risk || '')}</div>` : ''}
      <section class="ap-sec"><h3>${p.assetType === 'Equity' ? 'What the company does' : 'What the fund holds'}</h3><p class="ap-ov">${H.esc(p.overview)}</p>
        <p class="mu small-print">${p.assetType === 'Equity' ? 'Headquarters' : 'Issuer'}: ${H.esc(p.headquarters)}</p></section>
      <section class="ap-sec"><h3>${p.assetType === 'Equity' ? 'Core revenue drivers' : 'Main holdings'}</h3><ul class="ap-tags">${p.keyProductsOrHoldings.map(x => `<li>${H.esc(x)}</li>`).join('')}</ul></section>
      ${posHtml}
      ${p.needsReview ? '<p class="mu small-print">This profile is still being checked against the issuer\'s own pages.</p>' : ''}
      <div class="ap-actions"><a class="btn-link" href="#/analyze?symbol=${encodeURIComponent(sym)}">Full stock page →</a><a class="btn-link" href="#/trade?symbol=${encodeURIComponent(sym)}">Trade</a></div>
      <p class="mu small-print ap-note">A plain summary written by Brightolio (checked ${H.esc(r.reviewed || '')}). Information, not advice.</p>`;
  }
  d.querySelectorAll('.ap-actions').forEach(x => { x.insertAdjacentHTML('beforeend', addButton(H.esc, sym)); x.lastElementChild.addEventListener('click', () => close(), { capture: true }); }); // A-08
  d.querySelectorAll('.ap-actions a').forEach(a => (a.onclick = () => close()));
}

export function close() {
  if (!open) return;
  const { back, d, onKey, prevFocus } = open; open = null;
  document.removeEventListener('keydown', onKey);
  back.remove(); d.remove();
  if (prevFocus?.isConnected) prevFocus.focus();
}
