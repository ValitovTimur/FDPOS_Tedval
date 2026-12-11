/* Native M labels and their menu samples share the exact same pixel painter.
 * Use column masks so the live Roll path writes only the completed strip. */
#include "math_view.h"
#include "math_labels.h"

typedef unsigned short pixel;
typedef unsigned char u8;
enum { STRIDE = 1022, INK = 0xbbca, SHADOW = 0, WARM = 0xf656,
       RULE = 0x5965, GRID = 0x3186, LCD_HEIGHT = 600 };
u8 math_label_variant __attribute__((section(".data.variant"))) = BESIDE;
extern u8 math_operation, math_popup_open;
extern unsigned int math_scale_uv;
extern void stock_colour(unsigned int);
extern void stock_fill_rect(int, int, int, int);
extern void stock_plain_text(int, int, const char *);

struct surface { pixel *frame; int first, last; };
struct caption { int width; u8 column[68]; };

/* Trimmed masks from FNIRSI's 0x42e64f58 and 0x42e65418 fonts, bit 0 at
 * the top. The 1 includes the same two-step shoulder as the selector hint. */
static const struct glyph { u8 width, bits[10]; } glyphs[] = {
    {6, {0x7e, 0xff, 0x81, 0x81, 0xff, 0x7e}}, /* 0 */
    {4, {0x04, 0x06, 0xff, 0xff}}, /* 1 */
    {6, {0xc1, 0xe1, 0xb1, 0x99, 0x8f, 0x86}}, /* 2 */
    {5, {0x8f, 0x8f, 0x89, 0xf9, 0x71}}, /* 5 */
    {8, {0xfc, 0xfc, 0x04, 0xfc, 0xfc, 0x04, 0xfc, 0xf8}}, /* m */
    {6, {0x0f, 0x3f, 0xf0, 0xf0, 0x3f, 0x0f}}, /* V */
    {5, {0xc0, 0xf0, 0x3c, 0x0f, 0x03}}, /* / */
    {6, {0x78, 0xfc, 0x84, 0x84, 0xff, 0xff}}, /* d */
    {2, {0xfd, 0xfd}}, /* i */
    {6, {0x1c, 0x7c, 0xe0, 0xe0, 0x7c, 0x1c}}, /* v */
    {7, {0x7e, 0xff, 0x81, 0x81, 0x81, 0xff, 0x7e}}, /* 0 */
    {4, {0x04, 0x06, 0xff, 0xff}}, /* 1 */
    {6, {0xc1, 0xe1, 0xb1, 0x99, 0x8f, 0x86}}, /* 2 */
    {6, {0x8f, 0x8f, 0x89, 0x89, 0xf9, 0x71}}, /* 5 */
    {10, {0xfc, 0xfc, 0x04, 0x04, 0xfc, 0xfc, 0x04, 0x04, 0xfc, 0xf8}}, /* m */
    {7, {0x1f, 0x3f, 0x60, 0xc0, 0x60, 0x3f, 0x1f}}, /* V */
};

static void append(struct caption *s, int id)
{
    const struct glyph *g = &glyphs[id];
    for (int i = 0; i < g->width; i++)
        s->column[s->width++] = g->bits[i];
    s->column[s->width++] = 0;
}

/* Every step is a 1, 2 or 5 followed by up to three zeroes. */
static void format(struct caption *s, int style)
{
    int uv = math_scale_uv ? (int)math_scale_uv : 500000;
    int mv = uv < 1000000;
    int n = mv ? uv / 1000 : uv / 1000000;
    if (n <= 0) n = 1;
    int wide = (style == LONG_TAG || style == OUTLINED) ? 10 : 0;
    int zeros = 0;
    while (n >= 10) { n /= 10; zeros++; }
    if (n != 1 && n != 2 && n != 5) n = 1;
    s->width = 0;
    append(s, wide + (n == 5 ? 3 : n));
    while (zeros-- > 0) append(s, wide);
    s->column[s->width++] = 0;
    if (mv) append(s, wide + 4);
    append(s, wide + 5);
    if (style == PER_DIV)
        for (int i = 6; i <= 9; i++) append(s, i);
    s->width--;
}

static void span(const struct surface *s, int x, int end, int y, pixel ink)
{
    if (x < s->first) x = s->first;
    if (end > s->last) end = s->last;
    for (; x <= end; x++) s->frame[y * STRIDE + x] = ink;
}

