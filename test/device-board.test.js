// The device stream (ai/task-device): the firmware's pins match the research note, and the firmware stays
// paper-only and never prints a token. The firmware itself is built with PlatformIO (device/esp32-cyd).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const board = fs.readFileSync('device/esp32-cyd/include/board.h', 'utf8');
const doc = fs.readFileSync('docs/device/board-research.md', 'utf8');
const pin = name => +board.match(new RegExp(`\\b${name} = (-?\\d+)`))[1];

test('the pins in board.h are the ones in the research note', () => {
  const want = { TFT_SCLK: 14, TFT_MOSI: 13, TFT_MISO: 12, TFT_CS: 15, TFT_DC: 2, TFT_BACKLIGHT: 21, TOUCH_SCLK: 25, TOUCH_MOSI: 32, TOUCH_MISO: 39, TOUCH_CS: 33, TOUCH_IRQ: 36, SD_CS: 5, LED_R: 4, LED_G: 16, LED_B: 17 };
  for (const [k, v] of Object.entries(want)) assert.equal(pin(k), v, k);
  assert.match(doc, /\| Display SCLK \/ MOSI \/ MISO \| 14 \/ 13 \/ 12 \|/);
  assert.match(doc, /\| Touch CS \/ IRQ \| 33 \/ 36 \|/);
  assert.match(doc, /\| RGB LED red \/ green \/ blue \| 4 \/ 16 \/ 17, active low/);
  assert.match(doc, /\| Backlight \| 21 \(PWM\)/);
});

test('both display builds exist, the serial log is at 115200, and the firmware holds no secret', () => {
  const ini = fs.readFileSync('device/esp32-cyd/platformio.ini', 'utf8');
  assert.match(ini, /\[env:cyd\]/); assert.match(ini, /\[env:cyd2usb\][\s\S]*CYD_PANEL_ST7789/); assert.match(ini, /monitor_speed = 115200/);
  for (const f of ['src/main.cpp', 'include/lgfx_cyd.h', 'include/board.h']) assert.doesNotMatch(fs.readFileSync('device/esp32-cyd/' + f, 'utf8'), /token|password|secret|sk_live|api[_-]?key/i, f);
});

test('the app verifies HTTPS against pinned roots, never prints a secret, and only uses the paper routes', () => {
  const dir = 'device/esp32-cyd/', app = fs.readFileSync(dir + 'src/app.cpp', 'utf8'), roots = fs.readFileSync(dir + 'include/roots.h', 'utf8');
  for (const f of ['src/app.cpp', 'src/main.cpp', 'include/app_logic.h', 'include/app.h']) assert.doesNotMatch(fs.readFileSync(dir + f, 'utf8'), /setInsecure|CERT_NONE|http:\/\//, f);
  assert.match(app, /tls\.setCACert\(BRIGHTOLIO_ROOTS\)/);
  assert.equal((roots.match(/BEGIN CERTIFICATE/g) || []).length, 4);
  assert.match(roots, /ISRG Root X1[\s\S]*96:BC:EC:06:26:49:76:F3:74:60:77:9A:CF:28:C5:A7:CF:E8:A3:C0:AA:E1:1A:8F:FC:EE:05:C0:BD:DF:08:C6/);
  // A print may name the token or password only through its length.
  // (Only a print's arguments count, after its quoted text.)
  for (const call of app.matchAll(/Serial\.printf?\("(?:[^"\\]|\\.)*"([^;]*)\);/g)) for (const m of call[1].matchAll(/\b(token|pass)\b/g)) assert.match(call[1].slice(Math.max(0, m.index - 7), m.index), /strlen\($/, call[0]);
  const paths = [...app.matchAll(/call\("(GET|POST)", "([^"]+)"/g)].map(m => m[2]);
  assert.deepEqual([...new Set(paths)].sort(), ['/home', '/paper-buy', '/register']);
  assert.match(app, /\\"confirm\\":true/); assert.match(app, /app::confirm\(flow\)\) sendBuy\(\)/, 'a buy is sent only from the confirm screen');
});

test('Admin → Devices adds a device with its key shown once, lists and revokes, admins only', () => {
  const p = fs.readFileSync('public/pages/devices-admin.js', 'utf8'), a = fs.readFileSync('public/app.js', 'utf8');
  assert.match(a, /\['admin-devices', 'Devices'\]/); assert.match(a, /import\('\.\/pages\/devices-admin\.js'\), 'registerDevicesAdmin'/);
  assert.match(p, /if \(H\.me\(\)\?\.role !== 'admin'\)/);
  assert.match(p, /H\.api\('\/devices', \{ body: H\.form\(f\) \}\)/); assert.match(p, /shown once/);
  assert.match(p, /method: 'DELETE'/);
  assert.doesNotMatch(p, /localStorage|sessionStorage|console\./, 'the key is never stored or logged in the browser');
});

test('the device shows the owner\'s Daffy fund read only, and only on an admin\'s device (GIVE-01)', () => {
  const dev = fs.readFileSync('src/ext/devices.js', 'utf8'), app = fs.readFileSync('device/esp32-cyd/src/app.cpp', 'utf8');
  const g = dev.slice(dev.indexOf('export async function givingFor'), dev.indexOf('const wrap = fn =>'));
  assert.ok(g.indexOf("u?.role !== 'admin'") > 0 && g.indexOf("u?.role !== 'admin'") < g.indexOf("import('../wealth/daffy.js')"), 'the role is checked before Daffy is touched');
  assert.match(g, /D\.call\('\/users\/me\/balance'\)/); assert.doesNotMatch(g, /donat|POST/i, 'read only');
  assert.match(dev, /giving: await givingFor\(req\.device\.user_id\)/);
  assert.match(app, /giving = d\["giving"\]\.is<JsonObject>\(\)/); assert.doesNotMatch(app, /daffy\.org|X-Api-Key/i, 'the device never talks to Daffy itself');
});
