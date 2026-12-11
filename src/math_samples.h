/* Common capture calibration and time projection for the two Math painters. */
#ifndef MATH_SAMPLES_H
#define MATH_SAMPLES_H
#include "math_view.h"

struct conversion {
    int weight1, weight2;
    long long baseline, divisor;
};

struct window {
    long long position, step;
    long long first_q16, end_q16;
    int end;
};

void conversion_setup(struct conversion *c, int q, int ch1, int ch2, int view);
long long math_weighted_sample(const struct conversion *c, unsigned index);
int window_setup(struct window *w, int xdiv, int stopped, int detail);
unsigned math_light_base(void);
unsigned math_trace_ink(void);
unsigned math_veiled_ink(unsigned ink);
void math_samples_render(struct plot_context *p);
void math_samples_range(struct plot_context *p, int first, int last);
void math_wave_in_view(struct plot_context *p);
int math_heat_distance(int x, int y, int view, int radius);

#endif
