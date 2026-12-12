// local/tools/simulator/node/node.exe tools/test-pages-simulator.cjs [https://.../simulator/]
// Exercise the published images through R21's LCD and controls. No USB device is used.
"use strict";
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const path = require("node:path");
const releases = require("./simulator-releases.json");
const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

async function serve() {
  const dir = path.join(root, "build/usb-viewer/simulator");
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const name = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
      const file = path.resolve(dir, name);
      if (!file.startsWith(dir + path.sep)) throw Error("Outside the simulator");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return server;
}

async function test(page, url) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(90000);
  const version = page.locator("#version");
  const lcd = page.locator("#lcd");
  async function idle() {
    await page.waitForFunction(() => notice.error || (ready && !operation && !busy && !queue.length && lastFrame));
    assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    assert.equal(await page.locator("#releaseState").getAttribute("data-state"), "running");
    assert.deepEqual(errors, []);
  }
  async function tap(x, y) {
    await lcd.scrollIntoViewIfNeeded();
    const b = await lcd.boundingBox();
    await page.mouse.click(b.x + (x + .5) * b.width / 1022, b.y + (y + .5) * b.height / 600);
    await idle();
  }
  async function button(id) {
    const control = page.locator("#" + id);
    if (!await control.isVisible()) await page.locator("details").filter({has: control}).locator("summary").click();
    await control.click();
  }
  async function check(entry, enabled) {
    await idle();
    assert.equal(await version.inputValue(), entry.version);
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), entry.crc32);
    assert.ok((await page.locator("#activeIso").innerText()).includes(entry.crc32));
    const worker = page.workers().at(-1);
    const state = await worker.evaluate(async () => {
      const c = panel.cpu;
      const symbols = {math_capture_calibration: panel.mathCaptureCalibration,
        math_enabled: c.projectMathEnabled, math_trace_hidden_mask: panel.hiddenTraceMask};
      const calibration = [], channels = [];
      for (let k = 0; k < 2; k++) {
        const base = symbols.math_capture_calibration + k * 8;
        calibration.push(c.read(base), c.read(base + 4));
        const on = c.read(SYS + (k ? 0x102 : 0x3e), 1);
        channels.push(on ? c.read(SYS + (k ? 0x110 : 0x50)) : 0, c.read(SYS + (k ? 0x120 : 0x60)));
      }
      // Locate the filled brown M tag independently of its vertical position.
      // The adjacent trace alone does not fill six rows across the flag.
      let markerRows = 0;
      for (let y = 49; y < 550; y++) {
        let filled = 0;
        for (let x = 1; x <= 12; x++) if (panel.frame[y * W + x] === 0xbbca) filled++;
        if (filled >= 8) markerRows++;
      }
      const math = c.read(symbols.math_enabled, 1);
      const digest = await crypto.subtle.digest("SHA-256", selectedIso);
      const sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
      return {symbols, calibration, channels, math, marker: markerRows >= 6, sha256};
    });
    assert.equal(state.sha256, entry.sha256, "The worker must run the published ISO");
    assert.deepEqual(state.symbols, entry.symbols, "Guest map for " + entry.version);
    assert.equal(state.math, Number(enabled), "Math state");
    assert.equal(state.marker, enabled, "LCD Math tag");
    if (enabled) {
      assert.ok(state.channels[0] || state.channels[2], "At least one sample source must be enabled");
      assert.deepEqual(state.calibration, state.channels, "Guest calibration must follow the sampled channels");
    }
  }

  const response = await page.goto(url);
  assert.ok(response.ok(), "Simulator HTTP " + response.status());
  await idle();
  assert.deepEqual(await version.locator("option").evaluateAll(options => options.map(o => o.value).filter(Boolean)),
    releases.map(r => r.version), "Published releases, newest first");
  for (const entry of releases) {
    if (entry !== releases[0]) {
      await Promise.all([
        page.waitForURL(target => target.searchParams.get("firmware") === entry.version),
        version.selectOption(entry.version)
      ]);
    }
    await check(entry, false);
    await tap(157, 24);   // Function
    await tap(440, 260);  // Math on
    await tap(875, 92);   // dismiss Function
    await check(entry, true);
    await button("reset");
    await check(entry, false);
    await Promise.all([page.waitForEvent("framenavigated", frame => frame === page.mainFrame()), button("restore")]);
    await check(entry, false);
    console.log("PASS", entry.version, entry.crc32, "ISO, guest symbols, Math, reset and restore");
  }
}

async function main() {
  const server = process.argv[2] ? null : await serve();
  let browser;
  try {
    browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
      args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
    const page = await browser.newPage({viewport: {width: 1450, height: 1000}, locale: "en-US"});
    await test(page, process.argv[2] || "http://127.0.0.1:" + server.address().port + "/");
  } finally {
    await browser?.close();
    server?.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
