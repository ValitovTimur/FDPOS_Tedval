/* Visibility is a drawing preference for each physical input. Both controls
 * use this mask, independently of Math acquisition and the channel ON switch. */
#define SYS 0x40544e68u
#define BYTE(off) (*(const volatile unsigned char *)(SYS + (off)))
#define WORD(off) (*(const volatile unsigned int *)(SYS + (off)))
#define TOUCH ((volatile unsigned char *)0x42e68bb0u)
#define TOUCH_HALF(off) (*(const volatile unsigned short *)(TOUCH + (off)))

enum {
    EYE_X = 286, EYE_Y = 22, EYE_WIDTH = 60, EYE_HEIGHT = 28, SWITCH_X = 370,
    GLYPH_WIDTH = 36, GLYPH_HEIGHT = 18, HIDDEN_COLOUR = 0x880015u
};
unsigned char math_trace_hidden_mask __attribute__((section(".data.channel_visibility"))) = 0;

extern void stock_colour(unsigned int colour);
extern void stock_span(int y, int left, int right);
extern void stock_windows_mark_dirty(void);

static unsigned int channel_enabled(unsigned int ch)
{
    return BYTE(ch ? 0x102 : 0x3e);
}

unsigned int trace_is_visible(unsigned int ch)
{
    return channel_enabled(ch) && !(math_trace_hidden_mask & (1u << ch));
}

void trace_toggle_visibility(unsigned int ch)
{
    if (channel_enabled(ch)) {
        math_trace_hidden_mask ^= 1u << ch;
        stock_windows_mark_dirty();
    }
}

void draw_channel_eye(int switch_x, int switch_y, unsigned int enabled, unsigned int ch)
{
    /* Upper lid, mirrored at its centre. Separate spans leave the background
     * of the native row visible around the pupil in every button state. */
    static const unsigned char rim[] = {13, 10, 8, 6, 4, 3, 2, 1, 0};
    static const unsigned char pupil[] = {2, 3, 4, 4};
    unsigned int colour = WORD(0x3dd570); /* factory disabled switch */
    if (enabled)
        colour = (math_trace_hidden_mask & (1u << ch)) ? HIDDEN_COLOUR : WORD(0x3dd56c);
    stock_colour(colour);
    /* Centre the glyph in the original touch area. The switch body starts at +2. */
    int x = switch_x + EYE_X - SWITCH_X + (EYE_WIDTH - GLYPH_WIDTH) / 2;
    int y = switch_y + 2 + (EYE_HEIGHT - GLYPH_HEIGHT) / 2;
    for (int row = 0; row < GLYPH_HEIGHT; ++row) {
        int j = row < GLYPH_HEIGHT / 2 ? row : GLYPH_HEIGHT - 1 - row;
        int left = rim[j];
        if (j < 2) {
            stock_span(y + row, x + left, x + GLYPH_WIDTH - 1 - left);
        } else {
            int inside = rim[j - 2];
            stock_span(y + row, x + left, x + inside);
            stock_span(y + row, x + GLYPH_WIDTH - 1 - inside, x + GLYPH_WIDTH - 1 - left);
            if (j >= 5) {
                int radius = pupil[j - 5];
                stock_span(y + row, x + GLYPH_WIDTH / 2 - radius, x + GLYPH_WIDTH / 2 - 1 + radius);
            }
        }
    }
}

/* The marker is an indicator only. Write its ink directly so a live Roll
 * strip never changes the stock drawing pen or touches adjacent columns. */
void draw_marker_eye(int x, int y, int left, int right)
{
    static const unsigned short rows[] = {
        0b000001111100000,
        0b000111000111000,
        0b001100010001100,
        0b011000111000110,
        0b110001111100011
    };
    const unsigned short ink = ((HIDDEN_COLOUR >> 8) & 0xf800) |
                               ((HIDDEN_COLOUR >> 5) & 0x07e0) |
                               ((HIDDEN_COLOUR >> 3) & 0x001f);
    unsigned short *frame = *(unsigned short * volatile *)0x40095498u;
    for (int dy = -4; dy <= 4; ++dy) {
        unsigned int bits = rows[4 - (dy < 0 ? -dy : dy)];
        for (int col = x; bits && col <= right; ++col, bits >>= 1)
            if (col >= left && (bits & 1))
                frame[(y + dy) * 1022 + col] = ink;
    }
}

unsigned int channel_eye_touch(unsigned int ch)
{
    /* The factory channel cards each carry their own x/y in the window table.
     * Its enable button accepts the whole first row. Reserve the eye and the
     * gap here, before the stock group can treat the same tap as ON/OFF. */
    const volatile unsigned short *origin =
        (const volatile unsigned short *)(0x42e64520u + 0xbcu + 14u * ch);
    int x = (int)TOUCH_HALF(4) - origin[0];
    int y = (int)TOUCH_HALF(6) - origin[1];
    if (x < EYE_X || x >= SWITCH_X || y <= 5 || y >= 65)
        return 0;
    unsigned int phase = TOUCH[12];
    TOUCH[12] = 0;
    if (phase == 2 && x < EYE_X + EYE_WIDTH && y >= EYE_Y && y < EYE_Y + EYE_HEIGHT)
        trace_toggle_visibility(ch);
    return 1;
}
