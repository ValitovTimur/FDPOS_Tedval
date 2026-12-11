/* Scale controls for the native right-hand selector, stock 20250619. */
.syntax unified
.arm
.equ MATH_COLOUR, 0xb97a57       /* same as the M marker at any light setting */

/* The stock front end offers 2 mV..20 V/div at x1, and the same steps
 * multiplied by ten or one hundred for the other probes. Math has no
 * probe of its own: expose the union of the displayed physical values. */
.section .text.math_scale_step, "ax"
.balign 4
.global math_scale_step
math_scale_step:
    ldr r1, =math_scale_uv
    ldr r2, [r1]
    adr r3, .Lscale_first
.Lfind:
    ldr ip, [r3], #4
    cmp ip, #0                   /* uninitialized or unsupported scale */
    bxeq lr
    cmp ip, r2
    bne .Lfind
    cmp r0, #0                   /* + enlarges the trace: previous V/div */
    ldrgt r2, [r3, #-8]
    ldrle r2, [r3]
    cmp r2, #0                   /* saturate at the end of the range */
    strne r2, [r1]
    bx lr
.balign 4
    .word 0
.global math_scale_steps
math_scale_steps:
.Lscale_first:
    .word 2000, 5000, 10000, 20000, 50000, 100000
    .word 200000, 500000, 1000000, 2000000, 5000000, 10000000
    .word 20000000, 50000000, 100000000, 200000000, 500000000, 1000000000
    .word 2000000000, 0
.ltorg

.section .text.math_scale_draw_hook, "ax"
    b math_draw_selected

/* Side-menu window #2 has just registered the stock CH button. r4,r5
 * are the button column origin, r9 the flags, r10 the factory theme.
 * Painting here preserves the selected letter during the long press. */
.section .text.math_scale_draw, "ax"
.balign 4
math_draw_selected:
    ldrb r1, [r9, #0x85]         /* the displaced stock instruction */
    ldr ip, =math_selected
    ldrb ip, [ip]
    cmp ip, #0
    beq 0x4001aa8c               /* stock CH1/CH2 pressed feedback */
    cmp r1, #1
    ldreq r0, [r10, #16]
    ldrne r0, =0x282828          /* factory background of vertical controls */
    bl stock_colour
    mov r0, r4
    movw r1, #0x127
    add r1, r1, r5
    mov r2, #64
    mov r3, #78
    bl stock_fill_rect

    /* Save the active drawing font, spacing and centering. The larger
     * stock font draws M, the small stock label font fits the numeric value. */
    push {r4-r8, lr}
    add r4, r4, #32             /* centre in the 64 px column */
    add r5, r5, #320            /* stock label Y */
    ldr r6, =0x42e68c74
    ldr r7, [r6]
    ldr r8, =0x42e68be0
    ldr r0, [r8]
    push {r0, r1}
    mov r0, #0
    str r0, [r8]
    ldr r0, =0x42e65d98        /* proportional 17 px font */
    str r0, [r6]
    ldr r0, =MATH_COLOUR
    bl stock_colour
    adr r2, .Lmath
    mov r0, r4
    sub r1, r5, #2
    bl centered_text
    ldr r0, =0x42e65418        /* small proportional 12 px font */
    str r0, [r6]
    mov r0, r4
    add r1, r5, #22
    ldr r2, =math_scale_uv
    ldr r2, [r2]
    mov r3, #1                 /* compact side label */
    bl math_draw_vdiv
    pop {r0, r1}
    str r0, [r8]
    str r7, [r6]
    pop {r4-r8, lr}
    b 0x4001aab4               /* resume before minus button */
.Lmath: .asciz "M"
.ltorg

/* Move the stock CH glyph up only while the hint is visible. Keep the
 * stock glyph's shadow arguments on the caller's stack. Both lines fit
 * inside the existing touch rectangle (column Y + 295 to + 365). */
.section .text.math_channel_label_hook, "ax"
    b math_channel_label

.section .text.math_scale_hint, "ax"
.balign 4
math_channel_label:
    ldr ip, =math_enabled
    ldrb ip, [ip]
    cmp ip, #0
    beq .Lstock_label
    ldr ip, =math_selected
    ldrb ip, [ip]
    cmp ip, #0
    bne 0x4001aa6c               /* math_draw_selected paints M after registration */
    sub r1, r1, #12
    bl stock_glyph

    push {r4-r8, lr}
    add r4, r4, #32              /* centre in the 64 px column */
    add r5, r5, #308             /* top of the raised CH glyph */
    ldr r6, =0x42e68c74
    ldr r7, [r6]
    ldr r8, =0x42e68be0
    ldm r8, {r0, r1}
    push {r0, r1}
    mov r0, #0
    str r0, [r8]                 /* left alignment and zero spacing */
    ldr r0, =0x42e64f58          /* small stock font, lines are 52 and 53 px wide */
    str r0, [r6]
    ldr r0, =MATH_COLOUR
    bl stock_colour
    /* Centre "Hold 1" (26 px) and "s for" (24 px) with a 2 px half-space. */
    sub r0, r4, #26
    add r1, r5, #28
    adr r2, .Lhold
    bl stock_plain_text
    add r0, r4, #2
    add r1, r5, #28
    adr r2, .Lseconds
    bl stock_plain_text

    /* Give this 1 a stepped top left stroke beside its two-pixel stem. */
    add r0, r5, #31
    sub r1, r4, #3
    mov r2, r1
    bl stock_span
    add r0, r5, #32
    sub r1, r4, #4
    sub r2, r4, #3
    bl stock_span

    mov r0, r4
    add r1, r5, #39
    adr r2, .Lscale
    bl centered_text
    pop {r0, r1}
    stm r8, {r0, r1}             /* restore spacing, alignment and last width */
    str r7, [r6]
    pop {r4-r8, lr}
    b 0x4001aa6c                 /* register the factory touch rectangle */
.Lstock_label:
    bl stock_glyph
    b 0x4001aa6c
.Lhold:  .asciz "Hold 1"
.Lseconds: .asciz "s for"
.Lscale: .asciz "Math scale"
.ltorg
