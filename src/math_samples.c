/* Stock 20250619. A complete Y(t) capture segment supplies both operands. */
#include "math_samples.h"

typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef long long s64;
typedef unsigned long long u64;

#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile u8 *)(SYS + (off)))
#define HALF(off) (*(const volatile u16 *)(SYS + (off)))
#define WORD(off) (*(const volatile u32 *)(SYS + (off)))
#define QWORD(off) (*(const volatile u64 *)(SYS + (off)))
#define SAMPLE_CODE(name) __attribute__((section(".text.math_samples." name), noinline))
#define SAMPLE_DATA __attribute__((section(".data.math_samples")))
#define FRACTION 65536
#define CAPACITY 201000u

static const volatile u16 *const channel1 = (const volatile u16 *)0x42ac7cf4u;
static const volatile u16 *const channel2 = (const volatile u16 *)0x42b29f44u;

extern u8 math_operation;
extern void math_plot_column(int x, int min_up, int max_up, void *context);
u32 math_scale_uv SAMPLE_DATA = 0;

SAMPLE_CODE("A") void math_init_scale(void)
{
    if (math_scale_uv) return;
    u32 ch1 = WORD(0x50), ch2 = WORD(0x110);
    math_scale_uv = BYTE(0x102) && (!BYTE(0x3e) || ch2 > ch1) ? ch2 : ch1;
}

/* measure_channel (0x40032e0c) uses Q6, electrical zero and probe-scaled
 * uV/div. The common pixels/div cancels when expressed in M pixels. The
 * Q6 buffers already include calibration, coupling and digital gain. */
SAMPLE_CODE("D") s64 math_weighted_sample(const struct conversion *c, u32 index)
{
    return (s64)(int)channel1[index] * c->weight1
         + (s64)(int)channel2[index] * c->weight2 - c->baseline;
}

static inline int pixels(s64 value, s64 divisor)
{
    return (int)((value >= 0 ? value + divisor / 2 : value - divisor / 2) / divisor);
}

struct channel_calibration {
    u32 gain;
    int zero;
};

struct channel_calibration math_capture_calibration[2]
    __attribute__((section(".data.math_capture"))) = {{~0u, 0}, {0, 0}};

SAMPLE_CODE("B") void conversion_setup(struct conversion *c, int q,
                                              int ch1, int ch2, int view)
{
    /* A completed first segment or sweep owns its vertical calibration until
     * those words are replaced. A drag and a missed trigger change live
     * offsets without refreshing the data, even in RUN. Saved waveforms carry
     * their own committed calibration. Use it also before the first capture. */
    unsigned gain1 = math_capture_calibration[0].gain;
    unsigned gain2 = math_capture_calibration[1].gain;
    int zero1 = math_capture_calibration[0].zero;
    int zero2 = math_capture_calibration[1].zero;
    if (gain1 == ~0u || BYTE(0x665)) {
        gain1 = WORD(0x58);
        gain2 = WORD(0x118);
        zero1 = (int)WORD(0x64);
        zero2 = (int)WORD(0x124);
    }
    /* All stock scales are integer mV/div. Using mV removes the common 1000
     * without losing any precision, even at 2 mV/div or with a x100 probe. */
    c->weight1 = ch1 ? (int)(gain1 / 1000) : 0;
    c->weight2 = ch2 ? (int)(gain2 / 1000) : 0;
    if (view == VIEW_DETAIL) {
        c->weight1 *= 2;
        c->weight2 *= 2;
    }
    u8 op = math_operation;
    if (op == 1) c->weight2 = -c->weight2;
    if (op == 2) c->weight1 = -c->weight1;
    c->baseline = ((s64)zero1 * c->weight1 + (s64)zero2 * c->weight2) * q;
    c->divisor = (s64)(math_scale_uv / 1000) * (view ? 3 * q : q);
}

SAMPLE_CODE("C") int window_setup(struct window *w, int xdiv, int stopped, int detail)
{
    /* SYS+0x530 is the rate of the Q6 arrays in mHz. acquisition_timing_setup
     * exits before modifying it under STOP. At 5 ns/div stock resamples up to
     * an effective 19 Gsample/s (timebase rows 950 MHz x20 or 475 MHz x40).
     * The stock horizontal delay stores
     * one SYS+0x590 unit per pixel of drag; divide it by pixels/div. */
    u64 rate = QWORD(0x530), time_div = detail ? QWORD(0x5a0) : QWORD(0x590);
    u32 first = WORD(0x2c4), count = WORD(0x454), center = WORD(0x38c);
    if (!rate || rate > 19000000000000ULL || !time_div || time_div > 50000000000000ULL ||
        first >= CAPACITY || !count || count > CAPACITY - first ||
        center < first || center >= first + count) return 0;
    u64 columns_per_ksec = (1000000000000000ULL / time_div) * (unsigned)xdiv;
    s64 step = (s64)((rate * FRACTION + columns_per_ksec / 2) / columns_per_ksec);
    if (step <= 0) return 0;

    /* The normal acquisition owns the whole segment. A running slow sweep
     * publishes only its completed prefix in SYS+0x6fc. */
    if (BYTE(0x28) && !stopped && WORD(0x6fc) < count)
        count = WORD(0x6fc);
    if (!count) return 0;

    s64 position = (s64)center * FRACTION + (1 - (int)HALF(0x0c)) * step;
    /* The factory CH projector (0x4003c158) compares the last committed H
     * with the requested H even in RUN. A held drag or missing trigger can
     * leave the previous samples on screen until the next acquisition. */
    s64 acquisition_delay = (s64)QWORD(0x5e0);
    s64 delay = acquisition_delay - (s64)(detail ? QWORD(0x578) : QWORD(0x570));
    if (delay) {
        /* Split before multiplying to keep the longest timebase in range. */
        s64 whole = delay / (s64)time_div;
        s64 rem = delay - whole * (s64)time_div;
        int subpixel = (int)(rem * 256 / (s64)time_div);
        position += whole * step + subpixel * step / 256;
    }
    w->position = position;
    w->step = step;
    w->first_q16 = (s64)first * FRACTION;
    w->end = (int)(first + count);
    w->end_q16 = (s64)w->end * FRACTION;
    return 1;
}

