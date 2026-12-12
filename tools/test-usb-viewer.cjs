// Exercise the real WebUSB client with a simulated device in desktop Edge.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

function installTestDevice() {
  const alt = { alternateSetting: 0, interfaceClass: 255, interfaceSubclass: 70, interfaceProtocol: 1 };
  const iface = { interfaceNumber: 0, alternate: alt, alternates: [alt] };
  const config = { configurationValue: 1, interfaces: [iface] };
  const usb = new EventTarget();
  const width = 1022, height = 600, frameBytes = width * height * 2;
  const pixels = new Uint16Array(width * height);
  pixels[0] = 0xf800;
  pixels[width - 1] = 0x07e0;
  pixels[pixels.length - width] = 0x001f;
  pixels[pixels.length - 1] = 0xffff;
  const test = { mode: "valid", version: 1, requests: [], bulkReads: [], lastChunk: null, armed: false };
  function ok(bytes) {
    // Nonzero byteOffset catches clients interpreting an entire backing store.
    const wrapped = new Uint8Array(bytes.length + 3);
    wrapped.set(bytes, 2);
    return { status: "ok", data: new DataView(wrapped.buffer, 2, bytes.length) };
  }
  const device = {
    vendorId: 0x1209, productId: 1, configurations: [config], opened: false,
    async open() { this.opened = true; },
    async selectConfiguration(value) {
      if (value !== 1) throw Error("Unexpected configuration");
      this.configuration = config;
    },
    async claimInterface(n) { if (n !== 0) throw Error("Unexpected interface"); },
    async close() {
      this.opened = false;
      test.frameOpen = false;
      if (test.rejectPending) test.rejectPending(new DOMException("Device removed", "NetworkError"));
      test.rejectPending = null;
    },
    async controlTransferIn(setup, length) {
      const { request, value, recipient, requestType, index } = setup;
      if (!this.opened || recipient !== "interface" || requestType !== "vendor" || index !== 0) {
        throw Error("Invalid control request");
      }
      test.requests.push(request);
      if (request === 0x40 && !value && length === 16) {
        const info = new Uint8Array(16);
        info.set([70,68,83,83,test.version,1]);
        const view = new DataView(info.buffer);
        view.setUint16(6, test.mode === "wrong-format" ? 600 : width, true);
        view.setUint16(8, height, true);
        view.setUint16(10, 4096, true);
        view.setUint32(12, frameBytes, true);
        return ok(info);
      }
      if (request === 0x41 && !value && length === 4) {
        if (test.frameOpen) throw Error("Concurrent snapshot requests");
        test.frameOpen = true;
        return ok([7,1,3,0]);
      }
      if (request === 0x42 && value === 7 && length === 4) return ok([7,2,3,0]);
      if (request === 0x44 && value === 7 && length === 4) {
        test.armed = false;
        test.frameOpen = false;
        return ok([7,0,3,0]);
      }
      if (request === 0x45 && test.version === 2 && value === 7 && length === 4) {
        test.armed = true;
        return ok([7,2,3,0]);
      }
      if (request === 0x43 && (value >>> 9) === 7) {
        const chunk = value & 511;
        const offset = chunk * 4096;
        if (length !== Math.min(4096, frameBytes - offset)) throw Error("Wrong chunk size");
        test.lastChunk = [chunk, length];
        if (test.mode === "stalled") return new Promise((_, reject) => { test.rejectPending = reject; });
        if (test.mode === "short" && chunk === 12) return ok([0,0]);
        return ok(new Uint8Array(pixels.buffer, offset, length));
      }
      throw Error("Unexpected request");
    },
    async transferIn(endpoint, length) {
      if (!this.opened || !test.armed || endpoint !== 1 || length !== frameBytes) throw Error("Unexpected Bulk IN read");
      test.bulkReads.push(length);
      if (test.mode === "gated") {
        // Only the test can complete this read. Each release changes a visible pixel.
        try {
          await new Promise((resolve, reject) => {
            test.deliverFrame = resolve;
            test.rejectPending = reject;
          });
          pixels[0] = ((++test.frameColor % 30) + 1) << 11;
          return ok(new Uint8Array(pixels.buffer));
        } finally {
          test.deliverFrame = null;
          test.rejectPending = null;
        }
      }
      if (test.mode === "stalled") return new Promise((_, reject) => { test.rejectPending = reject; });
      if (test.mode === "short") return ok([0,0]);
      return ok(new Uint8Array(pixels.buffer));
    },
  };
  usb.requestDevice = async options => {
    test.filters = options.filters;
    alt.endpoints = test.version === 2 && test.mode !== "missing-endpoint"
      ? [{ direction: "in", type: "bulk", endpointNumber: 1, packetSize: 512 }] : [];
    if (test.mode === "cancel") throw new DOMException("Cancelled", "NotFoundError");
    return device;
  };
  Object.defineProperty(navigator, "usb", { value: usb });
  test.unplug = () => {
    const event = new Event("disconnect");
    Object.defineProperty(event, "device", { value: device });
    usb.dispatchEvent(event);
  };
  test.frameColor = 0;
  window.testUSB = test;
}

