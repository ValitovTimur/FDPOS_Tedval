# Oscilloscope simulator

Open the [online simulator](https://valitovtimur.github.io/FDPOS_Tedval/simulator/) to try published releases with two virtual signals. Choose a version from the list to switch firmware. Each version has independent saved settings. To operate a physical instrument instead, use [Mirror & Control](https://valitovtimur.github.io/FDPOS_Tedval/). [Connection instructions](usb-snapshot.md)

The interface language setting is inside the simulated scope. Select **System → Language settings → English** on the simulated LCD. [Instrument language](firmware.md#installation)

For development, the local simulator boots the built ISO and models the ADC samples, 1022 × 600 LCD and generator. Automated tests also exercise USB snapshots, continuous transfers, pointer input and trigger waits. Run the commands below from the project root. [English guide](FDPOS_Tedval_v0.2.7_EN.pdf) · [Russian guide](FDPOS_Tedval_v0.2.7_RU.pdf)

Open `local/simulator/FDPOS_Tedval.html` in a browser. The prepared file starts with **FDPOS_Tedval_v0.2.7.iso**, CRC32 **3D3E71BE**. To compare it with the original firmware, load the stock ISO through **Open ISO…**. In a fresh clone, prepare the inputs and build the HTML first. [Sources](resources.md) · [Build instructions](firmware.md#build)

The [USB comparison](usb-snapshot.md#how-many-bytes-does-the-scope-send) replays 51 saved instrument screens through the built encoder and the browser decoder and checks the raw and compressed paths byte for byte.

## Capture screenshots of stock and modified firmware

```powershell
$node = '.\local\tools\simulator\node\node.exe'
& $node tools/capture-function.cjs build/stock/DPOS350P.iso build/checks/rebuilt-function.png
& $node tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/math-function.png --check-math
```

The first Node command captures the stock menu. The second saves the initial Math OFF frame, then checks the separate touch targets. The script exits with an error if the toggle color, panel contents or open layers differ from the expected result.

For a custom sequence, supply touch coordinates in LCD pixels. The example opens the submenu with Math off, then selects CH2 − CH1. The script saves a PNG for each step alongside the first frame.

```powershell
& $node tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/sequence.png 505,260 860,294
```

## Dragging H between acquisitions

The simulator refreshes the display separately from ADC acquisition, so you can drag H and see previously recorded signals move under your finger. The older R21 model could replace the acquisition during drawing, masking the M trace's lag in firmware v0.1.9.

```powershell
& $node tools/test-h-pan.cjs
& $node tools/check-math-samples.cjs
```

In RUN and STOP, the first test moves H to +36, −24 and +52 pixels from its starting point and compares the traces drawn on the LCD. It checks that the original samples and their time reference are retained until release. On the same model in RUN, M stayed still in v0.1.9 while all three traces followed H in v0.1.10. The second test executes the stock ARM handlers and compares M with CH1 and CH2 in both M color modes before and after the next acquisition. The v0.1.11 tester also completed the H and Math-only panning checks on the physical instrument. [Hardware panning checks, steps D4–D6](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8)

The LCD test also hides both input traces through the Math panel and drags sideways on M and on empty space in RUN and STOP. It checks the full grid, Zoom detail and the overview lens during the gesture and after release. For the native touch handler, run `tools/check-trace-visibility.cjs` with the project Node runtime. It also checks vertical M drags, stock taps and X-cursor priority. [Issue #1](https://github.com/ValitovTimur/FDPOS_Tedval/issues/1)

## Verify the waveform

```powershell
.\local\tools\python-3.13.5\python.exe -B tools/build-simulator.py
.\local\tools\simulator\node\node.exe tools/test-math-wave.cjs
```

The first script verifies the SHA-256 of the original R21 simulator and builds the working HTML from that file and the compiled ISO. For this ISO, the virtual ADC gives the CH1/CH2 plots and both sample buffers a common trigger time and records the acquisition settings in RUN. The simulated ARM processor computes M, draws its marker and handles touch. The second script checks the brown LCD pixels against the expected voltages, verifies the sign in the marker and saves two complete frames to `build/checks/`.

After building the ISO, run the low-level checks with the same project-local Node.js.

```powershell
.\local\tools\simulator\node\node.exe tools/check-math-samples.cjs
.\local\tools\simulator\node\node.exe tools/check-fonts.cjs
```

The first check feeds pairs of Q6 words directly into the virtual CPU's sample buffers and verifies the coordinates calculated by the ARM code. Cases include a narrow pulse between pixel columns, horizontal panning of a frozen acquisition, the timebase limits of 5 ns/div and 50 s/div, and V/div label formatting. The second check compares the fonts. LCD tests cover 40 and 80 kHz signals, different input scales and zero positions, all three operations across the four combinations of enabled channels, dragging M and STOP. [Difference waveform](evidence/math-wave-difference.png) · [Sum waveform](evidence/math-wave-sum.png)

## Select M and adjust its scale

After rebuilding the simulator, reopen the HTML or refresh the tab. Enable Math and hold the CH selector or its **Hold 1 s for Math scale** hint on the right until it shows M. Adjust the scale with **+** and **−**. Tapping or holding M returns control to the input selected before the long press.

The upstream emulator reports mouse movement and release. The project's touch model also reports elapsed hold time on a stationary CH button, matching the instrument's touch polling.

```powershell
.\local\tools\simulator\node\node.exe tools/test-math-scale.cjs
```

The LCD test checks both lines under CH1 and CH2 against the M trace color. It verifies the three-pixel stroke on **1** and two empty columns before **s**. A hold on the lower line selects M. With Math off, holding the same location in Zoom only switches between physical inputs on release. The test also checks that the numeric M scale replaces the hint cleanly. [Math on](evidence/math-scale-hint-1s.png) · [Math off](evidence/math-scale-off.png)

On a frozen record in STOP, one tap on **+** changed the scale from 500 to 200 mV/div. The M trace grew by a factor of 2.5 in pixels about its zero. The test compares CH1 and CH2 pixel coordinates before and after the scale change and exercises all 19 steps in both directions. [500 mV/div](evidence/math-scale-500mV.png) · [200 mV/div](evidence/math-scale-200mV.png)

## Math scale labels and menu joins

```powershell
$node = '.\local\tools\simulator\node\node.exe'
& $node tools/test-label-variants.cjs build/checks/label-variants
& $node tools/check-label-markers.cjs
```

The first test operates the actual firmware controls and captures [Function](evidence/label-variants-function.png), [Math](evidence/label-variants-math.png) and [Label Variants](evidence/label-variants.png). It checks both halves of each row, gap taps, menu restoration, Math off, scale changes in Zoom, dragging the caption, an overlapping CH1 marker and a cursor crossing the extended flag.

The second test compares all five label styles at all 19 scales and all three operations with the approved pixel masks. It checks clipping, the alternate position of D, hidden inputs and partial Roll repaints. The waveform test samples 41 columns away from the caption to distinguish signal pixels from scale text.

## Dragging a trace

```powershell
.\local\tools\simulator\node\node.exe tools/test-trace-picking.cjs
.\local\tools\simulator\node\node.exe tools/check-trace-tags.cjs
```

The first script touches pixels on the rendered screen and checks all three trace zeros during the drag and after release. For example, on build `1F25732D`, a touch at (19, 299) on the visible cyan tip of CH2 moved M when the two markers slightly overlapped. In a separate STOP test, three of six successive touches on the CH1/CH2 lines picked the other input. The second command compares tag rendering with the stock ARM code. Across 80 combinations of mode, position and enabled channels, the bitmap, selected font and pen color matched. The test includes coincident zero positions and tags outside the grid.

The R21 drawing shortcut bypasses the stock buffers used to measure the distance to CH1 and CH2. The project simulator gives the firmware distances to the actual trace pixels in each column. The firmware selects the target and handles the rest of the gesture. [Model](../tools/simulator-zoom.js) · [Gesture test](../tools/test-trace-picking.cjs)

The gesture test also delays the next virtual ADC acquisition while dragging CH1 and CH2 in RUN. The firmware handles the touches. With two DC inputs, the test compares checksums for both channel records and the brown M pixels in 19 LCD columns. In v0.1.0, dragging CH1 moved M from row 349 to row 393 in the first test column. In v0.1.1, M retained its coordinates during both drag steps and after acquisition resumed. [LCD test](../tools/test-trace-picking.cjs) · [ARM test of acquisition paths](../tools/check-math-samples.cjs)

## Capture and generator playback

Open `local/simulator/FDPOS_Tedval.html`. The simulator has a 64 MiB virtual SD card. On first use, the firmware creates the filesystem. The browser stores written sectors in IndexedDB and restores them on reload in the same profile. If browser storage is blocked, the card works for the current session. Open `FDPOS_Tedval.html?sd=0` to test operation without a card. The simulator card is separate from the instrument's drive. [Block device model](../tools/simulator-sd.js)

To repeat the test, run the following commands from the project root.

```powershell
$node = ".\local\tools\simulator\node\node.exe"
& $node tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/capture-controls.png --check-capture-controls
& $node tools/check-capture-output.cjs
& $node tools/test-capture-output.cjs
```

The first command compares the stock two-input panel with the modified panel while Math is off. The second executes ARM code and checks the captured values, thumbnail and generator tables. The third uses touchscreen input to save three waveforms, reload the page and select each record in Capture browser. It then verifies the words loaded into the generator and routes its output to virtual CH1. LCD screenshots and the `roundtrip.json` report are in `build/checks/capture-output/`. [Browser with three records](evidence/capture-output-browser.png) · [M playback](evidence/capture-output-generator.png)

In the v0.1.9 verification run, all 317 points in each of the three waveforms matched after reloading from the card. For M, the generator produced 1250 DAC codes with a correlation of 0.9993 against the normalized capture. Stock FNIRSI 20250619 created a fourth record on the same card. The v0.1.9 firmware then opened and played it. [Generator output on virtual CH1](evidence/capture-output-loopback.png)

## Save configuration

```powershell
& $node tools/check-save-config.cjs
& $node tools/test-save-config.cjs build/checks/save-config
```

The first command executes the ARM save and read routines from the stock and modified images. It checks the format and independence of the five slots, loading older profiles, a damaged extension, an SPI error and factory reset. For the cold-start test a fresh CPU receives only the flash contents.

The ARM checks also verify that v0.1.15 can read a new profile and that invalid or absent style records fall back to A without losing valid Math fields.

The second command taps **Save configuration**, **Read configuration** and **Power-on configuration** on screen. It writes and reads back profiles with styles C and E, selects **Configuration 2** for power-on and checks the Math and stock channel settings after **Reset** and after reopening the page. The startup profile selects CH2 − CH1, hides the yellow CH1 trace and offsets M zero. [Selected startup slot](evidence/config-power-on.png) · [Screen after restart](evidence/config-after-restart.png)

The standalone HTML keeps five virtual SPI flash sectors and the startup slot sector in the browser's local storage. Use the same HTML in the same browser profile to load them again. The oscilloscope stores these records in its onboard SPI flash.

## Input trace visibility

```powershell
& $node tools/test-trace-visibility.cjs build/checks/visibility
& $node tools/check-trace-visibility.cjs
& $node tools/check-math-sweep.cjs
```

The first command operates the **Display** tiles in Math and the eye icons on the channel cards. On a stopped acquisition, it compares M pixels and input samples across all four visibility combinations on both the main grid and in Zoom. In RUN it changes the signal on hidden CH2 and verifies that the displayed M trace responds. [Submenu and the three eye states](evidence/trace-visibility-controls.png) · [All traces](evidence/trace-visibility-all.png) · [M only](evidence/hidden-trace-markers.png) · [M only in Zoom](evidence/hidden-trace-markers-zoom.png)

The LCD test also compares every burgundy pixel beside the markers against a 15 × 9 eye. It checks both channels with Math off, physical input disable and re-enable, both Zoom panes and two hidden markers dragged together and apart. [CH1 hidden](evidence/hidden-trace-ch1.png) · [Markers at 5×](evidence/hidden-trace-marker-detail.png) · [Adjacent eyes](evidence/hidden-trace-markers-near.png)

The second command runs the stock ARM handlers and compares the rendered pixels against the stock image with both palettes and in Zoom, Roll and X-Y. The third checks all three M operations with inputs physically disabled and with traces hidden. It also checks one- and two-column Roll updates with Math on and off, including a sweep through the pupil. [Drawing test](../tools/check-trace-visibility.cjs) · [Calculation test](../tools/check-math-sweep.cjs)

## Battery and version readouts in System

```powershell
.\local\tools\simulator\node\node.exe tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/system-versions.png --check-system
```

The test opens System on both images and compares pixels in the stock menu area. With the panel still open, it changes the averaged ADC code and checks the readouts and icon fill. Code 41 gives 4086 mV and the display reads `91% 4.09 V`. Code 28 gives 3658 mV and `18% 3.66 V`. The ISO computes both readings. In the model, `panel.setBatteryAdc(code)` supplies the input to the stock calibration routine. [System menu](evidence/system-versions.png) · [Low charge](evidence/system-battery-low.png) · [Readout detail](evidence/system-battery-detail.png)

A separate test runs ARM code from both images. It checks all 2003 values from 2499 to 4501 mV, including stock gauge thresholds, and passes two sets of three samples through the ADC register and the stock averaging service.

```powershell
.\local\tools\simulator\node\node.exe tools/check-system-battery.cjs
```

## Two-pane Zoom

Tap **Zoom** on the top bar. The top third of the screen shows the overview and selected interval boundaries, and the lower two-thirds show the selected interval. Tap **HOR** to change the detail pane's time/div. Drag its green **H** marker horizontally to move the interval. CH1, CH2 and M zero markers are available in both panes. Tap **Zoom** again to return to the main grid.

```powershell
.\local\tools\simulator\node\node.exe tools/test-zoom.cjs build/checks
```

The script loads the stock and modified ISOs in turn on the same instrument model. It applies 40 and 80 kHz sine waves and compares LCD coordinates in each pane with positions calculated from input amplitude, frequency and phase. Checks cover an overview at 20 µs/div, detail at 10 and 5 µs/div, panning in STOP with recorded samples retained, V/div and operation changes, disabling Math and the physical inputs, dragging markers and returning to the main grid. [Stock ISO](evidence/zoom-stock.png) · [Firmware with M](evidence/zoom-math.png)

The original R21 model accelerates CH1/CH2 drawing using one timebase and the full screen height. The project model uses two panes for both supported ISOs. The stock ARM renderer was run on a frozen CH1 signal for comparison. The overview was 20 µs/div. The detail pane was first measured at 10 µs/div centered on pixel 475, then at 5 µs/div centered on pixel 531. In all 44 comparisons, the CH1 pixel range in the selected column intersected the stock ARM trace. Line thickness and brightness can differ in the accelerated model. [CH1/CH2 model](../tools/simulator-zoom.js) · [LCD test](../tools/test-zoom.cjs)

### Dragging inside the Zoom selection box

At 100 and 50 µs/div, the simulated finger moved 96 pixels right and 53 down. The selection box shifted from columns 238–712 to 334–808, and all three tags stayed at the same height. After release, the next gesture started on M and moved upward. Its tag rose 24 pixels and the subsequent rightward movement left the box in place. [Gesture animation in English](evidence/zoom-axis-gesture.png) · [Gesture animation in Russian](evidence/zoom-axis-gesture-ru.png)

To reproduce this from the project root, run the first command to save raw LCD frames and touch coordinates to `build/checks/zoom-gesture/`. The second adds a touch pointer and writes two animations with English and Russian captions below the screen. With no arguments the gesture test runs without recording frames.

```powershell
& $node tools/test-zoom-gesture.cjs local/simulator/FDPOS_Tedval.html build/math/math.map build/checks/zoom-gesture
& $node tools/render-zoom-gesture.cjs
```

### Retaining HOR when entering and leaving Zoom

With the main HOR set to 100 µs/div, Zoom shows 100 and 50 µs/div and the box covers half the overview. Moving H shifts the box while both scale labels retain their values. On exit, HOR is still 100 µs/div. [Simulator screenshot](evidence/zoom-timebase-100us.png)

The R21 model previously replaced the acquisition dispatcher. A new record could retain the initial 20 µs/div index even in RUN. The project model now supplies samples, and the loaded ISO's ARM code saves the timebase, offset and input settings when acquisition completes. In STOP the record keeps the parameters of the last acquisition. On the stock ISO, changing HOR after STOP and tapping Zoom can restore that old timebase. The modified firmware also corrects this case. [Acquisition model setup](../tools/build-simulator.py)

The first test checks the labels and box width in the LCD pixels. The second invokes the ARM button handler on prepared captures with both stock and modified firmware.

```powershell
.\local\tools\simulator\node\node.exe tools/test-zoom-timebase.cjs
.\local\tools\simulator\node\node.exe tools/check-math-samples.cjs
```

### Compatibility with other tools

| Tool | Observed behavior |
| --- | --- |
| Cursor X, Cursor Y, Measure, Browser and Function | In STOP, the cursors were enabled separately and together. After turning off the cursors and closing each of the three menus, the plot pixels returned to their original state. A separate test below checks M readings on the main grid and in Zoom. |
| X-Y and slow sweep | Stock behavior exits Zoom for X-Y, a slow sweep in RUN and the shortest timebase. Returning from X-Y restores the main waveform. Zoom can then be selected again. |
| Color temperature | Enabling it in Function gives M the stock temperature palette. M uses its own hit density in each pane. Its markers stay brown. |
| PNG and Screenshot | Save PNG captured the Zoom screen. Every decoded PNG pixel matched the LCD, including M. Without a card, stock Screenshot on the original R21 model hit the instruction limit while building the thumbnail. With a higher limit, the stock ISO requested a card. |

## Waveform light

```powershell
$node = '.\local\tools\simulator\node\node.exe'
& $node tools/test-waveform-light.cjs build/checks/waveform-light
& $node tools/check-trace-visibility.cjs
& $node tools/check-math-sweep.cjs
```

The [LCD test](../tools/test-waveform-light.cjs) uses the actual **Function** slider on one stopped 40 kHz acquisition. It records [13%](evidence/v0.1.18/normal-solid-low.png), [50%](evidence/v0.1.18/normal-solid-50.png) and [95%](evidence/v0.1.18/normal-solid-high.png) in both color modes on the main grid and in Zoom. It compares the M trace, marker, Measure digits, input buffers, scale and measurement values. A drag on the bright solid trace must select M on the main grid and in the shaded part of the overview.

The simulator’s accelerated CH1 and CH2 display uses a square-root approximation and omits the traces at 0%. The real firmware can still paint signal hits at 0%. The [native comparison](../tools/check-trace-visibility.cjs) executes the stock and modified ARM painters directly at 0%, 50% and 100%, checks the Measure digit colors and verifies M’s picking color against the original Zoom blend at every slider position. Use the [sweep check](../tools/check-math-sweep.cjs) for 101 solid-trace settings in RUN and after stopping Roll. It also checks partial updates in live Roll, where the factory uses a fixed brightness setting. [Calculation and limits](firmware.md#waveform-light)

## Color temperature on M

Enable **Function → Math** and **Color temperature**. The HTML executes the M density renderer from the ISO. R21 accelerates physical CH1/CH2 drawing and gives each a single color, so physical-channel colors on hardware must be checked on the instrument.

```powershell
& $node tools/test-math-temperature.cjs build/checks/temperature
& $node tools/check-math-sweep.cjs
```

In the reference frame both inputs receive the same 75 kHz signal. **CH1 − CH2** gives 0 V in three segments. In the fourth, the test raises the CH2 input samples by 200 mV, giving a difference of −200 mV. The more frequent zero line appears red and the less frequent lower line appears cyan. [Two levels of the difference waveform](evidence/math-temperature-density.png)

For the sum, the same test switches Color temperature off and on with the record frozen, changes **Waveform light**, drags the colored trace and checks both Zoom panes. [Off](evidence/math-temperature-off.png) · [On](evidence/math-temperature-on.png) · [Zoom](evidence/math-temperature-zoom.png)

The first test operates the Function toggles and reads the LCD pixels. The second executes the Roll partial-refresh handler and checks the resulting strip. It also compares M against calculated positions for three operations and all four input-enable combinations, with different V/div for CH1, CH2 and M. [LCD test](../tools/test-math-temperature.cjs) · [Roll test](../tools/check-math-sweep.cjs)

## Automatic measurements for M

```powershell
$node = '.\local\tools\simulator\node\node.exe'
& $node tools/test-measure.cjs build/checks/measure
& $node tools/check-measure-values.cjs
& $node tools/check-save-config.cjs
```

The LCD test checks the original Measure menu against stock pixel hashes, all 36 tiles, mixed CH1/CH2/M readouts, removal and re-selection, cursor clearance in Zoom, two profile slots and power-on restore. Two in-phase sine waves at 40 kHz produce [the reference difference](evidence/measure-grid.png). The test inspects the twelve numerical inputs to the formatter as well as the LCD.

The arithmetic test runs the compiled ARM code against known inputs, including unequal gains, all three operations, disabled and hidden channels, DC, pulses, sine waves, partial Roll updates, panning, interpolation and extreme sample rates and durations. The configuration test covers all five slots, full lists, invalid data and older firmware. The project simulator allows longer ARM runs while Math is on so a dense acquisition can be scanned before drawing the results.

The [v0.1.17 instrument capture](evidence/hardware/v0.1.17/71.png) shows how the panels used to touch. To check the same controls on v0.1.18, enable Math and all 36 readings, then [both cursors and Zoom](evidence/v0.1.18/zoom-cursors.png). Readings 25–36 fit beside the cursor column. With both inputs enabled, six pixels separate the panels on the right and below, and another six separate the last row from the frame. Turn off Cursor X to check [Cursor Y alone](evidence/v0.1.18/zoom-y.png). Turn off Cursor Y to restore the full width while preserving the selection order.

The [LCD test](../tools/test-measure.cjs) crosses each six-reading boundary in both cursor layouts. It compares gap pixels with the grid and traces before the panels were drawn, so a grid line through a gap is valid. It also checks label placement, units, row order and leaving and re-entering Zoom. The [ARM test](../tools/check-measure-values.cjs) compares the actual panel rectangles in **288 layouts** covering 1–36 readings, Cursor Y with and without Cursor X, and all four combinations of enabled inputs.

### Complex waveform check

In a separate phase sweep, a 1 kHz square wave (±300 mV, 50% duty cycle) and a 1 kHz sine (±480 mV) were added over 10 ms at 5 MS/s. The ARM counter reported about 1 kHz at 0°, 90° and 145°, then about 2.964 kHz at 150°, 170° and 180°. At 180° it counted 29 crossing pairs in 9.7848 ms. The exact reading depends on the window and phase.

On the instrument, the generator replayed the captured waveform at 1 kHz and the original CH1 counter reported 3.015 kHz. Compare the spacing of matching features with Cursor X when extra threshold crossings appear. [Hardware experiment](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7625755585) · [How to interpret F and T](math.md#why-a-1-khz-waveform-can-read-3-khz)

## Cursor X, Cursor Y and Math

Enable Math and both cursors. The left column shows HOR, CH1, CH2 and M. The test drags V1, V2, H1 and M zero, changes only the M scale, then checks the main grid, Zoom and operation with both inputs disabled. In the reference frame, M reads +241 mV and −61.9 mV, with a separation of 303 mV. All three readings are preserved on entering Zoom. [Main grid](evidence/math-cursors.png) · [Zoom](evidence/math-cursors-zoom.png)

```powershell
& $node tools/test-math-cursors.cjs build/checks/cursors
& $node tools/check-cursor-panels.cjs
& $node tools/check-math-samples.cjs
```

The first command writes LCD frames to the specified folder. The second compares stock readouts and pixels against the original image and checks that visible automatic measurements fit below the cursor column for the original 24 readings. The Measure test above checks the two extra rows in Zoom. The third compares M levels with the stock calculation at the same zero and V/div, including coincident and reversed cursors. [LCD test](../tools/test-math-cursors.cjs) · [Stock comparison](../tools/check-cursor-panels.cjs)

## Restoring the bottom bar

From the project root, run the test below to compare the bottom 48 LCD rows before opening Function and after closing it.

```powershell
.\local\tools\simulator\node\node.exe tools/capture-function.cjs build/math/FDPOS_Tedval_v0.2.7.iso build/checks/function-restore.png --check-restore
```

The test covers four cases. It opens and closes Function with Math off, closes Function with its submenu still open after selecting an operation and enabling Math, reopens and closes Function with Math on, and closes it after changing the CH1 scale. In an earlier build, the first case left 2452 menu pixels behind. After the fix, all 49,056 pixels of the bottom bar matched their respective starting frames in all four cases. [Before and after in English](evidence/function-footer-comparison.png) · [Before and after in Russian](evidence/function-footer-comparison-ru.png)

## Simulator dependencies

| Project files | Purpose and source |
| --- | --- |
| `local/simulator/DPOS350P-JS-0.7.23-R21.html` | Instrument emulator and display model from R21. The source, archive filename and hash are listed in the resource inventory. [Resource inventory](resources.md) |
| `local/downloads/simulator/node-v24.22.3-win-x64.exe` → `local/tools/simulator/node/node.exe` | Node.js 24.22.3 x64 runs the scripts. The downloaded and working executables both have SHA-256 `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6`. [Download EXE](https://nodejs.org/dist/v24.22.3/win-x64/node.exe) · [Publisher checksums](https://nodejs.org/dist/v24.22.3/SHASUMS256.txt) |
| `local/downloads/simulator/playwright-core-1.62.1.tgz` → `local/tools/simulator/playwright-core/` | Playwright 1.62.1 opens the HTML, loads the selected file and sends touch events. The setup script pins the SHA-512 from the npm metadata. [Download TGZ](https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz) · [Registry entry](https://registry.npmjs.org/playwright-core/1.62.1) |
| `local/tools/simulator/edge/` | Project-local Microsoft Edge x64 158.0.4370.61, consisting of `msedge.exe` and the matching version folder from the standard `Application` directory. The executable's SHA-256 is `a650903e4105d1524e5e71aa19a38879699a803e9393bb60be5a5238c5ed85bd`. Copy the whole folder to move it to another machine. Microsoft also supplies this version as an MSI with SHA-256 `e6f4cba7a03701b795195fc4b8b95fc9658f71cf421e1b01580dd6abe609c09e`. [Publisher](https://www.microsoft.com/edge/business/download) · [Version-specific MSI](https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/c59768fe-8477-4787-8fcb-db3a04d957d3/MicrosoftEdgeEnterpriseX64.msi) |
| [tools/setup-simulator.ps1](../tools/setup-simulator.ps1) | Prepares local Node, Playwright and Edge. On Windows it uses PowerShell and the bundled `tar.exe`. |
| [tools/capture-function.cjs](../tools/capture-function.cjs) | Captures frames, checks external ISOs and runs menu regression tests. The browser uses a separate temporary profile and blocks HTTP(S) requests from the page. |

To move a prepared simulator offline, copy `local/simulator/` and `local/tools/simulator/` together with the project and required ISO. To restore Node and Playwright in a fresh clone, run the following command. The script verifies and reuses archives already in `local/downloads/simulator/`. It downloads the pinned versions if the archives are missing.

```powershell
.\tools\setup-simulator.ps1
```

If the matching Edge version is in `local/tools/simulator/edge/`, the script uses it. Otherwise it copies the browser from the standard installation directory for that version. Use `-EdgeApplication` to supply a saved distribution containing `msedge.exe` and the `158.0.4370.61` folder. The script checks the executable hash and the required components, so another machine can reproduce the setup even with a different system-wide Edge version.

## Stock Function menu and the Math row

| Step | Verified behavior |
| --- | --- |
| Rebuilt stock ISO | ISO CRC32 `0C65D29E`. The Function screenshot matched the original ISO frame byte for byte. PNG SHA-256 `c0ed883710d5e9d3fdf27f6128522e055224bcfedb6e78df302fcde3edfec343`. [Stock screen](evidence/stock-function.png) |
| Open Function in the Math build | Math appears between Color temperature and X-Y mode display and starts off. The entire Spectrum analyzer row and both Math touch targets are visible. [Math off](evidence/math-function.png) |
| Tap the arrow with Math off | The panel opens with CH1 − CH2 selected. The test checks that exactly one of the three tiles is blue. [Default selection](evidence/math-options.png) |
| Change operations with Math off and on | All three tiles work in either state. Tapping the active tile again retains the highlight. [Reverse difference](evidence/math-options-ch2-minus-ch1.png) |
| Close with the arrow or by tapping outside | The test compares the vacated submenu area with the original waveform pixel by pixel. Reopening retains the last selection. |
| Neighboring rows | The lower toggle enabled X-Y with Math off. A second tap restored the initial menu. Tapping Spectrum opened the stock analyzer with layers 38, 39 and 40. |

The ADC model has a known limitation with the stock FFT in the CH1 and CH2 cards. In the v0.1.9 and v0.1.10 simulators, applied tones change both channels' time-domain samples, but the FFT input arrays contain only zeros. Testing the input spectra in this mode requires the physical instrument.

The simulator checks firmware logic and digital waveforms. The [v0.1.11 hardware checklist](https://github.com/ValitovTimur/FDPOS_Tedval/issues/8) covers residual CH1 − CH2 voltage, touch response and analog generator output. The [v0.1.17 review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10) covers changes from v0.1.11 through v0.1.17. All 38 checks passed on the physical DPOS350P. [Hardware report and 51 screenshots](https://github.com/ValitovTimur/FDPOS_Tedval/issues/10#issuecomment-7624689368)

The owner separately confirmed [Waveform light](https://github.com/ValitovTimur/FDPOS_Tedval/issues/13) and [Zoom spacing](https://github.com/ValitovTimur/FDPOS_Tedval/issues/14) on the instrument with the [v0.1.18 image](../testing/v0.1.18/FDPOS_Tedval_v0_1_18.iso). The 101 slider positions and 288 layouts above are automated checks.
