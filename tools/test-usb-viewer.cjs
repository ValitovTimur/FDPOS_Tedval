// Exercise the real WebUSB client with a simulated device in desktop Edge.
"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const { PNG } = require(path.join(runtime, "playwright-core/lib/utilsBundle.js"));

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
  // A small reference producer for the four colored corners of the test LCD.
  // Single pixels use literals, the black background contains long runs.
  function packedFrame() {
    const bytes = [];
    for (let at = 0; at < pixels.length;) {
      const color = pixels[at];
      let count = 1;
      while (count < 128 && at + count < pixels.length && pixels[at + count] === color) count++;
      bytes.push((count === 1 ? 0 : 128) | (count - 1), color & 255, color >>> 8);
      at += count;
    }
    return Uint8Array.from(bytes);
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
      if (request >= 0x80 && request < 0xc0 && test.version >= 3 && length === 4) {
        const phase = (request >>> 4) - 8;
        const x = value & 1023;
        const y = ((request & 15) << 6) | (value >>> 10);
        if (x >= width || y >= height) throw Error("Scope touch is outside the LCD");
        const code = test.touchCodes?.shift() ?? 1;
        test.contacts.push([phase,x,y,code]);
        if (test.holdCommand) {
          test.holdCommand = false;
          await new Promise(resolve => { test.acceptCommand = resolve; });
          test.acceptCommand = null;
        }
        return ok([code,0,0,0]);
      }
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
      if ((request === 0x41 || (request === 0x46 && test.version === 4)) && length === 4) {
        if (value !== 0 && !(value === 1 && test.canWaitForUpdate)) throw Error("Unsupported capture mode");
        if (test.frameOpen) throw Error("Concurrent snapshot requests");
        test.frameOpen = true;
        test.beginValues?.push(value);
        test.adaptive = request === 0x46;
        test.payload = test.adaptive && test.mode !== "fallback" ? packedFrame() : new Uint8Array(pixels.buffer);
        return ok([7,1,3,Number(!!test.deviceTiming) | (test.canWaitForUpdate ? 2 : 0)]);
      }
      if (request === 0x42 && value === 7 && length === 4) {
        if (!test.frameOpen) throw Error("Status requested after END");
        if (test.framesReady === 0) {
          test.lastPending = performance.now();
          return ok([7,1,3,Number(!!test.deviceTiming) | (test.canWaitForUpdate ? 2 : 0)]);
        }
        if (test.framesReady > 0) {
          test.framesReady--;
          pixels[0] = ((++test.frameColor % 30) + 1) << 11;
          if (test.adaptive) test.payload = packedFrame();
        }
        return ok([7,2,3,Number(!!test.deviceTiming) | (test.canWaitForUpdate ? 2 : 0)]);
      }
      if (test.deviceTiming && request === 0x48 && test.frameOpen && value === 7 && length === 16) {
        const reply = new DataView(new ArrayBuffer(16));
        reply.setUint8(0,test.mode === "bad-timing-token" ? 9 : 7);
        reply.setUint8(1,1);
        reply.setUint32(4,66,true);
        reply.setUint32(8,test.adaptive ? 33 : 44,true);
        reply.setUint32(12,test.adaptive ? 8 : 3,true);
        return ok(new Uint8Array(reply.buffer));
      }
      if (test.deviceTiming && request === 0x49 && !test.frameOpen && value === 0 && length === 8) {
        const reply = new DataView(new ArrayBuffer(8));
        // 30 intervals in 1.5 device seconds; both counters cross the u32 boundary.
        const end = ++test.cadenceReads % 2 === 0;
        reply.setUint32(0,end ? 1244 : 0xffffff00,true);
        reply.setUint32(4,end ? 14 : 0xfffffff0,true);
        return ok(new Uint8Array(reply.buffer));
      }
      if (request === 0x44 && value === 7 && length === 4) {
        test.armed = false;
        test.frameOpen = false;
        return ok([7,0,3,0]);
      }
      if (request === 0x47 && test.adaptive && value === 7 && length === 8) {
        const bytes = new Uint8Array(8);
        bytes[0] = 7;
        bytes[1] = test.payload.length === frameBytes ? 0 : 1;
        new DataView(bytes.buffer).setUint32(4, test.payload.length, true);
        if (test.mode === "meta-token") bytes[0] = 2;
        if (test.mode === "meta-codec") bytes[1] = 2;
        if (test.mode === "meta-raw") bytes[1] = 0;
        if (test.mode === "meta-length") bytes[7] = 255;
        return ok(bytes);
      }
      if (request === 0x45 && test.version >= 2 && value === 7 && length === 4) {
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
      if (!this.opened || !test.armed || endpoint !== 1 || length !== test.payload.length) throw Error("Unexpected Bulk IN read");
      test.bulkReads.push(length);
      if (test.mode === "gated") {
        // Only the test can complete this read. Each release changes a visible pixel.
        try {
          await new Promise((resolve, reject) => {
            test.deliverFrame = resolve;
            test.rejectPending = reject;
          });
          pixels[0] = ((++test.frameColor % 30) + 1) << 11;
          return ok(test.payload);
        } finally {
          test.deliverFrame = null;
          test.rejectPending = null;
        }
      }
      if (test.mode === "stalled") return new Promise((_, reject) => { test.rejectPending = reject; });
      if (test.mode === "short") return ok([0,0]);
      if (test.mode === "bad-packet") test.payload[test.payload.length - 3] = 127;
      return ok(test.payload);
    },
  };
  usb.requestDevice = async options => {
    test.filters = options.filters;
    alt.endpoints = test.version >= 2 && test.mode !== "missing-endpoint"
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

// Exercise the control at a fixed desktop viewport. Resizing the browser
// between the before/after measurements can hide a no-op button.
async function checkFitToggle(page) {
  const previousViewport = page.viewportSize();
  await page.setViewportSize({ width: 1680, height: 1000 });
  const screen = page.locator("#screen");
  const fit = page.locator("#fullscreen");
  const before = await screen.boundingBox();
  const pixel = () => screen.evaluate(canvas =>
    Array.from(canvas.getContext("2d").getImageData(0, 0, 1, 1).data));
  const originalPixel = await pixel();
  await fit.click();
  const expanded = await screen.boundingBox();
  assert.equal(await fit.getAttribute("aria-pressed"), "true");
  assert.ok(expanded.width > before.width * 1.25, JSON.stringify({ before, expanded }));
  assert.ok(expanded.x >= -1 && expanded.y >= -1 &&
    expanded.x + expanded.width <= 1681 && expanded.y + expanded.height <= 1001);
  assert.ok(Math.abs(expanded.width / expanded.height - 1022 / 600) < .005);
  assert.equal(await page.evaluate(() => document.fullscreenElement), null);
  assert.deepEqual(await pixel(), originalPixel);
  await fit.click();
  assert.equal(await fit.getAttribute("aria-pressed"), "false");
  const restored = await screen.boundingBox();
  assert.ok(Math.abs(restored.width - before.width) < 1 && Math.abs(restored.height - before.height) < 1);
  await page.setViewportSize(previousViewport);
}

// Compare the composited browser pixels with the unchanged LCD backing store.
// One-pixel stripes expose columns lost to a fractional resize or translation.
async function checkNativePixels(browser, dpr) {
  const page = await browser.newPage({ viewport: { width: 1371, height: 980 }, deviceScaleFactor: dpr });
  try {
    await loadViewer(page);
    const canvas = page.locator("#screen");
    const source = await canvas.evaluate(el => {
      document.querySelector("#placeholder").hidden = true;
      const ctx = el.getContext("2d");
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.fillStyle = "white";
      for (let x = 0; x < el.width; x += 2) ctx.fillRect(x, 0, 1, el.height);
      ctx.fillStyle = "#00bfff";
      for (let y = 0; y < el.height; y += 3) ctx.fillRect(0, y, el.width, 1);
      return el.toDataURL().split(",")[1];
    });
    const original = PNG.sync.read(Buffer.from(source, "base64"));
    assert.deepEqual([original.width, original.height], [1022, 600]);
    for (const width of [1371, 1253]) {
      await page.setViewportSize({ width, height: 980 });
      const shot = PNG.sync.read(await page.screenshot({ scale: "device" }));
      const box = await canvas.boundingBox();
      const area = await page.locator(".screen-area").boundingBox();
      assert.ok(Math.abs((box.x + box.width / 2) - (area.x + area.width / 2)) * dpr <= 1);
      assert.equal(Math.round(box.width * dpr), original.width);
      assert.equal(Math.round(box.height * dpr), original.height);
      const left = Math.round(box.x * dpr), top = Math.round(box.y * dpr);
      const stride = original.width * 4;
      function matchesLcdAt(x, y) {
        for (let row = 0; row < original.height; row++) {
          const start = ((y + row) * shot.width + x) * 4;
          if (!shot.data.subarray(start, start + stride).equals(original.data.subarray(row * stride, (row + 1) * stride))) return false;
        }
        return true;
      }
      // The compositor can snap the layer one physical pixel away from
      // the rounded DOM origin. Every pixel within the candidate must match.
      const offsets = [0, -1, 1];
      assert.ok(offsets.some(dx => offsets.some(dy => matchesLcdAt(left + dx, top + dy))),
        `LCD pixels changed at DPR ${dpr}, viewport ${width}`);
    }

    await page.setViewportSize({width: 611, height: 900});
    const reachable = await canvas.evaluate(el => {
      el.scrollIntoView({inline: "end", block: "nearest"});
      return el.getBoundingClientRect().right <= innerWidth + 1;
    });
    assert.ok(reachable, "Can scroll to the native LCD's right edge");
    assert.equal(Math.round((await canvas.boundingBox()).width * dpr), 1022);
    await page.locator("#fullscreen").click();
    const fitted = await canvas.boundingBox();
    assert.ok(fitted.x >= -1 && fitted.x + fitted.width <= 612 && fitted.y + fitted.height <= 901);
    assert.ok(Math.abs(fitted.width / fitted.height - 1022 / 600) < .003);
    assert.equal(await canvas.evaluate(el => el.toDataURL().split(",")[1]), source);
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#screen")).imageRendering === "auto");
    if (dpr === 1) {
      await page.setViewportSize({ width: 1022, height: 900 });
      await page.waitForFunction(() => getComputedStyle(document.querySelector("#screen")).imageRendering === "pixelated");
      await page.keyboard.press("Escape");
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setDeviceMetricsOverride", {
        width: 1022, height: 900, deviceScaleFactor: 1.25, mobile: false
      });
      await page.waitForFunction(() => devicePixelRatio === 1.25 &&
        Math.round(document.querySelector("#screen").getBoundingClientRect().width * devicePixelRatio) === 1022);
    }
  } finally { await page.close(); }
}

