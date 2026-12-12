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
    const running=await worker.evaluate(() => ({
      stopped:panel.cpu.read(SYS + 0x3c, 1),
      pixels:new Uint8Array(panel.cpu.m.buffer, LCD - RAM, W * H * 2).toBase64()
    }));
    assert.equal(running.stopped,0,"The dynamic test scene must be captured in RUN");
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
    // Record actual board scanouts before and after a touchscreen trace drag.
    async function readGrid() {
      const encoded = await worker.evaluate(() =>
        new Uint8Array(panel.cpu.m.buffer, LCD - RAM, W * H * 2).toBase64());
      const grid = Buffer.from(encoded, "base64");
      assert.ok(grid.equals(await readCanvas565(lcd)), "Grid scanout differs from the simulator LCD");
      return grid;
    }
    await tap(875,92); // Close Function and uncover the three traces.
    const grid = await readGrid();
    await drag(379,325);
    const moved = await readGrid();
    assert.ok(!grid.equals(front), "Closing Function should change the LCD");
    assert.ok(!moved.equals(grid), "Dragging the trace should change the LCD");
    return { front, liveFrames: [front, grid, moved, Buffer.from(running.pixels,"base64")], expectedCRC };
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

// Observe the real canvas immediately after each live draw. Match every pixel
// against the same ordered scanouts supplied to the compiled firmware's LCD.
function watchLiveDraws(encoded) {
  const frames = encoded.map(data => Uint8Array.fromBase64(data));
  const canvas = document.querySelector("#screen");
  const ctx = canvas.getContext("2d");
  const draw = ctx.putImageData.bind(ctx);
  const audit = window.liveDraws = { count: 0, mismatch: null };
  window.endDrawAudit = () => { ctx.putImageData = draw; };
  ctx.putImageData = (...args) => {
    draw(...args);
    const expected = frames[Math.min(audit.count++, frames.length - 1)];
    const rgba = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    for (let i=0, j=0; i<rgba.length; i+=4, j+=2) {
      const pixel = ((rgba[i] >>> 3) << 11) | ((rgba[i+1] >>> 2) << 5) | (rgba[i+2] >>> 3);
      if (pixel !== (expected[j] | (expected[j+1] << 8))) {
        audit.mismatch ??= { frame:audit.count, pixel:j/2 };
        break;
      }
    }
  };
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
    const { front, liveFrames, expectedCRC } = await readLcd(browser);
    const { SnapshotProbe } = require("./check-usb-snapshot.cjs");
    const probe = new SnapshotProbe({pixels:front});
    probe.start();
    try {
      const viewer = await browser.newPage({ viewport:{ width:1180, height:890 }, deviceScaleFactor:1 });
      let nReads = 0, liveBegins = 0;
      let live = false, capturing = false, measuring = false;
      const bulkLengths = [];
      const config = probe.transfer({requestType:"standard", recipient:"device", request:6, value:0x0200, index:0}, 255);
      const endpoint = {endpointNumber:config[20] & 15, direction:(config[20] & 0x80) ? "in":"out",
        type:["control","isochronous","bulk","interrupt"][config[21] & 3], packetSize:config.readUInt16LE(22)};
      await viewer.exposeFunction("armUsbBulkIn", (number, length) => {
        bulkLengths.push(length);
        return probe.transferBulk(number, length).toString("base64");
      });
      await viewer.exposeFunction("armUsbIn", async (setup, length) => {
        if (setup.request === 0x41 || setup.request === 0x46) {
          assert.equal(capturing,false,"Overlapping snapshot generations");
          capturing = true;
          if (live) probe.setPixels(liveFrames[Math.min(liveBegins++, liveFrames.length - 1)]);
        }
        const reply = measuring ? probe.transferWithoutFrame(setup, length) : probe.transfer(setup, length);
        if (setup.request === 0x44) {
          assert.equal(capturing,true,"END without an active generation");
          capturing = false;
        }
        if (setup.request === 0x43) nReads++;
        return Buffer.from(reply).toString("base64");
      });
      await viewer.addInitScript(installBridge,endpoint);
      await loadViewer(viewer);
      await viewer.locator("#connect").click();
      const transport = viewer.locator("#transport");
      assert.equal(await transport.inputValue(), "lossless");
      const debug = viewer.locator("#debug");
      await debug.check();
      const screen=viewer.locator("#screen"), stream=viewer.locator("#stream");
      const modes=[["bulk","Bulk IN · Raw"],["ep0","EP0"],["lossless","Bulk IN · Lossless"]];
      for (const [mode,label] of modes) {
        const previous=bulkLengths.length;
        await transport.selectOption(mode);
        await viewer.locator("#capture").click();
        await viewer.waitForFunction(label => document.querySelector("#metrics").textContent.includes(label) ||
          document.querySelector("#status").classList.contains("error"), label, {timeout:90000});
        assert.match(await viewer.locator("#status").innerText(), /^Snapshot received/);
        assert.ok((await readCanvas565(screen)).equals(front),label+" differs from the frozen simulator scanout");
        if (mode==="ep0") {
          assert.equal(bulkLengths.length,previous);
          assert.equal(nReads,300);
        } else {
          assert.equal(bulkLengths.length,previous+1);
          const length=bulkLengths.at(-1);
          assert.ok(mode==="bulk" ? length===front.length : length>0 && length<front.length);
          if (mode==="bulk") await saveCanvas(screen,"received-lcd.png");
          await viewer.screenshot({path:path.join(output,mode==="bulk" ? "browser-viewer.png" : "lossless-menu.png")});
          console.log(label+" on the frozen menu: "+length+" wire bytes for "+front.length+" RGB565 bytes.");
        }
      }
      console.log("ISO "+expectedCRC+" matched all "+(WIDTH*HEIGHT)+" menu pixels via raw, lossless and EP0.");
      // Run the real viewer comparison against the same compiled capture service.
      // Advance the modeled UI independently of EP0, including the idle window.
      const pixelsBefore = [nReads, bulkLengths.length];
      measuring = true;
      const clock = setInterval(() => probe.tick(30), 30);
      try {
        await viewer.locator("#prepare").click();
        await viewer.waitForFunction(() => document.querySelector("#prep-result").textContent.includes("Scope Lossless")
          || document.querySelector("#status").classList.contains("error"), null, {timeout:90000});
        assert.match(await viewer.locator("#status").innerText(), /comparison complete/i);
        const report = await viewer.locator("#prep-result").innerText();
        assert.match(report, /Scope UI without captures[^\n]*mean 30\.0 ms/);
        assert.match(report, /Scope Raw · 20 samples/);
        assert.match(report, /Scope Lossless · 20 samples/);
        assert.deepEqual([nReads, bulkLengths.length], pixelsBefore);
        assert.equal(capturing,false);
        await viewer.screenshot({path:path.join(output,"preparation.png"),fullPage:true});
        console.log("Timing report matched the modeled 30 ms idle cadence and both 20-frame series without reading pixels.");
      } finally {
        clearInterval(clock);
        measuring = false;
      }
      for (const mode of ["bulk","lossless"]) {
        await transport.selectOption(mode);
        await viewer.evaluate(watchLiveDraws, liveFrames.map(frame => frame.toString("base64")));
        liveBegins=0;
        live=true;
        const previous=bulkLengths.length;
        await stream.click();
        await viewer.waitForFunction(count =>
          (window.liveDraws.count>=count && parseFloat(document.querySelector("#fps").textContent)>0) ||
          document.querySelector("#status").classList.contains("error"),liveFrames.length,{timeout:90000});
        assert.equal(await viewer.locator("#status").evaluate(el=>el.classList.contains("error")),false,
          await viewer.locator("#status").innerText());
        await viewer.screenshot({path:path.join(output,mode==="bulk" ? "live-viewer.png" : "lossless-live.png")});
        await stream.click();
        await viewer.waitForFunction(()=>!document.querySelector("#capture").disabled);
        live=false;
        if(mode==="lossless") await viewer.screenshot({path:path.join(output,"lossless-comparison.png")});
        const audit=await viewer.evaluate(()=>{window.endDrawAudit();return window.liveDraws;});
        const lengths=bulkLengths.slice(previous);
        assert.equal(audit.mismatch,null,mode+" displayed a frame that differs from its firmware scanout");
        assert.ok(audit.count>=liveFrames.length && audit.count<=liveBegins);
        assert.equal(capturing,false,"A snapshot is still active after Stop stream");
        assert.equal(nReads,300,"Stream used EP0 for pixel data");
        assert.ok(lengths.length>=audit.count);
        assert.ok(lengths.every(size=>mode==="bulk" ? size===front.length : size>0 && size<front.length));
        console.log(mode+" live: "+audit.count+" displayed frames matched in order. Payloads for the open menu, grid, dragged M and RUN: "+
          lengths.slice(0,liveFrames.length).join(", ")+" B.");
      }
      // Capture the compact and fitted layouts with real frames from the compiled image.
      await debug.uncheck();
      await stream.click();
      await viewer.waitForFunction(() => parseFloat(document.querySelector("#fps").textContent)>0);
      await viewer.screenshot({path:path.join(output,"compact.png")});
      await viewer.locator("#fullscreen").click();
      await viewer.screenshot({path:path.join(output,"window-fit.png")});
      await viewer.keyboard.press("Escape");
      await stream.click();
      await viewer.waitForFunction(()=>!document.querySelector("#capture").disabled);
      // Incompressible alternating pixels request lossless mode but travel as raw.
      const alternating=Buffer.alloc(front.length);
      for(let off=0;off<alternating.length;off+=4) alternating.writeUInt32LE(0x07e0f81f,off);
      probe.setPixels(alternating);
      await viewer.locator("#capture").click();
      await viewer.waitForFunction(()=>document.querySelector("#metrics").textContent.includes("raw fallback") ||
        document.querySelector("#status").classList.contains("error"),null,{timeout:90000});
      assert.match(await viewer.locator("#status").innerText(),/^Snapshot received/);
      assert.equal(bulkLengths.at(-1),front.length);
      assert.ok((await readCanvas565(screen)).equals(alternating),"Raw fallback differs from its simulator scanout");
      console.log("The lossless viewer also received an incompressible frame, displayed raw fallback and restored every pixel.");
      await viewer.locator("#disconnect").click();
    } finally { probe.stop(); }
  } finally { await browser.close(); }
}
module.exports = {installBridge, readCanvas565};
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
