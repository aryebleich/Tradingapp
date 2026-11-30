// Brightolio bring-up firmware.
// Step 1, the blink test: the RGB LED cycles red, green, blue; the backlight turns on; the screen shows eight
// named colour bars; the serial port (115200 baud) logs the chip, flash size, MAC and every pin.
// Step 2, the touch test: tap the colour screen to open it. It shows the raw and calibrated coordinates and a
// crosshair where you touch; "Calibrate" asks for taps on four targets and saves the result on the board.
// The app (src/app.cpp) starts instead once it is set up (Wi-Fi and the device key); hold a finger on the screen
// while powering on to open these bring-up tests again.
// Pure logic is in include/ (tested on the computer); this file is the hardware part only.
#include <Arduino.h>
#include <Preferences.h>
#include "board.h"
#include "lgfx_cyd.h"
#include "test_pattern.h"
#include "touch_cal.h"
#include "app.h"

#ifndef BRIGHTOLIO_FW_VERSION
#define BRIGHTOLIO_FW_VERSION "dev"
#endif
#if defined(CYD_PANEL_ST7789)
static const char *PANEL = "ST7789 (2-USB board)";
#else
static const char *PANEL = "ILI9341 (micro-USB board)";
#endif

static LGFX_CYD tft;
static Preferences prefs;
static touchcal::Cal cal = touchcal::DEFAULT_CAL;
enum Screen { COLOURS, TOUCH, CALIBRATE };
static Screen screen = COLOURS;
static int calStep = 0;
static bool appMode = false;
static touchcal::Point calRaw[4], calScr[4];

static void led(bool r, bool g, bool b) {  // active low
  digitalWrite(board::LED_R, r ? LOW : HIGH); digitalWrite(board::LED_G, g ? LOW : HIGH); digitalWrite(board::LED_B, b ? LOW : HIGH);
}

static void logBoard() {
  uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_WIFI_STA);
  Serial.printf("\n[brightolio] bring-up %s, display build %s\n", BRIGHTOLIO_FW_VERSION, PANEL);
  Serial.printf("[brightolio] chip %s rev %d, %d cores, %u MHz\n", ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(), ESP.getCpuFreqMHz());
  Serial.printf("[brightolio] flash %u bytes, MAC %02X:%02X:%02X:%02X:%02X:%02X\n", ESP.getFlashChipSize(), mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  Serial.printf("[brightolio] pins: TFT sclk %d mosi %d miso %d cs %d dc %d, backlight %d; touch clk %d mosi %d miso %d cs %d irq %d; LED %d/%d/%d\n",
                board::TFT_SCLK, board::TFT_MOSI, board::TFT_MISO, board::TFT_CS, board::TFT_DC, board::TFT_BACKLIGHT,
                board::TOUCH_SCLK, board::TOUCH_MOSI, board::TOUCH_MISO, board::TOUCH_CS, board::TOUCH_IRQ, board::LED_R, board::LED_G, board::LED_B);
}

static void header(const char *line2) {
  tft.setTextColor(TFT_WHITE, TFT_BLACK); tft.setTextDatum(top_left); tft.setFont(&fonts::Font2);
  tft.drawString("Brightolio bring-up " BRIGHTOLIO_FW_VERSION, 4, 4);
  tft.drawString(line2, 4, 22);
}

static void drawColours() {
  const int w = tft.width(), h = tft.height(), top = 44;
  tft.fillScreen(TFT_BLACK); header(PANEL);
  for (int i = 0; i < pattern::BAR_COUNT; i++) {
    const auto &b = pattern::BARS[i];
    const auto r = pattern::barRect(i, pattern::BAR_COUNT, w, h, top);
    tft.fillRect(r.x, r.y, r.w, r.h, pattern::rgb565(b.r, b.g, b.b));
    tft.setTextColor((b.r + b.g + b.b) > 384 ? TFT_BLACK : TFT_WHITE);
    tft.drawString(i == pattern::BAR_COUNT - 1 ? "black - tap for the touch test" : b.name, 8, r.y + (r.h - 16) / 2);
  }
}

// The touch screen's one button, bottom of the screen.
static const int BTN_Y = 280, BTN_H = 36;
static void drawTouch() {
  tft.fillScreen(TFT_BLACK); header("Touch test: touch anywhere");
  tft.fillRoundRect(10, BTN_Y, 220, BTN_H, 6, TFT_DARKGREY);
  tft.setTextColor(TFT_WHITE); tft.setTextDatum(middle_center); tft.drawString("Calibrate", 120, BTN_Y + BTN_H / 2); tft.setTextDatum(top_left);
}

static void drawTarget() {
  tft.fillScreen(TFT_BLACK); header("Calibrate: tap the centre of the cross");
  const auto t = touchcal::target(calStep, tft.width(), tft.height());
  tft.drawLine(t.x - 10, t.y, t.x + 10, t.y, TFT_YELLOW); tft.drawLine(t.x, t.y - 10, t.x, t.y + 10, TFT_YELLOW);
  tft.setCursor(4, 150); tft.setTextColor(TFT_LIGHTGREY); tft.printf("Target %d of 4", calStep + 1);
}

