/* Bridges inside the factory cursor panel. Its 64-bit measurement results,
 * stock XY/roll guards, HOR formatter and the original stack frame stay live. */
.syntax unified
.arm
.section .text.cursor_background_hook,"ax"
    ldr r0, [sp]             /* native panel left/top */
    ldr r1, [sp, #4]
    mov r2, r7
    add r3, sp, #0x30       /* factory V2 scratch, free after the conversion */
    bl cursor_background
    mov r7, r0              /* spacing used by the stock time rows */
    b 0x40031ca8

.section .text.cursor_voltage_hook,"ax"
    mov r0, r9              /* native label x, eight pixels inside the panel */
    mov r1, r10             /* first available y below the optional HOR rows */
    ldr r2, [sp, #0x30]     /* voltage row height */
    bl cursor_voltages
    b 0x40032a4c
