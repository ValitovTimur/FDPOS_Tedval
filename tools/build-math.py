"""Build the native Math menu preview for verified FNIRSI firmware 20250619."""
import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "local/tools/arm-gnu-15.2.rel1/bin"
ISO_TOOL = ROOT / "local/upstream/dpos350p-decomp/tools/dposiso.py"
VERIFIED_STOCK = ROOT / "build/stock/DPOS350P.iso"
FACTORY = ROOT / "local/stock/DPOS350P-FNIRSI-2025619.iso"
BUILD = ROOT / "build/math"
TARGET = BUILD / "FDPOS_Tedval_v0.1.0.iso"
STOCK_SHA256 = "6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c"

# The linker places three independent pieces in these stock sections. Keep
# original instructions and literal pools outside the listed regions intact.
SLOTS = {
    ".height": (0x4001CE48, 4),
    ".rows": (0x4001CE90, 0x4001D5AC - 0x4001CE90),
    ".touch": (0x400527C8, 4),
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

    for name in ("math_menu", "math_options", "math_touch"):
        run(tool("as"), "-mcpu=cortex-a7", "-I", ROOT / "src", "-o", name + ".o", ROOT / "src" / (name + ".S"))
    run(tool("ld"), "-T", ROOT / "src/math_menu.ld", "-Map=math.map", "-o",
        "math.elf", "math_menu.o", "math_options.o", "math_touch.o")
    run(sys.executable, "-B", ISO_TOOL, "unpack", VERIFIED_STOCK, "extract")
    app = bytearray((BUILD / "extract/app.bin").read_bytes())
    for name, (address, limit) in SLOTS.items():
        filename = name[1:] + ".bin"
        run(tool("objcopy"), "-O", "binary", "--only-section", name, "math.elf", filename)
        code = (BUILD / filename).read_bytes()
        if not 0 < len(code) <= limit or (name != ".rows" and len(code) != limit):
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
        iso.replace(TARGET)
    print(f"{TARGET}\nSHA-256 {hashlib.sha256(TARGET.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    build()
