// Save, read and select power-on slots through the firmware's System menu.
// A page reload destroys the worker and RAM; only the browser's virtual SPI survives.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const { modName } = require("../firmware.json");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(project, "build/checks/save-config"));

async function run() {
  const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
  const names = ["math_enabled", "math_operation", "math_trace_hidden_mask", "math_scale_uv", "math_zero_y", "math_label_variant"];
  const symbols = Object.fromEntries(names.map(name => {
    const m = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(m, name);
    return [name, Number(m[1])];
  }));
  const iso = path.join(project, "build/math", modName + ".iso");
  const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    await fs.mkdir(output, {recursive: true});
    const page = await browser.newPage({viewport: {width:1450, height:950}, locale:"en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(project, "local/simulator/FDPOS_Tedval.html")).href);
    const lcd = page.locator("#lcd");
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), crc);
    const box = await lcd.boundingBox();
    const point = (x, y) => [box.x+(x+.5)*box.width/1022, box.y+(y+.5)*box.height/600];
    const worker = () => page.workers()[0];
    const state = () => worker().evaluate(s => {
      const c = panel.cpu;
      return {
        on: c.read(s.math_enabled,1), operation: c.read(s.math_operation,1), style: c.read(s.math_label_variant,1),
        hidden: c.read(s.math_trace_hidden_mask,1), scale: c.read(s.math_scale_uv), zero: c.read(s.math_zero_y),
        ch1Scale: c.read(SYS+0x50), ch2Scale: c.read(SYS+0x110)
      };
    }, symbols);
    async function tap(x, y) {
      await page.mouse.click(...point(x,y));
      await idle();
    }
    async function frame(name) {
      const url = await lcd.evaluate(canvas => canvas.toDataURL("image/png"));
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(url.split(",")[1], "base64"));
    }
    async function profile(action, slot, screenshot) {
      await tap(45,24);
      await tap(330,80);
      await tap(500,{save:80, read:140, power:200}[action]);
      assert.equal(await worker().evaluate(() => panel.menu().at(-1)),8);
      if (screenshot) await frame(screenshot);
      await tap(830,80+60*(slot-1));
      assert.equal(await worker().evaluate(() => panel.menu().at(-1)),7);
      await tap(980,410);
    }
    async function selectStyle(index) {
      await tap(911,383);
      await tap(846,433+35*index);
      assert.equal((await state()).style,index,"Selected style from Label Variants");
      await tap(875,92);
    }
    // Slot 2 uses style C and a changed native CH1 scale.
    await tap(987,407);
    await tap(157,24);
    await tap(440,260);
    await tap(505,260);
    await tap(860,294);
    await tap(720,345);
    await selectStyle(2);
    const {zero} = await state();
    await page.mouse.move(...point(10,zero)); await page.mouse.down(); await idle();
    await page.mouse.move(...point(10,405)); await idle(); await page.mouse.up(); await idle();
    await page.mouse.move(...point(987,334)); await page.mouse.down();
    await page.waitForTimeout(1250); await idle(); await page.mouse.up(); await idle();
    await tap(987,259); await tap(987,334);
    const a = await state();
    assert.deepEqual([a.on,a.operation,a.hidden,a.zero,a.style], [1,2,1,405,2]);
    assert.ok(a.scale > 0 && a.scale !== a.ch1Scale);
    await profile("save",2);
    // Slot 4 uses style E with Math off and only CH2 hidden.
    await tap(157,24); await tap(440,260); await tap(505,260);
    await tap(720,265); await tap(720,345); await tap(861,345); await selectStyle(4);
    await tap(987,407);
    const b = await state();
    assert.deepEqual([b.on,b.operation,b.hidden,b.style], [0,0,2,4]);
    assert.notEqual(a.ch1Scale,b.ch1Scale);
    await profile("save",4);
    await profile("read",2); assert.deepEqual(await state(),a,"Read configuration 2");
    await profile("read",4); assert.deepEqual(await state(),b,"Read configuration 4");
    await profile("power",2); assert.deepEqual(await state(),a,"Power-on immediately loads slot 2");
    await profile("power",2,"power-on-slot");
    await tap(157,24); await tap(505,260); await tap(720,345); await tap(875,92);
    assert.deepEqual(await state(),{...a, hidden:0},"Unsaved CH1 visibility changed in RAM");
    await page.locator("summary[data-text=firmware]").click();
    await page.locator("#reset").click(); await idle();
    await page.locator("summary[data-text=firmware]").click();
    await page.evaluate(() => window.scrollTo(0,0));
    assert.deepEqual(await state(),a,"Reset discarded unsaved visibility and restored the chosen slot");
    await profile("read",4);
    await page.reload(); await idle();
    assert.deepEqual(await state(),a,"New worker restored native and Math settings from virtual SPI");
    await frame("after-restart");
    await profile("power",4); await page.reload(); await idle();
    assert.deepEqual(await state(),b,"Power-on restores style E even with Math disabled");
    await profile("power",2); assert.deepEqual(await state(),a);
    console.log("PASS",crc,"styles C and E in independent slots with Math on and off, native fields, power-on, Reset and reload.");

    // A real factory ISO can load the native part and save a legacy profile.
    async function openIso(filename) {
      await page.locator("#iso").setInputFiles(filename);
      await page.waitForFunction(name => notice.error || lastFrame?.isoName===name,path.basename(filename));
      await idle();
    }
    const stock = path.join(project,"build/stock/DPOS350P.iso");
    await openIso(stock);
    await tap(987,407);
    const stockScale = await worker().evaluate(() => panel.cpu.read(SYS+0x50));
    await profile("save",5);
    await openIso(iso);
    await profile("read",5);
    const legacy = await state();
    assert.deepEqual([legacy.on,legacy.operation,legacy.hidden,legacy.scale,legacy.zero,legacy.style], [0,1,0,0,300,0]);
    assert.equal(legacy.ch1Scale,stockScale);
    await profile("read",2); assert.deepEqual(await state(),a);
    console.log("PASS factory ISO save → Math firmware read, native scale and Math defaults, other slot retained.");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
