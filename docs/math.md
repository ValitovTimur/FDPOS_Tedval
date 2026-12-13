# Math trace M

M is the third trace on the grid. It shows the sum or difference of simultaneous CH1 and CH2 samples. Use the same gestures, V/div steps, Zoom, Roll, waveform brightness, color temperature, cursors, all 12 automatic measurements and **Capture output** as for the input traces. The brown flag and readouts follow the scope’s own layout, fonts and controls. Probe, coupling and trigger source settings belong to the physical inputs.

[Owner’s guide in English](FDPOS_Tedval_v0.2.7_EN.pdf) · [Russian edition](FDPOS_Tedval_v0.2.7_RU.pdf) · [v0.1.17 hardware report with 38/38 checks and 51 screenshots](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7624689368)

## Startup settings

The switch on the **Function → Math** row enables the calculated trace and its movable marker. The arrow opens a panel with three operation buttons, two trace visibility buttons and **Label Variants**. At startup, the scope loads Math settings from the **Power-on configuration** slot. A factory profile or one saved before v0.1.8 starts with Math off and **CH1 − CH2** selected. Exactly one operation is active. CH1 and CH2 visibility can be toggled independently. Closing the panel or switching Math off retains the selection for the session. Use **Save configuration** to keep it for the next power cycle. [Math panel and channel card](evidence/trace-visibility-controls.png)

## Controls

With a factory profile or one saved before v0.1.8, the main grid shows the enabled input channels. Open **Function** and find **Math** between **Color temperature** and **X-Y mode display**. The switch and the arrow have separate touch targets.

| Action | Result |
| --- | --- |
| Switch Math on | The trace and marker appear, including when either or both inputs are disabled. |
| Switch Math off | M and its marker disappear. The next redraw restores the grid and other signals underneath. |
| Tap the arrow | The Math panel opens to the right of Function, over the waveform. The switch keeps its state. You can select an operation with Math off. |
| Select an operation | One of the three buttons is highlighted. With Math on, the trace and the sign on the marker update immediately. |
| Tap CH1 or CH2 under **Display**, or the eye on its channel card | The trace visibility changes on the main grid and in both Zoom panes. Both controls reflect the same setting. |
| Tap the right-hand CH selector | Control switches between CH1 and CH2. With Math on, **Hold 1 s for Math scale** appears in brown under either input. With Math off, the hint disappears and holding CH cannot select M. [Math on](evidence/math-scale-hint-1s.png) · [Math off](evidence/math-scale-off.png) |
| Hold CH or the hint for one second with Math on | The selector shows a brown **M** with its scale underneath, for example **200mV**. M stays selected when you lift your finger. |
| Tap **+** or **−** with M selected | **+** selects a smaller V/div value and **−** a larger one. Both input scales and the zero level of M stay in place. |
| Tap or hold the right-hand M selector | Control returns to the last selected physical channel. Switching Math off also returns control to that input. |
| Drag the M marker up or down | The zero level and trace move together. The waveform shape, its scale and the CH1/CH2 positions are preserved. |
| Drag **Waveform light** at the top of **Function** | Changes the trace brightness on the main grid and in Zoom. The M flag, V/div text and Measure numbers keep their colors. |

The wide button at the top selects **CH1 + CH2**. The two buttons below show **CH1 − CH2** and **CH2 − CH1** in full. At the left edge of the grid the marker reads **M+** for addition and **M−** for either subtraction. Its design color is brown, `#B97A57`. With **Color temperature** off, the line is also brown. With the setting on, the line color reflects how often M passes through each part of the screen. The marker keeps its brown fill and operation sign in either mode.

The controls use the same typeface, label size, button styling and overlay order as the surrounding Function menu. Open menus cover the traces underneath. [Original waveform](../Pctrs/14-Orig.bmp) · [M+ sketch](../Pctrs/14-Mod+.bmp) · [M− sketch](../Pctrs/14-Mod-.bmp) · [Original menu](../Pctrs/15-Orig.bmp) · [Math on](../Pctrs/15-Mod-On.bmp) · [Math off](../Pctrs/15-Mod-Off.bmp)

## Scale labels

From v0.1.16, open [Function](evidence/label-variants-function.png), tap the [Math arrow](evidence/label-variants-math.png) and open [Label Variants](evidence/label-variants.png). Choose a row by tapping either the clear grid or the waveform preview. Only one row can be blue. The table stays open so you can compare styles. Tap **Label Variants** again to collapse the table, or tap the Math arrow to collapse both panels.

