/* The factory CAP file stores one unsigned, downward ordinate per selected
 * column. Its generator independently sets playback frequency, gain and offset. */
#include "math_samples.h"

typedef unsigned short u16;
typedef long long s64;
typedef unsigned long long u64;

#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile unsigned char *)(SYS + (off)))
#define HALF(off) (*(const volatile u16 *)(SYS + (off)))
#define WORD(off) (*(const volatile unsigned *)(SYS + (off)))
#define CAP_WORD(off) (*(volatile unsigned *)(SYS + 0x3da530u + (off)))
#define CAP_DATA __attribute__((section(".text.capture_output_data")))
#define ONE 65536

/* After loading both CAP files, reserve the first free stock ID and let the
 * factory append to its first empty record. A full table otherwise falls
 * through its search and writes to an undefined slot. Account for orphaned
 * data IDs as well as the visible index after an interrupted save. */
CAP_DATA int capture_output_allocate(void)
{
    volatile u16 *used = (volatile u16 *)(SYS + 0x8924);
    const volatile u16 *index = (const volatile u16 *)(SYS + 0xfa6);
    const volatile u16 *record = (const volatile u16 *)(SYS + 0xd744);
    unsigned slots = HALF(0x758), entries = HALF(0xfa0), stride = CAP_WORD(0x14);
    if (slots < 2 || slots > 500 || entries >= slots - 1 ||
        stride < 4 || stride > 950 || CAP_WORD(8) < CAP_WORD(4) ||
        CAP_WORD(8) - CAP_WORD(4) > stride - 4) return 0;
    for (unsigned i = 0; i < slots; i++) used[i] = 0;
    for (unsigned i = 0; i < entries; i++) {
        unsigned id = index[i];
        if (id >= slots) return 0;
        used[id] = 1;
    }
    int free_record = 0;
    /* FAT reads/writes stride*slots BYTES. Record addressing uses a stride
     * in halfwords. Only the first floor(slots/2) records persist on disk. */
    for (unsigned i = 0; i < slots / 2; i++, record += stride) {
        unsigned id = ((record[0] & 255) << 8) | (record[1] & 255);
        if (!id) free_record = 1;
        else if (id < slots) used[id] = 1;
    }
    if (!free_record) return 0;
    for (unsigned id = 1; id < slots; id++) {
        if (used[id]) continue;
        *(volatile u16 *)(SYS + 0xf9c) = (u16)id;
        return 1;
    }
    return 0;
}

/* Integrate each screen column over paired samples from the frozen segment.
 * For a timebase finer than one sample, linearly interpolate the result. */
static CAP_DATA int column_mean(const struct window *w, const struct conversion *c,
                                s64 position, s64 *value)
{
    if (w->step < ONE) {
        if (position < w->first_q16 || position >= w->end_q16) return 0;
        unsigned i = (unsigned)(position >> 16);
        s64 v = math_weighted_sample(c, i);
        if (i + 1 < (unsigned)w->end)
            v += (math_weighted_sample(c, i + 1) - v) * ((unsigned)position & 65535) / ONE;
        *value = v;
        return 1;
    }
    s64 left = position - w->step / 2, right = left + w->step;
    if (left < w->first_q16) left = w->first_q16;
    if (right > w->end_q16) right = w->end_q16;
    if (left >= right) return 0;
    unsigned first = (unsigned)((left + ONE - 1) >> 16);
    unsigned end = (unsigned)((right + ONE - 1) >> 16);
    if (first >= end) return 0;
    s64 total = 0;
    for (unsigned i = first; i < end; i++)
        total += math_weighted_sample(c, i);
    *value = total / (end - first);
    return 1;
}

CAP_DATA int capture_output_math(void)
{
    volatile u16 *out = (volatile u16 *)(SYS + 0x3da548u);
    unsigned left = CAP_WORD(4), right = CAP_WORD(8);
    unsigned width = HALF(8), xdiv = HALF(0x1c), q = WORD(0x1c0);
    unsigned stride = CAP_WORD(0x14);  /* four header halfwords per record */
    unsigned count = 0;
    CAP_WORD(0xc) = 0;
    if (width > 1022 || left >= right || right > width || stride < 4 ||
        right - left > stride - 4 || !xdiv || !q || q > 128) return 0;

    unsigned ch1 = BYTE(0x3e), ch2 = BYTE(0x102);
    if (!ch1 && !ch2) {
        /* The scope also draws M = 0 without an acquisition in this state. */
        count = right - left;
        if (count < 2) return 0;
        for (unsigned i = 0; i < count; ++i) out[i] = 32768;
        CAP_WORD(0xc) = count;
        return 1;
    }

    struct conversion c;
    struct window w;
    if (!window_setup(&w, xdiv, 1, 0)) return 0;
    conversion_setup(&c, q, ch1, ch2, VIEW_NORMAL);

    /* A handle at x=left is drawn at plot_left+left. The common projector
     * sets w.position at plot_left+1. The right edge is exclusive. */
    s64 start = w.position + ((int)left - 1) * w.step;
    s64 low = 0, high = 0;
    /* Two passes avoid a large temporary buffer on the instrument's stack.
     * Normalizing the measured electrical signal preserves shape even if the
     * Math display is zoomed vertically or entirely outside the viewport. */
    for (unsigned pass = 0; pass < 2; pass++) {
        s64 pos = start;
        count = 0;
        for (unsigned x = left; x < right; x++, pos += w.step) {
            s64 v;
            if (!column_mean(&w, &c, pos, &v)) continue;
            if (!pass) {
                if (!count || v < low) low = v;
                if (!count || v > high) high = v;
            } else {
                u64 span = (u64)(high - low);
                out[count] = span ? (u16)(((u64)(high - v) * 65535 + span / 2) / span) : 32768;
            }
            count++;
        }
        if (count < 2) return 0;
    }
    CAP_WORD(0xc) = count;
    return 1;
}
