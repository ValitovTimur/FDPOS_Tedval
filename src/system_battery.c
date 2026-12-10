/* Compact telemetry in the existing System footer, in native panel coordinates. */
#define SECTION(name) __attribute__((section(".text.battery_" name), noinline))
#define DATA __attribute__((section(".data.battery")))
#define WHITE 0xffffffu
#define BLUE  0x0088ffu  /* factory battery_icon_draw */

extern void stock_colour(unsigned int colour);
extern void stock_outline_rect(int x, int y, int width, int height);
extern void stock_fill_rect(int x, int y, int width, int height);
extern void stock_plain_text(int x, int y, const char *text);
extern void stock_invalidate_from(int window, int fallback);

/* Voltage-to-charge profile from R21 scopeReadouts, 0..100% by tens. */
SECTION("percent") unsigned int battery_percentage(unsigned int mv)
{
    static const unsigned short knots[] __attribute__((section(".rodata.battery_levels"))) =
        {3500, 3560, 3690, 3730, 3760, 3790, 3840, 3900, 3970, 4080, 4150};
    if (mv <= knots[0]) return 0;
    for (unsigned int i = 0; i < 10; i++) {
        if (mv < knots[i + 1]) {
            unsigned int span = knots[i + 1] - knots[i];
            return 10 * i + (10 * (mv - knots[i]) + span / 2) / span;
        }
    }
    return 100;
}

/* Zero means that the board has not delivered an averaged sample yet.
 * Bits 16..23 are percent, bits 0..15 are rounded centivolts. */
static unsigned int reading DATA = 0;

SECTION("commit") void battery_commit(unsigned int millivolts)
{
    unsigned int next = 0;
    /* R21 checks the averaged six-bit LRADC code and the calibrated voltage. */
    unsigned int raw = *(const volatile unsigned int *)0x42e68ca4u;
    if (raw >= 1 && raw <= 63 && millivolts >= 2500 && millivolts <= 4500)
        next = battery_percentage(millivolts) << 16 | (millivolts + 5) / 10;
    if (reading != next) {
        reading = next;
        /* Redraw System and overlying panels only if System is open. An
         * absent window falls back to slot 20, beyond the active stack. */
        stock_invalidate_from(6, 20);
    }
}

SECTION("icon") static void draw_icon(int x, int y, int percent)
{
    stock_colour(WHITE);
    stock_outline_rect(x, y + 2, 8, 11);
    stock_fill_rect(x + 2, y, 4, 2);
    int height = (percent * 9 + 50) / 100;
    if (height) {
        stock_colour(BLUE);
        stock_fill_rect(x + 1, y + 12 - height, 6, height);
    }
}

SECTION("draw") void draw_battery(int x, int y)
{
    unsigned int state = reading;
    unsigned int pct = state >> 16;
    unsigned int cv = (unsigned short)state;
    /* Only the significant percentage digits are drawn; the first digit
     * always starts at the same left inset for 1, 2 or 3 digits. */
    char label[12];
    char *start = &label[2];
    if (state) {
        label[0] = '1';
        label[1] = '0' + pct / 10 % 10;
        label[2] = '0' + pct % 10;
        if (pct >= 10) start--;
        if (pct == 100) start--;
        label[5] = '0' + cv / 100;
        label[7] = '0' + cv / 10 % 10;
        label[8] = '0' + cv % 10;
    } else {
        start = &label[1];
        label[1] = label[2] = label[5] = label[7] = label[8] = '-';
    }
    label[3] = '%'; label[4] = ' ';
    label[6] = '.'; label[9] = ' '; label[10] = 'V'; label[11] = 0;
    draw_icon(x, y, pct);
    stock_colour(WHITE);
    stock_plain_text(x + 13, y, start);
}
