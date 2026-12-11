# FDPOS_Tedval for the FNIRSI DPOS350P

FDPOS_Tedval builds on FNIRSI firmware **20250619**. You can read battery voltage in **System**, hide an input trace while still measuring it, and display the sum or difference of both channels as a third trace, **M**. M works with the scope’s Zoom, cursors, saved configurations and waveform generator.

| Version | Firmware | Illustrated guides |
| --- | --- | --- |
| **v0.1.11** · latest release | [Update ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.11/FDPOS_Tedval_v0_1_11.iso) · [Release and rollback image](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.11) · [Hardware checklist for v0.1.11](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8) · [SHA-256](docs/firmware.md#build) | Owner’s guide [EN](docs/FDPOS_Tedval_v0.1.11_EN.pdf) · [RU](docs/FDPOS_Tedval_v0.1.11_RU.pdf)<br>Changes since v0.1.9 [EN](docs/FDPOS_Tedval_v0.1.11_changes_EN.pdf) · [RU](docs/FDPOS_Tedval_v0.1.11_changes_RU.pdf) |
| **v0.1.9** · previous release | [Update and factory rollback images](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.9) | [English PDF](docs/FDPOS_Tedval_v0.1.9_EN.pdf) · [Russian PDF](docs/FDPOS_Tedval_v0.1.9_RU.pdf) |

**Development build v0.1.17** adds [automatic measurements for M](#automatic-measurements-for-m) and saves the display order in each profile. [Test image](testing/v0.1.17/FDPOS_Tedval_v0_1_17.iso) · [Hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10)

[What changed](#what-changed-in-v019) · [Installation and rollback](#install-on-the-dpos350p) · [Upstream projects and authors](#upstream-credits) · [Report an issue](https://github.com/ValitovTimur/FDPOS_Tedval/issues/new)

![Oscilloscope grid with the yellow square wave on CH1, cyan sine wave on CH2 and brown CH1 minus CH2 result](docs/evidence/math-wave-difference.png)

*The examples below are LCD captures from the firmware running in the project simulator. Here the brown M trace shows what happens when the scope subtracts the sine wave from the square wave at each instant.*

## What changed in v0.1.9

| On the scope | What you can do |
| --- | --- |
| [System](#check-the-battery-and-firmware) | **1.** Read the battery charge, measured voltage and both firmware versions. |
| [Function and the waveform grid](#choose-a-math-operation) | **2.** Open the new Math row and dismiss the menu cleanly. **3.** Drag the intended trace by its marker. **4.** Choose any of three Math operations. |
| [CH1, CH2 and M](#show-only-the-traces-you-need) | **5.** Hide either input without interrupting acquisition. **6.** Give M its own vertical scale. |
| [Zoom](#zoom-in-and-navigate) | **7.** Keep the existing timebase when entering Zoom. **8.** Pan the selection window or move a trace with distinct gestures. |
| [Cursor Y and Color temperature](#measure-levels-and-read-trace-density) | **9.** Read M with the voltage cursors. **10.** See which calculated levels occur most often. |
| [Configuration settings](#save-and-load-a-configuration) | **11.** Save Math and trace visibility in a profile and restore them at power-on. |
| [Capture output, Browser and GEN](#capture-an-interval-for-the-generator) | **12.** Record a segment of M. **13.** Replay it through the generator. **14.** Use factory recordings and get accurate playback of short and constant waveforms. |

The v0.1.11 release adds [live horizontal panning of M](#horizontal-panning-in-v0110) and [time navigation with only M visible](#pan-with-only-math-visible-in-v0111).

### Check the battery and firmware

Open **System** and look below **Disk formatting**. The battery icon and percentage give a quick estimate of remaining charge. The voltage beside them is the measured battery voltage. The black text on the right identifies the FNIRSI base and the installed modification.

![Close-ups of the System footer at 91 percent and 4.09 V, and at 18 percent and 3.66 V](docs/evidence/system-battery-detail.png)

*Two readings from the same gauge. The blue fill follows the percentage, which the firmware estimates from voltage.*

### Choose a Math operation

1. Open **Function**. The **Math** row sits between **Color temperature** and **X-Y mode display**. Tap its arrow to select **CH1 + CH2**, **CH1 − CH2** or **CH2 − CH1**. You can choose with Math off.
2. Switch **Math** on and tap the grid to close the menu. The result appears with a brown **M+** or **M−** marker. The bottom toolbar redraws cleanly, including the gaps where earlier modified builds left fragments of the menu. [Before and after the redraw fix](docs/evidence/function-footer-comparison.png)
3. Drag the visible part of a left-hand **1**, **2** or **M** marker to move that trace vertically. Once selected, the trace follows your finger until release, even if markers cross. Dragging CH1 or CH2 keeps M at its own vertical position during a frozen acquisition. [Before touching CH1](docs/evidence/guide-drag-before.png) · [While dragging it](docs/evidence/guide-drag-held.png)

![Function menu with separate Math switch and arrow, CH1 minus CH2 selected, and both input display tiles on](docs/evidence/math-options.png)

*The blue tile shows which input is subtracted. If CH1 is +0.8 V and CH2 is −0.3 V at the same instant, the sum is +0.5 V, CH1 − CH2 is +1.1 V and CH2 − CH1 is −1.1 V.*

### Choose a scale label for M

**New in v0.1.16.** Open **Function**, tap the arrow beside **Math**, then tap **Label Variants** below **Display**. Each row previews one style twice, on a clear grid and with a trace running through it. Tap either preview to apply that style. The blue row and the letter beside the down arrow show the current choice.

![Function, Math and the five scale label styles](docs/evidence/label-variants.png)

The value beside **M+** or **M−** is its vertical scale. Hold **CH** for one second with Math on, then use **+** or **−** to change it. The label updates in both Zoom panes. Drag the label to move M. **Save configuration** remembers the style in the selected slot, even with Math off. [Style C on the grid](docs/evidence/label-variants-grid.png) · [Both Zoom panes](docs/evidence/label-variants-zoom.png) · [All five styles](docs/math.md#scale-labels)

### Show only the traces you need

Tap the **CH1** or **CH2** tile under **Function → Math → Display**, or tap the **eye** beside **Channel enable** in either channel card. Both controls reflect the same setting, even with Math off. A hidden input still supplies samples to M, the trigger and measurements. To remove an input from the calculation, switch **Channel enable** off. A disabled input contributes 0 V, so disabling both puts M at its zero line.

![Math Display tiles on the left and blue, burgundy and grey eye states beside Channel enable on the right](docs/evidence/trace-visibility-controls.png)

*Blue means visible, burgundy means hidden and grey means the physical input is off. You can hide both input lines to see M alone.* [M alone on the grid](docs/evidence/trace-visibility-only-m.png)

**New in v0.1.15.** A small burgundy eye beside **1** or **2** means the input is still on and its trace is hidden. To show it again, tap the eye in the channel card or the matching **Display** tile. The tiny eye on the grid follows the marker as you drag it. [CH1 hidden](docs/evidence/hidden-trace-ch1.png) · [Both hidden](docs/evidence/hidden-trace-markers.png) · [Zoom](docs/evidence/hidden-trace-markers-zoom.png)

![Fivefold enlargement of the CH1 and CH2 markers with burgundy eyes](docs/evidence/hidden-trace-marker-detail.png)

**To scale M**, turn Math on and hold the right-hand **CH** selector for **one second**. When it shows **M**, tap **+** for a smaller V/div value or **−** for a larger one. One step from 500 to 200 mV/div makes M 2.5 times taller and leaves both input scales intact. Tap M to return to the last input. Short taps on CH cycle between CH1 and CH2. [500 mV/div](docs/evidence/math-scale-500mV.png) · [200 mV/div](docs/evidence/math-scale-200mV.png)

### Zoom in and navigate

Set **HOR** before tapping **Zoom**. At 100 µs/div, the overview keeps 100 µs/div and the detail opens one step finer at 50 µs/div. The upper window selects the time interval drawn below. Exiting Zoom restores the overview timebase. [Both scales on screen](docs/evidence/zoom-timebase-100us.png)

![Animated LCD sequence showing a sideways drag that pans the Zoom window and an upward drag that moves M](docs/evidence/zoom-axis-gesture.png)

*Start sideways inside the overview window to pan the interval. Start vertically on a trace to change its height. Lift your finger before changing direction.* [Gesture animation with Russian captions](docs/evidence/zoom-axis-gesture-ru.png)

### Automatic measurements for M

**New in v0.1.17.** Switch on **Function → Math** and open **Measure**. M gets the same 12 buttons as CH1 and CH2. The buttons retain their original size. The shorter gaps make room for the third section. With Math off, the [original two-channel layout](docs/evidence/measure-off.png) returns.

![CH1, CH2 and M with Vpp and Vrms selected for each channel](docs/evidence/measure-on.png)

Try **Vpp** on CH1, CH2 and M, then **Vrms** in the same order. Close the menu. The numbers follow your taps from left to right. Yellow identifies CH1, cyan identifies CH2 and brown identifies M. In this example two in-phase 40 kHz sine waves measure 960 and 320 mV peak-to-peak. Their difference measures 640 mV peak-to-peak and 226 mV RMS.

![The ordered readings on the waveform screen](docs/evidence/measure-grid.png)

A seventh reading starts a row above the first six. Turn a reading off and back on to [move it to the end](docs/evidence/measure-reordered.png). Switching Math off temporarily hides its readings. Switching it back on restores their places. [All 36 readings](docs/evidence/measure-full.png) · [Zoom with both cursors](docs/evidence/measure-zoom-cursors.png) · [Measurement details](docs/math.md#automatic-measurements)

### Measure levels and read trace density

Turn on **Math** and **Cursor Y**. Drag V1 and V2 to two features on the trace. M has its own voltage readout, and **D-V** is the distance between those levels. Turning on **Cursor X** adds the HOR panel. All four panels fit on the full grid and in Zoom.

![HOR, CH1, CH2 and M cursor readings in the lower Zoom pane, with M showing plus 241 mV and minus 61.9 mV](docs/evidence/math-cursors-zoom.png)

*In this capture, +241 mV and −61.9 mV are about 303 mV apart. Each trace uses its own zero and V/div.* [Full-grid readouts](docs/evidence/math-cursors.png)

Turn on **Function → Color temperature** to see how often **the calculated result** reaches a level. Frequent values appear warm and rare values appear cool. The marker stays brown. Switching the option off returns the line to brown. This works in the main view, Zoom and Roll. [Frequent and rare levels on M](docs/evidence/math-temperature-density.png)

## Save and load a configuration

1. Set the inputs, timebase and M. Under **System → Configuration settings → Save configuration**, tap one of the five slots, for example **Configuration 2**.
2. Choose that number in **Power-on configuration**. The scope applies it immediately and recalls it at the next startup. Use **Read configuration** to load a different slot for the current session.
3. Save to the same slot again after further changes. A slot stores the native settings, Math on/off, the formula, M’s zero and V/div, both trace visibility settings, the label style and the complete Measure selection in tap order. Saving with Math off keeps its hidden measurements. Profiles with valid Math settings but no style use A. Stock profiles start with Math off and both traces visible.

![Three System menus showing the path through Configuration settings and Power-on configuration to Configuration 2](docs/evidence/config-power-on.png)

*Here Configuration 2 will be used at startup. Save the settings into that slot before selecting it for power-on.* [After a restart](docs/evidence/config-after-restart.png)

## Capture an interval for the generator

1. Turn on Math and choose the formula. Open **Function → Capture output** to freeze the acquisition. Select **M** on the right. With Math off, the usual CH1 and CH2 source buttons are available.
2. Drag **C1** and **C2** around an interval, then tap the pink disk icon. M’s display position and V/div do not affect the saved shape. Hidden inputs still contribute to it.
3. Open **Browser → Capture browser**, tap a thumbnail and check for the blue **SET** mark. Tap **Return**. [Saved waveforms](docs/evidence/capture-output-browser.png)
4. Open **GEN** on the bottom bar, tap the current waveform and select **Capture**. The selected interval becomes one period. GEN sets the repetition frequency, amplitude and offset. [Generator settings](docs/evidence/capture-output-generator.png) · [Playback on virtual CH1](docs/evidence/capture-output-loopback.png)

![Capture output with the M button selected and the dark brown T-M frame around the interval to record](docs/evidence/capture-output-m.png)

*The brown T-M frame marks the part of the waveform that will repeat. To generate a pulse train, select one complete pulse period and set the repetition rate in GEN.*

**Recording compatibility.** Factory captures open in the modified firmware. A two-point file retains both endpoints in the browser thumbnail and the generator. A constant recording plays at the configured DC offset. When all 250 slots are occupied, Save leaves the capture panel open and preserves existing recordings. [Three examples in Capture browser](docs/evidence/guide-cap-two-point.png) · [Two-point playback](docs/evidence/guide-gen-two-point.png) · [Constant level](docs/evidence/guide-gen-flat.png) · [Factory square wave](docs/evidence/guide-gen-legacy.png)

## Horizontal panning in v0.1.10

On the main grid in **RUN**, drag the green **H** marker sideways. In v0.1.9, CH1 and CH2 could move while M stayed behind until release. From v0.1.10 onward, all three move together while your finger is still down. The simulator reproduces both behaviors on the same acquisition. [Before touching H](docs/evidence/guide-h-before.png) · [While holding H to the right](docs/evidence/guide-h-held.png)

## Pan with only Math visible in v0.1.11

Hide both input traces under **Function → Math → Display**. Drag sideways on M or on the empty grid to scroll through time. This works on the main grid and in the enlarged lower Zoom pane. To move M up or down, start a vertical drag on the trace or its left marker. In the upper Zoom pane, drag the selection window sideways to choose the interval. [Reported behavior in v0.1.10](https://github.com/ValitovTimur/FDPOS_Tedval/issues/1)

## Install on the DPOS350P

Download [FDPOS_Tedval_v0_1_11.iso](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.11/FDPOS_Tedval_v0_1_11.iso). Open **System → USB connect** and back up the instrument files you want to keep. Copy the ISO to the root of the oscilloscope drive with its original filename. Keep just one ISO in the root. Eject the drive, exit **USB connect**, disconnect the cable and power-cycle the oscilloscope. After the update, the bottom of **System** reads `FNIRSI 20250619 / FDPOS_Tedval_v0.1.11`.

To restore factory firmware, follow the same procedure with `DPOS350P-FNIRSI-2025619.iso` from the same release. [Installation and checksums](docs/firmware.md#installation) · [Factory rollback](docs/firmware.md#rollback)

## Upstream credits

**Marcos Rocha (`dev-marcos`)** reconstructed the FNIRSI **20250619** firmware in `dpos350p-decomp`. We use revision **`14c4cbe`**. Its per-function ARM assembly, linker script, data layout and ISO tools let us rebuild the factory image byte for byte before applying our changes. Its function maps and notes helped us find the original menu, touch, waveform and battery routines. That is how new controls can use the scope’s own drawing and input code. [Pinned decompilation](https://github.com/dev-marcos/dpos350p-decomp/tree/14c4cbec6ed654df7c834a49539a4da9f4434f11) · [Our stock build](tools/build-stock.py)

**S. N. Patsinko (`Serhii74` on EEVblog)** published the community firmware package **`PS_0_11_0_081226-R21`** and the **DPOS350P-JS 0.7.23** browser simulator. Our test setup loads the FDPOS_Tedval image into an adapted copy of that simulator. Its virtual front panel lets us replay touches, inspect the LCD and compare factory and modified behavior on the same inputs. On the instrument, one visible contribution from R21 is the battery percentage in **System**. We use its voltage-to-charge curve with FNIRSI’s calibrated battery voltage reading. [R21 release and simulator download](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/) · [Battery implementation and sources](docs/resources.md#battery-gauge)

**`mkubi`** documented the DPOS350P update-file checksum in **FNIRSI-DPOS350P-Hack** (`e9413b0`). The packer in the decompilation uses that algorithm. mkubi in turn credits **`pecostm32`** with identifying the checksum family on the earlier FNIRSI 1013D/1014D scopes. [DPOS350P checksum notes](https://github.com/mkubi/FNIRSI-DPOS350P-Hack/blob/e9413b070eda216e69188222ca1be75646cf6b11/docs/checksum.md) · [Earlier 1013D/1014D research](https://github.com/pecostm32/FNIRSI-1013D-1014D-Hack)

Two further research references in Rocha’s decompilation are **mkubi’s FNIRSI-DPOS350P-Boot** (`03c30e3`), which documents and implements a custom boot chain, and **vander-mello’s dpos350p-analysis** (`f9949be`), which shares static-analysis scripts and notes on the device. Our update uses the factory boot path. [Boot project](https://github.com/mkubi/FNIRSI-DPOS350P-Boot/tree/03c30e3420d37fdb61abbfd6b0eb2230aa7055ed) · [Firmware analysis](https://github.com/vander-mello/dpos350p-analysis/tree/f9949bebea502cb13982c5e8b99e1cdbf0c344f4) · [Revisions recorded by the decompilation](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/tools/setup/20-third-party.sh)

We plan to keep following these projects, credit the work we adopt and integrate selected additions into the stock FNIRSI interface. For a new feature, that means using the instrument’s existing menus, fonts and touch gestures, and checking that it works with the original channels, Zoom, saved profiles and capture files wherever they interact. One candidate is the community PC connection module. We are tracking its compatibility with the FNIRSI 20250619 base. [PC connection proposal](https://github.com/ValitovTimur/FDPOS_Tedval/issues/5) · [Sources, versions and checksums](docs/resources.md)

## Simulator and hardware checks

In a prepared checkout, open `local/simulator/FDPOS_Tedval.html` in a browser. The simulator builder embeds the development version from [firmware.json](firmware.json). The downloaded archives, build tools, browser and test runtime are under `local/`. For a fresh clone, prepare the inputs and build the simulator first. [Resources](docs/resources.md) · [Build instructions](docs/firmware.md#build) · [Simulator tests](docs/simulator.md)

Simulator tests cover all three operations, disabled and hidden inputs, gestures, scales, cursors, profiles and the **Capture output → Capture browser → GEN** workflow across a restart. For v0.1.11, the tester completed all 29 steps on a physical DPOS350P, including Math-only panning, generator playback and factory rollback. [Hardware checklist for v0.1.11](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)

## Issue tracker

We track feature requests under [`enhancement`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Aenhancement), bench checks and other follow-up work under [`todo`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Atodo), and reported defects under [`bug`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Abug). [Browse all issues](https://github.com/ValitovTimur/FDPOS_Tedval/issues)

### Hardware testing and releases

After pushing the first firmware version commit since a published release, open one [**Release review plan**](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Atodo%20%22Release%20review%20plan%22%20in%3Atitle) issue with the `todo` label. Update the same issue after every subsequent push that changes the firmware version. Keep its title stable and record the last published version, current development version, commit, direct ISO download pinned to that commit and SHA-256 in the body.

The checklist covers every firmware change since the last published release. For each change, link the original issue and describe the action and expected result on the instrument. Add new checks, preserve earlier results with their tested versions and reopen any affected checks for the new build. Keep the hardware checkboxes for the tester. After publication, the next version commit starts a new review plan.

When closing a bug, post the first fixed firmware version, a direct download of the flashable ISO and what was verified. Distinguish simulator results from checks completed on the instrument. Link the cumulative test issue for pending bench work.

The hardware tester records results, ticks the checklist, closes the review issue and requests publication. Publish the exact tested ISO with the recorded SHA-256 after that request.

## Documentation for each release

Each published release includes two illustrated guides. Publish each guide as a separate English PDF and Russian PDF, for four files in total.

| Guide | What it covers |
| --- | --- |
| Owner’s guide: changes from factory firmware | Keep this guide current for every release. Show everything FDPOS_Tedval adds or fixes relative to the original FNIRSI firmware, how to use it and how it works with the instrument’s existing controls. Use screenshots and before-and-after comparisons where they help explain a change. |
| What changed since the previous release | Use the same illustrated format to explain only the additions, changes and fixes since the previous **published** release. Include changes introduced in every intervening development build. |

Between releases, report each completed firmware change in a **Markdown comment on its GitHub issue**. Describe what changed and how to try it, and include screenshots showing the result. Add a before-and-after pair when the difference becomes clearer side by side.

Generate the PDFs during release preparation. Review both language editions of both guides and obtain the maintainer’s approval before creating the GitHub release. Attach all four approved PDFs alongside the tested firmware and factory rollback image.

## Repository layout

| Path | Contents |
| --- | --- |
| [firmware.json](firmware.json) | Factory and modified version identifiers used in System, the ISO and the simulator |
| [testing/](testing/) | Flashable candidate images linked from bug reports and hardware checklists |
| [v0.1.11 release notes](docs/releases/v0.1.11.md) · [v0.1.9 release notes](docs/releases/v0.1.9.md) | Changes, hardware checks, installation and rollback |
| [Math reference](docs/math.md) | Math controls, sample calculation and test signals |
| [Firmware](docs/firmware.md) | Installation, rollback, stock and modified builds, image verification and [changes by version](docs/firmware.md#implementation-history) |
| [Simulator](docs/simulator.md) | Setup, test commands and results |
| [Resources](docs/resources.md) | Upstream projects, download links, archives and project-local tools |
| [src/](src/) · [tools/](tools/) | Firmware modifications and scripts for setup, building and testing |
| [Pctrs/](Pctrs/) · [docs/evidence/](docs/evidence/) | Original design sketches and captures from running firmware images |
| `local/` · `build/` | Local tools and inputs, generated ISOs and test results |

## Project language

Use English for repository documentation, issues, pull requests, commit messages and release notes. Publish user manuals and annotated illustrations in separate English and Russian editions. Keep instrument menu labels as shown on the screen.