// This page uses Chromium's real HTTP cache. Playwright disables that cache
// on pages which use route(), including the USB protocol tests below.
async function checkCachedViewerUpgrade(browser) {
  const web = path.join(project, "web");
  const legacy = {
    "viewer.css": ":root { --old-viewer: 1 }",
    "viewer.mjs": 'import { oldTransport } from "./usb-display.mjs"; window.oldViewer = oldTransport;',
    "usb-display.mjs": "export const oldTransport = true;"
  };
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const name = url.pathname.slice(1);
    seen.push(req.url);
    try {
      if (!name) {
        res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
        return res.end(url.search === "?old"
          ? '<link rel="stylesheet" href="viewer.css"><script type="module" src="viewer.mjs"></script>'
          : await fs.readFile(path.join(web, "index.html")));
      }
      if (!/^[\w-]+\.(?:css|mjs)$/.test(name)) {
        res.writeHead(404);
        return res.end();
      }
      const body = !url.search && Object.hasOwn(legacy, name) ? legacy[name] : await fs.readFile(path.join(web, name));
      res.writeHead(200, { "content-type": name.endsWith(".css") ? "text/css" : "text/javascript",
        "cache-control": "public, max-age=86400" });
      res.end(body);
    } catch { res.writeHead(500); res.end(); }
  });
  const page = await browser.newPage();
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const origin = "http://127.0.0.1:" + server.address().port;
    await page.goto(origin + "/?old");
    assert.equal(await page.evaluate(() => window.oldViewer), true);
    await page.goto(origin + "/");
    for (const [name, oldBody] of Object.entries(legacy)) {
      const source = (await fs.readFile(path.join(web, name), "utf8")).replace(/\r\n/g, "\n");
      const digest = createHash("sha256").update(source).digest("hex").slice(0, 12);
      assert.ok(seen.includes("/" + name + "?v=" + digest), "Update did not fetch the current " + name);
      const cached = await page.evaluate(async file => (await fetch(file, { cache: "force-cache" })).text(), name);
      assert.equal(cached, oldBody);
      assert.equal(seen.filter(url => url === "/" + name).length, 1, "The old asset was not cached");
    }
    assert.equal(await page.locator("#debug").isChecked(), false);
    assert.equal(await page.locator("#transport-settings").isVisible(), false);
    await checkFitToggle(page);
  } finally {
    await page.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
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

async function checkIdleTrigger(browser) {
  const page = await browser.newPage();
  try {
    await page.addInitScript(installTestDevice);
    await loadViewer(page);
    const stream = page.locator("#stream");
    const capture = page.locator("#capture");
    const connect = page.locator("#connect");
    const screen = page.locator("#screen");
    const picture = () => screen.evaluate(canvas => canvas.toDataURL());
    const pollAfter = time => page.waitForFunction(t => testUSB.lastPending > t, time, { timeout: 9000 });
    const beginsAndEnds = () => page.evaluate(() => testUSB.requests.filter(n => n === 0x46 || n === 0x44));
    await page.evaluate(() => {
      Object.assign(testUSB, { version: 4, canWaitForUpdate: true, framesReady: 0, contacts: [], beginValues: [] });
    });
    await connect.click();
    await stream.click();
    await pollAfter(0);
    const blank = await screen.boundingBox();
    await page.mouse.click(blank.x + 250, blank.y + 120);
    assert.deepEqual(await page.evaluate(() => testUSB.contacts), [], "Blank screen accepted blind input");
    await page.evaluate(() => { testUSB.framesReady = 1; });
    await page.waitForFunction(() => document.querySelector("#screen").dataset.touch === "active");
    const frozen = await picture();
    const metrics = await page.locator("#metrics").innerText();
    const start = await page.evaluate(() => performance.now());
    // The old viewer disconnected after five seconds even though every STATUS succeeded.
    await pollAfter(start + 6100);
    assert.equal(await stream.isEnabled(), true);
    assert.equal(await capture.isDisabled(), true);
    assert.deepEqual(await beginsAndEnds(), [0x46, 0x44, 0x46],
      "A frozen screen must keep exactly one outstanding request");
    assert.equal(await picture(), frozen);
    assert.equal(await page.locator("#metrics").innerText(), metrics);
    assert.match(await page.locator("#fps").innerText(), /^0(?:\.0+)? FPS$/);
    await screen.click({ position: { x: 250, y: 120 } });
    await page.waitForFunction(() => testUSB.contacts.at(-1)?.[0] === 2);
    assert.deepEqual(await page.evaluate(() => testUSB.contacts.map(contact => contact[0])), [0, 2]);
    await page.evaluate(() => { testUSB.framesReady = 1; });
    await page.waitForFunction(last => document.querySelector("#metrics").textContent !== last, metrics);
    assert.equal(await page.evaluate(() => testUSB.bulkReads.length), 2);
    assert.notEqual(await picture(), frozen, "READY did not update the frozen canvas");
    await pollAfter(await page.evaluate(() => performance.now()));
    await stream.click();
    await page.waitForFunction(() => !document.querySelector("#capture").disabled);
    assert.deepEqual(await beginsAndEnds(), [0x46, 0x44, 0x46, 0x44, 0x46, 0x44]);

    await capture.click();
    await pollAfter(await page.evaluate(() => performance.now()));
    await page.evaluate(() => { testUSB.framesReady = 1; });
    await page.waitForFunction(() => testUSB.bulkReads.length === 3 && !document.querySelector("#capture").disabled);
    await stream.click();
    await pollAfter(await page.evaluate(() => performance.now()));
    assert.deepEqual(await page.evaluate(() => testUSB.beginValues), [0, 1, 1, 0, 0],
      "Live requests after the first frame wait for change; snapshots and restarts request the current LCD");
    await page.evaluate(() => testUSB.unplug());
    await page.waitForFunction(() => !document.querySelector("#connect").disabled);
    assert.equal(await stream.isDisabled(), true);
    assert.equal(await capture.isDisabled(), true);
  } finally { await page.close(); }
}

async function checkTouch(page, version = 3) {
  await page.setViewportSize({ width:1200, height:920 });
  const screen = page.locator("#screen");
  const stream = page.locator("#stream");
  const waitReads = () => page.waitForFunction(() => !!testUSB.deliverFrame);
  const contacts = () => page.evaluate(() => testUSB.contacts);
  const waitPhase = phase => page.waitForFunction(p => testUSB.contacts.at(-1)?.[0] === p,phase);
  const reset = () => page.evaluate(() => { testUSB.contacts = []; });
  await page.evaluate(v => {
    testUSB.version = v; testUSB.mode = "gated"; testUSB.contacts = [];
  }, version);
  await page.locator("#connect").click();
  await page.waitForFunction(() => !document.querySelector("#stream").disabled);
  if (version === 4) {
    await page.locator("#debug").uncheck();
    assert.equal(await page.locator("#transport").inputValue(), "lossless");
  } else assert.equal(await page.locator('#transport option[value="lossless"]').isDisabled(), true);
  await screen.scrollIntoViewIfNeeded();
  let box = await screen.boundingBox();
  const x = v => box.x + (v + .5) * box.width / 1022;
  const y = v => box.y + (v + .5) * box.height / 600;
  await page.mouse.click(x(250),y(100)); // Still snapshot-only, no fresh live frame.
  await stream.click();
  await waitReads();
  assert.equal(await screen.getAttribute("data-touch"),null);
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => document.querySelector("#screen").dataset.touch === "active");
  await waitReads(); // Leave the next frame pending and still exercise control.
  if (version === 4) {
    await checkFitToggle(page);
    const fit = page.locator("#fullscreen");
    const normal = await screen.boundingBox();
    await fit.click();
    for (const viewport of [{ width:1440, height:640 }, { width:680, height:950 }]) {
      await page.setViewportSize(viewport);
      box = await screen.boundingBox();
      assert.ok(Math.abs(box.width - box.height * 1022 / 600) < 2, JSON.stringify(box));
      assert.ok(box.x >= -1 && box.y >= -1 && box.x + box.width <= viewport.width + 1 &&
        box.y + box.height <= viewport.height + 1, JSON.stringify(box));
      assert.ok(box.width > viewport.width * .94 || box.height > viewport.height * .85,
        "Window-fit left excessive unused space");
      assert.equal(await page.evaluate(() => document.fullscreenElement === null), true);
      const pointerX = Math.round(x(720)), pointerY = Math.round(y(155));
      const lcdX = Math.floor((pointerX - box.x) * 1022 / box.width);
      const lcdY = Math.floor((pointerY - box.y) * 600 / box.height);
      await page.mouse.click(pointerX,pointerY); await waitPhase(2);
      assert.deepEqual(await contacts(),[[0,lcdX,lcdY,1],[2,lcdX,lcdY,1]]);
      await reset();
    }
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width:1200, height:920 });
    const restored = await screen.boundingBox();
    assert.ok(Math.abs(restored.width - normal.width) < 1 && Math.abs(restored.height - normal.height) < 1);
    assert.equal(await screen.getAttribute("data-touch"), "active");
  }
  box = await screen.boundingBox();
  assert.deepEqual(await contacts(),[]);
  await page.mouse.click(x(252),y(77));
  await waitPhase(2);
  assert.deepEqual(await contacts(),[[0,252,77,1],[2,252,77,1]]);

  await reset();
  await page.mouse.move(x(500),y(130)); await page.mouse.down();
  await page.mouse.move(box.x - 6, box.y + box.height + 4);
  await waitPhase(1);
  assert.deepEqual((await contacts()).at(-1),[1,0,599,1]);
  await page.mouse.move(x(730),y(315)); await page.mouse.up();
  await waitPhase(2);
  assert.deepEqual((await contacts()).at(-1),[2,730,315,1]);

  await reset();
  await page.mouse.move(x(977),y(308)); await page.mouse.down();
  await page.waitForFunction(() => testUSB.contacts.filter(c => c[0] === 1).length >= 5);
  assert.ok((await contacts()).every(c => c[1] === 977 && c[2] === 308));
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await waitPhase(3);
  await page.mouse.up();

  await reset();
  await page.mouse.move(x(16),y(222)); await page.mouse.down(); await waitPhase(0);
  await page.evaluate(() => {
    const screen = document.querySelector("#screen");
    screen.dispatchEvent(new PointerEvent("pointercancel",{ pointerId:1, pointerType:"mouse" }));
  });
  await waitPhase(3); await page.mouse.up();
  assert.deepEqual((await contacts()).map(c => c[0]),[0,3]);

  await reset();
  await page.evaluate(() => { testUSB.touchCodes = [2,1,1]; });
  await page.mouse.click(x(164),y(35)); await waitPhase(2);
  assert.deepEqual((await contacts()).map(c => [c[0],c[3]]),[[0,2],[0,1],[2,1]]);

  await reset();
  await page.evaluate(() => { testUSB.touchCodes = [0]; });
  await page.mouse.click(x(164),y(35));
  await page.mouse.click(x(190),y(37)); await waitPhase(2);
  assert.deepEqual((await contacts()).map(c => [c[0],c[3]]),[[0,0],[0,1],[2,1]]);

  await reset();
  await page.evaluate(() => { testUSB.holdCommand = true; });
  await page.mouse.click(x(164),y(35)); // Complete UP before USB acknowledges DOWN.
  await page.waitForFunction(() => !!testUSB.acceptCommand);
  await page.evaluate(() => document.querySelector("#stream").click());
  await page.evaluate(() => testUSB.acceptCommand()); await waitPhase(3);
  assert.deepEqual((await contacts()).map(c => c[0]),[0,3]);
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => !document.querySelector("#capture").disabled);
  assert.equal(await screen.getAttribute("data-touch"),null);
  if (version === 4) {
    const requestCount = await page.evaluate(() => testUSB.requests.length);
    await checkFitToggle(page);
    assert.equal(await page.evaluate(() => testUSB.requests.length), requestCount,
      "Fitting the stopped frame issued a USB request");
  }
  await page.mouse.click(x(10),y(20));
  assert.equal((await contacts()).length,2);

  await reset(); await stream.click(); await waitReads();
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => document.querySelector("#screen").dataset.touch === "active");
  await page.mouse.move(x(32),y(120)); await page.mouse.down(); await waitPhase(0);
  await page.evaluate(() => document.querySelector("#disconnect").click());
  await page.waitForFunction(() => !document.querySelector("#connect").disabled);
  assert.equal((await contacts()).at(-1)[0],3);
  assert.equal(await screen.getAttribute("data-touch"),null);
  await page.mouse.up();
  await page.locator("#connect").click();
  await page.waitForFunction(() => !document.querySelector("#stream").disabled);
  assert.equal((await contacts()).at(-1)[0],3);
  await reset(); await stream.click(); await waitReads();
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => document.querySelector("#screen").dataset.touch === "active");
  await page.mouse.move(x(200),y(100)); await page.mouse.down(); await waitPhase(0);
  await page.evaluate(() => testUSB.unplug());
  await page.waitForFunction(() => !document.querySelector("#connect").disabled);
  assert.equal(await screen.getAttribute("data-touch"),null);
  await page.mouse.up();
  const afterUnplug = await contacts();
  await page.locator("#connect").click();
  await page.waitForFunction(() => !document.querySelector("#stream").disabled);
  assert.deepEqual(await contacts(),afterUnplug,"Reconnection must not replay a held contact");
  await page.locator("#disconnect").click();
}

