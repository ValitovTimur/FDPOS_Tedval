# FDPOS_Tedval for the FNIRSI DPOS350P

FDPOS_Tedval adds a math trace **M** to FNIRSI firmware **20250619**. It adds or subtracts CH1 and CH2 sample by sample. M has its own vertical position and scale. You can measure it with cursors, inspect it in Zoom and replay a captured interval through the built-in generator.

The illustrated guides start with a checklist of changes from the factory firmware. Each entry leads to a walkthrough on the actual scope interface, from reading the battery voltage in **System** to moving traces, saving a setup and replaying a waveform.

| Version | Firmware | Illustrated field guide |
| --- | --- | --- |
| **v0.1.9** · published release | [Update and factory rollback images](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.9) | [English](docs/FDPOS_Tedval_v0.1.9_EN.pdf) · [Russian](docs/FDPOS_Tedval_v0.1.9_RU.pdf) |
| **v0.1.10** · development build | [Build instructions and SHA-256](docs/firmware.md#build) | [English](docs/FDPOS_Tedval_v0.1.10_EN.pdf) · [Russian](docs/FDPOS_Tedval_v0.1.10_RU.pdf) |

![DPOS350P simulator showing CH1, CH2 and the brown difference trace](docs/evidence/math-wave-difference.png)

In v0.1.10, dragging the top **H** marker shifts M together with the inputs while your finger is on the screen. The change has been verified against v0.1.9 in the simulator. The image for the on-device check is `build/math/flash/FDPOS_Tedval_v0_1_10.iso`.

## Install on the DPOS350P

Download `FDPOS_Tedval_v0_1_9.iso` from the release assets. Open **System → USB connect** and back up the instrument files you want to keep. Copy the ISO to the root of the oscilloscope drive with its original filename. Keep just one ISO in the root. Eject the drive, exit **USB connect**, disconnect the cable and power-cycle the oscilloscope. After the update, the bottom of **System** reads `FNIRSI 20250619 / FDPOS_Tedval_v0.1.9`.

To restore factory firmware, follow the same procedure with `DPOS350P-FNIRSI-2025619.iso` from the same release. [Installation and checksums](docs/firmware.md#installation) · [Factory rollback](docs/firmware.md#rollback)

## Display a sum or difference

1. Open **Function** and tap the arrow on the **Math** row. Choose **CH1 + CH2**, **CH1 − CH2** or **CH2 − CH1**. You can select the operation while Math is off.
2. Switch **Math** on and close the menu. Drag the brown **M+** or **M−** marker on the left to move M vertically. With **Color temperature** off, the trace is also brown. [Math controls](docs/math.md#controls)
3. Hold the **CH** selector on the right for one second until it reads **M**. Tap **+** for a smaller V/div value to enlarge M, or **−** for a larger V/div value. Tap **M** to return to the previous input. Short taps on **CH** cycle between CH1 and CH2. [M at 200 mV/div](docs/evidence/math-scale-200mV.png)

For example, if CH1 is +0.8 V and CH2 is −0.3 V at the same instant, the sum is +0.5 V, CH1 − CH2 is +1.1 V and CH2 − CH1 is −1.1 V. Switching off **Channel enable** makes that input contribute 0 V. Hiding an input trace leaves its samples available to M.

## Display and touch controls

| Control | What it does |
| --- | --- |
| Trace visibility | Use **Display → CH1/CH2** in the Math submenu or tap the eye in the channel settings. Blue means visible, dark red means hidden and grey means the input is disabled. Both controls reflect the same setting. [Channel controls](docs/evidence/trace-visibility-controls.png) |
| Vertical dragging | Grab the visible part of a left-hand CH1, CH2 or M marker. The selected trace stays under your finger until release. Moving CH1 or CH2 on a frozen acquisition leaves M at its own vertical position. [How trace selection works](docs/math.md#selecting-a-trace-to-drag) |
| Zoom | The upper pane keeps the selected **HOR** timebase. The lower pane opens one step closer, for example 50 µs/div with a 100 µs/div overview. Start dragging sideways in the overview window to pan in time, or vertically on a trace to move it. The initial direction holds until release. Exiting Zoom restores the overview timebase. [Gesture animation](docs/evidence/zoom-axis-gesture.png) |
| Cursor Y | With Math on, the **M** panel shows the two cursor readings and **D-V**, their voltage difference. All four panels fit when X and Y cursors are on. Zoom shows the readings in the lower pane. [Full screen](docs/evidence/math-cursors.png) · [Zoom](docs/evidence/math-cursors-zoom.png) |
| Color temperature | M uses the density of its own calculated samples to color the trace. Its marker stays brown. [Frequent and rare levels](docs/evidence/math-temperature-density.png) |
| Function and System | Closing Function restores the gaps between the bottom controls. The System footer shows the battery icon, estimated charge and voltage on the left, and the factory and modified firmware versions on the right. [Menu redraw](docs/evidence/function-footer-comparison.png) · [System footer](docs/evidence/system-versions.png) |

## Save and load a configuration

1. Set the inputs, timebase and Math controls. Open **System → Configuration settings → Save configuration** and choose one of the five slots, for example **Configuration 2**.
2. Select the same slot in **Power-on configuration**. The instrument applies it immediately and loads it at startup.
3. After further changes, save to the slot again. Use **Read configuration** to recall another slot once.

The profile stores the native settings along with Math on/off, the operation, M's zero position and V/div, and both trace visibility settings. Older profiles retain their native settings and load with Math off and both input traces set to visible. [Startup slot](docs/evidence/config-power-on.png) · [After a restart](docs/evidence/config-after-restart.png)

## Capture an interval for the generator

1. Turn on **Function → Math** and select an operation. Open **Function → Capture output** to freeze the acquisition.
2. Select **CH1**, **CH2** or **M** on the right. M is available when Math is on. Drag **C1** and **C2** to select the interval. The brown frame for M reads **T-M**. [Selecting an interval](docs/evidence/capture-output-m.png)
3. Tap the pink disk icon. Open **Browser → Capture browser** and tap the recording. A blue **SET** mark identifies the selected thumbnail. Tap **Return**. [Saved waveforms](docs/evidence/capture-output-browser.png)
4. Open **GEN** on the bottom bar, tap the current waveform (for example **Square**) and select **Capture**. The generator repeats the selected interval as one period. Set its frequency, amplitude and offset in GEN. [Generator settings](docs/evidence/capture-output-generator.png) · [Loopback to virtual CH1](docs/evidence/capture-output-loopback.png)

## Simulator and hardware checks

In a prepared checkout, open `local/simulator/FDPOS_Tedval.html` in a browser. It includes the v0.1.10 ISO. The downloaded archives, build tools, browser and test runtime are under `local/`. For a fresh clone, prepare the inputs and build the simulator first. [Resources](docs/resources.md) · [Build instructions](docs/firmware.md#build) · [Simulator tests](docs/simulator.md)

Simulator tests cover all three operations, disabled and hidden inputs, gestures, scales, cursors, profiles and the **Capture output → Capture browser → GEN** workflow across a restart. On-device checks of Math accuracy, update speed and the generator's analog output remain open. [Hardware checks and backlog](TODO.md)

## Repository layout

| Path | Contents |
| --- | --- |
| [firmware.json](firmware.json) | Factory and modified version identifiers used in System, the ISO and the simulator |
| [Release notes](docs/releases/v0.1.9.md) | Published changes, installation and rollback images |
| [Math reference](docs/math.md) | Math controls, sample calculation and test signals |
| [Firmware](docs/firmware.md) | Installation, rollback, stock and modified builds, and image verification |
| [Simulator](docs/simulator.md) | Setup, test commands and results |
| [Resources](docs/resources.md) | Upstream projects, download links, archives and project-local tools |
| [src/](src/) · [tools/](tools/) | Firmware modifications and scripts for setup, building and testing |
| [Pctrs/](Pctrs/) · [docs/evidence/](docs/evidence/) | Original design sketches and captures from running firmware images |
| `local/` · `build/` | Local tools and inputs, generated ISOs and test results |

## Project language

Use English for repository documentation, issues, pull requests, commit messages and release notes. Publish user manuals and annotated illustrations in separate English and Russian editions. Keep instrument menu labels as shown on the screen.
