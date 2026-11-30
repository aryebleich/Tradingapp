// The minimum app as pure logic (no hardware, no network): money and percent text for a small screen, the
// 5-symbol watchlist, and the paper "Buy 1 share" flow, where nothing is sent until the member confirms on a
// second screen. Tested on the computer; drawn and sent by the hardware code. Paper only: the device never
// places a real-money order.
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string.h>

namespace app {
constexpr int WATCH_MAX = 5;

// "$12,345.67" or "-$5.00" into out (at least 20 bytes).
inline void money(double v, char *out, size_t n) {
  const bool neg = v < 0; double a = neg ? -v : v;
  long long cents = (long long)(a * 100 + 0.5), whole = cents / 100; int c = (int)(cents % 100);
  char digits[24]; snprintf(digits, sizeof digits, "%lld", whole);
  char grouped[32]; int len = (int)strlen(digits), j = 0;
  for (int i = 0; i < len; i++) { if (i && (len - i) % 3 == 0) grouped[j++] = ','; grouped[j++] = digits[i]; }
  grouped[j] = 0;
  snprintf(out, n, "%s$%s.%02d", neg ? "-" : "", grouped, c);
}
// "+1.23%" or "-0.50%".
inline void pct(double v, char *out, size_t n) { snprintf(out, n, "%s%.2f%%", v >= 0 ? "+" : "", v); }

// A symbol the server accepts: 1 to 10 of A-Z, 0-9, '.' or '-', starting with a letter; upper-cased in place.
inline bool cleanSymbol(char *s) {
  size_t n = strlen(s); if (n < 1 || n > 10) return false;
  for (size_t i = 0; i < n; i++) { char c = s[i]; if (c >= 'a' && c <= 'z') s[i] = c - 32; c = s[i];
    if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-')) return false; }
  return s[0] >= 'A' && s[0] <= 'Z';
}

struct Watchlist { char sym[WATCH_MAX][11]; int count = 0; };
// Adds a symbol once; false when it is invalid, already there, or the list is full.
inline bool add(Watchlist &w, const char *symbol) {
  char s[16]; strncpy(s, symbol, sizeof s - 1); s[sizeof s - 1] = 0;
  if (w.count >= WATCH_MAX || !cleanSymbol(s)) return false;
  for (int i = 0; i < w.count; i++) if (strcmp(w.sym[i], s) == 0) return false;
  strcpy(w.sym[w.count++], s); return true;
}

// The paper buy: S_HOME -> S_BUY (a symbol picked) -> S_CONFIRM (shows the price and "paper") -> S_DONE or back.
enum Screen { S_HOME, S_BUY, S_CONFIRM, S_SENDING, S_DONE, S_FAILED };  // prefixed: Arduino and ESP-IDF headers define short macros
struct Flow { Screen screen = S_HOME; int pick = -1; double price = 0; };
inline void pickSymbol(Flow &f, int index, const Watchlist &w) { if (index >= 0 && index < w.count) { f.pick = index; f.screen = S_BUY; } }
// "Buy 1 share" needs a price; it only moves to the confirm screen, it sends nothing.
inline bool askConfirm(Flow &f, double price) { if (f.screen != S_BUY || !(price > 0)) return false; f.price = price; f.screen = S_CONFIRM; return true; }
// Only the confirm screen can send, and only once (S_SENDING blocks a second tap).
inline bool confirm(Flow &f) { if (f.screen != S_CONFIRM) return false; f.screen = S_SENDING; return true; }
inline void result(Flow &f, bool ok) { if (f.screen == S_SENDING) f.screen = ok ? S_DONE : S_FAILED; }
inline void cancel(Flow &f) { if (f.screen != S_SENDING) { f.screen = S_HOME; f.pick = -1; f.price = 0; } }

// Setup over the USB serial port (115200 baud), one command per line, saved on the board:
//   wifi <name> <password>   (a name with spaces goes in double quotes)
//   token bdv_...            (from Settings -> Devices; revocable there)
//   server https://host      (default https://app.brightolio.com; https only)
//   show | forget | test     (show never prints the password or the token, only their length)
enum Cmd { C_NONE, C_WIFI, C_TOKEN, C_SERVER, C_SHOW, C_FORGET, C_TEST, C_BAD };
struct Parsed { Cmd cmd = C_NONE; char a[65] = {0}; char b[65] = {0}; const char *why = ""; };
// The next word of line (quoted or not) into out; returns the rest, or nullptr when there is none.
inline const char *word(const char *p, char *out, size_t n) {
  while (*p == ' ' || *p == '\t') p++;
  if (!*p) { out[0] = 0; return nullptr; }
  size_t j = 0; const bool q = *p == '"'; if (q) p++;
  while (*p && (q ? *p != '"' : (*p != ' ' && *p != '\t'))) { if (j + 1 < n) out[j++] = *p; p++; }
  if (q && *p == '"') p++;
  out[j] = 0; return p;
}
inline bool startsWith(const char *s, const char *pre) { return strncmp(s, pre, strlen(pre)) == 0; }
inline Parsed parse(const char *line) {
  Parsed r; char verb[12]; const char *p = word(line, verb, sizeof verb);
  if (!p) return r;
  if (!strcmp(verb, "show")) { r.cmd = C_SHOW; return r; }
  if (!strcmp(verb, "forget")) { r.cmd = C_FORGET; return r; }
  if (!strcmp(verb, "test")) { r.cmd = C_TEST; return r; }
  if (!strcmp(verb, "wifi")) {
    p = word(p, r.a, sizeof r.a); if (p) word(p, r.b, sizeof r.b);
    if (!r.a[0] || strlen(r.a) > 32) { r.cmd = C_BAD; r.why = "wifi needs a network name (up to 32 characters)"; return r; }
    if (r.b[0] && strlen(r.b) < 8) { r.cmd = C_BAD; r.why = "a Wi-Fi password has at least 8 characters"; return r; }
    r.cmd = C_WIFI; return r;
  }
  if (!strcmp(verb, "token")) {
    word(p, r.a, sizeof r.a); size_t n = strlen(r.a);
    bool ok = startsWith(r.a, "bdv_") && n >= 24 && n <= 84;
    for (size_t i = 4; ok && i < n; i++) { char c = r.a[i]; ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-'; }
    if (!ok) { r.cmd = C_BAD; r.why = "token looks like bdv_ followed by letters and digits (Settings -> Devices)"; r.a[0] = 0; return r; }
    r.cmd = C_TOKEN; return r;
  }
  if (!strcmp(verb, "server")) {
    word(p, r.a, sizeof r.a); size_t n = strlen(r.a);
    while (n && r.a[n - 1] == '/') r.a[--n] = 0;
    if (!startsWith(r.a, "https://") || n < 12 || strchr(r.a + 8, '/')) { r.cmd = C_BAD; r.why = "server is https://host only (no http, no path)"; return r; }
    r.cmd = C_SERVER; return r;
  }
  r.cmd = C_BAD; r.why = "commands: wifi, token, server, show, forget, test"; return r;
}

// The app's touch layout on the 240 x 320 screen (portrait): a header, then one row per watchlist symbol, and two
// big buttons on the buy and confirm screens.
constexpr int HDR_H = 74, ROW_Y = 84, ROW_H = 40, BTN_Y = 256, BTN_H = 52;
// The watchlist row under y, or -1.
inline int rowAt(int y, int count) { if (y < ROW_Y) return -1; int i = (y - ROW_Y) / ROW_H; return i < count && i < WATCH_MAX ? i : -1; }
// The two buttons: 0 = left (Cancel / No), 1 = right (Buy / Yes), -1 = neither. A gap in the middle avoids a
// tap landing on the wrong one.
inline int buttonAt(int x, int y, int w) { if (y < BTN_Y || y >= BTN_Y + BTN_H) return -1; if (x >= 8 && x < w / 2 - 6) return 0; if (x >= w / 2 + 6 && x < w - 8) return 1; return -1; }
}  // namespace app