| Style | How the scale appears |
| --- | --- |
| A | Compact brown text next to the standard flag. This is the default. |
| B | Light text on a dark background with a brown outline. |
| [C](evidence/label-variants-C.png) | Black text inside a single extended brown flag. |
| D | Text below the flag. Near the bottom of a pane or a nearby input marker, the value can move above or to the side. |
| E | The scale followed by an explicit `/div`. |

The same choice applies to [M+](evidence/label-variants-sum.png) and [M−](evidence/label-variants-grid.png) on the main grid, [both Zoom panes](evidence/label-variants-zoom.png) and Roll. A change to M’s scale updates the value immediately. Drag the flag or its caption to move M. Where a cursor crosses the extra text, the cursor takes priority. If a hidden input shares the same level, the eye and the value move apart.

You can choose a style while Math is off. Use **System → Configuration settings → Save configuration** to store it in any of the five slots. **Read configuration** and **Power-on configuration** restore that slot’s style. Slots saved before v0.1.16 and damaged style records use A and retain any valid Math settings.

## Source trace visibility

For an FFT view, leave **Channel enable** and **FFT display** on in the CH1 or CH2 card. Tap the eye to hide the time trace. The input continues feeding its spectrum. The burgundy eye and channel flag remain visible above it. [Illustrated example](../README.md#view-the-spectrum-without-the-time-trace)

The **Display → CH1 / CH2** buttons and the eye on each channel card share one visibility setting per input. The factory profile shows both traces. A startup profile can hide either or both. On an enabled input, a blue eye means visible and a burgundy eye means hidden. Disabling an input turns its eye gray. Re-enabling it restores the previous visibility setting. Both visibility controls work with Math off. [Math panel sketch](../Pctrs/16-Mod-Opts.bmp)

From v0.1.15, a small burgundy eye beside the left marker identifies a hidden trace on the grid and in both Zoom panes. It follows the marker when dragged. If two hidden markers come close, the CH2 eye moves to the right of the CH1 eye. Use the channel card or the **Display** tile to change visibility. Showing the trace or disabling the input removes its indicator. [Marker detail](evidence/hidden-trace-marker-detail.png) · [CH1 hidden](evidence/hidden-trace-ch1.png) · [Both hidden in Zoom](evidence/hidden-trace-markers-zoom.png)

Hiding an input affects its Y(t) trace. Its left-hand marker stays accessible, the trigger and measurements continue to receive its samples, and M still uses them. You can display only the sum or difference on the main grid or in Zoom. X-Y mode uses both inputs to draw the combined figure.

### When several markers share a level

Hide both input traces with their eyes and drag CH2 towards CH1. The [two burgundy eyes](evidence/hardware/v0.1.17/43.png) sit side by side when the markers meet. These small eyes indicate state. Tap the eye in the channel card or the corresponding **Display** button to show a trace again.

Now drag M through the same level. Watch the [scale as the flags meet](evidence/hardware/v0.1.17/53.png). The label adapts to the selected style.

- **A, B and E** leave room for one or two eyes before the scale.
- **C** keeps the value inside the extended flag. The eyes move past its tip.
- **D** can move the value above the flag or sideways to clear a marker or the pane boundary.

Each Zoom pane places its own indicators. Compare [markers together](evidence/hardware/v0.1.17/44.png) with [markers apart](evidence/hardware/v0.1.17/45.png). If a cursor lies across the scale text, drag the brown **M+** or **M−** flag itself to move M.

## Selecting a trace to drag

Touch any visible part of a left-hand marker to select that trace for the whole gesture. Its fill, digit, letter and tip all respond. If markers overlap, you can grab an exposed edge of the one underneath. Where they coincide completely, the frontmost one takes the touch. From front to back the order is M, CH2, CH1. Move the top marker to reach the next one. Lifting your finger ends the gesture. The next touch selects against the current frame.

The same rule applies to all three traces on the main grid and in both Zoom panes. A vertical marker drag preserves the time window. Inside the selection box in the upper Zoom overview, the first 6 pixels of travel from the initial touch determine the axis. A tie between horizontal and vertical travel selects horizontal. Drag sideways to pan the enlarged interval, or vertically on a trace to shift that trace. Lift your finger to choose a new direction. Touches on the plot use the distance to the drawn traces. Active stock cursors retain their priority on the plot.

In v0.1.10, dragging the top **H** marker shifts CH1, CH2 and M together even when the scope is displaying the previous acquisition in RUN. In the simulator, changing direction with the finger down and releasing it preserved alignment through the next acquisition. The tester also verified this gesture on the instrument with v0.1.11. [Hardware verification, step D4](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)

Since v0.1.11, when M is the only visible trace, a sideways drag on M or the empty grid pans the current time window on the main grid and in Zoom detail. To move M vertically, start on the trace or its left marker. The gesture keeps its selected axis until release. [Issue #1](https://github.com/ValitovTimur/FDPOS_Tedval/issues/1)

## The sample calculation

For each acquisition time `t`, the firmware converts the two input samples to voltages `u1(t)` and `u2(t)` in a common unit. It uses each input's range, probe factor and conversion relative to electrical zero. A DC component is part of the measured signal. Moving a marker changes its display position. The selected operation runs on the synchronous sample pair before any display rounding, decimation or clipping. Firmware 20250619 holds the two calibrated Q6 buffers at `0x42AC7CF4` and `0x42B29F44`. Matching indices refer to the same instant in the selected acquisition segment. If multiple samples fall in one pixel column, the renderer retains the minimum and maximum of the calculated result. [Sample and coordinate calculations](../src/math_samples.c)

In the table, **Off** means the user disabled the channel on the scope. It contributes exactly 0 V, even if its buffer still contains a previous capture. Disconnecting a probe from the signal while the channel is enabled leaves the channel active.

| CH1 | CH2 | CH1 + CH2 | CH1 − CH2 | CH2 − CH1 |
| --- | --- | --- | --- | --- |
| x | y | x + y | x − y | y − x |
| x | Off | x | x | −x |
| Off | y | y | −y | y |
| Off | Off | 0 | 0 | 0 |

With both inputs off and Math on, the horizontal line lies at M's zero level. All three traces share the timebase. M has its own zero and V/div setting for mapping voltage to screen height. A result beyond the grid clips at the display boundary. Its numerical value and sign are preserved.

## Initial settings and M scale

These settings apply to the Y(t) display, including Zoom.

- A stock or empty profile selects **CH1 − CH2** and places M's zero at the center horizontal line. A startup profile with Math settings, introduced in v0.1.8, restores the operation, position, scale, Math switch and input visibility. Toggling Math off and back on in one session keeps its operation, position and scale.
- On first use, M takes the larger numerical V/div setting of the enabled inputs. With one input enabled, it uses that input's scale. With both off, it uses the current CH1 setting. You can then change M independently with **+** and **−** in a 1–2–5 sequence from 2 mV/div to 2000 V/div. M has no probe of its own, so it covers the full range of the stock channel settings. Additional presses at either limit keep that value. For example, input scales of 200 mV/div and 1 V/div give M an initial scale of 1 V/div. The Math panel shows M's current scale. It also appears under the right-hand selector when M is selected.
- In Zoom, the upper pane shows the acquisition overview and the lower pane shows the selected interval. **HOR** controls the lower pane's time scale. In STOP you can change the interval, operation, position and M scale using the same record. Both M markers share one zero level that carries over when you leave Zoom. X-Y mode temporarily hides M. Returning to Y(t) restores it. [Zoom screen](evidence/zoom-math.png)

## Waveform light

Open [**Function**](evidence/v0.1.18/function-light.png) and move the **Waveform light** slider at the top. With **Color temperature** off, the line gets darker or lighter. At the factory setting of **50%**, it matches the brown M marker. The marker, its scale label and the numbers along the bottom keep the same color at every setting.

Try it on a stopped acquisition. Compare [13%](evidence/v0.1.18/normal-solid-low.png), [50%](evidence/v0.1.18/normal-solid-50.png) and [95%](evidence/v0.1.18/normal-solid-high.png). The M line changes brightness while its Vpp stays at **640 mV** and its RMS at **226 mV**. You can still drag the line itself, including in the shaded part of the Zoom overview.

The slider also works with [Color temperature in Zoom](evidence/v0.1.18/zoom-heat-high.png). During a live **Roll** sweep the instrument uses a fixed brightness setting for all three traces. Press **STOP** to apply the slider to the frozen sweep.

## Math color temperature

**Function → Color temperature** controls CH1, CH2 and M together. On the main grid and in both Zoom panes, the color of M depends on how often the calculated sum or difference passes through each part of the screen. Rare hits use the cool end of the stock palette, frequent hits the warm end. Switching color temperature off restores the brown trace. The operation, zero and scale apply in both modes.

With identical inputs, **CH1 − CH2** concentrates around M's zero level. Switching to **CH1 + CH2** on the same record produces a curve with twice the input voltage. The firmware recalculates the colors for the selected operation. [Color and density calculation](../src/math_heat.c)

## Automatic measurements

Turn on **Function → Math** and open [Measure](evidence/measure-on.png). Select any combination of the following measurements independently for CH1, CH2 and M. The menu shows selected buttons in blue. On the [waveform screen](evidence/measure-grid.png), brown numbers belong to M.

| Buttons | Screen labels | Quantity |
| --- | --- | --- |
| Vmax, Vmin | MAX, MIN | Highest and lowest voltages |
| Vavg, Vrms | AVG, RMS | Mean and root mean square voltage, including DC |
| Vp, Vpp | VP, VPP | Signed peak with the largest absolute value, and maximum minus minimum |
| F, T | F, T | Frequency and period |
| T+, T− | T+, T− | High and low pulse widths |
| Du+, Du− | Dt+, Dt− | High and low duty cycle in percent |

Each tap appends a reading to the bottom row, then to the next row above it after six readings. Removing one closes the gap. Selecting it again puts it last. **Save configuration** stores the complete order in the chosen slot. **Read configuration** and **Power-on configuration** restore it. With Math off, the original CH1/CH2 layout appears and M keeps its places in the saved order. A profile saved before v0.1.17 starts with its own CH1/CH2 readings and no M measurements. Profiles saved in v0.1.17 retain their M measurements and list order in v0.1.18.

M is measured after adding or subtracting paired samples. For example, two identical signals cancel in **CH1 − CH2** and double in **CH1 + CH2**. An input hidden with the eye still contributes. A disabled input contributes zero. Moving M vertically or changing its V/div does not change the measured voltages.

The sample window covers the main timebase, limited to available data. At 1 ms/div, ten divisions span 10 ms. In Zoom, Measure uses the overview timebase even as you narrow the detail window. Timing uses crossings around the middle of the M voltage range with hysteresis. Average and RMS use whole cycles where available. If there is no complete cycle, voltage statistics use the available interval and the timing readings are zero. A frozen display between adjacent samples uses the same linear interpolation as the trace. In Roll the calculation uses the completed part of the sweep.

### When Zoom, both cursors and all 36 readings are on

1. Open [Measure with Math on](evidence/hardware/v0.1.17/62.png) and select all 12 readings for each trace. The [six rows](evidence/hardware/v0.1.17/66.png) fill from the bottom up, six values per row.
2. Enable [Cursor X and Cursor Y](evidence/hardware/v0.1.17/70.png). The left column makes room for HOR, CH1, CH2 and M by reducing the spacing between lines. The voltage digits use the smaller factory font when necessary.
3. Enter [Zoom](evidence/v0.1.18/zoom-cursors.png). The overview takes up the top third of the grid. Readings 1–24 fill four rows below the cursor panels. Readings 25–36 fit to their right in two narrower rows. The order and selection stay unchanged.

Compare the same screen in [v0.1.17](evidence/v0.1.18/zoom-cursors-v0.1.17.png) and [v0.1.18](evidence/v0.1.18/zoom-cursors.png). In the new layout, a six-pixel gap separates the cursor panels from the readings on the right and below. A matching gap separates the bottom row from the grid border. The table also adjusts when you select fewer readings or leave [only Cursor Y](evidence/v0.1.18/zoom-y.png) on. Turning off Cursor Y or leaving Zoom restores the full row width.

**Reading the two sets of numbers.** In the [v0.1.18 frame](evidence/v0.1.18/zoom-cursors.png), H1 and H2 are six horizontal divisions apart. The stock HOR panel uses the overview scale of 5 µs/div even though the lower pane displays 2 µs/div. It reports **D-T = 30 µs** and its reciprocal, **D-F = 33.33 kHz**. The brown Measure cells give **T = 25 µs** and **F = 40 kHz** from the acquired waveform. In the M cursor panel, V1 and V2 are **1.99 V** apart on the M scale. The waveform’s maximum and minimum are +320 and −320 mV, so Measure reports **Vpp = 640 mV**.

### Why a 1 kHz waveform can read 3 kHz

**F** counts cycles detected by level crossings. A sine wave usually crosses the middle of its range once in each direction per period. When added to a square wave, the same sine can cross the threshold several more times as the phase shifts. The counter can then see three short cycles inside one repeating shape. It has no way to identify which spectral component you meant to measure.

Compare [1 kHz on all three traces](evidence/hardware/v0.1.17/66.png) with [M at 2.962 kHz and 337.7 µs](evidence/hardware/v0.1.17/70.png). In both captures the brown pattern repeats once per division at 1 ms/div. In the second, near opposite phase, the extra crossings are visible. The tester saved the result with **Capture output**, replayed it with **GEN → Capture** at **1,000 Hz**, **0.600 Vpp** and zero offset, and fed it into CH1. The original CH1 measurement showed **3.015 kHz** and **331.7 µs**. The whole pattern still repeated every 1 ms. The two counters showed the same limitation on this signal. Another [Zoom capture from that instrument test](evidence/hardware/v0.1.17/71.png) reads 1.333 kHz as the phase drifts.

To measure the repetition rate, freeze the trace and put the two **Cursor X** lines on matching features one complete pattern apart. For a clearer reading, span several repeats and divide their count by the elapsed time. [Experiment, settings and explanation](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7625755585)

## Voltage cursors

Both horizontal **Cursor Y** lines are shared by the traces. The **M** panel displays signed V1 and V2 relative to M's zero at its own V/div. D-V gives the absolute difference, as it does for CH1 and CH2. Moving M's zero changes both readings by the same amount and preserves the distance between them. In Zoom, the firmware projects the cursors into the detail pane while preserving their voltage readings. [Cursor calculation](../src/math_cursor_values.c) · [Zoom readout](evidence/math-cursors-zoom.png)

## Capturing a waveform

**Function → Capture output** stops acquisition and draws a selection frame on the main grid. C1 and C2 delimit the time interval. With Math on, select **M** on the right. A dark brown frame and **T-M** identify the source. Drag either vertical boundary to move it, including where it crosses a trace. [Simulator screen](evidence/capture-output-m.png)

For M, the firmware applies the current operation to synchronous sample pairs from the frozen record using the calibration of each input. The selection includes C1 and ends just before C2. When a column spans multiple samples it stores their mean result. At finer spacing it uses linear interpolation. Hidden inputs still contribute, and disabled inputs contribute zero. M's marker position and V/div affect only the display. Saving requires at least two columns with data.

The **CAP** format stores one 16-bit vertical value per column. For M, the minimum and maximum voltages in the selected interval map to the limits of the code range. A constant signal maps to midpoint code 32768, including when both inputs are off. The generator controls the repetition frequency, peak-to-peak output and DC offset of the saved waveform. [Capture sample calculation](../src/capture_output_data.c)

## Test signals

| Check | Expected result |
| --- | --- |
| Apply +0.8 V DC to CH1 and −0.3 V DC to CH2 in the model. | The sum is +0.5 V, CH1 − CH2 is +1.1 V and CH2 − CH1 is −1.1 V. |
| Apply identical in-phase sine waves to the two channels, select different V/div settings and separate the markers. | On the same acquisition of the ideal inputs, both differences are 0 V and the sum has twice the input amplitude. On the instrument, [v0.1.11 check C1](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8) covers the residual for both subtraction orders. |
| Align the source markers vertically, then separate them. | The result in volts and the position of M stay the same. Dragging M moves only M. |
| Disable CH1, CH2 and then both. Try all three operations. | Sign and level match the table above. Disabling a channel removes any contribution from its previous record. |
| Move CH1 or CH2 vertically while RUN is showing the previous acquisition. | Both measured voltages and M stay in place until the next acquisition. The new record accounts for the changed input position. M's marker moves with its own drag gesture. |
| Switch the operation and move M in STOP. | The scope recalculates the waveform from the same record. |
| Switch Math on and off, open and close all three panels, then use the adjacent menu items. | Closing the panels restores the plot. The arrow works with Math off. X-Y and Spectrum analyzer respond at their new positions. |
| Drive the result above and below the visible range, then bring it back within the grid. | Drawing stays inside the grid. The sign and shape reappear correctly and the stock panel controls stay legible. |

The DC test exposes a reversed subtraction order. The sine test can expose a timing mismatch between samples that a constant voltage would hide.
