// Exercise the real Capture Output, Browser, and generator in the panel simulator.
// All instrument actions are touchscreen input. Reload drops guest RAM and starts a new worker.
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
const output = path.join(root, "build/checks/capture-output");

function correlation(capture, dac) {
  // File ordinates grow downwards. DAC codes grow upwards.
  const source = dac.map((_, i) => -capture[Math.floor(i * capture.length / dac.length)]);
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  const a = mean(source), b = mean(dac);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < dac.length; ++i) {
    const x = source[i] - a, y = dac[i] - b;
    ab += x * y; aa += x * x; bb += y * y;
  }
  return ab / Math.sqrt(aa * bb);
}

async function run() {
  const image = await fs.readFile(path.join(root, "build/math", modName + ".iso"));
  const expectedCRC = crc32(image).toString(16).padStart(8, "0").toUpperCase();
  const map = await fs.readFile(path.join(root, "build/math/math.map"), "utf8");
  function symbol(name) {
    const match = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(match, name);
    return Number(match[1]);
  }
  const symbols = {hidden: symbol("math_trace_hidden_mask"), selected: symbol("capture_math_selected")};
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    await fs.mkdir(output, {recursive: true});
    const page = await browser.newPage({viewport: {width:1450, height:950}, locale:"en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(root, "local/simulator/FDPOS_Tedval.html")).href);
    const lcd = page.locator("#lcd");
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), expectedCRC);
    const box = await lcd.boundingBox();
    async function tap(x, y) {
      await page.mouse.click(box.x+(x+.5)*box.width/1022, box.y+(y+.5)*box.height/600);
      await idle();
    }
    async function frame(name) {
      const url = await lcd.evaluate(canvas => canvas.toDataURL("image/png"));
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(url.split(",")[1], "base64"));
    }
    const worker = () => page.workers()[0];
    const state = () => worker().evaluate(symbols => {
      const c = panel.cpu, gen = 0x42e3f984;
      function words(address, count) {
        const pos = (address-RAM)/2;
        return Array.from(c.u16.subarray(pos, pos+count));
      }
      const count = c.read(SYS+0xfa0, 2);
      return {
        layers: panel.menu(), ids: words(SYS+0xfa6, count),
        set: c.read(SYS+0x3da52e, 2), hidden: c.read(symbols.hidden, 1),
        math: c.read(symbols.selected, 1), mode: c.read(gen+0x2efa, 1),
        stored: words(SYS+0x3da548, c.read(SYS+0x3da53c)),
        file: words(gen+0x1f56, c.read(gen+0x2ef8, 2)),
        dac: words(gen+0xfb6, c.read(gen+0x2ef6, 2))
      };
    }, symbols);
    async function capture(y, math) {
      await tap(150,24); await tap(500,435);
      assert.ok((await state()).layers.includes(28), JSON.stringify((await state()).layers));
      await tap(987,y);
      const selection = await state();
      assert.equal(selection.math, Number(math));
      if (math) {
        assert.equal(selection.hidden, 3, "both physical traces hidden during M capture");
        await frame("hidden-inputs-m");
      }
      await tap(986,77); // Native save
      const result = await state();
      assert.ok(!result.layers.includes(28));
      assert.equal(result.stored.length, 317);
      return result.stored;
    }
    async function openBrowser() {
      await tap(360,22); await tap(650,198);
      assert.equal((await state()).layers.at(-1), 26);
    }
    const records = [];
    records.push(await capture(375,false));
    records.push(await capture(525,false));
    assert.equal(new Set(records[0]).size, 2, "native CH1 square");
    assert.ok(new Set(records[1]).size > 50, "native CH2 sine");
    await tap(157,24); await tap(440,260); await tap(505,260); await tap(720,265);
    await tap(720,345); await tap(861,345); await tap(875,92);
    records.push(await capture(550,true));
    assert.equal(Math.max(...records[2]), 65535);
    assert.equal(Math.min(...records[2]), 0);
    assert.ok(new Set(records[2]).size > 50);
    const before = worker();
    await page.reload(); await idle();
    assert.notEqual(worker(), before);
    const cold = await state();
    assert.deepEqual(cold.ids, [3,2,1], "native cold-start index");
    assert.deepEqual(cold.file, records[cold.set-1], "native cold-start capture load");
    // Read only directory metadata from the virtual card. All files were created by FatFs.
    const files = await worker().evaluate(() => {
      const decoder = new TextDecoder(), found = {};
      for (const block of projectSD.sectors.values()) {
        for (let offset=0; offset<512; offset+=32) {
          const file = decoder.decode(block.subarray(offset,offset+11));
          if (file === "DATA    CAP" || file === "NUM_TA~1SYS") {
            found[file] = new DataView(block.buffer,block.byteOffset).getUint32(offset+28,true);
          }
        }
      }
      return found;
    });
    assert.equal(files["DATA    CAP"],475000);
    assert.equal(files["NUM_TA~1SYS"],1004);

    const results = [];
    for (let id=1; id<=3; ++id) {
      await openBrowser();
      await tap(100 + (3-id)*204,110);
      const selected = await state();
      assert.equal(selected.set,id);
      assert.deepEqual(selected.file,records[id-1], "every file word after reload, id " + id);
      if (id===3) await frame("browser");
      await tap(80,566);
      await tap(720,565);
      if (id===1) {
        await tap(670,530); // Waveform grid
        await tap(870,310); // Capture
      }
      const playback = await state();
      assert.equal(playback.mode,14);
      assert.deepEqual(playback.file,records[id-1]);
      assert.equal(playback.dac.length,1250);
      const range = Math.max(...playback.dac) - Math.min(...playback.dac);
      assert.ok(range>15000 && range<=16383, "real 14-bit DAC excursion " + range);
      const match = correlation(records[id-1],playback.dac);
      assert.ok(match>.95, "record " + id + " to actual DAC correlation " + match);
      results.push({id, source:["CH1","CH2","M"][id-1], samples:records[id-1].length,
        dacSamples:playback.dac.length, dacRange:range, correlation:match});
      if (id===3) await frame("generator");
      await tap(150,90);
    }
    // After leaving all menus, the virtual GEN-to-CH1 cable must carry the DAC waveform.
    const loopback = await worker().evaluate(() => {
      const inputs = panel.inputs;
      inputs.sample();
      return {route:inputs.routes[0], volts:Array.from(inputs.samples[0]).slice(0,900)};
    });
    assert.equal(loopback.route,"gen");
    assert.ok(new Set(loopback.volts).size > 40, "Capture waveform reaches virtual CH1 input");
    await frame("loopback");
    // A real factory ISO can save a capture on the same card. The modified
    // Browser must load its original record and play it without conversion.
    const factoryISO = path.join(root, "local/stock/DPOS350P-FNIRSI-2025619.iso");
    await page.locator("#iso").setInputFiles(factoryISO);
    await page.waitForFunction(name => notice.error || lastFrame?.isoName===name, path.basename(factoryISO));
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), "0C65D29E");
    await tap(150,24); await tap(500,380);
    assert.ok((await state()).layers.includes(28), "factory Capture Output");
    await tap(987,375); await tap(986,77);
    const legacy = await state();
    assert.deepEqual(legacy.ids, [4,3,2,1], "factory save appended to the same card");
    assert.equal(new Set(legacy.stored).size, 2);
    await page.reload(); await idle(); await openBrowser();
    await tap(100,110);
    const migrated = await state();
    assert.equal(migrated.set,4);
    assert.deepEqual(migrated.file,legacy.stored,"original stock file read by the modified Browser");
    await tap(80,566); await tap(720,565); await tap(670,530); await tap(870,310);
    const stockPlayback = await state();
    assert.equal(stockPlayback.mode,14);
    assert.ok(correlation(legacy.stored,stockPlayback.dac)>.95,"factory file to modified generator");
    await fs.writeFile(path.join(output, "roundtrip.json"), JSON.stringify({isoCRC:expectedCRC,files,results,legacyRecordId:migrated.set},null,2)+"\n");
    console.log(expectedCRC,files,JSON.stringify(results));
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
