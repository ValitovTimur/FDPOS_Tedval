import { chooseScope, openScope, readFrameData, measureIdleCadence, sendTouch } from "./usb-display.mjs?v=9db25eeb2822";
import { ScopeTouch } from "./touch.mjs";
import { toImageData } from "./lcd.mjs";
import { FunctionFeedback } from "./function-feedback.mjs";

const connect = document.querySelector("#connect");
const transport = document.querySelector("#transport");
const capture = document.querySelector("#capture");
const stream = document.querySelector("#stream");
const fps = document.querySelector("#fps");
const prepare = document.querySelector("#prepare");
const prepResult = document.querySelector("#prep-result");
const disconnect = document.querySelector("#disconnect");
const status = document.querySelector("#status");
const metrics = document.querySelector("#metrics");
const placeholder = document.querySelector("#placeholder");
const screen = document.querySelector("#screen");
const debug = document.querySelector("#debug");
const fit = document.querySelector("#fullscreen");
const ctx = screen.getContext("2d", { alpha: false });
const pixels = ctx.createImageData(screen.width, screen.height);
const baseline = new URLSearchParams(location.search).get("baseline") === "1";
const modeName = baseline ? "Baseline" : "Fast";
const timingOutput = document.querySelector("#timing");
const feedback = new FunctionFeedback(screen, document.querySelector("#feedback"));
let current = null;
let selecting = false;
let closing = false;
let frameNumber = 0;
const labels = { bulk: "Bulk IN · Raw", lossless: "Bulk IN · Lossless", ep0: "EP0" };
const formatBytes = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const summaries = { bulk: document.querySelector("#summary-bulk"), lossless: document.querySelector("#summary-lossless") };
const setup = "On the scope, choose System → USB connect → Screen Mirroring and Control.";

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function defaultTransport(link) {
  if (link.lossless) return "lossless";
  return link.bulkEndpoint ? "bulk" : "ep0";
}

function updateFitSampling() {
  const width = screen.parentElement.getBoundingClientRect().width * window.devicePixelRatio;
  const multiple = Math.round(width / screen.width);
  screen.classList.toggle("integer-scale", multiple > 0 && Math.abs(width - multiple * screen.width) < 0.1);
}

// CSS pixels can span several display pixels at desktop zoom or OS scaling.
let lcdPixelRatio;
function followDisplayScale() {
  const ratio = window.devicePixelRatio;
  if (ratio === lcdPixelRatio) return;
  lcdPixelRatio = ratio;
  document.documentElement.style.setProperty("--native-lcd-width", (screen.width / ratio) + "px");
  document.documentElement.style.setProperty("--native-lcd-scale", 1 / ratio);
  updateFitSampling();
}
followDisplayScale();
window.addEventListener("resize", followDisplayScale);
// Chromium can change DPR without resizing the viewport or firing a media-query
// event. A stopped frame needs this check too. No layout is read for an unchanged DPR.
setInterval(() => { if (!document.hidden) followDisplayScale(); }, 1000);
new ResizeObserver(updateFitSampling).observe(screen.parentElement);

function setWindowFit(enabled) {
  document.body.classList.toggle("window-fit", enabled);
  fit.setAttribute("aria-pressed", String(enabled));
  fit.textContent = enabled ? "Exit window fit" : "Fit to window";
}

fit.addEventListener("click", () => setWindowFit(!document.body.classList.contains("window-fit")));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("window-fit")) {
    setWindowFit(false);
    fit.focus({preventScroll: true});
  }
});

function buttons() {
  connect.disabled = !navigator.usb || !window.isSecureContext || selecting || closing || !!current;
  capture.disabled = !current?.ready || current.busy;
  prepare.disabled = !debug.checked || !current?.ready || !current.link.lossless || (current.busy && !current.preparation);
  prepare.textContent = current?.preparation ? "Cancel comparison" : "Compare preparation";
  disconnect.disabled = !current?.ready;
  transport.disabled = !debug.checked || !current?.link?.bulkEndpoint || !current.ready || current.busy;
  stream.textContent = current?.stream ? "Stop stream" : "Start stream";
  transport.querySelector('option[value="lossless"]').disabled = !current?.link?.lossless;
  stream.disabled = !current?.ready || !current.link.bulkEndpoint || transport.value === "ep0" ||
    (current.busy && !current.stream);
}

