/* Both footer fields use the active System surface, including its opening animation. */
.syntax unified
.arm
.equ DISK_TOUCH_HEIGHT, 50
.equ FOOTER_INSET, 7

.section .text.system_disk_height, "ax"
    mov r3, #DISK_TOUCH_HEIGHT   /* keep the footer outside Disk formatting */

.section .text.system_menu_end, "ax"
    beq .Lfooter
    mov r1, #6
    strb r1, [r4, #0x59]
    mov r0, r5
    uxth r1, r7
    mov r2, r6
    mov r3, #DISK_TOUCH_HEIGHT
    bl stock_fill_rect
.Lfooter:
    ldr r7, =0x42e68be0          /* text alignment, spacing, last drawn width */
    ldm r7, {r9, r10}
    b draw_system_version
.ltorg

.section .text.system_version, "ax"
.balign 4
draw_system_version:
    mov r0, #0
    strb r0, [r7]                /* native small proportional font */
    ldr r0, =0x42e65418
    bl stock_font_set
    ldrh r11, [r4, #0x5c]
    ldrh r0, [r4, #0x60]
    add r11, r11, r0
    sub r11, r11, #15           /* original footer baseline */
    add r0, r5, #FOOTER_INSET
    mov r1, r11
    bl draw_battery

    bl .Lright_version
    stm r7, {r9, r10}
    ldr r0, =0x42e658d8
    bl stock_font_set
    ldr r0, [r8, #8]
    bl stock_colour
    add sp, sp, #12
    pop {r4-r11, pc}             /* System painter's original stack frame */
.ltorg

.section .text.battery_right_version, "ax"
.Lright_version:
    push {r3, lr}
    mov r0, #0                   /* black version text, aligned to the right */
    bl stock_colour
    ldr r0, =system_version_text
    bl stock_text_width
    add r1, r5, r6
    sub r0, r1, r0
    sub r0, r0, #FOOTER_INSET
    mov r1, r11
    ldr r2, =system_version_text
    pop {r3, lr}
    b stock_plain_text
.ltorg

.section .rodata.system_version, "a"
system_version_text:
    .incbin "system_version.txt"
    .byte 0

/* The factory battery service has averaged the ADC and applied its three
 * calibration coefficients. r0 holds integer mV, r1 the upper threshold. */
.section .text.battery_hook, "ax"
    b capture_battery
.section .text.battery_capture, "ax"
capture_battery:
    push {r0-r2, lr}
    bl battery_commit
    pop {r0-r2, lr}
    cmp r0, r1
    b 0x4004a30c

/* Preserve Thumb state when jumping to the stock quotient/remainder helper.
 * An absolute linker-script symbol has no instruction-set metadata. */
.section .text.battery_divmod, "ax"
.thumb
.balign 4
.global __aeabi_uidivmod
.type __aeabi_uidivmod, %function
.thumb_func
__aeabi_uidivmod:
    ldr r3, =0x4003e6f9
    bx r3
.ltorg
