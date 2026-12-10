/* Stock 20250619: the displayed timebase may differ from the capture timebase
 * when browsing a stopped acquisition, or while a new capture is pending. */
.syntax unified
.arm

.section .text.zoom_toggle, "ax"
/* The toolbar has retired the touch record; r4 is SYS. */
    ldrb r0, [r4, #0x2aa]
    cmp r0, #0
    movne r0, #0
    bleq prepare_zoom
    strb r0, [r4, #0x2aa]
    pop {r4, lr}
    b stock_windows_mark_dirty

.section .text.zoom_prepare, "ax"
.type prepare_zoom, %function
prepare_zoom:
    push {r4, lr}
    ldr r4, =0x40544e68
    bl stock_zoom_mode_check
    cmp r0, #0
    movne r0, #0
    popne {r4, pc}
    bl stock_timebase_period_load
    ldrb r0, [r4, #0x588]
    sub r0, r0, #1
    bl stock_zoom_index_set
    /* Both views use the same time origin. Start over the middle of the
     * current overview, including any horizontal pan made before entry. */
    add ip, r4, #0x570
    ldrd r0, r1, [ip]
    strd r0, r1, [ip, #8]
    mov r0, #1
    pop {r4, pc}
.ltorg

.section .text.zoom_limit, "ax"
/* Limit the lens to a finer scale than the displayed overview. */
    ldrb r2, [r1, #0x588]