static void print_value(const struct surface *s, const struct caption *v,
                        int x, int y, int style)
{
    int halo = style != OUTLINED && style != LONG_TAG;
    pixel ink = style == OUTLINED ? WARM : style == LONG_TAG ? SHADOW : INK;
    int first = s->first - x, last = s->last - x;
    if (first < -halo) first = -halo;
    if (last > v->width - 1 + halo) last = v->width - 1 + halo;
    for (int dx = first; dx <= last; dx++) {
        unsigned bits = (unsigned)dx < (unsigned)v->width ? v->column[dx] : 0;
        unsigned edges = 0;
        if (halo) {
            edges = bits;
            if (dx > 0) edges |= v->column[dx - 1];
            if (dx + 1 < v->width) edges |= v->column[dx + 1];
            edges |= (edges << 1) | (edges << 2);
        }
        bits <<= 1;
        pixel *p = s->frame + (y - 1) * STRIDE + x + dx;
        for (; bits || edges; bits >>= 1, edges >>= 1, p += STRIDE) {
            if (bits & 1) *p = ink;
            else if (edges & 1) *p = SHADOW;
        }
    }
}

/* x denotes the column immediately before the arrow, y its zero level.
 * shift leaves room for a nearby input marker or a hidden-trace eye. */
static void paint(const struct surface *s, int x, int y, const struct caption *v,
                  int style, int shift, int below)
{
    static const pixel mask[15] = {
        0,0,0,0x306,0x18c,0x1dc,0x174,0x174,0x124,0x124,0x104,0x38e,0,0,0
    };
    int tip = style == LONG_TAG ? v->width + 30 : 19;
    if (s->first <= x + tip) {
        for (int dy = -7; dy <= 7; dy++) {
            int a = __builtin_abs(dy), r = y + dy;
            span(s, x + 1, x + tip - a, r, INK);
            unsigned bits = mask[dy + 7];
            if (!a) bits |= 0xf800;
            if (!math_operation && a < 3) bits |= 0x2000;
            for (int col = x + 1; bits; col++, bits >>= 1)
                if ((bits & 1) && col >= s->first && col <= s->last)
                    s->frame[r * STRIDE + col] = SHADOW;
            if (style == LONG_TAG && a <= 4) span(s, x + 19, x + 19, r, RULE);
        }
    }
    x += shift;
    if (style == OUTLINED) {
        for (int dy = -7; dy <= 7; dy++) {
            int a = __builtin_abs(dy), cut = a > 5 ? a - 5 : 0;
            int l = x + 22 + cut, r = x + 28 + v->width - cut;
            span(s, l, r, y + dy, INK);
            if (a != 7) span(s, l + 1, r - 1, y + dy, SHADOW);
        }
    }
    int start = style == BELOW ? 2 : style == LONG_TAG ? 22 : style == OUTLINED ? 25 : 23;
    print_value(s, v, x + start, y + (style == BELOW ? below : -4), style);
}

static int marker_center(const struct plot_context *p)
{
    if (p->zero < p->top + 7) return p->top + 7;
    if (p->zero > p->bottom - 6) return p->bottom - 6;
    return p->zero;
}

int math_eye_start(const struct plot_context *p, int eye_y)
{
    if (math_label_variant != LONG_TAG || __builtin_abs(eye_y - marker_center(p)) > 11)
        return 22;
    struct caption v;
    format(&v, LONG_TAG);
    return 33 + v.width;
}

struct layout { int x, y, shift, below, style; struct caption text; };

static void layout(struct layout *l, const struct plot_context *p)
{
    l->x = p->left - 1;
    l->y = marker_center(p);
    l->style = math_label_variant;
    l->shift = 0;
    l->below = 10;
    format(&l->text, l->style);
    if (l->style == BELOW) {
        /* Prefer the lower edge. Flip above near a pane boundary or a CH tag. */
        int bottom = l->y + 18 <= p->bottom;
        int top = l->y - 18 >= p->top;
        int occupied = math_nearby_inputs(p->view, l->y + 14, 12, 0);
        if (top && (!bottom || (occupied && !math_nearby_inputs(p->view, l->y - 14, 12, 0))))
            l->below = -17;
        if (math_nearby_inputs(p->view, l->y + l->below + 4, 12, 0)) {
            l->shift = 20;
            if (math_nearby_inputs(p->view, l->y + l->below + 4, 10, 1)) l->shift = 54;
        }
    } else if (l->style != LONG_TAG) {
        int n = math_nearby_inputs(p->view, l->y, 12, 1);
        /* CH2 can occupy the second eye position even when only CH2 is
         * close enough to touch the caption. Include its neighbour. */
        if (n) l->shift = math_nearby_inputs(p->view, l->y, 21, 1) == 1 ? 17 : 34;
    }
}

void math_marker_span(struct plot_context *p, int first, int last)
{
    struct layout l;
    layout(&l, p);
    struct surface s = {p->frame, first, last};
    paint(&s, l.x, l.y, &l.text, l.style, l.shift, l.below);
}

void math_marker_in_view(struct plot_context *p)
{
    math_marker_span(p, p->left, p->right);
}

