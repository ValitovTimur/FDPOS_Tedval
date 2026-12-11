/* Shared projection for traces, markers and hit testing on the stock grids. */
#include "math_view.h"
#include "math_labels.h"

#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile unsigned char *)(SYS + (off)))
#define HALF(off) (*(volatile unsigned short *)(SYS + (off)))
#define VIEW_CODE(name) __attribute__((section(".text.math_view." name), noinline))
#define VIEW_DATA __attribute__((section(".data.math_view")))
#define TOUCH ((volatile unsigned char *)0x42e68bb0u)
#define TOUCH_REPEAT (*(volatile unsigned char *)0x42e61ff8u)
#define TOUCH_COORD(off) (*(const volatile unsigned short *)(TOUCH + (off)))

extern unsigned char math_enabled, math_trace_hidden_mask;
extern void draw_marker_eye(int x, int y, int left, int right);
extern int math_zero_y;

static VIEW_CODE("geometry") void geometry(struct plot_context *p, enum math_view view)
{
    int top = HALF(6), height = HALF(10), bottom = top + height;
    int zero = math_zero_y;
    if (view) {
        int split = top + height / 3;
        /* Match native channel_tag's projection of the original plot level. */
        int distance = zero + 1 - top;
        if (view == VIEW_OVERVIEW) {
            zero = top + distance / 3;
            bottom = split + 1;
        } else {
            top = split + 1;
            zero = top + 2 * distance / 3;
        }
    }
    p->top = top + 1;
    p->bottom = bottom - 2;
    p->zero = zero;
    p->view = view;
}

VIEW_CODE("draw") void math_for_each_view(void (*draw)(struct plot_context *))
{
    if (!math_enabled || TOUCH[0x17] || BYTE(0x652)) return;
    struct plot_context p;
    p.frame = *(void * volatile *)0x40095498u;
    p.left = HALF(4) + 1;
    p.right = p.left + HALF(8) - 2;
    int split = BYTE(0x2aa) != 0;
    for (int view = split; view <= 2 * split; ++view) {
        geometry(&p, view);
        p.previous_x = -2;
        draw(&p);
    }
}

/* The stock painters use fixed LCD coordinates for CH arrows. Keep their
 * centre and row silhouette common to drawing and initial touch selection. */
extern void stock_colour(unsigned int);
extern void stock_fill_rect(int x, int y, int width, int height);
extern void stock_font_set(unsigned int);
extern void stock_span(int y, int left, int right);
extern void stock_plain_text(int x, int y, const char *);

static unsigned int enabled(int ch)
{
    return BYTE(ch ? 0x102 : 0x3e);
}

static volatile int *origin(int ch)
{
    return (volatile int *)(SYS + (ch ? 0x120 : 0x60));
}

static int clamp(int value, int lo, int hi)
{
    return value < lo ? lo : value > hi ? hi : value;
}

static VIEW_CODE("center") int channel_center(int ch, enum math_view view)
{
    int top = HALF(6), height = HALF(10), bottom = top + height;
    int position = height - *origin(ch);
    if (view == VIEW_OVERVIEW) {
        bottom = top + height / 3;
        position /= 3;
    } else if (view == VIEW_DETAIL) {
        top += height / 3 + 1;
        position = 2 * position / 3;
    } else {
        position--;
    }
    return clamp(top + position, top + 8, bottom - 8);
}

static VIEW_CODE("paint_tag") void draw_channel_tag(int ch, enum math_view view)
{
    int y = channel_center(ch, view), small = view == VIEW_OVERVIEW;
    int radius = small ? 6 : 7, box = small ? 6 : 11, tip = small ? 14 : 19;
    unsigned color = ch ? 0xffff : 0xffff00;
    stock_colour(color);
    stock_fill_rect(1, y - radius, box, 2 * radius + 1);
    stock_font_set(small ? 0x42e64f58u : 0x42e658d8u);
    /* Stock paints digits before the large tip but after the small tip.
     * Preserve both the pixels and its final colour for the caller. */
    for (int pass = 0; pass < 2; pass++) {
        if (pass == small) {
            stock_colour(0);
            stock_plain_text(ch ? (small ? 3 : 4) : (small ? 5 : 7), y - 6, ch ? "2" : "1");
        } else {
            stock_colour(color);
            for (int dy = -radius; dy <= radius; dy++)
                stock_span(y + dy, box + 1, tip - (dy < 0 ? -dy : dy));
        }
    }
}

