# USB screen mirroring and control for the DPOS350P

The [USB viewer](https://valitovtimur.github.io/FDPOS_Tedval/) mirrors the scope’s 1022 × 600 RGB565 display and sends mouse clicks, drags and holds back as touches. The scope still acquires the signal, draws the traces and handles the controls. USB carries screen pixels and touch events. The browser decodes the picture locally. The viewer does not upload frames or export ADC samples. [Project scope](https://github.com/ValitovTimur/FDPOS_Tedval/issues/12)

> **Private testing only.** The v0.2.7 bench image uses the shared USB ID **1209:0001**. Other development devices may share that ID. Select only your scope. The viewer checks the interface and the firmware signature as well. A publicly distributed version needs an assigned device identity. [Test PID terms](https://pid.codes/1209/0001/)

## Connect the viewer

Use **FDPOS_Tedval_v0_2_7.iso** for all the steps below. The stock firmware and v0.1.18 support USB file access only. [Install the firmware](firmware.md#installation) · [Return to v0.1.18](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso) · [Restore factory firmware](firmware.md#rollback)

1. If the scope drive is mounted, safely eject it on the PC and tap **Return** on the scope. Open **System → USB connect → Screen Mirroring and Control** on the instrument. The waveform returns. Connect the scope to the PC with a USB data cable.
2. On the PC, use desktop Opera, Chrome or Edge with WebUSB. Open the [online viewer](https://valitovtimur.github.io/FDPOS_Tedval/). For offline use, click **Download offline HTML** and open the saved [FDPOS_Tedval_USB_Viewer.html](https://valitovtimur.github.io/FDPOS_Tedval/FDPOS_Tedval_USB_Viewer.html) in the browser. Both versions work without Python or a local server.
3. Click **Connect**, select **DPOS350P Screen Snapshot** in the browser’s USB picker and confirm access. The status line should now say **Connected. Choose Start stream or Get frame.** The picture area stays blank until you request a frame.
4. Click **Get frame** for one snapshot, or **Start stream** for live viewing and control. Once the first live frame arrives, click **Function** in the picture. Turn **Math** on and click the grid to close the menu. Drag a channel marker on the left. Hold **CH1** or **CH2** between **+** and **−** on the right for one second to select **M**.
5. Click **Stop stream** to keep the last picture and disable remote touch. Hiding the tab also stops the stream. Click **Start stream** to resume.
6. Click **Disconnect** in the browser. Mirroring remains enabled on the instrument. To end it, reopen **System → USB connect** and tap **Stop mirroring**. Alternatively, selecting **File Sharing** ends mirroring and opens the usual scope drive. Safely eject the drive on the PC before tapping **Return**.

| Choose the lower button to start mirroring | Check the active mode |
| --- | --- |
| ![USB selector with File Sharing and Screen Mirroring and Control](evidence/v0.2.7/selector.png) | ![USB selector showing Stop mirroring and Return](evidence/v0.2.7/active.png) |

![Online viewer streaming a simulated DPOS350P with one line of telemetry](evidence/v0.2.7/stream.png)

*The USB selector and live viewer above use a simulated instrument. The [browser simulator](https://valitovtimur.github.io/FDPOS_Tedval/simulator/) runs a virtual scope separately. To operate a connected DPOS350P, use the USB viewer.*

## Display size and readouts

The usual view shows the **1022 × 600** LCD at one monitor pixel per scope pixel, including at desktop zoom levels such as 125%. Resize the tab and the trace and text keep their native size. If the tab is too narrow, scroll the LCD horizontally or choose **Fit to window** to see it all at once.

**Fit to window** uses the available space in the tab and preserves the LCD’s proportions. At fractional scales the viewer smooths the image so thin traces and grid lines remain legible. Exact integer scales keep sharp pixel edges. Mouse control follows the image at either size. Press **Esc** or click **Exit window fit** to return to 1:1. Both views work before connecting, after **Get frame**, and during a live stream. Saving the canvas always gives the original 1022 × 600 pixels.

The line under the picture shows resolution and pixel format, live FPS, frame number, USB speed and transfer type, payload size, compression ratio, elapsed capture time and payload throughput. FPS counts complete frames submitted to the browser canvas per elapsed second. Enable **Debug** for the transfer selector, preparation comparison and detailed stream statistics.

[Fitted view](evidence/v0.2.6/viewer-window-fit.png) · [Debug controls and example statistics from the simulator](evidence/v0.2.7/debug.png)

## Troubleshooting

| What you see | What to check |
| --- | --- |
| **Connect** stays disabled | Read the status above the picture. Open the viewer directly in a desktop browser with WebUSB. If the browser restricts USB access from local files, try the HTTPS viewer. |
| Empty device picker or a drive instead of a display | Reopen **System → USB connect**. If the lower button says **Stop mirroring**, tap **Return** to keep mirroring active. Otherwise start mirroring. Check the data cable, close any other viewer using the scope, reconnect and click **Connect** again. If Windows reports an unknown device, check the device and driver status in Device Manager. |
| Connection fails after the cable is removed | Reconnect the cable, confirm mirroring is still on and use **Connect** followed by **Start stream**. |
| The mouse does nothing | A single snapshot has no remote control. Start the stream, wait for the first live frame and release any touch on the instrument. |
| The stream is active at **0.0 FPS** | During a trigger wait, the scope may have no new display to send. [Check the waiting state](#mirror-a-scope-waiting-for-a-trigger). |
| Low FPS while the LCD is changing | Enable **Debug**. Keep the tab visible and check **FPS avg** and **Stage means**. Compare **Ready** with **USB Bulk**, decoding and rendering times. For a repeatable comparison, keep the same input, timebase and acquisition mode. [Compare preparation](#measure-frame-preparation-in-run-and-stop). |

## Mirror a scope waiting for a trigger

In **Normal**, move the trigger level outside the signal. Once the scope stops refreshing the LCD, the viewer keeps the last picture and the live rate settles to **0.0 FPS**. **Stop stream** and mouse control remain available. Change the trigger level or open a menu with the mouse to see the next screen update.

With v0.2.7 you can also connect while the scope is already waiting. **Get frame** and the first frame after **Start stream** read the currently displayed LCD. You can disconnect and reconnect without touching the instrument. Older firmware needs a real UI refresh to supply its first frame.

![The viewer holds the last LCD image at 0.0 FPS with Stop stream available](evidence/v0.2.7/idle-viewer.png)

*Browser test in Edge. The simulated USB device keeps replying that the next frame is pending. The waveform shown here is a replayed LCD capture.*

## Measure frame preparation in Run and Stop

1. Open a waveform on the instrument and leave **ACQ Run** selected. Connect the viewer and enable **Debug**. If a stream is active, click **Stop stream**. Click **Compare preparation** and leave the tab visible until the results appear. Both transports run automatically.
2. Save the result as **Run**. Switch the instrument to **ACQ Stop** on the same waveform. Click **Compare preparation** again and save the result as **Stop**.

| Readout | What it measures |
| --- | --- |
| **Raw / Lossless** | Time on the PC from requesting a snapshot to observing READY. The viewer waits 4 ms between status polls. These runs omit the pixel transfer. |
| **Scope UI without captures** | The scope counts completed passes through its normal UI update while the browser requests no frames. The rate counts UI passes even when the scope displays a stationary trace. |
| **Scope Raw / Scope Lossless** | The scope records the wait from the USB request to the start of capture and the time spent copying or preparing pixels. Lossless preparation includes the raw copy if encoding falls back. The preceding UI interval is the time between the last two UI updates, with the benchmark running. |

The scope uses its millisecond timer. Four warm-up requests precede the idle measurement and 20 measured requests per mode. Raw and Lossless alternate in blocks to balance their order. A displayed FPS or mouse-response measurement requires a live stream. During a stream, click **Function** on the closed scope grid to measure release to the first canvas frame showing the menu.

On v0.2.5 hardware, both Run comparisons averaged 78.4 ms for Raw and 80.4 ms for Lossless at the PC. In Stop, the corresponding means ranged from 34.5 to 37.8 ms and 37.5 to 38.0 ms. The device-side breakdown begins with v0.2.6. [Hardware measurements](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15#issuecomment-7658106963)

![The viewer shows the host and scope timing rows below the last received waveform](evidence/v0.2.6/preparation.png)

*Earlier viewer layout with the simulator clock advancing 30 ms per UI pass. Enable **Debug** in the current viewer to see these timing rows.*

## Compare raw and lossless Bulk on the instrument

1. Stop acquisition on a screen with visible traces. Enable **Debug**, select **Bulk IN · Raw** and click **Get frame**. Repeat in **Bulk IN · Lossless** with the same scope settings and cable. Compare the menu edges, text, trace colors and displayed payload bytes. Every raw frame carries 1,226,400 bytes.
2. Resume acquisition. Start **Bulk IN · Raw** and drag the same trace for about 15 seconds. Stop the stream and record the average FPS and average bytes per frame. Run the same 15-second gesture sequence in **Bulk IN · Lossless**. Repeat with the order reversed if the results fluctuate.
3. For each run, note any lag between the mouse and the trace on the instrument. The ratio compares the raw size with the actual USB pixel payload. Throughput and frame rate on the instrument also depend on encoding, screen capture, USB transfer and browser rendering.

Lossless encoding groups consecutive identical RGB565 pixels. It keeps all original 16-bit pixel values, including the colors in Color temperature mode. If encoding would reach the raw frame size, the scope sends that frame raw. The next frame makes its own choice.

![Viewer after stopping both streams with the last frame and separate raw and lossless averages below](evidence/v0.2.5/lossless-comparison.png)

This earlier viewer screenshot uses a simulated USB controller. In the current viewer, enable **Debug** to see the average FPS and bytes per frame for each mode. Use the rows from your physical instrument for the speed comparison.

### How many bytes does the scope send?

The same v0.2.5 firmware and browser decoder replayed all 51 [archived scope screenshots](evidence/hardware/v0.1.17/) through raw and lossless Bulk in the simulator. Every RGB565 byte from both paths matched its source. Payloads ranged from **86,344 to 189,524 bytes**. The median was **109,281 bytes**, or **11.22× smaller** than a raw frame. These sizes describe this set of screens. The instrument test measures the time to display them.

| Archived screen | Raw payload | Lossless payload |
| --- | ---: | ---: |
| [Three traces](evidence/hardware/v0.1.17/25.png) | 1,226,400 B | 130,785 B |
| [Function and Math options](evidence/hardware/v0.1.17/55.png) | 1,226,400 B | 108,088 B |
| [Zoom, cursors and all 36 measurements](evidence/hardware/v0.1.17/71.png) | 1,226,400 B | 183,684 B |

An additional test supplied a pseudo-random RGB565 screen and an alternating two-color pattern. Both used the automatic raw fallback and arrived byte for byte intact.

## Control the scope with the mouse

After the first live frame, click or hold the left mouse button anywhere you would touch the physical screen. To drag, press on the marker and move the mouse while holding the button. A touch on the instrument takes priority if both are used together. If the browser loses focus during a press, the viewer cancels the gesture.

| Click **Function**, then switch **Math** on | Drag **M**, hold the channel selector at right, then click **+** |
| --- | --- |
| ![Scope LCD with Function open and Math enabled from the viewer](evidence/v0.2.4/remote-function.png) | ![Scope LCD with the Math marker moved and M selected between the right-hand scale buttons](evidence/v0.2.4/remote-math-scale.png) |

These are LCD frames received by the browser from the simulator. The test moved M by 64 pixels while the mouse was held, checked that both source markers stayed in place, then changed the Math scale. On a physical DPOS350P the owner confirmed continuous drag through release, long-press selection and about 6–15 FPS on raw Bulk. [Hardware checklist](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15)

## Continuous display in the simulator

![Live Bulk display with the Stop stream button and FPS below the waveform](evidence/v0.2.3/live-viewer.png)

The end-to-end test compared the browser canvas with the simulated instrument as a menu closed and a trace moved. Each displayed frame matched its source. The FPS shown above is from the simulator. The hardware checklist records the measured frame rate while dragging a real trace.

## Bulk and EP0 comparison in the simulator

![Simulator viewer with Bulk IN selected above the captured scope screen](evidence/v0.2.2/bulk-viewer.png)

The browser test compared all 613,200 rendered pixels against the simulated LCD after one Bulk IN read and after 300 EP0 reads. Both images matched. The transfer time shown in this screenshot includes the emulated controller. [Physical timing checklist](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15)

## Simulator example from v0.2.0

| Select the USB mode on the instrument | The same Function screen in the browser |
| --- | --- |
| ![Native USB selector](evidence/v0.2.0/usb-selector.png) | ![Captured screen with the Function menu open](evidence/v0.2.0/browser-viewer.png) |

[Full-size source LCD](evidence/v0.2.0/simulator-lcd.png). The end-to-end test compared all 613,200 pixels from the simulated front buffer with the browser canvas. The rate displayed in this screenshot includes the emulated USB connection. Measure the physical link on the scope.

## Hardware results and compatibility

The [v0.2.7 hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15) closed with **36 of 36 checks complete** across the USB development series. The checks included file sharing, live display, touch priority, cable removal, reconnecting and waiting for a trigger. The online viewer and the downloaded HTML both supported snapshots, streaming and mouse control in Opera on Windows 11. The second laptop showed about **4 FPS** with either viewer. The connection worked on a PC that had never used the scope before. The exact Windows driver binding on that PC was not recorded.

The intermittent **Normal → CH2 → 50%** behavior did not recur in the final checks. [Issue #21](https://github.com/ValitovTimur/FDPOS_Tedval/issues/21) remains open for confirmation. The v0.2.7 change keeps USB responsive while the LCD is stationary. It leaves the trigger algorithm unchanged.

| Firmware | Observation on the instrument |
| --- | --- |
| v0.2.0–v0.2.1 | Windows initially read the product name but could not find a compatible driver. v0.2.1 corrected the WinUSB descriptor. The first PC used WinUSB through a libwdi INF. An EP0 snapshot in Opera took 0.66 s at USB High Speed, or 1.86 MB/s. |
| v0.2.2–v0.2.3 | In Run, individual Bulk IN captures took 0.06 and 0.10 s, compared with 0.68 s over EP0. Continuous raw Bulk delivered about 6–15 FPS. The touchscreen stayed responsive. |
| v0.2.4 | Remote dragging and holding CH worked at about 6–15 FPS on raw Bulk. |
| v0.2.5 | With three traces, raw Bulk averaged 9.9 FPS and 1,226,400 bytes per frame over 126 frames. Lossless Bulk averaged 13.3 FPS and 136,804 bytes over 227 frames, about 89% fewer bytes per frame. The viewer selects lossless Bulk by default on this version and later. |
| v0.2.6 | In one comparison, the instrument’s UI loop ran at 13.8 updates/s in Run and 29.9 in Stop with no USB captures. The new device timing rows in **Debug** separate waiting for an update from preparing pixels. |
| v0.2.7 | A first snapshot or live frame is available during a trigger wait. The stream can then wait for the next screen change without dropping the connection. |

These are examples from different test runs. A smaller payload shortens only part of the frame cycle. The scope’s refresh cadence, the acquisition settings and the PC also affect the displayed rate.

## Implementation

The [native selector](../src/usb_selector.c) starts either the factory mass-storage routine or the [snapshot service](../src/usb_snapshot.c). The firmware freezes one frame on request. The control endpoint handles setup, capture status and completion for both paths. EP0 mode reads the raw image in 300 sequential requests of up to 4,096 bytes. Both Bulk modes send their payload through the same IN endpoint. Protocol version 4 adds a lossless capture request and a reply with the encoding and byte length. Each encoded block holds 1–128 RGB565 pixels, either as individual values or as one value with a repeat count. Both use the same [viewer](../web/) decoder. The viewer also supports the EP0-only v0.2.1 image. [Browser USB API](https://developer.chrome.com/docs/capabilities/usb) · [WinUSB binding](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/automatic-installation-of-winusb)

Beginning with v0.2.7, bit 1 of the capture status flags advertises support for reading the current LCD during a trigger wait. The first BEGIN or BEGIN_RLE uses wValue 0. Later requests in a stream on capable firmware use wValue 1 to wait for an updated display. The viewer keeps polling a responsive PENDING token until an update, Stop or Disconnect. Each unanswered USB transfer still has its own timeout. A stable first frame is copied from the front buffer in the foreground while acquisition continues waiting for the trigger.

The build recovers space in the existing application image by packing repeated rows of the stock GB2312 font. Each glyph has the original pixels. The packer verifies every reconstructed row and the [ARM font comparison](../tools/check-fonts.cjs) runs both painters for all 3,755 glyphs. [Font packer](../tools/gb_font.py)

## Build and verification

The [viewer builder](../tools/build-usb-viewer.py) packages the styles and JavaScript into `build/usb-viewer/FDPOS_Tedval_USB_Viewer.html`. The `--pages` option also creates `index.html` with links to the download and simulator. To work directly on [the browser source](../web/), run `.\tools\serve-usb-viewer.ps1` from the project root and open <http://127.0.0.1:8765/>. This optional server uses the project copy of Python, serves only the viewer directory and listens on the loopback interface. Stop it with Ctrl+C.

The v0.2.7 bench ISO at `build/math/flash/FDPOS_Tedval_v0_2_7.iso` has SHA-256 `3a72a6f4633c13ab66fdba9527701fa61d072678b50d4a5cb2552483dee43839`.

Run these commands from the prepared project root.

```powershell
& .\local\tools\python-3.13.5\python.exe -B tools/build-math.py
& .\local\tools\python-3.13.5\python.exe -B tools/build-simulator.py
& .\local\tools\python-3.13.5\python.exe -B tools/build-usb-viewer.py --pages
& .\local\tools\simulator\node\node.exe tools/check-fonts.cjs
& .\local\tools\simulator\node\node.exe tools/check-usb-snapshot.cjs
& .\local\tools\simulator\node\node.exe tools/test-usb-selector.cjs
& .\local\tools\simulator\node\node.exe tools/test-usb-viewer.cjs
& .\local\tools\simulator\node\node.exe tools/test-usb-snapshot-e2e.cjs
& .\local\tools\simulator\node\node.exe tools/test-usb-touch.cjs
& .\local\tools\simulator\node\node.exe tools/test-usb-touch.cjs build/checks/usb-touch-lossless lossless
& .\local\tools\simulator\node\node.exe tools/compare-usb-screens.cjs
```

The simulator can exercise the patched ARM firmware, the native menu and the browser decoder. Windows driver selection, the electrical USB connection, actual transfer time and the effect on live acquisition require the physical scope.
