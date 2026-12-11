/* Function layer 10, stock 20250619. The original prologue has already
 * selected the framebuffer, set the font and filled the window.
 * r4=x, r5=width, r6=theme, r9=SYS, r10=first row y.
 * The 20-byte stack scratch area belongs to that same prologue. */
.syntax unified
.arm

.section .text.math_height_hook, "ax"
    bl math_menu_height

.section .text.math_touch_hook, "ax"
    bl math_touch

.section .text.math_menu, "ax"
.balign 4
.global math_rows
math_rows:
    mov r8, r10
    ldr r10, =0x42e61ff8         /* stock touch-button table */
    ldr r7, =stock_rows
    bl draw_stock_label

    add r0, r4, r5
    sub r0, r0, #28
    add r1, r8, #3
    ldr r2, =percent
    bl draw_menu_text
    mov r0, #3
    bl stock_font_mode
    ldrb r0, [r9, #0x654]
    mov r1, #0
    mov r2, #0
    bl stock_value_width
    add r1, r4, r5
    sub r0, r1, r0
    sub r0, r0, #32
    add r1, r8, #3
    ldrb r2, [r9, #0x654]
    mov r3, #0
    mov ip, #1
    str ip, [sp, #4]
    mov ip, #2
    str ip, [sp, #8]
    str r3, [sp]
    str r3, [sp, #12]
    bl stock_value_text
    mov r0, #1
    bl stock_font_mode
    add r8, r8, #60
    add r0, r4, #20
    mov r1, r8
    ldrb r2, [r9, #0x654]
    bl stock_slider
    movw r0, #0x20a
    add r0, r10, r0
    str r0, [sp]
    mov r0, r4
    sub r1, r8, #22
    mov r2, r5
    mov r3, #60
    bl stock_set_rect

    add r8, r8, #61
    add r7, r7, #12
.Lstock_row:
    bl draw_stock_label
    ldrh r11, [r7, #8]           /* stock button record offset */
    cmp r11, #0x240
    blo .Lstock_control
    mov r0, #2                  /* separate CH1 suffix */
    bl stock_font_mode
    ldr r0, =0x42e68be4
    ldrh r0, [r0]
    add r0, r4, r0
    add r0, r0, #65
    add r1, r8, #3
    ldr r2, =0x40090318
    bl draw_menu_text
    mov r0, #1
    bl stock_font_mode
.Lstock_control:
    ldrh r2, [r7, #10]
    cmp r2, #0
    beq .Lstock_arrow
    ldrb r2, [r9, r2]
    movw r0, #370
    add r0, r4, r0
    sub r1, r8, #5
    bl stock_switch
    b .Lstock_rect
.Lstock_arrow:
    movw r0, #390
    add r0, r4, r0
    mov r1, r8
    bl stock_arrow
.Lstock_rect:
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
    add r8, r8, #60
    add r7, r7, #12
    ldr r0, =xy_row
    cmp r7, r0
    bne .Lcontinue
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
    add r8, r8, #60
.Lcontinue:
    ldr r0, =stock_rows_end
    cmp r7, r0
    blo .Lstock_row
    mov r0, r4
    bl function_panel_join
    ldr r0, =math_popup_open
    ldrb r0, [r0]
    cmp r0, #0
    blne math_options_draw
    add sp, sp, #20
    pop {r4-r11, pc}

math_menu_height:
    /* The only caller of display_menu_draw (ui_window_10_redraw) keeps
     * its "animate on open" argument in r4. The stock prologue saved that
     * r4 above its 20-byte argument area. Reopening Function starts with
     * the options hidden while preserving the operator and Math switch. */
    ldr ip, [sp, #20]
    cmp ip, #0
    ldrne ip, =math_popup_open
    movne r8, #0
    strbne r8, [ip]
    rsb r8, r6, #600
    strh r8, [r0, #0x98]
    bx lr

draw_stock_label:
    push {r3, lr}
    ldr r2, [r7]
    mov r1, r8
    bl draw_menu_icon
    ldr r0, [r6, #4]
    bl stock_colour
    ldr r3, [r7, #4]
    ldr r2, [r3]
    add r3, r3, #0x190
    ldrsb r0, [r3, #4]
    ldrsb r1, [r3, #5]
    add r0, r4, r0
    add r0, r0, #65
    add r1, r8, r1
    add r1, r1, #3
    pop {r3, lr}                 /* tail call using the caller's scratch */
    b draw_menu_text

draw_menu_icon:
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
    mov ip, #2
    str ip, [sp]
    mov ip, #0
    str ip, [sp, #4]
    mov r3, #1
    b stock_text
.ltorg

.balign 4
stock_rows:
    /* Icon, localized text record, touch offset, setting offset or zero. */
    .word 0x40089628, 0x42c2fe74 + 416*16
    .hword 0x20a, 0x654
    .word 0x40089798, 0x42c2fe74 + 416*17
    .hword 0x214, 0x653
xy_row:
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
percent: .asciz "%"
.global math_label
math_label: .asciz "Math"
.global math_icon
math_icon:
    .include "math_icon.inc"

.section .data.math_menu, "aw"
.balign 2
.global math_enabled, math_popup_open, math_operation
math_enabled:     .byte 0
math_popup_open:  .byte 0
math_operation:   .byte 1       /* CH1 - CH2 at cold start */
