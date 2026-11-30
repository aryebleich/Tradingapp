// The board for LovyanGFX: display on HSPI, XPT2046 touch on its own pins, PWM backlight.
// Build flag CYD_PANEL_ST7789 selects the 2-USB revision's ST7789 (with inverted colours); otherwise ILI9341.
#pragma once
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include "board.h"

class LGFX_CYD : public lgfx::LGFX_Device {
#if defined(CYD_PANEL_ST7789)
  lgfx::Panel_ST7789 panel_;
#else
  lgfx::Panel_ILI9341 panel_;
#endif
  lgfx::Bus_SPI bus_;
  lgfx::Light_PWM light_;
  lgfx::Touch_XPT2046 touch_;

 public:
  LGFX_CYD() {
    {  // display bus
      auto c = bus_.config();
      c.spi_host = HSPI_HOST; c.spi_mode = 0; c.freq_write = 40000000; c.freq_read = 16000000;
      c.spi_3wire = false; c.use_lock = true; c.dma_channel = SPI_DMA_CH_AUTO;
      c.pin_sclk = board::TFT_SCLK; c.pin_mosi = board::TFT_MOSI; c.pin_miso = board::TFT_MISO; c.pin_dc = board::TFT_DC;
      bus_.config(c); panel_.setBus(&bus_);
    }
    {  // panel
      auto c = panel_.config();
      c.pin_cs = board::TFT_CS; c.pin_rst = board::TFT_RST; c.pin_busy = -1;
      c.panel_width = board::TFT_WIDTH; c.panel_height = board::TFT_HEIGHT; c.offset_x = 0; c.offset_y = 0;
      c.offset_rotation = 0; c.readable = true; c.rgb_order = false; c.dlen_16bit = false; c.bus_shared = false;
#if defined(CYD_PANEL_ST7789)
      c.invert = true;
#else
      c.invert = false;
#endif
      panel_.config(c);
    }
    {  // backlight
      auto c = light_.config();
      c.pin_bl = board::TFT_BACKLIGHT; c.invert = false; c.freq = 44100; c.pwm_channel = 7;
      light_.config(c); panel_.setLight(&light_);
    }
    {  // touch: raw range before calibration (the touch test refines it)
      auto c = touch_.config();
      c.x_min = 300; c.x_max = 3900; c.y_min = 200; c.y_max = 3700;
      c.pin_int = board::TOUCH_IRQ; c.bus_shared = false; c.offset_rotation = 0;
      c.spi_host = VSPI_HOST; c.freq = 1000000;
      c.pin_sclk = board::TOUCH_SCLK; c.pin_mosi = board::TOUCH_MOSI; c.pin_miso = board::TOUCH_MISO; c.pin_cs = board::TOUCH_CS;
      touch_.config(c); panel_.setTouch(&touch_);
    }
    setPanel(&panel_);
  }
};