static void loadCal() {
  prefs.begin("touch", true);
  if (prefs.isKey("ax")) cal = {prefs.getFloat("ax"), prefs.getFloat("bx"), prefs.getFloat("ay"), prefs.getFloat("by")};
  prefs.end();
  Serial.printf("[brightolio] touch calibration: %s\n", prefs.isKey("ax") ? "saved" : "default");
}
static void saveCal() {
  prefs.begin("touch", false); prefs.putFloat("ax", cal.ax); prefs.putFloat("bx", cal.bx); prefs.putFloat("ay", cal.ay); prefs.putFloat("by", cal.by); prefs.end();
}

// One reading from the XPT2046, raw (before any calibration). false when nothing is touched.
static bool rawTouch(touchcal::Point &p) {
  lgfx::touch_point_t tp;
  if (!tft.getTouchRaw(&tp, 1)) return false;
  p = {tp.x, tp.y}; return true;
}
// Waits for the finger to lift, so one tap counts once.
static void waitRelease() { touchcal::Point p; uint32_t t = millis(); while (rawTouch(p) && millis() - t < 3000) delay(10); delay(60); }

void setup() {
  Serial.begin(board::SERIAL_BAUD);
  pinMode(board::LED_R, OUTPUT); pinMode(board::LED_G, OUTPUT); pinMode(board::LED_B, OUTPUT); led(false, false, false);
  delay(300);
  logBoard();
  led(true, false, false); delay(300); led(false, true, false); delay(300); led(false, false, true); delay(300); led(false, false, false);
  Serial.println("[brightolio] LED cycled red, green, blue");
  tft.init(); tft.setRotation(0); tft.setBrightness(255);
  Serial.printf("[brightolio] display %dx%d initialised, backlight on GPIO %d\n", tft.width(), tft.height(), board::TFT_BACKLIGHT);
  loadCal();
  // The app, unless it is not set up yet or a finger is on the screen at power-on (the bring-up tests).
  touchcal::Point held;
  const bool hold = rawTouch(held);
  if (brightapp::ready() && !hold) { appMode = true; brightapp::setup(tft, cal); return; }
  if (!brightapp::ready()) Serial.println("[brightolio] not set up yet: type show, then follow the README (Set up the app)");
  drawColours();
  Serial.println("[brightolio] colour test drawn: red, green, blue, white, yellow, cyan, magenta, black (top to bottom); tap for the touch test");
}

void loop() {
  static uint32_t last = 0, lastDot = 0;
  if (millis() - last > 5000) { last = millis(); Serial.printf("[brightolio] alive %lus, free heap %u\n", (unsigned long)(millis() / 1000), ESP.getFreeHeap()); }
  touchcal::Point raw;
  if (appMode) {
    if (!rawTouch(raw)) { brightapp::loop(false, 0, 0); delay(10); return; }
    const auto at = touchcal::map(cal, raw, tft.width(), tft.height());
    waitRelease(); brightapp::loop(true, at.x, at.y); return;
  }
  brightapp::serial();
  if (!rawTouch(raw)) { delay(10); return; }
  const int w = tft.width(), h = tft.height();
  const auto s = touchcal::map(cal, raw, w, h);
  if (screen == COLOURS) { waitRelease(); screen = TOUCH; drawTouch(); Serial.println("[brightolio] touch test opened"); return; }
  if (screen == TOUCH) {
    if (s.y >= BTN_Y && s.y < BTN_Y + BTN_H) { waitRelease(); screen = CALIBRATE; calStep = 0; drawTarget(); return; }
    tft.fillRect(0, 44, w, 20, TFT_BLACK); tft.setTextColor(TFT_GREEN, TFT_BLACK); tft.setCursor(4, 46);
    tft.printf("raw %4d,%4d  screen %3d,%3d", raw.x, raw.y, s.x, s.y);
    if (s.y > 66 && s.y < BTN_Y - 4) { tft.drawLine(s.x - 6, s.y, s.x + 6, s.y, TFT_CYAN); tft.drawLine(s.x, s.y - 6, s.x, s.y + 6, TFT_CYAN); }
    if (millis() - lastDot > 250) { lastDot = millis(); Serial.printf("[brightolio] touch raw %d,%d -> screen %d,%d\n", raw.x, raw.y, s.x, s.y); }
    delay(15); return;
  }
  // CALIBRATE: one tap per target.
  waitRelease();
  calRaw[calStep] = raw; calScr[calStep] = touchcal::target(calStep, w, h);
  if (++calStep < 4) { drawTarget(); return; }
  const auto c = touchcal::fit(calRaw, calScr);
  if (touchcal::check(c, calRaw, calScr, w, h)) { cal = c; saveCal(); Serial.println("[brightolio] calibration saved"); }
  else Serial.println("[brightolio] calibration refused (taps too far off); the previous one stays");
  screen = TOUCH; drawTouch();
  tft.setTextColor(TFT_YELLOW, TFT_BLACK); tft.setCursor(4, 70); tft.print(touchcal::check(c, calRaw, calScr, w, h) ? "Calibration saved" : "Try again: tap the exact centre");
}
