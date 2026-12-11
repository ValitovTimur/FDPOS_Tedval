/* Function layer touch: the stock button helper reads the original press
 * coordinates at offsets 4/6 even on release. Use those same coordinates
 * for both Math controls and the popup, keeping the stock tap semantics. */
.syntax unified
.arm
.include "math_layout.inc"

.section .text.math_touch, "ax", %progbits
.balign 4
.global math_touch
.type math_touch, %function
math_touch:
    push {r4-r6, lr}
    ldr r4, =0x42e68bb0          /* native touch record */
    ldr r5, =math_enabled        /* enabled, popup open, operation */
    ldr r3, =0x42e645b2          /* Function window's screen x and y */
    ldrh r0, [r4, #4]
    ldrh r2, [r3]
    sub r0, r0, r2               /* x from the left of Function */
    ldrh r1, [r4, #6]
    ldrh r2, [r3, #2]
    sub r1, r1, r2
    sub r1, r1, #POPUP_DY        /* same y basis for panel and controls */
    ldrb r2, [r4, #12]
    ldrb r6, [r5, #1]
    cmp r2, #2                   /* native completed tap */
    bne .Lpopup
    .if POPUP_DY != CONTROL_Y0 + 1
    .error "Math control row and popup must start at the same touch y"
    .endif
    cmp r1, #(CONTROL_Y1 - CONTROL_Y0 - 1)
    bhs .Lpopup
    sub r3, r0, #TOGGLE_X0
    sub r3, r3, #1              /* both control bounds are exclusive */
    cmp r3, #(TOGGLE_X1 - TOGGLE_X0 - 1)
    bhs .Larrow
    ldrb r3, [r5]
    eor r3, r3, #1
    strb r3, [r5]
    cmp r3, #0
    blne math_init_display
    bl math_selector_reset       /* each Math enable starts with the physical CH selector */
    b .Lredraw

.Larrow:
    sub r3, r3, #(ARROW_X0 - TOGGLE_X0)
    cmp r3, #(ARROW_X1 - ARROW_X0 - 1)
    bhs .Lpopup
    cmp r6, #0                  /* close the full branch from either depth */
    moveq r6, #1
    movne r6, #0
    strb r6, [r5, #1]
    b .Lredraw

.Lpopup:
    cmp r6, #0
    beq .Lstock
    movw r3, #POPUP_DX
    sub r0, r0, r3
    movw r3, #POPUP_W
    cmp r0, r3
    bhs .Loutside
    cmp r6, #2
    movne r3, #POPUP_H
    movweq r3, #LABEL_BOTTOM
    cmp r1, r3
    bhs .Loutside

    mov r3, #0                  /* prevent native outside-to-close */
    strb r3, [r4, #12]          /* includes the empty panel margins */
    cmp r2, #2
    bne .Lreturn
    cmp r0, #PANEL_GAP          /* never dispatch through the vertical gap */
    blo .Lreturn
    cmp r1, #POPUP_H
    bhs .Lchoice
    cmp r1, #LABEL_ROW
    blo .Ltiles
    eor r6, r6, #3              /* 1 = Math, 2 = Math with label choices */
    strb r6, [r5, #1]
    b .Ldirty
.Lchoice:
    sub r0, r0, #CHOICE_X
    movw r3, #CHOICE_W
    cmp r0, r3
    bhs .Lreturn
    subs r1, r1, #CHOICE_TOP
    blo .Lreturn
    mov r0, #CHOICE_PITCH
    udiv r2, r1, r0
    cmp r2, #5
    bhs .Lreturn
    mls r1, r0, r2, r1
    cmp r1, #CHOICE_H
    bhs .Lreturn
    ldr r0, =math_label_variant
    strb r2, [r0]
    b .Ldirty
.Ltiles:
    sub r0, r0, #TILE_X
    movw r3, #TILE_W
    cmp r0, r3
    bhs .Lreturn
    sub r3, r1, #DISPLAY_Y
    cmp r3, #DISPLAY_H
    bhs .Loperation
    cmp r0, #TILE_LEFT_W
    beq .Lreturn
    movlo r0, #0
    movhi r0, #1
    bl trace_toggle_visibility
    b .Lreturn
.Loperation:
    sub r3, r1, #TILE_Y
    cmp r3, #TILE_H
    movlo r2, #0                /* sum */
    blo .Lselect
    sub r1, r1, #TILE_LOWER_Y
    cmp r1, #TILE_LOWER_H
    bhs .Lreturn
    cmp r0, #TILE_LEFT_W
    beq .Lreturn                /* one-pixel divider */
    movlo r2, #1                /* CH1 - CH2 */
    movhi r2, #2                /* CH2 - CH1 */
.Lselect:
    strb r2, [r5, #2]
.Ldirty:
    bl stock_windows_mark_dirty /* the generic path was consumed above */
.Lreturn:
    pop {r4-r6, pc}

.Loutside:
    /* Let a tap on another Function row or outside both panels proceed
     * normally, closing the popup and repainting the exposed waveform. */
    cmp r2, #2
    bne .Lstock
    mov r0, #0
    strb r0, [r5, #1]
.Lredraw:
    bl stock_windows_mark_dirty
.Lstock:
    pop {r4-r6, lr}
    b stock_function_touch_group
.size math_touch, . - math_touch
.ltorg
