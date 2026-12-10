/* FNIRSI 20250619, ARM state. The original drawing code above this block
 * has already painted the brightness slider and Color temperature. Keep the
 * original stack frame, active stock font, theme and framebuffer. */
.syntax unified
.arm

.section .text.math_height_hook, "ax"
    bl math_menu_height

.section .text.math_percent_hook, "ax"
    /* Same ADR as stock with the new percent-string displacement. */
    add r2, pc, #0x1a0

.section .text.math_touch_hook, "ax"
    bl math_touch

.section .text.math_menu, "ax"
.balign 4
.global math_rows
math_rows:
    b math_rows_draw
.global stock_percent
stock_percent:
    .asciz "%"
    .balign 4

math_rows_draw:
    /* r4 = window x, r5 = width, r6 = theme, r9 = SYS, r10 = stock
     * button records. [sp,#8] is the Color temperature icon's y. */
    ldrh r8, [sp, #8]
    add r8, r8, #60
    ldr r2, =math_icon
    add r1, r8, #4
    bl draw_menu_icon
    ldr r0, [r6, #4]
    bl stock_colour
    ldr r2, =math_label
    add r0, r4, #65
    add r1, r8, #3
    bl draw_menu_text

    movw r0, #302
    add r0, r4, r0
    sub r1, r8, #5
    ldr r2, =math_enabled
    ldrb r2, [r2]
    bl stock_switch
    movw r0, #390
    add r0, r4, r0
    mov r1, r8
    bl stock_arrow

    /* Independent hit targets with a gap. Neighbouring full-width records
     * keep their stock state bytes and follow their new rows below. */
    ldr r0, =math_toggle_rect
    str r0, [sp]
    add r0, r4, #292
    sub r1, r8, #20
    mov r2, #80
    mov r3, #60
    bl stock_set_rect
    ldr r0, =math_arrow_rect
    str r0, [sp]
    add r0, r4, #380
    sub r1, r8, #20
    mov r2, #52
    mov r3, #60
    bl stock_set_rect

    ldr r7, =stock_rows
.Lrow:
    add r8, r8, #60
    ldr r2, [r7]                 /* localized stock icon and title */
    mov r1, r8
    bl draw_menu_icon
    ldr r0, [r6, #4]
    bl stock_colour
    ldr r11, [r7, #4]            /* selected language's text record */
    ldr r2, [r11]
    add r11, r11, #0x190
    ldrsb r0, [r11, #4]
    add r0, r0, r4
    add r0, r0, #65
    ldrsb r1, [r11, #5]
    add r1, r1, r8
    add r1, r1, #3
    bl draw_menu_text

    ldrh r11, [r7, #8]           /* stock touch-record offset */
    cmp r11, #0x240
    blo .Lcontrol
    /* Match Spectrum analyzer's separate CH1 suffix and font mode. */
    mov r0, #2
    bl stock_font_mode
    ldr r0, =0x42e68be4
    ldrh r0, [r0]
    add r0, r0, r4
    add r0, r0, #65
    add r1, r8, #3
    ldr r2, =0x40090318
    bl draw_menu_text
    mov r0, #1
    bl stock_font_mode

.Lcontrol:
    ldrh r2, [r7, #10]           /* SYS flag or zero for a submenu */
    cmp r2, #0
    beq .Larrow
    ldrb r2, [r9, r2]
    movw r0, #370
    add r0, r4, r0
    sub r1, r8, #5
    bl stock_switch
    b .Lrect
.Larrow:
    movw r0, #390
    add r0, r4, r0
    mov r1, r8
    bl stock_arrow
.Lrect:
    add r11, r10, r11
    str r11, [sp]
    mov r0, r4
    sub r1, r8, #20
    mov r2, r5
    mov r3, #60
    bl stock_set_rect
    ldrb r0, [r11, #1]
    cmp r0, #0
    beq .Lnext
    ldr r0, [r6, #8]
    bl stock_colour
    mov r0, r4
    sub r1, r8, #20
    mov r2, r5
    mov r3, #60
    bl stock_fill_rect
.Lnext:
    add r7, r7, #12
    ldr r0, =stock_rows_end
    cmp r7, r0
    blo .Lrow
    add sp, sp, #20
    pop {r4-r11, pc}

math_menu_height:
    /* The menu starts at y=48 in this layout. Both the reveal animation and
     * touch ownership read the height from the window record. */
    rsb r8, r6, #600
    strh r8, [r0, #0x98]
    bx lr

draw_menu_icon:
    /* For the six-argument native glyph primitive the extra arguments must
     * be at [sp] and [sp,#4]. Reserve a fresh, 8-byte-aligned call frame. */
    push {r1, r2, r3, lr}
    ldr r0, [r6, #4]
    bl stock_colour
    ldm sp, {r1, r2}
    add r0, r4, #20
    mov r3, #2
    str r3, [sp]
    mov ip, #0
    str ip, [sp, #4]
    bl stock_glyph
    add sp, sp, #12
    pop {pc}

draw_menu_text:
    /* Tail call with the original display function's stack scratch area. */
    mov ip, #2
    str ip, [sp]
    mov ip, #0
    str ip, [sp, #4]
    mov r3, #1
    b stock_text

.ltorg
.balign 4
stock_rows:
    /* Native icon, language record (TXT + 416*entry), touch offset, flag. */
    .word 0x40089908, 0x42c2fe74 + 416*18
    .hword 0x21e, 0x652
    .word 0x40089a78, 0x42c2fe74 + 416*19
    .hword 0x228, 0x655
    .word 0x40089d58, 0x42c2fe74 + 416*20
    .hword 0x232, 0
    .word 0x4008bb88, 0x42c2fe74 + 416*21
    .hword 0x23c, 0
    .word 0x4008bcf8, 0x42c2fe74 + 416*22
    .hword 0x246, 0
stock_rows_end:
math_label:
    .asciz "Math"
math_icon:
    .include "math_icon.inc"

.section .data.math_menu, "aw"
.balign 2
.global math_toggle_rect, math_arrow_rect, math_enabled
math_toggle_rect: .space 10
math_arrow_rect:  .space 10
math_enabled:     .byte 0