async function checkDecoderBounds() {
  const { decodeRle565, FRAME_BYTES } = await import("../web/lcd.mjs");
  const pixelCount = FRAME_BYTES / 2;
  const packets = [];
  for (let count = 0; count < pixelCount; count += 128) {
    const n = Math.min(128, pixelCount - count);
    packets.push(128 | (n - 1), 0x34, 0x12);
  }
  const complete = Uint8Array.from(packets);
  const raw = decodeRle565(complete);
  assert.equal(raw.length, FRAME_BYTES);
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i] !== 0x34 || raw[i + 1] !== 0x12) assert.fail("RGB565 byte order at pixel " + i / 2);
  }
  const literal = Uint8Array.from({ length: 256 }, (_, i) => i);
  const withLiteral = Uint8Array.from([127, ...literal, ...complete.subarray(3)]);
  assert.deepEqual(decodeRle565(withLiteral).subarray(0, 256), literal);
  assert.throws(() => decodeRle565(complete.subarray(3)), /Incomplete lossless/);
  assert.throws(() => decodeRle565(complete.subarray(0, -1)), /Invalid lossless/);
  assert.throws(() => decodeRle565(Uint8Array.from([127, 0, 0])), /Invalid lossless/);
  assert.throws(() => decodeRle565(Uint8Array.from([...complete, 128, 0, 0])), /Invalid lossless/);
}

