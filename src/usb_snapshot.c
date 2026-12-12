/* LCD snapshots and touchscreen input over the private WebUSB bench interface.
 * USB IRQ handles setup and host-paced packets. Only the UI loop reads the LCD. */
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

#define W8(addr) (*(volatile u8 *)(addr))
#define W16(addr) (*(volatile u16 *)(addr))
#define W32(addr) (*(volatile u32 *)(addr))
#define FN(addr, result, ...) ((result (*)(__VA_ARGS__))(addr))

extern void usb_remote_cancel(void);
extern unsigned usb_remote_event(unsigned action, unsigned x, unsigned y);

enum { USB_SNAPSHOT = 5, WIDTH = 1022, HEIGHT = 600, FRAME_BYTES = WIDTH * HEIGHT * 2,
       CHUNK = 4096, IDLE = 0, PENDING = 1, READY = 2 };
#define FRONT ((const void *)0x41fb8fe8u)
/* Private upper DDR. All 64 MiB from 0x40000000 are identity-mapped. Stock
 * zero-init ends at 0x42e68d24; documented exception stacks end at 0x43068d28.
 * This range is outside the present, scratch, acquisition and generator buffers. */
#define FROZEN ((u8 *)0x43800000u)
#define USB_TYPE W8(0x42e68d1fu)
#define SPEED W8(0x42e68d20u)
#define TIME_MS W32(0x42e68cd8u)
#define EP0_STATE W32(0x42e68cf8u)
#define TX_SIZE W32(0x42e68cfcu)
#define TX_POS W32(0x42e68d00u)
#define TX_DATA W32(0x42e68d08u)
#define INTF 0
#define MS_VENDOR 0x28
#define ALIGNED __attribute__((aligned(4)))
#define PACKED __attribute__((packed))

/* 1209:0001 is pid.codes' shared, private-test PID. It is not unique and
 * is not a distributable product identity. Class/subclass/protocol and the
 * FDSS handshake distinguish the bench protocol from other test devices. */
static const u8 device[] ALIGNED = {18,1,0x10,0x02, 0,0,0,64, 0x09,0x12,1,0, 0x02,0x01,1,2,0,1};
static const u8 qualifier[] ALIGNED = {10,6,0x10,0x02,0,0,0,64,1,0};
/* Endpoint 1 IN carries pixel bytes. All commands stay on EP0. */
enum { BULK_EP=1, TX=2, CONFIG_BYTES=25 };
#define CONFIG(type, pkt) {9,type,CONFIG_BYTES,0,1,1,0,0x80,50, 9,4,INTF,0,1,0xff,0x46,1,0, \
                           7,5,0x80|BULK_EP,2,(pkt)&255,(pkt)>>8,0}
/* The stock writer uses word loads, including for the second descriptor. */
#define CONFIG_STRIDE ((CONFIG_BYTES+3u)&~3u)
static const u8 configuration[2][CONFIG_STRIDE] ALIGNED = {CONFIG(2,64),CONFIG(2,512)};
static const u8 other_speed[2][CONFIG_STRIDE] ALIGNED = {CONFIG(7,512),CONFIG(7,64)};
static const u8 language[] ALIGNED = {4,3,9,4};
#define USB_STRING(name, literal) static const struct PACKED { u8 bytes, type; u16 text[sizeof(u##literal)/2]; } name ALIGNED = {sizeof(u##literal),3,u##literal}
USB_STRING(manufacturer, "FDPOS_Tedval");
USB_STRING(product, "DPOS350P Screen Snapshot");

/* Microsoft OS 2.0 capability and its descriptor set, with the WinUSB
 * compatible ID and interface GUID on the device itself. This profile has
 * one configuration and one function, so Windows binds the parent device. */
