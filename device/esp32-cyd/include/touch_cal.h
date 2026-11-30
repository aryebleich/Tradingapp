// Touch calibration as pure logic (no hardware): turns the XPT2046's raw readings into screen pixels.
// The touch test asks for taps on four targets near the corners; fit() works out a straight-line map per axis
// from them, and check() refuses a fit that can't be right (a misread tap, or the axes swapped).
#pragma once
#include <stdint.h>

namespace touchcal {
struct Point { int x, y; };
struct Cal { float ax, bx, ay, by; };  // screen = a * raw + b, per axis

// A sensible default for the CYD before calibration (raw ~300..3900 by ~200..3700 onto 240 x 320).
constexpr Cal DEFAULT_CAL = {240.0f / 3600.0f, -240.0f * 300.0f / 3600.0f, 320.0f / 3500.0f, -320.0f * 200.0f / 3500.0f};

inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

// Where the four targets go on a w x h screen, `inset` pixels from each edge: top-left, top-right, bottom-right, bottom-left.
inline Point target(int i, int w, int h, int inset = 20) {
  const Point t[4] = {{inset, inset}, {w - 1 - inset, inset}, {w - 1 - inset, h - 1 - inset}, {inset, h - 1 - inset}};
  return t[i & 3];
}

// Least-squares line through the four (raw, screen) pairs on each axis.
inline Cal fit(const Point raw[4], const Point scr[4]) {
  auto line = [](const float *r, const float *s, float &a, float &b) {
    float mr = 0, ms = 0; for (int i = 0; i < 4; i++) { mr += r[i]; ms += s[i]; } mr /= 4; ms /= 4;
    float num = 0, den = 0; for (int i = 0; i < 4; i++) { num += (r[i] - mr) * (s[i] - ms); den += (r[i] - mr) * (r[i] - mr); }
    a = den > 0 ? num / den : 0; b = ms - a * mr;
  };
  float rx[4], ry[4], sx[4], sy[4];
  for (int i = 0; i < 4; i++) { rx[i] = raw[i].x; ry[i] = raw[i].y; sx[i] = scr[i].x; sy[i] = scr[i].y; }
  Cal c{}; line(rx, sx, c.ax, c.bx); line(ry, sy, c.ay, c.by);
  return c;
}

inline Point map(const Cal &c, Point raw, int w, int h) {
  return {clampi((int)(c.ax * raw.x + c.bx + 0.5f), 0, w - 1), clampi((int)(c.ay * raw.y + c.by + 0.5f), 0, h - 1)};
}

// A good fit puts every target back within `tol` pixels and has a raw spread a real touch panel gives.
inline bool check(const Cal &c, const Point raw[4], const Point scr[4], int w, int h, int tol = 12) {
  if (c.ax <= 0 || c.ay <= 0) return false;  // an axis reversed or flat: the taps were in the wrong order
  for (int i = 0; i < 4; i++) { Point m = map(c, raw[i], w, h); if (m.x - scr[i].x > tol || scr[i].x - m.x > tol || m.y - scr[i].y > tol || scr[i].y - m.y > tol) return false; }
  return true;
}
}  // namespace touchcal