static SAMPLE_CODE("D") int column_range(const struct conversion *c, const struct window *w,
                                         s64 position, s64 *minimum, s64 *maximum)
{
    s64 step = w->step, first_q16 = w->first_q16, end_q16 = w->end_q16;
    int end = w->end;
    s64 low, high;
    if (step < FRACTION) {
        /* Between samples, interpolate the already computed Math values. */
        if (position < first_q16 || position >= end_q16) return 0;
        int index = (int)(position >> 16);
        low = math_weighted_sample(c, (u32)index);
        if (index + 1 < end) {
            unsigned fraction = ((u32)position & 65535) >> 4;
            low += (math_weighted_sample(c, (u32)index + 1) - low) * fraction / 4096;
        }
        high = low;
    } else {
        /* Half-open time buckets collect extrema AFTER pairwise arithmetic.
         * Even a short pulse anywhere within a pixel contributes. */
        s64 left = position - step / 2;
        s64 right = left + step;
        if (right <= first_q16 || left >= end_q16) return 0;
        /* Clip before narrowing: at the slowest STOP timebase an offscreen
         * bucket may be several billion recorded samples from the trigger. */
        if (left < first_q16) left = first_q16;
        if (right > end_q16) right = end_q16;
        int start = (int)((left + FRACTION - 1) >> 16);
        int stop = (int)((right + FRACTION - 1) >> 16);
        if (stop <= start) return 0;
        low = high = math_weighted_sample(c, (u32)start);
        for (int i = start + 1; i < stop; ++i) {
            s64 value = math_weighted_sample(c, (u32)i);
            if (value < low) low = value;
            if (value > high) high = value;
        }
    }
    *minimum = low;
    *maximum = high;
    return 1;
}

/* Stock 0x4005ddd4 adds this pedestal to each pixel's hit count. Live
 * Roll has a separate constant pedestal (0x4005df5c), even at 0% light. */
SAMPLE_CODE("A") unsigned math_light_base(void)
{
    if (BYTE(0x28) && !BYTE(0x3c)) return 16;
    unsigned light = BYTE(0x654), root = 0;
    if (light > 100) light = 100;
    while ((root+1)*(root+1) <= light) ++root;
    return 2 + root * light * 22 / 1000;
}

/* The thin solid plot stores extrema, not a histogram. Give every stroke
 * the same weight on the stock 0..63 ramp. At the factory 50% the base
 * is 9; level 46 reproduces the label's RGB565 (23,30,10) exactly. */
SAMPLE_CODE("A") unsigned math_trace_ink(void)
{
    unsigned level = 37 + math_light_base();
    return ((level >> 1) << 11) | (((level * 30 + 23) / 46) << 5)
          | ((level * 10 + 23) / 46);
}

/* Match the factory 0xccffffff veil in the Zoom overview. Each nonzero
 * RGB565 component is expanded to the top of its 8-bit bin, then blended. */
static unsigned veil(unsigned v, unsigned shift)
{
    unsigned rgb = ((v + 1) << shift) - 1;
    return ((4 * rgb + 255) / 5) >> shift;
}

SAMPLE_CODE("A") unsigned math_veiled_ink(unsigned ink)
{
    return (veil(ink >> 11, 3) << 11) | (veil(ink >> 5 & 63, 2) << 5)
          | veil(ink & 31, 3);
}

_Static_assert(__builtin_offsetof(struct plot_context, ink) == 40, "math_render.S INK");
__attribute__((section(".text.heat_brown")))
void math_samples_range(struct plot_context *context, int first, int last)
{
    int width = HALF(8), origin = HALF(4)+1, xdiv = HALF(0x1c);
    int q = (int)WORD(0x1c0), stopped = BYTE(0x3c);
    if (!math_scale_uv || width < 3 || width > 1022 || !xdiv || q <= 0 || q > 128) return;

    context->ink = math_trace_ink();
    int ch1 = BYTE(0x3e), ch2 = BYTE(0x102);
    if (!ch1 && !ch2) {
        for (int x = first; x <= last; ++x)
            math_plot_column(x, 0, 0, context);
        return;
    }

    struct conversion c;
    struct window w;
    conversion_setup(&c, q, ch1, ch2, context->view);
    if (!c.divisor || !window_setup(&w, xdiv, stopped, context->view == VIEW_DETAIL)) return;
    int start = first > origin ? first - 1 : first;
    s64 position = w.position + (start-origin)*w.step;
    for (int x = start; x <= last; ++x, position += w.step) {
        s64 low, high;
        if (!column_range(&c, &w, position, &low, &high)) continue;
        int a = pixels(low, c.divisor);
        int b = low == high ? a : pixels(high, c.divisor);
        if (x == first-1) {
            context->previous_x = x;
            context->previous_top = context->zero - b;
            context->previous_bottom = context->zero - a;
        } else {
            math_plot_column(x, a, b, context);
        }
    }
}


SAMPLE_CODE("A") void math_samples_render(struct plot_context *context)
{
    int first = HALF(4) + 1;
    math_samples_range(context, first, first + HALF(8) - 2);
}
