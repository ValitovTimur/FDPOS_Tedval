# Project backlog

## After v0.1.9

- [ ] **Show the scale beside the M marker.** Display the current Math vertical scale in mV/div or V/div beside the left-hand M+/M− marker. Update it when M's scale changes.
- [ ] **Show a red eye beside a hidden channel's marker.** For CH1 and CH2 independently, show the eye only while the input is enabled and its trace is hidden. Place it just to the right of the tip of the left-hand channel marker, approximately the same width and height as the marker.
- [ ] **Explain the long press on the CH selector.** When Math is on, show **Hold 1s for Math scale** under the right-hand channel selector.
- [ ] **PC connection.** Decide what kind of samples to transfer and at what rate. Check the community PC module against the FNIRSI 20250619 base.
- [ ] **Math on hardware.** Measure amplitude, sign and residual difference with identical inputs. Check the refresh rate and drag responsiveness. On v0.1.10, verify that M follows CH1 and CH2 while dragging the top H marker and immediately after release.
- [ ] **Capture Output on hardware.** Save an interval from M, select it in Capture browser and connect GEN OUT to CH1. Check waveform shape, frequency and peak-to-peak voltage.

The entries below record implemented changes and simulator checks. [Current guide in English](docs/FDPOS_Tedval_v0.1.10_EN.pdf) · [Current guide in Russian](docs/FDPOS_Tedval_v0.1.10_RU.pdf) · [Simulator checks](docs/simulator.md)

## FDPOS_Tedval_v0.1.0

