/* Y1 and Y2 are the stock full-height cursor coordinates in both display modes.
 * Their normal LCD rows start at plot_top + 1. Zoom projects these coordinates
 * into the detail pane only after the voltage has been calculated. */
#define SYS 0x40544e68u
#define HALF(off) (*(const volatile unsigned short *)(SYS + (off)))
#define WORD(off) (*(const volatile int *)(SYS + (off)))

extern int math_zero_y;
extern unsigned int math_scale_uv;

__attribute__((section(".text.math_cursor_values")))
void math_cursor_values(long long values[3])
{
    int zero = math_zero_y - HALF(6) - 1;
    int pixels_per_div = HALF(0x20);
    for (int i = 0; i < 2; i++) {
        int displacement = zero - WORD(0x810 + 4 * i);
        values[i] = (long long)displacement * math_scale_uv / pixels_per_div;
    }
    values[2] = values[1] - values[0];
}
