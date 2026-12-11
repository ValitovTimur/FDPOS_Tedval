/* The popup is painted into the existing Function layer's framebuffer.
 * r4 is the live Function origin x, r6 is its stock theme. The caller
 * restores r4-r11 on exit, so the final draw may reuse those registers. */
.syntax unified
.arm
.include "math_layout.inc"

.section .text.math_options, "ax"
.balign 4
.global math_options_draw
math_options_draw:
    push {r3, lr}
    movw r0, #POPUP_DX
    add r4, r4, r0
    ldr r0, =0x42e645b4
    ldrh r5, [r0]
    add r5, r5, #POPUP_DY
    ldr r0, [r6]
    bl stock_colour
    add r0, r4, #PANEL_GAP
    mov r1, r5
    movw r2, #(POPUP_W-PANEL_GAP)
    mov r3, #POPUP_H
    bl stock_fill_rect
    ldr r0, [r6, #4]
    bl stock_colour
    /* Centre the two-line title in the label column. */
    ldr r2, =math_label
    add r0, r4, #46
    add r1, r5, #30
    bl centered_text
    ldr r2, =0x42c2fe74 + 416   /* stock localized Function label */
    ldr r2, [r2]
    add r0, r4, #46
    add r1, r5, #48
    bl centered_text

    ldr r2, =display_label
    add r0, r4, #46
    add r1, r5, #(DISPLAY_Y + 6)
    bl centered_text

    ldr r7, =tiles
    ldr r8, =math_operation
    ldrb r8, [r8]
    mov r9, #0
.Ltile:
    cmp r9, #3
    bhs .Lvisibility_tile
    cmp r9, r8
    moveq r0, #1
    movne r0, #0
    b .Lpaint_tile
.Lvisibility_tile:
    sub r0, r9, #3
    bl trace_is_visible
.Lpaint_tile:
    str r0, [sp]
    cmp r0, #0
    ldrne r0, [r6, #16]        /* factory choice-button palette */
    ldreq r0, [r6, #12]
    bl stock_colour
    ldrh r0, [r7]
    ldrb r1, [r7, #2]
    add r10, r4, r0
    add r11, r5, r1
    mov r0, r10
    mov r1, r11
    ldrh r2, [r7, #4]
    ldrb r3, [r7, #3]
    bl stock_fill_rect
    ldr r0, [sp]
    cmp r0, #0
    ldrne r0, [r6, #4]
    ldreq r0, [r6, #20]
    bl stock_colour
    ldrh r0, [r7, #4]
    add r0, r10, r0, lsr #1
    add r1, r11, #6
    ldr r2, [r7, #8]
    bl centered_text
    add r7, r7, #12
    add r9, r9, #1
    cmp r9, #5
    blo .Ltile
    mov r0, r4
    mov r1, r5
    mov r2, r6
    bl math_label_options
    bl math_scale_label
    pop {r3, pc}

.global centered_text
centered_text:
    /* r0 = centre x, r1 = top y, r2 = string. */
    push {r0-r2,lr}
    mov r0, r2
    bl stock_text_width
    mov r3, r0
    pop {r0-r2,lr}
    sub r0, r0, r3, lsr #1
    b stock_plain_text

.ltorg
.balign 4
tiles:
    /* x, y, height, width, padding, string */
    .hword TILE_X
    .byte TILE_Y,TILE_H
    .hword TILE_W,0
    .word sum_label
    .hword TILE_X
    .byte TILE_LOWER_Y,TILE_LOWER_H
    .hword TILE_LEFT_W,0
    .word diff12_label
    .hword TILE_RIGHT_X
    .byte TILE_LOWER_Y,TILE_LOWER_H
    .hword TILE_X+TILE_W-TILE_RIGHT_X,0
    .word diff21_label
    .hword TILE_X
    .byte DISPLAY_Y,DISPLAY_H
    .hword TILE_LEFT_W,0
    .word ch1_label
    .hword TILE_RIGHT_X
    .byte DISPLAY_Y,DISPLAY_H
    .hword TILE_X+TILE_W-TILE_RIGHT_X,0
    .word ch2_label
display_label:  .asciz "Display"
ch1_label:      .asciz "CH1"
ch2_label:      .asciz "CH2"
sum_label:      .asciz "CH1+CH2"
diff12_label:   .asciz "CH1-CH2"
diff21_label:   .asciz "CH2-CH1"
