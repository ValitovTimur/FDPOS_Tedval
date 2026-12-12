# USB display preview for the DPOS350P

**v0.2.2** adds a Bulk IN option to **Get frame**. Both transports copy the same LCD buffer, including menus, traces and the bottom bar. The full image is 1022 × 600 pixels, two bytes per pixel (RGB565), or **1,226,400 bytes** per request. Operate the scope using its touchscreen. [USB screen mirroring and control project](https://github.com/ValitovTimur/FDPOS_Tedval/issues/12)

On v0.2.0, Windows read the product name but could not find a compatible driver. v0.2.1 corrected the WinUSB descriptor. The owner then captured a complete frame in Opera on Windows: **USB High Speed, 0.66 s, 1.86 MB/s** over EP0 (frame 6). Windows used WinUSB through a libwdi INF on that PC. Installation with only the Windows inbox driver and physical Bulk performance are still open. [Hardware review](https://github.com/ValitovTimur/FDPOS_Tedval/issues/15)

## Try a snapshot

1. Install the bench ISO from `build/math/flash/FDPOS_Tedval_v0_2_2.iso` using the [usual update procedure](firmware.md#installation). Keep the underscores in the filename. The [v0.1.18 ISO](https://github.com/ValitovTimur/FDPOS_Tedval/releases/download/v0.1.18/FDPOS_Tedval_v0_1_18.iso) restores the previous release.
2. From the project root, run `.\tools\serve-usb-viewer.ps1`. Open **http://127.0.0.1:8765/** in desktop Opera, Chrome or Edge. The launcher uses the project copy of Python, serves only the viewer directory and listens on the loopback interface. Stop the server with Ctrl+C.
3. On the scope open **System → USB connect → Screen Mirroring and Control**. The instrument returns to its normal screen. Reopen the same menu to confirm the button now reads **Stop mirroring**, then tap **Return** to keep the session active. Plug it into the PC with a data-capable USB cable. Click **Connect** on the page and select the scope in the browser picker.
4. Freeze acquisition with **STOP** and leave one screen open. With the updated viewer, select **Bulk IN** and click **Get frame**. Select **EP0** and request the same screen. Alternate three times per transport on the same USB port. Record the link speed, seconds and decimal MB/s for each capture, and check that both pictures match. The viewer times the request, capture and transfer up to receipt of the complete frame. Canvas rendering happens after the timer stops.
5. To end the test, click **Disconnect** in the browser. On the instrument, reopen **System → USB connect** and tap **Stop mirroring**. Use **File Sharing** to mount the ordinary scope drive. For an update, copy the ISO, eject the drive and power-cycle as usual.

The prototype uses the shared private-test USB ID **1209:0001**. Other development devices may share that ID. The viewer also checks the interface and the firmware signature. Use this build on the development bench. A publicly distributed version needs an assigned device identity. [Test PID terms](https://pid.codes/1209/0001/)

Bench ISO SHA-256: `dc36fc9ba3e2a4582d74be8b36457dfd0ee25b2eb961d82cfcbb89b8a60367b0`.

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

The [native selector](../src/usb_selector.c) starts either the factory mass-storage routine or the [snapshot service](../src/usb_snapshot.c). The firmware freezes one frame on request. The control endpoint handles setup, capture status and completion for both paths. EP0 mode reads the image in 300 sequential requests of up to 4,096 bytes. Bulk mode sends the pixel data through the dedicated IN endpoint. Both use the same [viewer](../web/) decoder. The viewer also supports the EP0-only v0.2.1 image. [Browser USB API](https://developer.chrome.com/docs/capabilities/usb) · [WinUSB binding](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/automatic-installation-of-winusb)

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
```

The simulator can exercise the patched ARM firmware, the native menu and the browser decoder. Windows driver selection, the electrical USB connection, actual transfer time and the effect on live acquisition require the physical scope.
