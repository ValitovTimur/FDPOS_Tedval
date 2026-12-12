import { FRAME_BYTES, HEIGHT, WIDTH, decodeRle565 } from "./lcd.mjs";

const DEVICE = { vendorId: 0x1209, productId: 0x0001 };
const INFO = 0x40, BEGIN = 0x41, STATUS = 0x42, READ = 0x43, END = 0x44, START_BULK = 0x45;
const BEGIN_RLE = 0x46, META = 0x47, FRAME_TIMING = 0x48, UI_CLOCK = 0x49;
const CHUNK = 4096;

export function chooseScope(usb) {
  return usb.requestDevice({ filters: [DEVICE] });
}

async function receive(link, description, length, transfer, timeoutMs = 5000) {
  if (link.cancelled) throw new DOMException("Display session closed", "AbortError");
  let timer;
  try {
    const result = await Promise.race([
      transfer(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          link.timedOut = true;
          reject(new Error("USB transfer timed out. Reconnect and request a new frame."));
        }, timeoutMs);
      })
    ]);
    if (result.status !== "ok" || result.data?.byteLength !== length) {
      throw new Error(`Incomplete USB reply (${description}, ${result.status}, ${result.data?.byteLength ?? 0}/${length} bytes). Reconnect and try again.`);
    }
    return result.data;
  } finally {
    clearTimeout(timer);
  }
}

function control(link, request, value, length) {
  const setup = { requestType: "vendor", recipient: "interface", index: 0, request, value };
  return receive(link, `request 0x${request.toString(16)}`, length, () => link.device.controlTransferIn(setup, length));
}

export async function openScope(device) {
  // The test VID/PID is shared by other development hardware.
  const config = device.configurations.find(c => c.configurationValue === 1);
  const iface = config?.interfaces.find(i => i.interfaceNumber === 0);
  const alt = iface?.alternates.find(a => a.alternateSetting === 0);
  if (device.vendorId !== DEVICE.vendorId || device.productId !== DEVICE.productId ||
      alt?.interfaceClass !== 0xff || alt.interfaceSubclass !== 0x46 || alt.interfaceProtocol !== 1) {
    throw new Error("This device does not advertise the FDPOS screen interface. Select Screen Mirroring and Control on the scope.");
  }
  await device.open();
  if (device.configuration?.configurationValue !== 1) await device.selectConfiguration(1);
  await device.claimInterface(0);
  if (device.configuration.interfaces.find(i => i.interfaceNumber === 0).alternate.alternateSetting !== 0) {
    await device.selectAlternateInterface(0, 0);
  }
  const link = { device, timedOut: false, cancelled: false };
  const info = await control(link, INFO, 0, 16);
  const version = info.getUint8(4);
  if (info.getUint32(0, false) !== 0x46445353 || (version < 1 || version > 4) ||
      info.getUint8(5) !== 1 || info.getUint16(6, true) !== WIDTH ||
      info.getUint16(8, true) !== HEIGHT || info.getUint16(10, true) !== CHUNK ||
      info.getUint32(12, true) !== FRAME_BYTES) {
    throw new Error("Unsupported scope display format. Use the viewer bundled with this firmware.");
  }
  link.touch = version >= 3;
  link.lossless = version >= 4;
  if (version >= 2) {
    const ep = alt.endpoints?.find(e => e.direction === "in" && e.type === "bulk");
    if (!ep) throw new Error("The scope reported Bulk support but did not expose a Bulk IN endpoint. Reconnect the scope.");
    link.bulkEndpoint = ep.endpointNumber;
  }
  return link;
}

// Each contact update fits in a single EP0 setup. WinUSB keeps wIndex = 0 for interface 0.
export async function sendTouch(link, phase, { x, y }) {
  if (!link.touch || !Number.isInteger(phase) || phase < 0 || phase > 3 ||
      !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) {
    throw new Error("Invalid scope touch sample");
  }
  const reply = await control(link, 0x80 + (phase << 4) + (y >>> 6), ((y & 63) << 10) | x, 4);
  const status = reply.getUint8(0);
  if (status > 2) throw new Error("Invalid scope touch response");
  return status;
}

function snapshotState(reply, token) {
  const returnedToken = reply.getUint8(0);
  const state = reply.getUint8(1);
  if (!returnedToken || returnedToken > 127 || (token !== undefined && token !== returnedToken) ||
      (state !== 1 && state !== 2)) {
    throw new Error("The oscilloscope could not prepare this snapshot. Reconnect and try again.");
  }
  const speed = { 2: "USB Full Speed", 3: "USB High Speed" }[reply.getUint8(2)];
  const flags = reply.getUint8(3);
  return { token: returnedToken, ready: state === 2, speed, hasTiming: !!(flags & 1), idleCapture: !!(flags & 2) };
}

export async function readFrame(link, transport) {
  return (await readFrameData(link, transport)).pixels;
}

function waitForPoll(delay, signal) {
  if (!signal) return new Promise(resolve => setTimeout(resolve, delay));
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, delay);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

