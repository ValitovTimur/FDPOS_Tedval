/* All hook addresses are within the verified stock 20250619 application. */
.syntax unified
.arm

.section .text.usb_selector_open_hook, "ax"
    b usb_selector_open

.section .text.usb_selector_paint_hook, "ax"
    b usb_selector_paint_body

.section .text.usb_selector_touch_hook, "ax"
    bl usb_selector_touch

.section .text.usb_selector_exit_hook, "ax"
    bl usb_selector_exit

.section .text.usb_selector_paint_body, "ax"
usb_selector_paint_body:
    /* The USB window has drawn its stock title, touch target and Return
     * bar into the active surface, including during the opening animation. */
    ldr r4, =usb_selector_storage
    ldrb r4, [r4]
    cmp r4, #0
    bne .Lstock_picture
    bl usb_selector_draw_choices
    b 0x40029eb0                /* original painter epilogue */
.Lstock_picture:
    ldr r4, =0x4002a7dc         /* original literal load at 0x40029db0 */
    ldr r4, [r4]
    b 0x40029db4                /* draw original monitor illustration */
.ltorg
