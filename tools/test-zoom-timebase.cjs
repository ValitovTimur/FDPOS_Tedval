// Drive the HOR panel through the touchscreen. Compare the rendered numbers to
// the same native digits and units on the single timebase, and measure the
// highlighted window directly on the LCD (independent of the guest's width).
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const player = path.resolve(process.argv[2] || path.join(project, "local/simulator/FDPOS_Tedval.html"));
const output = path.resolve(process.argv[3] || path.join(project, "build/checks"));
const external = process.argv[4] && path.resolve(process.argv[4]);

// Rows/columns in the factory HOR menu, in microseconds per division.
const scales = [
  [20000000, 10000000, 5000000, 2000000, 1000000, 500000],
  [200000, 100000, 50000, 20000, 10000, 5000],
  [2000, 1000, 500, 200, 100, 50],
  [20, 10, 5, 2, 1, .5],
  [.2, .1, .05, .02, .01, .005]
];

async function run() {
  const browser = await chromium.launch({ executablePath: path.join(runtime, "edge/msedge.exe"),
    headless: true, args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 } });
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    const idle = async () => {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!(await page.evaluate(() => notice.error)), await page.locator("#status").textContent());
    };
    await idle();
    if (external) {
      const expectedCrc = crc32(await fs.readFile(external)).toString(16).padStart(8, "0").toUpperCase();
      await page.locator("#iso").setInputFiles(external);
      await page.waitForFunction(crc => !operation && lastFrame?.isoCRC === crc, expectedCrc);
      await idle();
    }
    const crc = await page.evaluate(() => lastFrame.isoCRC);
    const stock = crc === "0C65D29E";
    console.log("ISO CRC32", crc);
    const worker = page.workers()[0], lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const at = (x, y) => [box.x + (x + .5)*box.width/1022, box.y + (y + .5)*box.height/600];
    async function tap(x, y) { await page.mouse.click(...at(x, y)); await idle(); }
    async function drag(x, y, toX, toY) {
      await page.mouse.move(...at(x,y)); await page.mouse.down(); await idle();
      await page.mouse.move(...at(toX,toY)); await idle(); await page.mouse.up(); await idle();
    }
    async function choose(us) {
      const row = scales.findIndex(values => values.includes(us));
      assert.ok(row >= 0);
      await tap(299, 565);
      await tap(328 + 85 * scales[row].indexOf(us), 173 + 83 * row);
    }
    async function read() {
      return worker.evaluate(() => {
        const c = panel.cpu;
        const wide = offset => Number(c.m.getBigInt64(SYS - RAM + offset, true));
        function glyphs(first, last) {
          const columns = [];
          for (let x = first; x <= last; x++) {
            let bits = 0;
            for (let y = 580; y < 600; y++) if (panel.frame[y * W + x] > 0x8000) bits |= 1 << (y-580);
            columns.push(bits);
          }
          while (columns.length && !columns[0]) columns.shift();
          while (columns.length && !columns.at(-1)) columns.pop();
          return columns.join(",");
        }
        const edges = [];
        for (let x = 1; x < 949; x++) {
          let count = 0;
          for (let y = 70; y < 190; y++) if (panel.frame[y*W + x] === 0xad55) count++;
          if (count > 100) edges.push(x);
        }
        const brownColumns = [0, 0];
        for (let x = 35; x < 930; x += 16) {
          for (const [pane, [top,bottom]] of [[55,205],[227,505]].entries()) {
            for (let y = top; y < bottom; y++) {
              const p = panel.frame[y*W+x], r = p>>11, g = (p>>5)&63, b = p&31;
              if (r >= 16 && r-b >= 8 && g > 2*b+4 && g < 2*r-4) { brownColumns[pane]++; break; }
            }
          }
        }
        return { brownColumns, zoom: c.read(SYS + 0x2aa, 1), stopped: c.read(SYS+0x3c, 1),
          main: wide(0x590) / 1e6, detail: wide(0x5a0) / 1e6, width: c.read(SYS+8, 2),
          capturedIndex: c.read(SYS + 0x5b0, 1), index: c.read(SYS + 0x588, 1),
          delay: wide(0x570), detailDelay: wide(0x578), edges,
          single: glyphs(305,395), left: glyphs(270,335), right: glyphs(338,395) };
      });
    }
    async function captureDigest() {
      return worker.evaluate(() => [0x42ac7cf4, 0x42b29f44].map(base =>
        crc32(new Uint8Array(panel.cpu.m.buffer, base-RAM, 2 * panel.cpu.read(SYS+0x454)))));
    }
    const refs = new Map();
    function checkSingle(s, value) {
      assert.equal(s.zoom, 0);
      assert.equal(s.main, value);
      assert.equal(s.single, refs.get(value), "HOR single-screen label");
      assert.deepEqual(s.edges, [], "Zoom frame remaining on the full grid");
    }
    function checkSplit(s, main, detail, step) {
      const label = step + " at " + main + "/" + detail + " us/div";
      assert.equal(s.zoom, 1, label + ": Zoom flag");
      assert.deepEqual([s.main,s.detail], [main,detail], label + ": active timebases");
      assert.equal(s.left, refs.get(main), label + ": left HOR digit and unit pixels");
      assert.equal(s.right, refs.get(detail), label + ": right HOR digit and unit pixels");
      assert.equal(s.edges.length, 2, label + ": two visible overview boundaries");
      const expectedWidth = s.width * detail / main;
      assert.ok(Math.abs((s.edges[1] - s.edges[0])-expectedWidth) <= 2, label + ": unexpected LCD boundaries " + s.edges);
      return (s.edges[0]+s.edges[1])/2;
    }
    // Reference captions have the "M = " prefix at x=275..299, so read just
    // the following value. Each template is tied to a real, distinct menu tile.
    for (const value of [.005, .01, 2, 5, 10, 20, 50, 100]) {
      await choose(value);
      const s = await read();
      assert.equal(s.main, value, "HOR menu selection");
      assert.ok(s.single.length, "Empty reference caption");
      refs.set(value, s.single);
    }
    assert.equal(new Set(refs.values()).size, refs.size, "Distinct timebase tiles must have distinct LCD labels");

    await drag(10,300,10,180);
    await worker.evaluate(async () => {
      const channel = (hz, vpp, phase) => ({ route: "ext", wave: 0, hz, vpp, phase, offset: 0, duty: 50 });
      await handle({ type: "settings", settings: { channels: [channel(8000,.5,0), channel(16000,.24,45)],
        cutoff:100000, filterType:"rc", q:1 } });
    });
    if (!stock) {
      await tap(157, 24); await tap(440, 260); await tap(875,92); await drag(10,300,10,412);
    }

    async function cycle(main, detail, second, save = false) {
      const original = await read(); checkSingle(original, main);
      await tap(900,24);
      const start = await read();
      const before = checkSplit(start, main, detail, "entry");
      assert.equal(start.delay, original.delay, "Entering Zoom moved the overview");
      // Drag the native green H at the top of the detail pane.
      await drag(475,223,555,223);
      const moved = await read(), after = checkSplit(moved, main, detail, "pan");
      assert.ok(Math.abs(after-before) > 10, "The visible selection must respond to panning");
      assert.equal(moved.delay, original.delay, "Panning the detail moved the overview");
      if (save && !stock) {
        assert.ok(moved.brownColumns.every(n => n >= 45), "Math trace missing from one of the Zoom panes");
        const pixels = await lcd.evaluate(el => el.toDataURL("image/png").split(",")[1]);
        await fs.mkdir(output, { recursive:true });
        await fs.writeFile(path.join(output,"zoom-timebase-100us.png"), Buffer.from(pixels,"base64"));
      }
      if (second) { await choose(second); checkSplit(await read(), main, second, "change detail"); }
      await tap(900,24);
      const exit = await read(); checkSingle(exit, main);
      assert.equal(exit.delay, original.delay, "Exiting Zoom moved the full-grid time origin");
      await tap(900,24); checkSplit(await read(), main, detail, "repeat entry");
      await tap(900,24); checkSingle(await read(), main);
      console.log("PASS", original.stopped ? "STOP" : "RUN", main, "→", detail,
        "us/div; overview pixels", start.edges, "→", moved.edges);
    }
    await cycle(100,50,20,true);
    await choose(5); await cycle(5,2,null);

    await choose(20); await tap(987,34);
    const frozen = await read(), samples = await captureDigest();
    assert.equal(frozen.stopped,1);
    await choose(100);
    // Force the displayed HOR to differ from the stopped acquisition.
    assert.notEqual((await read()).index, frozen.index);
    if (stock) {
      // The factory firmware restores the acquired timebase on entry under STOP.
      await tap(900,24);
      const factory = await read();
      assert.equal(factory.zoom,1);
      assert.deepEqual([factory.main,factory.detail], [20,10], "Factory STOP baseline");
      console.log("STOCK STOP entered at the acquired 20/10 after selecting 100 us/div");
      await tap(900,24);
    } else {
      await cycle(100,50,20);
      await choose(5);
      await drag(475,55,495,55);
      const panned = await read();
      assert.notEqual(panned.delay, 0, "Drag the full-grid H before entering Zoom");
      assert.equal(panned.capturedIndex, frozen.index, "Stopped capture must retain its acquisition timebase");
      await tap(900,24);
      const finer = await read();
      checkSplit(finer,5,2,"panned STOP entry");
      assert.equal(finer.detailDelay, panned.delay, "Open the lens over the displayed time origin");
      await choose(10);
      checkSplit(await read(),5,2,"reject a detail coarser than the displayed overview");
      await tap(900,24);
      const exit = await read();
      checkSingle(exit,5);
      assert.equal(exit.delay, panned.delay, "Retain the panned full-grid time origin");
      await drag(495,55,475,55);
      console.log("PASS STOP panned 5/2 us/div with a capture made at 20 us/div");
    }
    assert.deepEqual(await captureDigest(), samples, "Zoom or display rescaling overwrote the stopped recording");
    await tap(987,34);
    assert.equal((await read()).stopped,0);
    await choose(.01); await cycle(.01,.005,null);
    await choose(.005);
    await tap(900,24); checkSingle(await read(),.005);
    console.log("PASS fastest timebase retained when no shorter Zoom step exists");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