- [x] Selected the FNIRSI 20250619 base and defined the [startup settings](docs/math.md#startup-settings), the V/div indication in the Math panel and behavior in X-Y. The first implementation was FDPOS_Tedval_v0.1.0.
- [x] Opened the external factory ISO in the simulator and captured the [reference Function screen](docs/evidence/stock-function.png).
- [x] Rebuilt the factory ISO from the decompilation. Verified the SHA-256, every byte of the ISO and the Function screen in the simulator.
- [x] Added the native Math row with separate touch targets. Checked OFF/ON and access to X-Y and Spectrum analyzer. [Simulator screen](docs/evidence/math-function.png)
- [x] Integrated Math with stock waveform and marker redraws. Checked menu overlays and grid restoration.
- [x] Confirmed that matching indices in the calibrated CH1 and CH2 buffers correspond to the same instant, and checked conversion at the stock scales. Tests covered different V/div settings, electrical zero levels and the digital range limit at ×100. Physical probe checks remain in the hardware backlog above.
- [x] Added the panel with three mutually exclusive operations. Tested selection with Math off and on, persistence during the session and waveform redraw after closing the menu. [Math panel](docs/evidence/math-options.png)
- [x] Calculated all three operations from synchronous samples. Checked disabled inputs, STOP, M's color and dragging on the virtual instrument. [Difference](docs/evidence/math-wave-difference.png) · [Sum](docs/evidence/math-wave-sum.png)
- [x] Added the one-second hold on the right-hand CH selector to select M, independent scale adjustment with +/− and return to the last selected physical channel.
- [x] Added two-pane Zoom for CH1, CH2 and M. Checked interval selection, both time scales, V/div, markers and restoration of the full grid. [Zoom screen](docs/evidence/zoom-math.png) · [Test](tools/test-zoom.cjs)

## FDPOS_Tedval_v0.1.1

- [x] Kept M in place during vertical drags of CH1 or CH2. The calculation uses the offset and scale recorded with the samples. Tested the gesture before and after the next acquisition in the simulator. [Frozen acquisition test](docs/simulator.md#dragging-a-trace)

## FDPOS_Tedval_v0.1.2

- [x] Separated horizontal and vertical drags within the Zoom selection box. An initial sideways movement pans the enlarged interval. Moving vertically on a trace shifts that trace. The selected axis holds until release. [Zoom gesture in English](docs/evidence/zoom-axis-gesture.png) · [Zoom gesture in Russian](docs/evidence/zoom-axis-gesture-ru.png) · [Test](tools/test-zoom-gesture.cjs)

## FDPOS_Tedval_v0.1.3

- [x] Added the M readout with V1, V2 and D-V to Cursor Y. HOR, CH1, CH2 and M fit together in the stock readout column on the full grid and in Zoom. [Main screen](docs/evidence/math-cursors.png) · [Zoom](docs/evidence/math-cursors-zoom.png)

## FDPOS_Tedval_v0.1.4

- [x] Added battery percentage and voltage at the left of the System footer and right-aligned both firmware versions. The blue icon fill and percentage share the R21 charge estimate. [91% at 4.09 V](docs/evidence/system-versions.png) · [18% at 3.66 V](docs/evidence/system-battery-low.png)

## FDPOS_Tedval_v0.1.5

- [x] Connected M to **Function → Color temperature**. In the on state, Math hit density selects the color from the stock palette. Switching it off restores the brown trace. M markers keep their color throughout. Tests covered the main grid, both Zoom panes, an infrequent event and strip updates in Roll. [Main grid](docs/evidence/math-temperature-on.png) · [Frequent and rare levels](docs/evidence/math-temperature-density.png) · [Zoom](docs/evidence/math-temperature-zoom.png)

## FDPOS_Tedval_v0.1.6

- [x] Synchronized the CH1 and CH2 tiles in **Function → Math → Display** with the eyes on the channel cards. The controls work with Math off. In v0.1.6, the eye filled the entire 60 × 28 pixel button. A visible input used stock blue, a hidden input burgundy `#880015`, and a disabled input stock gray. [v0.1.6 buttons](https://github.com/ValitovTimur/FDPOS_Tedval/blob/faf9c0f707f564161414f5b05285221fc24aab7b/docs/evidence/trace-visibility-controls.png) · [Original sketch](Pctrs/16-Mod-Opts.bmp)
- [x] Made CH1 and CH2 visibility independent on the main grid, in both Zoom panes and in Roll. The left-hand markers stay available, and acquisition and Math retain the hidden input's data. [M alone](docs/evidence/trace-visibility-only-m.png) · [Zoom](docs/evidence/trace-visibility-zoom.png)

## FDPOS_Tedval_v0.1.7

- [x] Reduced the eye icon to 36 × 18 pixels and centered it in the existing 60 × 28 touch target. [Visible, hidden and disabled inputs](docs/evidence/trace-visibility-controls.png)

## FDPOS_Tedval_v0.1.8

- [x] Saved Math settings and CH1/CH2 visibility in the five stock configuration slots. **Read configuration** restores the selected profile, and **Power-on configuration** selects the profile for the next startup. Older slots retain the scope's original settings. [Using profiles](README.md#save-and-load-a-configuration) · [Format and loading tests](tools/check-save-config.cjs)

## FDPOS_Tedval_v0.1.9

- [x] Kept the stock **Capture output** panel with Math off. With Math on, added **M** below CH1 and CH2. The two boundaries and **T-M** label identify the Math interval. [Simulator screen](docs/evidence/capture-output-m.png) · [Design sketch](Pctrs/CaptureOutput-mod.png)
- [x] Recorded M as the selected sum or difference of synchronous samples. Hidden inputs contribute to the calculation and disabled inputs contribute zero. [Format and calculation](docs/math.md#capturing-a-waveform)
- [x] Saved CH1, CH2 and M to the virtual SD card. After restarting the simulator, selected each record in **Browser → Capture browser** and played it through the generator. All 317 saved samples matched for each source. Waveform shape and range were checked against 1250 modeled DAC samples per source. [Thumbnails](docs/evidence/capture-output-browser.png) · [Generator](docs/evidence/capture-output-generator.png)

## FDPOS_Tedval_v0.1.10

- [x] Aligned horizontal movement of M with CH1 and CH2 between acquisitions in RUN. The native test compares pulse position on both input traces with M in solid and color-temperature modes. It checks both drag directions, release and the first new capture. [ARM test](tools/check-math-samples.cjs) · [LCD test](tools/test-h-pan.cjs)
