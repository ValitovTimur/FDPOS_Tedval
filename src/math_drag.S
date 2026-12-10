/* Window 5 owns the scope gesture. Only a press on M captures a drag.
 * TOUCH keeps the first point, current point and release point separately. */
.syntax unified
.arm
.section .text.math_drag_hook, "ax"
    bl math_plot_touch

.section .text.math_drag, "ax"
.balign 4
.global math_plot_touch, math_init_display
math_plot_touch:
    push {r4, lr}
    bl math_marker_gesture
    cmp r0, #0
    pop {r4, lr}
    beq 0x400525d4               /* stock plot buttons and stock drag */
    cmp r0, #2
    beq stock_windows_mark_dirty
    bx lr

math_init_display:
    ldr r0, =math_scale_uv
    ldr r0, [r0]
    cmp r0, #0
    bxne lr
    ldr r0, =0x40544e68
    ldrh r1, [r0, #6]
    ldrh r2, [r0, #10]
    add r1, r1, r2, lsr #1
    ldr r0, =math_zero_y
    str r1, [r0]
    b math_init_scale
.ltorg

/* Submenu readout: r4/r5 are the popup origin, r6 its stock theme. */
.section .text.math_scale_label, "ax"
.balign 4
.global math_scale_label
math_scale_label:
    ldr r2, =math_scale_uv
    ldr r2, [r2]
    cmp r2, #0
    bxeq lr
    push {r2, lr}
    ldr r0, [r6, #4]
    bl stock_colour
    pop {r2, lr}
    add r0, r4, #232
    add r1, r5, #81
    mov r3, #0                 /* full unit for the submenu */

/* r0 = centre x, r1 = top y, r2 = scale in uV/div, r3 = compact.
 * The native 1/2/5 series gives integral mV or V. */
.global math_draw_vdiv
math_draw_vdiv:
    push {r4-r6, lr}
    sub sp, sp, #24
    mov r4, r0
    mov r5, r1
    mov r6, r2
    cmp r3, #0
    adreq r1, .Lfull_units
    adrne r1, .Lcompact_units
    ldr r2, =1000000
    cmp r6, r2
    addhs r1, r1, #8          /* second string has the V unit */
    movwlo r2, #1000
    udiv r0, r6, r2
    add r2, sp, #13
    mov r6, #10
.Ldigit:
    udiv r3, r0, r6
    mul ip, r3, r6
    sub ip, r0, ip
    add ip, ip, #'0'
    strb ip, [r2, #-1]!
    movs r0, r3
    bne .Ldigit
    mov ip, r2
    add r0, sp, #13
.Lsuffix:
    ldrb r3, [r1], #1
    strb r3, [r0], #1
    cmp r3, #0
    bne .Lsuffix
    mov r2, ip
    mov r0, r4
    mov r1, r5
    bl centered_text
    add sp, sp, #24
    pop {r4-r6, pc}
.ltorg
.Lfull_units:    .asciz " mV/div", " V/div"
.Lcompact_units: .asciz "mV"
                 .space 5
                 .asciz "V"

.section .data.math_drag, "aw"
.balign 4
.global math_zero_y
math_zero_y: .word 300
