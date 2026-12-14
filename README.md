# FDPOS_Tedval for the FNIRSI DPOS350P

[![Open simulator](docs/art/simulator.svg)](https://valitovtimur.github.io/FDPOS_Tedval/simulator/) &nbsp; [![Mirror & Control](docs/art/mirror-control.svg)](https://valitovtimur.github.io/FDPOS_Tedval/) &nbsp; [![Firmware and illustrated guides](docs/art/firmware-guides.svg)](#firmware-and-illustrated-guides)

> **I develop, test and support the scope interface in English only.** The new controls use English by design. I haven't tested them with the factory Russian menus. Both editions of the guide show the English labels.

**Try the simulator without a scope.** It starts with two virtual signals. Choose a published firmware version from the list, then open **Function → Math**. Each version has its own saved settings. [v0.1.18](https://valitovtimur.github.io/FDPOS_Tedval/simulator/?firmware=v0.1.18) · [v0.1.11](https://valitovtimur.github.io/FDPOS_Tedval/simulator/?firmware=v0.1.11) · [v0.1.9](https://valitovtimur.github.io/FDPOS_Tedval/simulator/?firmware=v0.1.9)

**Use your own scope.** With v0.2.7 you can [mirror the LCD and control it with a mouse](#mirror-and-control-over-usb). Open the viewer online or [download the standalone HTML](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_USB_Viewer.html). The v0.1.x releases only support file access over USB.

**Use the sum or difference of CH1 and CH2 like a third waveform on your DPOS350P.** Drag the brown **M** marker, adjust its volts per division, zoom in, measure a pulse or send a captured interval to the waveform generator. **M works inside the factory interface.** It uses the same FNIRSI menus, typefaces, colors and touch gestures as the input traces.

![DPOS350P showing the brown sum at the top, a cyan sine wave in the middle and a yellow square wave below](docs/evidence/hardware/v0.1.17/25.png)

*On the instrument, the yellow square wave and cyan sine wave add up to the brown trace. The **M+ 1V** marker gives the operation and scale. The hint under **CH1** tells you how to adjust M.*

## Firmware and illustrated guides

On the scope, choose **System → Language settings → English**. [Find the setting in the Russian menus](docs/evidence/v0.2.7/language-selection.png).

Upgrading from v0.1.18? Start with the **six-page USB guide** in [English](docs/FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_EN.pdf) or [Russian](docs/FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_RU.pdf). New to FDPOS_Tedval? The **owner’s guide** covers everything added to FNIRSI 20250619, including installation and rollback on page 21.

| Version | Firmware | Illustrated guides |
| --- | --- | --- |
| [**v0.2.7**](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.2.7) · USB mirroring | [Update ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_v0_2_7.iso) · [Factory rollback](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/DPOS350P-FNIRSI-2025619.iso) · [Offline viewer](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_USB_Viewer.html) · [Release notes](docs/releases/v0.2.7.md) | Owner’s guide [EN](docs/FDPOS_Tedval_v0.2.7_EN.pdf) · [RU](docs/FDPOS_Tedval_v0.2.7_RU.pdf)<br>What’s new in v0.2.7 compared with v0.1.18 [EN](docs/FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_EN.pdf) · [RU](docs/FDPOS_Tedval_Whats_New_in_v0.2.7_since_v0.1.18_RU.pdf) |
| [**v0.1.18**](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.18) | [Update ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso) · [Factory rollback](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/DPOS350P-FNIRSI-2025619.iso) · [What’s new](docs/releases/v0.1.18.md) · [Brightness](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13#issuecomment-7629323231) · [Zoom layout](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14#issuecomment-7629326724) | Owner’s guide · All additions since FNIRSI 20250619 [EN](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0.1.18_EN.pdf) · [RU](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0.1.18_RU.pdf)<br>What’s new in v0.1.18 compared with v0.1.11 [EN](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_Whats_New_in_v0.1.18_since_v0.1.11_EN.pdf) · [RU](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_Whats_New_in_v0.1.18_since_v0.1.11_RU.pdf) |
| **v0.1.11** | [Update ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.11/FDPOS_Tedval_v0_1_11.iso) · [Release and rollback image](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.11) · [Hardware checklist](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8) · [SHA-256](docs/firmware.md#build) | Owner’s guide [EN](docs/FDPOS_Tedval_v0.1.11_EN.pdf) · [RU](docs/FDPOS_Tedval_v0.1.11_RU.pdf)<br>Changes since v0.1.9 [EN](docs/FDPOS_Tedval_v0.1.11_changes_EN.pdf) · [RU](docs/FDPOS_Tedval_v0.1.11_changes_RU.pdf) |
| **v0.1.9** | [Update and factory rollback images](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.9) | [English PDF](docs/FDPOS_Tedval_v0.1.9_EN.pdf) · [Russian PDF](docs/FDPOS_Tedval_v0.1.9_RU.pdf) |

[What changed](#what-changed-from-factory-firmware) · [Installation and rollback](#install-on-the-dpos350p) · [Upstream projects and authors](#upstream-credits) · [Report an issue](https://github.com/ValitovTimur/FDPOS_Tedval/issues/new)

<a id="what-changed-in-v019"></a>

## What changed from factory firmware

FDPOS_Tedval builds on FNIRSI **20250619**. The walkthrough below covers the changes through **v0.2.7** and combines captures from the [physical instrument](docs/evidence/hardware/v0.1.17/) and the simulator. The scope calculates M from simultaneous samples of its two inputs. The waveform tools work the same way across all three traces. Probe attenuation, input coupling and trigger source still belong to the physical inputs.

| On the scope | What you can do |
| --- | --- |
| [USB connect](#mirror-and-control-over-usb) | Stream the LCD, operate the instrument from a browser or open the original USB drive. |
| [Function → Math](#choose-a-math-operation) | Add the two input voltages or subtract them in either order. Drag each trace by its marker. |
| [Vertical scale](#adjust-the-scale-of-m) · [Label Variants](#choose-a-scale-label-for-m) | Give M its own V/div. Choose one of five label styles and see the scale next to the marker. |
| [Trace visibility](#show-only-the-traces-you-need) | Hide one or both waveforms without interrupting acquisition. [Recognize hidden inputs even when the markers overlap.](#when-the-markers-meet) |
| [Zoom](#zoom-in-and-navigate) | Retain your timebase, move the selection window and reposition traces. [Pan all three traces together](#horizontal-panning-in-v0110) or [scroll with only M visible](#pan-with-only-math-visible-in-v0111). |
| [Measure](#automatic-measurements-for-m) · [Cursors](#voltage-cursors-and-color-temperature) | Use the same 12 automatic measurements on each channel. [Keep all 36 readings visible alongside both cursor sets in Zoom.](#zoom-with-both-cursors-and-all-36-readings) |
| [Waveform light](#adjust-the-brightness-of-m) · [Color temperature](#voltage-cursors-and-color-temperature) | Adjust all three traces together or use colors to show how often M reaches each level. |
| [Configuration settings](#save-and-load-a-configuration) | Restore Math, trace visibility, label style and measurement order at startup. |
| [Capture output → Browser → GEN](#capture-an-interval-for-the-generator) | Save an interval of M and replay it. Use factory recordings and play short or constant waveforms. |
| [System](#check-the-battery-and-firmware) | Read the battery charge, measured voltage and both firmware versions. |

### Mirror and control over USB

Use the scope from your desk while keeping its own menus and touch gestures. The scope sends a **1022 × 600 RGB565** picture over USB. Your browser decodes it locally and sends touches back to the instrument. This mode mirrors the display. For saved waveforms and files, use **File Sharing**.

![DPOS350P USB mode selector with File Sharing on top and Screen Mirroring and Control below](docs/evidence/v0.2.7/selector.png)

1. On the scope, tap **System → USB connect → Screen Mirroring and Control**. The grid returns. Connect a USB data cable to your PC.
2. In a desktop browser with WebUSB, open [Mirror & Control](https://valitovtimur.github.io/FDPOS_Tedval/) or the [offline HTML](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_USB_Viewer.html). Click **Connect**, select your **DPOS350P Screen Snapshot** and confirm.
3. Use **Get frame** for a still. For mouse control, click **Start stream** and wait for the first frame. Drag a marker, or turn Math on and hold **CH1** or **CH2** between **+** and **−** for one second to select M. The touchscreen has priority.
4. **Fit to window** keeps the LCD proportions. Press **Esc** to restore the native pixel view. To return to files, click **Disconnect** in the browser, then select **System → USB connect → File Sharing** on the scope.

![Mirror and Control in a desktop browser with the live scope screen, toolbar and frame details](docs/evidence/v0.2.7/stream.png)

*Viewer with a simulated USB connection. During a real Normal trigger wait the last picture can stay still. The viewer stays connected and resumes when the LCD changes. A hidden tab stops streaming. Click **Start stream** to resume.*

**Measured on hardware.** With three traces, the v0.2.5 tests averaged 9.9 FPS with Raw and 13.3 FPS with the default lossless transfer. Average frame size fell from 1,226,400 to 136,804 bytes. A second laptop reached about 4 FPS with both viewer editions on v0.2.7. Check **Debug → Stage means** to distinguish time waiting for the scope from USB transfer time.

**USB identification.** This build uses [1209:0001](https://pid.codes/1209/0001/), a shared ID reserved for private testing. Disconnect other devices with that ID before selecting the scope. [Setup and troubleshooting](docs/usb-snapshot.md) · [Hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15)

### Check the battery and firmware

Open **System** and look below **Disk formatting**. The battery icon and percentage give a quick estimate of remaining charge. The voltage beside them is the measured battery voltage. The black text on the right identifies the FNIRSI base and the installed modification.

![The full DPOS350P display with System open. The battery and firmware row is at the bottom of the left menu, directly below Disk formatting.](docs/evidence/v0.2.7/system.png)

*This simulator frame shows v0.2.7. The last row of the open menu shows **91%** and **4.09 V** on the left, with **FNIRSI 20250619** and **FDPOS_Tedval_v0.2.7** on the right.*

![Close-ups of the System footer at 91 percent and 4.09 V, and at 18 percent and 3.66 V](docs/evidence/v0.1.18/system-detail.png)

*The two close-ups use v0.1.18. As the estimated charge drops, the blue fill shrinks. The firmware identifiers stay on the right.*

### Choose a Math operation

1. Open **Function**. The **Math** row sits between **Color temperature** and **X-Y mode display**. Tap its arrow to select **CH1 + CH2**, **CH1 − CH2** or **CH2 − CH1**. You can choose with Math off.
2. Switch **Math** on and tap the grid to close the menu. The result appears with a brown **M+** or **M−** marker. The bottom toolbar redraws cleanly, including the gaps where earlier modified builds left fragments of the menu. [Before and after the redraw fix](docs/evidence/function-footer-comparison.png)
3. Drag the visible part of a left-hand **1**, **2** or **M** marker to move that trace vertically. Once selected, the trace follows your finger until release, even if markers cross. Dragging CH1 or CH2 keeps M at its own vertical position during a frozen acquisition. [Before touching CH1](docs/evidence/guide-drag-before.png) · [While dragging it](docs/evidence/guide-drag-held.png)

![The original Function panel and its Math submenu on the instrument with CH1 plus CH2 selected](docs/evidence/hardware/v0.1.17/55.png)

*The narrow bridge beside the Math arrow shows which row opened the panel. Here both input traces are visible and the wide blue button selects addition.* [Subtraction controls](docs/evidence/math-options.png) · [CH1 − CH2 on the grid](docs/evidence/math-wave-difference.png)

If CH1 is +0.8 V and CH2 is −0.3 V at the same instant, the sum is +0.5 V, CH1 − CH2 is +1.1 V and CH2 − CH1 is −1.1 V.

### Adjust the scale of M

![On the right edge, CH1 sits between the plus and minus buttons. The brown hint appears just below CH1.](docs/evidence/guide-v017-scale-input.png)

*Start with Math on. Find **CH1** or **CH2** halfway down the right edge, between **+** and **−**. Hold the name for one second to reach [M at 1 V/div](docs/evidence/guide-v017-scale-1v.png). Tap **+** once to see [M at 500 mV/div](docs/evidence/guide-v017-scale-500mv.png).*

Holding the [brown hint](docs/evidence/math-scale-hint-1s.png) also selects M. Once **M** appears, use the same **+** and **−** buttons as for the inputs. Tap **+** for a smaller V/div value or **−** for a larger one. Stepping from [500 mV/div](docs/evidence/math-scale-500mV.png) to [200 mV/div](docs/evidence/math-scale-200mV.png) makes M 2.5 times taller and leaves both input scales intact.

Tap or hold **M** to return to the last physical channel. Short taps on **CH** cycle between CH1 and CH2. With Math off, the [original selector](docs/evidence/math-scale-off.png) returns and the hold shortcut is inactive.

### Choose a scale label for M

**New in v0.1.16.** Open **Function**, tap the arrow beside **Math**, then tap **Label Variants** below **Display**. Each row previews one style twice, on a clear grid and with a trace running through it. Tap either preview to apply that style. The blue row and the letter beside the down arrow show the current choice.

![Function, Math and the five scale label styles](docs/evidence/label-variants.png)

The scale beside **M+** or **M−** updates in both Zoom panes. Drag the flag or its value to move M. If an active cursor crosses the value, the cursor takes priority there. Grab the flag to move M instead. **Save configuration** remembers the style in the selected slot, even with Math off. [Style C on the grid](docs/evidence/label-variants-grid.png) · [Both Zoom panes](docs/evidence/label-variants-zoom.png) · [All five styles](docs/math.md#scale-labels)

### Show only the traces you need

Tap the **CH1** or **CH2** tile under **Function → Math → Display**, or tap the **eye** beside **Channel enable** in either channel card. Both controls reflect the same setting, even with Math off. A hidden input still supplies samples to M, the trigger and measurements. To remove an input from the calculation, switch **Channel enable** off. A disabled input contributes 0 V, so disabling both puts M at its zero line.

![Math Display tiles on the left and blue, burgundy and grey eye states beside Channel enable on the right](docs/evidence/trace-visibility-controls.png)

*Blue means visible, burgundy means hidden and grey means the physical input is off. You can hide both input lines to see M alone.* [Both Display tiles off](docs/evidence/guide-v017-difference-menu.png) · [Only CH1 − CH2 on the grid](docs/evidence/guide-v017-difference-only.png)

**New in v0.1.15.** A small burgundy eye beside **1** or **2** means the input is still on and its trace is hidden. To show it again, tap the eye in the channel card or the matching **Display** tile. The tiny eye on the grid follows the marker as you drag it. [CH1 hidden](docs/evidence/hidden-trace-ch1.png) · [Both hidden](docs/evidence/hidden-trace-markers.png) · [Zoom](docs/evidence/hidden-trace-markers-zoom.png)

![Fivefold enlargement of the CH1 and CH2 markers with burgundy eyes](docs/evidence/hidden-trace-marker-detail.png)

### When the markers meet

Hide both input traces and drag their markers next to **M**. Watch the left edge of the grid. The two burgundy eyes move apart horizontally and the scale label makes room for them. The firmware draws these details over the waveform so you can still read them as the trace passes underneath.

![Enlarged left edge of the grid with both burgundy eyes and the 1 V scale beside M as the brown waveform crosses the markers](docs/evidence/guide-v017-overlap.png)

*In this [deliberate overlap test](docs/evidence/hardware/v0.1.17/53.png), the trace crosses both eyes and the **1V** label. M uses one volt per division. Both inputs still feed the sum even though only the brown trace is visible.*

Grab any exposed part of a marker to move just that trace. If the markers coincide completely, the front one moves first, in the order **M**, **2**, **1**. With [style D](docs/evidence/hardware/v0.1.17/60.png), the value can move above the flag or to the side near the bottom edge or a neighboring marker.

### View the spectrum without the time trace

Tap **CH1** on the bottom bar. Leave **Channel enable** on, switch **FFT display** on, then tap the blue eye beside **Channel enable**. Close the card by tapping the grid. The input still feeds the FFT. Its time trace disappears, while the channel marker and burgundy eye stay above the spectrum. Reopen the channel card and tap the eye to bring the trace back. The same steps work for **CH2**, even with Math off.

| Leave the input and FFT on | Hide only the time trace |
| --- | --- |
| ![CH1 card with a blue eye and both switches on](docs/evidence/v0.2.7/fft-settings.png) | ![Hidden CH1 with a burgundy eye and FFT display still on](docs/evidence/v0.2.7/fft-eye.png) |

*These simulator screenshots show the controls. Check the spectrum on the instrument. This uses the existing FFT for CH1 and CH2.* [See the marker after closing the card](docs/evidence/v0.2.7/fft-only.png)

### Zoom in and navigate

Set **HOR** before tapping **Zoom**. At 100 µs/div, the overview keeps 100 µs/div and the detail opens one step finer at 50 µs/div. The upper window selects the time interval drawn below. Exiting Zoom restores the overview timebase. [Both scales on screen](docs/evidence/zoom-timebase-100us.png)

![Animated LCD sequence showing a sideways drag that pans the Zoom window and an upward drag that moves M](docs/evidence/zoom-axis-gesture.png)

*Start sideways inside the overview window to pan the interval. Start vertically on a trace to change its height. Lift your finger before changing direction.* [Gesture animation with Russian captions](docs/evidence/zoom-axis-gesture-ru.png)

### Automatic measurements for M

**New in v0.1.17.** Switch on **Function → Math** and open **Measure**. M gets the same 12 buttons as CH1 and CH2. The buttons retain their original size. The shorter gaps make room for the third section. With Math off, the [original two-channel layout](docs/evidence/measure-off.png) returns.

![CH1, CH2 and M with Vpp and Vrms selected for each channel](docs/evidence/measure-on.png)

To recreate the selection shown above, choose **CH1 − CH2**, open **Measure** and clear the blue buttons. Tap **Vpp** on CH1, CH2 and M, then **Vrms** in the same order. Close the menu. The numbers follow your taps from left to right. Yellow identifies CH1, cyan identifies CH2 and brown identifies M. In this example two in-phase 40 kHz sine waves measure 960 and 320 mV peak-to-peak. Their difference measures 640 mV peak-to-peak and 226 mV RMS.

![The ordered readings on the waveform screen](docs/evidence/measure-grid.png)

A seventh reading starts a row above the first six. Turn a reading off and back on to [move it to the end](docs/evidence/measure-reordered.png). Switching Math off temporarily hides its readings. Switching it back on restores their places. [All 36 readings](docs/evidence/measure-full.png) · [Zoom with both cursors](docs/evidence/v0.1.18/zoom-cursors.png) · [Measurement details](docs/math.md#automatic-measurements)

**Reading frequency on complex waveforms.** If the signal crosses the measurement threshold several times per repeat, **F** may read higher than the repetition rate. This can happen on a physical input as well as M. Place the X cursors on the same feature in two consecutive repeats and read **D-T** to check the period. [1 kHz capture and playback experiment](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7625755585)

### Voltage cursors and Color temperature

Turn on **Math** and **Cursor Y**. Drag V1 and V2 to two features on the trace. M has its own voltage readout, and **D-V** is the distance between those levels. Turning on **Cursor X** adds the HOR panel. All four panels fit on the full grid and in Zoom.

![HOR, CH1, CH2 and M cursor readings in the lower Zoom pane, with M showing plus 241 mV and minus 61.9 mV](docs/evidence/math-cursors-zoom.png)

*In this capture, +241 mV and −61.9 mV are about 303 mV apart. Each trace uses its own zero and V/div.* [Full-grid readouts](docs/evidence/math-cursors.png)

Turn on **Function → Color temperature** to see how often **the calculated result** reaches a level. Frequent values appear warm and rare values appear cool. The marker stays brown. Switching the option off returns the line to brown. This works in the main view, Zoom and Roll. [Frequent and rare levels on M](docs/evidence/math-temperature-density.png)

### Adjust the brightness of M

**New in v0.1.18.** Switch on **Math**. At the top of **Function**, drag **Waveform light** to the left to dim the traces or to the right to brighten them. At 50%, the solid M line matches the brown marker. The marker, scale label and Measure digits keep their colors as you adjust the slider.

![Function open with the Waveform light slider at 50 percent, Color temperature off and Math on](docs/evidence/v0.1.18/function-light.png)

| Waveform light at 13% | Waveform light at 95% |
| --- | --- |
| ![Dimmer traces, with M at 640 mV peak to peak and 226 mV RMS](docs/evidence/v0.1.18/normal-solid-low.png) | ![Brighter traces with the same M measurements](docs/evidence/v0.1.18/normal-solid-high.png) |

*The same stopped record in the simulator, with CH1 − CH2 selected. The brown line gets brighter. Its measured values stay at **640 mV Vpp** and **226 mV RMS**.*

The slider also works in [both Zoom panes](docs/evidence/v0.1.18/zoom-solid-high.png) and with [Color temperature](docs/evidence/v0.1.18/zoom-heat-high.png). During a live **Roll** sweep the instrument uses fixed brightness. Stop the sweep to adjust it. [Examples and verification](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13#issuecomment-7629323231)

### Zoom with both cursors and all 36 readings

With Math on, clear the blue buttons in **Measure**, then select all 12 readings for CH1, CH2 and M in that order. Enable **Cursor X** and **Cursor Y** and tap **Zoom**.

![DPOS350P with the overview on top, the magnified interval below and all four cursor panels beside 36 measurements](docs/evidence/v0.1.18/zoom-cursors.png)

*Both panes show the same record. The overview is at 5 µs/div and the detail at 2 µs/div.*

**Read the left column as cursor spacing.** HOR uses the overview scale. Six divisions between H1 and H2 give **D-T = 30 µs** and **D-F = 33.33 kHz** (1/D-T). The brown Measure row gives the waveform’s own **F = 40 kHz** and **T = 25 µs**. Likewise, **D-V = 1.99 V** is the distance between the Y cursors on the M scale. The waveform spans **640 mV Vpp**.

| v0.1.17 · The first cyan row touches the M panel | v0.1.18 · Equal space below and to the right |
| --- | --- |
| ![The lower corner before the spacing fix](docs/evidence/v0.1.18/zoom-before-detail.png) | ![Six pixels on each side of the cursor panel and above the grid border](docs/evidence/v0.1.18/zoom-detail.png) |

- **Down the left edge**, HOR gives the time readings. CH1, CH2 and M each show V1, V2 and D-V. As space tightens, the cursor panels use shorter rows and compact voltage digits.
- **Across the bottom**, the first 24 readings use the full width. With Zoom and Cursor Y active, readings 25–36 fit to the right of the cursor column. All six columns keep their tap order.
- **New in v0.1.18.** In this layout there are six pixels of space below the cursor panels, six to their right and six above the bottom border. Shorter lists and [Cursor Y alone](docs/evidence/v0.1.18/zoom-y.png) use the actual cursor height. [Before and after](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14#issuecomment-7629326724)

Exit Zoom to return to the full-width rows. M’s automatic measurements use the overview interval, so moving just the Zoom window leaves that measurement interval unchanged.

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

Download the hardware-tested [FDPOS_Tedval_v0_2_7.iso](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.2.7/FDPOS_Tedval_v0_2_7.iso) and [verify its SHA-256](docs/firmware.md#build).

Open **System → USB connect** and select **File Sharing** if the scope offers a choice. Back up the instrument files you want to keep. Copy the ISO to the root of the oscilloscope drive with its original filename. Keep just one ISO in the root. Eject the drive, exit **USB connect**, disconnect the cable and power-cycle the oscilloscope. After the update, [check the System footer](#check-the-battery-and-firmware) for `FNIRSI 20250619` and the version you installed.

To restore factory firmware, follow the same procedure with `DPOS350P-FNIRSI-2025619.iso` from the [v0.2.7 release](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.2.7). [Installation and checksums](docs/firmware.md#installation) · [Factory rollback](docs/firmware.md#rollback)

## Upstream credits

**Marcos Rocha (`dev-marcos`)** reconstructed the FNIRSI **20250619** firmware in `dpos350p-decomp`. We use revision **`14c4cbe`**. Its per-function ARM assembly, linker script, data layout and ISO tools let us rebuild the factory image byte for byte before applying our changes. Its function maps and notes helped us find the original menu, touch, waveform and battery routines. That is how new controls can use the scope’s own drawing and input code. [Pinned decompilation](https://github.com/dev-marcos/dpos350p-decomp/tree/14c4cbec6ed654df7c834a49539a4da9f4434f11) · [Our stock build](tools/build-stock.py)

**S. N. Patsinko (`Serhii74` on EEVblog)** published the community firmware package **`PS_0_11_0_081226-R21`** and the **DPOS350P-JS 0.7.23** browser simulator. Our test setup loads the FDPOS_Tedval image into an adapted copy of that simulator. Its virtual front panel lets us replay touches, inspect the LCD and compare factory and modified behavior on the same inputs. On the instrument, one visible contribution from R21 is the battery percentage in **System**. We use its voltage-to-charge curve with FNIRSI’s calibrated battery voltage reading. [R21 release and simulator download](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/) · [Battery implementation and sources](docs/resources.md#battery-gauge)

**`mkubi`** documented the DPOS350P update-file checksum in **FNIRSI-DPOS350P-Hack** (`e9413b0`). The packer in the decompilation uses that algorithm. mkubi in turn credits **`pecostm32`** with identifying the checksum family on the earlier FNIRSI 1013D/1014D scopes. [DPOS350P checksum notes](https://github.com/mkubi/FNIRSI-DPOS350P-Hack/blob/e9413b070eda216e69188222ca1be75646cf6b11/docs/checksum.md) · [Earlier 1013D/1014D research](https://github.com/pecostm32/FNIRSI-1013D-1014D-Hack)

Two further research references in Rocha’s decompilation are **mkubi’s FNIRSI-DPOS350P-Boot** (`03c30e3`), which documents and implements a custom boot chain, and **vander-mello’s dpos350p-analysis** (`f9949be`), which shares static-analysis scripts and notes on the device. Our update uses the factory boot path. [Boot project](https://github.com/mkubi/FNIRSI-DPOS350P-Boot/tree/03c30e3420d37fdb61abbfd6b0eb2230aa7055ed) · [Firmware analysis](https://github.com/vander-mello/dpos350p-analysis/tree/f9949bebea502cb13982c5e8b99e1cdbf0c344f4) · [Revisions recorded by the decompilation](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/tools/setup/20-third-party.sh)

We plan to keep following these projects, credit the work we adopt and integrate selected additions into the stock FNIRSI interface. For a new feature, that means using the instrument’s existing menus, fonts and touch gestures, and checking that it works with the original channels, Zoom, saved profiles and capture files wherever they interact. One candidate is the community PC connection module. We are tracking its compatibility with the FNIRSI 20250619 base. [PC connection proposal](https://github.com/ValitovTimur/FDPOS_Tedval/issues/5) · [Screen mirroring and control](https://github.com/ValitovTimur/FDPOS_Tedval/issues/12) · [Sources, versions and checksums](docs/resources.md)

## Simulator and hardware checks

In a prepared checkout, open `local/simulator/FDPOS_Tedval.html` in a browser. The simulator builder embeds the development version from [firmware.json](firmware.json). The downloaded archives, build tools, browser and test runtime are under `local/`. For a fresh clone, prepare the inputs and build the simulator first. [Resources](docs/resources.md) · [Build instructions](docs/firmware.md#build) · [Simulator tests](docs/simulator.md)

Simulator tests cover all three operations, disabled and hidden inputs, gestures, scales, cursors, profiles and the **Capture output → Capture browser → GEN** workflow across a restart. For v0.1.11, the tester completed all 29 steps on a physical DPOS350P, including Math-only panning, generator playback and factory rollback. [Hardware checklist for v0.1.11](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)

All [38 checks for v0.1.17](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10) passed on a physical DPOS350P. The [hardware report](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7624689368) groups the 51 screenshots by check, including overlapping markers, the five label styles, and Zoom with every measurement enabled.

The owner then verified both v0.1.18 fixes on the instrument. The [Waveform light report](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13#issuecomment-7629323231) and [Zoom spacing report](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14#issuecomment-7629326724) link the tested ISO and show matching simulator frames. Automated tests checked all 101 slider positions and 288 Zoom layouts.

The [v0.2.7 review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15) closed with all **36 checks** complete across the v0.2.x builds. It covered file access, screen quality, mouse input, physical touch priority, cable removal, reconnecting and waiting for a trigger. The intermittent [Normal / CH2 / 50% report](https://github.com/ValitovTimur/FDPOS_Tedval/issues/21) did not recur in the final checks and remains open.

## Issue tracker

We track feature requests under [`enhancement`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Aenhancement), bench checks and other follow-up work under [`todo`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Atodo), and reported defects under [`bug`](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Abug). [Browse all issues](https://github.com/ValitovTimur/FDPOS_Tedval/issues)

### Firmware version numbers

Firmware uses `FDPOS_Tedval_vMAJOR.MINOR.PATCH`. Introducing a new feature increments MINOR and resets PATCH to zero. Subsequent builds that develop or fix that same feature increment PATCH. USB screen mirroring started at v0.2.0, followed by v0.2.1 for Windows driver detection and v0.2.2 for Bulk IN. The criteria for a MAJOR increment are still open.

### Hardware testing and releases

After pushing the first firmware version commit since a published release, open one [**Release review plan**](https://github.com/ValitovTimur/FDPOS_Tedval/issues?q=is%3Aissue%20is%3Aopen%20label%3Atodo%20%22Release%20review%20plan%22%20in%3Atitle) issue with the `todo` label. Update the same issue after every subsequent push that changes the firmware version. Keep its title stable and record the last published version, current development version, commit, direct ISO download pinned to that commit and SHA-256 in the body.

The checklist covers every firmware change since the last published release. For each change, link the original issue and describe the action and expected result on the instrument. Add new checks, preserve earlier results with their tested versions and reopen any affected checks for the new build. Keep the hardware checkboxes for the tester. After publication, the next version commit starts a new review plan.

When closing a bug, post the first fixed firmware version, a direct download of the flashable ISO and what was verified. Distinguish simulator results from checks completed on the instrument. Link the cumulative test issue for pending bench work.

The hardware tester records results, ticks the checklist, closes the review issue and requests publication. Publish the exact tested ISO with the recorded SHA-256 after that request.

## Documentation for each release

Each published release includes two illustrated guides. Publish each guide as a separate English PDF and Russian PDF, for four files in total.

| Guide | What it covers |
| --- | --- |
| Owner’s guide compared with factory firmware | Keep this guide current for every release. Show everything FDPOS_Tedval adds or fixes relative to the original FNIRSI firmware, how to use it and how it works with the instrument’s existing controls. Use screenshots and before-and-after comparisons where they help explain a change. |
| What’s new in the current version compared with the previous release | Use the same illustrated format to explain only the additions, changes and fixes since the previous **published** release. Include changes introduced in every intervening development build. |

Between releases, report each completed firmware change in a **Markdown comment on its GitHub issue**. Describe what changed and how to try it, and include screenshots showing the result. Add a before-and-after pair when the difference becomes clearer side by side.

Generate the PDFs during release preparation. Name the comparison on the cover, in the PDF title and in the filename using both release numbers. For example, **What’s new in v0.2.7 compared with v0.1.18**. Keep the owner’s guide focused on additions to the original instrument. Keep investigations that confirm factory behavior in the relevant issue.

### First-time reader review

1. Give a fresh reviewer only the rendered English and Russian editions. Use a new agent with no project history, source code, issue notes or descriptions of the intended changes. Assume familiarity with a stock DPOS350P.
2. Ask the reviewer to explain the new controls and walk through representative tasks using the PDFs alone. Have them point to the page and the visible control for each action. Ask where they had to guess, which screenshots need context and whether the two languages agree.
3. Group related actions together. Show an unfamiliar control on the complete instrument screen before enlarging it. Correct unclear steps and review the revised pages in both languages.
4. Obtain the maintainer’s approval before creating the GitHub release. Attach all four approved PDFs alongside the tested firmware, factory rollback image and standalone USB viewer.

## Repository layout

| Path | Contents |
| --- | --- |
| [firmware.json](firmware.json) | Factory and modified version identifiers used in System, the ISO and the simulator |
| [testing/](testing/) | Flashable candidate images linked from bug reports and hardware checklists |
| [v0.2.7 release notes](docs/releases/v0.2.7.md) · [v0.1.18 release notes](docs/releases/v0.1.18.md) · [v0.1.11 release notes](docs/releases/v0.1.11.md) · [v0.1.9 release notes](docs/releases/v0.1.9.md) | Changes, hardware checks, installation and rollback |
| [Math reference](docs/math.md) | Math controls, sample calculation and test signals |
| [Firmware](docs/firmware.md) | Installation, rollback, stock and modified builds, image verification and [changes by version](docs/firmware.md#implementation-history) |
| [Mirror & Control](docs/usb-snapshot.md) · [web/](web/) | Online and offline viewers, USB modes, hardware results and troubleshooting |
| [Simulator](docs/simulator.md) | Setup, test commands and results |
| [Resources](docs/resources.md) | Upstream projects, download links, archives and project-local tools |
| [src/](src/) · [tools/](tools/) | Firmware modifications and scripts for setup, building and testing |
| [Pctrs/](Pctrs/) · [docs/evidence/](docs/evidence/) | Original design sketches and captures from running firmware images |
| `local/` · `build/` | Local tools and inputs, generated ISOs and test results |

## Project language

I use English on test equipment to keep measurement terms and control names consistent across instruments. Include the English-only interface notice on the cover of each guide in both languages.

Use English for repository documentation, issues, pull requests, commit messages and release notes. Publish user manuals and annotated illustrations in separate English and Russian editions. Keep instrument menu labels as shown on the screen.
