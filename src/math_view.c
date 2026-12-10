/* Shared projection for traces, markers and hit testing on the stock grids. */
#include "math_view.h"

#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile unsigned char *)(SYS + (off)))
#define HALF(off) (*(volatile unsigned short *)(SYS + (off)))
#define VIEW_CODE(name) __attribute__((section(".text.math_view." name), noinline))
#define VIEW_DATA __attribute__((section(".data.math_view")))
#define TOUCH ((volatile unsigned char *)0x42e68bb0u)
#define TOUCH_REPEAT (*(volatile unsigned char *)0x42e61ff8u)
#define TOUCH_COORD(off) (*(const volatile unsigned short *)(TOUCH + (off)))

extern unsigned char math_enabled;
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

VIEW_CODE("channels") void draw_channel_tags(void)
{
    int zoom = BYTE(0x2aa) != 0;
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
    if (center > width - 8) return 0;
    if (center < 8) {
        int dy = row > 7 ? row - 7 : 7 - row;
        return dy <= 7 && x >= 1 + dy && x <= 19;
    }
    int dx = x > center ? x - center : center - x;
    int small = view == VIEW_OVERVIEW;
    return dx <= (small ? 6 : 7) && row <= (small ? 15 : 18) - dx;
}

enum target { NO_TAG, CH1, CH2, MATH, MATH_BODY };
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

/* Latch target, pane and baseline once. A crossing, live update or motion
 * into the other pane cannot reassign the gesture. */
static struct {
    enum target owner;
    enum math_view view;
    int original, down_y, trigger, tap;
} drag VIEW_DATA = {0};

static VIEW_CODE("begin") int begin_gesture(void)
{
    drag.owner = NO_TAG;
    if (BYTE(0x652)) return 0;
    int x = TOUCH_COORD(4), y = TOUCH_COORD(6);
    int view = BYTE(0x2aa) ? (y <= HALF(6) + HALF(10) / 3 ? VIEW_OVERVIEW : VIEW_DETAIL) : VIEW_NORMAL;
    int owner = x <= HALF(4) + 19 ? tag_hit(x, y, view) : NO_TAG;
    if (owner && owner != MATH && time_handle_hit(x, y, view)) return 0;
    if (!owner && math_enabled && pick_math_body(x, y, view)) owner = MATH_BODY;
    if (!owner) return 0;
    drag.owner = owner;
    drag.view = view;
    drag.down_y = y;
    drag.original = owner >= MATH ? math_zero_y : *origin(owner - CH1);
    drag.trigger = (short)HALF(0x27e);
    drag.tap = (owner == MATH_BODY);
    if (drag.tap) return 0; /* Stock records the press time for a potential tap. */
    TOUCH_REPEAT = 1; /* Have the GT911 service deliver held-position samples. */
    TOUCH[12] = 0;
    return 1;
}

VIEW_CODE("gesture") int math_marker_gesture(void)
{
    int event = TOUCH[12];
    if (event == 1) return begin_gesture();
    int owner = drag.owner;
    if (!owner) return 0;
    TOUCH_REPEAT = event != 2;
    if (event == 2) drag.owner = NO_TAG;
    int delta = (int)(event == 2 ? TOUCH_COORD(10) : TOUCH_COORD(2)) - drag.down_y;
    if (delta || (event == 2 ? TOUCH_COORD(8) : TOUCH_COORD(0)) != TOUCH_COORD(4))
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
