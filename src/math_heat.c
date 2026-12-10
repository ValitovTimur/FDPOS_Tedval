/* Native Math colour temperature. Stock 20250619 builds each frame from
 * synchronous acquisition segments, not by decaying the last LCD image.
 * For each panel we stamp those pairs in its time and voltage coordinates. */
#include "math_samples.h"

typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef long long s64;
#define SYS 0x40544e68u
#define BYTE(o) (*(const volatile u8 *)(SYS + (o)))
#define HALF(o) (*(const volatile u16 *)(SYS + (o)))
#define WORD(o) (*(const volatile u32 *)(SYS + (o)))
#define LCD_W 1022
#define LCD_H 600
#define MAX_SEG 50  /* first/center/count arrays are each 0xc8 bytes */
#define Q16 65536
#define NONE 0x7fffffff
#define CAPACITY 201000u

extern u32 math_scale_uv;
static const volatile u16 *const a1 = (const volatile u16 *)0x42ac7cf4u;
static const volatile u16 *const a2 = (const volatile u16 *)0x42b29f44u;
static const u16 *const palette = (const u16 *)0x42e47b8cu;

/* first/end are expressed relative to the trigger of segment zero. */
struct segment { int first, end, offset, previous_low, previous_high; };
struct heat {
    struct window w;
    struct segment seg[MAX_SEG];
    int n, flat, w1, w2, divisor, fast, top, bottom, zero;
    s64 baseline;
};
struct column {
    u32 hits[LCD_H];
    u8 covered[LCD_H];
    int low, high;
};
struct bounds { short low, high; unsigned char shift; };

/* Layouts belong to the last rendered normal/overview/detail pane. On touch
 * we reconstruct only the nearby Math columns, as CH1/2 share its palette. */
static struct plot_context shown[3] __attribute__((section(".data.heat_views"))) = {{0}};

static unsigned gcd(unsigned a, unsigned b)
{
    while (b) { unsigned r = a % b; a = b; b = r; }
    return a;
}

static int prepare(struct heat *h, const struct plot_context *p)
{
    int q = (int)WORD(0x1c0), ch1 = BYTE(0x3e), ch2 = BYTE(0x102);
    unsigned width = HALF(8);
    if (!math_scale_uv || q <= 0 || q > 128 || !HALF(0x1c) ||
        width < 3 || width > LCD_W || p->top < 0 || p->bottom >= LCD_H ||
        p->left < 0 || p->right >= LCD_W || p->top > p->bottom) return 0;
    h->top = p->top; h->bottom = p->bottom; h->zero = p->zero;
    h->flat = !ch1 && !ch2;
    h->n = 1;
    if (h->flat) {
        h->w.step = Q16;
        h->w.position = 0;
        return 1;
    }
    int stop = BYTE(0x3c);
    if (!window_setup(&h->w, HALF(0x1c), stop, p->view == VIEW_DETAIL)) return 0;
    struct conversion c;
    conversion_setup(&c, q, ch1, ch2, p->view);
    if (c.divisor <= 0 || c.divisor > 0x7fffffff) return 0;
    int w1 = c.weight1 * 64, w2 = c.weight2 * 64;
    unsigned common = gcd(gcd(__builtin_abs(w1), __builtin_abs(w2)), (u32)c.divisor);
    h->w1 = w1 / (int)common; h->w2 = w2 / (int)common;
    h->baseline = c.baseline * 64 / (int)common;
    h->divisor = (int)c.divisor / (int)common;
    s64 limit = (s64)(__builtin_abs(h->w1) + __builtin_abs(h->w2)) * 65535;
    h->fast = limit <= 0x7fff0000 && h->baseline >= limit - 0x7fff0000 &&
              h->baseline <= 0x7fff0000 - limit;
    unsigned n = HALF(0x5f4);
    if (!n || n > MAX_SEG || stop || BYTE(0x665) || BYTE(0x28)) n = 1;
    h->n = 0;
    for (unsigned k = 0; k < n; ++k) {
        unsigned first = WORD(0x2c4 + 4*k), center = WORD(0x38c + 4*k);
        unsigned count = k ? WORD(0x454 + 4*k) : h->w.end - first;
        if (first >= CAPACITY || !count || count > CAPACITY - first ||
            center < first || center >= first + WORD(0x454 + 4*k)) continue;
        int offset = (int)center - (int)WORD(0x38c);
        struct segment *s = &h->seg[h->n++];
        s->first = (int)first - offset;
        s->end = s->first + (int)count;
        s->offset = offset;
        s->previous_low = NONE;
    }
    return h->n != 0;
}

