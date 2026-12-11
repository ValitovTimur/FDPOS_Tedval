#ifndef MEASURE_ORDER_H
#define MEASURE_ORDER_H

/* CH1 = 1..12, CH2 = -1..-12, M = 13..24. Zero terminates short lists. */
extern signed char measure_order[36];
void measure_sync(void);
void measure_toggle(int id);
int measure_visible(signed char *dst);
int zoom_cursor_end(int count);
void measure_restore(const unsigned char *saved);

/* R21's Thumb CPU implements unsigned byte loads but not LDRSB. */
static inline int measure_id(int i)
{
    int v = ((const volatile unsigned char *)measure_order)[i];
    return (v ^ 128) - 128;
}
#endif
