/* Shared projection for traces, markers and hit testing on the stock grids. */
#include "math_view.h"

#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile unsigned char *)(SYS + (off)))
#define HALF(off) (*(const volatile unsigned short *)(SYS + (off)))
#define VIEW_CODE(name) __attribute__((section(".text.math_view." name), noinline))
#define VIEW_DATA __attribute__((section(".data.math_view")))
#define TOUCH ((volatile unsigned char *)0x42e68bb0u)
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

/* Capture the original pane and full-height baseline. Crossing the divider
 * while dragging never changes the scale of that gesture. */
static struct {
    int active, original_zero, down_y, view;
} drag VIEW_DATA = {0};

VIEW_CODE("gesture") int math_marker_gesture(void)
{
    if (!math_enabled || BYTE(0x652)) return 0;
    int event = TOUCH[12];
    if (event == 1) {
        drag.active = 0;
        if ((unsigned)(TOUCH_COORD(4) - HALF(4)) >= 32) return 0;
        int y = TOUCH_COORD(6);
        int view = BYTE(0x2aa) ? (y <= HALF(6) + HALF(10) / 3 ? VIEW_OVERVIEW : VIEW_DETAIL) : VIEW_NORMAL;
        struct plot_context p;
        geometry(&p, view);
        int marker = p.zero;
        if (marker < p.top + 7) marker = p.top + 7;
        if (marker > p.bottom - 6) marker = p.bottom - 6;
        if ((unsigned)(y - marker + 8) > 16) return 0;
        drag.active = 1;
        drag.original_zero = math_zero_y;
        drag.down_y = y;
        drag.view = view;
    } else {
        if (!drag.active) return 0;
        if (event == 2) drag.active = 0;
        int delta = (int)(event == 2 ? TOUCH_COORD(10) : TOUCH_COORD(2)) - drag.down_y;
        if (drag.view == VIEW_OVERVIEW) delta *= 3;
        if (drag.view == VIEW_DETAIL) delta = delta * 3 / 2;
        int zero = drag.original_zero + delta;
        int min = HALF(6) + 8, max = HALF(6) + HALF(10) - 9;
        if (zero < min) zero = min;
        if (zero > max) zero = max;
        TOUCH[12] = 0;
        if (math_zero_y == zero) return 1;
        math_zero_y = zero;
        return 2;
    }
    TOUCH[12] = 0;
    return 1;
}
