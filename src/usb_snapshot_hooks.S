/* One ARM BL at each site. All original arguments and return addresses survive. */
.syntax unified
.arm

.section .usb_setup,"ax",%progbits
    bl usb_snapshot_setup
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
