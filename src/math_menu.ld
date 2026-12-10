/* Regions replaced within the stock ARM application (20250619 only).
 * The word pool and the following function at 0x4001d5ac and above stay
 * intact. Each isolated output section is inserted into the rebuilt ISO. */
SECTIONS {
  .height 0x4001ce48 : { *(.text.math_height_hook) }
  .percent 0x4001cf38 : { *(.text.math_percent_hook) }
  .rows 0x4001d0dc : {
    *(.text.math_menu) *(.text.math_touch) *(.data.math_menu)
  }
  .touch 0x400527c8 : { *(.text.math_touch_hook) }
  /DISCARD/ : { *(.ARM.attributes) *(.comment) *(.note*) }
}
ASSERT(stock_percent == 0x4001cf38 + 8 + 0x1a0, "Stock percent ADR does not reach its string")
ASSERT(ADDR(.rows) + SIZEOF(.rows) <= 0x4001d5ac, "Math exceeds original row code")
ASSERT(SIZEOF(.height) == 4 && SIZEOF(.touch) == 4 && SIZEOF(.percent) == 4, "Bad hook width")
stock_switch = 0x40019b8c;
stock_arrow = 0x40019c7c;
stock_text = 0x4002d0d4;
stock_font_mode = 0x4002dc40;
stock_colour = 0x4002ea38;
stock_fill_rect = 0x4002ecc4;
stock_glyph = 0x4002f0e8;
stock_set_rect = 0x4002f160;
stock_touch_button_update = 0x4002f2bc;
stock_function_touch_group = 0x4002f490;
