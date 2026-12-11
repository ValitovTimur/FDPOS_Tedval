/* Y cursor readouts share the factory panel's 145-pixel column and SI formatter.
 * The original routine still calculates all CH1, CH2 and time measurements and
 * paints the four HOR readings. Its row-height register also controls that block. */
#include "measure_order.h"
#define SYS 0x40544e68u
#define ACTIVE(offset) (*(const volatile unsigned char *)(SYS + (offset)))
#define READING(offset) (*(const volatile long long *)(SYS + (offset)))
#define LAST_TEXT_WIDTH (*(const volatile unsigned short *)0x42e68be4u)
#define LABEL_FONT 0x42e65418u
#define DIGIT_FONT 0x42e66258u
#define LABEL_GREY 0x999999u
#define M_BROWN 0xb97a57u

extern unsigned char math_enabled;
extern void stock_cursor_shade(void);
extern void stock_fill_rect(int x, int y, int width, int height);
extern void stock_colour(unsigned int colour);
extern void stock_plain_text(int x, int y, const char *text);
extern void stock_font_set(unsigned int font);
extern void stock_font_mode(unsigned int mode);
extern void stock_cursor_scale(int kind, int unused, long long value,
                               long long *digits, int *decimals, int *unit);
extern void stock_cursor_signed(int x, int y, long long digits, int decimals);
extern void stock_cursor_magnitude(int x, int y, long long digits, int decimals);
extern void math_cursor_values(long long values[3]);

enum cursor_group { HOR, CHANNEL1, CHANNEL2, MATH };
static int visible(enum cursor_group group)
{
    if (group == HOR) return ACTIVE(0x802);
    if (!ACTIVE(0x803)) return 0;
    if (group == MATH) return math_enabled;
    return ACTIVE(group == CHANNEL1 ? 0x3e : 0x102);
}

/* Reserve the rows that actually cross the cursor column. Zoom places
 * rows five and six to its right to keep the 17 cursor lines readable. */
__attribute__((noinline, section(".text.cursor_geometry")))
static int row_spacing(int top, int factory_height, int *voltage_height, int count)
{
    int time_height = factory_height;
    *voltage_height = factory_height;
    if (!visible(MATH)) return time_height;

    int time_rows = visible(HOR) ? 5 : 0;
    int voltage_rows = 4 * (1 + !!visible(CHANNEL1) + !!visible(CHANNEL2));
    int available = 13 * factory_height;
    if (count < 0) count = ACTIVE(0x29) ? 0 : measure_visible(0);
    if (count) {
        if (ACTIVE(0x2aa) && count > 24) count = 24;
        int space = 518 - 24 * ((count - 1) / 6) - top;
        if (space < available) available = space;
    }
    int rows = time_rows + voltage_rows;
    if (available < rows * factory_height) {
        time_height = available / rows;
        /* The native HOR numbers are 17 pixels tall. The voltage rows can
         * use the same compact 12px factory font as their labels. */
        *voltage_height = time_height;
        if (time_height < 17 && time_rows) {
            time_height = 17;
            *voltage_height = (available - 5 * 17) / voltage_rows;
        }
    }
    return time_height;
}

/* Measure is painted immediately BEFORE the cursor backgrounds. Use the
 * same row calculation and stock Zoom geometry (0x40031830) in both passes. */
__attribute__((section(".text.measure_cursor_end")))
int zoom_cursor_end(int count)
{
    int top = *(const volatile unsigned short *)(SYS + 6) + 169;
    int voltage, time = row_spacing(top, 25, &voltage, count);
    int groups = 1 + !!visible(CHANNEL1) + !!visible(CHANNEL2);
    return top + (visible(HOR) ? 5 * time : 0) + 4 * groups * voltage;
}

__attribute__((section(".text.cursor_background")))
int cursor_background(int x, int y, int factory_height, int *voltage_height)
{
    static const char * const titles[] = { "HOR", "CH1", "CH2", "M" };
    int time_height = row_spacing(y, factory_height, voltage_height, -1);
    for (int group = HOR; group <= MATH; group++) {
        if (!visible(group)) continue;
        int height = group == HOR ? time_height : *voltage_height;
        int rows = group == HOR ? 5 : 4;
        for (int row = 0; row < rows; row++, y += height) {
            stock_cursor_shade();
            stock_fill_rect(x, y, 145, height);
            if (row == 0) {
                stock_colour(group == MATH ? M_BROWN : 0x555555);
                stock_plain_text(x + 8, y + (height - 12) / 2, titles[group]);
            }
        }
    }
    return time_height;
}

__attribute__((noinline, section(".text.cursor_row")))
static void voltage_row(int x, int y, int height, int row, long long microvolts, int is_math)
{
    static const char * const units[] = { "uV", "mV", "V", 0, "kV" };
    long long digits;
    int decimals, prefix;
    stock_cursor_scale(6, 0, microvolts, &digits, &decimals, &prefix);
    int label_y = y + (height - 12) / 2;
    int compact = height < 17;
    int digits_y = compact ? label_y : y + (height - 17) / 2;
    int digits_x = x + (row == 2 ? 35 : 28);
    stock_colour(LABEL_GREY);
    stock_font_set(LABEL_FONT);
    if (row < 2) {
        stock_plain_text(x, label_y, "V");
        stock_plain_text(x + LAST_TEXT_WIDTH + (row == 0), label_y, row ? "2" : "1");
    } else {
        stock_plain_text(x, label_y, "D-V");
    }
    stock_colour(0xffffffu);
    stock_font_set(compact ? LABEL_FONT : DIGIT_FONT);
    stock_font_mode(3);
    if (row == 2)
        stock_cursor_magnitude(digits_x, digits_y, digits < 0 ? -digits : digits, (unsigned char)decimals);
    else
        stock_cursor_signed(digits_x, digits_y, digits, (unsigned char)decimals);
    stock_font_mode(2);
    int unit_x = digits_x + LAST_TEXT_WIDTH + 7;
    stock_colour(LABEL_GREY);
    stock_font_set(LABEL_FONT);
    if ((unsigned)prefix < 5) {
        const char *unit = units[prefix];
        /* The stock CH panel omits index 3 although its SI formatter uses
         * this index for kilovolts. M reaches this range at high V/div. */
        if (is_math && prefix == 3) unit = "kV";
        if (unit) stock_plain_text(unit_x, label_y, unit);
    }
}

__attribute__((section(".text.cursor_voltages")))
void cursor_voltages(int x, int top, int height)
{
    for (int group = CHANNEL1; group <= MATH; group++) {
        if (!visible(group)) continue;
        long long values[3];
        if (group == MATH) {
            math_cursor_values(values);
        } else {
            int channel = group - CHANNEL1;
            values[0] = READING(0x838 + 16 * channel);
            values[1] = READING(0x840 + 16 * channel);
            values[2] = READING(0x858 + 8 * channel);
        }
        top += height; /* the header was drawn with the backgrounds */
        for (int row = 0; row < 3; row++, top += height)
            voltage_row(x, top, height, row, values[row], group == MATH);
    }
}
