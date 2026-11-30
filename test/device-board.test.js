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
