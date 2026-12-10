/* System menu, FNIRSI 20250619. The final row and the footer share the
 * stock painter's target, including the offscreen opening animation. */
.syntax unified
.arm
.equ DISK_TOUCH_HEIGHT, 50

.section .text.system_disk_height, "ax"
    mov r3, #DISK_TOUCH_HEIGHT   /* keep the version outside Disk formatting */

.section .text.system_menu_end, "ax"
    /* The original painter has tested the final row's pressed flag. */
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
    strb r0, [r7]                /* proportional text; keep the menu's spacing */
    bl stock_colour              /* solid black, no shadow */
    ldr r0, =0x42e65418          /* small native proportional font */
    bl stock_font_set
    ldrh r1, [r4, #0x5c]        /* System panel origin and height */
    ldrh r0, [r4, #0x60]
    add r1, r1, r0
    sub r1, r1, #15
    add r0, r5, r6, lsr #1       /* centre in the current panel */
    ldr r2, =system_version_text
    bl centered_text
    stm r7, {r9, r10}
    ldr r0, =0x42e658d8          /* final row's original font and pen */
    bl stock_font_set
    ldr r0, [r8, #8]
    bl stock_colour
    add sp, sp, #12
    pop {r4-r11, pc}             /* System painter's original stack frame */
.ltorg

.section .rodata.system_version, "a"
system_version_text:
    .incbin "system_version.txt"
    .byte 0