VIEW_CODE("labels_near") int math_nearby_inputs(int view, int y, int radius, int hidden_only)
{
    int mask = hidden_only ? math_trace_hidden_mask : 3;
    int count = 0;
    for (int ch = 0; ch < 2; ch++)
        if ((mask & (1 << ch)) && enabled(ch) &&
            __builtin_abs(y - channel_center(ch, view)) <= radius)
            count++;
    return count;
}

VIEW_CODE("labels_bounds") void math_label_bounds(int view, struct label_box *box)
{
    struct plot_context p;
    geometry(&p, view);
    p.left = HALF(4) + 1;
    math_label_box(&p, box);
}

/* The Roll handler has already checked Math, X-Y and touch freeze. */
VIEW_CODE("labels_strip") void math_marker_strip(int first, int last)
{
    struct plot_context p;
    p.frame = *(void * volatile *)0x40095498u;
    p.left = HALF(4) + 1;
    int split = BYTE(0x2aa) != 0;
    for (int view = split; view <= 2 * split; ++view) {
        geometry(&p, view);
        math_marker_span(&p, first, last);
    }
}

/* Full marker pass and live Roll share the same clipped channel centres.
 * Keep two hidden markers legible even when the origins coincide in Zoom. */
VIEW_CODE("eyes") int draw_hidden_eyes(int left, int right)
{
    enum { X = 22, WIDTH = 15, GAP = 2 };
    int mask = math_trace_hidden_mask;
    if (!mask || right < X || left >= 128) return 0;
    int zoom = BYTE(0x2aa) != 0, painted = 0;
    for (int view = zoom; view <= 2 * zoom; ++view) {
        struct plot_context p;
        int label = math_enabled && !BYTE(0x652) && !TOUCH[0x17];
        if (label) geometry(&p, view);
        int first = -100, first_x = X;
        for (int ch = 0; ch < 2; ++ch) {
            if (!(mask & (1 << ch)) || !enabled(ch)) continue;
            int y = channel_center(ch, view);
            int x = label ? math_eye_start(&p, y) : X;
            if (ch == 0) { first = y; first_x = x; }
            else if (__builtin_abs(y - first) < 10 && x == first_x) x += WIDTH + GAP;
            if (left < x + WIDTH && right >= x) {
                draw_marker_eye(x, y, left, right);
                painted = 1;
            }
        }
    }
    return painted;
}

VIEW_CODE("channels") void draw_channel_tags(void)
{
    int zoom = BYTE(0x2aa) != 0;
    draw_hidden_eyes(0, 1021);
    for (int ch = 0; ch < 2; ch++)
        if (enabled(ch))
            for (int view = zoom; view <= 2 * zoom; view++)
                draw_channel_tag(ch, view);
}

/* Stock paints H over a physical tag at the top-left after sufficiently
 * large horizontal pan. Its arrow including its black H owns that contact. */
extern int stock_pixel_delay(const volatile long long *delay, const volatile long long *scale);

static VIEW_CODE("control") int time_handle_hit(int x, int y, enum math_view view)
{
    if (!BYTE(0x580)) return 0;
    int top = HALF(6) + 1;
    if (view == VIEW_DETAIL) top += HALF(10) / 3 + 1;
    int row = y - top;
    if ((unsigned)row > 18) return 0;
    int width = HALF(8);
    int delay = view == VIEW_DETAIL ? 0x578 : 0x570;
    int scale = view == VIEW_DETAIL ? 0x5a0 : 0x590;
    const volatile long long *d = (const volatile long long *)(SYS + delay);
    const volatile long long *s = (const volatile long long *)(SYS + scale);
    int center = HALF(4) + stock_pixel_delay(d, s) + width / 2;
    if (center > width - 8) {
        int dy = __builtin_abs(row - 7);
        int left = HALF(4) + width - 20;
        return dy <= 7 && x >= left && x <= left + 18 - dy;
    }
    if (center < 8) {
        int dy = row > 7 ? row - 7 : 7 - row;
        return dy <= 7 && x >= 1 + dy && x <= 19;
    }
    int dx = x > center ? x - center : center - x;
    int small = view == VIEW_OVERVIEW;
    return dx <= (small ? 6 : 7) && row <= (small ? 15 : 18) - dx;
}

enum target { NO_TAG, CH1, CH2, MATH, MATH_BODY, PAN_ONLY };
enum drag_axis { DIRECT, PENDING, HORIZONTAL, VERTICAL };
#define GESTURE_SLOP 6

