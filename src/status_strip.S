/* Stock window 3 draws seven 130x44 tiles at a pitch of 134. Its
 * background is the black framebuffer clear. Function can now cover the
 * four rows below the grid and the vertical gaps between these tiles. */
.syntax unified
.arm
.equ TILE_WIDTH,   130
.equ TILE_HEIGHT,   44
.equ GAP,            4
.equ PITCH,        TILE_WIDTH + GAP
.equ GAPS,           6

.section .text.status_strip_hook, "ax"
    b draw_status_strip

.section .text.status_strip, "ax"
.balign 4
draw_status_strip:
    push {r4-r6, lr}
    ldr r0, =0x42e64550          /* window 3: x, y (tile top is y + 3) */
    ldrh r4, [r0]
    ldrh r5, [r0, #2]
    mov r0, #0
    bl stock_colour
    bl restore_panel_margins

    mov r0, r4
    sub r1, r5, #1              /* first row below the grid border */
    movw r2, #(GAPS * PITCH + TILE_WIDTH)
    mov r3, #4
    bl stock_fill_rect

    add r4, r4, #TILE_WIDTH
    add r5, r5, #3
    mov r6, #GAPS
.Lgap:
    mov r0, r4
    mov r1, r5
    mov r2, #GAP
    mov r3, #TILE_HEIGHT
    bl stock_fill_rect
    add r4, r4, #PITCH
    subs r6, r6, #1
    bne .Lgap

    pop {r4-r6, lr}
    b stock_status_bar_draw
.ltorg
