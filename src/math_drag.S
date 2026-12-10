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
    ldr r0, =math_enabled
    ldrb r0, [r0]
    cmp r0, #0
    beq .Lstock_plot
    ldr r2, =0x40544e68          /* SYS_INFO */
    ldrb r0, [r2, #0x652]
    ldrb r3, [r2, #0x2aa]        /* split overview and zoom have separate grids */
    orrs r0, r0, r3
    bne .Lstock_plot
    ldr r1, =0x42e68bb0          /* TOUCH */
    ldr ip, =math_zero_y
    ldrb r0, [r1, #12]
    cmp r0, #1
    bne .Lmove
    mov r3, #0
    strb r3, [ip, #4]            /* a new press also ends an interrupted drag */
    ldrh r0, [r1, #4]
    ldrh r3, [r2, #4]
    sub r0, r0, r3
    cmp r0, #32
    bhs .Lstock_plot
    ldrh r0, [r1, #6]
    ldr r3, [ip]
    sub r0, r3, r0               /* keep where the finger grabbed the marker */
    add r3, r0, #8
    cmp r3, #16
    bhi .Lstock_plot
    strb r0, [ip, #5]
    mov r3, #1
    strb r3, [ip, #4]
    b .Lconsume
.Lmove:
    ldrb r3, [ip, #4]
    cmp r3, #0
    beq .Lstock_plot
    cmp r0, #2
    ldrheq r0, [r1, #10]         /* current coordinates are cleared on release */
    moveq r3, #0
    strbeq r3, [ip, #4]
    ldrhne r0, [r1, #2]
    ldrsb r3, [ip, #5]
    add r0, r0, r3
    ldrh r3, [r2, #6]
    ldrh r2, [r2, #10]
    add r2, r3, r2
    sub r2, r2, #9               /* keep the full tag within the plot border */
    add r3, r3, #8
    cmp r0, r3
    movlt r0, r3
    cmp r0, r2
    movgt r0, r2
    ldr r3, [ip]
    cmp r3, r0
    strne r0, [ip]
    mov r0, #0
    strb r0, [r1, #12]
    bne stock_windows_mark_dirty
    bx lr
.Lconsume:
    mov r0, #0
    strb r0, [r1, #12]
    bx lr
.Lstock_plot:
    b 0x400525d4                 /* original plot buttons and stock drag */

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
    .byte 0, 0                  /* captured, signed finger offset */
