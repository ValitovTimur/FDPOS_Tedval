/* Each pane projects one time window of the same captured channel pair. */
enum math_view { VIEW_NORMAL, VIEW_OVERVIEW, VIEW_DETAIL };

/* The assembly column and marker rasterizers use these word offsets. */
struct plot_context {
    void *frame;
    int zero, left, right, top, bottom;
    int previous_x, previous_top, previous_bottom;
    enum math_view view;
    unsigned ink; /* RGB565 for the solid trace, offset 40 */
};