/* Return signed subpixel screen row in Q6. Extreme probe/scale combinations
 * can put a sample far off either rail; preserve its side before narrowing. */
static inline int row_q6(const struct heat *h, int i)
{
    int value;
    if (h->fast) {
        value = (int)a1[i] * h->w1 + (int)a2[i] * h->w2 - (int)h->baseline;
        value /= h->divisor;
    } else {
        s64 raw = (s64)(int)a1[i] * h->w1 + (s64)(int)a2[i] * h->w2 - h->baseline;
        s64 limit = (s64)h->divisor * (1 << 20);
        value = raw < -limit ? -(1 << 20) : raw > limit ? (1 << 20) : (int)(raw / h->divisor);
    }
    if (value < -(1 << 20)) value = -(1 << 20);
    if (value > (1 << 20)) value = 1 << 20;
    return h->zero * 64 - value;
}

static inline void stamp(struct column *c, const struct heat *h, int yq)
{
    int row = yq >> 6, frac = yq & 63;
    if (row > h->top && row <= h->bottom + 1) c->hits[row-1] += 64 - frac;
    if (row >= h->top && row <= h->bottom) c->hits[row] += 64;
    if (row >= h->top-1 && row < h->bottom) c->hits[row+1] += frac;
}

static void cover(struct column *c, const struct heat *h, int low, int high)
{
    if (low < h->top) low = h->top;
    if (high > h->bottom) high = h->bottom;
    if (low > high) return;
    if (low < c->low) c->low = low;
    if (high > c->high) c->high = high;
    for (int y = low; y <= high; ++y) c->covered[y] = 1;
}

/* Optimised inner loop for the common displayed gain range. Hoist all
 * calibration values and both row bounds outside the acquisition loop. */
static void stamp_fast_run(const struct heat *h, u32 *hits, int i, int last,
                           int *lowest, int *highest)
{
    const int g1 = h->w1, g2 = h->w2, base = (int)h->baseline;
    const int divisor = h->divisor, zero = h->zero * 64;
    const int top = h->top, bottom = h->bottom;
    const volatile u16 *p1 = a1+i, *p2 = a2+i, *end = a1+last+1;
    int lo = NONE, hi = -NONE;
    do {
        int raw = (int)*p1++ * g1 + (int)*p2++ * g2 - base;
        int up = raw / divisor;
        int yq = zero - up;
        int y = yq >> 6, frac = yq & 63;
        if ((unsigned)(y-top-1) < (unsigned)(bottom-top-1)) {
            hits[y-1] += 64-frac;
            hits[y] += 64;
            hits[y+1] += frac;
        } else {
            if (y > top && y <= bottom+1) hits[y-1] += 64-frac;
            if (y >= top && y <= bottom) hits[y] += 64;
            if (y >= top-1 && y < bottom) hits[y+1] += frac;
        }
        if (y < lo) lo = y;
        if (y > hi) hi = y;
    } while (p1 < end);
    *lowest = lo;
    *highest = hi;
}

/* Keep each segment's bridge separate so distinct acquisitions never
 * acquire a fictitious vertical connection. */
static void bridge(struct heat *h, struct column *c, struct segment *s, int low, int high)
{
    if (low == NONE) { s->previous_low = NONE; return; }
    int first = low, last = high;
    if (s->previous_low != NONE) {
        if (s->previous_high < first) first = s->previous_high;
        if (s->previous_low > last) last = s->previous_low;
    }
    cover(c, h, first-1, last+1);
    s->previous_low = low;
    s->previous_high = high;
}

