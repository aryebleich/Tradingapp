// The colour test screen, as pure logic (no hardware): which bars to draw, where, and in what colour.
// Tested on the computer (test/test_logic), drawn on the board by src/main.cpp.
#pragma once
#include <stdint.h>

namespace pattern {
struct Bar { const char *name; uint8_t r, g, b; };
// Eight bars a person can name at a glance; wrong colours mean the wrong display build (see bench-test.md).
constexpr Bar BARS[] = {
  {"red", 255, 0, 0}, {"green", 0, 255, 0}, {"blue", 0, 0, 255}, {"white", 255, 255, 255},
  {"yellow", 255, 255, 0}, {"cyan", 0, 255, 255}, {"magenta", 255, 0, 255}, {"black", 0, 0, 0},
};
constexpr int BAR_COUNT = sizeof(BARS) / sizeof(BARS[0]);

// RGB888 to the display's RGB565.
constexpr uint16_t rgb565(uint8_t r, uint8_t g, uint8_t b) { return (uint16_t)(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3)); }

struct Rect { int x, y, w, h; };
// Bar i of n, stacked from the top of a w × h area below a header of `top` pixels; the last bar takes any rest.
inline Rect barRect(int i, int n, int w, int h, int top) {
  const int area = h - top, each = area / n;
  const int y = top + i * each, bh = (i == n - 1) ? (h - y) : each;
  return {0, y, w, bh};
}
}  // namespace pattern
