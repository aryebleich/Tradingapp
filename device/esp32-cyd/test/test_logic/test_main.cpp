// Pure-logic tests, run on the computer: pio test -e native
#include <unity.h>
#include "../../include/test_pattern.h"
#include "../../include/touch_cal.h"

void setUp() {}
void tearDown() {}

void test_rgb565() {
  TEST_ASSERT_EQUAL_HEX16(0xF800, pattern::rgb565(255, 0, 0));
  TEST_ASSERT_EQUAL_HEX16(0x07E0, pattern::rgb565(0, 255, 0));
  TEST_ASSERT_EQUAL_HEX16(0x001F, pattern::rgb565(0, 0, 255));
  TEST_ASSERT_EQUAL_HEX16(0xFFFF, pattern::rgb565(255, 255, 255));
}

void test_bars_fill_the_screen_below_the_header() {
  const int n = pattern::BAR_COUNT, w = 240, h = 320, top = 44;
  int covered = 0, y = top;
  for (int i = 0; i < n; i++) {
    auto r = pattern::barRect(i, n, w, h, top);
    TEST_ASSERT_EQUAL(y, r.y); TEST_ASSERT_EQUAL(w, r.w); TEST_ASSERT_TRUE(r.h > 0);
    y += r.h; covered += r.h;
  }
  TEST_ASSERT_EQUAL(h - top, covered);
}

void test_calibration_fits_and_maps_back() {
  using namespace touchcal;
  Point scr[4], raw[4];
  for (int i = 0; i < 4; i++) { scr[i] = target(i, 240, 320); raw[i] = {(int)(300 + scr[i].x * 15), (int)(200 + scr[i].y * 11)}; }
  Cal c = fit(raw, scr);
  TEST_ASSERT_TRUE(check(c, raw, scr, 240, 320));
  Point m = map(c, {300 + 120 * 15, 200 + 160 * 11}, 240, 320);
  TEST_ASSERT_INT_WITHIN(1, 120, m.x); TEST_ASSERT_INT_WITHIN(1, 160, m.y);
  Point edge = map(c, {0, 99999}, 240, 320);
  TEST_ASSERT_EQUAL(0, edge.x); TEST_ASSERT_EQUAL(319, edge.y);
}

void test_calibration_refuses_bad_taps() {
  using namespace touchcal;
  Point scr[4], raw[4];
  for (int i = 0; i < 4; i++) { scr[i] = target(i, 240, 320); raw[i] = {(int)(300 + scr[i].x * 15), (int)(200 + scr[i].y * 11)}; }
  Point swapped[4] = {raw[1], raw[0], raw[3], raw[2]};  // left and right taps swapped: the x axis reverses
  TEST_ASSERT_FALSE(check(fit(swapped, scr), swapped, scr, 240, 320));
  Point off[4] = {raw[0], raw[1], {raw[2].x - 900, raw[2].y}, raw[3]};  // one tap far from its target
  TEST_ASSERT_FALSE(check(fit(off, scr), off, scr, 240, 320));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_rgb565);
  RUN_TEST(test_bars_fill_the_screen_below_the_header);
  RUN_TEST(test_calibration_fits_and_maps_back);
  RUN_TEST(test_calibration_refuses_bad_taps);
  return UNITY_END();
}
