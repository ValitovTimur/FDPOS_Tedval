/* Visibility only controls the Y(t) raster and its trace-body hit test.
 * The native sample buffers, density maps, physical enable bytes, and left
 * zero-level tags remain available to Math and the rest of the scope. */
.syntax unified
.arm

.section .text.visibility_full,"ax"
    b visibility_full
.section .text.visibility_roll,"ax"
    b visibility_roll
.section .text.visibility_pick1,"ax"
    b visibility_pick1
.section .text.visibility_pick2,"ax"
    b visibility_pick2

.section .text.visibility_render,"ax"
.balign 4
visibility_full:
    /* The stock painter has already processed its density data. X-Y has
     * one joint trace; the two visibility buttons refer to time traces. */
    ldrb r2, [r7, #0x652]
    cmp r2, #0
    bne .Lpaint_full
    ldr r2, =math_trace_hidden_mask
    ldrb r2, [r2]
    and r3, r9, #1              /* CH1/CH2 main (0/1) or Zoom (2/3) */
    lsr r2, r2, r3
    tst r2, #1
    bne 0x4005df54              /* stock painter epilogue */
.Lpaint_full:
    cmp r8, #0                  /* displaced width test */
    b 0x4005deb0

visibility_roll:
    /* The X-Y branch has already split off. Roll must still flush its
     * rectangle when a channel is hidden, including when both are hidden. */
    ldr r0, =math_trace_hidden_mask
    ldrb r0, [r0]
    and r1, r10, #1
    lsr r0, r0, r1
    tst r0, #1
    bne 0x4005e0dc              /* stock fb_present_rect */
    mov r0, r10                 /* displaced trace-index argument */
    b 0x4005e000

/* Stock still arbitrates visible channels, cursors and Math. Left-edge
 * tags use the independent explicit-tag path in math_view.c. */
visibility_pick1:
    ldr ip, =math_trace_hidden_mask
    ldrb ip, [ip]
    tst ip, #1
    ldrbeq r0, [r5, #0x3e]
    movne r0, #0
    b 0x40069c34
visibility_pick2:
    ldr ip, =math_trace_hidden_mask
    ldrb ip, [ip]
    tst ip, #2
    ldrbeq r0, [r5, #0x102]
    movne r0, #0
    b 0x40069bf0
.ltorg