async function checkLossless(page) {
  const metrics = page.locator("#metrics"), capture = page.locator("#capture");
  const stream = page.locator("#stream"), transport = page.locator("#transport");
  const snapshot = () => page.locator("#screen").evaluate(el => el.toDataURL());
  const awaitCapture = () => page.waitForFunction(() => !document.querySelector("#capture").disabled);
  const connect = async () => {
    await page.locator("#connect").click();
    await awaitCapture();
  };
  await page.evaluate(() => { testUSB.version = 4; testUSB.mode = "valid"; });
  await connect();
  assert.equal(await transport.inputValue(), "lossless");
  await page.locator("#debug").uncheck();
  await page.evaluate(() => { testUSB.requests = []; });
  await capture.click(); await awaitCapture();
  assert.deepEqual(await page.evaluate(() => testUSB.requests), [0x46,0x42,0x47,0x45,0x44]);
  assert.match(await metrics.innerText(), /USB High Speed.*Bulk IN · Lossless.*MB\/s/);
  await page.locator("#debug").check();
  await transport.selectOption("bulk");
  await page.evaluate(() => { testUSB.mode = "gated"; });
  await stream.click();
  await page.waitForFunction(() => !!testUSB.deliverFrame);
  await page.locator("#debug").uncheck(); // One Raw request is already in flight.
  await page.evaluate(() => testUSB.deliverFrame());
  await page.waitForFunction(() => testUSB.adaptive && !!testUSB.deliverFrame);
  assert.equal(await stream.innerText(), "Stop stream");
  assert.equal(await transport.inputValue(), "lossless");
  assert.equal(await capture.isDisabled(), true);
  await stream.click();
  await page.evaluate(() => testUSB.deliverFrame());
  await awaitCapture();
  await page.locator("#debug").check();
  await transport.selectOption("bulk");
  await page.evaluate(() => { testUSB.mode = "valid"; });
  await capture.click(); await awaitCapture();
  const raw = await snapshot();
  assert.match(await metrics.innerText(), /1,226,400 B · 1\.00×/);

  await transport.selectOption("lossless");
  await page.evaluate(() => { testUSB.requests = []; testUSB.bulkReads = []; });
  await capture.click(); await awaitCapture();
  assert.equal(await snapshot(), raw);
  const lengths = await page.evaluate(() => testUSB.bulkReads);
  assert.equal(lengths.length, 1);
  assert.ok(lengths[0] < 16000);
  assert.ok((await metrics.innerText()).includes(lengths[0].toLocaleString("en-US") + " B"));
  assert.deepEqual(await page.evaluate(() => testUSB.requests), [0x46,0x42,0x47,0x45,0x44]);
  await page.evaluate(() => { testUSB.mode = "fallback"; });
  await capture.click(); await awaitCapture();
  assert.equal(await snapshot(),raw);
  assert.match(await metrics.innerText(), /raw fallback.*1,226,400 B · 1\.00×/);

  await page.evaluate(() => { testUSB.mode = "valid"; });
  for (const mode of ["bulk", "lossless"]) {
    await transport.selectOption(mode);
    await stream.click();
    await page.waitForFunction(mode => /[1-9]\d* frames/.test(document.querySelector("#summary-" + mode).textContent), mode);
    await stream.click(); await awaitCapture();
  }
  assert.match(await page.locator("#summary-bulk").innerText(), /FPS avg · 1,226,400 B\/frame avg/);
  assert.ok((await page.locator("#summary-lossless").innerText()).includes(lengths[0].toLocaleString("en-US") + " B/frame avg"));

  for (const [mode,message] of [["meta-token","metadata"],["meta-codec","metadata"],["meta-raw","metadata"],
                                ["meta-length","metadata"],["short","Incomplete USB reply"],["bad-packet","Invalid lossless"]]) {
    if (await capture.isDisabled()) await connect();
    await transport.selectOption("lossless");
    await page.evaluate(() => { testUSB.mode = "valid"; });
    await capture.click(); await awaitCapture();
    const before = await snapshot();
    await page.evaluate(m => { testUSB.mode = m; }, mode);
    await capture.click();
    await page.waitForFunction(text => document.querySelector("#status").textContent.includes(text), message);
    assert.equal(await snapshot(), before, "A rejected frame changed the displayed pixels");
    assert.equal(await page.evaluate(() => testUSB.requests.at(-1)), 0x44);
  }
}

