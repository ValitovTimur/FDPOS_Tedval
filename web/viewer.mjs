import { chooseScope, openScope, readFrame, sendTouch } from "./usb-display.mjs";
import { ScopeTouch } from "./touch.mjs";
import { toImageData } from "./lcd.mjs";

const connect = document.querySelector("#connect");
const transport = document.querySelector("#transport");
const capture = document.querySelector("#capture");
const stream = document.querySelector("#stream");
const fps = document.querySelector("#fps");
const disconnect = document.querySelector("#disconnect");
const status = document.querySelector("#status");
const metrics = document.querySelector("#metrics");
const placeholder = document.querySelector("#placeholder");
const screen = document.querySelector("#screen");
const ctx = screen.getContext("2d", { alpha: false });
const pixels = ctx.createImageData(screen.width, screen.height);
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
  stream.textContent = current?.stream ? "Stop stream" : "Start stream";
  stream.disabled = !current?.ready || !current.link.bulkEndpoint || transport.value !== "bulk" ||
    (current.busy && !current.stream);
}

async function endSession(session, reason, error = false) {
  if (current !== session) return;
  stopStream(session);
  current = null;
  const release = session.touch?.close();
  closing = true;
  buttons();
  message(reason, error);
  try {
    if (release) {
      // Give a queued CANCEL a chance to reach a connected scope. A removed
      // device or a stalled control read must still close the session promptly.
      let timer;
      try {
        await Promise.race([release, new Promise(resolve => { timer = setTimeout(resolve, 200); })]);
      } finally { clearTimeout(timer); }
    }
    if (session.link) session.link.cancelled = true;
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
    if (session.link.touch) {
      session.touch = new ScopeTouch(screen, (phase, point) => sendTouch(session.link, phase, point),
        error => { void endSession(session, transferError(error), true); });
    }
    session.ready = true;
    transport.value = session.link.bulkEndpoint ? "bulk" : "ep0";
    frameNumber = 0;
    metrics.textContent = "";
    ctx.clearRect(0, 0, screen.width, screen.height);
    placeholder.hidden = false;
    message(session.link.bulkEndpoint
      ? "Connected. Choose Start stream or Get frame."
      : "Connected. Choose Get frame to capture the scope display.");
  } catch (error) {
    if (session) await endSession(session, transferError(error), true);
    else message(transferError(error), error.name !== "NotFoundError");
  } finally {
    selecting = false;
    buttons();
  }
});

function stopStream(session) {
  const run = session.stream;
  if (!run) return;
  session.stream = null;
  session.touch?.setLive(false);
  clearInterval(run.fpsTimer);
  run.cancelPaint?.();
  fps.hidden = true;
  fps.textContent = "";
  buttons();
}

function nextPaint(run) {
  return new Promise(resolve => {
    const id = requestAnimationFrame(() => {
      run.cancelPaint = null;
      resolve();
    });
    run.cancelPaint = () => {
      cancelAnimationFrame(id);
      run.cancelPaint = null;
      resolve();
    };
  });
}

async function drawFrame(session, path, run) {
  const started = performance.now();
  const frame = await readFrame(session.link, path);
  const seconds = Math.max(.001, (performance.now() - started) / 1000);
  if (current !== session || (run && session.stream !== run)) return;
  toImageData(frame, pixels);
  if (run) {
    await nextPaint(run);
    if (session.stream !== run) return;
  }
  ctx.putImageData(pixels, 0, 0);
  if (run) {
    run.drawn++;
    session.touch?.setLive(true);
  }
  placeholder.hidden = true;
  frameNumber++;
  const rate = (frame.byteLength / seconds / 1e6).toFixed(2);
  metrics.textContent = [`Frame ${frameNumber}`, session.link.speed, path === "bulk" ? "Bulk IN" : "EP0",
    `${seconds.toFixed(2)} s`, `${rate} MB/s`].filter(Boolean).join(" · ");
}

async function captureFrames(session, path, run) {
  session.busy = true;
  buttons();
  try {
    do {
      await drawFrame(session, path, run);
    } while (run && session.stream === run);
    if (!run && current === session) message("Snapshot received. Choose Get frame to update the display.");
  } catch (error) {
    await endSession(session, transferError(error), true);
  } finally {
    session.busy = false;
    buttons();
  }
}

capture.addEventListener("click", () => {
  if (!current?.ready || current.busy) return;
  message("Receiving a snapshot…");
  void captureFrames(current, transport.value, null);
});

stream.addEventListener("click", () => {
  const session = current;
  if (!session?.ready) return;
  if (session.stream) {
    stopStream(session);
    message("Stream stopped.");
    return;
  }
  if (session.busy || !session.link.bulkEndpoint || transport.value !== "bulk" || document.hidden) return;
  const run = { drawn: 0, since: performance.now(), cancelPaint: null };
  session.stream = run;
  fps.hidden = false;
  fps.textContent = "— FPS";
  // A slow read or stalled bus must count toward elapsed time, even with no new frames.
  run.fpsTimer = setInterval(() => {
    const now = performance.now();
    fps.textContent = `${(run.drawn * 1000 / (now - run.since)).toFixed(1)} FPS`;
    run.drawn = 0;
    run.since = now;
  }, 1000);
  message(session.touch ? "Streaming over Bulk IN. Click, drag or hold on the scope display."
    : "Streaming over Bulk IN. Mouse control requires firmware v0.2.4 or later.");
  void captureFrames(session, "bulk", run);
});

transport.addEventListener("change", buttons);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && current?.stream) {
    stopStream(current);
    message("Stream stopped because the viewer tab was hidden.");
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
