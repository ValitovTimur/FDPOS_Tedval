/* One GUI contact from the selected mirroring interface. The USB IRQ publishes
 * a gesture and the stock GT911 poll consumes its edges on the UI thread.
 * Local input is read on every poll and can take over at any time. */
typedef unsigned char u8;
typedef unsigned int u32;

#define CLOCK_MS (*(volatile u32 *)0x42e68cd8u)
#define TOUCH_DOWN_XY (*(volatile u32 *)0x42e68bb4u)
#define TOUCH_PREV_XY (*(volatile u32 *)0x42e68bc0u)
#define HELD (1u << 31)

enum { DOWN, MOVE, UP, CANCEL };
enum { DROPPED, ACCEPTED, RETRY };
enum { LEASE_MS = 1500 };

static volatile u32 revision, gesture, first_point, last_point, last_event_ms;
static volatile u8 phase;
static volatile u32 retired;
static volatile u8 local_contact;
static u32 presented, shown_point, pending_local;

/* Called on reset, detach, mode exit, or interface reconfiguration. The poll
 * still owns release of an already presented contact, even after USB stops. */
void usb_remote_cancel(void)
{
    phase = CANCEL;
    ++revision;
}

/* A single request carries both coordinates and the phase. Record the first
 * and final coordinates separately, so a quick down/move/up between two
 * hardware polls still gives the stock UI the proper press and release. */
unsigned usb_remote_event(unsigned action, unsigned x, unsigned y)
{
    u32 now = CLOCK_MS;
    u32 point = HELD | x | (y << 16);
    if (action == CANCEL) {
        usb_remote_cancel();
        return ACCEPTED;
    }
    if (local_contact)
        return DROPPED;
    if (action == DOWN) {
        if (gesture != retired)
            return RETRY;
        first_point = point;
        ++gesture;
    } else {
        if (gesture == retired || phase == UP || phase == CANCEL)
            return DROPPED;
        if ((u32)(now - last_event_ms) >= LEASE_MS) {
            usb_remote_cancel();
            return DROPPED;
        }
    }
    last_point = point;
    last_event_ms = now;
    phase = (u8)action;
    ++revision;
    return ACCEPTED;
}

/* x in bits 0..15, y in 16..30, contact in bit 31. Zero is a release.
 * This point is handed to FNIRSI's original press/hold/release latch. */
u32 usb_remote_sample(u32 physical)
{
    /* A physical press which interrupted a remote hold gets its own down
     * edge after the cancellation edge, even if it lasted just one poll. */
    if (pending_local) {
        u32 point = pending_local;
        pending_local = 0;
        local_contact = 1;
        return point;
    }
    u8 previous_local = local_contact;
    local_contact = physical != 0;
    if (previous_local && !physical)
        return 0;

    u32 id, start, end, when, before;
    u8 action;
    /* The USB IRQ may preempt this foreground read. It publishes revision
     * last. Snapshot a single complete event without masking IRQs. */
    do {
        before = revision;
        id = gesture;
        if (id == retired) return physical;
        start = first_point;
        end = last_point;
        when = last_event_ms;
        action = phase;
    } while (before != revision);

    if (physical || action == CANCEL || (u32)(CLOCK_MS - when) >= LEASE_MS) {
        if (presented == id) {
            /* FNIRSI tests the down point for buttons, including on release.
             * Invalidate both hit-test points on cancellation. */
            TOUCH_DOWN_XY = 0;
            TOUCH_PREV_XY = 0;
            pending_local = physical;
            physical = 0;
        }
        retired = id;
        return physical;
    }
    if (presented != id) {
        presented = id;
        shown_point = start;
        return start;
    }
    if (action == UP && end == shown_point) {
        retired = id;
        return 0;
    }
    shown_point = end;
    return end;
}
