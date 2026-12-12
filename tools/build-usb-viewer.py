"""Package the USB viewer as one HTML file for offline use in a browser."""

import argparse
import base64
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
OUTPUT = ROOT / "build" / "usb-viewer" / "FDPOS_Tedval_USB_Viewer.html"
DOWNLOAD_SLOT = "<!-- offline-download -->"

# A data URL has no directory against which to resolve another relative import.
# Embed dependencies first and let the browser keep native module scopes.
NAMED_IMPORT = re.compile(
    r"""^(\s*import\s*\{[^{}]*\}\s*from\s*)['"]\./([\w-]+\.mjs)(?:\?v=[\da-f]+)?['"]\s*;""",
    re.MULTILINE,
)


def module_url(name, parents=()):
    if name in parents:
        raise ValueError(f"Circular dependency: {' -> '.join((*parents, name))}")
    source = (WEB / name).read_text(encoding="utf-8")
    remaining = NAMED_IMPORT.sub("", source)
    if re.search(r"\bimport\b|\bexport\s*(?:\*|\{[^}]*\}\s*from\b)", remaining):
        raise ValueError(f"Unsupported module import in {name}")

    def embed(match):
        url = module_url(match[2], (*parents, name))
        return f'{match[1]}"{url}";'

    bundled = NAMED_IMPORT.sub(embed, source)
    payload = base64.b64encode(bundled.encode("utf-8")).decode("ascii")
    return "data:text/javascript;charset=utf-8;base64," + payload


def build(pages):
    page = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "viewer.css").read_text(encoding="utf-8")
    if re.search(r"@import\b|\burl\s*\(|</style", css, re.IGNORECASE):
        raise ValueError("Viewer CSS must be self-contained")

    page, styles = re.subn(
        r'<link\s+rel="stylesheet"\s+href="viewer\.css(?:\?v=[\da-f]+)?"\s*>',
        lambda _: f"<style>\n{css}</style>", page,
    )
    page, scripts = re.subn(
        r'<script\s+type="module"\s+src="viewer\.mjs(?:\?v=[\da-f]+)?"\s*></script>',
        lambda _: f'<script type="module">import "{module_url("viewer.mjs")}";</script>', page,
    )
    if styles != 1 or scripts != 1 or re.search(r"<link\b|\bsrc\s*=", page):
        raise ValueError("Check web/index.html for assets missing from the offline viewer")
    if pages and page.count(DOWNLOAD_SLOT) != 1:
        raise ValueError("Expected exactly one offline-download placeholder in web/index.html")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(page.replace(DOWNLOAD_SLOT, "").encode("utf-8"))
    print(OUTPUT)
    if pages:
        link = (
            '<div class="viewer-download">'
            f'<a href="{OUTPUT.name}" download>Download offline HTML</a>'
            ' · <a href="./simulator/">Simulator</a></div>'
        )
        index = OUTPUT.with_name("index.html")
        index.write_bytes(page.replace(DOWNLOAD_SLOT, link).encode("utf-8"))
        print(index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages", action="store_true", help="Also generate a GitHub Pages index")
    build(parser.parse_args().pages)
