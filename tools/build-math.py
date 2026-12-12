"""Build the native Math channel for verified FNIRSI firmware 20250619."""
import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path


sys.path.insert(0, str(Path(__file__).resolve().parent))
from firmware_version import ISO_FILENAME, MOD_NAME, STOCK_VERSION
from gb_font import pack_glyphs

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "local/tools/arm-gnu-15.2.rel1/bin"
ISO_TOOL = ROOT / "local/upstream/dpos350p-decomp/tools/dposiso.py"
VERIFIED_STOCK = ROOT / "build/stock/DPOS350P.iso"
FACTORY = ROOT / "local/stock/DPOS350P-FNIRSI-2025619.iso"
BUILD = ROOT / "build/math"
TARGET = BUILD / ISO_FILENAME
# The DPOS350P checks the extension immediately after the first dot.
FLASH_TARGET = BUILD / "flash" / (MOD_NAME.replace(".", "_") + ".iso")
STOCK_SHA256 = "6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c"

# Addresses apply only to the verified FNIRSI 20250619 application.
FONT_ATLASES = ((0x4006DDEC, 1131), (0x40072D78, 1077),
                (0x40076C98, 961), (0x4007A4EC, 1047), (0x4007DA1C, 939),
                (0x400809D0, 231), (0x4008279C, 163))
GB_BASE = 0x40000040
GB_COUNT = 3744
USB_CODE = 0x40013000
SLOTS = {
    ".usb_setup": (0x4006AF08, 4),
    ".usb_snapshot_frame": (0x40034780, 4),
    ".usb_snapshot_wait": (0x4003FCF8, 4),
    ".usb_touch_sample": (0x40049954, 4),
    ".usb_snapshot_tx": (0x4006B498, 4),
    ".usb_snapshot_reset": (0x4006B2C4, 4),
    ".usb_snapshot_stall": (0x4006ADD4, 4),
    ".usb_selector_open": (0x40052670, 4),
    ".usb_selector_paint": (0x40029DB0, 4),
    ".usb_selector_touch": (0x40055C80, 4),
    ".usb_selector_exit": (0x40055CA0, 4),
    ".usb_code": (USB_CODE, GB_BASE + GB_COUNT * 23 - USB_CODE),
    # The unrolled Measure menu and its touch dispatcher have no other entry
    # points. Leave the menu's first literal pool and every later byte intact.
    ".measure_menu": (0x4001D608, 0x4001E560 - 0x4001D608),
    ".measure_touch": (0x400529F0, 0x40052F08 - 0x400529F0),
    ".measure_panel": (0x400346EC, 4),
    ".measure_scale": (0x40030C2C, 4),
    ".measure_pointer": (0x40030B50, 4),
    ".measure_ink": (0x40030D70, 4),
    ".measure_unit": (0x40030E4C, 4),
    ".cap_panel": (0x40028084, 0x4002831C - 0x40028084),
    ".cap_touch": (0x4005563C, 4),
    ".cap_frame_colour": (0x4002840C, 4),
    ".cap_frame_label": (0x400286FC, 4),
    ".cap_enter": (0x40052940, 4),
    ".cap_leave": (0x40055684, 4),
    ".cap_save_check": (0x40055660, 4),
    ".cap_alloc_guard": (0x400373F0, 4),
    ".cap_extract": (0x400373F4, 4),
    ".cap_thumb_shape": (0x40037560, 0x40037704 - 0x40037560),
    ".cap_gen_flat": (0x4004D6A8, 4),
    ".cap_gen_preview_flat": (0x4004D430, 4),
    ".cap_gen_scale_dac": (0x4004EC3C, 4),
    ".cap_gen_scale_preview": (0x4004EC54, 4),
    ".config_defaults": (0x4003F020, 4),
    ".config_save": (0x40044364, 4),
    ".config_save_invalid": (0x4004437C, 4),
    ".config_load_invalid": (0x400443F0, 4),
    ".config_load": (0x40044440, 4),
    ".eye_ch1_draw": (0x4001ECEC, 4),
    ".eye_ch2_draw": (0x4001F6B0, 4),
    ".eye_ch1_touch": (0x40052FCC, 4),
    ".eye_ch2_touch": (0x400531B8, 4),
    ".visibility_full": (0x4005DEAC, 4),
    ".visibility_roll": (0x4005DFFC, 4),
    ".visibility_pick1": (0x40069C30, 4),
    ".visibility_pick2": (0x40069BEC, 4),
    ".sweep_markers": (0x4003C530, 4),
    ".sweep_progress": (0x400419A0, 4),
    ".gb_hook": (0x4002CDC4, 4),
    ".math_heat": (GB_BASE + GB_COUNT * 23, GB_COUNT * 5),
    ".battery_hook": (0x4004A308, 4),
    ".cursor_background_hook": (0x40031A4C, 0x48),
    ".cursor_background": (0x40031A9C, 0x40031CA8 - 0x40031A9C),
    ".cursor_voltages": (0x40032250, 0x40032568 - 0x40032250),
    ".cursor_row": (0x4003270C, 0x40032A4C - 0x4003270C),
    ".system_disk_height": (0x4001CDA4, 4),
    ".system_menu_end": (0x4001CDD0, 0x4001CE00 - 0x4001CDD0),
    ".channel_copy": (0x40041094, 0x84),
    ".record_decode": (0x400456D0, 0x24),
    ".sweep_capture": (0x400418C4, 4),
    ".height": (0x4001CE48, 4),
    ".rows": (0x4001CE90, 0x4001D5AC - 0x4001CE90),
    ".touch": (0x400527C8, 4),
    ".wave": (0x400346D8, 4),
    ".markers": (0x400346E4, 4),
    ".selector_touch": (0x4005228C, 4),
    ".channel_label": (0x4001AA68, 4),
    ".selector_draw": (0x4001AA88, 4),
    ".plot_touch": (0x40051F60, 4),
    ".zoom_toggle": (0x40052258, 0x28),
    ".zoom_prepare": (0x400424D4, 0x4C),
    ".drag_press": (0x40054630, 0x1e0),
    ".lens": (0x40042520, 0x268),
    ".zoom_limit": (0x40042384, 4),
    ".status_strip": (0x4003D760, 4),
    ".physical_tags": (0x40023EB0, 0x40024238 - 0x40023EB0),
    ".physical_gesture": (0x40024294, 0x40024448 - 0x40024294),
    ".closest_trace": (0x40069C6C, 0x40069CE8 - 0x40069C6C),
    ".metrics": (0x4002DCFC, 4),
    **{f".font{i}": (atlas + 4, width) for i, (atlas, width) in enumerate(FONT_ATLASES)},
}


