// Admin → Devices (DEV-CYD): the Brightolio touch-screen device (device/esp32-cyd). Add a device and get its key,
// shown once (the server keeps only its hash); see your devices, when each was last seen and its firmware; revoke
// one. Paper only: a device can read its practice account and buy 1 share on paper after a confirm on its screen.
// Flash (DEV-CYD part 3): write a build from the firmware registry to a board over USB, from this page (Web Serial and
// the vendored esptool-js), with SHA-256 checks before writing and on the bytes read back; Recover erases the board and
// writes the newest stable build. Chrome or Edge on a computer; nothing is sent to a board without a confirm.
let H;
export function registerDevicesAdmin(routes, helpers) { H = helpers; routes['admin-devices'] = page; }

const when = t => (t ? H.date(t) : 'never');

async function page(view) {
  if (H.me()?.role !== 'admin') { location.hash = '#/dashboard'; return; }
  let list = [];
  try { list = (await H.api('/devices')).devices || []; } catch (e) { view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-devices')}<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-devices')}
  <div class="card"><h2 style="margin-top:0">Brightolio devices</h2>
    <p class="mu" style="margin-top:0">The 2.8-inch touch-screen board (ESP32 "Cheap Yellow Display"). It shows your practice account's value and a 5-symbol watchlist, and can buy 1 share with practice money after a confirm on its screen. It never uses real money.</p>
    <form id="devAdd" class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap">
      <label>Name<input name="name" maxlength="40" placeholder="Desk display"></label>
      <label>Watchlist (up to 5)<input name="watchlist" maxlength="60" value="SPY, AAPL, MSFT, NVDA, AMZN"></label>
      <button>Add a device</button>
    </form>
    <div id="devKey"></div>
  </div>
  <div class="card tablewrap" id="devList"></div>
  ${flashCard()}
  <div class="card"><h2 style="margin-top:0">Set up a board</h2>
    <ol class="mu" style="margin:0;padding-left:20px">
      <li>Flash the firmware with "Flash a board" above (or by hand: docs/device/first-flash.md).</li>
      <li>Connect the board by USB, open a serial monitor at 115200 baud, and type <code>wifi "network" password</code>, then <code>token</code> and the key from above.</li>
      <li>The board restarts into the app. <code>show</code> prints the setup without the password or key; <code>forget</code> removes them.</li>
    </ol>
    <p class="mu small-print" style="margin-bottom:0" id="devCount"></p>
  </div>`;
  // The list redraws itself after an add or a revoke (the one-time key stays on screen).
  const drawList = async () => {
    if (!list) list = (await H.api('/devices')).devices || [];
    const live = list.filter(d => !d.revoked_at).length;
    H.$('#devList', view).innerHTML = `<table><tr><th>Device</th><th>Watchlist</th><th>Firmware</th><th>Last seen</th><th>Added</th><th></th></tr>
    ${list.map(d => `<tr><td>${H.esc(d.name)}</td><td data-no-tr>${H.esc((d.watchlist || []).join(' '))}</td><td>${H.esc(d.fw_version || '-')}</td><td>${when(d.last_seen)}</td><td>${when(d.created_at)}</td>
      <td>${d.revoked_at ? `<span class="mu">Revoked ${when(d.revoked_at)}</span>` : `<button class="small ghost" data-revoke="${d.id}">Revoke</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="mu">No devices yet.</td></tr>'}</table>`;
    H.$('#devCount', view).textContent = `${live} active device${live === 1 ? '' : 's'}. A lost board: revoke it here and it stops working at once.`;
    H.$$('[data-revoke]', view).forEach(b => (b.onclick = async () => {
      if (!confirm('Revoke this device? It stops working at once.')) return;
      b.disabled = true;
      try { await H.api('/devices/' + b.dataset.revoke, { method: 'DELETE' }); list = null; await drawList(); } catch (e) { b.disabled = false; alert(e.message); }
    }));
  };
  await drawList();
  wireFlash(view);
  const f = H.$('#devAdd', view);
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = H.$('button', f); btn.disabled = true;
    try {
      const r = await H.api('/devices', { body: H.form(f) });
      // The key is shown here once; it is not kept in the page after a reload.
      H.$('#devKey', view).innerHTML = `<div class="banner" role="status" style="margin-top:12px"><b>Key for the new device (shown once):</b>
        <p style="margin:6px 0"><code id="devTok" data-no-tr style="user-select:all;word-break:break-all">${H.esc(r.token)}</code></p>
        <button type="button" class="small" id="devCopy">Copy</button> <span class="mu">Type <code>token</code> and this key on the board. Anyone with it can use your practice account from a device, so keep it private.</span></div>`;
      H.$('#devCopy', view).onclick = () => navigator.clipboard?.writeText(r.token).then(() => { H.$('#devCopy', view).textContent = 'Copied'; }, () => {});
      f.reset(); list = null; await drawList();
    } catch (err) { H.$('#devKey', view).innerHTML = `<p class="err">${H.esc(err.message)}</p>`; }
    finally { btn.disabled = false; }
  };
}

