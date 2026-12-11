/* Select M from the last presented 1022 x 600 RGB565 LCD. This sees the
 * same clipping, pan and Zoom shading as the user, including under STOP.
 * Call on first contact after testing the three left tags. */
#include "math_samples.h"
#include "math_labels.h"

#define SYS_HALF(offset) (*(const volatile unsigned short *)(0x40544e68u + (offset)))
#define LCD_WIDTH 1022
#define TRACE_INK 0xbbca        /* math_plot_column */
#define OVERVIEW_INK 0xccaf     /* TRACE_INK under the stock 0xccffffff veil */
#define PICK_RADIUS 8

__attribute__((section(".text.math_body_pick")))
int pick_math_body(int x, int y, int view)
{
    const volatile unsigned short *lcd = (const volatile unsigned short *)0x41fb8fe8u;
    volatile unsigned char *drag = (volatile unsigned char *)0x42e68998u;
    int left = SYS_HALF(4) + 1, right = left + SYS_HALF(8) - 2;
    int top = SYS_HALF(6) + 1, height = SYS_HALF(10), bottom = top + height - 3;
    if (view == VIEW_OVERVIEW) bottom = top + height / 3 - 2;
    if (view == VIEW_DETAIL) top += height / 3 + 1;
    if (x < left || x > right || y < top || y > bottom) return 0;

    /* Exclude all left-tag pixels. In the top and right handle strips,
     * require a direct hit on visible M ink to leave H and T their gestures. */
    int radius = PICK_RADIUS;
    if (x >= right - 19 || y < top + 19) radius = 0;
    int nearest = radius * radius + 1;
    if (*(const volatile unsigned char *)(0x40544e68u + 0x653)) {
        nearest = math_heat_distance(x, y, view, radius);
    } else {
        struct label_box box;
        int near_tag = x <= left + 128 + radius;
        if (near_tag) math_label_bounds(view, &box);
        for (int dy = -radius; dy <= radius; ++dy) {
            int row = y + dy;
            if (row < top || row > bottom) continue;
            for (int dx = -radius; dx <= radius; ++dx) {
                int col = x + dx, squared = dx * dx + dy * dy;
                if (col < left + 19 || col > right || squared >= nearest) continue;
                if (near_tag && label_contains(&box, col, row)) continue;
                unsigned short ink = lcd[row * LCD_WIDTH + col];
                if (ink == TRACE_INK || (view == VIEW_OVERVIEW && ink == OVERVIEW_INK))
                    nearest = squared;
            }
        }
    }
    if (nearest > radius * radius) return 0;

    /* Let the native picker report cursors and the distances to the two
     * physical traces. Equal distances favour M when its ink is on top. */
    ((void (*)(void))0x40069b0cu)();
    unsigned target = drag[0];
    if (!target) return 1;
    if (target < 3 || target > 6) return 0;
    unsigned distance = ((volatile unsigned *)(drag + 0x38))[target - 3];
    return distance > PICK_RADIUS || nearest <= (int)(distance * distance);
}
