// The Brightolio app on the board (DEV-CYD part 5; the Daffy line, GIVE-01): Wi-Fi, verified HTTPS to the member's Brightolio server with
// the device's own token, and three screens: home (paper value, cash and the 5-symbol watchlist), "Buy 1 share"
// and its confirm screen. Paper only: the server fixes the account to paper and the device has no other order.
// Setup is over the USB serial port (app::parse in include/app_logic.h); the token is shown once in Settings ->
// Devices and can be revoked there. Pure logic is in include/ and tested on the computer.
#include <Arduino.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include "lgfx_cyd.h"
#include "touch_cal.h"
#include "app_logic.h"
#include "roots.h"
#include "app.h"

#ifndef BRIGHTOLIO_FW_VERSION
#define BRIGHTOLIO_FW_VERSION "dev"
#endif

namespace {
LGFX_CYD *tft = nullptr;
Preferences cfg;
touchcal::Cal cal;
char ssid[33], pass[65], token[85], server[65];
app::Watchlist watch;
double prices[app::WATCH_MAX];
double equity = 0, cash = 0;
double giving = -1;  // the owner's Daffy fund available to give (GIVE-01), or -1 when the server sends none
bool haveHome = false;
app::Flow flow;
char status[48] = "Starting";
uint32_t lastHome = 0, lastTry = 0;
char line[160]; size_t lineLen = 0;

void loadCfg() {
  cfg.begin("bright", true);
  cfg.getString("ssid", ssid, sizeof ssid); cfg.getString("pass", pass, sizeof pass);
  cfg.getString("token", token, sizeof token);
  if (!cfg.getString("server", server, sizeof server)) strcpy(server, "https://app.brightolio.com");
  cfg.end();
}
void saveStr(const char *k, const char *v) { cfg.begin("bright", false); cfg.putString(k, v); cfg.end(); }
bool configured() { return ssid[0] && token[0]; }

// ---- drawing -------------------------------------------------------------------------------------------------
void top(const char *title) {
  const int w = tft->width();
  tft->fillScreen(TFT_BLACK);
  tft->fillRect(0, 0, w, app::HDR_H, 0x10A2);
  tft->setTextDatum(top_left); tft->setTextColor(TFT_WHITE, 0x10A2); tft->setFont(&fonts::Font2);
  tft->drawString(title, 8, 6);
  tft->setTextColor(TFT_YELLOW, 0x10A2); tft->drawRightString("PAPER", w - 8, 6);
}
void button(int which, const char *label, uint16_t colour) {
  const int w = tft->width(), x = which == 0 ? 8 : w / 2 + 6, bw = w / 2 - 14;
  tft->fillRoundRect(x, app::BTN_Y, bw, app::BTN_H, 8, colour);
  tft->setTextColor(TFT_WHITE, colour); tft->setTextDatum(middle_center); tft->setFont(&fonts::Font2);
  tft->drawString(label, x + bw / 2, app::BTN_Y + app::BTN_H / 2);
  tft->setTextDatum(top_left);
}
void drawHome() {
  top("Brightolio");
  char m[24];
  tft->setTextColor(TFT_WHITE, 0x10A2); tft->setFont(&fonts::Font4);
  if (haveHome) { app::money(equity, m, sizeof m); tft->drawString(m, 8, 26); }
  else tft->drawString("--", 8, 26);
  tft->setFont(&fonts::Font2); tft->setTextColor(0xC618, 0x10A2);
  if (haveHome) { char c[40]; app::money(cash, m, sizeof m); snprintf(c, sizeof c, "Cash %s", m); tft->drawString(c, 8, 54); }
  if (haveHome && giving >= 0) { char g[40]; app::money(giving, m, sizeof m); snprintf(g, sizeof g, "Giving %s", m); tft->setTextColor(0x87F0, 0x10A2); tft->drawRightString(g, tft->width() - 8, 54); }  // read only
  tft->setTextColor(0xC618, TFT_BLACK);
  for (int i = 0; i < watch.count; i++) {
    const int y = app::ROW_Y + i * app::ROW_H;
    tft->drawFastHLine(0, y + app::ROW_H - 1, tft->width(), 0x2945);
    tft->setTextColor(TFT_WHITE, TFT_BLACK); tft->setFont(&fonts::Font4); tft->drawString(watch.sym[i], 8, y + 8);
    tft->setFont(&fonts::Font2);
    if (prices[i] > 0) { app::money(prices[i], m, sizeof m); tft->drawRightString(m, tft->width() - 8, y + 12); }
    else tft->drawRightString("-", tft->width() - 8, y + 12);
  }
  tft->setTextColor(0x8410, TFT_BLACK); tft->setFont(&fonts::Font0);
  tft->drawString(status, 8, tft->height() - 12);
  tft->drawRightString("Tap a symbol to buy", tft->width() - 8, tft->height() - 12);
}
void drawBuy() {
  top("Buy 1 share");
  char m[24], t[48];
  tft->setTextColor(TFT_WHITE, TFT_BLACK); tft->setFont(&fonts::Font4);
  tft->drawString(watch.sym[flow.pick], 8, 96);
  tft->setFont(&fonts::Font2);
  if (prices[flow.pick] > 0) { app::money(prices[flow.pick], m, sizeof m); snprintf(t, sizeof t, "About %s a share", m); }
  else snprintf(t, sizeof t, "No price right now");
  tft->drawString(t, 8, 132);
  tft->setTextColor(0xC618, TFT_BLACK);
  tft->drawString("Practice money only. A market order;", 8, 170);
  tft->drawString("the fill price can differ.", 8, 188);
  button(0, "Cancel", 0x4208);
  button(1, "Buy", prices[flow.pick] > 0 ? 0x03E0 : 0x4208);
}
void drawConfirm() {
  top("Confirm");
  char m[24], t[64];
  app::money(flow.price, m, sizeof m);
  snprintf(t, sizeof t, "Buy 1 %s for about %s", watch.sym[flow.pick], m);
  tft->setTextColor(TFT_WHITE, TFT_BLACK); tft->setFont(&fonts::Font2);
  tft->drawString(t, 8, 100);
  tft->setTextColor(TFT_YELLOW, TFT_BLACK); tft->drawString("with practice money (paper)?", 8, 122);
  button(0, "No", 0x4208);
  button(1, "Yes, buy", 0x03E0);
}
void drawResult(bool ok, const char *msg) {
  top(ok ? "Done" : "Not placed");
  tft->setTextColor(ok ? TFT_GREEN : TFT_RED, TFT_BLACK); tft->setFont(&fonts::Font2);
  tft->drawString(msg, 8, 100);
  tft->setTextColor(0xC618, TFT_BLACK); tft->drawString("Tap to go back", 8, 140);
}
void drawSetup() {
  top("Set up");
  tft->setTextColor(TFT_WHITE, TFT_BLACK); tft->setFont(&fonts::Font2);
  const char *l[] = { "Connect USB, open the serial", "monitor at 115200 baud, then:", "", "wifi \"name\" password", "token bdv_... (Settings ->", "  Devices on Brightolio)", "", "Then the board restarts." };
  for (int i = 0; i < 8; i++) tft->drawString(l[i], 8, 86 + i * 18);
  tft->setTextColor(0x8410, TFT_BLACK); tft->setFont(&fonts::Font0); tft->drawString(status, 8, tft->height() - 12);
}
void redraw() {
  if (!configured()) return drawSetup();
  switch (flow.screen) {
    case app::S_HOME: return drawHome();
    case app::S_BUY: return drawBuy();
    case app::S_CONFIRM: return drawConfirm();
    default: return;
  }
}

// ---- network -------------------------------------------------------------------------------------------------
bool wifiUp() {
  if (WiFi.status() == WL_CONNECTED) return true;
  if (millis() - lastTry < 15000 && lastTry) return false;
  lastTry = millis();
  WiFi.mode(WIFI_STA); WiFi.begin(ssid, pass[0] ? pass : nullptr);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  if (WiFi.status() != WL_CONNECTED) { strcpy(status, "No Wi-Fi"); return false; }
  // The certificate check needs the date: wait for the network time (at most 10 s).
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  for (int i = 0; i < 40 && time(nullptr) < 1700000000; i++) delay(250);
  return true;
}
// One HTTPS call to the server, verified against include/roots.h. Returns the HTTP status, or a negative error.
int call(const char *method, const char *path, const char *body, String &out) {
  if (!wifiUp()) return -1;
  WiFiClientSecure tls; tls.setCACert(BRIGHTOLIO_ROOTS);  // always verified: a server without a trusted certificate gets nothing
  HTTPClient http; http.setTimeout(10000);
  String url = String(server) + "/device/v1" + path;
  if (!http.begin(tls, url)) return -2;
  http.addHeader("Authorization", String("Device ") + token);
  http.addHeader("User-Agent", "Brightolio-CYD/" BRIGHTOLIO_FW_VERSION);
  int code = body ? (http.addHeader("Content-Type", "application/json"), http.sendRequest(method, String(body))) : http.sendRequest(method);
  if (code > 0) out = http.getString();
  http.end();
  return code;
}
void say(int code) {
  if (code == 401) strcpy(status, "Token refused: set it again");
  else if (code == 429) strcpy(status, "Slow down: try again soon");
  else if (code < 0) snprintf(status, sizeof status, "Offline (%d)", code);
  else snprintf(status, sizeof status, "Server error %d", code);
}
void registerDevice() {
  String r; char body[64]; snprintf(body, sizeof body, "{\"fw\":\"%s\"}", BRIGHTOLIO_FW_VERSION);
  const int code = call("POST", "/register", body, r);
  if (code != 200) { say(code); return; }
  JsonDocument d; if (deserializeJson(d, r)) return;
  app::Watchlist w;
  for (JsonVariant s : d["watchlist"].as<JsonArray>()) app::add(w, s.as<const char *>() ? s.as<const char *>() : "");
  if (w.count) watch = w;
}
void fetchHome() {
  String r; const int code = call("GET", "/home", nullptr, r);
  lastHome = millis();
  if (code != 200) { say(code); return; }
  JsonDocument d; if (deserializeJson(d, r)) { strcpy(status, "Bad reply"); return; }
  equity = d["equity"] | 0.0; cash = d["cash"] | 0.0; haveHome = true;
  giving = d["giving"].is<JsonObject>() ? (d["giving"]["available"] | -1.0) : -1.0;
  for (int i = 0; i < watch.count; i++) prices[i] = 0;
  for (JsonObject x : d["watch"].as<JsonArray>()) {
    const char *s = x["symbol"] | "";
    for (int i = 0; i < watch.count; i++) if (!strcmp(watch.sym[i], s)) prices[i] = x["price"] | 0.0;
  }
  struct tm t; time_t now = time(nullptr); gmtime_r(&now, &t);
  snprintf(status, sizeof status, "Updated %02d:%02d UTC", t.tm_hour, t.tm_min);
}
void sendBuy() {
  String r; char body[64]; snprintf(body, sizeof body, "{\"symbol\":\"%s\",\"confirm\":true}", watch.sym[flow.pick]);
  tft->fillRect(0, app::BTN_Y, tft->width(), app::BTN_H, TFT_BLACK);
  tft->setTextColor(TFT_WHITE, TFT_BLACK); tft->drawString("Sending...", 8, app::BTN_Y + 16);
  const int code = call("POST", "/paper-buy", body, r);
  app::result(flow, code == 200);
  char msg[64];
  if (code == 200) snprintf(msg, sizeof msg, "Paper order for 1 %s sent", watch.sym[flow.pick]);
  else {
    JsonDocument d; const char *e = (!deserializeJson(d, r) && d["error"].is<const char *>()) ? d["error"].as<const char *>() : nullptr;
    snprintf(msg, sizeof msg, "%s", e ? e : (code < 0 ? "Offline" : "Server refused it"));
  }
  Serial.printf("[brightolio] paper buy %s: %d\n", watch.sym[flow.pick], code);
  drawResult(code == 200, msg);
  lastHome = 0;  // refresh the value after a buy
}

// ---- serial setup --------------------------------------------------------------------------------------------
void command(const char *l) {
  const app::Parsed p = app::parse(l);
  switch (p.cmd) {
    case app::C_NONE: return;
    case app::C_BAD: Serial.printf("[setup] %s\n", p.why); return;
    case app::C_WIFI: saveStr("ssid", p.a); saveStr("pass", p.b); Serial.printf("[setup] Wi-Fi saved: %s\n", p.a); break;
    case app::C_TOKEN: saveStr("token", p.a); Serial.printf("[setup] token saved (%u characters)\n", (unsigned)strlen(p.a)); break;
    case app::C_SERVER: saveStr("server", p.a); Serial.printf("[setup] server %s\n", p.a); break;
    case app::C_SHOW:
      Serial.printf("[setup] wifi \"%s\" (password %u characters), token %u characters, server %s, firmware %s\n", ssid, (unsigned)strlen(pass), (unsigned)strlen(token), server, BRIGHTOLIO_FW_VERSION);
      return;
    case app::C_FORGET: cfg.begin("bright", false); cfg.remove("ssid"); cfg.remove("pass"); cfg.remove("token"); cfg.end(); Serial.println("[setup] Wi-Fi and token removed"); break;
    case app::C_TEST: { String r; const int c = call("GET", "/home", nullptr, r); Serial.printf("[setup] test: HTTPS %s -> %d\n", server, c); return; }
  }
  Serial.println("[setup] restarting"); delay(300); ESP.restart();
}
void readSerial() {
  while (Serial.available()) {
    const char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { line[lineLen] = 0; command(line); lineLen = 0; continue; }
    if (lineLen + 1 < sizeof line) line[lineLen++] = c;
  }
}
}  // namespace

