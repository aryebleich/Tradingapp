// Brightolio bring-up firmware, step 1: the blink test.
// Proves the board works: the RGB LED cycles red, green, blue; the backlight turns on; the screen shows
// eight named colour bars; and the serial port (115200 baud) logs the chip, flash size, MAC and every pin.
// Pure logic is in include/test_pattern.h (tested on the computer); this file is the hardware part only.
#include <Arduino.h>
#include "board.h"
#include "lgfx_cyd.h"
#include "test_pattern.h"

#ifndef BRIGHTOLIO_FW_VERSION
#define BRIGHTOLIO_FW_VERSION "dev"
#endif
#if defined(CYD_PANEL_ST7789)
static const char *PANEL = "ST7789 (2-USB board)";
#else
static const char *PANEL = "ILI9341 (micro-USB board)";
#endif

static LGFX_CYD tft;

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

static void drawTestScreen() {
  const int w = tft.width(), h = tft.height(), top = 44;
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK); tft.setTextDatum(top_left); tft.setFont(&fonts::Font2);
  tft.drawString("Brightolio bring-up " BRIGHTOLIO_FW_VERSION, 4, 4);
  tft.drawString(PANEL, 4, 22);
  for (int i = 0; i < pattern::BAR_COUNT; i++) {
    const auto &b = pattern::BARS[i];
    const auto r = pattern::barRect(i, pattern::BAR_COUNT, w, h, top);
    tft.fillRect(r.x, r.y, r.w, r.h, pattern::rgb565(b.r, b.g, b.b));
    const bool light = (b.r + b.g + b.b) > 384;
    tft.setTextColor(light ? TFT_BLACK : TFT_WHITE); tft.drawString(b.name, 8, r.y + (r.h - 16) / 2);
  }
}

void setup() {
  Serial.begin(board::SERIAL_BAUD);
  pinMode(board::LED_R, OUTPUT); pinMode(board::LED_G, OUTPUT); pinMode(board::LED_B, OUTPUT); led(false, false, false);
  delay(300);
  logBoard();
  led(true, false, false); delay(300); led(false, true, false); delay(300); led(false, false, true); delay(300); led(false, false, false);
  Serial.println("[brightolio] LED cycled red, green, blue");
  tft.init(); tft.setRotation(0); tft.setBrightness(255);
  Serial.printf("[brightolio] display %dx%d initialised, backlight on GPIO %d\n", tft.width(), tft.height(), board::TFT_BACKLIGHT);
  drawTestScreen();
  Serial.println("[brightolio] colour test drawn: red, green, blue, white, yellow, cyan, magenta, black (top to bottom)");
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last > 5000) { last = millis(); Serial.printf("[brightolio] alive %lus, free heap %u\n", (unsigned long)(millis() / 1000), ESP.getFreeHeap()); }
  delay(20);
}
