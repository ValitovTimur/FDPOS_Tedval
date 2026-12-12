# USB display preview for the DPOS350P

The viewer mirrors the scope’s 1022 × 600 RGB565 display and sends mouse clicks, drags and holds back as touches. It selects lossless Bulk automatically on v0.2.5 and later. Older Bulk firmware uses raw frames, and EP0-only firmware supports individual snapshots through **Get frame**. From v0.2.6, **Debug** also shows how much time the scope spends waiting for a capture and preparing its pixels. [USB screen mirroring and control project](https://github.com/ValitovTimur/FDPOS_Tedval/issues/12)

On v0.2.0, Windows read the product name but could not find a compatible driver. v0.2.1 corrected the WinUSB descriptor. The owner then captured a complete frame in Opera on Windows: **USB High Speed, 0.66 s, 1.86 MB/s** over EP0 (frame 6). Windows used WinUSB through a libwdi INF on that PC. On the next Bulk build, individual hardware captures in RUN took 0.06 and 0.10 s over Bulk IN and 0.68 s over EP0. With the v0.2.3 viewer the owner observed **6–15 displayed FPS** during continuous transfer and confirmed that the instrument touchscreen remained responsive. On v0.2.4 the owner confirmed that a trace followed the mouse until release, holding CH worked and raw Bulk still delivered around **6–15 FPS**. Windows inbox-only driver installation is still pending. [Hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15)

## Connect the viewer

1. Install the v0.2.7 bench ISO from `build/math/flash/FDPOS_Tedval_v0_2_7.iso` using the [usual update procedure](firmware.md#installation). Keep the underscores in the filename. The [v0.1.18 ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso) restores the previous release.
2. From the project root, run `.\tools\serve-usb-viewer.ps1`. Open **http://127.0.0.1:8765/** in desktop Opera, Chrome or Edge. The launcher uses the project copy of Python, serves only the viewer directory and listens on the loopback interface. Stop the server with Ctrl+C.
3. On the scope open **System → USB connect → Screen Mirroring and Control**. The instrument returns to its normal screen. Reopen the same menu to confirm the button now reads **Stop mirroring**, then tap **Return** to keep the session active. Plug it into the PC with a data-capable USB cable. If the viewer was already open, refresh it with **Ctrl+F5**. Click **Connect** and select the scope in the browser picker.
4. Click **Start stream**. Once the first live frame appears, click **Function** inside the picture. Click the grid to close the menu and drag a channel marker on the left. To check a hold, turn Math on, then hold **CH1** or **CH2** between **+** and **−** on the right for one second to select **M**. Remote touch requires v0.2.4 or later.
5. Click **Stop stream** to keep the last picture on screen. **Get frame** updates the picture once. Switching to another tab also stops the stream. Return to the viewer and use **Start stream** to resume.
6. To end the test, click **Disconnect** in the browser. On the instrument, reopen **System → USB connect** and tap **Stop mirroring**. Use **File Sharing** to mount the ordinary scope drive. For an update, copy the ISO, eject the drive and power-cycle as usual.

![Compact viewer streaming the simulated oscilloscope with one line of telemetry](evidence/v0.2.6/viewer-compact.png)

*The compact viewer on a simulated DPOS350P. [See the same screen fitted to the tab.](evidence/v0.2.6/viewer-window-fit.png)*

The usual view shows the **1022 × 600** LCD at one monitor pixel per scope pixel, including at desktop zoom levels such as 125%. Resize the tab and the trace and text keep their native size. If the tab is too narrow, scroll the LCD horizontally or choose **Fit to window** to see it all at once.

**Fit to window** uses the available space in the tab and preserves the LCD’s proportions. At fractional scales the viewer smooths the image so thin traces and grid lines remain legible. Exact integer scales keep sharp pixel edges. Mouse control follows the image at either size. Press **Esc** or click **Exit window fit** to return to 1:1. Both views work before connecting, after **Get frame**, and during a live stream. Saving the canvas always gives the original 1022 × 600 pixels.

The line under the picture shows resolution and pixel format, live FPS, frame number, USB speed and transfer type, payload size, compression ratio, elapsed capture time and payload throughput. FPS counts complete frames submitted to the browser canvas per elapsed second. Enable **Debug** for the transfer selector, preparation comparison and detailed stream statistics.

The prototype uses the shared private-test USB ID **1209:0001**. Other development devices may share that ID. The viewer also checks the interface and the firmware signature. Use this build on the development bench. A publicly distributed version needs an assigned device identity. [Test PID terms](https://pid.codes/1209/0001/)

Bench ISO SHA-256: `3a72a6f4633c13ab66fdba9527701fa61d072678b50d4a5cb2552483dee43839`.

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

## What to check on the instrument

- Windows finds the screen interface automatically. Record the Windows version, browser version and any error text shown by the picker. If the instrument appears as a drive, choose the mirroring option on the instrument and reconnect.
- Repeated requests in RUN, STOP, Zoom and Roll return a complete picture. Compare a stationary screen with the instrument's own screenshot. Record several transfer times while dragging a trace or opening a menu locally.
- Pull the cable during a transfer. The browser reports the interruption and the scope remains responsive. Reconnect and request a fresh frame. Quit the browser, stop mirroring on the instrument and switch to File Sharing. Open a file on the scope drive, eject it, then check the live display again.

## Implementation

The [native selector](../src/usb_selector.c) starts either the factory mass-storage routine or the [snapshot service](../src/usb_snapshot.c). The firmware freezes one frame on request. The control endpoint handles setup, capture status and completion for both paths. EP0 mode reads the raw image in 300 sequential requests of up to 4,096 bytes. Both Bulk modes send their payload through the same IN endpoint. Protocol version 4 adds a lossless capture request and a reply with the encoding and byte length. Each encoded block holds 1–128 RGB565 pixels, either as individual values or as one value with a repeat count. Both use the same [viewer](../web/) decoder. The viewer also supports the EP0-only v0.2.1 image. [Browser USB API](https://developer.chrome.com/docs/capabilities/usb) · [WinUSB binding](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/automatic-installation-of-winusb)

Beginning with v0.2.7, bit 1 of the capture status flags advertises support for reading the current LCD during a trigger wait. The first BEGIN or BEGIN_RLE uses wValue 0. Later requests in a stream on capable firmware use wValue 1 to wait for an updated display. The viewer keeps polling a responsive PENDING token until an update, Stop or Disconnect. Each unanswered USB transfer still has its own timeout. A stable first frame is copied from the front buffer in the foreground while acquisition continues waiting for the trigger.

The build recovers space in the existing application image by packing repeated rows of the stock GB2312 font. Each glyph has the original pixels. The packer verifies every reconstructed row and the [ARM font comparison](../tools/check-fonts.cjs) runs both painters for all 3,755 glyphs. [Font packer](../tools/gb_font.py)

## Build and verification

Run these commands from the prepared project root.

```powershell
& .\local\tools\python-3.13.5\python.exe -B tools/build-math.py
& .\local\tools\python-3.13.5\python.exe -B tools/build-simulator.py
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