/* Drawing and picking use the same clipped limits, including both bevels. */
struct lens_bounds { int left, right; };
static VIEW_CODE("bounds") void lens_bounds(struct lens_bounds *edges, int paint)
{
    int x = HALF(4), width = HALF(8), half = HALF(0x24) / 2, center = HALF(0x26);
    int left = clamp(center - half, 1, width - 2);
    int right = clamp(center + half, 0, width - 1);
    if (paint) {
        int top = HALF(6) + 1, height = HALF(10) / 3;
        stock_colour(0xccffffffu);
        stock_fill_rect(x + 1, top, left, height);
        stock_fill_rect(x + right, top, width - right, height);
    }
    edges->left = clamp(x + left, x + 2, width - 2);
    edges->right = clamp(x + right, x + 2, x + width - 2);
}

extern void stock_vline(int x, int top, int bottom);
VIEW_CODE("lens_draw") void draw_zoom_lens(void)
{
    if (TOUCH[0x17] || !BYTE(0x2aa)) return;
    struct lens_bounds edges;
    lens_bounds(&edges, 1);
    int top = HALF(6) + 1, bottom = top - 1 + HALF(10) / 3;
    for (int side = 0; side < 2; side++) {
        int x = side ? edges.right : edges.left, step = side ? -1 : 1;
        for (int n = 0; n < 3; n++, x += step) {
            stock_colour(n == 0 ? 0xaaaaaa : n == 1 ? 0x555555 : 0x222222);
            stock_vline(x, top, bottom);
        }
    }
}

static VIEW_CODE("lens_hit") int lens_hit(int x, int y)
{
    struct lens_bounds edges;
    if (y <= HALF(6) || TOUCH[0x17]) return 0;
    lens_bounds(&edges, 0);
    if (x < edges.left || x > edges.right) return 0;
    if (time_handle_hit(x, y, VIEW_OVERVIEW)) return 0;
    /* The small T points left from the far edge. */
    if (x >= 0x3a8 && x <= 0x3b5 && BYTE(0x275) && BYTE(0x274)) {
        int top = HALF(6), height = HALF(10);
        int center = top + (height - (short)HALF(0x27e)) / 3;
        int dy = __builtin_abs(y - clamp(center, top + 8, top + height / 3 - 8));
        if (dy <= 6 && x >= 0x3a8 + dy) return 0;
    }
    return 1;
}
static VIEW_CODE("tag_hit") int tag_hit(int x, int y, enum math_view view)
{
    /* M is painted last and CH2 second. Only the occupied part of the arrow
     * wins, so an exposed sliver of the tag below is still selectable. */
    for (int target = MATH; target >= CH1; target--) {
        int center, left, radius = 7, tip = 19;
        if (target == MATH) {
            if (!math_enabled) continue;
            struct plot_context p;
            geometry(&p, view);
            center = clamp(p.zero, p.top + 7, p.bottom - 6);
            left = HALF(4) + 1;
            /* C fills the full first 19 columns before its extended tip. */
            if (math_label_variant == LONG_TAG) tip += radius;
        } else {
            if (!enabled(target - CH1)) continue;
            center = channel_center(target - CH1, view);
            left = 1;
            if (view == VIEW_OVERVIEW) { radius = 6; tip = 14; }
        }
        int dy = y > center ? y - center : center - y;
        if (dy <= radius && x >= left && x - left < tip - dy) return target;
    }
    return NO_TAG;
}

extern int pick_math_body(int x, int y, int view);
extern unsigned int trace_is_visible(unsigned int ch);

/* The native picker needs a physical trace to pan the main or detail grid.
 * Give the visible Math trace and the empty grid the same time gesture. */
static VIEW_CODE("pan_hit") int pan_hit(int x, int y, enum math_view view)
{
    if (view == VIEW_OVERVIEW) return lens_hit(x, y);
    if (!math_enabled || TOUCH[0x17] || trace_is_visible(0) || trace_is_visible(1)) return 0;
    int left = HALF(4), top = HALF(6);
    return x > left && x < left + HALF(8) - 1 && y > top && y < top + HALF(10) - 1;
}

static unsigned native_target(void)
{
    ((void (*)(void))0x40069b0cu)();
    return *(volatile unsigned char *)0x42e68998u;
}

/* Latch target, pane and baseline once. A crossing, live update or motion
 * into the other pane cannot reassign the gesture. */
static struct {
    unsigned int window_delay[2]; /* low and high words of the signed stock delay */
    int original, trigger;
    unsigned char owner, view, axis, tap;
} drag VIEW_DATA = {0};

