// Pure-logic tests, run on the computer: pio test -e native
#include <unity.h>
#include "../../include/test_pattern.h"
#include "../../include/touch_cal.h"
#include "../../include/app_logic.h"
#include <string.h>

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

void test_money_and_percent_text() {
  char b[32];
  app::money(12345.678, b, sizeof b); TEST_ASSERT_EQUAL_STRING("$12,345.68", b);
  app::money(-5, b, sizeof b); TEST_ASSERT_EQUAL_STRING("-$5.00", b);
  app::pct(1.234, b, sizeof b); TEST_ASSERT_EQUAL_STRING("+1.23%", b);
}

void test_watchlist_holds_five_valid_symbols_once() {
  app::Watchlist w;
  TEST_ASSERT_TRUE(app::add(w, "aapl")); TEST_ASSERT_EQUAL_STRING("AAPL", w.sym[0]);
  TEST_ASSERT_FALSE(app::add(w, "AAPL")); TEST_ASSERT_FALSE(app::add(w, "BAD SYM"));
  TEST_ASSERT_TRUE(app::add(w, "MSFT") && app::add(w, "BRK.B") && app::add(w, "SPY") && app::add(w, "NVDA"));
  TEST_ASSERT_FALSE(app::add(w, "TSLA")); TEST_ASSERT_EQUAL(5, w.count);
}

void test_paper_buy_needs_the_confirm_screen() {
  app::Watchlist w; app::add(w, "AAPL"); app::Flow f;
  TEST_ASSERT_FALSE(app::confirm(f));                       // nothing to confirm on the home screen
  app::pickSymbol(f, 0, w); TEST_ASSERT_FALSE(app::confirm(f));  // the buy screen alone can't send
  TEST_ASSERT_FALSE(app::askConfirm(f, 0));                 // no price, no confirm screen
  TEST_ASSERT_TRUE(app::askConfirm(f, 190.5)); TEST_ASSERT_TRUE(app::confirm(f));
  TEST_ASSERT_FALSE(app::confirm(f));                       // a second tap sends nothing
  app::cancel(f); TEST_ASSERT_EQUAL(app::S_SENDING, f.screen);  // a sent order can't be "cancelled" on screen
  app::result(f, true); TEST_ASSERT_EQUAL(app::S_DONE, f.screen);
}


void test_serial_setup_commands() {
  using namespace app;
  auto w = parse("wifi \"My Home\" secret123");
  TEST_ASSERT_EQUAL(C_WIFI, w.cmd); TEST_ASSERT_EQUAL_STRING("My Home", w.a); TEST_ASSERT_EQUAL_STRING("secret123", w.b);
  TEST_ASSERT_EQUAL(C_WIFI, parse("wifi Open").cmd);                       // an open network, no password
  TEST_ASSERT_EQUAL(C_BAD, parse("wifi Home short").cmd);                  // WPA needs 8 characters
  TEST_ASSERT_EQUAL(C_BAD, parse("wifi").cmd);
  auto t = parse("token bdv_abcdefghijklmnopqrstuvwx");
  TEST_ASSERT_EQUAL(C_TOKEN, t.cmd);
  auto bt = parse("token abc$%");
  TEST_ASSERT_EQUAL(C_BAD, bt.cmd); TEST_ASSERT_EQUAL_STRING("", bt.a);    // a bad token is not kept
  auto sv = parse("server https://app.brightolio.com/");
  TEST_ASSERT_EQUAL(C_SERVER, sv.cmd); TEST_ASSERT_EQUAL_STRING("https://app.brightolio.com", sv.a);
  TEST_ASSERT_EQUAL(C_BAD, parse("server http://app.brightolio.com").cmd); // https only
  TEST_ASSERT_EQUAL(C_BAD, parse("server https://evil.example/path").cmd);
  TEST_ASSERT_EQUAL(C_SHOW, parse("  show").cmd);
  TEST_ASSERT_EQUAL(C_NONE, parse("   ").cmd);
  TEST_ASSERT_EQUAL(C_BAD, parse("buy AAPL").cmd);                         // no trading over serial
}

void test_touch_layout() {
  using namespace app;
  TEST_ASSERT_EQUAL(-1, rowAt(ROW_Y - 1, 5));
  TEST_ASSERT_EQUAL(0, rowAt(ROW_Y, 5));
  TEST_ASSERT_EQUAL(4, rowAt(ROW_Y + 4 * ROW_H + 1, 5));
  TEST_ASSERT_EQUAL(-1, rowAt(ROW_Y + 2 * ROW_H, 2));                       // past the last symbol
  TEST_ASSERT_EQUAL(0, buttonAt(40, BTN_Y + 10, 240));
  TEST_ASSERT_EQUAL(1, buttonAt(200, BTN_Y + 10, 240));
  TEST_ASSERT_EQUAL(-1, buttonAt(120, BTN_Y + 10, 240));                     // the gap between them
  TEST_ASSERT_EQUAL(-1, buttonAt(200, BTN_Y - 1, 240));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_rgb565);
  RUN_TEST(test_bars_fill_the_screen_below_the_header);
  RUN_TEST(test_calibration_fits_and_maps_back);
  RUN_TEST(test_calibration_refuses_bad_taps);
  RUN_TEST(test_money_and_percent_text);
  RUN_TEST(test_watchlist_holds_five_valid_symbols_once);
  RUN_TEST(test_paper_buy_needs_the_confirm_screen);
  RUN_TEST(test_serial_setup_commands);
  RUN_TEST(test_touch_layout);
  return UNITY_END();
}
