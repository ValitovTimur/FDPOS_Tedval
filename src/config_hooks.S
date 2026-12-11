/* FNIRSI stores five 4 KiB configurations in SPI flash. The stock field
 * list occupies the first 317 bytes. The optional 8-byte label setting
 * precedes the final 16-byte Math v1 record at SLOT_EXTENSION. */
.syntax unified
.arm

.equ SLOT_EXTENSION, 0x408a526c + 0xff0
.equ ACTIVE_SLOT,    0x40545628

.section .text.config_defaults_hook,"ax"
    b config_defaults
.section .text.config_save_hook,"ax"
    bl config_save_fields

/* With an out-of-range slot, the original jump tables fall through with
 * an undefined flash address. Their frames already exist at these sites. */
.section .text.config_save_invalid_hook,"ax"
    pophi {r4, pc}
.section .text.config_load_invalid_hook,"ax"
    bhi config_load_return
.section .text.config_load_hook,"ax"
    b config_load_fields

.section .text.slot_config,"ax"
.balign 4
config_defaults:
    push {r4, lr}
    bl math_config_defaults
    pop {r4, lr}
    b stock_init_state_blocks

config_save_fields:
    push {r4, lr}
    bl stock_slot_fields
    pop {r4, lr}
    ldr r0, =SLOT_EXTENSION
    ldr r1, =ACTIVE_SLOT
    ldrb r1, [r1]
    b math_config_store

config_load_fields:
    /* persistence_read returned zero on success. A failed transfer can
     * leave part of the shared staging page from the previous operation. */
    cmp r0, #0
    bne config_load_return
    bl stock_serializer_decode
    bl stock_slot_fields
    ldr r0, =SLOT_EXTENSION
    ldr r1, =ACTIVE_SLOT
    ldrb r1, [r1]
    bl math_config_load
config_load_return:
    add sp, sp, #4
    pop {pc}
.ltorg
