// Admin → Devices (DEV-CYD): the Brightolio touch-screen device (device/esp32-cyd). Add a device and get its key,
// shown once (the server keeps only its hash); see your devices, when each was last seen and its firmware; revoke
// one. Paper only: a device can read its practice account and buy 1 share on paper after a confirm on its screen.
// The flashing tool joins this page next (docs/device/first-flash.md).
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
  <div class="card"><h2 style="margin-top:0">Set up a board</h2>
    <ol class="mu" style="margin:0;padding-left:20px">
      <li>Flash the firmware (docs/device/first-flash.md; the build is in the "Device firmware" workflow).</li>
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