async function checkPreparation(page) {
  await page.locator("#debug").check();
  const prepare = page.locator("#prepare");
  const result = page.locator("#prep-result");
  const capture = page.locator("#capture");
  await page.evaluate(() => {
    Object.assign(testUSB,{version:4, mode:"valid", deviceTiming:false, cadenceReads:0});
  });
  await page.locator("#connect").click();
  await page.waitForFunction(() => !document.querySelector("#prepare").disabled);
  const clearRequests = () => page.evaluate(() => { testUSB.requests = []; testUSB.bulkReads = []; });
  const waitFinished = () => page.waitForFunction(() => !document.querySelector("#capture").disabled);
  // Both comparisons exercise identical capture ordering. Older v4 devices
  // receive the existing host-only benchmark without any unsupported request.
  for (const diagnostic of [false,true]) {
    await page.evaluate(enabled => { testUSB.deviceTiming = enabled; },diagnostic);
    await clearRequests();
    await prepare.click();
    await waitFinished();
    const report = await result.innerText();
    assert.match(report,/Raw · 20 samples/);
    assert.match(report,/Lossless · 20 samples/);
    const requests = await page.evaluate(() => testUSB.requests);
    const begins = requests.filter(r => r === 0x41 || r === 0x46);
    const abba = [0x41,0x46,0x46,0x41], baab = [0x46,0x41,0x41,0x46];
    assert.deepEqual(begins,[...abba,...Array.from({length:5},() => [...baab,...abba]).flat()]);
    assert.equal(requests.filter(r => r === 0x44).length,44);
    assert.equal(requests.filter(r => r === 0x48).length,diagnostic ? 44 : 0);
    assert.deepEqual(await page.evaluate(() => testUSB.bulkReads),[]);
    if (diagnostic) {
      assert.equal(requests.filter(r => r === 0x49).length,2);
      const idle = requests.indexOf(0x49);
      assert.equal(requests[idle + 1],0x49,"The idle cadence window contained a frame request");
      assert.equal(requests.slice(0,idle).filter(r => r === 0x44).length,4);
      assert.match(report,/Scope UI without captures[^\n]*50(?:\.0)? ms/i);
      for (const [label,wait,cost] of [["Scope Raw",44,3],["Scope Lossless",33,8]]) {
        const line = report.split("\n").find(s => s.includes(label));
        assert.ok(line,label);
        for (const ms of [66,wait,cost]) assert.match(line,new RegExp("\\b"+ms+"(?:\\.0)? ms"));
      }
    } else {
      assert.ok(!requests.includes(0x49));
      assert.doesNotMatch(report,/Scope Raw|Scope Lossless/);
    }
  }
  await clearRequests();
  await capture.click(); await waitFinished();
  let requests = await page.evaluate(() => testUSB.requests);
  assert.ok(!requests.includes(0x48) && !requests.includes(0x49),"Normal capture incurred diagnostic USB traffic");
  for (const hideDebug of [false,true]) {
    await clearRequests();
    await prepare.click();
    await page.waitForFunction(() => testUSB.requests.includes(0x49));
    if (hideDebug) await page.locator("#debug").uncheck();
    else await prepare.click();
    await waitFinished();
    assert.equal(await result.textContent(),"");
    assert.equal(await page.evaluate(() => testUSB.frameOpen),false);
    assert.equal(await page.locator("#stream").isEnabled(),true);
    assert.equal(await prepare.isDisabled(),hideDebug);
    await page.locator("#debug").check();
    assert.equal(await prepare.isEnabled(),true);
  }
  // Reject a sample from the wrong frame without leaking the capture token.
  await clearRequests();
  await page.evaluate(() => { testUSB.mode = "bad-timing-token"; });
  await prepare.click();
  await page.waitForFunction(() => !document.querySelector("#connect").disabled);
  requests = await page.evaluate(() => testUSB.requests);
  assert.equal(requests.at(-1),0x44);
  assert.equal(await result.textContent(),"");
}