struct MsSet {
    u16 total_header, type; u32 windows; u16 total;
    u16 compatible_length, compatible_type; char compatible[8], subcompatible[8];
    u16 property_length, property_type, reg_type, name_length;
    u16 name[sizeof(u"DeviceInterfaceGUIDs")/2]; u16 value_length;
    u16 value[sizeof(u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0")/2];
} PACKED;
enum { MS_TOTAL = sizeof(struct MsSet) };
static const struct MsSet ms_set ALIGNED = {
    10,0,0x06030000u,MS_TOTAL,
    20,3,"WINUSB",{0},
    MS_TOTAL-__builtin_offsetof(struct MsSet, property_length),4,7,sizeof(u"DeviceInterfaceGUIDs"),u"DeviceInterfaceGUIDs",
    sizeof(u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0"),u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0"
};
static const u8 bos[] ALIGNED = {
    5,15,33,0,1,
    28,16,5,0, 0xdf,0x60,0xdd,0xd8,0x89,0x45,0xc7,0x4c,0x9c,0xd2,0x65,0x9d,0x9e,0x64,0x8a,0x9f,
    0,0,3,6, MS_TOTAL & 255,MS_TOTAL >> 8,MS_VENDOR,0
};
struct Info { char signature[4]; u8 version,format; u16 width,height,chunk; u32 bytes; } PACKED;
static const struct Info info ALIGNED = { {'F','D','S','S'},4,1,WIDTH,HEIGHT,CHUNK,FRAME_BYTES };
_Static_assert(sizeof(info)==16 && MS_TOTAL==162,"USB descriptor layout");

/* State in initialized application-data region, independent of SD and profiles.
 * token/cursor may be read by both UI and IRQ, which execute on one core. */
static volatile u8 token, configured, request_rle;
static volatile u8 request_next_update;
static volatile u32 payload_bytes;  /* Published before completed_id. */
static volatile u32 last_request, generation, request_id, completed_id, expired_id;
static volatile u32 begin_ms;       /* Set once by BEGIN; STATUS renews last_request. */
struct FrameTiming {
    u8 token, flags;
    u16 reserved;
    u32 ui_interval_ms, waiting_ms, preparation_ms;
};
static volatile struct FrameTiming frame_timing;
_Static_assert(sizeof(frame_timing)==16, "Frame timing reply layout");

/* The foreground publishes both cadence fields by switching slots. A USB IRQ
 * can read the previous complete pair even halfway through the next update.
 * The session number invalidates a publication interrupted by a USB reset. */
struct UiCadence { u32 last_tick_ms, count, session; };
static volatile struct UiCadence cadence[2];
static volatile u32 cadence_slot, cadence_session;
static volatile u32 frozen_ui_count; /* Published before completed_id. */
static u32 last_ui_count;            /* USB side's last completed generation. */
static u8 have_last_ui;
/* Only the USB ISR and profile initialization/exit own the endpoint state. */
static u32 bulk_offset;
static u8 bulk_started, bulk_halted;
static u8 reply[4] ALIGNED;
static u32 meta[2];
static const u8 zeros[8] ALIGNED = {0};

unsigned usb_snapshot_active(void) { return USB_TYPE==USB_SNAPSHOT; }

static void invalidate(void) {
    usb_remote_cancel();
    request_id=0;
    configured=0;
    have_last_ui=0;
    ++cadence_session;
    bulk_started=bulk_halted=0;
}

/* Banked controller registers: restore the EP index before returning to EP0.
 * Stock usb_config_ep_in configures a double FIFO and enables this IRQ.
 * Keep the 0..63 byte EP0 FIFO separate. The stock allocator increments on
 * every SET_CONFIGURATION; the mirror profile owns the fixed 1 KiB offset. */
#define FIFO_OFFSET W32(0x42e68cf0u)
#define TX_IRQ_ENABLE W16(0x01c19048u)
#define EP_TX_MAX W16(0x01c19080u)
#define EP_TX_CSR W16(0x01c19082u)
enum { TX_MODE=0x2000, TX_FLUSH=0x08, TX_CLEAR_TOGGLE=0x40, TX_SEND_STALL=0x10 };

static unsigned select_endpoint(unsigned ep) {
    unsigned previous=FN(0x4006c5c0u,unsigned,void)();
    FN(0x4006c5ccu,void,unsigned)(ep);
    return previous;
}
static void restore_endpoint(unsigned previous) {
    FN(0x4006c5ccu,void,unsigned)(previous);
}
static unsigned bulk_packet_size(void) { return SPEED==3 ? 512u : 64u; }

static void configure_bulk(void) {
    unsigned previous=select_endpoint(BULK_EP);
    u32 saved_offset=FIFO_OFFSET;
    FIFO_OFFSET=1024;
    /* The stock HAL ORs the new maximum into TXMAXP. Clear the old speed. */
    EP_TX_MAX=0;
    FN(0x4006b4b8u,void,unsigned,unsigned,unsigned)(BULK_EP,bulk_packet_size(),4);
    FIFO_OFFSET=saved_offset;
    restore_endpoint(previous);
}

/* Both banks must be flushed. Normal frame cancellation preserves the USB
 * data toggle. Only an endpoint halt reset or a new configuration resets it. */
static void flush_bulk(unsigned flags) {
    unsigned previous=select_endpoint(BULK_EP);
    EP_TX_CSR=TX_MODE|TX_FLUSH|flags;
    EP_TX_CSR=TX_MODE|TX_FLUSH|flags;
    FN(0x4006c510u,void,unsigned,unsigned)(TX,BULK_EP);
    restore_endpoint(previous);
    bulk_started=0;
}

static void cancel_bulk(void) {
    if (bulk_started) flush_bulk(bulk_halted ? TX_SEND_STALL : 0);
}

static void disable_bulk(void) {
    TX_IRQ_ENABLE &= ~(1u<<BULK_EP);
    flush_bulk(TX_CLEAR_TOGGLE);
    bulk_halted=0;
}

int usb_snapshot_start(void) {
    if (usb_snapshot_active()) return 1;
    if (USB_TYPE) return 0;
    invalidate();
    if (FN(0x4006b6a4u,int,unsigned)(USB_SNAPSHOT)) {
        /* usb_device_init sets current_usb_type before it can return an error. */
        USB_TYPE=0;
        return 0;
    }
    /* FNIRSI's original enable mask omits the physical disconnect bit. */
    FN(0x4006c5acu,void,u32)(0x20);
    return 1;
}

void usb_snapshot_stop(void) {
    if (usb_snapshot_active()) {
        FN(0x4006b728u,void,void)();
        invalidate();
    }
}

unsigned usb_snapshot_misc(unsigned misc) {
    if (usb_snapshot_active() && (misc & 1u)) usb_remote_cancel(); /* bus suspend */
    if (usb_snapshot_active() && (misc & (4u|32u))) {
        if (configured) disable_bulk();
        invalidate();
        SPEED=0;
    }
    return FN(0x4006acdcu,unsigned,unsigned)(misc);
}

unsigned usb_snapshot_stall_check(unsigned endpoint_type) {
    if (!usb_snapshot_active())
        return FN(0x4006c85cu,unsigned,unsigned)(endpoint_type);
    if (FN(0x4006c788u,unsigned,void)())
        FN(0x4006c7acu,void,void)();
    return 0;
}

static unsigned frame_state(void) {
    u32 id=request_id;
    /* A STATUS interrupt can renew the lease while a foreground frame is
     * being checked. Read the lease first so it cannot be newer than now. */
    u32 renewed=last_request;
    if (!id || id==expired_id || !W32(0x42e68cf4u) || (u32)(TIME_MS-renewed)>10000u)
        return IDLE;
    return id==completed_id?READY:PENDING;
}

/* One packet per TX completion, never spin waiting for the host. This shares
 * the stock TX IRQ entry with File Sharing, whose handler is left intact. */
void usb_snapshot_tx(unsigned ep) {
    if (!usb_snapshot_active()) {
        FN(0x4006b0e0u,void,unsigned)(ep);
        return;
    }
    if (ep!=BULK_EP || !bulk_started || bulk_halted || bulk_offset>=payload_bytes) return;
    if (frame_state()!=READY) {
        cancel_bulk();
        return;
    }
    unsigned previous=select_endpoint(ep);
    if (!FN(0x4006ccb4u,unsigned,unsigned)(TX)) {
        unsigned n=bulk_packet_size();
        if (n>payload_bytes-bulk_offset) n=payload_bytes-bulk_offset;
        FN(0x4006cd10u,u32,void *,u32,const void *)((void *)0x01c19004u,n,FROZEN+bulk_offset);
        FN(0x4006cc3cu,int,u32,u32)(TX,1);
        bulk_offset+=n;
        last_request=TIME_MS;
    }
    restore_endpoint(previous);
}

/* Pack up to 128 RGB565 pixels per record. The high bit selects a run
 * (one pixel); literals carry all pixels. Runs may span rows. Write into
 * the ordinary frozen slot, never beyond its raw size. A zero return asks
 * the caller to overwrite it with an uncompressed snapshot. */
u32 usb_snapshot_encode(u8 *out, const u16 *in, u32 count) {
    u8 *const start = out;
    u8 *const limit = out + count * 2;
    const u16 *const end = in + count;
    while (in < end) {
        const u16 *block_end = end - in > 128 ? in + 128 : end;
        const u16 *next = in + 1;
        u16 pixel = *in;
        if (next < block_end && *next == pixel) {
            do { ++next; } while (next < block_end && *next == pixel);
            if (limit - out <= 3) return 0;
            *out++ = (u8)(0x80 | (next - in - 1));
            *out++ = (u8)pixel;
            *out++ = (u8)(pixel >> 8);
        } else {
            while (next < block_end && (next + 1 == end || next[0] != next[1])) ++next;
            unsigned n = (unsigned)(next - in);
            if ((unsigned)(limit - out) <= 1 + 2 * n) return 0;
            *out++ = (u8)(n - 1);
            while (in < next) {
                pixel = *in++;
                *out++ = (u8)pixel;
                *out++ = (u8)(pixel >> 8);
            }
        }
        in = next;
    }
    return (u32)(out - start);
}

static u32 current_ui_count(void) {
    const volatile struct UiCadence *sample=&cadence[cadence_slot];
    return sample->session==cadence_session ? sample->count : 0;
}

static void remember_completed_ui(void) {
    if (request_id && request_id==completed_id) {
        last_ui_count=frozen_ui_count;
        have_last_ui=1;
    }
}

static void capture_pending(u32 held,u32 session,unsigned have_previous,u32 interval) {
    if (!held) return;
    unsigned s=frame_state();
    if (s==IDLE) {expired_id=held;return;}
    if (s==READY) return;
    /* Foreground between UI frames. USB IRQs may replace or cancel request_id
     * at any instruction. Only publish the generation this copy began for.
     * READY requires an exact match, so an old completion cannot mark the
     * next request ready or revive an ended session. IRQs stay enabled. */
    /* FRONT is stable at frame completion and during the foreground FPGA wait.
     * The display engine only scans it out. Encode this frame directly, so
     * an incompressible frame can fall back without a second DDR allocation. */
    u32 began=begin_ms;
    u8 capture_token=token, encode=request_rle;
    u32 start=TIME_MS;
    if (held!=request_id || session!=cadence_session) return;
    u32 encoded = encode ? usb_snapshot_encode(FROZEN, FRONT, WIDTH * HEIGHT) : 0;
    if (!encoded)
        FN(0x40035724u,void *,void *,const void *,u32)(FROZEN,FRONT,FRAME_BYTES);
    u32 finished=TIME_MS;
    if (held!=request_id || session!=cadence_session) return;
    frame_timing.token=capture_token;
    frame_timing.flags=(u8)have_previous;
    frame_timing.ui_interval_ms=interval;
    frame_timing.waiting_ms=start-began;
    frame_timing.preparation_ms=finished-start;
    payload_bytes=encoded ? encoded : FRAME_BYTES;
    frozen_ui_count=current_ui_count();
    completed_id=held;
}

void usb_snapshot_poll(void) {
    if (!usb_snapshot_active()) return;
    u32 session=cadence_session;
    if (!configured) return;
    u32 now=TIME_MS;
    u32 previous=cadence_slot, next=previous ^ 1u;
    unsigned have_previous=cadence[previous].session==session;
    u32 interval=have_previous ? now-cadence[previous].last_tick_ms : 0;
    cadence[next].last_tick_ms=now;
    cadence[next].count=have_previous ? cadence[previous].count+1u : 1u;
    cadence[next].session=session;
    cadence_slot=next;
    capture_pending(request_id,session,have_previous,interval);
}

void usb_snapshot_wait(void) {
    u32 held=request_id;
    if (!held || request_next_update || held==completed_id || held==expired_id) return;
    /* Give a normal UI update the first opportunity to satisfy a snapshot.
     * A touch that has already interrupted acquisition will return to that UI. */
    if ((u32)(TIME_MS-begin_ms)<150u || W8(0x42e68bc5u)) return;
    capture_pending(held,cadence_session,0,0);
}

static u16 le16(const u8 *p) {return (u16)(p[0]|((u16)p[1]<<8));}

static void stall(void) {
    EP0_STATE=0;
    TX_POS=0;
    FN(0x4006c798u,void,void)();
}

/* Stock EP0 continuation services one 64-byte packet per IRQ from TX_DATA.
 * Its usual start routine also memcpy's the entire response into a *512*-byte
 * scratch even though it later reads TX_DATA. Start longer transfers directly. */
static void send(const void *src, unsigned actual, unsigned requested) {
    unsigned length=actual<requested?actual:requested;
    if (length<=512u) {
        FN(0x4006aa28u,int,int,const void *,int)(0,src,length);
        return;
    }
    TX_DATA=(u32)src;
    TX_SIZE=length;
    TX_POS=64;
    FN(0x4006cd10u,u32,void *,u32,const void *)((void *)0x01c19000u,64,src);
    FN(0x4006cc3cu,int,u32,u32)(1,0);
}

static void ack(void) {
    FN(0x4006ab24u,void,u32)(1);
    EP0_STATE=0;
}

static void status(unsigned len,u8 timing_available) {
    reply[0]=token; reply[1]=frame_state(); reply[2]=SPEED; reply[3]=timing_available;
    send(reply,4,len);
}

static void descriptor(u16 value,u16 index,u16 len) {
    if (index && (value>>8)!=3) {stall();return;}
    switch(value) {
    case 0x0100: send(device,sizeof(device),len);return;
    case 0x0200: send(configuration[SPEED==3],CONFIG_BYTES,len);return;
    case 0x0300: send(language,sizeof(language),len);return;
    case 0x0301: send(&manufacturer,manufacturer.bytes,len);return;
    case 0x0302: send(&product,product.bytes,len);return;
    case 0x0600: send(qualifier,sizeof(qualifier),len);return;
    case 0x0700: send(other_speed[SPEED==3],CONFIG_BYTES,len);return;
    case 0x0f00: send(bos,sizeof(bos),len);return;
    default: stall();return;
    }
}

/* The bench profile dispatches EP0 commands and endpoint-halt requests.
 * Every unrecognized control request stalls before handing any data to EP0. */
void usb_snapshot_setup(const u8 *q,unsigned size) {
    if (!usb_snapshot_active()) {FN(0x4006d5e8u,void,const u8 *,unsigned)(q,size);return;}
    if (size!=8) {stall();return;}
    u16 value=le16(q+2), index=le16(q+4), len=le16(q+6);
    const unsigned req=(q[0]<<8)|q[1];
    switch(req) {
    case 0x8006: descriptor(value,index,len);return;
    case 0xc028:
        if (!value && index==7) {send(&ms_set,sizeof(ms_set),len);return;}
        break;
    case 0x0005:
        if (value<=127 && !index && !len) {FN(0x4006d2a0u,void,unsigned)(value);return;}
        break;
    case 0x0009:
        if (value<=1 && !index && !len) {
            if (configured) disable_bulk();
            invalidate();
            configured=(u8)value;
            if (configured) configure_bulk();
            FN(0x4006d2d8u,void,void)();
            return;
        }
        break;
    case 0x8008:
        if (!value && !index && len==1) {reply[0]=configured;send(reply,1,len);return;}
        break;
    case 0x0201: case 0x0203:
        if (configured && !value && index==(0x80|BULK_EP) && !len) {
            bulk_halted=q[1]==3;
            flush_bulk(bulk_halted ? TX_SEND_STALL : TX_CLEAR_TOGGLE);
            request_id=0;
            ack();return;
        }
        break;
    case 0x8000: case 0x8100: case 0x8200:
        if (q[0]==0x82 && configured && !value && index==(0x80|BULK_EP) && len==2) {
            reply[0]=bulk_halted;reply[1]=0;send(reply,2,len);return;
        }
        if (!value && (index==0 || (q[0]==0x82 && index==0x80)) && len==2) {send(zeros,2,len);return;}
        break;
    case 0x810a:
        if (configured && !value && !index && len==1) {send(zeros,1,len);return;}
        break;
    case 0x010b:
        if (configured && !value && !index && !len) {
            usb_remote_cancel();
            request_id=0; bulk_halted=0;
            flush_bulk(TX_CLEAR_TOGGLE);
            ack();return;
        }
        break;
    default:
        if (q[0]!=0xc1 || index!=INTF || !configured) break;
        /* wIndex stays at interface zero for WinUSB. Each pointer event fits
         * in one setup packet: phase + high y bits in bRequest, low y + x
         * in wValue. No pixel or sequenced partial-coordinate state is shared. */
        if (q[1] >= 0x80 && q[1] < 0xc0) {
            unsigned x = value & 1023u;
            unsigned y = ((q[1] & 15u) << 6) | (value >> 10);
            if (len != 4 || x >= WIDTH || y >= HEIGHT) break;
            reply[0] = usb_remote_event((q[1] - 0x80u) >> 4, x, y);
            reply[1] = reply[2] = reply[3] = 0;
            send(reply, 4, len);
            return;
        }
        switch (q[1]) {
        case 0x40:
            if (!value && len==sizeof(info)) {send(&info,sizeof(info),len);return;}
            break;
        case 0x41: case 0x46: /* Begin a raw or adaptive Bulk frame. */
            if (value<=1u && len==4) {
                remember_completed_ui();
                cancel_bulk();
                token=token>=127?1:token+1;
                if (!++generation) ++generation;
                request_rle=(q[1]==0x46);
                /* The LCD may have changed during the preceding Bulk read,
                 * before this request. That already-presented frame is new. */
                request_next_update=value && (!have_last_ui || last_ui_count==current_ui_count());
                begin_ms=TIME_MS; last_request=begin_ms; request_id=generation;
                status(len,3);return; /* Bit 0: timing, bit 1: accepts next-update BEGIN. */
            }
            break;
        case 0x42: case 0x44:
            if (frame_state()!=IDLE && value==token && len==4) {
                last_request=TIME_MS;
                if(q[1]==0x44) { remember_completed_ui(); cancel_bulk(); request_id=0; }
                status(len,q[1]==0x42 ? 3 : 0);return;
            }
            break;
        case 0x48: /* Millisecond timings for this completed capture. */
            if (value==token && len==sizeof(frame_timing) && frame_state()==READY) {
                last_request=TIME_MS;
                send((const void *)&frame_timing,sizeof(frame_timing),len);return;
            }
            break;
        case 0x49: /* Post-UI clock tick and hook count, including idle frames. */
            if (!value && len==8) {
                const volatile struct UiCadence *sample=&cadence[cadence_slot];
                send(sample->session==cadence_session ? (const void *)sample : zeros,8,len);
                return;
            }
            break;
        case 0x47: /* Length and encoding of this frozen adaptive frame. */
            if (request_rle && frame_state()==READY && value==token && len==sizeof(meta)) {
                meta[0]=token | ((payload_bytes!=FRAME_BYTES) << 8);
                meta[1]=payload_bytes;
                last_request=TIME_MS;
                send(meta,sizeof(meta),len);return;
            }
            break;
        case 0x45: /* Start one host-paced bulk read of this frozen generation. */
            if (frame_state()==READY && value==token && len==4 && !bulk_started && !bulk_halted) {
                bulk_offset=0;
                bulk_started=1;
                usb_snapshot_tx(BULK_EP);
                status(len,0);return;
            }
            break;
        case 0x43: {
            u32 offset=(value&0x1ffu)*CHUNK;
            if(request_rle || frame_state()!=READY || (value>>9)!=token || offset>=FRAME_BYTES) break;
            unsigned n=FRAME_BYTES-offset;
            if(n>CHUNK) n=CHUNK;
            if(len!=n) break;
            last_request=TIME_MS; send(FROZEN+offset,n,n);return;
        }
        }
    }
    stall();
}