static void collect(struct heat *h, struct column *c, s64 pos)
{
    c->low = LCD_H; c->high = -1;
    if (h->flat) {
        stamp(c, h, h->zero * 64);
        cover(c, h, h->zero - 1, h->zero + 1);
        return;
    }
    /* Stock's gathered column includes one sample step on each side of its
     * centre (2*z+1). Interpolate instead when one sample spans several LCD
     * columns. Clip in Q16 before converting a distant stopped window to int. */
    s64 step = h->w.step;
    for (int k = 0; k < h->n; ++k) {
        struct segment *s = &h->seg[k];
        int low, high;
        if (step < Q16) {
            if (pos < (s64)s->first * Q16 || pos >= (s64)s->end * Q16) {
                s->previous_low = NONE;
                continue;
            }
            int i = (int)(pos >> 16), row = row_q6(h, i + s->offset);
            if (i + 1 < s->end)
                row += (int)((s64)(row_q6(h, i + s->offset + 1) - row) * ((u32)pos & 65535) / Q16);
            stamp(c, h, row);
            low = high = row >> 6;
        } else {
            s64 begin = pos - step, end = pos + step;
            s64 first = (s64)s->first * Q16, last = (s64)(s->end - 1) * Q16;
            if (begin > last || end < first) { s->previous_low = NONE; continue; }
            if (begin < first) begin = first;
            if (end > last) end = last;
            int i = (int)((begin + Q16 - 1) >> 16) + s->offset;
            int final = (int)(end >> 16) + s->offset;
            if (i > final) { s->previous_low = NONE; continue; }
            low = NONE; high = -NONE;
            for (; i <= final; ++i) {
                int row = row_q6(h, i);
                stamp(c, h, row);
                row >>= 6;
                if (row < low) low = row;
                if (row > high) high = row;
            }
        }
        bridge(h, c, s, low, high);
    }
}

struct band {
    u32 hits[LCD_H];
    int low, high;
    struct { int low, high; } edge[MAX_SEG];
};

/* Adjacent LCD buckets overlap by one full sample step. Accumulate that
 * half once; the next column reuses the actual counts and segment ranges. */
static void fill_band(const struct heat *h, struct band *b, s64 begin, s64 end)
{
    for (int y = b->low; y <= b->high; ++y) b->hits[y] = 0;
    b->low = LCD_H; b->high = -1;
    for (int k = 0; k < h->n; ++k) {
        const struct segment *s = &h->seg[k];
        int low = NONE, high = -NONE;
        s64 left = (s64)s->first * Q16, right = (s64)s->end * Q16;
        if (left < begin) left = begin;
        if (right > end) right = end;
        if (left < right) {
            int i = (int)((left+Q16-1) >> 16) + s->offset;
            int last = (int)((right-1) >> 16) + s->offset;
            if (i <= last) stamp_fast_run(h,b->hits,i,last,&low,&high);
        }
        b->edge[k].low = low; b->edge[k].high = high;
        if (low-1 < b->low) b->low = low-1;
        if (high+1 > b->high) b->high = high+1;
    }
    if (b->low < h->top) b->low = h->top;
    if (b->high > h->bottom) b->high = h->bottom;
}

static void combine(struct heat *h, struct column *c,
                    const struct band *a, const struct band *b, s64 end)
{
    c->low = LCD_H; c->high = -1;
    int start = a->low < b->low ? a->low : b->low;
    int finish = a->high > b->high ? a->high : b->high;
    for (int y = start; y <= finish; ++y) c->hits[y] = a->hits[y] + b->hits[y];
    for (int k = 0; k < h->n; ++k) {
        struct segment *s = &h->seg[k];
        int lo = a->edge[k].low, hi = a->edge[k].high;
        if (b->edge[k].low < lo) lo = b->edge[k].low;
        if (b->edge[k].high > hi) hi = b->edge[k].high;
        if (!((u32)end & (Q16-1)) && end >= (s64)s->first * Q16 && end < (s64)s->end * Q16) {
            int q = row_q6(h,(int)(end >> 16) + s->offset);
            stamp(c,h,q);
            int y = q >> 6;
            if (y < lo) lo = y;
            if (y > hi) hi = y;
        }
        bridge(h, c, s, lo, hi);
    }
}

