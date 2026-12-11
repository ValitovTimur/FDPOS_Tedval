/* Replaces only the prefix of glyph_14x14_draw. The last column is blank.
 * Store 14 rows of 13 bits in 23 bytes, with two padding bits at the end.
 * The unpacked remainder and codes outside this prefix follow the stock path. */
.syntax unified
.arm
.section .text.gb_hook,"ax"
    b gb_glyph_entry

.section .text.heat_glyph,"ax"
.balign 4
gb_glyph_entry:
    mov r3, #94
    lsr ip, r2, #8
    mul ip, r3, ip
    uxtab ip, ip, r2
    movw r3, #0x4141
    sub ip, ip, r3
    uxth ip, ip
    cmp ip, #GB_PREFIX_COUNT
    pushhs {r4-r7, r9-r11, lr}     /* original instruction at 0x4002cdc4 */
    bhs 0x4002cdc8
    push {r4-r10, lr}
    mov r4, r0                     /* x, y */
    mov r5, r1
    ldr r6, =0x40000040
    add r0, ip, ip, lsl #1
    rsb r0, ip, r0, lsl #3        /* index * 23 */
    add r6, r6, r0
    mov r7, #0                     /* bit offset at start of row */
.Lgb_row:
    add r0, r6, r7, lsr #3
    ldrb r2, [r0]
    ldrb r1, [r0, #1]
    cmp r7, #169                 /* last row fits in the final two bytes */
    ldrbne r3, [r0, #2]
    moveq r3, #0
    orr r1, r3, r1, lsl #8
    orr r1, r1, r2, lsl #16
    and r0, r7, #7
    add r0, r0, #8
    lsl r8, r1, r0                 /* first glyph bit at bit 31 */
    mov r9, #0
.Lgb_bit:
    lsls r8, r8, #1
    bcc .Lgb_next
    add r0, r4, r9
    uxth r0, r0
    uxth r1, r5
    bl 0x4002eb70                  /* pixel_put */
.Lgb_next:
    add r9, r9, #1
    cmp r9, #13
    blo .Lgb_bit
    add r5, r5, #1
    add r7, r7, #13
    cmp r7, #182
    blo .Lgb_row
    pop {r4-r10, pc}
.ltorg
