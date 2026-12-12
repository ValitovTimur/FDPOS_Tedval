import { chooseScope, openScope, readFrame } from "./usb-display.mjs";
import { toImageData } from "./lcd.mjs";

const connect = document.querySelector("#connect");
const transport = document.querySelector("#transport");
const capture = document.querySelector("#capture");
const disconnect = document.querySelector("#disconnect");
const status = document.querySelector("#status");
const metrics = document.querySelector("#metrics");
const placeholder = document.querySelector("#placeholder");
const screen = document.querySelector("#screen");
const ctx = screen.getContext("2d", { alpha: false });
let current = null;
let selecting = false;
let closing = false;
let frameNumber = 0;
const setup = "On the scope, choose System → USB connect → Screen Mirroring and Control.";

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function buttons() {
  connect.disabled = !navigator.usb || !window.isSecureContext || selecting || closing || !!current;
  capture.disabled = !current?.ready || current.busy;
  disconnect.disabled = !current?.ready;
  transport.disabled = !current?.link?.bulkEndpoint || !current.ready || current.busy;
}

async function endSession(session, reason, error = false) {
  if (current !== session) return;
  current = null;
  if (session.link) session.link.cancelled = true;
  closing = true;
  buttons();
  message(reason, error);
  try {
    if (session.device.opened) await session.device.close();
  } catch {
    // The device may have been unplugged during a transfer.
  } finally {
    closing = false;
    buttons();
  }
}

function transferError(error) {
  if (error.name === "NotFoundError") return "No scope selected. " + setup;
  if (error.name === "SecurityError") return "The browser denied USB access. Open this page directly in Chrome or Edge and allow the device.";
  if (["NetworkError", "InvalidStateError"].includes(error.name)) {
    return "USB connection unavailable. Check the cable, close other USB viewers and reconnect. " + setup;
  }
  return error.message || "USB transfer failed.";
}

connect.addEventListener("click", async () => {
  if (selecting || current || closing) return;
  selecting = true;
  buttons();
  message("Choose the oscilloscope in the browser’s USB picker.");
  let session;
  try {
    const device = await chooseScope(navigator.usb);
    session = { device, ready: false, busy: false };
    current = session;
    message("Opening the oscilloscope display interface…");
    session.link = await openScope(device);
    if (current !== session) return;
    session.ready = true;
    transport.value = session.link.bulkEndpoint ? "bulk" : "ep0";
    frameNumber = 0;
    metrics.textContent = "";
    ctx.clearRect(0, 0, screen.width, screen.height);
    placeholder.hidden = false;
    message("Connected. Open the view you want on the scope, then choose Get frame.");
  } catch (error) {
    if (session) await endSession(session, transferError(error), true);
    else message(transferError(error), error.name !== "NotFoundError");
  } finally {
    selecting = false;
    buttons();
  }
});

capture.addEventListener("click", async () => {
  const session = current;
  if (!session?.ready || session.busy) return;
  session.busy = true;
  buttons();
  message("Receiving a snapshot…");
  const path = transport.value;
  const started = performance.now();
  try {
    const frame = await readFrame(session.link, path);
    if (current !== session) return;
    const seconds = Math.max(.001, (performance.now() - started) / 1000);
    ctx.putImageData(toImageData(frame), 0, 0);
    placeholder.hidden = true;
    frameNumber++;
    const rate = (frame.byteLength / seconds / 1e6).toFixed(2);
    metrics.textContent = [`Frame ${frameNumber}`, session.link.speed, path === "bulk" ? "Bulk IN" : "EP0",
      `${seconds.toFixed(2)} s`, `${rate} MB/s`].filter(Boolean).join(" · ");
    message("Snapshot received. Choose Get frame to update the display.");
  } catch (error) {
    await endSession(session, transferError(error), true);
  } finally {
    session.busy = false;
    buttons();
  }
});

disconnect.addEventListener("click", () => {
  if (current) void endSession(current, "Disconnected. Connect to start another session.");
});
if (navigator.usb && window.isSecureContext) {
  navigator.usb.addEventListener("disconnect", event => {
    if (current && current.device === event.device) {
      void endSession(current, "Oscilloscope disconnected. Reconnect the cable and select Connect.", true);
    }
  });
  message(setup);
} else if (!window.isSecureContext) {
  message("Open this page over HTTPS or serve it from localhost to use USB.", true);
} else {
  message("This browser does not support WebUSB. Open the viewer in desktop Chrome or Edge.", true);
}
buttons();
