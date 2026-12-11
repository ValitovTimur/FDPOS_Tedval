/* FNIRSI 20250619, window 11. Use the original text, icons, theme and
 * touch engine. Math changes the vertical spacing, never the tile size. */
#include "measure_order.h"

typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
#define SYS 0x40544e68u
#define ACTIVE(offset) (*(const volatile u8 *)(SYS + (offset)))
#define LAYOUT ((const volatile u16 *)0x42e645c0u)
#define THEME ((const volatile u32 *)(SYS + 0x3dd550u))
#define BUTTONS ((volatile u8 *)0x42e61ff8u)

extern u8 math_enabled;
extern void stock_colour(unsigned int);
extern void stock_font_set(unsigned int);
extern void stock_font_mode(unsigned int);
extern void stock_plain_text(int, int, const char *);
extern int stock_text_width(const char *);
extern void stock_text(int, int, const char *, int, int, int);
extern void stock_glyph(int, int, unsigned, int, int, int);
extern void stock_fill_rect(int, int, int, int);
extern void stock_set_rect(int, int, int, int, volatile u8 *);
extern void stock_touch_button(volatile u8 *);
extern void menu_panel_join(int x, int y);
extern void stock_span(int, int, int);
extern void stock_measure_item(int, int, int, int);
extern void stock_measure_panel(void);
extern void math_measure_values(long long *out);

/* Never borrow the native records following CH2. They belong to another
 * window. The new buttons have the same aligned ten-byte record layout. */
static u16 math_buttons[12][5] __attribute__((section(".data.measure_ui"))) = {0};
long long measure_readings[12] __attribute__((section(".data.measure_vm"))) = {0};

static volatile u8 *record(int tile)
{
    if (tile >= 24) return (volatile u8 *)math_buttons[tile - 24];
    return BUTTONS + 0x250 + 10 * tile;
}

static int tile_id(int tile)
{
    if (tile < 12) return tile + 1;
    return tile < 24 ? 11 - tile : tile - 11;
}

static void header(int x, int y, int ch)
{
    const signed char *entry = (const signed char *)(0x42c2fe74u + (23 + (ch == 1)) * 416);
    const char *title = *(const char *const *)entry;
    int dx = entry[404], dy = entry[405];
    if (ch == 2) {
        title = "M parameter measurement";
        dx = dy = 0;
    }
    stock_font_mode(1);
    stock_colour(THEME[1]);
    stock_glyph(x + 20, y, 0x40089ec8u, 2, 2, 0);
    stock_colour(THEME[1]);
    stock_text(x + 65 + dx, y + 3 + dy, title, 1, 2, 0);
    /* The factory leaves CH2 buttons in mode 1. Its narrower glyphs
     * and centering must survive the three-section layout too. */
    if (ch != 1) stock_font_mode(2);
}

void measure_menu_draw(void)
{
    static const char labels[12][5] = {
        "Vmax", "Vmin", "Vavg", "Vrms", "Vp", "Vpp", "F", "T", "T+", "T-", "Du+", "Du-"
    };
    int x = LAYOUT[0], y = LAYOUT[1], math = math_enabled;
    stock_font_set(0x42e658d8u);
    stock_font_mode(1);
    stock_colour(THEME[0]);
    stock_fill_rect(x, y, LAYOUT[2], LAYOUT[3]);
    if (math) menu_panel_join(x, y);

    signed char selection[36];
    int count = measure_visible(selection);
    for (int ch = 0; ch < 2 + math; ++ch) {
        int base = y + ch * (math ? 153 : 230);
        header(x, base + (math ? 16 : 20), ch);
        for (int k = 0; k < 12; ++k) {
            int tile = ch * 12 + k;
            int id = tile_id(tile), selected = 0;
            for (int i = 0; i < count; ++i)
                if (selection[i] == id) { selected = 1; break; }
            int left = x + 20 + 85 * (k % 6);
            int top = base + (math ? 50 : 80) + (k / 6) * (math ? 50 : 85);
            int pad = math ? 4 : 15;
            volatile u8 *button = record(tile);
            stock_set_rect(left, top - pad, 80, 40 + 2 * pad, button);
            stock_colour(THEME[button[1] ? 2 : selected ? 4 : 3]);
            stock_fill_rect(left, top, 80, 40);
            if (button[1]) continue;
            stock_colour(selected ? 0 : THEME[5]);
            /* Keep the factory Du button spelling and its Dt centering. */
            int width = stock_text_width(k < 10 ? labels[k] : k == 10 ? "Dt+" : "Dt-");
            stock_plain_text(left + ((80 - width) >> 1), top + 12, labels[k]);
        }
    }
}

__attribute__((section(".text.measure_buttons")))
void measure_buttons(void)
{
    int limit = math_enabled ? 36 : 24;
    for (int tile = 0; tile < limit; ++tile) {
        volatile u8 *button = record(tile);
        stock_touch_button(button);
        if (button[0] == 2) {
            button[0] = 0;
            BUTTONS[0] = 0;
            measure_toggle(tile_id(tile));
            return;
        }
    }
}

/* Keep six pixels beside and below the Zoom cursor panel. Spend up to
 * three pixels from the factory bottom margin first. Distribute any
 * remaining shortfall across the full-width rows, keeping the font size. */
void measure_panel_draw(void)
{
    if (!math_enabled) { stock_measure_panel(); return; }
    if (*(const volatile u8 *)0x42e68bc7u || ACTIVE(0x29)) return;
    signed char list[36];
    int n = measure_visible(list);
    int has_math = 0;
    for (int i = 0; i < n; ++i)
        if (list[i] > 12) { has_math = 1; break; }
    int beside = n && ACTIVE(0x2aa) && ACTIVE(0x803);
    int wide_rows = n > 24 ? 4 : (n + 5) / 6;
    int extra = beside ? zoom_cursor_end(n) + 6 - (542 - 24 * wide_rows) : 0;
    if (!has_math && extra <= 0) { stock_measure_panel(); return; }
    if (has_math) math_measure_values(measure_readings);
    int trim = extra > 3 ? extra - 3 : 0;
    int y = 542 + (extra > 0 ? extra - trim : 0), height = 24;
    for (int i = 0; i < n; ++i) {
        int col = i % 6, row = i / 6;
        int inset = row >= 4 && beside;
        int x = inset ? 152 + 130 * col : 11 + 155 * col;
        if (!col) {
            height = 24;
            if (trim && row < wide_rows) height -= (trim + row) / wide_rows;
            y -= height;
        }
        /* Extend the last inset background to the same right edge as CH. */
        int width = inset ? (col == 5 ? 139 : 130) : 155;
        stock_colour(0x44333333u);
        if (col != 5 && i == n - 1) {
            stock_fill_rect(x, y, width - 6, height);
            int edge = x + width - 6;
            for (int j = 0; j < height; ++j) stock_span(y + j, edge, edge + j);
        } else {
            stock_fill_rect(x, y, width, height);
        }
        int id = list[i], ch = id > 12 ? 2 : id < 0;
        int kind = id > 12 ? id - 12 : id < 0 ? -id : id;
        stock_measure_item(inset ? x + 3 : 16 + 162 * col, y + 3, ch, kind);
    }
}
