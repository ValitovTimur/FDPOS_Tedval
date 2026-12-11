/* Tiny ARM entry branches keep all callers and shared literal pools intact.
 * The two readout hooks change only the source and ink for channel index 2.
 * Native measurement buffers are never replaced, even temporarily. */
.syntax unified
.arm

.section .text.measure_menu_entry, "ax"
    b measure_menu_draw
.section .text.measure_touch_entry, "ax"
    b measure_buttons
.section .text.measure_panel_hook, "ax"
    bl measure_panel_draw
.section .text.measure_scale_hook, "ax"
    bl measure_scale_branch
.section .text.measure_pointer_hook, "ax"
    b measure_pointer
.section .text.measure_ink_hook, "ax"
    b measure_ink
.section .text.measure_unit_hook, "ax"
    b measure_kilovolts

.section .text.measure_bridges, "ax"
.balign 4
measure_scale_branch:
    /* Only the extra channel can use the extended seconds formatter. */
    cmp r10, #2
    beq measure_scale_safe
    b stock_cursor_scale
measure_pointer:
    /* 0x40030b4c has already selected the CH1 pointer when r10 == 0. */
    strb r10, [sp, #14]       /* unoccupied padding just after sign[2] */
    cmp r10, #1
    addeq r11, r0, r3
    ldrhi r11, =measure_readings
    b 0x40030b54
measure_ink:
    cmp r10, #2
    orrne r0, r0, #0xff00
    ldreq r0, =0xb97a57
    b 0x40030d74
measure_kilovolts:
    /* Prefix 3 is missing in the factory voltage switch. Use the native
     * kV string for Math only. The physical formatter keeps its old table. */
    ldrb r2, [sp, #14]
    cmp r2, #2
    beq 0x40030e6c
    b 0x40030f4c
.ltorg
