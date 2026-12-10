/* Each hook replaces the original first-row draw or touch-group call. */
.syntax unified
.arm

.section .text.eye_ch1_draw_hook,"ax"
    bl .Ldraw_ch1
.section .text.eye_ch2_draw_hook,"ax"
    bl .Ldraw_ch2
.section .text.eye_ch1_touch_hook,"ax"
    bl .Ltouch_ch1
.section .text.eye_ch2_touch_hook,"ax"
    bl .Ltouch_ch2

.section .text.channel_visibility,"ax"
.balign 4
.Ldraw_ch1:
    mov r3, #0
    b .Ldraw
.Ldraw_ch2:
    mov r3, #1
.Ldraw:
    /* Keep the native ON/OFF drawing and pass the same switch anchor and
     * enable value to the eye. Both painters update this card's surface. */
    push {r0-r3,r4,lr}
    bl stock_switch
    pop {r0-r3,r4,lr}
    b draw_channel_eye

.Ltouch_ch1:
    mov r0, #0
    ldr r1, =0x4002f614         /* stock CH1 control group */
    b .Ltouch
.Ltouch_ch2:
    mov r0, #1
    ldr r1, =0x4002f684         /* stock CH2 control group */
.Ltouch:
    push {r4,lr}
    mov r4, r1
    bl channel_eye_touch
    cmp r0, #0
    mov ip, r4
    pop {r4,lr}
    bxeq ip
    bx lr
.ltorg
