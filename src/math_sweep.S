/* Live Roll presents each one- or two-column strip from inside the acquisition
 * loop. The ordinary frame and its Math overlay run only when that loop exits. */
.syntax unified
.arm

.section .text.math_sweep_markers_hook,"ax"
    bl markers_and_math

.section .text.math_sweep_progress_hook,"ax"
    bl math_sweep_progress

.section .text.heat_sweep,"ax"
.balign 4
.global math_sweep_progress
.type math_sweep_progress, %function
math_sweep_progress:
    push {r4-r8, lr}
    ldr r4, =0x40544e68
    ldr r5, [r4, #0x700]        /* first column of the completed strip */
    bl 0x4003bf98               /* advance the factory sample/column counters */
    ldr r6, [r4, #0x700]        /* exclusive end; unchanged during pre-roll */
    cmp r6, r5
    bls .Ldone
    /* A hidden input still has a marker when Math is off. */
    ldr r7, =math_enabled
    ldrb r7, [r7]
    cmp r7, #0
    ldreq r0, =math_trace_hidden_mask
    ldrbeq r0, [r0]
    cmpeq r0, #0
    beq .Ldone
    ldrb r0, [r4, #0x652]
    cmp r0, #0
    bne .Ldone
    ldr r0, =0x42e68bc7
    ldrb r0, [r0]
    cmp r0, #0
    bne .Ldone

    ldrh r0, [r4, #8]
    subs r0, r0, #1             /* exclude the right grid border */
    bls .Ldone
    cmp r6, r0
    movhi r6, r0
    cmp r5, r6
    bhs .Ldone
    ldrh r0, [r4, #4]
    add r5, r5, r0
    add r5, r5, #1              /* first physical LCD column, inclusive */
    add r6, r6, r0              /* last physical LCD column, inclusive */
    cmp r7, #0
    beq .Leyes
    mov r0, r5
    mov r1, r6
    bl math_render_sweep_span

    ldrh r0, [r4, #4]
    add r0, r0, #128            /* label plus clearance for two hidden inputs */
    cmp r5, r0
    movls r0, r5
    movls r1, r6
    blls math_marker_strip
.Leyes:
    mov r0, r5
    mov r1, r6
    bl draw_hidden_eyes         /* restore ink after CH and M crossings */
    orrs r0, r0, r7
    beq .Ldone
    mov r0, r5
    ldrh r1, [r4, #6]
    mov r2, r6
    ldrh r3, [r4, #0xa]
    add r3, r3, r1              /* fb_present_rect uses an exclusive bottom */
    pop {r4-r8, lr}
    b 0x400343c4                /* copy just the completed strip to scanout */
.Ldone:
    pop {r4-r8, pc}
.ltorg
.size math_sweep_progress, . - math_sweep_progress