static void smooth(struct column *c, int pass)
{
    /* Stock <= four passes, 2/4/8/16-wide running sums. A gap between
     * separately acquired segments ends a run, so no colour leaks across it. */
    int width = 1 << pass, half = width >> 1;
    u32 ring[16];
    unsigned sum = 0, count = 0;
    for (int y = c->low; y <= c->high; ++y) {
        if (!c->covered[y]) { sum = count = 0; continue; }
        unsigned j = count & (width-1), v = c->hits[y];
        if (count < (unsigned)width) {
            sum += v;
        } else {
            sum += v;
            c->hits[y - half] = sum >> pass;
            sum -= ring[j];
        }
        ring[j] = v;
        ++count;
    }
}

static unsigned brightness_base(void)
{
    unsigned light = BYTE(0x654), root = 0;
    while ((root+1)*(root+1) <= light) ++root;
    return 2 + root * light * 22 / 1000;
}

/* One bit per physical pixel, stack-local only during a thermal paint. Counts
 * temporarily occupy exactly the framebuffer cells that will receive colour.
 * Uncovered framebuffer cells, trace buffers, palettes and SYS+0x7B0 are read-only. */
static void draw_heat(struct plot_context *p, int first, int last)
{
    struct heat h;
    if (!prepare(&h, p)) { shown[p->view].frame = 0; return; }
    shown[p->view] = *p;
    struct column c = {0};
    struct bounds bounds[LCD_W];
    enum { MASK_WORDS = (LCD_H+31)/32 };
    u32 mask[LCD_W][MASK_WORDS];
    u16 *frame = p->frame;
    unsigned max = 0, max_edge = 0, add = 5 * h.n + 20;
    int start = first > p->left ? first-1 : first;
    s64 position = h.w.position + (start-p->left)*h.w.step;
    int roll = BYTE(0x28) && !BYTE(0x3c);
    struct band buffers[2] = {0};
    struct band *previous = &buffers[0], *current = &buffers[1];
    int reuse = !h.flat && h.fast && h.w.step >= Q16 && last-first >= 3;
    if (reuse) fill_band(&h,previous,position-h.w.step,position);
    for (int x = start; x <= last; ++x, position += h.w.step) {
        if (reuse) {
            fill_band(&h,current,position,position+h.w.step);
            combine(&h,&c,previous,current,position+h.w.step);
            struct band *tmp = previous; previous = current; current = tmp;
        } else collect(&h, &c, position);
        bounds[x].low = c.low; bounds[x].high = c.high;
        if (c.high < c.low) continue;
        for (int y = c.low; y <= c.high; ++y) {
            if (c.covered[y]) c.hits[y] += add;
        }
        for (int pass = 4; pass > 0; --pass) {
            if (roll || (c.high - c.low) / 2 >= 1 << pass) smooth(&c, pass);
        }
        for (int j = c.low>>5; j <= c.high>>5; ++j) mask[x][j] = 0;
        unsigned colmax = 0;
        for (int y = c.low; y <= c.high; ++y)
            if (c.hits[y] > colmax) colmax = c.hits[y];
        /* High-density USB/STOP captures can exceed the factory's u16 hit
         * rail. Scale the temporary column to 16 bits without wrapping. */
        unsigned shift = 0;
        while ((colmax >> shift) > 65535) ++shift;
        bounds[x].shift = shift;
        for (int y = c.low; y <= c.high; ++y) {
            if (x >= first && c.covered[y]) {
                unsigned v = c.hits[y];
                mask[x][y>>5] |= 1u << (y & 31);
                frame[y*LCD_W + x] = v >> shift;
            }
            c.hits[y] = 0; c.covered[y] = 0;
        }
        if (colmax > max_edge) max_edge = colmax;
        if (x >= p->left+2 && x <= p->right-2 && colmax > max) max = colmax;
    }
    /* The original divides the line maximum by 75, then by three in thermal
     * mode. One is the smallest usable count for a sparse Math capture. */
    unsigned divisor = (max ? max : max_edge) / 225;
    if (roll) divisor = 45 * WORD(0x5f8) / 50;
    if (!divisor) divisor = 1;
    unsigned base = roll ? 16 : brightness_base();
    for (int x = first; x <= last; ++x) {
        for (int y = bounds[x].low; y <= bounds[x].high; ++y) {
            if (!(mask[x][y >> 5] & (1u << (y & 31)))) continue;
            u16 *out = &frame[y*LCD_W + x];
            unsigned normalized = ((u32)*out << bounds[x].shift) / divisor;
            /* Both ramps have reached flat red beyond this bound. */
            if (normalized > 512) normalized = 512;
            unsigned index = base + (roll ? normalized * 1000 / 1333 : (normalized * 100 + 1) / 110);
            *out = palette[index < 192 ? index : 192]; /* ramp ends at red */
        }
    }
}