async function checkPackagedViewer(browser) {
  const python = path.join(project, "local/tools/python-3.13.5/python.exe");
  execFileSync(python, ["-B", path.join(project, "tools/build-usb-viewer.py"), "--pages"]);
  const output = path.join(project, "build/usb-viewer");
  const offline = "FDPOS_Tedval_USB_Viewer.html";
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // Use an HTTP origin for the native download, which bypasses route mocks.
  const server = http.createServer(async (req, res) => {
    if (req.url !== "/FDPOS_Tedval/" && req.url !== "/FDPOS_Tedval/" + offline) {
      res.writeHead(404);
      return res.end();
    }
    const file = req.url.endsWith("/") ? "index.html" : offline;
    res.setHeader("Content-Type", "text/html");
    res.end(await fs.readFile(path.join(output, file)));
  });
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    await page.goto("http://127.0.0.1:" + server.address().port + "/FDPOS_Tedval/");
    await checkFitToggle(page);
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download offline HTML" }).click();
    const file = await download;
    assert.equal(file.suggestedFilename(), offline);
    assert.deepEqual(await fs.readFile(await file.path()), await fs.readFile(path.join(output, offline)));

    await page.context().setOffline(true);
    page.on("request", request => {
      if (/^https?:/.test(request.url())) errors.push("Unexpected network request: " + request.url());
    });
    await page.goto(pathToFileURL(path.join(output, offline)).href);
    assert.equal(await page.locator("a[download]").count(), 0);
    assert.equal(await page.locator("#connect").isEnabled(), true);
    assert.equal(await page.evaluate(async () => Array.isArray(await navigator.usb.getDevices())), true);
    await page.addInitScript(installTestDevice);
    await page.reload();
    await page.evaluate(() => { testUSB.version = 4; });
    await page.locator("#connect").click();
    await page.locator("#capture").click();
    await page.getByText("Snapshot received.", { exact: false }).waitFor();
    assert.match(await page.locator("#metrics").innerText(), /Bulk IN · Lossless/);
    await checkFitToggle(page);
    await page.locator("#disconnect").click();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
}

