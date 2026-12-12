/* One-shot read-only LCD snapshots over the private WebUSB bench interface.
 * USB IRQ handles setup and host-paced packets. Only the UI loop copies the LCD. */
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

#define W8(addr) (*(volatile u8 *)(addr))
#define W32(addr) (*(volatile u32 *)(addr))
#define FN(addr, result, ...) ((result (*)(__VA_ARGS__))(addr))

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
static const u8 device[] ALIGNED = {18,1,0x10,0x02, 0,0,0,64, 0x09,0x12,1,0, 0x00,0x01,1,2,0,1};
static const u8 qualifier[] ALIGNED = {10,6,0x10,0x02,0,0,0,64,1,0};
#define CONFIG(type) {9,type,18,0,1,1,0,0x80,50, 9,4,INTF,0,0,0xff,0x46,1,0}
static const u8 configuration[] ALIGNED = CONFIG(2);
static const u8 other_speed[] ALIGNED = CONFIG(7);
static const u8 language[] ALIGNED = {4,3,9,4};
#define USB_STRING(name, literal) static const struct PACKED { u8 bytes, type; u16 text[sizeof(u##literal)/2]; } name ALIGNED = {sizeof(u##literal),3,u##literal}
USB_STRING(manufacturer, "FDPOS_Tedval");
USB_STRING(product, "DPOS350P Screen Snapshot");

/* Microsoft OS 2.0 capability and its descriptor set, with the WinUSB
 * compatible ID and a device interface GUID so Windows can enumerate it. */
struct MsSet {
    u16 total_header, type; u32 windows; u16 total;
    u16 config_header, config_type; u8 configuration, config_reserved; u16 config_total;
    u16 interface_header, interface_type; u8 interface, interface_reserved; u16 interface_total;
    u16 compatible_length, compatible_type; char compatible[8], subcompatible[8];
    u16 property_length, property_type, reg_type, name_length;
    u16 name[sizeof(u"DeviceInterfaceGUIDs")/2]; u16 value_length;
    u16 value[sizeof(u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0")/2];
} PACKED;
enum { MS_TOTAL = sizeof(struct MsSet) };
static const struct MsSet ms_set ALIGNED = {
    10,0,0x06030000u,MS_TOTAL,
    8,1,0,0,MS_TOTAL-10, 8,2,INTF,0,MS_TOTAL-18,
    20,3,"WINUSB",{0},
    MS_TOTAL-46,4,7,sizeof(u"DeviceInterfaceGUIDs"),u"DeviceInterfaceGUIDs",
    sizeof(u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0"),u"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0"
};
static const u8 bos[] ALIGNED = {
    5,15,33,0,1,
    28,16,5,0, 0xdf,0x60,0xdd,0xd8,0x89,0x45,0xc7,0x4c,0x9c,0xd2,0x65,0x9d,0x9e,0x64,0x8a,0x9f,
    0,0,3,6, MS_TOTAL & 255,MS_TOTAL >> 8,MS_VENDOR,0
};
struct Info { char signature[4]; u8 version,format; u16 width,height,chunk; u32 bytes; } PACKED;
static const struct Info info ALIGNED = { {'F','D','S','S'},1,1,WIDTH,HEIGHT,CHUNK,FRAME_BYTES };
_Static_assert(sizeof(info)==16 && MS_TOTAL==178,"USB descriptor layout");

/* State in initialized application-data region, independent of SD and profiles.
 * token/cursor may be read by both UI and IRQ, which execute on one core. */
static volatile u8 token, configured;
static volatile u32 last_request, generation, request_id, completed_id, expired_id;
static u8 reply[4] ALIGNED;
static const u8 zeros[4] ALIGNED = {0,0,0,0};

unsigned usb_snapshot_active(void) { return USB_TYPE==USB_SNAPSHOT; }

static void invalidate(void) {
    request_id=0;
    configured=0;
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
    if (usb_snapshot_active() && (misc & (4u|32u))) {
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
    if (!id || id==expired_id || !W32(0x42e68cf4u) || (u32)(TIME_MS-last_request)>10000u)
        return IDLE;
    return id==completed_id?READY:PENDING;
}

void usb_snapshot_poll(void) {
    if (!usb_snapshot_active() || !configured) return;
    u32 held=request_id;
    if (!held) return;
    unsigned s=frame_state();
    if (s==IDLE) {expired_id=held;return;}
    if (s==READY) return;
    /* Foreground between UI frames. USB IRQs may replace or cancel request_id
     * at any instruction. Only publish the generation this copy began for.
     * READY requires an exact match, so an old completion cannot mark the
     * next request ready or revive an ended session. IRQs stay enabled. */
    FN(0x40035724u,void *,void *,const void *,u32)(FROZEN,FRONT,FRAME_BYTES);
    completed_id=held;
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

static void status(unsigned len) {
    reply[0]=token; reply[1]=frame_state(); reply[2]=SPEED; reply[3]=0;
    send(reply,4,len);
}

static void descriptor(u16 value,u16 index,u16 len) {
    if (index && (value>>8)!=3) {stall();return;}
    switch(value) {
    case 0x0100: send(device,sizeof(device),len);return;
    case 0x0200: send(configuration,sizeof(configuration),len);return;
    case 0x0300: send(language,sizeof(language),len);return;
    case 0x0301: send(&manufacturer,manufacturer.bytes,len);return;
    case 0x0302: send(&product,product.bytes,len);return;
    case 0x0600: send(qualifier,sizeof(qualifier),len);return;
    case 0x0700: send(other_speed,sizeof(other_speed),len);return;
    case 0x0f00: send(bos,sizeof(bos),len);return;
    default: stall();return;
    }
}

/* Called only on the bench USB profile. Its single interface needs EP0 only.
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
            request_id=0; configured=(u8)value;
            FN(0x4006d2d8u,void,void)();
            return;
        }
        break;
    case 0x8008:
        if (!value && !index && len==1) {reply[0]=configured;send(reply,1,len);return;}
        break;
    case 0x8000: case 0x8100: case 0x8200:
        if (!value && (index==0 || (q[0]==0x82 && index==0x80)) && len==2) {send(zeros,2,len);return;}
        break;
    case 0x810a:
        if (configured && !value && !index && len==1) {send(zeros,1,len);return;}
        break;
    case 0x010b:
        if (configured && !value && !index && !len) {ack();return;}
        break;
    default:
        if (q[0]!=0xc1 || index!=INTF || !configured) break;
        switch (q[1]) {
        case 0x40:
            if (!value && len==sizeof(info)) {send(&info,sizeof(info),len);return;}
            break;
        case 0x41:
            if (!value && len==4) {
                token=token>=127?1:token+1;
                if (!++generation) ++generation;
                last_request=TIME_MS; request_id=generation;
                status(len);return;
            }
            break;
        case 0x42: case 0x44:
            if (frame_state()!=IDLE && value==token && len==4) {
                last_request=TIME_MS;
                if(q[1]==0x44) request_id=0;
                status(len);return;
            }
            break;
        case 0x43: {
            u32 offset=(value&0x1ffu)*CHUNK;
            if(frame_state()!=READY || (value>>9)!=token || offset>=FRAME_BYTES) break;
            unsigned n=FRAME_BYTES-offset;
            if(n>CHUNK) n=CHUNK;
            if(len!=n) break;
            last_request=TIME_MS; send(FROZEN+offset,n,n);return;
        }
        }
    }
    stall();
}
