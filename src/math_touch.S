/* Function's two Math controls use the same ten-byte touch records as the
 * neighboring switches. Firmware initializes their bounds when it draws the
 * menu and marks a completed tap with state 2. */
.syntax unified
.arm
.section .text.math_touch, "ax", %progbits
.balign 4
.global math_touch
.type math_touch, %function
math_touch:
    push {r4, lr}
    ldr r4, =math_toggle_rect
    mov r0, r4
    bl stock_touch_button_update
    ldrb r0, [r4]
    cmp r0, #2
    bne .Larrow
    ldr r1, =math_enabled
    ldrb r0, [r1]
    eor r0, r0, #1
    strb r0, [r1]
    mov r0, #0
    strb r0, [r4]

.Larrow:
    ldr r4, =math_arrow_rect
    mov r0, r4
    bl stock_touch_button_update
    ldrb r0, [r4]
    cmp r0, #2
    /* The options panel is a later milestone. A tap here ends locally. */
    moveq r0, #0
    strbeq r0, [r4]
    pop {r4, lr}
    b stock_function_touch_group
.size math_touch, . - math_touch
.ltorg
