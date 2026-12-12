/* Regions replaced within the stock ARM application (20250619 only).
 * Each isolated section is inserted into a hash-verified stock application. */
SECTIONS {
  .usb_setup 0x4006af08 : { *(.usb_setup) }
  .usb_snapshot_frame 0x40034780 : { *(.usb_snapshot_frame) }
  .usb_snapshot_wait 0x4003fcf8 : { *(.usb_snapshot_wait) }
  .usb_touch_sample 0x40049954 : { *(.usb_touch_sample) }
  .usb_snapshot_tx 0x4006b498 : { *(.usb_snapshot_tx) }
  .usb_snapshot_reset 0x4006b2c4 : { *(.usb_snapshot_reset) }
  .usb_snapshot_stall 0x4006add4 : { *(.usb_snapshot_stall) }
  .usb_selector_open 0x40052670 : { *(.text.usb_selector_open_hook) }
  .usb_selector_paint 0x40029db0 : { *(.text.usb_selector_paint_hook) }
  .usb_selector_touch 0x40055c80 : { *(.text.usb_selector_touch_hook) }
  .usb_selector_exit 0x40055ca0 : { *(.text.usb_selector_exit_hook) }
  .usb_code 0x40013000 : {
    *usb_snapshot*.o(.text* .rodata* .data* .bss*)
    *usb_selector*.o(.text* .rodata* .data* .bss*)
  }
  /* Compressed Chinese 14x14 glyphs lose only their zero padding; glyphs past the
   * prefix keep their original binary layout. The remaining bytes hold Math. */
  .math_heat (0x40000040 + 23 * GB_PREFIX_COUNT) : { *(.text.heat_glyph) *(.text.heat_brown) *(.text.heat_sweep) *math_heat.o(.text*) *math_heat.o(.rodata*) *math_heat.o(.data*) *(.text.math_body_pick)
    *(.text.math_touch) *(.text.channel_visibility) *channel_controls.o(.text* .rodata* .data*) *(.text.visibility_render)
    *(.text.slot_config) *math_config.o(.text* .rodata*)
    *(.text.capture_output_bridge) *(.text.capture_output_data)
    *(.text.math_view.pan_hit) *(.text.plot_pan)
    *math_labels.o(.text* .rodata* .data*) *(.text.math_view.labels*)
    *(.text.math_view.eyes) *(.text.math_view.tag_hit) *(.text.math_view.begin)
    *(.text.math_options)
    *math_measure_values.o(.text* .rodata*)
  }
  .measure_touch 0x400529f0 : {
    *(.text.measure_touch_entry) *(.text.measure_buttons)
    *measure_order.o(.text* .rodata* .data*)
  }
  .measure_menu 0x4001d608 : {
    *(.text.measure_menu_entry) *(.text.measure_bridges) *(.text.measure_cursor_end)
    *measure_ui.o(.text* .rodata* .data*)
  }
  .measure_panel 0x400346ec : { *(.text.measure_panel_hook) }
  .measure_scale 0x40030c2c : { *(.text.measure_scale_hook) }
  .measure_pointer 0x40030b50 : { *(.text.measure_pointer_hook) }
  .measure_ink 0x40030d70 : { *(.text.measure_ink_hook) }
  .measure_unit 0x40030e4c : { *(.text.measure_unit_hook) }
  .cap_panel 0x40028084 : { *(.text.cap_panel_entry) *(.text.cap_panel) *(.rodata.cap_buttons) *(.text.cap_actions) *(.data.cap_ui) }
  .cap_touch 0x4005563c : { *(.text.cap_touch_hook) }
  .cap_frame_colour 0x4002840c : { *(.text.cap_frame_colour_hook) }
  .cap_frame_label 0x400286fc : { *(.text.cap_frame_label_hook) }
  .cap_enter 0x40052940 : { *(.text.cap_enter_hook) }
  .cap_leave 0x40055684 : { *(.text.cap_leave_hook) }
  .cap_save_check 0x40055660 : { *(.text.cap_save_check) }
  .cap_alloc_guard 0x400373f0 : { *(.text.cap_alloc_guard) }
  .cap_extract 0x400373f4 : { *(.text.cap_extract) }
  .cap_thumb_shape 0x40037560 : { *(.text.cap_thumb_shape) }
  .cap_gen_flat 0x4004d6a8 : { *(.text.cap_gen_flat) }
  .cap_gen_preview_flat 0x4004d430 : { *(.text.cap_gen_preview_flat) }
  .cap_gen_scale_dac 0x4004ec3c : { *(.text.cap_gen_scale_dac) }
  .cap_gen_scale_preview 0x4004ec54 : { *(.text.cap_gen_scale_preview) }
  .config_defaults 0x4003f020 : { *(.text.config_defaults_hook) }
  .config_save 0x40044364 : { *(.text.config_save_hook) }
  .config_save_invalid 0x4004437c : { *(.text.config_save_invalid_hook) }
  .config_load_invalid 0x400443f0 : { *(.text.config_load_invalid_hook) }
  .config_load 0x40044440 : { *(.text.config_load_hook) }
  .eye_ch1_draw 0x4001ecec : { *(.text.eye_ch1_draw_hook) }
  .eye_ch2_draw 0x4001f6b0 : { *(.text.eye_ch2_draw_hook) }
  .eye_ch1_touch 0x40052fcc : { *(.text.eye_ch1_touch_hook) }
  .eye_ch2_touch 0x400531b8 : { *(.text.eye_ch2_touch_hook) }
  .visibility_full 0x4005deac : { *(.text.visibility_full) }
  .visibility_roll 0x4005dffc : { *(.text.visibility_roll) }
  .visibility_pick1 0x40069c30 : { *(.text.visibility_pick1) }
  .visibility_pick2 0x40069bec : { *(.text.visibility_pick2) }
  .sweep_markers 0x4003c530 : { *(.text.math_sweep_markers_hook) }
  .sweep_progress 0x400419a0 : { *(.text.math_sweep_progress_hook) }
  .gb_hook 0x4002cdc4 : { *(.text.gb_hook) }
  /* Reuse the stock panel's repeated background and Y drawing paths. Leave
   * shared PC-relative literals, original measurement and HOR code in place. */
  .battery_hook 0x4004a308 : { *(.text.battery_hook) }
  .cursor_background_hook 0x40031a4c : { *(.text.cursor_background_hook) *(.text.battery_capture) *(.text.battery_divmod) *(.data.battery) }
  .cursor_background 0x40031a9c : { *(.text.cursor_background) *cursor_panel.o(.text) *(.text.battery_icon) *(.text.battery_right_version) *(.rodata.battery_levels) }
  .cursor_voltages 0x40032250 : { *(.text.cursor_voltage_hook) *(.text.cursor_voltages) *(.text.cursor_geometry) *(.text.math_cursor_values) *(.text.battery_commit) }
  .cursor_row 0x4003270c : { *(.text.cursor_row) *cursor_panel.o(.rodata*) *(.text.battery_draw) *(.text.battery_percent) *system_battery.o(.rodata*) }
  .system_disk_height 0x4001cda4 : { *(.text.system_disk_height) }
  .system_menu_end 0x4001cdd0 : { *(.text.system_menu_end) }
  .channel_copy 0x40041094 : { *(.text.math_channel_copy) *(.text.math_capture_source) }
  .record_decode 0x400456d0 : { *(.text.math_decode) }
  .sweep_capture 0x400418c4 : { *(.text.math_sweep_hook) }
  .height 0x4001ce48 : { *(.text.math_height_hook) }
  .rows 0x4001ce90 : {
    *(.text.math_menu) *(.data.math_menu) *(.text.math_sweep_calibration)
  }
  .touch 0x400527c8 : { *(.text.math_touch_hook) }
  .wave 0x400346d8 : { *(.text.math_wave_hook) }
  .markers 0x400346e4 : { *(.text.math_marker_hook) }
  .selector_touch 0x4005228c : { *(.text.math_selector_hook) }
  .channel_label 0x4001aa68 : { *(.text.math_channel_label_hook) }
  .selector_draw 0x4001aa88 : { *(.text.math_scale_draw_hook) }
  .plot_touch 0x40051f60 : { *(.text.math_drag_hook) }
  .zoom_toggle 0x40052258 : { *(.text.zoom_toggle) }
  .zoom_prepare 0x400424d4 : { *(.text.zoom_prepare) }
  .drag_press 0x40054630 : { *(.text.zoom_press) *(.text.math_view.center) }
  .lens 0x40042520 : { *(.text.zoom_lens_entry) *(.text.math_view.lens_draw) *(.text.math_view.bounds) *(.text.math_view.lens_hit) }
  .zoom_limit 0x40042384 : { *(.text.zoom_limit) }
  .status_strip 0x4003d760 : { *(.text.status_strip_hook) }
  /* The two disjoint stock channel-tag blocks end before T/H rendering.
   * Their shared painter keeps the factory fonts, silhouette and draw order. */
  .physical_tags 0x40023eb0 : { *(.text.physical_tags_hook) *(.text.math_view.paint_tag) *(.text.math_view.control) *(.rodata.str1.*) *(.text.math_capture_channel) *(.data.math_view) }
  .physical_gesture 0x40024294 : { *(.text.math_view.gesture) }
  .closest_trace 0x40069c6c : { *(.text.closest_trace) *(.text.math_capture_restored) }
  .metrics 0x4002dcfc : { *(.text.font_metric_hook) }
  /* Each atlas keeps its header, pixel planes and original address. Only its
   * first row (the glyph separators) is packed; the linker inserts code in
   * the remaining bytes before the first rendered row. */
  .font0 0x4006ddf0 : { *(.rodata.separators0) *(.text.math_render) *(.text.math_scale_draw) *(.text.math_scale_label) *(.text.math_drag) *(.data.math_selector) }
  .font1 0x40072d7c : { *(.rodata.separators1) *(.text.math_selector) *(.text.system_version) *(.text.math_scale_hint) }
  .font2 0x40076c9c : { *(.rodata.separators2) *(.text.math_samples.A) *(.text.math_scale_step) *(.data.math_samples) *(.data.math_capture) *(.text.math_view.channels) }
  .font3 0x4007a4f0 : { *(.rodata.separators3) *(.text.math_samples.D) *(.text.math_samples.B) *(.text.status_strip) *(.data.math_drag) }
  .font4 0x4007da20 : { *(.rodata.separators4) *(.text.math_samples.C) *(.text.font_metrics) }
  .font5 0x400809d4 : { *(.rodata.separators5) *(.text.math_view.draw) *(.text.time_handle_x) *(.rodata.system_version) }
  .font6 0x400827a0 : { *(.rodata.separators6) *(.text.math_view.geometry) *(.text.math_capture_live) }
  /DISCARD/ : { *(.ARM.attributes) *(.comment) *(.note*) }
}
ASSERT(SIZEOF(.measure_menu) <= 0xf58 && SIZEOF(.measure_touch) <= 0x518, "Measure overlaps live stock code")
ASSERT(SIZEOF(.math_heat) <= 5 * GB_PREFIX_COUNT, "Math overlaps the uncompressed GB glyphs")
ASSERT(ADDR(.usb_code) + SIZEOF(.usb_code) <= ADDR(.math_heat), "USB code overlaps Math")
ASSERT(SIZEOF(.cursor_background_hook) <= 0x48 && SIZEOF(.cursor_background) <= 0x20c, "Cursor background overlaps stock code")
ASSERT(SIZEOF(.cursor_voltages) <= 0x318 && SIZEOF(.cursor_row) <= 0x340, "Cursor readout overlaps stock data")
ASSERT(SIZEOF(.drag_press) <= 0x1e0, "Drag baseline section exceeds stock handler")
ASSERT(SIZEOF(.lens) <= 0x268, "Zoom overview exceeds stock painter")
ASSERT(SIZEOF(.zoom_toggle) <= 0x28 && SIZEOF(.zoom_prepare) <= 0x4c && SIZEOF(.zoom_limit) == 4, "Zoom code exceeds original handler")
ASSERT(SIZEOF(.physical_tags) <= 0x388 && SIZEOF(.physical_gesture) <= 0x1b4, "Physical tag section overflows")
ASSERT(SIZEOF(.closest_trace) <= 0x7c, "Closest trace section overflows")
ASSERT(math_popup_open == math_enabled + 1 && math_operation == math_enabled + 2, "Menu state layout changed")
ASSERT(ADDR(.rows) + SIZEOF(.rows) <= 0x4001d5ac, "Math exceeds original row code")
ASSERT(SIZEOF(.height) == 4 && SIZEOF(.touch) == 4, "Bad hook width")
ASSERT(SIZEOF(.font0) <= 1131 && SIZEOF(.font1) <= 1077 && SIZEOF(.font2) <= 961 && SIZEOF(.font3) <= 1047 && SIZEOF(.font4) <= 939 && SIZEOF(.font5) <= 231 && SIZEOF(.font6) <= 163, "Font metadata capacity exceeded")
__aeabi_ldivmod = 0x4003453c;
__aeabi_uldivmod = 0x40034590;
stock_status_bar_draw = 0x4001ad50;
stock_serializer_decode = 0x40067144;
stock_serializer_cursor = 0x40067128;
stock_q6_record_fields = 0x400455e4;
stock_copy_u16 = 0x40035728;
stock_wave_draw = 0x4003c970;
stock_marker_draw = 0x40024e14;
stock_metric_test = 0x4002dd00;
stock_switch = 0x40019b8c;
stock_arrow = 0x40019c7c;
stock_text = 0x4002d0d4;
stock_font_mode = 0x4002dc40;
stock_colour = 0x4002ea38;
stock_fill_rect = 0x4002ecc4;
stock_glyph = 0x4002f0e8;
stock_set_rect = 0x4002f160;
stock_touch_button = 0x4002f2bc;
stock_measure_item = 0x40030af8;
stock_measure_panel = 0x40030f8c;
stock_function_touch_group = 0x4002f490;
stock_zoom_mode_check = 0x40042350;
stock_timebase_period_load = 0x4003a8bc;
stock_zoom_index_set = 0x400424b8;
stock_windows_mark_dirty = 0x4003cdc0;
stock_slider = 0x40019cf8;
stock_value_width = 0x4002d71c;
stock_value_text = 0x4002d724;
stock_text_width = 0x4002d164;
stock_plain_text = 0x4002ce7c;

stock_font_set = 0x4002cccc;
stock_span = 0x4002eba8;

stock_outline_rect = 0x4002ec4c;
stock_invalidate_from = 0x4003cd44;
stock_vline = 0x4002ebc8;
stock_cursor_shade = 0x40031710;
stock_cursor_scale = 0x400301e0;
stock_cursor_signed = 0x4002d6d4;
stock_cursor_magnitude = 0x4002d6f8;

memset = 0x400356e4;
memcpy = 0x40035724;

stock_slot_fields = 0x40043f54;
stock_usb_disk_enter = 0x40069018;
stock_usb_disk_exit = 0x40069034;
stock_init_state_blocks = 0x4003eeb0;
