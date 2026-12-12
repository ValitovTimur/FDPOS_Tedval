// Operate native window 32 in the actual update ISO. The simulator supplies
// the USB peripheral boundary; this test does not enumerate a physical PC.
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
const output = path.resolve(process.argv[2] || path.join(root, "build/checks/usb-selector"));
const main = [1,2,3,4,5];

async function run() {
  const iso = await fs.readFile(path.join(root, "build/math", modName + ".iso"));
  const map = await fs.readFile(path.join(root, "build/math/math.map"), "utf8");
  const symbol = name => {
    const row = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(row, "Missing " + name);
    return Number(row[1]);
  };
  const storage = symbol("usb_selector_storage");
  await fs.mkdir(output, {recursive:true});
  const browser = await chromium.launch({executablePath:path.join(runtime, "edge/msedge.exe"),
    headless:true, args:["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    const page = await browser.newPage({viewport:{width:1450,height:950}});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(root,"local/simulator/FDPOS_Tedval.html")).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), crc32(iso).toString(16).padStart(8,"0").toUpperCase());
    const worker = page.workers()[0], lcd = page.locator("#lcd"), box = await lcd.boundingBox();
    async function tap(x,y) {
      await page.mouse.click(box.x+(x+.5)*box.width/1022, box.y+(y+.5)*box.height/600);
      await idle();
    }
    async function save(name) {
      const b64=await lcd.evaluate(canvas => canvas.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output,name+".png"),Buffer.from(b64,"base64"));
    }
    const state = () => worker.evaluate(addr=>{
      const c=panel.cpu, x=c.read(0x42e646e6,2), y=c.read(0x42e646e8,2),
        w=c.read(0x42e646ea,2), h=c.read(0x42e646ec,2), left=x+((w-414)>>1),
        top=y+((h-136)>>1)-12;
      return {layers:panel.menu(), storage:c.read(addr,1), left, top, yReturn:y+h-24,
        colors:[top+4,top+72].map(py=>panel.frame[py*1022+left+4]),
        picture:panel.frame[200*1022+400], device:c.read(0x42e68d1f,1),
        calls:[...self.selectorTestCalls]};
    },storage);
    await worker.evaluate(() => {
      self.selectorTestCalls=[];
      for (const [addr,event] of [[0x4006b6a4,"init"],[0x40069034,"exit disk"]]) {
        const old=panel.hooks.get(addr);
        assertHook(old);
        panel.hooks.set(addr, cpu => {
          self.selectorTestCalls.push(event==="init" ? "init "+cpu.r[0] : event);
          if (event === "init" && cpu.r[0] === 5 && self.failNextSnapshotInit) {
            self.failNextSnapshotInit = false;
            cpu.r[0] = 0xffffffff;
            return;
          }
          old(cpu);
        });
      }
      function assertHook(hook) { if (!hook) throw new Error("Missing simulated USB controller hook"); }
    });
    async function openSelector() {
      await tap(45,24);
      await tap(330,200);
      const s=await state();
      assert.deepEqual(s.layers,[32]);
      assert.equal(s.storage,0);
      assert.deepEqual(s.colors,[0x2124,0x2124],"Two native choice rows are visible");
      return s;
    }
    const baseline = (await state()).calls;
    let s = await openSelector();
    assert.deepEqual(s.calls,baseline,"Entering the selector must not start USB");
    await save("01-usb-connect");
    await tap(510,s.top+64);
    assert.deepEqual((await state()).layers,[32],"Gap between choices must ignore taps");
    await tap(510,s.yReturn);
    assert.deepEqual((await state()).layers,main);
    assert.deepEqual((await state()).calls,baseline,"Cancelling should not remount storage");

    s=await openSelector();
    await tap(510,s.top+30);
    s=await state();
    assert.deepEqual(s.layers,[32]);
    assert.equal(s.storage,1);
    assert.equal(s.device,4,"File Sharing starts the factory disk profile");
    assert.equal(s.picture,0x18c3,"Factory monitor graphic is visible");
    assert.deepEqual(s.calls.slice(baseline.length),["init 4"]);
    await save("02-file-sharing");
    await tap(510,s.yReturn);
    assert.deepEqual((await state()).layers,main);
    assert.equal((await state()).calls.at(-1),"exit disk");
    assert.equal((await state()).device,0,"Stock exit releases the disk before the next selection");

    s=await openSelector();
    await worker.evaluate(()=>{ self.failNextSnapshotInit = true; });
    await tap(510,s.top+98);
    assert.deepEqual((await state()).layers,[32],"A failed controller start keeps the choices open");
    assert.equal((await state()).device,0,"A failed start leaves the port idle for another attempt");
    await tap(510,s.top+98);
    assert.deepEqual((await state()).layers,main,"Mirroring returns to the live scope");
    assert.equal((await state()).device,5,"The simulator received the dedicated USB profile");
    await tap(157,24);
    assert.deepEqual((await state()).layers,[...main,10]);
    await save("03-live-function");
    await tap(870,94);
    s=await openSelector();
    await save("04-stop-mirroring");
    await tap(510,s.yReturn);
    assert.equal((await state()).device,5,"Return preserves the existing session");
    s=await openSelector();
    await tap(510,s.top+98);
    assert.deepEqual((await state()).layers,main);
    assert.equal((await state()).device,0,"Local Stop detaches the USB peripheral");
    s=await openSelector();
    await tap(510,s.top+98);
    s=await openSelector();
    await tap(510,s.top+30);
    s=await state();
    assert.equal(s.storage,1,"Can switch directly from mirroring to disk");
    assert.equal(s.calls.at(-1),"init 4");
    await tap(510,s.yReturn);
    assert.deepEqual((await state()).layers,main);
    console.log("Native USB selector, cancel, storage, return, mirroring, local stop and mode switching passed");
    console.log(output);
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
