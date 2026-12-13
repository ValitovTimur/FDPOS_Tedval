# Sources and tools

Paths are relative to the project root. `local/downloads/` holds the original archives and `local/tools/` holds the extracted executables. Once prepared, the working directory supports offline ISO builds and display tests. Git tracks the project sources, scripts, guides and reference screenshots. The downloaded inputs and generated build artifacts stay in `local/` and `build/`.

## USB display and browser tools

The [viewer](https://valitovtimur.github.io/FDPOS_Tedval/) connects to a real scope over WebUSB. Click **Download offline HTML** to keep a local copy. The [simulator](https://valitovtimur.github.io/FDPOS_Tedval/simulator/) runs selected published firmware with virtual inputs. [Setup and troubleshooting](usb-snapshot.md)

The [viewer sources](../web/) support local development via the [loopback server](../tools/serve-usb-viewer.ps1). To package the standalone viewer run `.\local\tools\python-3.13.5\python.exe -B tools/build-usb-viewer.py`. The output is `build/usb-viewer/FDPOS_Tedval_USB_Viewer.html`. The browser needs no local server for the packaged file.

## Release files for v0.2.7

The [release notes](releases/v0.2.7.md) list the two ISO images, the offline viewer and the four manuals. [Hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15) · [Verified checksums](firmware.md#build) · [USB ID restriction](https://pid.codes/1209/0001/)

| Illustrated PDF | English | Russian |
| --- | --- | --- |
| Owner’s guide compared with FNIRSI 20250619 | [EN](FDPOS_Tedval_v0.2.7_EN.pdf) | [RU](FDPOS_Tedval_v0.2.7_RU.pdf) |
| What’s new in v0.2.7 compared with release v0.1.18 | [EN](FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_EN.pdf) | [RU](FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_RU.pdf) |

## Release files for v0.1.18

The [v0.1.18 release](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.18) includes the [hardware-tested update](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso), the [factory rollback image](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/DPOS350P-FNIRSI-2025619.iso) and the four illustrated guides below. The update matches the [hardware test image](../testing/v0.1.18/FDPOS_Tedval_v0_1_18.iso) and the local build in `build/math/flash/`. [Try this version in the simulator](https://valitovtimur.github.io/FDPOS_Tedval/simulator/?firmware=v0.1.18). [Checksums](firmware.md#build) · [Selector test](simulator.md#select-m-and-adjust-its-scale) · [Hidden trace marker tests](simulator.md#input-trace-visibility) · [Scale label and menu tests](simulator.md#math-scale-labels-and-menu-joins) · [Automatic measurements](simulator.md#automatic-measurements-for-m)

The owner confirmed both v0.1.18 fixes on the DPOS350P. [Waveform light](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13) now changes the solid M trace. [Cursor and Measure spacing](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14) keeps a clear gap around the cursor panels in Zoom. The [v0.1.18 illustration folder](evidence/v0.1.18/) contains simulator frames. Compare the same waveform at [13%](evidence/v0.1.18/normal-solid-low.png) and [95%](evidence/v0.1.18/normal-solid-high.png), or compare the Zoom layout [before](evidence/v0.1.18/zoom-cursors-v0.1.17.png) and [after](evidence/v0.1.18/zoom-cursors.png).

To reproduce the examples, run the [Waveform light tests](simulator.md#waveform-light) and [Measure tests](simulator.md#automatic-measurements-for-m). Their LCD captures go to `build/checks/waveform-light/` and `build/checks/measure/` when run as shown. The local review used `build/checks/local-18/verified/` for the two sets of captures and `build/checks/spacing-regression-18-baseline/` for v0.1.17. The standalone comparison at `build/checks/local-18/FDPOS_Tedval_v0_1_18.html` lets the reviewer switch between the two layouts and among three brightness settings. These local review files are outside Git.

The [v0.1.17 image](../testing/v0.1.17/FDPOS_Tedval_v0_1_17.iso) passed all **38** checks in the [hardware plan](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10). The [test report](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7624689368) indexes 51 [instrument captures numbered 21–71](evidence/hardware/v0.1.17/), including the [System footer](evidence/hardware/v0.1.17/21.png), [overlapping markers](evidence/hardware/v0.1.17/53.png) and [36 measurements in Zoom](evidence/hardware/v0.1.17/71.png). The [frequency experiment](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7625755585) documents the separate generator loopback check.

The scale walkthrough follows the same paused acquisition in the v0.1.17 simulator. [Hold the channel selector](evidence/guide-v017-scale-input.png) · [M at 1 V/div](evidence/guide-v017-scale-1v.png) · [After tapping +](evidence/guide-v017-scale-500mv.png). The visibility example pairs the [two gray Display controls](evidence/guide-v017-difference-menu.png) with [CH1 − CH2 on its own](evidence/guide-v017-difference-only.png). The [marked-up layout](evidence/cursor-measure-gap-review.png) is the original reference for [issue #14](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14).

| Release guide | English | Russian |
| --- | --- | --- |
| Owner’s guide, compared with FNIRSI 20250619 | [Full guide](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0.1.18_EN.pdf) | [Full guide](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0.1.18_RU.pdf) |
| What’s new in v0.1.18 compared with v0.1.11 | [What’s new](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_Whats_New_in_v0.1.18_since_v0.1.11_EN.pdf) | [What’s new](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_Whats_New_in_v0.1.18_since_v0.1.11_RU.pdf) |

## Release files for v0.1.11

| File | Purpose |
| --- | --- |
| [FDPOS_Tedval_v0_1_11.iso](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.11/FDPOS_Tedval_v0_1_11.iso) | Install the same image used for hardware testing. |
| [DPOS350P-FNIRSI-2025619.iso](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.11/DPOS350P-FNIRSI-2025619.iso) | Restore the original FNIRSI 20250619 firmware. |
| Owner’s guide, [English](FDPOS_Tedval_v0.1.11_EN.pdf) and [Russian](FDPOS_Tedval_v0.1.11_RU.pdf) | Illustrated changes and controls compared with factory firmware. |
| Release changes, [English](FDPOS_Tedval_v0.1.11_changes_EN.pdf) and [Russian](FDPOS_Tedval_v0.1.11_changes_RU.pdf) | The two panning fixes introduced after v0.1.9. |

All six files are in the release **Assets** section. Full SHA-256 values for both images are listed with the build results. [Release v0.1.11](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.11) · [Checksums](firmware.md#build) · [Previous release](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.9)

The v0.1.11 guides use LCD captures from the running firmware in the project simulator. The stock System and Capture output panels come from FNIRSI 20250619. The Capture browser comparison combines a CH1 square wave recorded on stock firmware, a flat Math recording with both inputs disabled, and a two-point test recording to make the endpoints visible. The full-archive example uses 250 entries on a virtual card. The horizontal H sequence in the v0.1.10 guide shows the same acquisition before and during the drag.

The hardware-tested v0.1.11 image is preserved under `testing/v0.1.11/`. The guide pairs two LCD frames from one stopped acquisition to show the Math-only trace moving during a drag. Regenerate the pair after building the v0.1.11 simulator with the project Node runtime and `tools/test-h-pan.cjs --capture-guide`. [English guide](FDPOS_Tedval_v0.1.11_EN.pdf) · [Russian guide](FDPOS_Tedval_v0.1.11_RU.pdf) · [Hardware checklist](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)

The Zoom gesture animation shows which part of the display moves during a drag. A before-and-after illustration shows how the bottom bar is restored when the Function menu closes. [Zoom gesture in English](evidence/zoom-axis-gesture.png) · [Zoom gesture in Russian](evidence/zoom-axis-gesture-ru.png) · [Bottom bar in English](evidence/function-footer-comparison.png) · [Bottom bar in Russian](evidence/function-footer-comparison-ru.png)

## Rebuilding the guides and release materials

Prepare both English and Russian editions for review at each release. Between releases, document changes with screenshots in the relevant GitHub issue. The [PDF builder](../tools/build-guide.cjs) uses project-local Node.js, Playwright and Edge under `local/tools/simulator/`.

| Source under `tools/` | English | Russian |
| --- | --- | --- |
| Owner’s guide compared with factory firmware | [Full EN](../tools/guide-full-v0.2.7-en.html) | [Full RU](../tools/guide-full-v0.2.7-ru.html) |
| Illustrated v0.1.18 pages retained in the owner’s guide | [guide-features-v0.1.18-en.html](../tools/guide-features-v0.1.18-en.html) | [guide-features-v0.1.18-ru.html](../tools/guide-features-v0.1.18-ru.html) |
| USB walkthrough shared by both guides | [USB EN](../tools/guide-usb-v0.2.7-en.html) | [USB RU](../tools/guide-usb-v0.2.7-ru.html) |
| What’s new since v0.1.18 | [Comparison EN](../tools/guide-changes-v0.2.7-en.html) | [Comparison RU](../tools/guide-changes-v0.2.7-ru.html) |

Edit shared examples once per language. The builder loads the matching fragment into both documents, embeds the [LCD captures](evidence/) and checks section counts and page bounds.

From the repository root, build all four PDFs for the release under review. To revise just the comparison with the previous published release, use the second command on its own.

```powershell
.\local\tools\simulator\node\node.exe tools/build-guide.cjs v0.2.7 --kind all
.\local\tools\simulator\node\node.exe tools/build-guide.cjs v0.2.7 --kind changes
```

The default `--kind full` builds the owner’s guide. The version defaults to the current firmware version. To build a single language, pass `en` or `ru` after the version. The archived full-guide layouts also support v0.1.9 and v0.1.10. [Earlier English layout](../tools/guide-en.html) · [Earlier Russian layout](../tools/guide-ru.html) The archived v0.1.11 templates are separate from the current ones. [Owner’s guide EN](../tools/guide-full-v0.1.11-en.html) · [Owner’s guide RU](../tools/guide-full-v0.1.11-ru.html) · [Changes EN](../tools/guide-changes-v0.1.11-en.html) · [Changes RU](../tools/guide-changes-v0.1.11-ru.html) The archived v0.1.17 full-guide sources are available in [English](../tools/guide-full-v0.1.17-en.html) and [Russian](../tools/guide-full-v0.1.17-ru.html).

Both document types are written to `docs/`. The owner’s guide uses `FDPOS_Tedval_v<version>_EN.pdf` and `_RU.pdf`. Since v0.1.17 the comparison includes both release numbers in the filename, for example `FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_EN.pdf` and its `_RU.pdf` counterpart. Set the previous published version in `guideFiles` when adding a release. Keep earlier release assets under their published names. Follow the [first-time reader review](../README.md#first-time-reader-review) before approval. Attach all four approved PDFs to the release alongside the installable ISO, factory rollback ISO and standalone HTML viewer. [v0.2.7 release notes](releases/v0.2.7.md) · [v0.1.18 release notes](releases/v0.1.18.md) · [v0.1.11 release notes](releases/v0.1.11.md) · [v0.1.9 release notes](releases/v0.1.9.md)

The project includes a local copy of Poppler 26.11.0 for Windows x64 from the Codex distribution for inspecting the PDFs. In `local/tools/poppler-26.11.0/Library/bin/`, `pdfinfo.exe` inspects PDF metadata and page counts, and `pdftoppm.exe` renders individual pages as PNGs. The package revision is recorded in `local/tools/poppler-26.11.0/manifest.json`. The SHA-256 of `pdftoppm.exe` is `c4c5667043209dc26eeb511f83efd8eb11fe789b654e913e8f33ef59c50def01`. [Poppler](https://poppler.freedesktop.org/)

## Firmware and simulator

| Material | Local path and purpose | Source |
| --- | --- | --- |
| Stock FNIRSI 20250619 | `local/downloads/DPOS350P_Firmware_file.zip` → `local/stock/DPOS350P-FNIRSI-2025619.iso`. The ISO provides the original graphical resources and data for the byte-for-byte rebuild. The build output is checked against it. | [FNIRSI archive](https://cdn.shopify.com/s/files/1/0694/8310/2426/files/DPOS350P_Firmware_file.zip) · [Manufacturer's catalog](https://www.fnirsi.com/pages/manuals-firmwares) |
| R21 community package | `local/downloads/DPOS350P-PS-081226-R21-Full.zip` → `local/simulator/DPOS350P-JS-0.7.23-R21.html`. This package supplies the browser simulator and its display model. The upstream HTML embeds R21. Project tests explicitly load the rebuilt ISO. | [EEVblog attachment post](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/) · [Download attachment](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/?action=dlattach;attach=3000779) |
| Project Math simulator | `local/simulator/FDPOS_Tedval.html` embeds the current ISO. The virtual ADC supplies both channels from the same acquisition and retains their scale, zero and time position in STOP. In Zoom, the CH1/CH2 display uses a common record, time windows and stock screen geometry. The ADC fills each active segment using its native descriptor and a shared trigger instant for both inputs. During a CH hold, the touch model delivers another sample with the finger still in place. The ARM image handles gesture timing, channel selection, scale and drawing. The browser's local storage retains five configuration sectors and the startup profile choice. | Built from the verified R21 HTML and project ISO by the [simulator builder](../tools/build-simulator.py) with the [ADC segment model](../tools/simulator-capture.js) and [Zoom display model](../tools/simulator-zoom.js) |
| Virtual SD card | A 64 MiB card for the offline simulator. The firmware formats it as FAT and creates the directories and capture files. Written sectors persist in the browser's IndexedDB database `FDPOS_Tedval.20250619.SD`. Use the same HTML and browser profile to reopen saved records. | [Block device model](../tools/simulator-sd.js) |
| FNIRSI 20250619 function map and assembly | `local/upstream/dpos350p-decomp/` is a separate Git clone. It supplies `asm/`, the linker script, data block descriptions and ISO unpacking and packing tools. The `nonmatching/` and `docs/` directories help interpret stock menu behavior. | [Source at verified revision 14c4cbe](https://github.com/dev-marcos/dpos350p-decomp/tree/14c4cbec6ed654df7c834a49539a4da9f4434f11) |

| Input file | Verified SHA-256 |
| --- | --- |
| FNIRSI ZIP | `d7af49078ad990c9a0a5488e259026f56062bc94555975e64bcab1ba41c92b53` |
| Stock ISO, including the copy in the R21 package under `Rollback/FNIRSI/` | `6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c` |
| R21 ZIP | `763dc81ef6ad3f753cbfa542d2791d5e550f4f3c334de724fe2b301cfa188876` |
| Upstream simulator HTML | `0ff97fad50c4703c407dd534f4ea766915b3d499359459123d18fd28f1f917bb` |

For a fresh clone, put the two ZIP files in `local/downloads/` under the names shown above and run `.\tools\setup-inputs.ps1`. The script verifies the archives, extracts the ISO and HTML, and verifies both extracted files. In an existing installation, the same command checks the local copies.

## Battery gauge

Two sources in `local/downloads/DPOS350P-PS-081226-R21-Full.zip` were used to check the charge estimate. The native DPC1 module holds its lookup table at `0x4306266C`. The `scopeReadouts` function in the extracted `local/simulator/DPOS350P-JS-0.7.23-R21.html` uses the same voltage breakpoints and interpolation. The inspected R21 image has SHA-256 `02127d79348ee1b975e0c59f1816f69bd253e5ee9d7b43f40eaf4c9250a0f20c`. [R21 package and attachment](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/)

In `local/upstream/dpos350p-decomp/`, stock functions `0x4004A448` and `0x4004A2D0` show LRADC sampling and averaging, conversion to millivolts and the thresholds used by the stock indicator. The modification uses the factory voltage calibration and the R21 charge estimate. [ADC polling](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_4004a448.c) · [Voltage conversion](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_4004a2d0.c)

## Windows x64 build tools

| Distribution | Location and use | Download |
| --- | --- | --- |
| Arm GNU Toolchain 15.2.Rel1, GCC and GNU Binutils 2.45.1 | `local/tools/arm-gnu-15.2.rel1/bin/`. The `gcc` driver and `libexec/gcc/arm-none-eabi/15.2.1/cc1.exe` compile the Math calculations from C. The build uses `as`, `ld` and `objcopy` to produce the ARM code and application image. The layout checks use `nm`, `objdump`, `readelf` and `size`. | [Arm archive](https://armkeil.blob.core.windows.net/developer/files/downloads/gnu/15.2.rel1/binrel/arm-gnu-toolchain-15.2.rel1-mingw-w64-x86_64-arm-none-eabi.zip) |
| CPython 3.13.5, embeddable x64 | `local/tools/python-3.13.5/python.exe` runs the build, packaging and image verification. | [Python archive](https://www.python.org/ftp/python/3.13.5/python-3.13.5-embed-amd64.zip) |
| Capstone 5.0.7 x64 | `local/tools/python-3.13.5/capstone/`. Upstream `split.py` imports the library at startup, including for data extraction. | [PyPI wheel](https://files.pythonhosted.org/packages/70/39/2138d890a8e827636b9de9924fbc8527fe83e38b6d26605b30ac55e30ebe/capstone-5.0.7-py3-none-win_amd64.whl) |

The three archives live in `local/downloads/`. Run `.\tools\setup-build.ps1` to verify their SHA-256 values, unpack the tools and check the revision of the upstream clone. A fresh setup uses Git, PowerShell and the system curl. To use a different decompilation revision, update the pinned commit in the script and verify the resulting stock ISO again. Project changes live in `src/`. [Pinned versions, hashes and setup script](../tools/setup-build.ps1)

## Display tests

| Distribution | Location and use |
| --- | --- |
| Node.js 24.22.3 x64 | `local/tools/simulator/node/node.exe` runs the tests. The official Windows x64 executable is kept in `local/downloads/simulator/`. [Node distribution](https://nodejs.org/dist/v24.22.3/win-x64/node.exe) |
| Playwright Core 1.62.1 | `local/tools/simulator/playwright-core/` drives the browser, loads an external ISO, sends touch events and reads the LCD frame. The exact `.tgz` package is kept in `local/downloads/simulator/`. [npm distribution](https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz) |
| Microsoft Edge 158.0.4370.61 x64 | `local/tools/simulator/edge/` contains the browser files copied from the installed distribution. The test starts a separate browser session for the simulator. [Microsoft distribution](https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/c59768fe-8477-4787-8fcb-db3a04d957d3/MicrosoftEdgeEnterpriseX64.msi) |

[Simulator setup and use](simulator.md) · [Build and verification](firmware.md)
