"""Identity shared by the System menu, image builder and simulator."""
import json
from pathlib import Path

_versions = json.loads((Path(__file__).resolve().parents[1] / "firmware.json").read_text(encoding="utf-8"))
STOCK_VERSION = _versions["stockVersion"]
MOD_NAME = _versions["modName"]
ISO_FILENAME = f"{MOD_NAME}.iso"
