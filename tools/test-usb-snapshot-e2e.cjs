// Real simulator LCD -> compiled firmware snapshot handler -> real viewer.
// The USB cable, the OS picker and endpoint FIFO completion are simulated.
"use strict";
const assert = require("node:assert/strict");
const { crc32 } = require("node:zlib");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { modName } = require("../firmware.json");
const { loadViewer } = require("./test-usb-viewer.cjs");
const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(project, "build/checks/usb-snapshot"));
const WIDTH = 1022, HEIGHT = 600;

async function readLcd(browser) {
  const iso = await fs.readFile(path.join(project, "build/math", modName + ".iso"));
  const expectedCRC = crc32(iso).toString(16).padStart(8, "0").toUpperCase();
  const page = await browser.newPage({ viewport: { width: 1450, height: 950 } });
  page.setDefaultTimeout(90000);
  try {
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(project, "local/simulator/FDPOS_Tedval.html")).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.equal(await page.evaluate(() => !!notice.error), false, await page.locator("#status").innerText());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), expectedCRC, "Rebuild the simulator with this ISO");
    const lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const xy = (x,y) => [box.x + (x+.5) * box.width/WIDTH, box.y + (y+.5) * box.height/HEIGHT];
    async function tap(x,y) { await page.mouse.click(...xy(x,y)); await idle(); }
    async function drag(from,to) {
      await page.mouse.move(...xy(10,from)); await page.mouse.down(); await idle();
      await page.mouse.move(...xy(10,to)); await idle(); await page.mouse.up(); await idle();
    }
    await drag(300,118); await tap(985,407); await drag(300,238);
    const worker = page.workers()[0];
    await worker.evaluate(async () => {
      const sine = vpp => ({ route:"ext", wave:0, hz:40000, vpp, phase:0, offset:0, duty:50 });
      await handle({ type:"settings", settings:{ channels:[sine(.96), sine(.32)], cutoff:100000, filterType:"rc", q:1 } });
    });
    await idle();
    await tap(157,24); await tap(440,260); await tap(875,92); // Math on, then return to the grid
    await drag(300,379);
    await tap(987,34); await tap(157,24); // STOP, then open Function over the three traces
    const shot = await worker.evaluate(() => {
      const cpu = panel.cpu;
      return {
        stop: cpu.read(SYS + 0x3c, 1),
        math: cpu.read(cpu.projectMathEnabled, 1),
        menu: panel.menu().at(-1),
        pixels: new Uint8Array(cpu.m.buffer, LCD - RAM, W * H * 2).toBase64()
      };
    });
    assert.equal(shot.stop, 1); assert.equal(shot.math, 1);
    assert.ok(shot.menu > 5, "Function should cover the live scope grid");
    await saveCanvas(lcd, "simulator-lcd.png");
    const front = Buffer.from(shot.pixels, "base64");
    assert.equal(front.length, WIDTH * HEIGHT * 2);
    assert.equal(front.equals(await readCanvas565(lcd)), true, "Simulator LCD disagrees with scanout");
    return { front, expectedCRC };
  } finally { await page.close(); }
}

function installBridge(endpoint) {
  const alt = { alternateSetting:0, interfaceClass:255, interfaceSubclass:70, interfaceProtocol:1, endpoints:[endpoint] };
  const config = { configurationValue:1, interfaces:[{ interfaceNumber:0, alternate:alt, alternates:[alt] }] };
  const device = {
    vendorId:0x1209, productId:1, opened:false, configurations:[config],
    async open() { this.opened = true; },
    async selectConfiguration(n) { if (n !== 1) throw Error("configuration"); this.configuration = config; },
    async claimInterface(n) { if (n !== 0) throw Error("interface"); },
    async close() { this.opened = false; },
    async transferIn(number, length) {
      const bytes = Uint8Array.fromBase64(await window.armUsbBulkIn(number, length));
      return { status:"ok", data:new DataView(bytes.buffer) };
    },
    async controlTransferIn(setup, length) {
      const bytes = Uint8Array.fromBase64(await window.armUsbIn(setup, length));
      return { status:"ok", data:new DataView(bytes.buffer) };
    }
  };
  const bus = new EventTarget();
  bus.requestDevice = async () => device;
  Object.defineProperty(navigator, "usb", { value:bus });
}