async function loadViewer(page) {
  const types = { html: "text/html", css: "text/css", mjs: "text/javascript" };
  await page.route("http://127.0.0.1:8765/**", async route => {
    const name = new URL(route.request().url()).pathname.slice(1) || "index.html";
    const ext = name.split(".").pop();
    if (name.includes("/") || !types[ext]) return route.fulfill({ status: 404 });
    await route.fulfill({ contentType: types[ext], body: await fs.readFile(path.join(project, "web", name)) });
  });
  await page.goto("http://127.0.0.1:8765/");
}

async function checkLiveStream(page) {
  const stream = page.locator("#stream");
  const capture = page.locator("#capture");
  const transport = page.locator("#transport");
  const connect = page.locator("#connect");
  const waitForRead = () => page.waitForFunction(() => !!testUSB.deliverFrame);
  const counters = () => page.evaluate(() => ({
    reads: testUSB.bulkReads.length,
    paints: testUSB.paints.length,
    pixel: Array.from(document.querySelector("#screen").getContext("2d").getImageData(0,0,1,1).data)
  }));
  await page.evaluate(() => {
    testUSB.mode = "gated";
    testUSB.requests = [];
    testUSB.bulkReads = [];
    testUSB.paints = [];
    const ctx = document.querySelector("#screen").getContext("2d");
    const put = ctx.putImageData.bind(ctx);
    ctx.putImageData = (...args) => {
      put(...args);
      testUSB.paints.push(ctx.getImageData(0,0,1,1).data[0]);
    };
    testUSB.rates = [];
    new MutationObserver(() => {
      const match = document.querySelector("#fps").textContent.match(/([\d.]+)\s*FPS/i);
      if (match) testUSB.rates.push({ rate: Number(match[1]), paints: testUSB.paints.length });
    }).observe(document.querySelector("#fps"), { childList: true, subtree: true, characterData: true });
  });
  assert.equal(await stream.isEnabled(), true);
  await stream.click();
  await waitForRead();
  assert.equal(await capture.isDisabled(), true);
  assert.equal(await transport.isDisabled(), true);
  for (let frame=1; frame<=3; ++frame) {
    await page.evaluate(() => testUSB.deliverFrame());
    await page.waitForFunction(n => testUSB.paints.length === n,frame);
    await waitForRead();
  }
  assert.equal(await page.evaluate(() => new Set(testUSB.paints).size),3);
  // Exactly three completed camera frames. Monitor refreshes and pending USB
  // reads cannot add to the first positive FPS sample; a later stalled window is zero.
  await page.waitForFunction(() => testUSB.rates.some(x => x.rate > 0));
  const sample = await page.evaluate(() => testUSB.rates.find(x => x.rate > 0));
  assert.ok(sample.rate <= sample.paints + 1, JSON.stringify(sample));
  await page.waitForFunction(() => testUSB.rates.at(-1)?.rate === 0);
  const last = await counters();
  assert.equal(last.paints,3);
  assert.equal(last.reads,4);
  await stream.click();
  assert.equal(await capture.isDisabled(), true);
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => !document.querySelector("#capture").disabled);
  assert.deepEqual(await counters(),last,"Late Bulk completion after stop changed the picture or started a new read");
  const sequence = await page.evaluate(() => testUSB.requests);
  assert.deepEqual(sequence,Array.from({ length:4 },() => [0x41,0x42,0x45,0x44]).flat());
  assert.equal(await transport.isEnabled(),true);
  assert.equal(await stream.isEnabled(),true);

  await stream.click();
  await waitForRead();
  await page.evaluate(() => testUSB.unplug());
  await page.waitForFunction(() => !document.querySelector("#connect").disabled);
  assert.deepEqual(await counters(),{ ...last, reads:5 });
  assert.equal(await stream.isDisabled(),true);
  await connect.click();
  await page.waitForFunction(() => !document.querySelector("#stream").disabled);
  assert.equal(await page.evaluate(() => testUSB.bulkReads.length),5,"Reconnecting started a stream without a click");
  await stream.click();
  await waitForRead();
  await page.evaluate(() => { testUSB.mode = "short"; testUSB.deliverFrame(); });
  await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Incomplete USB reply"));
  assert.equal((await counters()).paints,4,"Short transfer painted a partial frame");
  assert.equal(await stream.isDisabled(),true);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--no-first-run"]
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(installTestDevice);
    await loadViewer(page);
    const connect = page.locator("#connect");
    const capture = page.locator("#capture");
    const stream = page.locator("#stream");
    const disconnect = page.locator("#disconnect");
    const transport = page.locator("#transport");
    const setMode = mode => page.evaluate(m => { window.testUSB.mode = m; }, mode);
    const status = text => page.waitForFunction(t => document.querySelector("#status").textContent.includes(t), text);
    await setMode("cancel"); await connect.click(); await status("No scope selected");
    await setMode("wrong-format"); await connect.click(); await status("Unsupported scope display format");
    assert.equal(await capture.isDisabled(), true);
    await setMode("valid"); await connect.click(); await status("Connected.");
    assert.equal(await transport.inputValue(), "ep0");
    assert.equal(await stream.isDisabled(), true);
    assert.equal(await transport.isDisabled(), true);
    await capture.click(); await status("Snapshot received");
    const readback = await page.evaluate(() => {
      const ctx = document.querySelector("#screen").getContext("2d");
      const at = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return { filters: testUSB.filters, last: testUSB.lastChunk, rgb: [
        at(0,0), at(1021,0), at(0,599), at(1021,599)
      ], end: testUSB.requests.at(-1), reads: testUSB.requests.filter(n => n === 0x43).length };
    });
    assert.deepEqual(readback, { filters: [{vendorId:0x1209,productId:1}], last:[299,1696],
      rgb:[[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,255,255]], end:0x44, reads:300 });
    assert.match(await page.locator("#metrics").innerText(), /Frame 1.*USB High Speed.*EP0.*MB\/s/);
    await setMode("short"); await capture.click(); await status("Incomplete USB reply");
    assert.equal(await capture.isDisabled(), true);
    assert.equal(await page.evaluate(() => testUSB.requests.at(-1)), 0x44);
    assert.match(await page.locator("#metrics").innerText(), /Frame 1/);
    await setMode("stalled"); await connect.click(); await status("Connected."); await capture.click();
    await page.waitForFunction(() => !!testUSB.rejectPending);
    await page.evaluate(() => testUSB.unplug());
    await status("Oscilloscope disconnected"); assert.equal(await capture.isDisabled(), true);
    await connect.click(); await status("Connected."); await capture.click();
    await page.waitForFunction(() => !!testUSB.rejectPending);
    await disconnect.click(); await status("Disconnected."); assert.equal(await capture.isDisabled(), true);
    await setMode("valid"); await connect.click(); await status("Connected.");
    await capture.click(); await status("Snapshot received");
    await disconnect.click(); await status("Disconnected."); assert.equal(await capture.isDisabled(), true);
    await page.evaluate(() => { testUSB.version = 2; });
    await setMode("missing-endpoint"); await connect.click(); await status("did not expose a Bulk IN endpoint");
    await setMode("valid"); await connect.click(); await status("Connected.");
    assert.equal(await transport.inputValue(), "bulk");
    assert.equal(await transport.isEnabled(), true);
    await page.evaluate(() => { testUSB.requests = []; });
    await capture.click(); await status("Snapshot received");
    assert.deepEqual(await page.evaluate(() => testUSB.requests), [0x41,0x42,0x45,0x44]);
    assert.deepEqual(await page.evaluate(() => testUSB.bulkReads), [1226400]);
    assert.match(await page.locator("#metrics").innerText(), /Frame 1.*USB High Speed.*Bulk IN.*MB\/s/);
    const bulkPng = await page.locator("#screen").evaluate(el => el.toDataURL());
    await transport.selectOption("ep0");
    assert.equal(await stream.isDisabled(), true);
    await capture.click(); await status("Snapshot received");
    assert.equal(await page.locator("#screen").evaluate(el => el.toDataURL()), bulkPng);
    assert.equal(await page.evaluate(() => testUSB.requests.filter(n => n === 0x43).length), 300);
    assert.match(await page.locator("#metrics").innerText(), /Frame 2.*USB High Speed.*EP0.*MB\/s/);

    await transport.selectOption("bulk"); await setMode("short"); await capture.click(); await status("Incomplete USB reply");
    assert.equal(await capture.isDisabled(), true);
    assert.equal(await page.evaluate(() => testUSB.requests.at(-1)), 0x44);
    assert.equal(await page.locator("#screen").evaluate(el => el.toDataURL()), bulkPng);
    assert.match(await page.locator("#metrics").innerText(), /Frame 2.*EP0/);
    await setMode("stalled"); await connect.click(); await status("Connected."); await capture.click();
    await page.waitForFunction(() => !!testUSB.rejectPending);
    assert.equal(await transport.isDisabled(), true);
    await disconnect.click(); await status("Disconnected.");
    await setMode("valid"); await connect.click(); await status("Connected."); await capture.click(); await status("Snapshot received");
    assert.match(await page.locator("#metrics").innerText(), /Frame 1.*Bulk IN/);
    await checkLiveStream(page);
    assert.deepEqual(errors, []);
    console.log("WebUSB viewer passed · v1 EP0, v2 Bulk IN and EP0, identical RGB565, continuous frames, displayed FPS, stalled reads, stop and reconnect");
  } finally { await browser.close(); }
}
module.exports = { loadViewer };
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
