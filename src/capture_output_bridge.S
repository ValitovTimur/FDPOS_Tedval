/* Factory capture UI event and the table writer keep ownership of all
 * file I/O. Prepare Math before the stock writer allocates an entry. */
.syntax unified
.fpu vfpv3
.arm
.section .text.cap_save_check,"ax"
    b capture_save_button

.section .text.cap_alloc_guard,"ax"
    b capture_allocate_or_return

.section .text.cap_extract,"ax"
    bl capture_build_payload

.section .text.capture_output_bridge,"ax"
.balign 4
capture_save_button:
    ldr r0, =capture_math_selected
    ldrb r0, [r0]
    cmp r0, #0
    beq .Lsave
    bl capture_output_math
    cmp r0, #0
    beq 0x40055710              /* stay on panel with the original handles */
.Lsave:
    bl 0x400373e0               /* factory new capture and list/data save */
    b 0x40055684                /* leave capture and restore scope */

/* Only the Save button calls the stock save chain. On a full index or
 * data file, unwind that chain's two stack words and keep its panel open. */
capture_allocate_or_return:
    bl capture_output_allocate
    cmp r0, #0
    bne 0x400373f4
    add sp, sp, #8
    b 0x40055710

.global capture_build_payload
capture_build_payload:
    ldr r0, =capture_math_selected
    ldrb r0, [r0]
    cmp r0, #0
    bxne lr                     /* Math was prepared by the button preflight */
    b 0x40036864                /* original screen-space CH1 / CH2 builder */
.ltorg

/* The CAP Browser has 193 visual samples at SYS+0x109688, independent
 * of the acquisition and generator. Map the original endpoints exactly;
 * the old scratch resampler could interpolate against a previous record
 * just outside the selected interval. Keep the loaded CAP payload intact. */
.section .text.cap_thumb_shape,"ax"
    ldr r5, =0x40544e68
    add r6, r5, r4               /* r4 = 0x3da53c, set before record read */
    ldr r0, [r6], #12
    cmp r0, #0
    beq 0x40037708               /* factory epilogue commits preview width */
    ldr r8, =0x40544e68 + 0x109688
    mov r1, #65535               /* min */
    mov r2, #0                   /* max */
    mov ip, r6
    mov r3, r0
.Lextents:
    ldrh lr, [ip], #2
    cmp r1, lr
    movhi r1, lr
    cmp r2, lr
    movlo r2, lr
    subs r3, r3, #1
    bne .Lextents
    sub r2, r2, r1               /* span */
    sub sl, r0, #1               /* advance (count-1)/192 per column */
    mov fp, #0
    mov sb, #192
    mov r7, #193
.Lthumbnail:
    cmp r2, #0
    moveq lr, #69
    beq .Lthumbnail_store
    udiv r3, fp, sb
    mls ip, r3, sb, fp
    add r3, r6, r3, lsl #1
    ldrh lr, [r3]
    cmp ip, #0
    beq .Lthumbnail_scale
    ldrh r0, [r3, #2]            /* a nonzero fraction always has a neighbour */
    sub r0, r0, lr
    mul r0, ip, r0
    sdiv r0, r0, sb
    add lr, lr, r0
.Lthumbnail_scale:
    sub lr, lr, r1
    mov ip, #122
    mul lr, ip, lr
    udiv lr, lr, r2
    add lr, lr, #8
.Lthumbnail_store:
    strh lr, [r8], #2
    add fp, fp, sl
    subs r7, r7, #1
    bne .Lthumbnail
    mov r0, #193
    b 0x40037708
.ltorg

/* The generator sets its DAC midpoint and amplitude separately. For a
 * constant capture its original 0/0 would produce a rail. Emit midpoint. */
.section .text.cap_gen_flat,"ax"
    b capture_generator_range

.section .text.capture_output_bridge,"ax"
capture_generator_range:
    add r2, r6, r5               /* displaced address of the capture count */
    cmp r0, r1                   /* previous pass: min and max */
    bne 0x4004d6ac
    ldrh r0, [r2]
    cmp r0, #0
    beq 0x4004d720
    ldr r1, [r2, #0x50]         /* configured output offset in DAC counts */
    add r3, r6, r4
.Lconstant:
    strh r1, [r3], #2
    subs r0, r0, #1
    bne .Lconstant
    b 0x4004d720

/* The independent GEN preview uses half its own height as the zero line. */
.section .text.cap_gen_preview_flat,"ax"
    b capture_generator_preview_range

.section .text.capture_output_bridge,"ax"
capture_generator_preview_range:
    subs r0, r1, r0              /* displaced max-min; empty uses stock path */
    bne 0x4004d434
    ldrh r2, [r4, r5]
    add r1, r4, #0xe
    vmov r3, s16                 /* integer viewport midpoint from prologue */
.Lconstant_preview:
    strh r3, [r1], #2
    subs r2, r2, #1
    bne .Lconstant_preview
    b 0x4004d494

/* Only type 14 (Capture) calls these two hooks. Empty slots follow the
 * factory code. Both output buffers hold 2000 u16 samples, and their source
 * is the normalizer's output in the same buffer. Keep the original factory
 * scratch address, copy exactly the input count, and interpolate endpoints
 * to endpoints without ever reading outside the selected period. */
.section .text.cap_gen_scale_dac,"ax"
    bl capture_dac_period
.section .text.cap_gen_scale_preview,"ax"
    b capture_preview_period

.section .text.capture_output_bridge,"ax"
capture_dac_period:
    ldr r0, =0x42e3f984 + 0x2ef8
    ldrh r1, [r0]                /* selected record length */
    cmp r1, #0
    beq 0x4004d730
    ldrh r2, [r0, #-2]           /* DAC samples in one requested period */
    ldr r3, [r0, #0x60]          /* hardware half range */
    lsl r3, r3, #1
    ldr r0, =0x42e3f984 + 0xfb6
    b capture_resample_period

capture_preview_period:
    ldr r0, =0x42e3f984 + 0x2ef8
    ldrh r1, [r0]
    cmp r1, #0
    beq 0x4004d49c
    ldr r0, =0x42e3f984 + 0xfae
    ldrh r2, [r0]
    ldrh ip, [r0, #6]            /* columns divided by visible cycles */
    udiv r2, r2, ip
    ldrh r3, [r0, #2]            /* preview height */
    ldr r0, =0x42e3f984 + 0xe

capture_resample_period:
    cmp r2, #0
    bxeq lr
    cmp r2, #2000
    bxhi lr
    cmp r1, #2000
    bxhi lr
    push {r4-r10,lr}
    mov r4, r0                  /* destination */
    mov r5, r2                  /* output samples */
    mov r6, r3                  /* maximum output value */
    sub r7, r1, #1              /* input intervals */
    subs r8, r5, #1             /* output intervals */
    moveq r8, #1
    mov r2, r1
    mov r1, r4
    ldr r9, =0x416431e8
    mov r0, r9
    bl stock_copy_u16
    mov r10, #0
.Lperiod:
    udiv r0, r10, r8
    mls r1, r0, r8, r10
    add r0, r9, r0, lsl #1
    ldrh r2, [r0]
    cmp r1, #0
    beq .Lperiod_store
    ldrh r0, [r0, #2]
    sub r3, r8, r1
    mul r0, r1, r0
    mla r0, r3, r2, r0
    add r0, r0, r8, lsr #1
    udiv r2, r0, r8
.Lperiod_store:
    cmp r2, r6
    movhi r2, r6
    strh r2, [r4], #2
    add r10, r10, r7
    subs r5, r5, #1
    bne .Lperiod
    pop {r4-r10,pc}
.ltorg
