/* Keep the stock 24 signed halfwords strictly physical. The merged list also
 * remembers the positions of M entries while Math is switched off. */
#include "measure_order.h"

typedef unsigned char u8;
typedef unsigned short u16;
#define NATIVE ((volatile u16 *)0x405456e8u)
#define COUNTS ((volatile u8 *)0x40545668u)
extern u8 math_enabled;
signed char measure_order[36] __attribute__((section(".data.measure_order"))) = {0};

/* Stock loads and the factory initializer can replace the physical list
 * without calling measure_toggle. Restore its exact order around any M slots. */
void measure_sync(void)
{
    int used = 0, physical = 0, ch2 = 0;
    for (int i = 0; i < 36; ++i) {
        int id = measure_id(i);
        if (id <= 12) {
            if (physical == 24) continue;
            unsigned v = NATIVE[physical];
            if (!v || (u16)(v + 12) > 24) continue;
            id = v;
            ++physical;
            ch2 += v > 12;
        }
        measure_order[used++] = id;
    }
    while (used < 36) measure_order[used++] = 0;
    COUNTS[0] = physical - ch2;
    COUNTS[1] = ch2;
}

void measure_toggle(int id)
{
    if (!id || (unsigned)(id + 12) > 36) return;
    measure_sync();
    int n = 0, physical = 0;
    for (int i = 0; i < 36; ++i) {
        int v = measure_id(i);
        if (!v) break;
        if (v == id) { id = 0; continue; }
        measure_order[n++] = v;
    }
    if (id && n < 36) measure_order[n++] = id;
    if (n < 36) measure_order[n] = 0;
    for (int i = 0; i < n; ++i) {
        int v = measure_id(i);
        if (v <= 12 && physical < 24) NATIVE[physical++] = v;
    }
    while (physical < 24) NATIVE[physical++] = 0;
    measure_sync();
}

int measure_visible(signed char *dst)
{
    measure_sync();
    int n = 0;
    for (int i = 0; i < 36; ++i) {
        int id = measure_id(i);
        if (!id) break;
        if (id <= 12 || math_enabled) {
            if (dst) dst[n] = id;
            ++n;
        }
    }
    return n;
}

/* A legacy writer can carry the previous sector's tail along with new
 * native settings. Reject a mismatched physical subsequence, duplicates
 * or torn records and fall back only to the native order. */
void measure_restore(const u8 *saved)
{
    int n = 0;
    if (saved) {
        unsigned physical = 0;
        for (; n < 36 && saved[n]; ++n) {
            int id = (saved[n] ^ 128) - 128;
            if ((unsigned)(id + 12) > 36) goto invalid;
            for (int j = 0; j < n; ++j)
                if (saved[j] == saved[n]) goto invalid;
            if (id <= 12 && (physical == 24 || NATIVE[physical++] != (u16)id)) goto invalid;
        }
        if (physical < 24 && NATIVE[physical]) goto invalid;
        for (int j = n; j < 36; ++j)
            if (saved[j]) goto invalid;
        for (int j = 0; j < n; ++j) measure_order[j] = saved[j];
    }
    goto finish;
invalid:
    n = 0;
finish:
    while (n < 36) measure_order[n++] = 0;
    measure_sync();
}
