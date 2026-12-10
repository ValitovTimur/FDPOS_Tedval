"""Reassemble the original DPOS350P 20250619 firmware on Windows."""
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = ROOT / "local/upstream/dpos350p-decomp"
BINUTILS = ROOT / "local/tools/arm-gnu-15.2.rel1/bin"
FACTORY = ROOT / "local/stock/DPOS350P-FNIRSI-2025619.iso"
BUILD = ROOT / "build/stock"
EXPECTED = "6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c"


def binutil(name):
    return BINUTILS / f"arm-none-eabi-{name}.exe"


def run(*args):
    subprocess.run(args, cwd=BUILD, check=True)


def assemble(source):
    obj = Path("obj") / source.with_suffix(".o").name
    run(binutil("as"), "-mcpu=cortex-a7", "-mfpu=neon-vfpv4",
        "-I.", "-o", obj, source)
    return obj


def main():
    factory_bytes = FACTORY.read_bytes()
    if hashlib.sha256(factory_bytes).hexdigest() != EXPECTED:
        raise SystemExit(f"Unexpected reference firmware: {FACTORY}")

    BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "obj").mkdir(exist_ok=True)
    # The unmodified upstream extract command resolves these paths from split.py.
    for directory, name in (("tools", "split.py"), ("data", "blobs.csv")):
        (BUILD / directory).mkdir(exist_ok=True)
        shutil.copyfile(UPSTREAM / directory / name, BUILD / directory / name)
    iso_tool = UPSTREAM / "tools/dposiso.py"
    run(sys.executable, "-B", iso_tool, "unpack", FACTORY, "build/extract")
    run(sys.executable, "-B", "tools/split.py", "extract")

    sources = sorted((UPSTREAM / "asm").glob("*.s"))
    if not sources:
        raise SystemExit(f"No assembly sources in {UPSTREAM / 'asm'}")
    print(f"Assembling {len(sources)} sources", flush=True)
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 1)) as workers:
        objects = list(workers.map(assemble, sources))
    (BUILD / "objects.rsp").write_text(
        "\n".join(obj.as_posix() for obj in objects) + "\n", encoding="ascii")
    run(binutil("ld"), "-L", UPSTREAM, "-T", UPSTREAM / "ld/dpos350p.ld",
        "-Map=app.map", "-o", "app.elf", "@objects.rsp")
    run(binutil("objcopy"), "-O", "binary", "app.elf", "app.bin")

    # Publish only a fully verified image. A failed rerun keeps the last good ISO.
    target = BUILD / "DPOS350P.iso"
    with tempfile.TemporaryDirectory(dir=BUILD, prefix="pack-") as temp:
        candidate = Path(temp) / target.name
        run(sys.executable, "-B", iso_tool, "pack", "--logo",
            "build/extract/logo.rgb565", "--app", "app.bin", "-o", candidate)
        run(sys.executable, "-B", iso_tool, "verify", candidate, "--sha256", EXPECTED)
        if candidate.read_bytes() != factory_bytes:
            raise SystemExit("Full byte comparison failed.")
        candidate.replace(target)
    print(f"Identical: {len(factory_bytes)} bytes; SHA-256 {EXPECTED}\n{target}")


if __name__ == "__main__":
    main()