async function readCanvas565(canvas) {
  const b64 = await canvas.evaluate(el => {
    const rgba = el.getContext("2d").getImageData(0,0,el.width,el.height).data;
    const bytes = new Uint8Array(el.width * el.height * 2);
    for (let i=0, j=0; i<rgba.length; i+=4,j+=2) {
      const rgb = ((rgba[i] >>> 3) << 11) | ((rgba[i+1] >>> 2) << 5) | (rgba[i+2] >>> 3);
      bytes[j] = rgb & 255; bytes[j+1] = rgb >>> 8;
    }
    return bytes.toBase64();
  });
  return Buffer.from(b64, "base64");
}

async function saveCanvas(canvas, name) {
  const png = await canvas.evaluate(el => el.toDataURL("image/png").split(",")[1]);
  await fs.writeFile(path.join(output, name), Buffer.from(png, "base64"));
}

async function main() {
  await fs.mkdir(output, {recursive:true});
  const browser = await chromium.launch({ executablePath:path.join(runtime, "edge/msedge.exe"), headless:true,
    args:["--disable-background-networking", "--no-first-run"] });
  try {
    const { front, expectedCRC } = await readLcd(browser);
    const { SnapshotProbe } = require("./check-usb-snapshot.cjs");
    const probe = new SnapshotProbe({pixels:front});
    probe.start();
    try {
      const viewer = await browser.newPage({ viewport:{ width:1180, height:890 }, deviceScaleFactor:1 });
      let nReads = 0;
      const bulkLengths = [];
      const config = probe.transfer({requestType:"standard", recipient:"device", request:6, value:0x0200, index:0}, 255);
      const endpoint = {endpointNumber:config[20] & 15, direction:(config[20] & 0x80) ? "in":"out",
        type:["control","isochronous","bulk","interrupt"][config[21] & 3], packetSize:config.readUInt16LE(22)};
      await viewer.exposeFunction("armUsbBulkIn", (number, length) => {
        bulkLengths.push(length);
        return probe.transferBulk(number, length).toString("base64");
      });
      await viewer.exposeFunction("armUsbIn", async (setup, length) => {
        const reply = await probe.transfer(setup, length);
        if (setup.request === 0x43) nReads++;
        return Buffer.from(reply).toString("base64");
      });
      await viewer.addInitScript(installBridge,endpoint);
      await loadViewer(viewer);
      await viewer.locator("#connect").click();
      const transport = viewer.locator("#transport");
      assert.equal(await transport.inputValue(), "bulk");
      for (const [mode, label] of [["bulk","Bulk IN"], ["ep0","EP0"]]) {
        await transport.selectOption(mode);
        await viewer.locator("#capture").click();
        await viewer.waitForFunction(label => document.querySelector("#metrics").textContent.includes(label) ||
          document.querySelector("#status").classList.contains("error"), label, {timeout:90000});
        assert.match(await viewer.locator("#status").innerText(), /^Snapshot received/);
        const screen = viewer.locator("#screen");
        assert.ok((await readCanvas565(screen)).equals(front), label + " differs from the simulator RGB565 scanout");
        assert.deepEqual(bulkLengths,[front.length]);
        assert.equal(nReads, mode === "bulk" ? 0 : 300);
        if (mode === "bulk") {
          await saveCanvas(screen, "received-lcd.png");
          await viewer.screenshot({path:path.join(output, "browser-viewer.png")});
        }
      }
      console.log(`Simulated end-to-end: ISO ${expectedCRC}, ${WIDTH*HEIGHT} RGB565 pixels identical via one Bulk IN read and ${nReads} control reads`);
      await viewer.locator("#disconnect").click();
    } finally { probe.stop(); }
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
