/* Regions replaced within the stock ARM application (20250619 only).
 * The word pool and the following function at 0x4001d5ac and above stay
 * intact. Each isolated output section is inserted into the rebuilt ISO. */
SECTIONS {
  .height 0x4001ce48 : { *(.text.math_height_hook) }
  .rows 0x4001ce90 : {
    *(.text.math_menu) *(.text.math_options) *(.text.math_touch) *(.data.math_menu)
  }
  .touch 0x400527c8 : { *(.text.math_touch_hook) }
  /DISCARD/ : { *(.ARM.attributes) *(.comment) *(.note*) }
}
ASSERT(math_popup_open == math_enabled + 1 && math_operation == math_enabled + 2, "Menu state layout changed")
ASSERT(ADDR(.rows) + SIZEOF(.rows) <= 0x4001d5ac, "Math exceeds original row code")
ASSERT(SIZEOF(.height) == 4 && SIZEOF(.touch) == 4, "Bad hook width")
stock_switch = 0x40019b8c;
stock_arrow = 0x40019c7c;
stock_text = 0x4002d0d4;
stock_font_mode = 0x4002dc40;
stock_colour = 0x4002ea38;
stock_fill_rect = 0x4002ecc4;
stock_glyph = 0x4002f0e8;
stock_set_rect = 0x4002f160;
stock_function_touch_group = 0x4002f490;
stock_windows_mark_dirty = 0x4003cdc0;
stock_slider = 0x40019cf8;
stock_value_width = 0x4002d71c;
stock_value_text = 0x4002d724;
stock_text_width = 0x4002d164;
stock_plain_text = 0x4002ce7c;
