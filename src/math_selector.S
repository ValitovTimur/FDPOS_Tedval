/* Filter the stock side-panel button group (layer 2) before its dispatcher.
 * A short CH tap stays stock. A recognized hold consumes the matching release
 * and leaves SYS+0x664 pointing at the last physical channel. */
.syntax unified
.arm
.equ CH_KEY, 0x84
.equ PLUS_KEY, 0x7a
.equ MINUS_KEY, 0x8e
.equ PENDING, 1
.equ CONSUMED, 2

.section .text.math_selector_hook,"ax"
    bl math_selector_touch

.section .text.math_selector,"ax"
.balign 4
.global math_selector_touch, math_selector_reset

/* math_selected and its gesture are consecutive bytes. */
.type math_selector_reset, %function
math_selector_reset:
    ldr r0, =math_selected
    mov r1, #0
    strh r1, [r0]
    bx lr

math_selector_touch:
    push {r4-r8, lr}
    bl 0x4002f378                /* touch_group_005C fills the eight native records */
    ldr r0, =math_enabled
    ldrb r0, [r0]
    cmp r0, #0
    beq .Ldone
    ldr r4, =math_selected
    ldr r5, =0x42e61ff8          /* g_touch_hold followed by button records */
    ldr r6, =0x42e68bb0          /* touch data and phase */
    ldrb r7, [r6, #12]
    cmp r7, #1
    bne .Lpoll
    ldrb r0, [r5, #CH_KEY]
    cmp r0, #1
    moveq r0, #PENDING
    movne r0, #0
    strb r0, [r4, #1]           /* reset any interrupted gesture on a fresh press */
    bne .Ldone
    ldr r1, =0x42e68cd8          /* 1 ms timer0 tick */
    ldr r1, [r1]
    str r1, [r4, #4]
    strb r0, [r5]               /* request periodic stock polls while held */
    mov r0, #0
    strb r0, [r5, #CH_KEY]
    b .Ldone

.Lpoll:
    ldrb r0, [r4, #1]
    cmp r0, #0
    beq .Lscale_keys
    cmp r0, #CONSUMED
    beq .Lconsume
    cmp r7, #2
    addeq r0, r6, #8            /* TOUCH+8/+10 = point at release (0,0 on cancel) */
    movne r0, r6                /* TOUCH+0/+2 = current point */
    add r2, r5, #CH_KEY
    bl .Linside
    cmp r0, #0
    beq .Lconsume
    ldr r1, =0x42e68cd8
    ldr r0, [r1]
    ldr r1, [r4, #4]
    sub r0, r0, r1              /* unsigned delta also handles 32-bit tick rollover */
    cmp r0, #1000
    bhs .Ltoggle
    cmp r7, #2
    bne .Ldone
    ldrb r0, [r4]
    cmp r0, #0
    bne .Ltoggle                /* short release from M returns to the physical CH */
    mov r0, #0
    strb r0, [r4, #1]
    strb r0, [r5]               /* leave the stock CH release record intact */
    b .Ldone

.Ltoggle:
    ldrb r0, [r4]
    eor r0, r0, #1
    strb r0, [r4]
    bl stock_windows_mark_dirty
.Lconsume:
    cmp r7, #2
    moveq r0, #0
    movne r0, #CONSUMED
    strb r0, [r4, #1]
    mov r0, #0
    strh r0, [r5, #CH_KEY]      /* consume event and pressed shade */
    strbeq r0, [r5]             /* stop repeat at release */
    b .Ldone

.Lscale_keys:
    ldrb r0, [r4]
    cmp r0, #0
    beq .Ldone
    cmp r7, #2
    bne .Ldone
    add r2, r5, #PLUS_KEY
    ldrb r0, [r2]
    cmp r0, #2
    moveq r8, #1                /* '+' magnifies: move to a smaller V/div */
    beq .Lstep
    add r2, r5, #MINUS_KEY
    ldrb r0, [r2]
    cmp r0, #2
    bne .Ldone
    mvn r8, #0
.Lstep:
    mov r0, #0
    strb r0, [r2]               /* stock frontend_apply_all must not see the event */
    strb r0, [r5]
    add r0, r6, #8
    bl .Linside
    cmp r0, #0
    beq .Ldone
    mov r0, r8
    bl math_scale_step
    bl stock_windows_mark_dirty
.Ldone:
    pop {r4-r8, pc}

/* r0 = pointer to x/y, r2 = native button record. Stock bounds are open. */
.Linside:
    ldrh r1, [r0]
    ldrh ip, [r2, #2]
    cmp r1, ip
    bls .Loutside
    ldrh ip, [r2, #6]
    cmp r1, ip
    bhs .Loutside
    ldrh r1, [r0, #2]
    ldrh ip, [r2, #4]
    cmp r1, ip
    bls .Loutside
    ldrh ip, [r2, #8]
    cmp r1, ip
    movlo r0, #1
    bxlo lr
.Loutside:
    mov r0, #0
    bx lr
.ltorg

.section .data.math_selector,"aw"
.balign 4
.global math_selected
math_selected: .byte 0          /* 1 while the side controls select M */
    .byte 0                     /* 0 idle, 1 pending, 2 fired or cancelled */
    .balign 4
    .word 0                     /* millisecond tick at finger down */
