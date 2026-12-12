/* One ARM BL at each site. All original arguments and return addresses survive. */
.syntax unified
.arm

.section .usb_setup,"ax",%progbits
    bl usb_snapshot_setup
.section .usb_touch_sample,"ax",%progbits
    b usb_touch_sample_hook

/* Within gt911_poll, r1/r2 hold the real contact coordinates and r4 its
 * state, after the physical read and clamp. Resume at the stock latch. */
.section .text.usb_touch_sample_hook,"ax",%progbits
usb_touch_sample_hook:
    orr r0, r1, r2, lsl #16
    orr r0, r0, r4, lsl #31
    bl usb_remote_sample
    mov r4, r0, lsr #31
    mov r1, r0, lsl #16
    mov r1, r1, lsr #16
    bic r2, r0, #0x80000000
    mov r2, r2, lsr #16
    ldr r0, =0x42e68bb0
    b 0x40049958
    .ltorg

.section .usb_snapshot_tx,"ax",%progbits
    bl usb_snapshot_tx
.section .usb_snapshot_reset,"ax",%progbits
    bl usb_snapshot_misc
.section .usb_snapshot_stall,"ax",%progbits
    bl usb_snapshot_stall_check
.section .usb_snapshot_frame,"ax",%progbits
    bl usb_snapshot_frame_complete

.section .text.usb_snapshot_frame_complete,"ax",%progbits
.global usb_snapshot_frame_complete
.type usb_snapshot_frame_complete,%function
usb_snapshot_frame_complete:
    push {r4,lr}
    ldr r4,=0x4003cf58       /* Main loop's original ui_frame_update. */
    blx r4
    pop {r4,lr}
    b usb_snapshot_poll
.size usb_snapshot_frame_complete,.-usb_snapshot_frame_complete
