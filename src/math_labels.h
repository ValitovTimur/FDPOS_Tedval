/* Marker geometry is shared by the full frame, Roll strips and touch picking. */
enum { BESIDE, OUTLINED, LONG_TAG, BELOW, PER_DIV };
extern unsigned char math_label_variant;

struct label_box { int first, last, top, bottom, arrow; };

void math_marker_span(struct plot_context *p, int first, int last);
int math_eye_start(const struct plot_context *p, int eye_y);
int math_nearby_inputs(int view, int y, int radius, int hidden_only);
void math_label_box(struct plot_context *p, struct label_box *box);
void math_label_bounds(int view, struct label_box *box);

static inline int label_contains(const struct label_box *b, int x, int y)
{
    if (x < b->first || x > b->last || y < b->top || y > b->bottom) return 0;
    return !b->arrow || x <= b->last - __builtin_abs(y - b->top - 7);
}