// ---------- Flash a board (DEV-CYD part 3) ----------
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async bytes => hex(await crypto.subtle.digest('SHA-256', bytes));
const kb = n => (n / 1024).toFixed(0) + ' KB';
const raw = (path, opts = {}) => fetch('/api' + path, { credentials: 'same-origin', ...opts, headers: { 'X-Requested-With': 'qp', ...(opts.headers || {}) } });

function flashCard() {
  const serial = typeof navigator !== 'undefined' && 'serial' in navigator;
  return `<div class="card" id="fwCard"><h2 style="margin-top:0">Flash a board</h2>
    <p class="mu" style="margin-top:0">Write Brightolio firmware to a board over USB from this page. The file is checked against its SHA-256 before writing, and the board is read back afterwards and checked again. Recover erases the whole board first and writes the newest stable build.</p>
    ${serial ? '' : '<p class="banner" role="status">Flashing needs Chrome or Edge on a computer (Web Serial). You can still manage the builds below.</p>'}
    <div class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap">
      <label>Board<select id="fwVariant" aria-label="Board revision"></select></label>
      <label>Build<select id="fwPick" aria-label="Firmware build"></select></label>
      <button type="button" id="fwConnect" ${serial ? '' : 'disabled'}>Connect the board</button>
      <button type="button" id="fwWrite" class="fx-beam" disabled>Write and verify</button>
      <button type="button" id="fwRecover" class="ghost" disabled>Recover</button>
    </div>
    <p class="mu small-print" id="fwChip" aria-live="polite">Hold BOOT on the board if it does not connect, then press Connect again.</p>
    <progress id="fwProg" max="100" value="0" style="width:100%;display:none" aria-label="Flash progress"></progress>
    <pre id="fwLog" class="mu small-print" style="max-height:180px;overflow:auto;white-space:pre-wrap;display:none" aria-live="polite"></pre>
    <details style="margin-top:10px"><summary class="tap24">Builds (${'<span id="fwCount">0</span>'})</summary>
      <div class="tablewrap" id="fwList"></div>
      <form id="fwUp" class="row" style="gap:8px;align-items:flex-end;flex-wrap:wrap;margin-top:10px">
        <label>Merged image (*-merged.bin)<input type="file" name="file" accept=".bin,application/octet-stream" required aria-label="Merged firmware image"></label>
        <label>Board<select name="variant" aria-label="Board revision of the build"></select></label>
        <label>Version<input name="version" placeholder="0.2.1" maxlength="30" required style="max-width:130px"></label>
        <label>Channel<select name="channel" aria-label="Channel"><option value="beta">Beta</option><option value="stable">Stable</option></select></label>
        <label>SHA-256 from SHA256SUMS (optional)<input name="sha256" maxlength="64" data-no-tr style="min-width:220px"></label>
        <label>Notes<input name="notes" maxlength="200"></label>
        <button>Add the build</button>
      </form>
      <p class="mu small-print" style="margin-bottom:0">The "Device firmware" workflow builds both boards and lists each image's SHA-256. A version is never replaced; retire a build instead.</p>
    </details></div>`;
}