async function endSession(session, reason, error = false) {
  if (current !== session) return;
  stopStream(session);
  session.captureController?.abort();
  const preparation = session.preparation;
  preparation?.controller.abort();
  current = null;
  const release = session.touch?.close();
  closing = true;
  buttons();
  message(reason, error);
  try {
    if (release || preparation) {
      // Give a queued CANCEL a chance to reach a connected scope. A removed
      // device or a stalled control read must still close the session promptly.
      let timer;
      try {
        await Promise.race([Promise.allSettled([release, preparation?.done]), new Promise(resolve => { timer = setTimeout(resolve, 250); })]);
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
    transport.value = defaultTransport(session.link);
    frameNumber = 0;
    metrics.textContent = "";
    prepResult.textContent = "";
    timingOutput.textContent = "";
    for (const row of Object.values(summaries)) { row.hidden = true; row.textContent = ""; }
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

function showAverage(run, now) {
  const row = summaries[run.path];
  const elapsed = Math.max(.001, (now - run.started) / 1000);
  const bytes = run.frames ? formatBytes.format(run.bytes / run.frames) : "—";
  row.textContent = `${labels[run.path]} · ${run.frames} frames in ${elapsed.toFixed(1)} s · ${(run.frames / elapsed).toFixed(1)} FPS avg · ${bytes} B/frame avg`;
  row.hidden = false;
}

const samplesKept = 2048;

function recordTiming(run, stages, submitted) {
  if (run.lastSubmit !== undefined) {
    run.intervals[(run.frames - 2) % samplesKept] = submitted - run.lastSubmit;
  }
  run.lastSubmit = submitted;
  for (const name of Object.keys(run.stageTotals)) run.stageTotals[name] += stages[name];
}

function showTiming(run) {
  if (!run.frames) { timingOutput.textContent = ""; return; }
  const sorted = run.intervals.slice().sort((a,b) => a-b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(1);
  const gap = sorted.length ? `p50 ${percentile(.5)} ms · p95 ${percentile(.95)} ms (${sorted.length} intervals)` : "waiting for a second frame";
  const stage = name => (run.stageTotals[name] / run.frames).toFixed(1);
  timingOutput.textContent = `${modeName} · Canvas intervals · ${gap}
Stage means (ms) · Ready ${stage("ready")} · Controls ${stage("controls")} · USB Bulk ${stage("bulk")} · RLE decode ${stage("decode")} · RGB conversion ${stage("rgb")} · Paint wait ${stage("wait")} · Canvas ${stage("canvas")}`;
}

function beginDiagnostics(run) {
  run.stats = {
    path: transport.value, started: performance.now(), frames: 0, bytes: 0, intervals: [],
    stageTotals: {ready: 0, controls: 0, bulk: 0, decode: 0, rgb: 0, wait: 0, canvas: 0}
  };
  timingOutput.textContent = "";
  feedback.setActive(true);
  showAverage(run.stats, run.stats.started);
}

function endDiagnostics(run) {
  if (!run.stats) return;
  showAverage(run.stats, performance.now());
  showTiming(run.stats);
  run.stats = null;
  feedback.setActive(false);
}

function stopStream(session) {
  const run = session.stream;
  if (!run) return;
  session.stream = null;
  session.captureController?.abort();
  endDiagnostics(run);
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

async function drawFrame(session, path, run, signal) {
  const started = performance.now();
  const stats = run?.stats;
  const timing = stats ? {} : undefined;
  const waitForPaint = !!(stats && baseline);
  const frame = await readFrameData(session.link, path, {
    fast: !!run && !waitForPaint, timing, signal, nextUpdate: !!run?.frames,
    onWaiting() {
      if (current !== session || signal.aborted) return;
      if (run) {
        run.waiting = true;
        showStreamStatus(session);
      } else {
        message("Connected. Waiting for the scope display to update…");
      }
    }
  });
  const received = performance.now();
  const seconds = Math.max(.001, (received - started) / 1000);
  if (current !== session || (run && session.stream !== run)) return;
  toImageData(frame.pixels, pixels);
  const converted = stats && performance.now();
  if (waitForPaint) {
    await nextPaint(run);
    if (session.stream !== run) return;
  }
  const painting = stats && performance.now();
  ctx.putImageData(pixels, 0, 0);
  if (run) {
    run.frames++;
    if (run.waiting) {
      run.waiting = false;
      showStreamStatus(session);
    }
    if (stats && stats === run.stats) {
      const submitted = performance.now();
      feedback.afterPaint(frame.pixels);
      stats.frames++;
      stats.bytes += frame.wireBytes;
      timing.controls = Math.max(0, received - started - timing.ready - timing.bulk - timing.decode);
      timing.rgb = converted - received;
      timing.wait = painting - converted;
      timing.canvas = submitted - painting;
      recordTiming(stats, timing, submitted);
    }
    session.touch?.setLive(true);
  }
  placeholder.hidden = true;
  frameNumber++;
  const rate = (frame.wireBytes / seconds / 1e6).toFixed(2);
  const encoding = path === "lossless" && !frame.compressed ? " (raw fallback)" : "";
  const ratio = (frame.pixels.length / frame.wireBytes).toFixed(2);
  metrics.textContent = [`Frame ${frameNumber}`, session.link.speed, labels[path] + encoding,
    `${formatBytes.format(frame.wireBytes)} B`, `${ratio}×`, `${seconds.toFixed(2)} s`, `${rate} MB/s`].filter(Boolean).join(" · ");
}

async function captureFrames(session, path, run) {
  const controller = new AbortController();
  session.captureController = controller;
  session.busy = true;
  buttons();
  try {
    do {
      await drawFrame(session, run ? transport.value : path, run, controller.signal);
    } while (run && session.stream === run);
    if (!run && current === session) message("Snapshot received. Choose Get frame to update the display.");
  } catch (error) {
    if (!(controller.signal.aborted && error.name === "AbortError")) {
      await endSession(session, transferError(error), true);
    }
  } finally {
    session.captureController = null;
    session.busy = false;
    buttons();
  }
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function summarizePreparation(name, samples) {
  const values = samples.map(sample => sample.hostMs).sort((a,b) => a-b);
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  const p95 = values[Math.ceil(values.length * .95) - 1];
  return `${name} · ${values.length} samples · mean ${mean(values).toFixed(1)} ms · p50 ${median.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms`;
}

function summarizeScope(name, samples, action) {
  const frames = samples.map(s => s.device).filter(Boolean);
  if (!frames.length) return `Scope ${name} · no device timing samples`;
  const intervals = frames.map(f => f.uiIntervalMs).filter(ms => ms !== null);
  const interval = intervals.length ? `${mean(intervals).toFixed(1)} ms (${intervals.length} intervals)` : "unavailable";
  return `Scope ${name} · ${frames.length} samples · mean wait ${mean(frames.map(f => f.waitMs)).toFixed(1)} ms · mean ${action} ${mean(frames.map(f => f.prepareMs)).toFixed(1)} ms · mean preceding UI interval ${interval}`;
}

function summarizeIdle({intervals, elapsedMs}) {
  if (!intervals || !elapsedMs) return "Scope UI without captures · insufficient UI updates or timer resolution";
  return `Scope UI without captures · ${intervals} intervals in ${elapsedMs} ms · mean ${(elapsedMs / intervals).toFixed(1)} ms · ${(1000 * intervals / elapsedMs).toFixed(1)} updates/s`;
}

async function comparePreparation(session, signal) {
  const raw = "bulk", lossless = "lossless";
  const samples = { bulk: [], lossless: [] };
  let idle;
  for (let group = 0; group <= 10; group++) {
    // One warm-up block followed by alternating BAAB / ABBA blocks. Both
    // modes occupy each position equally in the ten recorded blocks.
    const order = group % 2 ? [lossless,raw,raw,lossless] : [raw,lossless,lossless,raw];
    let hasTiming;
    for (const mode of order) {
      const timing = {};
      const hostMs = await readFrameData(session.link, mode, {preparationOnly: true, timing, signal});
      signal.throwIfAborted();
      hasTiming = !!timing.device;
      if (group > 0) samples[mode].push({hostMs, device: timing.device});
    }
    if (group === 0 && hasTiming) {
      message("Measuring oscilloscope UI updates without capture requests…");
      idle = await measureIdleCadence(session.link, signal);
    }
    message(`Comparing preparation · ${group * 4}/40 samples. Keep the current acquisition mode unchanged.`);
  }
  const lines = [
    "Request → READY on the PC · fixed 4 ms status polling",
    summarizePreparation("Raw", samples.bulk),
    summarizePreparation("Lossless", samples.lossless)
  ];
  if (idle) {
    lines.push(summarizeIdle(idle), summarizeScope("Raw", samples.bulk, "copy"),
      summarizeScope("Lossless", samples.lossless, "prepare"));
  } else {
    lines.push("Device timing requires firmware v0.2.6 or later.");
  }
  return lines.join("\n");
}

prepare.addEventListener("click", async () => {
  const session = current;
  if (!debug.checked || !session?.ready || !session.link.lossless) return;
  if (session.preparation) {
    session.preparation.controller.abort();
    return;
  }
  if (session.busy || document.hidden) return;
  const controller = new AbortController();
  const job = { controller };
  session.preparation = job;
  session.busy = true;
  buttons();
  prepResult.textContent = "";
  message("Warming up. Leave ACQ in its current state for this run.");
  try {
    job.done = comparePreparation(session, controller.signal);
    const result = await job.done;
    if (current === session && !controller.signal.aborted) {
      prepResult.textContent = result;
      message("Preparation comparison complete. Repeat with the other ACQ setting to compare Run and Stop.");
    }
  } catch (error) {
    if (current === session) {
      if (controller.signal.aborted && error.name === "AbortError") message("Preparation comparison canceled.");
      else await endSession(session, transferError(error), true);
    }
  } finally {
    session.preparation = null;
    session.busy = false;
    buttons();
  }
});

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
  if (session.busy || !session.link.bulkEndpoint || transport.value === "ep0" || document.hidden) return;
  const now = performance.now();
  const run = { since: now, frames: 0, previousFrames: 0, stats: null, cancelPaint: null };
  session.stream = run;
  if (debug.checked) beginDiagnostics(run);
  fps.hidden = false;
  fps.textContent = "— FPS";
  // A slow read or stalled bus must count toward elapsed time, even with no new frames.
  run.fpsTimer = setInterval(() => {
    const now = performance.now();
    fps.textContent = `${((run.frames - run.previousFrames) * 1000 / (now - run.since)).toFixed(1)} FPS`;
    if (run.stats) {
      showAverage(run.stats, now);
      showTiming(run.stats);
    }
    run.previousFrames = run.frames;
    run.since = now;
  }, 1000);
  showStreamStatus(session);
  void captureFrames(session, transport.value, run);
});

function showStreamStatus(session) {
  if (session.stream?.waiting) {
    message("Stream active. Waiting for the scope display to update…");
    return;
  }
  const hint = session.touch ? "Click, drag or hold on the scope display." : "Mouse control requires firmware v0.2.4 or later.";
  message(`Streaming over ${labels[transport.value]}. ${hint}`);
}

debug.checked = false;
debug.addEventListener("change", () => {
  document.body.classList.toggle("debug-on", debug.checked);
  const session = current;
  if (!debug.checked) {
    if (session?.link) transport.value = defaultTransport(session.link);
    session?.preparation?.controller.abort();
  }
  if (session?.stream) {
    if (debug.checked) beginDiagnostics(session.stream);
    else endDiagnostics(session.stream);
    showStreamStatus(session);
  }
  buttons();
});

transport.addEventListener("change", buttons);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) current?.preparation?.controller.abort();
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
