// Share cards (GROW-06, src/billing/sharecards.js): the dialog that makes a card, shows it, and copies,
// shares, downloads or stops sharing it. Used on Home (paper results) and the Scanner (a list).
// openShare(H, { kind: 'paper' }) or openShare(H, { kind: 'scan', title, items: [{ symbol, why }], scanned }).

// Draw the SVG into a canvas to download a PNG (most apps don't accept SVG pictures).
async function png(src) {
  const svg = await fetch(src).then(r => r.text());
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas'); c.width = 1200; c.height = 630;
  c.getContext('2d').drawImage(img, 0, 0, 1200, 630);
  return new Promise(done => c.toBlob(done, 'image/png'));
}

export function openShare(H, payload) {
  const esc = H.esc, paper = payload.kind === 'paper';
  const d = document.createElement('dialog'); d.className = 'upgrade sharedlg';
  d.innerHTML = `<div class="top"><h2>${paper ? 'Share your paper results' : 'Share this list'}</h2></div><div class="body">
    <p class="mu small-print">${paper ? 'A picture and a link of your practice (paper) account: the return since it started and your largest holdings as a share of the account. It never shows your name, email or real accounts.' : 'A picture and a link of these symbols and why each matched. No prices.'}
      Every card says it is ${paper ? 'paper trading and that ' : ''}past results don't predict future results.</p>
    ${paper ? '<label class="chk"><input type="checkbox" name="money"> Show dollar amounts (off: percentages only)</label>' : ''}
    <div class="share-out" aria-live="polite"></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="ghost" data-close>Close</button><button type="button" data-make>Create card</button></div><div class="err"></div></div>`;
  document.body.append(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.querySelector('[data-close]').onclick = close;
  d.addEventListener('close', () => d.remove());
  const out = d.querySelector('.share-out'), err = d.querySelector('.err'), make = d.querySelector('[data-make]');
  make.onclick = async () => {
    err.textContent = ''; make.disabled = true;
    try {
      const body = paper ? { kind: 'paper', money: !!d.querySelector('[name=money]')?.checked } : payload;
      const r = await H.api('/share', { body });
      const link = location.origin + r.url;
      make.hidden = true; d.querySelector('[name=money]')?.closest('label')?.setAttribute('hidden', '');
      out.innerHTML = `<img class="share-img" src="${esc(r.image)}" width="1200" height="630" alt="${esc(r.text)}">
        <label>Link<input readonly value="${esc(link)}" data-no-tr></label>
        <div class="row share-acts"><button type="button" data-copy>Copy link</button>${navigator.share ? '<button type="button" class="ghost" data-share>Share…</button>' : ''}<button type="button" class="ghost" data-png>Download picture</button><button type="button" class="ghost" data-stop>Stop sharing</button></div>`;
      const ok = (b, t) => { const old = b.textContent; b.textContent = t; setTimeout(() => (b.textContent = old), 1600); };
      out.querySelector('[data-copy]').onclick = async e => { try { await navigator.clipboard.writeText(link); ok(e.target, 'Copied'); } catch { out.querySelector('input').select(); } };
      const sh = out.querySelector('[data-share]');
      if (sh) sh.onclick = async () => {
        try {
          const blob = await png(r.image).catch(() => null), file = blob && new File([blob], 'brightolio-card.png', { type: 'image/png' });
          await navigator.share({ title: 'Brightolio', text: r.text, url: link, ...(file && navigator.canShare?.({ files: [file] }) ? { files: [file] } : {}) });
        } catch { /* cancelled */ }
      };
      out.querySelector('[data-png]').onclick = async e => {
        try { const a = document.createElement('a'); a.href = URL.createObjectURL(await png(r.image)); a.download = 'brightolio-card.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
        catch { ok(e.target, 'Could not make the picture'); }
      };
      out.querySelector('[data-stop]').onclick = async () => { await H.api('/share/' + encodeURIComponent(r.id), { method: 'DELETE' }); out.innerHTML = '<p class="mu">Stopped: the link now says the card is no longer shared.</p>'; };
    } catch (e) { err.textContent = e.message; make.disabled = false; }
  };
}

// A small "Share" button for a page.
export function shareButton(H, label, payload) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'small ghost sharebtn'; b.textContent = label;
  b.onclick = () => openShare(H, typeof payload === 'function' ? payload() : payload);
  return b;
}
