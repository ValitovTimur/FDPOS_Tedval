/* The seven packed stock fonts from fonts_init (0x4002ccd8) have a
 * width-byte row of glyph separators before their pixel rows. Only the
 * metric builder consumes row zero. Pixel drawing starts at row one.
 * build-math.py packs 0/100 separators losslessly to one bit per column.
 * This substitutes the stock ldrb r2,[sb] in font_metrics_build. Both scratch
 * registers are overwritten by the stock loop, and its cmp sets flags anew. */
.syntax unified
.arm
.section .text.font_metric_hook,"ax"
    b read_separator

.section .text.font_metrics,"ax"
.balign 4
read_separator:
    ldr r2, =0x4006ddec          /* first packed atlas */
    cmp r4, r2
    blo original_byte
    ldr r2, =0x400836E8          /* next numeric atlas retains stock separator bytes */
    cmp r4, r2
    bhs original_byte
    sub r2, sl, #4               /* column within the stock separator row */
    add r3, r4, r2, lsr #3
    ldrb r3, [r3, #4]
    and r2, r2, #7
    lsr r3, r3, r2
    and r2, r3, #1
    b stock_metric_test
original_byte:
    ldrb r2, [sb]
    b stock_metric_test
.ltorg

.section .rodata.separators0,"a"
.incbin "font0.bits"
.section .rodata.separators1,"a"
.incbin "font1.bits"
.section .rodata.separators2,"a"
.incbin "font2.bits"
.section .rodata.separators3,"a"
.incbin "font3.bits"
.section .rodata.separators4,"a"
.incbin "font4.bits"

.section .rodata.separators5,"a"
.incbin "font5.bits"

.section .rodata.separators6,"a"
.incbin "font6.bits"
