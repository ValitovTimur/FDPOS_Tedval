/* Y(t) overlay inside the stock plot window. Both calls run before the
 * manual cursors, measurement windows and Function layer. The split between
 * trace and tag preserves the factory rendering order for channel tags. */
.syntax unified
.arm
.equ SYS,           0x40544e68
.equ TARGET,        0x40095498
.equ TOUCH_FREEZE,  0x42e68bc7
.equ STRIDE,        2044
.equ BROWN,         0xbbca             /* RGB565 for mockup #b97a57 */

/* Per-draw context, on the stack. No long-lived sample or framebuffer copy. */
.equ FRAME,         0
.equ ZERO,          4
.equ LEFT,          8
.equ RIGHT,        12
.equ TOP,          16
.equ BOTTOM,       20
.equ PREV_X,       24
.equ PREV_TOP,     28
.equ PREV_BOTTOM,  32

.section .text.math_wave_hook,"ax"
    bl wave_and_math

.section .text.math_marker_hook,"ax"
    bl markers_and_math

.section .text.math_render,"ax"
.balign 4
wave_and_math:
    push {r4, lr}
    bl stock_wave_draw
    pop {r4, lr}
    b math_render

markers_and_math:
    push {r4, lr}
    bl stock_marker_draw
    pop {r4, lr}
    b math_draw_marker

/* Eligible Y(t) redraw. Stock skips drawing with touch +0x17 set. Return
 * r0=SYS to draw, zero on a frozen frame, X-Y or split timebase. */
check_math:
    ldr r0, =math_enabled
    ldrb r0, [r0]
    cmp r0, #0
    bxeq lr
    ldr r1, =TOUCH_FREEZE
    ldrb r1, [r1]
    ldr r0, =SYS
    ldrb r2, [r0, #0x652]
    orr r1, r1, r2
    ldrb r2, [r0, #0x2aa]
    orrs r1, r1, r2
    movne r0, #0
    bx lr

.global math_render
math_render:
    push {r4, lr}
    bl check_math
    cmp r0, #0
    popeq {r4, pc}
    sub sp, sp, #40
    ldr r1, =TARGET
    ldr r1, [r1]
    str r1, [sp, #FRAME]
    ldr r1, =math_zero_y
    ldr r1, [r1]
    str r1, [sp, #ZERO]
    ldrh r1, [r0, #4]
    ldrh r2, [r0, #8]
    add r2, r2, r1
    sub r2, r2, #1
    add r1, r1, #1
    str r1, [sp, #LEFT]
    str r2, [sp, #RIGHT]
    ldrh r1, [r0, #6]
    ldrh r2, [r0, #10]
    add r2, r2, r1
    sub r2, r2, #2
    add r1, r1, #1
    str r1, [sp, #TOP]
    str r2, [sp, #BOTTOM]
    mvn r1, #1
    str r1, [sp, #PREV_X]
    mov r0, sp
    bl math_samples_render
    add sp, sp, #40
    pop {r4, pc}

/* r0 = physical x, r1/r2 = min/max displacement above Math zero in px,
 * r3 = context from math_render. Bridge only adjacent x values. Store
 * unclipped bounds so an offscreen segment never becomes a rail on the edge. */
.global math_plot_column
math_plot_column:
    ldr ip, [r3, #LEFT]
    cmp r0, ip
    bxlo lr
    ldr ip, [r3, #RIGHT]
    cmp r0, ip
    bxhi lr
    push {r4-r7}
    ldr ip, [r3, #ZERO]
    sub r4, ip, r2            /* smallest LCD y */
    sub r5, ip, r1            /* largest LCD y */
    ldr ip, [r3, #PREV_X]
    add ip, ip, #1
    cmp ip, r0
    str r0, [r3, #PREV_X]
    ldreq r6, [r3, #PREV_TOP]
    ldreq r7, [r3, #PREV_BOTTOM]
    str r4, [r3, #PREV_TOP]
    str r5, [r3, #PREV_BOTTOM]
    bne clip_column
    cmp r7, r4
    movlt r4, r7
    cmp r6, r5
    movgt r5, r6
clip_column:
    ldr r6, [r3, #TOP]
    cmp r4, r6
    movlt r4, r6
    ldr r7, [r3, #BOTTOM]
    cmp r5, r7
    movgt r5, r7
    subs r5, r5, r4
    blt column_done
    ldr ip, [r3, #FRAME]
    add ip, ip, r0, lsl #1
    movw r6, #STRIDE
    mla r4, r6, r4, ip
    movw r7, #BROWN
column_pixel:
    strh r7, [r4]
    add r4, r4, r6
    subs r5, r5, #1
    bpl column_pixel
column_done:
    pop {r4-r7}
    bx lr

/* 19 x 15 tag matching the CH tags and 14-Mod±. The font mask and +/- fit
 * inside the original arrow without changing the stock drawing state. */
.global math_draw_marker
math_draw_marker:
    push {r4-r8, lr}
    bl check_math
    cmp r0, #0
    popeq {r4-r8, pc}
    ldrh r1, [r0, #6]
    ldrh r2, [r0, #10]
    add r2, r2, r1
    sub r2, r2, #8
    add r1, r1, #8
    ldr r3, =math_zero_y
    ldr r3, [r3]
    cmp r3, r1
    movlt r3, r1
    cmp r3, r2
    movgt r3, r2
    sub r3, r3, #7
    ldr r1, =TARGET
    ldr r1, [r1]
    movw r6, #STRIDE
    mla r4, r3, r6, r1
    ldrh r1, [r0, #4]
    add r4, r4, r1, lsl #1
    add r4, r4, #2
    ldr r1, =math_operation
    ldrb r7, [r1]
    adr r8, marker_m
    movw r5, #BROWN
    mvn r3, #6               /* row relative to marker centre, -7..7 */
marker_row:
    cmp r3, #0
    rsblt r0, r3, #0
    movge r0, r3
    rsb r0, r0, #19          /* row width from the straight left edge */
    ldrh r1, [r8], #2
    cmp r3, #0
    orreq r1, r1, #0xf800    /* 5-pixel minus stroke, physical x 12..16 */
    cmp r7, #0
    bne marker_bits
    add ip, r3, #2
    cmp ip, #4
    orrls r1, r1, #0x2000    /* vertical stroke of plus, physical x 14 */
marker_bits:
    mov r2, r4
marker_pixel:
    tst r1, #1
    movne ip, #0
    moveq ip, r5
    strh ip, [r2], #2
    lsr r1, r1, #1
    subs r0, r0, #1
    bne marker_pixel
    add r4, r4, r6
    add r3, r3, #1
    cmp r3, #7
    ble marker_row
    pop {r4-r8, pc}

.balign 4
marker_m:
    .hword 0, 0, 0, 0x306, 0x18c, 0x1dc, 0x174, 0x174
    .hword 0x124, 0x124, 0x104, 0x38e, 0, 0, 0
.ltorg
