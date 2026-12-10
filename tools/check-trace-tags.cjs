// Compare the native CH1/CH2, H and T marker renderer against the stock ARM
// binary. Run it on a patterned RGB565 surface so lost and extra ink both count.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { modName } = require("../firmware.json");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

async function markerFrames(browser, iso, gestureEntry = null) {
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  try {
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(project, "local/simulator/FDPOS_Tedval.html")).href);
    await page.waitForFunction(() => notice.error || !document.querySelector("#loadIso").disabled);
    assert.ok(!(await page.evaluate(() => notice.error)), await page.locator("#status").textContent());
    await page.locator("#iso").setInputFiles(iso);
    const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
    await page.waitForFunction(v => notice.error || (!operation && lastFrame?.isoCRC === v), crc);
    assert.ok(!(await page.evaluate(() => notice.error)), await page.locator('#status').textContent());
    const worker = page.workers()[0];
    const frames = await worker.evaluate(() => {
      const c = panel.cpu, words = new Uint16Array(c.m.buffer, SCENE - RAM, W * H);
      const pattern = Uint16Array.from(words, (_, i) => (i * 13 + 937) & 0xffff);
      const results = [];
      for (const zoom of [0, 1]) {
        c.write(SYS + 0x2aa, zoom, 1);
        for (const [a,b] of [[251,251], [245,251], [365,171], [603,593], [-32,-46]]) {
          for (const mask of [0, 1, 2, 3]) {
            for (const handles of [0, 1]) {
              c.write(SYS + 0x3e, mask & 1, 1);
              c.write(SYS + 0x102, (mask >> 1) & 1, 1);
              c.write(SYS + 0x60, a);
              c.write(SYS + 0x120, b);
              c.write(SYS + 0x274, handles, 1);
              c.write(SYS + 0x275, handles, 1);
              c.write(SYS + 0x580, handles, 1);
              c.run(0x4002ea38, [0x336699]);
              c.run(0x4002cccc, [0x42e658d8]);
              c.write(0x40095498, SCENE);
              words.set(pattern);
              // Factory marker pass; M is overlaid by the caller.
              try { c.run(0x40023ea4); }
              catch (e) { throw Error(JSON.stringify({ zoom, a, b, mask, handles }) + ': ' + e.message); }
              results.push({ zoom, a, b, mask, handles, colour: c.read(0x42e68664), font: c.read(0x42e68c74),
                crc: crc32(new Uint8Array(words.buffer, words.byteOffset, words.byteLength)) });
            }
          }
        }
      }
      return results;
    });
    if (gestureEntry !== null) {
      // Pan H against the left edge, then clamp CH1 to the same corner.
      // Press black ink inside the green H, then an exposed bit of CH1.
      const owners = await worker.evaluate(entry => {
        const c = panel.cpu, top = c.read(SYS + 6, 2), height = c.read(SYS + 10, 2);
        const split = Math.floor(height / 3), hits = [];
        c.write(SYS + 0x3e, 1, 1);
        c.write(SYS + 0x102, 0, 1);
        c.write(SYS + 0x580, 1, 1);
        c.write(SYS + 0x60, height + 900);
        for (const [delay, scale] of [[0x570, 0x590], [0x578, 0x5a0]]) {
          const time = c.m.getBigInt64(SYS - RAM + scale, true) || 1000000n;
          c.m.setBigInt64(SYS - RAM + delay, -950n * time, true);
        }
        for (const [zoom, dy] of [[0, 0], [1, 0], [1, split + 1]]) {
          c.write(SYS + 0x2aa, zoom, 1);
          for (const [x, offset] of [[10, 0], [1, -5]]) {
            c.write(TOUCH + 4, x, 2);
            c.write(TOUCH + 6, top + dy + 8 + offset, 2);
            c.write(TOUCH + 12, 1, 1);
            hits.push(c.run(entry));
          }
        }
        // The hardware touch service sends held coordinates with event 0 and
        // contact byte 1 while the plot requests repeats. Check a full gesture.
        c.write(SYS + 0x2aa, 0, 1);
        c.write(SYS + 0x671, 0, 1);
        c.write(SYS + 0x60, 251);
        c.write(0x42e61ff8, 0, 1);
        const y = top + height - 252;
        c.write(TOUCH + 4, 8, 2);
        c.write(TOUCH + 6, y, 2);
        c.write(TOUCH + 12, 1, 1);
        c.write(TOUCH + 13, 1, 1);
        c.run(entry);
        const repeat = [c.read(0x42e61ff8, 1)];
        c.write(TOUCH, 8, 2);
        c.write(TOUCH + 2, y + 14, 2);
        c.write(TOUCH + 12, 0, 1);
        c.run(entry);
        repeat.push(c.read(0x42e61ff8, 1), c.read(SYS + 0x60));
        c.write(TOUCH + 8, 8, 2);
        c.write(TOUCH + 10, y + 14, 2);
        c.write(TOUCH + 12, 2, 1);
        c.write(TOUCH + 13, 0, 1);
        c.run(entry);
        repeat.push(c.read(0x42e61ff8, 1), c.read(SYS + 0x60));
        return { hits, repeat };
      }, gestureEntry);
      assert.deepEqual(owners.hits, [0, 1, 0, 1, 0, 1], "Covered H and exposed CH1 must retain separate targets");
      assert.deepEqual(owners.repeat, [1, 1, 237, 0, 237], "Held samples must move CH1 before release and end repeat delivery");
    }
    return frames;
  } finally { await page.close(); }
}

async function run() {
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]
  });
  try {
    const stock = await markerFrames(browser, path.join(project, "build/stock/DPOS350P.iso"));
    const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
    const symbol = map.match(/^\s*(0x[0-9a-f]+)\s+math_marker_gesture$/m);
    assert.ok(symbol, "Missing Thumb gesture entry in the linker map");
    const math = await markerFrames(browser, path.join(project, `build/math/${modName}.iso`), Number(symbol[1]) | 1);
    assert.equal(math.length, stock.length);
    for (const field of ["crc", "font", "colour"]) {
      const bad = stock.filter((row, i) => row[field] !== math[i][field]);
      assert.equal(bad.length, 0, field + " differs in " + bad.length + " cases; first: " + JSON.stringify(bad[0]));
    }
    console.log("PASS All " + stock.length + " stock marker frames, including overlap and both limits");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
