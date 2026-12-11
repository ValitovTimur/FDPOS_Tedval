/* Voltage statistics and pulse measurements for the first synchronous capture.
 * Output matches the stock twelve s64 fields (uV, mHz, ps and 0.01 percent).
 * The voltage of a sum/difference must be measured after pairing samples. */
#include "math_samples.h"

typedef unsigned int u32;
typedef long long s64;
typedef unsigned long long u64;

#define SYS 0x40544e68u
#define BYTE(n) (*(const volatile unsigned char *)(SYS + (n)))
#define HALF(n) (*(const volatile unsigned short *)(SYS + (n)))
#define WORD(n) (*(const volatile u32 *)(SYS + (n)))
#define RATE (*(const volatile u64 *)(SYS + 0x530))
#define ONE 65536

static s64 microvolts(s64 raw, int divisor)
{
    return (raw * 1000 + (raw < 0 ? -divisor : divisor) / 2) / divisor;
}

static u32 root(u64 n)
{
    u64 v = 0;
    for (u64 bit = 1ULL << 44; bit; bit >>= 2) {
        if (n >= v + bit) {
            n -= v + bit;
            v = (v >> 1) + bit;
        } else v >>= 1;
    }
    return v;
}

/* Split before multiplying. samples can reach 201000 and 10^15 * samples
 * would overflow even though the result fits at the slowest acquisition. */
static u64 duration(u64 rate, unsigned samples, unsigned cycles)
{
    u64 q = 1000000000000000ULL / rate, rem = 1000000000000000ULL % rate;
    return (q * samples + rem * samples / rate + cycles / 2) / cycles;
}

struct tally {
    s64 sum;
    u64 squares;
    unsigned high;
};

void math_measure_values(s64 *out)
{
    struct conversion c;
    struct window w;
    int a = BYTE(0x3e), b = BYTE(0x102), q = WORD(0x1c0), ydiv = HALF(0x20);
    int xdiv = HALF(0x1c), width = HALF(8);
    for (int j = 0; j < 12; j++) out[j] = 0;
    if ((!a && !b) || !q || (unsigned)q > 128 || !xdiv || !ydiv ||
        width < 3 || width > 1022 || !window_setup(&w, xdiv, BYTE(0x3c), 0)) return;

    /* Use the main timebase, including in Zoom. Clip to committed samples
     * before narrowing. A running Roll sweep may expose only a short prefix. */
    s64 left = w.position - w.step / 2, right = left + (width - 1) * w.step;
    if (left < w.first_q16) left = w.first_q16;
    if (right > w.end_q16) right = w.end_q16;
    if (left >= right) return;
    unsigned first = (left + ONE - 1) >> 16, end = (right + ONE - 1) >> 16;
    conversion_setup(&c, q, a, b, VIEW_NORMAL);

    /* A deeply magnified STOP window can lie entirely between two words.
     * Its trace is a linear segment, including a held final sample at the
     * boundary. Integrate that segment without inventing a pulse. */
    s64 lo, hi;
    if (first == end) {
        s64 base = math_weighted_sample(&c, first - 1);
        s64 delta = first < (unsigned)w.end ? math_weighted_sample(&c, first) - base : 0;
        s64 last = w.position + (width - 2) * w.step;
        lo = base + delta * (((unsigned)w.position & 65535) >> 4) / 4096;
        hi = base + delta * (((unsigned)last & 65535) >> 4) / 4096;
        if (hi < lo) { s64 swap = hi; hi = lo; lo = swap; }
    } else lo = hi = math_weighted_sample(&c, first);
    for (unsigned i = first + 1; i < end; i++) {
        s64 v = math_weighted_sample(&c, i);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
    }
    int div = q * ydiv;
    out[0] = microvolts(hi, div);
    out[1] = microvolts(lo, div);
    out[4] = -lo > hi ? out[1] : out[0];
    out[5] = out[0] - out[1];
    if (lo == hi) {
        out[2] = out[0];
        out[3] = lo < 0 ? -out[0] : out[0];
        return;
    }

    /* Normalize only for the square accumulator. 201000 * 2^46 < 2^64.
     * Keep full precision in the sum, offsets and peak measurements. */
    unsigned shift = 0;
    for (u64 peak = -lo > hi ? -lo : hi; peak >= (1u << 23); peak >>= 1) shift++;
    if (first == end) {
        s64 x = lo >> shift, y = hi >> shift;
        out[2] = microvolts((lo + hi) / 2, div);
        out[3] = microvolts((s64)root((u64)(x*x + x*y + y*y) / 3) << shift, div);
        return;
    }
    int mid = (int)((hi + lo) >> (shift + 1));
    int band = (int)((hi - lo) >> (shift + 5));
    int level = (math_weighted_sample(&c, first) >> shift) > mid;
    struct tally all = {0}, start = {0}, stop = {0};
    unsigned from = 0, to = 0, edges = 0;
    for (unsigned i = first; i < end; i++) {
        s64 raw = math_weighted_sample(&c, i);
        int v = (int)(raw >> shift);
        if (level ? v <= mid - band : v > mid + band) {
            level ^= 1;
            /* The first edge and every other edge after it enclose whole
             * cycles regardless of which polarity is seen first. */
            if (edges == 0) {
                from = i;
                start = all;
            } else if (!(edges & 1)) {
                to = i;
                stop = all;
            }
            edges++;
        }
        all.sum += raw;
        all.squares += (u64)((s64)v * v);
        all.high += level;
    }

    unsigned n = end - first;
    if (to) {
        n = to - from;
        all.sum = stop.sum - start.sum;
        all.squares = stop.squares - start.squares;
        unsigned high = stop.high - start.high, cycles = (edges - 1) / 2;
        u64 rate = RATE;
        if (rate >= 100 && rate <= 19000000000000ULL) {
            out[6] = (rate * cycles + n / 2) / n;
            out[7] = duration(rate, n, cycles);
            out[8] = duration(rate, high, cycles);
            out[9] = out[7] - out[8];
            out[10] = (high * 10000u + n / 2) / n;
            out[11] = 10000 - out[10];
        }
    }
    out[2] = microvolts(all.sum / n, div);
    out[3] = microvolts((s64)root(all.squares / n) << shift, div);
}

extern void stock_cursor_scale(unsigned kind, unsigned unused, s64 value,
                               s64 *digits, int *decimals, int *prefix);

/* The factory scaler leaves its output metadata unset from 10^14 ps (100 s).
 * Keep the full measurement in memory. Reduce only the M text to tenths of a
 * second, with the same omission of a trailing zero as stock value_si_scale. */
void measure_scale_safe(unsigned kind, unsigned unused, s64 value,
                        s64 *digits, int *decimals, int *prefix)
{
    if (kind < 8 || kind > 10 || value < 100000000000000LL) {
        stock_cursor_scale(kind, unused, value, digits, decimals, prefix);
        return;
    }
    unsigned tenths = ((u64)value + 50000000000ULL) / 100000000000ULL;
    *prefix = 4;
    *decimals = tenths % 10 != 0;
    *digits = *decimals ? tenths : tenths / 10;
}
