/* FNIRSI 20250619, System -> USB connect. Window 32 owns the choice,
 * the stock disk screen and the native Return bar in all states. */
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

#define THEME ((const volatile u32 *)0x409223b8u)
#define TOUCH_TABLE ((volatile u8 *)0x42e61ff8u)
#define RETURN_BUTTON (TOUCH_TABLE + 0x19c)
#define USB_RECT ((const volatile u16 *)0x42e646e6u)
#define SELECTOR_DATA __attribute__((section(".data.usb_selector")))

extern void stock_colour(u32);
extern void stock_fill_rect(int, int, int, int);
extern void stock_text(int, int, const char *, int, int, int);
extern void stock_font_mode(unsigned);
extern void stock_arrow(int, int);
extern void stock_set_rect(int, int, int, int, volatile u8 *);
extern void stock_touch_button(volatile u8 *);
extern void stock_windows_mark_dirty(void);
extern void stock_usb_disk_enter(void);
extern void stock_usb_disk_exit(void);
extern int usb_snapshot_start(void);
extern void usb_snapshot_stop(void);
extern unsigned usb_snapshot_active(void);

/* Isolate these records from the adjacent controls in the factory table. */
u8 usb_selector_storage SELECTOR_DATA = 0;
static u8 start_failed SELECTOR_DATA = 0;
static u16 buttons[2][5] SELECTOR_DATA = {{0}};

enum { BUTTON_W = 414, BUTTON_H = 60, PITCH = 68 };

void usb_selector_open(void)
{
    usb_selector_storage = 0;
    start_failed = 0;
    buttons[0][0] = buttons[1][0] = 0;
}

void usb_selector_draw_choices(void)
{
    int x = USB_RECT[0] + (USB_RECT[2] - BUTTON_W) / 2;
    int top = USB_RECT[1] + (USB_RECT[3] - 2 * PITCH) / 2 - 12;
    int active = usb_snapshot_active();
    stock_font_mode(2);
    for (int i = 0; i < 2; ++i) {
        int y = top + PITCH * i;
        volatile u8 *record = (volatile u8 *)buttons[i];
        const char *label = !i ? "File Sharing" :
            active ? "Stop mirroring" : "Screen Mirroring and Control";
        stock_set_rect(x, y, BUTTON_W, BUTTON_H, record);
        stock_colour(record[1] ? THEME[2] : 0x252525u);
        stock_fill_rect(x, y, BUTTON_W, BUTTON_H);
        stock_colour(THEME[1]);
        stock_text(x + 24, y + 20, label, 1, 2, 0);
        stock_arrow(x + BUTTON_W - 46, y + 19);
    }
    stock_colour(THEME[1]);
    stock_text(x, top + 2 * PITCH + 12,
               start_failed ? "USB could not start. Tap to retry." :
               active ? "Screen mirroring and control are active" : "View and control the screen from your PC",
               1, 2, 0);
}

void usb_selector_touch(void)
{
    stock_touch_button(RETURN_BUTTON);
    if (usb_selector_storage || RETURN_BUTTON[0] == 2) return;
    for (int i = 0; i < 2; ++i) {
        volatile u8 *record = (volatile u8 *)buttons[i];
        stock_touch_button(record);
        if (record[0] != 2) continue;
        buttons[i][0] = 0;
        TOUCH_TABLE[0] = 0;
        if (!i) {
            if (usb_snapshot_active()) usb_snapshot_stop();
            usb_selector_storage = 1;
            stock_usb_disk_enter();
            stock_windows_mark_dirty();
        } else {
            if (usb_snapshot_active()) {
                usb_snapshot_stop();
            } else if (!usb_snapshot_start()) {
                start_failed = 1;
                stock_windows_mark_dirty();
                return;
            }
            /* Run the factory's window reset, clear and reopen sequence. */
            RETURN_BUTTON[0] = 2;
        }
        return;
    }
}

void usb_selector_exit(void)
{
    /* Only File Sharing mounted a disk on the host. A selector cancel
     * while mirroring should return to the scope with the session live. */
    if (usb_selector_storage) {
        usb_selector_storage = 0;
        stock_usb_disk_exit();
    }
}
