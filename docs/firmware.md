# DPOS350P firmware, installation and rollback

FDPOS_Tedval v0.2.7 builds on FNIRSI DPOS350P firmware **20250619**. The [hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15) covers 36 checks across the USB series. [What changed since v0.1.18](releases/v0.2.7.md) · [Hardware-tested firmware source](https://github.com/ValitovTimur/FDPOS_Tedval/commit/b8022ca149afe79be163a8b9cd1fc4e78f3e464b)

The calculated trace uses the stock interface for dragging, scaling, panning, Zoom, cursors, automatic measurements and waveform capture. [M controls and worked examples](math.md) · [v0.2.7 English guide](FDPOS_Tedval_v0.2.7_EN.pdf) · [v0.2.7 Russian guide](FDPOS_Tedval_v0.2.7_RU.pdf) · [Earlier editions](resources.md#release-files-for-v0111)

Use **System → USB connect → File Sharing** for updates, rollback and recordings. Choose **Screen Mirroring and Control** to see the LCD on a PC. See [viewer setup, controls and diagnostics](usb-snapshot.md). This build uses [1209:0001](https://pid.codes/1209/0001/), a shared USB identifier reserved for private testing.

## Build

Run the commands in PowerShell from the project root. For a fresh clone, put the two source archives in `local/downloads/` and run `.\tools\setup-inputs.ps1` followed by `.\tools\setup-build.ps1`. For browser tests, also run `.\tools\setup-simulator.ps1`. [Archives and build tools](resources.md)

Once the workspace is ready, build the stock image, the Math firmware and the simulator in order.

```powershell
.\local\tools\python-3.13.5\python.exe -B tools/build-stock.py
.\local\tools\python-3.13.5\python.exe -B tools/build-math.py
.\local\tools\python-3.13.5\python.exe -B tools/build-simulator.py
```

The first command extracts four data blocks and the splash screen from your stock ISO, assembles 1,359 assembly files, links the application and packages it with the splash screen in a new ISO. The packer checks the container checksum. The script then compares the SHA-256 digest and every byte with the original. The second command rechecks the stock base, builds the Math code and verifies the modified container. The third embeds it in a local HTML file for interactive testing. [Stock build script](../tools/build-stock.py) · [Math build script](../tools/build-math.py)

| Verified image | Size | SHA-256 |
| --- | ---: | --- |
| Original `local/stock/DPOS350P-FNIRSI-2025619.iso` | 948,310 bytes | `6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c` |
| Rebuilt `build/stock/DPOS350P.iso` | 948,310 bytes | `6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c` |
| v0.1.9 release, including the installation copy | 948,310 bytes | `4add46547a57041f167d645e598776f5dffdc4dc9011b221197bd54c9a704071` |
| v0.1.10, including the installation copy | 948,310 bytes | `9af24ec9c9f7260fa5b744253e6975cab55ba997f4669796bbe23973021a8c4b` |
| v0.1.11 release, including the installation copy | 948,310 bytes | `665725fd74b9bf4f4d7f8f09bbf11e0e72e3501b19679836d574fe88214e26d6` |
| [v0.1.12 development build](../testing/v0.1.12/FDPOS_Tedval_v0_1_12.iso), including the installation copy | 948,310 bytes | `afd6696b083442ba33b47cb4302db76ae0ac1a69c8468186dd90569db37e6a27` |
| [v0.1.13 development build](../testing/v0.1.13/FDPOS_Tedval_v0_1_13.iso), including the installation copy | 948,310 bytes | `7cc353065f6c393fa5e7b75e0580df144badd57f76569bb393fc17871f7747a8` |
| [v0.1.14 development build](../testing/v0.1.14/FDPOS_Tedval_v0_1_14.iso), including the installation copy | 948,310 bytes | `7323dc0358ac5149381f88c4f8f5b5fee41874767516ec735c471917526a1532` |
| [v0.1.15 development build](../testing/v0.1.15/FDPOS_Tedval_v0_1_15.iso), including the installation copy | 948,310 bytes | `9863d270336f0d88c0f1cb60c73aaf4f22fe18450833ec5fda2a4a11a91a6e63` |
| [v0.1.16 development build](../testing/v0.1.16/FDPOS_Tedval_v0_1_16.iso), including the installation copy | 948,310 bytes | `d24287be3df49008ec0de7bc383db4d8f78e7343c0a69f3bee8f6b14de4c12ac` |
| [v0.1.17 hardware test build](../testing/v0.1.17/FDPOS_Tedval_v0_1_17.iso), including the installation copy | 948,310 bytes | `4b70eac473571d78a75a8c6a5dfb5a669eec280bfef0b0caf0102672c15ab823` |
| [v0.1.18 release](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso), including the installation copy | 948,310 bytes | `1df2996d7dffc392511b9d006f7a050094428db5a35dec829deb12e5ae7eb8e2` |
| [v0.2.7 hardware-tested image](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_v0_2_7.iso) | 948,310 bytes | `3a72a6f4633c13ab66fdba9527701fa61d072678b50d4a5cb2552483dee43839` |

An independent `fc.exe /B` comparison confirmed that the two stock images match byte for byte. Both images have ISO CRC32 `0C65D29E`. Both opened the same Function menu and produced byte-identical PNG screenshots. [Stock Function menu](evidence/stock-function.png)

## Installation

> **Only the English interface is supported.** I develop and test the mod in English. I deliberately left the new controls in English and have not tested them with the factory Russian menus.
>
> Open **System → Language settings → English**. If the menus are in Russian, tap the gear at the top left, then the blue arrow beside the **A** icon. Choose **English** in the second row. The change takes effect immediately. [Find the setting in the Russian menus](evidence/v0.2.7/language-selection.png).

Download the hardware-tested update from [v0.2.7 Assets](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.2.7). Check `FDPOS_Tedval_v0_2_7.iso` against the SHA-256 in the table above. You can install it directly over the factory firmware or an earlier FDPOS_Tedval release.

A local v0.2.7 build writes the installation image to `build/math/flash/FDPOS_Tedval_v0_2_7.iso`. Its contents match the simulator image `build/math/FDPOS_Tedval_v0.2.7.iso`. The stock and R21 update scanners read the filename up to the **first** dot and require exactly the three lowercase letters `iso` after it. Use the copy from `flash/` on the instrument so that the scanner recognizes the update. [Filename check in the original ARM code](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/asm/func_4004f134.s)

1. Open **System → USB connect** and choose **File Sharing** if the scope offers a choice. Connect the scope to your PC. Back up the instrument files you want to keep. If you are switching from R21 and the drive contains `DPOSPC.BIN`, move that module to your PC.
2. Copy the installation ISO to the root of the scope's drive. Keep a single update file in the root directory.
3. When copying finishes, safely eject the drive in Windows, exit **USB connect**, unplug the cable and power the scope off and on. Wait for the update to finish.
4. Check the version at the bottom of **System**. The footer identifies the installed image as `FNIRSI 20250619 / FDPOS_Tedval_v0.2.7`. After installation succeeds, you can remove the ISO from the drive. [FNIRSI instructions in the official archive](https://cdn.shopify.com/s/files/1/0694/8310/2426/files/DPOS350P_Firmware_file.zip)

Run `.\local\tools\simulator\node\node.exe tools/check-update-name.cjs` to exercise the stock ARM filename check and compare the installation image byte for byte with the versioned ISO. [Filename test](../tools/check-update-name.cjs)

## Rollback

1. Download `DPOS350P-FNIRSI-2025619.iso` from **Assets** on the v0.2.7 release page. This is the original FNIRSI 20250619 image from the manufacturer's archive. A prepared workspace also has a copy in `local/stock/`. [Rollback image](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/DPOS350P-FNIRSI-2025619.iso)
2. Use **System → USB connect → File Sharing** to back up any instrument files you need. Move any existing update ISO from the scope's drive to your PC, then copy the stock ISO to the root. Keep its original name and lowercase `.iso` extension.
3. Safely eject the drive in Windows, exit **USB connect**, unplug the cable and power the scope off and on. Wait for the update to finish.
4. Open **Function**. In the stock menu, **X-Y mode display** immediately follows **Color temperature**. **Disk formatting** is again the last item in **System**. [Stock Function menu](evidence/stock-function.png)

## Battery and version readouts in System

Below **Disk formatting**, the left side shows estimated charge and present battery voltage in white, with a display resolution of 0.01 V. The blue fill inside the white battery outline shows the same percentage. Dashes appear until the first valid measurement. The stock version and full modification name appear in black on the right. Both groups use the small stock font. [Current System menu in the simulator](evidence/v0.2.7/system.png) · [Full System menu on v0.1.17 hardware](evidence/hardware/v0.1.17/21.png) · [Enlarged v0.1.9 examples at 91% and 18%](evidence/system-battery-detail.png)

The stock service averages 6-bit ADC samples and converts the average to millivolts using the instrument's calibration coefficients. At `0x4004A308` the modification reads that voltage before the stock gauge rounds it to ten steps. The System readout accepts ADC codes 1–63 and voltages of 2500–4500 mV. The open panel refreshes when the displayed digits change. [Voltage measurement](../src/system_version.S) · [Percentage, formatting and icon](../src/system_battery.c)

| Charge (%) | 0 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90 | 100 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Voltage (mV) | 3500 | 3560 | 3690 | 3730 | 3760 | 3790 | 3840 | 3900 | 3970 | 4080 | 4150 |

The firmware linearly interpolates between the R21 calibration points and rounds to the nearest whole percent. Readings outside the table are clamped to 0% or 100%. The display uses the stock FNIRSI averaging service. R21's native overlay also smooths the voltage over time. [Battery gauge sources](resources.md#battery-gauge)

FNIRSI identifies the base release as `20250619` in `DPOS350P Update Step & Log.txt` in the official archive. For a new release, change `modName` in `firmware.json` and rebuild both the ISO and the simulator. The build reads the version label and ISO filename from this field. [Build version](../firmware.json)

## Changes to the firmware

The **Function** menu uses the stock font, toggle and arrow drawing routines. The arrow opens a panel to the right. The wide upper tile selects the sum and the two lower tiles select the two possible differences. Blue marks the active tile. The M icon mask comes from the original design sketch. Stock rows get their labels from the active language table. The window height and touch targets include the extra row. [Function menu](../src/math_menu.S) · [Operation tiles](../src/math_options.S) · [Drawing and touch geometry](../src/math_layout.inc) · [Touch handlers](../src/math_touch.S) · [Linker layout](../src/math_menu.ld)

`build/stock/` contains the object files, `app.elf`, the `app.map` address map and the packaged stock image. `build/math/` contains the modified ELF, its map, binary sections and the finished ISO. The build script checks that each modification fits in its assigned section. [Assembly source and stock function map](https://github.com/dev-marcos/dpos350p-decomp/tree/14c4cbec6ed654df7c834a49539a4da9f4434f11)

To make room for the calculation code, the build packs the separator row in seven stock font atlases into one bit per column. The original glyph pixels start on the next row. After running both the stock and modified initializers, a test compares all nine complete font descriptors and all nine bitmaps. [Separator reader](../src/font_metrics.S) · [Font comparison](../tools/check-fonts.cjs)

## Waveform display

On the main timebase, the firmware draws M into the same framebuffer after drawing the physical channels. It draws the M tag in the marker pass, preserving the layering of cursors and menus. Each calculation takes two calibrated Q6 sample arrays from the same acquisition. The solid line uses the first segment. In Color temperature mode, the firmware aligns active segments at their trigger positions and combines synchronous sample pairs. M uses each input's scale and zero at the time of recording. The firmware saves those settings when copying the first segment, when a slow sweep starts filling, and when reading samples from a saved waveform. Until a new record arrives, dragging CH1 or CH2 moves that physical trace alone. Selecting an operation recalculates M from the available record.

On first use, M takes its starting scale from the inputs. For example, inputs at 500 and 200 mV/div give M a starting scale of 500 mV/div. The scale appears in the submenu and below the right-hand M selector while adjusting it. The tag outline defines its touch target. At first contact, the firmware records the channel, pane and starting position, then measures movement from that point.

Tap the CH selector on the right to switch between the inputs. With Math enabled, hold the CH label or its **Hold 1 s for Math scale** hint for one second to select M. Tapping or holding M returns control to the previous input. While M is selected, **+** and **−** change its V/div in the stock 1–2–5 sequence. The firmware preserves the input selection, input registers and capture settings. [Selector and touch handling](../src/math_selector.S) · [M scale and label](../src/math_scale.S)

[Capture calibration](../src/math_capture.S) · [Sample calculations](../src/math_samples.c) · [Drawing](../src/math_render.S) · [Dragging](../src/math_drag.S)

## Waveform light

**Function → Waveform light** sets the brightness of M on the main grid and in both Zoom panes. The solid trace uses one shade of brown per redraw. The marker, scale text and Measure digits retain their own colors, just like their CH1 and CH2 counterparts. Compare the same paused acquisition at [13%](evidence/v0.1.18/normal-solid-low.png), [50%](evidence/v0.1.18/normal-solid-50.png) and [95%](evidence/v0.1.18/normal-solid-high.png).

The [brightness calculation](../src/math_samples.c) reads the slider value `L` at `SYS + 0x654`. It follows the stock integer formula `2 + floor(floor(sqrt(L)) × L × 22 / 1000)`. The resulting offsets at 0%, 50% and 100% are 2, 9 and 24. A solid M stroke adds a fixed 37 on the 0–63 scale. At 50% the result is 46, matching the marker’s RGB565 color `0xBBCA`. The physical channels use a separate contribution for each pixel based on the number of hits. Their brightness can vary along a trace.

With **Color temperature** enabled, the [M renderer](../src/math_heat.c) adds the same offset to a palette index calculated from M’s own samples. Live Roll uses the factory’s fixed offset of 16 for both display modes. After STOP the slider applies to the frozen sweep. [Touch detection](../src/math_body_pick.c) checks the selected shade and its equivalent under the Zoom overview’s white overlay. [Display and ARM checks](simulator.md#waveform-light)

## Dragging the H marker

While you drag the upper H marker, the display can refresh before a new acquisition is ready. In RUN, v0.1.9 drew M at its old position while CH1 and CH2 had already moved. In v0.1.10, M uses the difference between H saved with the stock acquisition and H currently displayed in that pane. The next acquisition already includes the new position. The solid M trace and Color temperature mode use the same calculation. [M coordinates](../src/math_samples.c)

## Selecting a trace by touch

The stock touch handler compared the signal spans when two physical traces were within 10 pixels of a touch. This could move the other trace even when the finger landed directly on the desired one. In Zoom, the handler also lost track of the pane. The firmware now retains the nearest physical trace. For M it checks the visible trace pixels, including the shaded Zoom overview. Nearby cursors retain their stock priority when touching the plot area.

A shared routine replaces duplicated stock CH1/CH2 drawing code, freeing space for gesture handling. The test compares colors, font and framebuffer output with the stock binary. On a left-hand tag, the initial touch must land within its arrow outline. If tags overlap, the topmost one takes the touch. The selected channel and pane stay locked until release. While a tag is held, the firmware enables stock continuous touch-coordinate reporting from the GT911 controller. The ordinary instrument loop updates the physical channels and trigger level. [Tags and gestures](../src/math_view.c) · [Picking the M trace](../src/math_body_pick.c) · [Simulator test](simulator.md#dragging-a-trace)

## Two-pane Zoom

The overview in the upper third of the grid and the enlarged interval in the lower two-thirds share the calibrated CH1/CH2 samples, M zero and M scale. Each pane has its own time/div and horizontal offset. The firmware converts M to the pane's coordinates and clips it at the boundary. Both panes display a draggable M tag. The stock code controls the overview box and trigger. [Pane geometry and gestures](../src/math_view.c) · [Math on acquired samples](../src/math_samples.c) · [Two-pane test](simulator.md#two-pane-zoom)

Entering Zoom preserves the overview time/div and horizontal offset and centers the selection on the visible interval. The detail pane uses the preceding step in the stock 1–2–5 sequence. For example, 100 µs/div opens at 50 µs/div and 50 µs/div opens at 20 µs/div. Exiting retains the overview timebase. Zoom is unavailable at the minimum of 5 ns/div.

In stock `20250619`, entering and leaving Zoom copied the last acquisition's timebase and offset into the overview settings. This discarded any HOR adjustment made after STOP. In v0.1.9, the button changes only the mode and detail-pane settings. The acquisition parameters remain available for calculating sample times. [Zoom handler](../src/zoom_timebase.S) · [Direct ARM test on both images](../tools/check-math-samples.cjs)

## Capture Output

On entry, the stock firmware stops the sweep and exits Zoom. With Math off, the two stock source buttons appear. With Math on, selecting **M** turns the C1–C2 frame dark brown and labels it **T-M**. The physical inputs use their stock capture handlers. [Panel and touch handling](../src/capture_output_ui.S)

For M, the firmware converts the horizontal interval between the boundaries into indices in the frozen record. It applies the selected operation to synchronous samples using each input's calibration. It records the average for each display column, using linear interpolation for steps smaller than one sample. It skips any part of the interval outside the available data. If fewer than two points remain for an enabled input, the panel stays open so you can move the frame. With both inputs disabled, it records a zero waveform across the full interval. [Capture sample preparation](../src/capture_output_data.c)

The stock file format stores the normalized shape of one period. Set playback frequency, amplitude and offset in GEN. For a flat record, the thumbnail and preview show a horizontal line and the DAC outputs the configured generator offset. The thumbnail samples 193 points from start to finish. The generator resamples the same shape to the length of its DAC table, including for short records. The stock Capture browser and generator handle CH1, CH2 and M records. The 475,000-byte stock data file holds 250 complete records of 1900 bytes. If all slots are occupied, tapping the disk icon leaves the selection frame open. [Record generation and DC handling](../src/capture_output_bridge.S)

## Automatic measurements

The [Measure menu](../src/measure_ui.c) keeps the original window dimensions and 80 × 40 buttons. The two physical groups use the factory translations, font modes and touch records. M has 12 independent records. One shared list preserves tap order, including M entries temporarily hidden with Math off. The selector removes just the requested entry even when the list is full. The vertical pitch between groups changes from 230 to 153 pixels when M is on. Compare [two groups](evidence/hardware/v0.1.17/63.png) and [three groups](evidence/hardware/v0.1.17/62.png) on the instrument.

The [M calculator](../src/math_measure_values.c) uses paired, calibrated Q6 samples from the main time window. It runs only when a visible M reading is requested. The [display hooks](../src/measure_hooks.S) pass its values to the original number and unit renderer without borrowing the physical channel buffers. The M path also supplies the missing kV suffix and handles periods of 100 seconds or more. [Operation and limits](math.md#automatic-measurements)

The timing counter sets its threshold halfway between the minimum and maximum of M, with a hysteresis band of approximately ±Vpp/32. The first crossing and the last crossing of the same polarity delimit the interval. Frequency is the number of complete crossing pairs divided by that interval. A complex shape can produce multiple pairs per fundamental period. The original [CH1/CH2 counter](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_40032e0c.c#L141-L221) can instead use the trigger level on the active trigger input when it falls within the signal range. Both methods count crossings. The [generator loopback test](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7625755585) reproduced this behavior on the stock CH1 path at 3.015 kHz for a 1 kHz replay.

## Cursor readouts

The stock firmware calculates CH1/CH2 levels and four HOR readouts. With Math and Cursor Y active, M joins the 145-pixel column. With both inputs enabled and Cursor X active, the column needs 17 lines including headings. HOR uses five and each voltage group uses four. The renderer reduces the line spacing to fit above the first measurement row that crosses this column. HOR retains at least 17 pixels per line. Voltage digits switch to the 12-pixel factory font when their line height drops below 17 pixels.

Measure normally draws six readings per row at a 24-pixel pitch from y = 518 upwards. In Zoom with Math and Cursor Y enabled, the [Measure painter](../src/measure_ui.c) calls the same [row calculation](../src/cursor_panel.c) as the cursor painter. It leaves at least six pixels below the cursor column, even for short lists containing only physical readings. It uses up to three pixels of bottom margin first, then shares the remaining adjustment across the full-width rows. The number and unit fonts stay the same.

With all 36 readings, both inputs and both cursor sets active, the column covers x = 1–145 and ends at y = 445. Rows five and six start at x = 152, with a 130-pixel pitch. The first four rows start at x = 11 and occupy y = 452–544. This leaves six clear pixels to the right, six below the cursor and six above the grid border. With Cursor Y alone the column ends one pixel higher and the full-width block starts at y = 451. Turning Math off restores the stock panel.

[v0.1.17 instrument capture](evidence/hardware/v0.1.17/71.png) · [v0.1.18 simulator with both cursors](evidence/v0.1.18/zoom-cursors.png) · [Cursor Y alone](evidence/v0.1.18/zoom-y.png) · [M voltage calculation](../src/math_cursor_values.c) · [Layout tests](simulator.md#automatic-measurements-for-m)

## Bottom bar under the Function menu

The taller Function menu overlaps the bottom row of buttons. When redrawing window 3, the firmware restores the black background in the four rows below the grid border and in the six gaps between buttons, then calls the stock button renderer. Closing a flyout also restores the margin beside the battery and the narrow strips under the Function and Measure buttons. The battery indicator is drawn separately. [Drawing code](../src/status_strip.S) · [Comparison in English](evidence/function-footer-comparison.png) · [Comparison in Russian](evidence/function-footer-comparison-ru.png)

## Configuration slots

**System → Configuration settings** provides five independent profiles. **Save configuration** writes the current settings to the selected slot. **Read configuration** loads the slot for the current session. **Power-on configuration** saves the startup slot number and loads that profile immediately. A factory reset restores Math defaults in all five profiles and selects slot 1.

The stock serializer uses the first 317 bytes of each 4096-byte slot sector. The last 16 bytes hold the Math extension. It contains the `FDMC` signature, format version, slot number, Math enable, operation and visibility flags, V/div index, M zero coordinate, two reserved bytes and an FNV-1a checksum. Updating the firmware image is separate from writing these SPI sectors. [Record format](../src/math_config.c) · [Stock save and load hooks](../src/config_hooks.S)

Starting with v0.1.16, bytes `0xFE8–0xFEF` store the optional label preference. The eight-byte record contains the `ML` tag, version 1, the style index (0–4) and a guard derived from the tag word and the matching profile checksum. This leaves the original 16-byte `FDMC` record at `0xFF0` unchanged. If only the preference is missing or damaged, the firmware loads style A and preserves all valid Math fields. A profile stores no menu state.

Since v0.1.17, an additional 44 bytes at `0xFBC–0xFE7` store the Measure order. A versioned tag and slot number precede 36 signed measurement IDs. A checksum ties the list to its Math profile. The native list at `SYS + 0x880` keeps only CH1 and CH2, in their original relative order, so an older reader can use it. Missing, damaged, duplicate or mismatched order data falls back to the physical list while retaining other valid settings. [Order and validation](../src/measure_order.c) · [Profile tests](../tools/check-save-config.cjs)

When a profile lacks a valid FDMC record, the firmware loads the stock portion normally and applies the Math defaults. Math starts off with CH1 − CH2 selected, and both enabled input traces are visible. When first enabled, M takes its scale from the inputs and centers its zero. If the sector read itself fails, the current settings remain in effect. [Native configuration test](../tools/check-save-config.cjs)

## CH1 and CH2 visibility

Each input has one bit in `math_trace_hidden_mask`. The tile in Math and the eye in the channel card both read and change that bit. At startup the firmware loads the bits from the selected profile. Stock profiles and those saved before v0.1.8 show both traces by default. The stock input-enable flag determines whether the controls are available for that input. The eye is 36 × 18 pixels, centered in a 60 × 28-pixel touch target with a 24-pixel gap to the channel toggle.

The 15 × 9 pixel marker eye uses the card's burgundy (`#880015`, RGB565 `0x8802`). It appears only for an enabled, hidden input. The first column is normally x = 22, leaving two clear columns after a full-size marker. For a coincident style C flag, the eye starts beyond the extended tip. If both eyes would be less than ten rows apart, the CH2 eye shifts right by 17 pixels. Both panes in Zoom use their own clipped marker positions. Each Roll update restores the eye pixels inside the completed strip after drawing the traces, even with Math off. [Marker positions](../src/math_view.c) · [Eye drawing](../src/channel_controls.c) · [Roll update](../src/math_sweep.S)

[Label placement](../src/math_labels.c) makes space for the eye indicators independently in each pane. Styles A, B and E move the caption by one or two eye widths including spacing. C extends the flag itself. D can swap sides vertically or shift horizontally. The indicators have no visibility toggle on the grid. The M caption extends its drag target, with priority given to active cursor lines crossing the caption. [Hardware example](evidence/hardware/v0.1.17/53.png) · [Using overlapping markers](math.md#when-several-markers-share-a-level)

Hiding an input skips drawing its trace on the grid and removes that line from touch selection. Acquisition, trigger source selection and M calculations continue using its input data. Visibility applies to both panes in Zoom and to each new strip in Roll. [Visibility controls](../src/channel_visibility.S) · [Drawing and picking traces](../src/trace_visibility.S)

## Color temperature rendering

With **Color temperature** on, the firmware projects the Q6 pairs onto M and counts hits in each grid column. The main grid, overview and detail pane each use their own time window, vertical scaling and peak density. The stock RGB565 palette is at `0x42E47B8C`. Roll publishes each completed strip of M as sample pairs arrive. [Density calculation and drawing](../src/math_heat.c) · [Roll strip update](../src/math_sweep.S) · [Stock palette](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_4005db9c.c)

The firmware smooths density within each continuous M segment in up to four passes. For physical channels, the stock code may further reduce the pass count under load while a finger is held. The normalization divisor for M has a minimum of one, and saturated regions use 32-bit counters. Adjacent columns reuse shared samples. The partial-sweep test used about 92 KiB of the 1 MiB SVC stack range. The v0.1.11 tester also checked touch response and display updates on the instrument. [Hardware test, step D4](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8) [FNIRSI memory map](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/docs/MEMORY_MAP.md)

To keep the image the same size, the build packs the first 3744 glyphs of the stock 14 × 14 font into 23 bytes each. The builder checks that column 14 is blank before packing 13 bits per row. The decoder reconstructs the blank column. This saves another 7,488 bytes compared with the earlier 25-byte format. Stock code reads the remaining 11 glyphs. The test runs both renderers and compares each of the 3755 glyphs. [Builder](../tools/build-math.py) · [Glyph renderer](../src/heat_glyph.S) · [Font test](../tools/check-fonts.cjs)

## Function menu checks in the simulator

For a manual check, open `local/simulator/FDPOS_Tedval.html`. The current ISO name and CRC32 `8159BC2E` appear below the screen. The automated test checks the three operation tiles with Math off and on, restoration of the area behind the menu, persistence of the selection when Function reopens and the adjacent menu rows.

```powershell
.\local\tools\simulator\node\node.exe tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/math.png --check-math
```

| Touch target (LCD pixels) | Verified behavior |
| --- | --- |
| **Function** | Opens layer 10. Math defaults to OFF. The complete Spectrum analyzer row is visible at the bottom. |
| **Math toggle** (440, 260) | Switches from OFF to ON. A second tap restores the initial frame. |
| **Math arrow** (505, 260) | Opens and closes the panel on the right. CH1 − CH2 is the default selection. The toggle retains its state. |
| **Operation tiles** | Tapping an operation highlights it. Tapping the active tile, the panel margin or the gap between tiles retains the selection. |
| **X-Y** (505, 320) | Toggles at its new position. A second tap restores the initial frame. |
| **Spectrum analyzer** (505, 560) | Opens stock analyzer layers 38, 39 and 40. |

![Selecting an operation with Math off](evidence/math-options.png)

In the Russian UI, Math sits between the localized Color temperature and X-Y rows. The full Spectrum analyzer label fits at the bottom of the panel. [Russian submenu](evidence/math-options-ru.png)

These checks ran in the simulator. Installation and physical touchscreen tests were outside this test run. [Simulator setup](simulator.md) · [Sources and tools](resources.md)

## Implementation history

### FDPOS_Tedval_v0.1.0

- Selected the FNIRSI 20250619 base and defined the [startup settings](math.md#startup-settings), the V/div indication in the Math panel and behavior in X-Y. The first implementation was FDPOS_Tedval_v0.1.0.
- Opened the external factory ISO in the simulator and captured the [reference Function screen](evidence/stock-function.png).
- Rebuilt the factory ISO from the decompilation. Verified the SHA-256, every byte of the ISO and the Function screen in the simulator.
- Added the native Math row with separate touch targets. Checked OFF/ON and access to X-Y and Spectrum analyzer. [Simulator screen](evidence/math-function.png)
- Integrated Math with stock waveform and marker redraws. Checked menu overlays and grid restoration.
- Confirmed that matching indices in the calibrated CH1 and CH2 buffers correspond to the same instant, and checked conversion at the stock scales. Tests covered different V/div settings, electrical zero levels and the digital range limit at ×100. [Physical probe checks, section C](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)
- Added the panel with three mutually exclusive operations. Tested selection with Math off and on, persistence during the session and waveform redraw after closing the menu. [Math panel](evidence/math-options.png)
- Calculated all three operations from synchronous samples. Checked disabled inputs, STOP, M's color and dragging on the virtual instrument. [Difference](evidence/math-wave-difference.png) · [Sum](evidence/math-wave-sum.png)
- Added the one-second hold on the right-hand CH selector to select M, independent scale adjustment with +/− and return to the last selected physical channel.
- Added two-pane Zoom for CH1, CH2 and M. Checked interval selection, both time scales, V/div, markers and restoration of the full grid. [Zoom screen](evidence/zoom-math.png) · [Test](../tools/test-zoom.cjs)

### FDPOS_Tedval_v0.1.1

- Kept M in place during vertical drags of CH1 or CH2. The calculation uses the offset and scale recorded with the samples. Tested the gesture before and after the next acquisition in the simulator. [Frozen acquisition test](simulator.md#dragging-a-trace)

### FDPOS_Tedval_v0.1.2

- Separated horizontal and vertical drags within the Zoom selection box. An initial sideways movement pans the enlarged interval. Moving vertically on a trace shifts that trace. The selected axis holds until release. [Zoom gesture in English](evidence/zoom-axis-gesture.png) · [Zoom gesture in Russian](evidence/zoom-axis-gesture-ru.png) · [Test](../tools/test-zoom-gesture.cjs)

### FDPOS_Tedval_v0.1.3

- Added the M readout with V1, V2 and D-V to Cursor Y. HOR, CH1, CH2 and M fit together in the stock readout column on the full grid and in Zoom. [Main screen](evidence/math-cursors.png) · [Zoom](evidence/math-cursors-zoom.png)

### FDPOS_Tedval_v0.1.4

- Added battery percentage and voltage at the left of the System footer and right-aligned both firmware versions. The blue icon fill and percentage share the R21 charge estimate. [91% at 4.09 V](evidence/system-versions.png) · [18% at 3.66 V](evidence/system-battery-low.png)

### FDPOS_Tedval_v0.1.5

- Connected M to **Function → Color temperature**. In the on state, Math hit density selects the color from the stock palette. Switching it off restores the brown trace. M markers keep their color throughout. Tests covered the main grid, both Zoom panes, an infrequent event and strip updates in Roll. [Main grid](evidence/math-temperature-on.png) · [Frequent and rare levels](evidence/math-temperature-density.png) · [Zoom](evidence/math-temperature-zoom.png)

### FDPOS_Tedval_v0.1.6

- Synchronized the CH1 and CH2 tiles in **Function → Math → Display** with the eyes on the channel cards. The controls work with Math off. In v0.1.6, the eye filled the entire 60 × 28 pixel button. A visible input used stock blue, a hidden input burgundy `#880015`, and a disabled input stock gray. [v0.1.6 buttons](https://github.com/ValitovTimur/FDPOS_Tedval/blob/faf9c0f707f564161414f5b05285221fc24aab7b/docs/evidence/trace-visibility-controls.png) · [Original sketch](../Pctrs/16-Mod-Opts.bmp)
- Made CH1 and CH2 visibility independent on the main grid, in both Zoom panes and in Roll. The left-hand markers stay available, and acquisition and Math retain the hidden input's data. [M alone](evidence/trace-visibility-only-m.png) · [Zoom](evidence/trace-visibility-zoom.png)

### FDPOS_Tedval_v0.1.7

- Reduced the eye icon to 36 × 18 pixels and centered it in the existing 60 × 28 touch target. [Visible, hidden and disabled inputs](evidence/trace-visibility-controls.png)

### FDPOS_Tedval_v0.1.8

- Saved Math settings and CH1/CH2 visibility in the five stock configuration slots. **Read configuration** restores the selected profile, and **Power-on configuration** selects the profile for the next startup. Older slots retain the scope's original settings. [Using profiles](../README.md#save-and-load-a-configuration) · [Format and loading tests](../tools/check-save-config.cjs)

### FDPOS_Tedval_v0.1.9

- Kept the stock **Capture output** panel with Math off. With Math on, added **M** below CH1 and CH2. The two boundaries and **T-M** label identify the Math interval. [Simulator screen](evidence/capture-output-m.png) · [Design sketch](../Pctrs/CaptureOutput-mod.png)
- Recorded M as the selected sum or difference of synchronous samples. Hidden inputs contribute to the calculation and disabled inputs contribute zero. [Format and calculation](math.md#capturing-a-waveform)
- Saved CH1, CH2 and M to the virtual SD card. After restarting the simulator, selected each record in **Browser → Capture browser** and played it through the generator. All 317 saved samples matched for each source. Waveform shape and range were checked against 1250 modeled DAC samples per source. [Thumbnails](evidence/capture-output-browser.png) · [Generator](evidence/capture-output-generator.png)

### FDPOS_Tedval_v0.1.10

- Aligned horizontal movement of M with CH1 and CH2 between acquisitions in RUN. The native test compares pulse position on both input traces with M in solid and color-temperature modes. It checks both drag directions, release and the first new capture. [ARM test](../tools/check-math-samples.cjs) · [LCD test](../tools/test-h-pan.cjs)

### FDPOS_Tedval_v0.1.11

Fixed horizontal panning on the full grid and in Zoom detail when only M is visible. A sideways drag starting on M or on empty space scrolls time using that pane’s scale. A vertical drag on M moves its zero level. The ARM gesture and simulated LCD checks cover both starting points and the overview lens. [Issue #1](https://github.com/ValitovTimur/FDPOS_Tedval/issues/1) · [Gesture test](../tools/check-trace-visibility.cjs) · [LCD test](../tools/test-h-pan.cjs)

### FDPOS_Tedval_v0.1.12

Added **Hold 1s for Math scale** under CH1 and CH2 when Math is on. The firmware raises the channel label by 12 pixels so both lines fit inside the existing touch area. Selecting M replaces the hint with the current scale. Turning Math off restores the factory channel label position. [Issue #4](https://github.com/ValitovTimur/FDPOS_Tedval/issues/4) · [Before](evidence/math-scale-before.png) · [After](evidence/math-scale-hint.png) · [M selected](evidence/math-scale-500mV.png)

### FDPOS_Tedval_v0.1.13

Both lines of the selector hint now use the same brown as the M marker (`#B97A57`, RGB565 `0xBBCA`). The shortcut to M is available only while Math is on. With Math off, the factory selector handles CH1 and CH2, including a press where the hint used to be. [Math on](evidence/math-scale-hint-brown.png) · [Math off](evidence/math-scale-off.png) · [Review plan](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10)

### FDPOS_Tedval_v0.1.14

The selector now reads **Hold 1 s for Math scale**. Three extra pixels form a stepped stroke at the top of the digit. Two clear columns separate **1** from **s**, half the width of a regular space in this font. The selector draws the extra pixels locally, preserving the original font for all other text. [Before](evidence/math-scale-hint-brown.png) · [After](evidence/math-scale-hint-1s.png) · [Selector at 4×](evidence/math-scale-hint-detail.png)

### FDPOS_Tedval_v0.1.15

Added a small burgundy eye beside the marker of each enabled input whose trace is hidden. Showing the trace or disabling the channel clears its indicator. The marker still responds to the same drag gestures. [Issue #3](https://github.com/ValitovTimur/FDPOS_Tedval/issues/3) · [CH1 hidden](evidence/hidden-trace-ch1.png) · [Both hidden](evidence/hidden-trace-markers.png) · [Zoom](evidence/hidden-trace-markers-zoom.png) · [Overlapping markers](evidence/hidden-trace-markers-near.png)

### FDPOS_Tedval_v0.1.16

The left M flag shows its current vertical scale in five selectable styles. The grid, Zoom, Roll and menu previews use the [same drawing code](../src/math_labels.c). The extended caption can start an M drag. Cursor lines retain priority at crossings with the caption. The selected style is saved per configuration slot. [Issue #2](https://github.com/ValitovTimur/FDPOS_Tedval/issues/2) · [Style C](evidence/label-variants-grid.png) · [Zoom](evidence/label-variants-zoom.png)

Narrow gaps separate Function, Math and Label Variants. Each curved join lines up with its opening control. The menu consumes taps in the gaps and restores the covered pixels on close. [Issue #11](https://github.com/ValitovTimur/FDPOS_Tedval/issues/11) · [Before](evidence/function-math-v0.1.15.png) · [After](evidence/label-variants.png)

### FDPOS_Tedval_v0.1.17

Added all 12 automatic measurements for M, a combined list of up to 36 readings and saved order in all five configuration slots. Fixed the extra deletion when removing a measurement from a full stock list. The [upper two rows in Zoom](evidence/measure-zoom-cursors.png) move beside the Y cursor column when necessary. [Issue #9](https://github.com/ValitovTimur/FDPOS_Tedval/issues/9) · [Math off](evidence/measure-off.png) · [Math on](evidence/measure-on.png) · [Ordered readouts](evidence/measure-grid.png)

### FDPOS_Tedval_v0.1.18

- Connected the solid M trace to **Waveform light**. Picking the line follows its brightness, including the shaded Zoom overview. The M marker and automatic measurement values remain legible at every setting. [Issue #13](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13) · [Calculation](#waveform-light)
- Matched the horizontal and vertical gaps around the cursor panel in a crowded Zoom view. The table adapts to the number of readings, visible cursor groups and enabled inputs. [Issue #14](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14) · [Before](evidence/v0.1.18/zoom-cursors-v0.1.17.png) · [After](evidence/v0.1.18/zoom-cursors.png)

### FDPOS_Tedval_v0.2.0 through v0.2.7

The [USB viewer](usb-snapshot.md) mirrors the screen and sends touch coordinates back to the DPOS350P. [Hardware checks](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15) · [Firmware and viewer history](https://github.com/ValitovTimur/FDPOS_Tedval/compare/v0.1.18...b8022ca)

| Build | What changed |
| --- | --- |
| v0.2.0 | Added the two USB modes and single LCD snapshots through the control endpoint. |
| v0.2.1 | Added Windows WinUSB detection for the mirroring interface. |
| v0.2.2 | Added Bulk IN for raw RGB565 frames. |
| v0.2.3 | Added continuous capture and displayed FPS in the browser. |
| v0.2.4 | Mapped mouse clicks, holds and drags to the touchscreen. Physical touch takes priority. |
| v0.2.5 | Added lossless compression and a frame size comparison with Raw. |
| v0.2.6 | Added timing measurements on the scope. Viewer updates made lossless Bulk the default and introduced native size and window fit. |
| v0.2.7 | Kept the session alive when Normal waits for a trigger. The browser can request the current LCD before the next trigger. |

The browser is also available on [GitHub Pages](https://valitovtimur.github.io/FDPOS_Tedval/) and as a self-contained HTML file. The firmware and the viewer have separate build steps. See [resources](resources.md#release-files-for-v027).
