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
}  // namespace app
