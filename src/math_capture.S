/* Native writers of the calibrated Q6 buffers. The full path invokes the
 * stock channel copy for CH1 and CH2 in order for every acquired segment. */
.syntax unified
.arm

.section .text.math_channel_copy,"ax"
/* Replacement for channel_to_display_copy(ch, segment), stock 0x40041094. */
    push {r4-r6, lr}
    mov r4, r0
    mov r5, r1
    ldr r6, =0x40544e68
    orrs r0, r4, r5
    bne .Lcopy
    ldr r0, [r6, #0x454]
    cmp r0, #0
    movne r0, r6
    blne math_capture_live      /* segment zero is the pair Math reads */
.Lcopy:
    cmp r4, #1
    ldrblo r0, [r6, #0x3e]
    ldrbeq r0, [r6, #0x102]
    cmpls r0, #0
    popeq {r4-r6, pc}
    add r0, r6, r5, lsl #2
    ldr r2, [r0, #0x454]
    ldr r0, [r0, #0x2c4]
    ldr r3, =201000
    mla r0, r3, r4, r0
    ldr r3, =0x42ac7cf4
    add r0, r3, r0, lsl #1
    add r1, r6, r4, lsl #2
    ldr r1, [r1, #0x7b4]
    pop {r4-r6, lr}
    b stock_copy_u16
.ltorg

.section .text.math_sweep_hook,"ax"
    bl math_sweep_calibration

.section .text.math_sweep_calibration,"ax"
math_sweep_calibration:
    movw r7, #0x6f6            /* original halfword offset for the copy length */
    ldr r0, [r4, #0x6fc]
    cmp r0, #0                 /* start of the sweep, before its first pair */
    bxne lr
    ldrh r0, [r4, r7]
    cmp r0, #0
    bxeq lr
    mov r0, r4
    b math_capture_live

/* A waveform-file load replaces the same arrays. The preceding settings
 * decoder has restored the gain/zero fields belonging to the file. */
.section .text.math_decode,"ax"
    push {r4,lr}
    bl stock_serializer_decode
    ldr r4, [pc, #0xa8]          /* original SYS literal at 0x40045788 */
    ldr r0, [r4, #0x764]
    bl stock_serializer_cursor
    bl stock_q6_record_fields
    mov r0, r4
    pop {r4,lr}
    b math_capture_restored

/* r0 = SYS. Choose the calibration for the new contents of the Q6 arrays. */
.section .text.math_capture_source,"ax"
math_capture_live:
    mov r1, #0x50
    mov r2, #0x60
    b math_capture_store
.section .text.math_capture_restored,"ax"
math_capture_restored:
    mov r1, #0x58
    mov r2, #0x64
    b math_capture_store

.section .text.math_capture_live,"ax"
math_capture_store:
    push {r4,lr}
    ldr r4, =math_capture_calibration
    ldrb r3, [r0, #0x3e]
    bl .Lchannel
    add r0, r0, #0xc0
    ldrb r3, [r0, #0x42]         /* CH2 enable at SYS+0x102 */
    b .Llast_channel
.ltorg

.section .text.math_capture_channel,"ax"
.Llast_channel:
    bl .Lchannel
    pop {r4,pc}
.Lchannel:
    cmp r3, #0
    ldrne r3, [r0, r1]           /* zero gain for an inactive input */
    str r3, [r4], #4
    ldr r3, [r0, r2]
    str r3, [r4], #4
    bx lr
