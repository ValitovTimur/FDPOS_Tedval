// Compare the native cursor panel in both ISO images on the same RGB565 background.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const { modName } = require("../firmware.json");
const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

async function render(browser, iso, mathSymbol) {
  const page = await browser.newPage();
  try {
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(root, "local/simulator/FDPOS_Tedval.html")).href);
    await page.waitForFunction(() => ready && !operation && lastFrame);
    await page.locator("#iso").setInputFiles(iso);
    const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
    await page.waitForFunction(v => !operation && lastFrame?.isoCRC === v, crc);
    return await page.workers()[0].evaluate(symbol => {
      const c = panel.cpu;
      const frame = new Uint16Array(c.m.buffer, SCENE - RAM, W * H);
      const pattern = Uint16Array.from(frame, (_, i) => (i * 13 + 937) & 0xffff);
      const framebuffer = new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength);
      const readings = new Uint8Array(c.m.buffer, SYS - RAM + 0x818, 0x50);
      const cases = [];
      function capture(name, preservePixels) {
        c.write(0x40095498, SCENE);
        c.run(0x4002ea38, [0x336699]);
        c.run(0x4002cccc, [0x42e658d8]);
        frame.set(pattern);
        readings.fill(0x55);
        c.run(0x40031794);
        cases.push({name, readings: Array.from(readings), pixels: preservePixels ? crc32(framebuffer) : null});
      }
      for (const zoom of [0,1]) {
        c.write(SYS+0x2aa, zoom, 1);
        for (let mask=0; mask<4; mask++) {
          c.write(SYS+0x3e, mask & 1, 1);
          c.write(SYS+0x102, mask >> 1, 1);
          for (let cursors=0; cursors<4; cursors++) {
            c.write(SYS+0x802, cursors & 1, 1);
            c.write(SYS+0x803, cursors >> 1, 1);
            for (const math of [0,1]) {
              if (symbol) c.write(symbol, math, 1);
              for (const [y1,y2,gain] of [[121,375,200000],[390,7,50000000],[238,238,2000]]) {
                c.write(SYS+0x810, y1); c.write(SYS+0x814, y2);
                c.write(SYS+0x60, 59); c.write(SYS+0x120, 428);
                c.m.setBigInt64(SYS-RAM+0x50, BigInt(gain), true);
                c.m.setBigInt64(SYS-RAM+0x110, 1000000n, true);
                capture([zoom,mask,cursors,math,y1,y2,gain].join("/"), !math || !(cursors & 2));
              }
            }
          }
        }
        // Capture view, X-Y, and rolling acquisition suppress the stock panel.
        for (const address of [TOUCH+0x17, SYS+0x652, SYS+0x28]) {
          c.write(SYS+0x3c, 0, 1);
          c.write(address, 1, 1);
          capture("suppressed "+zoom+"/"+address, true);
          c.write(address, 0, 1);
        }
      }
      let crowdedCases = 0;
      if (symbol) {
        const bounds = [];
        const originalGet = c.hooks.get.bind(c.hooks);
        c.hooks.get = function(pc) {
          if (pc === 0x4002ecc4 && c.r[2] === 145) bounds.push([c.r[1], c.r[3]]);
          return originalGet(pc);
        };
        c.write(symbol, 1, 1);
        c.write(SYS+0x803, 1, 1);
        c.write(SYS+0x810, 92); c.write(SYS+0x814, 418);
        // Measure reserves its bottom rows in groups of six enabled readings.
        for (const zoom of [0,1]) for (const x of [0,1]) for (let mask=0; mask<4; mask++) {
          c.write(SYS+0x2aa, zoom, 1);
          c.write(SYS+0x802, x, 1);
          c.write(SYS+0x3e, mask & 1, 1); c.write(SYS+0x102, mask >> 1, 1);
          for (const count of [0,1,6,7,12,13,18,19,24]) {
            for (let i=0; i<24; i++) c.write(SYS+0x880+2*i, i<count ? (i<12 ? 1+i : 11-i) : 0, 2);
            c.write(SYS+0x29, 0, 1);
            bounds.length=0;
            frame.fill(0x1863);
            c.run(0x40031794);
            const test = "zoom="+zoom+" X="+x+" channels="+mask+" auto-measurements="+count;
            const yBlocks = 1+(mask & 1)+(mask >> 1);
            if (bounds.length !== x*5+4*yBlocks) throw Error("Incomplete cursor panel: "+test);
            const top = c.read(SYS+6,2)+(zoom ? 169 : 1);
            const limit = count ? 518 - 24 * Math.floor((count-1)/6) : c.read(SYS+6,2)+c.read(SYS+10,2);
            for (const [j,[y,h]] of bounds.entries()) {
              if (y<top || y+h>limit || (j && y!==bounds[j-1][0]+bounds[j-1][1]))
                throw Error("Overlapping panel or Measure: "+test+" row "+j+" at "+y+" h="+h+" limit="+limit);
              const header = x && j<5 ? !j : (j-5*x)%4===0;
              if (header) continue;
              let ink = 0;
              for (let yy=y; yy<y+h; yy++) for (let xx=29; xx<146; xx++) ink+=frame[yy*W+xx]===0xffff;
              if (ink<4) throw Error("Missing digits: "+test+" row "+j);
            }
            for (let yy=limit; yy<H; yy++) for (let xx=1; xx<146; xx++)
              if (frame[yy*W+xx]!==0x1863) throw Error("Cursor pixels over Measure or footer: "+test);
            crowdedCases++;
          }
        }
      }
      return {cases, crowdedCases};
    }, mathSymbol);
  } finally { await page.close(); }
}

async function run() {
  const map = await fs.readFile(path.join(root, "build/math/math.map"), "utf8");
  const symbol = map.match(/^\s*(0x[\da-f]+)\s+math_enabled\s*$/mi);
  assert.ok(symbol, "Missing math_enabled in the current linker map");
  const browser = await chromium.launch({executablePath:path.join(runtime, "edge/msedge.exe"), headless:true,
    args:["--disable-background-networking","--disable-sync","--no-first-run"]});
  try {
    const {cases:expected} = await render(browser, path.join(root, "build/stock/DPOS350P.iso"), 0);
    const {cases:actual,crowdedCases} = await render(browser, path.join(root, "build/math", modName+".iso"), Number(symbol[1]));
    assert.equal(actual.length, expected.length);
    for (let i=0; i<actual.length; i++) {
      assert.deepEqual(actual[i], expected[i], "Factory cursor compatibility: "+actual[i].name);
    }
    console.log("PASS", actual.length, "stock readout comparisons and",
      actual.filter(c => c.pixels !== null).length, "pixel-identical factory frames;", crowdedCases, "cursor layouts above Measure");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
