/* Version 1 of the Math extension at the end of each native profile page.
 * Callers pass a word-aligned address. This extension stores integers little-endian. */
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

enum { SLOT_COUNT = 5, SCALE_COUNT = 19, LCD_HEIGHT = 600, LABEL_COUNT = 5 };
static const u32 magic = 0x434d4446u;  /* "FDMC" */

struct math_profile {
    u32 magic;
    u8 version;
    u8 slot;
    u8 flags;             /* bit 0 enable, 1..2 operation, 3..4 hidden CH1/CH2 */
    u8 scale;             /* 0 is first-use auto scale, 1..19 index the V/div ladder */
    u16 zero_y;           /* coordinate on the full LCD, also used in Zoom */
    u16 reserved;
    u32 checksum;
};
_Static_assert(sizeof(struct math_profile) == 16, "Unexpected Math profile layout");

/* Keep FDMC byte-for-byte compatible with v0.1.15. The preceding eight
 * unused bytes hold the optional label style. The guard binds it to the
 * matching FDMC record (including the slot) even when a legacy writer
 * reuses the same 4 KiB scratch page for a different configuration. */
struct label_profile {
    u32 tag;              /* 'M', 'L', version 1, style index */
    u32 guard;
};
static const u32 label_tag = 0x00014c4du;
_Static_assert(sizeof(struct label_profile) == 8, "Unexpected label profile layout");

extern u8 math_enabled, math_operation, math_trace_hidden_mask, math_popup_open;
extern u8 math_label_variant;
extern u32 math_scale_uv;
extern const u32 math_scale_steps[];
extern int math_zero_y;
extern void math_selector_reset(void);

static u32 checksum(const struct math_profile *profile)
{
    const unsigned char *bytes = (const unsigned char *)profile;
    u32 hash = 2166136261u;
    for (unsigned i = 0; i < __builtin_offsetof(struct math_profile, checksum); i++)
        hash = (hash ^ bytes[i]) * 16777619u;
    return hash;
}

void math_config_store(unsigned char *ext, unsigned slot)
{
    struct math_profile *profile = (struct math_profile *)ext;
    unsigned scale = 0;
    for (unsigned i = 0; i < SCALE_COUNT; i++) {
        if (math_scale_steps[i] == math_scale_uv) {
            scale = i + 1;
            break;
        }
    }

    profile->magic = magic;
    profile->version = 1;
    profile->slot = slot;
    profile->flags = math_enabled | (math_operation << 1) | (math_trace_hidden_mask << 3);
    profile->scale = scale;
    profile->zero_y = math_zero_y;
    profile->reserved = 0;
    profile->checksum = checksum(profile);
    struct label_profile *label = (struct label_profile *)(ext - sizeof(*label));
    label->tag = label_tag | ((u32)math_label_variant << 24);
    label->guard = label->tag ^ profile->checksum;
}

static void apply(unsigned flags, unsigned scale, unsigned zero_y)
{
    math_enabled = flags & 1;
    math_operation = (flags >> 1) & 3;
    math_trace_hidden_mask = flags >> 3;
    math_scale_uv = scale;
    math_zero_y = zero_y;
    math_label_variant = 0;
    math_popup_open = 0;
    math_selector_reset();
}

void math_config_defaults(void)
{
    /* First enable centres M on the live grid and inherits the active input scale. */
    apply(1u << 1, 0, 300);
}

void math_config_load(const unsigned char *ext, unsigned slot)
{
    const struct math_profile *profile = (const struct math_profile *)ext;
    if (profile->magic != magic || profile->version != 1 ||
        slot < 1 || slot > SLOT_COUNT || profile->slot != slot ||
        profile->reserved || profile->flags > 31 || ((profile->flags >> 1) & 3) == 3 ||
        profile->scale > SCALE_COUNT || ((profile->flags & 1) && !profile->scale) ||
        profile->zero_y >= LCD_HEIGHT || profile->checksum != checksum(profile)) {
        math_config_defaults();
        return;
    }
    u32 scale = profile->scale ? math_scale_steps[profile->scale - 1] : 0;
    apply(profile->flags, scale, profile->zero_y);
    const struct label_profile *label = (const struct label_profile *)(ext - sizeof(*label));
    unsigned style = label->tag >> 24;
    if (style < LABEL_COUNT && (label->tag & 0x00ffffff) == label_tag &&
        label->guard == (label->tag ^ profile->checksum))
        math_label_variant = style;
}