// Read two clock snapshots while the viewer holds no capture token. Differences
// are unsigned because both counters can roll over during the measurement.
export async function measureIdleCadence(link, signal) {
  const readClock = async () => {
    signal.throwIfAborted();
    const data = await control(link, UI_CLOCK, 0, 8);
    return { tick: data.getUint32(0, true), count: data.getUint32(4, true) };
  };
  // Let the UI finish the iteration containing the last warm-up capture.
  await waitForPoll(250, signal);
  const start = await readClock();
  await waitForPoll(1500, signal);
  const end = await readClock();
  return { intervals: (end.count - start.count) >>> 0, elapsedMs: (end.tick - start.tick) >>> 0 };
}

async function readFrameTiming(link, token) {
  const reply = await control(link, FRAME_TIMING, token, 16);
  const intervalValid = (reply.getUint8(1) & 1) !== 0;
  const interval = reply.getUint32(4, true);
  if (reply.getUint8(0) !== token || reply.getUint16(2, true) !== 0 || (!intervalValid && interval !== 0)) {
    throw new Error("Invalid oscilloscope frame timing reply.");
  }
  return {
    uiIntervalMs: intervalValid ? interval : null,
    waitMs: reply.getUint32(8, true),
    prepareMs: reply.getUint32(12, true)
  };
}

export async function readFrameData(link, transport = link.bulkEndpoint ? "bulk" : "ep0", {
  fast = false, timing, preparationOnly = false, nextUpdate = false, onWaiting, signal
} = {}) {
  const adaptive = transport === "lossless";
  if (transport !== "ep0" && !(link.bulkEndpoint && (transport === "bulk" || (adaptive && link.lossless)))) {
    throw new Error("This scope does not support the selected USB transfer.");
  }
  signal?.throwIfAborted();
  const requestedAt = performance.now();
  const value = nextUpdate && link.idleCapture ? 1 : 0;
  const started = snapshotState(await control(link, adaptive ? BEGIN_RLE : BEGIN, value, 4));
  link.idleCapture = started.idleCapture;
  const { token } = started;
  try {
    let response = started;
    while (!response.ready) {
      const elapsed = performance.now() - requestedAt;
      if (elapsed >= 1000 && onWaiting) {
        onWaiting();
        onWaiting = undefined;
      }
      // STATUS renews the token lease. A live scope can wait indefinitely for
      // a Normal trigger; each individual USB transfer still has a deadline.
      const delay = preparationOnly ? 4 : elapsed >= 1000 ? 50 : fast ? (elapsed < 32 ? 4 : elapsed < 120 ? 8 : 16) : 20;
      await waitForPoll(delay, signal);
      signal?.throwIfAborted();
      response = snapshotState(await control(link, STATUS, token, 4), token);
    }
    const readyMs = performance.now() - requestedAt;
    signal?.throwIfAborted();
    if (preparationOnly) {
      if (timing && response.hasTiming) timing.device = await readFrameTiming(link, token);
      return readyMs;
    }
    if (timing) timing.ready = readyMs;
    link.speed = response.speed;
    if (transport !== "ep0") {
      let wireBytes = FRAME_BYTES, compressed = false;
      if (adaptive) {
        const meta = await control(link, META, token, 8);
        const codec = meta.getUint8(1);
        wireBytes = meta.getUint32(4, true);
        if (meta.getUint8(0) !== token || meta.getUint16(2, true) !== 0 || codec > 1 ||
            (codec === 0 ? wireBytes !== FRAME_BYTES : wireBytes === 0 || wireBytes >= FRAME_BYTES)) {
          throw new Error("Invalid lossless frame metadata from the oscilloscope.");
        }
        compressed = codec === 1;
      }
      const bulk = snapshotState(await control(link, START_BULK, token, 4), token);
      if (!bulk.ready) throw new Error("The scope could not start the Bulk IN transfer.");
      const usbStarted = performance.now();
      const data = await receive(link, "Bulk IN", wireBytes,
        () => link.device.transferIn(link.bulkEndpoint, wireBytes), 10000);
      const usbCompleted = performance.now();
      const payload = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const pixels = compressed ? decodeRle565(payload) : payload;
      if (timing) {
        timing.bulk = usbCompleted - usbStarted;
        timing.decode = performance.now() - usbCompleted;
      }
      return { pixels, wireBytes, compressed };
    }
    const pixels = new Uint8Array(FRAME_BYTES);
    for (let offset = 0; offset < pixels.length; offset += CHUNK) {
      const length = Math.min(CHUNK, pixels.length - offset);
      const value = (token << 9) | (offset / CHUNK);
      const reply = await control(link, READ, value, length);
      pixels.set(new Uint8Array(reply.buffer, reply.byteOffset, reply.byteLength), offset);
    }
    return { pixels, wireBytes: pixels.length, compressed: false };
  } finally {
    // A timed-out WebUSB request can still be in flight. Closing the device
    // from the UI cancels it. Otherwise release even a partially read frame.
    if (link.device.opened && !link.timedOut && !link.cancelled) await control(link, END, token, 4);
  }
}