function wireFlash(view) {
  const $ = s => H.$(s, view), card = $('#fwCard'); if (!card) return;
  let reg = { variants: {}, firmware: [] }, loader = null, transport = null, chip = '', mac = null, busy = false;
  const log = t => { const el = $('#fwLog'); el.style.display = ''; el.textContent += t + '\n'; el.scrollTop = el.scrollHeight; };
  const builds = () => reg.firmware.filter(f => !f.retired_at && f.variant === $('#fwVariant').value);
  const pick = () => reg.firmware.find(f => String(f.id) === $('#fwPick').value);
  const stable = () => builds().find(f => f.channel === 'stable');
  const buttons = () => {
    const on = !!loader && !busy;
    $('#fwWrite').disabled = !on || !pick(); $('#fwRecover').disabled = !on || !stable();
    $('#fwConnect').disabled = busy || !('serial' in navigator); $('#fwConnect').textContent = loader ? 'Disconnect' : 'Connect the board';
    $('#fwWrite').classList.toggle('fx-on', on && !!pick());
  };
  const drawPick = () => {
    const b = builds();
    $('#fwPick').innerHTML = b.map(f => `<option value="${f.id}">${H.esc(f.version)} · ${f.channel === 'stable' ? 'Stable' : 'Beta'} · ${kb(f.size)}</option>`).join('') || '<option value="">No builds for this board yet</option>';
    buttons();
  };
  const drawList = () => {
    const live = reg.firmware.filter(f => !f.retired_at);
    $('#fwCount').textContent = live.length;
    $('#fwList').innerHTML = `<table><tr><th>Board</th><th>Version</th><th>Channel</th><th>Size</th><th>SHA-256</th><th>Added</th><th></th></tr>${live.map(f => `<tr>
      <td>${H.esc(f.variant)}</td><td>${H.esc(f.version)}</td><td>${f.channel === 'stable' ? 'Stable' : 'Beta'}</td><td>${kb(f.size)}</td>
      <td data-no-tr><code title="${H.esc(f.sha256)}">${H.esc(f.sha256.slice(0, 12))}…</code></td><td>${when(f.created_at)}</td>
      <td>${f.channel === 'beta' ? `<button class="small ghost" data-stable="${f.id}">Make stable</button> ` : ''}<button class="small ghost" data-retire="${f.id}">Retire</button></td></tr>`).join('') || '<tr><td colspan="7" class="mu">No builds yet. Add one below.</td></tr>'}</table>`;
    H.$$('[data-stable]', view).forEach(b => (b.onclick = () => act(b, `/device-firmware/${b.dataset.stable}/channel`, { channel: 'stable' })));
    H.$$('[data-retire]', view).forEach(b => (b.onclick = () => confirm('Retire this build? It can no longer be written to a board.') && act(b, `/device-firmware/${b.dataset.retire}`, null, 'DELETE')));
  };
  const load = async () => { reg = await H.api('/device-firmware'); drawList(); drawPick(); };
  const act = async (b, path, body, method) => { b.disabled = true; try { await H.api(path, method ? { method } : { body }); await load(); } catch (e) { b.disabled = false; alert(e.message); } };
  const report = body => H.api('/device-firmware/flash-log', { body }).catch(() => {});

  // Boards and builds.
  const opts = () => Object.entries(reg.variants).map(([k, n]) => `<option value="${k}">${H.esc(n)}</option>`).join('');
  load().then(() => { $('#fwVariant').innerHTML = opts(); H.$('#fwUp [name=variant]', view).innerHTML = opts(); drawPick(); }, e => { $('#fwList').innerHTML = `<p class="err">${H.esc(e.message)}</p>`; });
  $('#fwVariant').onchange = drawPick; $('#fwPick').onchange = buttons;

  // Add a build: the bytes go up as they are; the server hashes them and checks the pasted SHA-256.
  const up = $('#fwUp');
  up.onsubmit = async e => {
    e.preventDefault();
    const btn = H.$('button', up), file = up.file.files[0]; if (!file) return;
    btn.disabled = true;
    try {
      const q = new URLSearchParams({ variant: up.variant.value, version: up.version.value.trim(), channel: up.channel.value, sha256: up.sha256.value.trim(), notes: up.notes.value });
      const r = await raw('/device-firmware?' + q, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: await file.arrayBuffer() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The build was not added');
      up.reset(); await load(); $('#fwVariant').value = j.variant; drawPick();
      log(`Added ${j.variant} ${j.version} (${j.channel}), SHA-256 ${j.sha256}.`);
    } catch (err) { alert(err.message); } finally { btn.disabled = false; }
  };

  // Connect: the browser asks which USB port; esptool-js talks to the board's ROM loader.
  $('#fwConnect').onclick = async () => {
    if (loader) { try { await transport.disconnect(); } catch {} loader = transport = null; chip = ''; $('#fwChip').textContent = 'Disconnected.'; return buttons(); }
    busy = true; buttons();
    try {
      const { ESPLoader, Transport } = await import('../vendor/esptool-js-0.7.1.js');
      const port = await navigator.serial.requestPort();
      transport = new Transport(port, false);
      loader = new ESPLoader({ transport, baudrate: 460800, terminal: { clean() {}, writeLine: log, write: t => log(String(t).trimEnd()) } });
      chip = await loader.main();
      try { mac = await loader.chip.readMac(loader); } catch { mac = null; }
      if (loader.chip?.CHIP_NAME !== 'ESP32') throw new Error(`This board is ${chip}. Brightolio firmware is for the ESP32 "Cheap Yellow Display".`);
      $('#fwChip').textContent = `Connected: ${chip}${mac ? ` · ${mac}` : ''}.`;
    } catch (e) {
      try { await transport?.disconnect(); } catch {}
      loader = transport = null;
      $('#fwChip').textContent = e?.name === 'NotFoundError' ? 'No port chosen.' : `Not connected: ${e.message}`;
    } finally { busy = false; buttons(); }
  };

  // Write and verify (or Recover: erase everything, then the newest stable build).
  const flash = async recover => {
    const f = recover ? stable() : pick(); if (!f || !loader) return;
    if (!confirm(recover
      ? `Recover: erase the whole board (its Wi-Fi setup and key included) and write the stable build ${f.version}?`
      : `Write ${f.version} (${f.channel}) to the board? This replaces the firmware on it. Its Wi-Fi setup and key stay unless the new build changes the layout.`)) return;
    busy = true; buttons();
    const t0 = Date.now(), prog = $('#fwProg'); prog.style.display = ''; prog.value = 0;
    const done = (result, error) => report({ firmware: f.id, result, recover, chip, mac, error, seconds: (Date.now() - t0) / 1000 });
    try {
      log(`Downloading ${f.variant} ${f.version}…`);
      const r = await raw(`/device-firmware/${f.id}/image`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The build could not be downloaded');
      const data = new Uint8Array(await r.arrayBuffer());
      const before = await sha256Hex(data);
      if (before !== f.sha256 || data.length !== f.size) throw new Error(`The download does not match the build's SHA-256 (${before.slice(0, 12)}… instead of ${f.sha256.slice(0, 12)}…). Nothing was written.`);
      log(`SHA-256 checked before writing: ${before}.`);
      await loader.writeFlash({ fileArray: [{ data, address: 0 }], flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: recover, compress: true,
        reportProgress: (i, written, total) => { prog.value = Math.round((written / total) * 90); } });
      log('Reading the board back to check it…');
      const back = await loader.readFlash(0, data.length, (_p, got, total) => { prog.value = 90 + Math.round((got / total) * 10); });
      const after = await sha256Hex(back);
      if (after !== f.sha256) throw new Error(`The board does not hold the build: read-back SHA-256 ${after.slice(0, 12)}…. Try Recover.`);
      prog.value = 100;
      log(`Verified: the board's SHA-256 is ${after}. Restarting the board…`);
      await loader.after('hard_reset');
      $('#fwChip').textContent = `Done: ${f.version} written and verified. The board restarts into it.`;
      await done('verified');
    } catch (e) {
      log('Stopped: ' + e.message);
      $('#fwChip').textContent = 'Not finished: ' + e.message;
      await done('failed', e.message);
    } finally { busy = false; buttons(); }
  };
  $('#fwWrite').onclick = () => flash(false);
  $('#fwRecover').onclick = () => flash(true);
}