void math_wave_in_view(struct plot_context *p)
{
    if (BYTE(0x653)) draw_heat(p, p->left, p->right);
    else math_samples_render(p);
}

/* Roll reaches the display driver from inside the acquisition loop before a
 * complete frame is available. Redraw only the newly committed span. */
extern int math_zero_y;
void math_render_sweep_span(int first, int last)
{
    struct plot_context p;
    p.frame = *(void * volatile *)0x40095498u;
    p.left = HALF(4)+1;
    p.right = p.left+HALF(8)-2;
    p.top = HALF(6)+1;
    p.bottom = HALF(6)+HALF(10)-2;
    p.zero = math_zero_y;
    p.view = VIEW_NORMAL;
    p.previous_x = -2; p.previous_top = p.previous_bottom = 0;
    if (first < p.left) first = p.left;
    if (last > p.right) last = p.right;
    if (first > last) return;
    if (BYTE(0x653)) draw_heat(&p, first, last);
    else math_samples_range(&p, first, last);
}

/* A thermal pixel has one full component and another at the ramp minimum.
 * The white Zoom veil lifts the zero red/blue components to six in RGB565.
 * Combined with this channel's reconstructed coverage, the scanout check
 * excludes labels, cursors and parts of a live Roll not yet presented. */
static int visible_heat(int x, int y, int view)
{
    const volatile u16 *lcd = (const volatile u16 *)0x41fb8fe8u;
    unsigned ink = lcd[y * LCD_W + x];
    unsigned r = ink >> 11, g = ink >> 5 & 63, b = ink & 31;
    if ((r == 0 && (b == 31 || g == 63)) || (b == 0 && (r == 31 || g == 63))) return 1;
    return view == VIEW_OVERVIEW &&
           ((r == 6 && (b == 31 || g == 63)) || (b == 6 && (r == 31 || g == 63)));
}

int math_heat_distance(int x, int y, int view, int radius)
{
    struct plot_context *p = &shown[view];
    struct heat h;
    int nearest = radius * radius + 1;
    if (!p->frame || !prepare(&h, p)) return nearest;
    struct column c = {0};
    int left = x-radius, right = x+radius;
    if (left < p->left+19) left = p->left+19;
    if (right > p->right) right = p->right;
    /* Start one column earlier so the bridge into the first candidate is known. */
    int first = left > p->left ? left-1 : left;
    s64 pos = h.w.position + (first-p->left) * h.w.step;
    for (int col = first; col <= right; ++col, pos += h.w.step) {
        collect(&h, &c, pos);
        for (int row = c.low; row <= c.high; ++row) {
            if (col >= left && c.covered[row]) {
                int dx = col-x, dy = row-y, d = dx*dx + dy*dy;
                if (d < nearest && visible_heat(col, row, view)) nearest = d;
            }
            c.hits[row] = 0; c.covered[row] = 0;
        }
    }
    return nearest;
}