async function main() {
  await checkDecoderBounds();
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--no-first-run"]
  });
  try {
    await checkPackagedViewer(browser);
    await checkCachedViewerUpgrade(browser);
    for (const dpr of [1, 1.25, 1.5, 1.75, 2]) await checkNativePixels(browser, dpr);
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(installTestDevice);
    await loadViewer(page);
    await checkFitToggle(page);
    assert.equal(await page.evaluate(() => testUSB.requests.length), 0);
    const debug = page.locator("#debug");
    assert.equal(await debug.isChecked(), false);
    for (const id of ["#transport", "#prepare", "#summary", "#diagnostics"]) {
      assert.equal(await page.locator(id).isVisible(), false, id);
    }
    assert.doesNotMatch(await page.locator("body").innerText(), /USB display · Fast/);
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
    assert.equal(await transport.isDisabled(), true);
    await page.evaluate(() => { testUSB.requests = []; });
    await capture.click(); await status("Snapshot received");
    assert.deepEqual(await page.evaluate(() => testUSB.requests), [0x41,0x42,0x45,0x44]);
    assert.deepEqual(await page.evaluate(() => testUSB.bulkReads), [1226400]);
    assert.match(await page.locator("#metrics").innerText(), /Frame 1.*USB High Speed.*Bulk IN.*MB\/s/);
    const bulkPng = await page.locator("#screen").evaluate(el => el.toDataURL());
    await debug.check();
    assert.equal(await transport.isEnabled(), true);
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
    await checkIdleTrigger(browser);
    await checkTouch(page);
    await checkLossless(page);
    await checkTouch(page, 4);
    await checkPreparation(page);
    assert.deepEqual(errors, []);
    console.log("WebUSB viewer passed: compact controls, in-tab fit and touch mapping, debug comparisons, legacy EP0 and Bulk, lossless streaming, FPS, fallback and malformed replies.");
  } finally { await browser.close(); }
}
module.exports = { loadViewer };
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