def tool(name):
    return TOOLS / f"arm-none-eabi-{name}.exe"


def build():
    if not VERIFIED_STOCK.is_file():
        raise SystemExit("Build the stock firmware with tools/build-stock.py first.")
    stock = VERIFIED_STOCK.read_bytes()
    if hashlib.sha256(stock).hexdigest() != STOCK_SHA256 or stock != FACTORY.read_bytes():
        raise SystemExit("The rebuilt firmware does not match the stock reference.")
    BUILD.mkdir(parents=True, exist_ok=True)

    def run(*args):
        subprocess.run(args, cwd=BUILD, check=True)

    run(sys.executable, "-B", ISO_TOOL, "unpack", VERIFIED_STOCK, "extract")
    app = bytearray((BUILD / "extract/app.bin").read_bytes())
    for i, (atlas, width) in enumerate(FONT_ATLASES):
        offset = atlas - 0x40000000
        assert int.from_bytes(app[offset:offset + 2], "big") == width
        markers = app[offset + 4:offset + 4 + width]
        assert set(markers) == {0, 100}
        packed = bytearray((width + 7) // 8)
        for column, marker in enumerate(markers):
            if marker:
                packed[column // 8] |= 1 << (column % 8)
        (BUILD / f"font{i}.bits").write_bytes(packed)

    packed = pack_glyphs(app[0x40:0x40 + GB_COUNT * 28])
    if GB_BASE + len(packed) > USB_CODE:
        raise SystemExit("Packed glyphs overlap USB snapshot code")
    app[0x40:0x40 + len(packed)] = packed

    (BUILD / "system_version.txt").write_text(f"FNIRSI {STOCK_VERSION}  /  {MOD_NAME}", encoding="ascii")

    asm = ("measure_hooks", "math_menu", "math_options", "math_touch", "math_drag", "math_render", "font_metrics",
           "math_selector", "math_scale", "status_strip", "zoom_timebase", "system_version", "heat_glyph", "math_sweep", "math_capture", "cursor_hooks",
           "channel_visibility", "trace_visibility", "config_hooks", "capture_output_ui", "capture_output_bridge",
           "usb_snapshot_hooks", "usb_selector_hooks")
    for name in asm:
        run(tool("as"), "-mcpu=cortex-a7", "--defsym", f"GB_PREFIX_COUNT={GB_COUNT}",
            "-I", ROOT / "src", "-o", name + ".o", ROOT / "src" / (name + ".S"))
    c_files = ("measure_ui", "measure_order", "math_measure_values", "math_labels", "math_samples", "math_view", "math_body_pick", "cursor_panel", "math_cursor_values", "system_battery", "math_heat", "channel_controls", "math_config", "capture_output_data", "usb_snapshot", "usb_snapshot_touch", "usb_selector")
    for name in c_files:
        # Samples use the A7's native ARM arithmetic; Thumb-1 keeps plot input
        # and markers inside their original slots and the R21 interpreter's ISA.
        isa = ("-mcpu=cortex-a7", "-marm") if name in ("measure_ui", "math_measure_values", "math_samples", "math_heat", "cursor_panel", "math_cursor_values", "capture_output_data") else ("-mcpu=arm926ej-s", "-mthumb")
        if name in ("usb_snapshot", "usb_snapshot_touch", "usb_selector"):
            isa = ("-mcpu=arm926ej-s", "-marm")
        run(tool("gcc"), "-S", *isa, "-Os", "-ffreestanding",
            "-fno-unwind-tables", "-fno-asynchronous-unwind-tables",
            "-o", name + ".s", ROOT / "src" / (name + ".c"))
        run(tool("as"), "-mcpu=cortex-a7", "-o", name + ".o", name + ".s")
    run(tool("ld"), f"--defsym=GB_PREFIX_COUNT={GB_COUNT}", "-T", ROOT / "src/math_menu.ld",
        "-Map=math.map", "-o", "math.elf",
        *(name + ".o" for name in (*asm, *c_files)))
    for name, (address, limit) in SLOTS.items():
        filename = name[1:] + ".bin"
        run(tool("objcopy"), "-O", "binary", "--only-section", name, "math.elf", filename)
        code = (BUILD / filename).read_bytes()
        if not 0 < len(code) <= limit or (limit == 4 and len(code) != 4):
            raise SystemExit(f"Unexpected size of {name}: {len(code)}")
        offset = address - 0x40000000
        app[offset:offset + len(code)] = code
        print(f"{name}: 0x{address:08X}, {len(code)} bytes")
    (BUILD / "app.bin").write_bytes(app)
    with tempfile.TemporaryDirectory(dir=BUILD, prefix="pack-") as temp:
        iso = Path(temp) / TARGET.name
        run(sys.executable, "-B", ISO_TOOL, "pack", "--app", "app.bin",
            "--logo", "extract/logo.rgb565", "-o", iso)
        run(sys.executable, "-B", ISO_TOOL, "verify", iso)
        image = iso.read_bytes()
        usb_copy = Path(temp) / "usb-copy.tmp"
        usb_copy.write_bytes(image)
        FLASH_TARGET.parent.mkdir(exist_ok=True)
        iso.replace(TARGET)
        usb_copy.replace(FLASH_TARGET)
    print(f"{TARGET}\nDevice USB: {FLASH_TARGET}\nSHA-256 {hashlib.sha256(image).hexdigest()}")


if __name__ == "__main__":
    build()
