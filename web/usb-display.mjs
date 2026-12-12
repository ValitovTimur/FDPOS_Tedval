import { FRAME_BYTES, HEIGHT, WIDTH } from "./lcd.mjs";

const DEVICE = { vendorId: 0x1209, productId: 0x0001 };
const INFO = 0x40, BEGIN = 0x41, STATUS = 0x42, READ = 0x43, END = 0x44;
const CHUNK = 4096;

export function chooseScope(usb) {
  return usb.requestDevice({ filters: [DEVICE] });
}

async function control(link, request, value, length) {
  if (link.cancelled) throw new DOMException("Display session closed", "AbortError");
  const setup = { requestType: "vendor", recipient: "interface", index: 0, request, value };
  let timer;
  try {
    const result = await Promise.race([
      link.device.controlTransferIn(setup, length),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          link.timedOut = true;
          reject(new Error("USB transfer timed out. Reconnect and request a new frame."));
        }, 5000);
      })
    ]);
    if (result.status !== "ok" || result.data?.byteLength !== length) {
      throw new Error(`Incomplete USB reply (request 0x${request.toString(16)}, ${result.status}). Reconnect and try again.`);
    }
    return result.data;
  } finally {
    clearTimeout(timer);
  }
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
  if (info.getUint32(0, false) !== 0x46445353 || info.getUint8(4) !== 1 ||
      info.getUint8(5) !== 1 || info.getUint16(6, true) !== WIDTH ||
      info.getUint16(8, true) !== HEIGHT || info.getUint16(10, true) !== CHUNK ||
      info.getUint32(12, true) !== FRAME_BYTES) {
    throw new Error("Unsupported scope display format. Use the viewer bundled with this firmware.");
  }
  return link;
}

function snapshotState(reply, token) {
  const returnedToken = reply.getUint8(0);
  const state = reply.getUint8(1);
  if (!returnedToken || returnedToken > 127 || (token !== undefined && token !== returnedToken) ||
      (state !== 1 && state !== 2)) {
    throw new Error("The oscilloscope could not prepare this snapshot. Reconnect and try again.");
  }
  const speed = { 2: "USB Full Speed", 3: "USB High Speed" }[reply.getUint8(2)];
  return { token: returnedToken, ready: state === 2, speed };
}

export async function readFrame(link) {
  const started = snapshotState(await control(link, BEGIN, 0, 4));
  const { token } = started;
  try {
    let response = started;
    const until = performance.now() + 5000;
    while (!response.ready) {
      if (performance.now() > until) throw new Error("The scope did not finish preparing the snapshot.");
      await new Promise(resolve => setTimeout(resolve, 20));
      response = snapshotState(await control(link, STATUS, token, 4), token);
    }
    link.speed = response.speed;
    const pixels = new Uint8Array(FRAME_BYTES);
    for (let offset = 0; offset < pixels.length; offset += CHUNK) {
      const length = Math.min(CHUNK, pixels.length - offset);
      const value = (token << 9) | (offset / CHUNK);
      const reply = await control(link, READ, value, length);
      pixels.set(new Uint8Array(reply.buffer, reply.byteOffset, reply.byteLength), offset);
    }
    return pixels;
  } finally {
    // A timed-out WebUSB request can still be in flight. Closing the device
    // from the UI cancels it. Otherwise release even a partially read frame.
    if (link.device.opened && !link.timedOut && !link.cancelled) await control(link, END, token, 4);
  }
}
