// The Brightolio app (src/app.cpp): set up once, then called from loop() with each tap in screen coordinates.
#pragma once
#include "lgfx_cyd.h"
#include "touch_cal.h"

namespace brightapp {
bool ready();                                              // Wi-Fi and the device token are saved
void setup(LGFX_CYD &display, const touchcal::Cal &cal);
void loop(bool touched, int x, int y);                     // one tap (already released) or none
void serial();                                             // reads setup commands (also in the bring-up tests)
}  // namespace brightapp
