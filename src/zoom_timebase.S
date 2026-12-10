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

/* Keep the stock entry callable from ARM; its compact painter shares the
 * actual two border positions with the touch classifier. */
.section .text.zoom_lens_entry, "ax"
    b draw_zoom_lens

/* Pan from the press position using this pane's time per screen pixel.
 * Moving the overview lens right scrolls the detail trace left. Dragging
 * either waveform grid moves the signal with the finger. */
.section .text.plot_pan, "ax"
.global plot_pan_from
.type plot_pan_from, %function
plot_pan_from:
    push {r4,lr}
    ldr ip, =0x405453d8          /* full-grid delay, SYS + 0x570 */
    add r3, ip, #0x20            /* full/overview time per pixel */
    cmp r2, #2                   /* VIEW_DETAIL */
    addeq r3, r3, #0x10          /* detail time per pixel */
    cmp r2, #0                   /* VIEW_NORMAL */
    addne ip, ip, #8             /* both Zoom gestures change detail delay */
    cmp r2, #1                   /* VIEW_OVERVIEW */
    rsbne r1, r1, #0
    ldrd r2, r3, [r3]
    mul r3, r1, r3
    umull lr, r4, r1, r2
    add r4, r4, r3
    cmp r1, #0
    sublt r4, r4, r2            /* sign extend dx through the 64-bit product */
    ldrd r2, r3, [r0]
    subs r2, r2, lr
    sbc r3, r3, r4
    strd r2, r3, [ip]
    pop {r4,pc}
.ltorg

/* Consolidate the native 13-target baseline table. r4 = SYS, r6 = drag
 * record. Each original signed word or halfword is extended to int64.
 * The stock routine resumes by timestamping the press at 0x40054810. */
.section .text.zoom_press, "ax"
    ldrb ip, [r6]
    cmp ip, #0
    beq 0x40054810
    cmp ip, #6
    bhi .Lcursor_or_xy
    add r0, r4, #0x570
    ldrb r1, [r4, #0x2aa]
    /* 2, 5 and 6 always save the zoom offset; 1, 3 and 4 follow split. */
    cmp r1, #0
    bne .Lzoom_delay
    cmp ip, #2
    beq .Lzoom_delay
    cmp ip, #4
    bls .Lsave_delay
.Lzoom_delay:
    add r0, r0, #8
.Lsave_delay:
    ldrd r2, r3, [r0]
    strd r2, r3, [r6, #8]
    cmp ip, #2
    bls 0x40054810
    tst ip, #1
    ldrne r2, [r4, #0x60]       /* odd targets are CH1 */
    ldreq r2, [r4, #0x120]
    asr r3, r2, #31
    strd r2, r3, [r6, #16]
    cmp ip, #4
    bhi 0x40054810
    sub ip, ip, #3
    ldrb r1, [r4, #0x27c]
    cmp ip, r1
    bne 0x40054810
    movw r0, #0x27e
    ldrsh r2, [r4, r0]
    asr r3, r2, #31
    strd r2, r3, [r6, #24]
    b 0x40054810
.Lcursor_or_xy:
    cmp ip, #13
    bhi 0x40054810
    ldreq r0, [r4, #0x120]
    asreq r1, r0, #31
    strdeq r0, r1, [r6, #16]
    ldreq r2, [r4, #0x60]
    beq .Lsave_word
    cmp ip, #11
    addlo r0, r4, #0x800
    sublo r1, ip, #5
    ldrhs r0, =0x4091f39c       /* SYS + 0x3da534 */
    subhs r1, ip, #11
    ldr r2, [r0, r1, lsl #2]
.Lsave_word:
    asr r3, r2, #31
    strd r2, r3, [r6, #8]
    b 0x40054810
.ltorg