/* Treat extra label ink as part of the tag, never as a waveform sample. */
void math_label_box(struct plot_context *p, struct label_box *box)
{
    struct layout l;
    layout(&l, p);
    int h = l.style == LONG_TAG || l.style == OUTLINED ? 7 : 4;
    int x = l.x + l.shift;
    static const u8 first[] = {23,22,20,2,23}, last[] = {22,28,30,1,22};
    box->first = x + first[l.style];
    box->last = x + l.text.width + last[l.style];
    box->top = l.y + (l.style == BELOW ? l.below : -h);
    box->bottom = box->top + (h == 7 ? 14 : 7);
    box->arrow = l.style == LONG_TAG;
}

static void bridge(int x, int y, int vertical, int radius)
{
    static const u8 curve[] = {4,1,0,1,4};
    for (int i = 0; i < 5; i++) {
        int r = radius + curve[i];
        if (vertical) stock_fill_rect(x + i, y - r, 1, 2*r + 1);
        else stock_fill_rect(x - r, y + i, 2*r + 1, 1);
    }
}

void menu_panel_join(int x, int y)
{
    if (y < 5 || y >= LCD_HEIGHT) return;
    /* The first open slides an off-screen layer from y downwards. Paint
     * the five rows above it on the stock scene for both redraw paths. */
    pixel *scene = *(pixel * const volatile *)0x40034524u;
    struct surface s = {scene, 0, STRIDE - 1};
    for (int i = -2; i <= 2; i++) {
        int r = 34 + i*i;
        span(&s, x + 51 - r, x + 51 + r, y - 3 + i, 0x2104);
    }
}

void function_panel_join(int x)
{
    menu_panel_join(x, *(const volatile unsigned short *)0x42e645b4u);
}

/* Window 3 already selected black. The stock tiles end at 933, and the
 * separately painted battery window covers only part of the last gutter. */
void restore_panel_margins(void)
{
    stock_fill_rect(119, 44, 77, 4);
    stock_fill_rect(225, 44, 77, 4);
    stock_fill_rect(934, 552, 17, 48);
}

/* A fixed sample keeps all styles directly comparable even with Math off. */
static void preview(int x, int y, int style, int wave, const struct caption *v)
{
    /* Row coordinates for one period of the reference waveform. */
    static const u8 sine[] = {
        14,13,13,12,11,11,10,10,9,8,8,8,7,7,6,6,6,6,5,5,5,5,5,5,5,5,5,6,6,6,7,
        7,7,8,8,9,9,10,10,11,12,12,13,14,14,15,16,16,17,18,18,19,20,20,21,21,22,22,23,23,23,24,
        24,24,25,25,25,25,25,25,25,25,25,24,24,24,24,23,23,22,22,22,21,20,20,19,19,18,17,17,16,15,15
    };
    pixel *frame = *(pixel * volatile *)0x40095498u;
    struct surface s = {frame, x, x + 163};
    int mid = y + (style == BELOW ? 10 : 15);
    for (int dy = 0; dy < 30; dy++) {
        span(&s, x, x + 163, y + dy, SHADOW);
        frame[(y + dy)*STRIDE + x + 95] = GRID;
    }
    span(&s, x, x + 163, mid, GRID);
    for (int i = 19; i < 164; i += 19)
        for (int dy = -2; dy <= 2; dy++) frame[(mid + dy)*STRIDE + x + i] = GRID;
    if (wave) {
        int phase = 0;
        for (int i = 0; i < 164; i++) {
            frame[(y + sine[phase])*STRIDE + x + i] = INK;
            if (++phase == (int)sizeof(sine)) phase = 0;
        }
    }
    paint(&s, x, mid, v, style, 0, 10);
}

void math_label_options(int x, int y, const unsigned *theme)
{
    static const char ids[][2] = {"A","B","C","D","E"};
    int style = math_label_variant;
    if (x < 0 || x + 395 > STRIDE || y < 0 || y + 174 > LCD_HEIGHT) return;
    stock_colour(theme[0]);
    bridge(x, y + 29, 1, 23);
    stock_colour(theme[1]);
    stock_plain_text(x + 24, y + 146, "Label Variants");
    stock_plain_text(x + 318 + (style != 0), y + 145, ids[style]);
    stock_colour(theme[4]);
    for (int i = 0; i < 21; i++) {
        int r = i < 14 ? 7 : 20 - i;
        stock_fill_rect(x + 355 - r, y + 142 + i, 2*r + 1, 1);
    }
    if (math_popup_open != 2 || y + 369 > LCD_HEIGHT) return;
    stock_colour(theme[0]);
    stock_fill_rect(x + 5, y + 179, 390, 190);
    bridge(x + 355, y + 174, 0, 19);
    for (int j = 0; j < 5; j++) {
        int row = y + 186 + j*35;
        stock_colour(theme[j == style ? 4 : 3]);
        stock_fill_rect(x + 15, row, 370, 34);
        stock_colour(j == style ? 0xffffffu : theme[1]);
        stock_plain_text(x + 30 + (j != 0), row + 10, ids[j]);
        struct caption v;
        format(&v, j);
        preview(x + 53, row + 2, j, 0, &v);
        preview(x + 219, row + 2, j, 1, &v);
    }
}
