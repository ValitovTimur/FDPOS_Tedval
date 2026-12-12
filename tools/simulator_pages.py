"""Publish verified release images in the DPOS350P-JS browser simulator."""
import base64
import hashlib
import io
import json
import re
import subprocess
import zipfile
import zlib
from pathlib import Path

from simulator_releases import install_selector

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "build/usb-viewer/simulator"
RELEASES = "https://github.com/ValitovTimur/FDPOS_Tedval/releases/download"
# DPOS350P-JS 0.7.23 by S. N. Patsinko (Serhii74), EEVblog post 6421857.
ARCHIVE = ("https://www.eevblog.com/forum/testgear/"
           "fnirsi-dpos350p-reverse-engineering-custom-firmware/?action=dlattach;attach=3000779")
ARCHIVE_SHA256 = "763dc81ef6ad3f753cbfa542d2791d5e550f4f3c334de724fe2b301cfa188876"


def verified(data, digest, name):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {name}")
    return data


def download(url):
    return subprocess.check_output(["curl", "-fsSL", "--proto", "=https", "--retry", "3",
                                    "--max-time", "90", url])


def read_source(model):
    # render() checks the extracted HTML digest before using it in either case.
    if model.is_file():
        return model.read_bytes()
    archive = verified(download(ARCHIVE), ARCHIVE_SHA256, "R21")
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        return bundle.read(model.name)


def release_image(row):
    version, name = row["version"], row["file"]
    if name != "FDPOS_Tedval_" + version.replace(".", "_") + ".iso":
        raise ValueError(f"Unexpected image name for {version}")
    candidates = [ROOT / "testing" / version / name, ROOT / "build/math/flash" / name]
    cached = next((p for p in candidates if p.is_file()), None)
    data = cached.read_bytes() if cached else download(f"{RELEASES}/{version}/{name}")
    if f"{zlib.crc32(data):08X}" != row["crc32"]:
        raise ValueError(f"Unexpected guest CRC for {name}")
    return verified(data, row["sha256"], name)


def board_profile(text):
    """Keep the upstream board compatibility checks without shipping its ISO or BIN."""
    images = re.search(r"^globalThis\.ScopeImages = (.+);$", text, re.MULTILINE)
    if not images:
        raise ValueError("Missing simulator image bundle")
    bundle = json.loads(images[1])
    iso, binary = (base64.b64decode(bundle[key]) for key in ("iso", "bin"))
    # mountScopeImage accepts a compact profile in place of the reference ISO.
    # Its board/raster hooks use literal ARM addresses. Unmatched leaf functions
    # run in the guest CPU, just like hooks with a different signature.
    code = iso[0x51020:]
    addresses = {int(x, 16) for x in re.findall(r"\b0x400[0-9a-fA-F]{5}\b", text)}
    profile = {
        "tail": base64.b64encode(code[0x95480:]).decode("ascii"),
        "blocks": {start: zlib.crc32(data[start:end]) for data, start, end in (
            (iso, 0x20278, 0x203b4), (iso, 0x20984, 0x20cb4), (iso, 0x215b8, 0x2168c),
            (binary, 0x1850, 0x1b76), (binary, 0x3458, 0x35dc))},
        "leafCRC": {a: zlib.crc32(code[a - 0x40000000:a - 0x40000000 + 64])
                    for a in sorted(addresses) if a - 0x40000000 + 64 <= len(code)},
    }
    return text[:images.start(1)] + json.dumps({"profile": profile}) + text[images.end(1):]


def publish(model, render):
    # Pin each release's three addresses from its matching math.map. Deliberately
    # exclude the development ISO and any unlisted files in testing/ or build/.
    rows = json.loads((ROOT / "tools/simulator-releases.json").read_text(encoding="utf-8"))
    versions = [tuple(map(int, row["version"][1:].split("."))) for row in rows
                if re.fullmatch(r"v\d+\.\d+\.\d+", row["version"])]
    if not rows or len(versions) != len(rows) or versions != sorted(set(versions), reverse=True):
        raise ValueError("List unique published versions, newest first")
    symbols = {int(row["crc32"], 16): row["symbols"] for row in rows}
    if len(symbols) != len(rows):
        raise ValueError("Ambiguous guest CRC")
    releases = [{key: row[key] for key in ("version", "file", "sha256", "crc32")} for row in rows]
    images = [release_image(row) for row in rows]
    text = render(read_source(model), images[0], rows[0]["file"], symbols)
    html = install_selector(board_profile(text), releases)
    DEST.mkdir(parents=True, exist_ok=True)
    for row, data in zip(rows[1:], images[1:]):
        (DEST / row["file"]).write_bytes(data)
    (DEST / "index.html").write_bytes(html.encode("utf-8"))
    print(DEST, " ".join(row["version"] for row in rows))