namespace brightapp {
void serial() { if (!tft) loadCfg(); readSerial(); }
bool ready() { loadCfg(); return configured(); }
void setup(LGFX_CYD &display, const touchcal::Cal &c) {
  tft = &display; cal = c; loadCfg();
  for (const char *s : { "SPY", "AAPL", "MSFT", "NVDA", "AMZN" }) app::add(watch, s);
  Serial.printf("[brightolio] app %s, server %s; type 'show' for the setup\n", BRIGHTOLIO_FW_VERSION, server);
  if (!configured()) { strcpy(status, "Waiting for setup"); drawSetup(); return; }
  strcpy(status, "Connecting"); drawHome();
  registerDevice(); fetchHome(); drawHome();
}
void loop(bool touched, int x, int y) {
  readSerial();
  if (!configured()) return;
  if (flow.screen == app::S_HOME && millis() - lastHome > 30000) { fetchHome(); drawHome(); }
  if (!touched) return;
  switch (flow.screen) {
    case app::S_HOME: { const int i = app::rowAt(y, watch.count); if (i >= 0) { app::pickSymbol(flow, i, watch); drawBuy(); } break; }
    case app::S_BUY: {
      const int b = app::buttonAt(x, y, tft->width());
      if (b == 0) { app::cancel(flow); drawHome(); }
      else if (b == 1 && app::askConfirm(flow, prices[flow.pick])) drawConfirm();
      break;
    }
    case app::S_CONFIRM: {
      const int b = app::buttonAt(x, y, tft->width());
      if (b == 0) { app::cancel(flow); drawHome(); }
      else if (b == 1 && app::confirm(flow)) sendBuy();
      break;
    }
    case app::S_DONE: case app::S_FAILED: flow = app::Flow(); fetchHome(); drawHome(); break;
    default: break;
  }
}
}  // namespace brightapp
