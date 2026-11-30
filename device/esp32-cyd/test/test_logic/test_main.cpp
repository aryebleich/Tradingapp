// Pure-logic tests, run on the computer: pio test -e native
#include <unity.h>
#include "../../include/test_pattern.h"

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

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_rgb565);
  RUN_TEST(test_bars_fill_the_screen_below_the_header);
  return UNITY_END();
}
