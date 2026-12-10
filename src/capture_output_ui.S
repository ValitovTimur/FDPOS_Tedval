/* Capture Output's top controls and range tools remain stock. All five
 * controls use the same alpha-sprite painter and ten-byte touch record. */
.syntax unified
.arm

.equ CAP_LAYOUT,       0x42e64520 + 0x18e
.equ CAP_THEME,        0x40544e68 + 0x3dd53c
.equ CAP_BUTTONS,      0x42e61ff8 + 0x9f8
.equ CAP_HOLD,         0x42e61ff8

.section .text.cap_panel_entry,"ax"
    b capture_panel_draw

.section .text.cap_panel,"ax"
.balign 4
capture_panel_draw:
    push {r4-r11,lr}
    sub sp, sp, #12
    ldr r0, =CAP_LAYOUT
    ldrh r4, [r0]                 /* left edge of controls */
    add r4, r4, #2
    ldrh r5, [r0, #2]            /* top of current control */
    ldr r10, =CAP_THEME
    ldr r0, [r10]
    bl stock_colour
    ldr r0, =CAP_LAYOUT
    ldrh r2, [r0, #4]
    ldrh r3, [r0, #6]
    mov r0, r4
    mov r1, r5
    bl stock_fill_rect
    ldr r0, =math_enabled
    ldrb r11, [r0]
    cmp r11, #0
    ldreq r0, =capture_math_selected
    strbeq r11, [r0]
    ldr r7, =CAP_BUTTONS
    ldr r8, =capture_buttons
    mov r6, #0                   /* Save, Return, CH1, CH2, then M if active */
    mov r9, #150
.Lbutton:
    cmp r6, #2
    blo .Licon
    cmp r11, #0
    movne r9, #100
    /* The stock lower cells repaint the extra scanline below each slot. */
    ldr r0, [r10]
    bl stock_colour
    mov r0, r4
    mov r1, r5
    mov r2, #64
    add r3, r9, #1
    bl stock_fill_rect
.Licon:
    ldr r0, [r8, #4]
    bl stock_colour
    mov r3, #2
    str r3, [sp]
    mov r0, #0
    str r0, [sp, #4]             /* native black shadow, offset (2,2) */
    add r0, r4, #20
    add r1, r5, r9, lsr #1
    sub r1, r1, #14
    cmp r6, #4
    addeq r0, r4, #22            /* the project's M glyph is 20 x 17 */
    addeq r1, r1, #5
    ldreq r7, =capture_math_touch
    ldr r2, [r8], #8
    bl stock_glyph
    str r7, [sp]
    mov r0, r4
    mov r1, r5
    mov r2, #64
    mov r3, r9
    bl stock_set_rect
    ldrb r0, [r7, #1]
    cmp r0, #1
    bne .Lnext_button
    ldr r0, [r10, #16]
    bl stock_colour
    mov r0, r4
    mov r1, r5
    mov r2, #64
    mov r3, r9
    bl stock_fill_rect
.Lnext_button:
    add r7, r7, #10
    add r6, r6, #1
    add r5, r5, r9
    add r0, r11, #4
    cmp r6, r0
    blo .Lbutton
    add sp, sp, #12
    pop {r4-r11,pc}
.ltorg

.section .rodata.cap_buttons,"a"
.balign 4
capture_buttons:
    .word 0x400860e4,0xff2288    /* stock Save */
    .word 0x400863dc,0x88ff22    /* stock Return */
    .word 0x400866d4,0xff8822    /* stock CH1 */
    .word 0x400869cc,0x2288ff    /* stock CH2 */
    .word math_icon,0xb97a57

.section .text.cap_touch_hook,"ax"
    bl capture_touch_group
.section .text.cap_frame_colour_hook,"ax"
    bl capture_range_colour
.section .text.cap_frame_label_hook,"ax"
    b capture_range_label
.section .text.cap_enter_hook,"ax"
    b capture_enter
.section .text.cap_leave_hook,"ax"
    bl capture_leave

.section .text.cap_actions,"ax"
.balign 4
capture_touch_group:
    push {r4,lr}
    bl 0x4002fcd4                /* poll all four native button records */
    ldr r4, =capture_math_selected
    ldr r0, =math_enabled
    ldrb r0, [r0]
    cmp r0, #0
    strbeq r0, [r4]
    popeq {r4,pc}
    ldr r1, =CAP_BUTTONS
    ldrb r0, [r1, #20]           /* CH1 or CH2 released */
    cmp r0, #2
    ldrbne r0, [r1, #30]
    cmpne r0, #2
    moveq r0, #0
    strbeq r0, [r4]
    popeq {r4,pc}               /* stock handler commits the physical source */
    ldr r0, =capture_math_touch
    bl 0x4002f2bc                /* same press/release rules as CH1 and CH2 */
    ldr r1, =capture_math_touch
    ldrb r0, [r1]
    cmp r0, #2
    popne {r4,pc}
    mov r0, #0
    strb r0, [r1]
    ldr r1, =CAP_HOLD
    strb r0, [r1]
    mov r0, #1
    strb r0, [r4]
    mov r0, #5                   /* same marker redraw as a stock source change */
    mov r1, #20
    pop {r4,lr}
    b stock_invalidate_from

.macro test_math_source
    ldr ip, =capture_math_selected
    ldrb ip, [ip]
    cmp ip, #0
    ldrne ip, =math_enabled
    ldrbne ip, [ip]
    cmp ip, #0
.endm

capture_range_colour:
    /* The original marker painter keeps the dotted/box colour in r8 and
     * the two handle fills in r7 throughout the rest of the function. */
    test_math_source
    ldrne r8, =0x925d40
    ldrne r7, =0xaa6c4b
    mov r0, r8
    b stock_colour
capture_range_label:
    test_math_source
    adrne r6, capture_m_label
    mov r0, r6
    b 0x40028700                 /* stock label width followed by centered draw */

capture_enter:
    ldr r0, =capture_math_selected
    mov r1, #0
    strb r1, [r0]
    strh r1, [r0, #2]            /* clear both event and pressed state on entry */
    b 0x400367a4
capture_leave:
    ldr r0, =capture_math_selected
    mov r1, #0
    strb r1, [r0]
    strh r1, [r0, #2]
    b 0x400367d0
capture_m_label: .asciz "T-M"
.ltorg

.section .data.cap_ui,"aw"
.balign 2
.global capture_math_selected
capture_math_selected: .byte 0
.balign 2
capture_math_touch: .space 10