static VIEW_CODE("begin") int begin_gesture(void)
{
    drag.owner = NO_TAG;
    drag.axis = DIRECT;
    if (BYTE(0x652)) return 0;
    int x = TOUCH_COORD(4), y = TOUCH_COORD(6);
    int view = BYTE(0x2aa) ? (y <= HALF(6) + HALF(10) / 3 ? VIEW_OVERVIEW : VIEW_DETAIL) : VIEW_NORMAL;
    int owner = x <= HALF(4) + 19 ? tag_hit(x, y, view) : NO_TAG;
    if (!owner && math_enabled && x <= HALF(4) + 128) {
        struct label_box box;
        math_label_bounds(view, &box);
        if (label_contains(&box, x, y) && !time_handle_hit(x, y, view)) {
            /* Cursor lines paint over the caption. Keep the dedicated flag
             * above unambiguous, but let a visible cursor own a crossing. */
            if ((BYTE(0x802) || BYTE(0x803)) && native_target() >= 7) return 0;
            owner = MATH;
        }
    }
    if (owner && owner != MATH && time_handle_hit(x, y, view)) return 0;
    if (!owner) {
        int can_pan = pan_hit(x, y, view);
        if (math_enabled && pick_math_body(x, y, view)) owner = MATH_BODY;
        if (can_pan) {
            if (!owner) {
                unsigned target = native_target();
                if (target && (target < 3 || target > 6)) return 0;
                owner = target ? CH1 + ((target - 3) & 1) : PAN_ONLY;
            }
            drag.axis = PENDING;
            const volatile unsigned int *delay = (const volatile unsigned int *)(SYS + (view == VIEW_NORMAL ? 0x570 : 0x578));
            drag.window_delay[0] = delay[0];
            drag.window_delay[1] = delay[1];
        }
    }
    if (!owner) return 0;
    drag.owner = owner;
    drag.view = view;
    drag.original = owner >= MATH ? math_zero_y : *origin(owner - CH1);
    drag.trigger = (short)HALF(0x27e);
    drag.tap = (owner == MATH_BODY || drag.axis == PENDING);
    if (drag.tap) return 0; /* Stock records the press time for a potential tap. */
    TOUCH_REPEAT = 1; /* Have the GT911 service deliver held-position samples. */
    TOUCH[12] = 0;
    return 1;
}

extern void plot_pan_from(const unsigned int start[2], int dx, enum math_view view);

VIEW_CODE("gesture") int math_marker_gesture(void)
{
    int event = TOUCH[12];
    if (event == 1) return begin_gesture();
    int owner = drag.owner;
    if (!owner) return 0;
    TOUCH_REPEAT = event != 2;
    if (event == 2) drag.owner = NO_TAG;
    const volatile unsigned short *point = (const volatile unsigned short *)(TOUCH + (event == 2 ? 8 : 0));
    int dx = (int)point[0] - TOUCH_COORD(4), delta = (int)point[1] - TOUCH_COORD(6);
    if (event == 2 && !point[0] && !point[1]) return 1; /* touch cancellation */
    if (drag.axis == PENDING) {
        int ax = __builtin_abs(dx), ay = __builtin_abs(delta);
        if (ax < GESTURE_SLOP && ay < GESTURE_SLOP)
            return event == 2 ? 0 : 1; /* stock decides whether it was a tap */
        drag.axis = ax >= ay ? HORIZONTAL : VERTICAL;
        drag.tap = 0;
    }
    if (drag.axis == HORIZONTAL) {
        if (BYTE(0x580)) plot_pan_from(drag.window_delay, BYTE(0x671) ? dx / 10 : dx, drag.view);
        TOUCH[12] = 0;
        return 2;
    }
    if (owner == PAN_ONLY) return 1;
    if (delta || dx)
        drag.tap = 0;
    if (event == 2 && drag.tap) return 0; /* native stationary tap, including long-press timing */
    if (drag.view == VIEW_OVERVIEW) delta *= 3;
    if (drag.view == VIEW_DETAIL) delta = delta * 3 / 2;
    if (BYTE(0x671)) delta /= 10; /* stock fine movement */
    TOUCH[12] = 0;
    if (owner >= MATH) {
        int zero = clamp(drag.original + delta, HALF(6) + 8, HALF(6) + HALF(10) - 9);
        if (math_zero_y == zero) return 1;
        math_zero_y = zero;
    } else {
        int ch = owner - CH1;
        int zero = drag.original - delta;
        if (*origin(ch) == zero) return 1;
        *origin(ch) = zero;
        if (drag.view != VIEW_DETAIL && BYTE(0x27c) == ch)
            HALF(0x27e) = drag.trigger - delta;
    }
    return 2;
}
