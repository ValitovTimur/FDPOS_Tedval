// Exercise the actual Function layer, both previews of each style, and M tags on the LCD.
// Only the two external signals are injected. All settings are changed by front-panel touches.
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
const output = path.resolve(process.argv[2] || path.join(root, "build/checks/label-variants"));
const main = [1, 2, 3, 4, 5], blue = 0x045f, grey = 0x4228, panelColor = 0x2104;
const styles = [0, 1, 2, 3, 4];

async function run() {
  const image = await fs.readFile(path.join(root, "build/math", modName + ".iso"));
  const expected = crc32(image).toString(16).padStart(8, "0").toUpperCase();
  const map = await fs.readFile(path.join(root, "build/math/math.map"), "utf8");
  const symbols = {};
  for (const name of ["math_label_variant", "math_popup_open", "math_enabled", "math_operation",
                      "math_trace_hidden_mask", "math_scale_uv", "math_zero_y", "math_selected"]) {
    const row = map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(row, "Missing " + name + " in math.map");
    symbols[name] = Number(row[1]);
  }

  await fs.mkdir(output, {recursive: true});
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    const page = await browser.newPage({viewport: {width: 1450, height: 950}, locale: "en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(root, "local/simulator/FDPOS_Tedval.html")).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), expected, "Simulator must embed the tested ISO");
    const worker = page.workers()[0], lcd = page.locator("#lcd"), box = await lcd.boundingBox();
    const point = (x, y) => [box.x + (x+.5)*box.width/1022, box.y + (y+.5)*box.height/600];
    async function tap(x, y) { await page.mouse.click(...point(x,y)); await idle(); }
    async function drag(from, to) {
      await page.mouse.move(...point(10,from)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(10,to)); await idle(); await page.mouse.up(); await idle();
    }
    async function save(name) {
      const png = await lcd.evaluate(c => c.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(png, "base64"));
    }

    // Hash only the areas of interest on the stopped LCD. The first hash spans
    // both flyouts, including the bottom toolbar and the gaps between panels.
    const read = () => worker.evaluate(s => {
      const c = panel.cpu, byte = key => c.read(s[key],1), at = (x,y) => panel.frame[y*W+x];
      function digest(x, y, w, h) {
        const a = new Uint16Array(w*h);
        for (let j=0; j<h; j++) a.set(panel.frame.subarray((y+j)*W+x,(y+j)*W+x+w),j*w);
        return crc32(new Uint8Array(a.buffer));
      }
      const top=c.read(SYS+6,2), height=c.read(SYS+10,2), zoom=c.read(SYS+0x2aa,1);
      const zero=c.read(s.math_zero_y), d=zero+1-top;
      const centers=zoom ? [top+Math.floor(d/3), top+Math.floor(height/3)+1+Math.floor(2*d/3)] : [zero];
      return {
        layers:panel.menu(), popup:byte("math_popup_open"), style:byte("math_label_variant"),
        on:byte("math_enabled"), op:byte("math_operation"), hidden:byte("math_trace_hidden_mask"),
        scale:c.read(s.math_scale_uv), selected:byte("math_selected"), zoom, zero,
        channels:[c.read(SYS+0x50),c.read(SYS+0x110),c.read(SYS+0x60),c.read(SYS+0x120)],
        flyouts:digest(556,231,395,369), graph:digest(106,44,845,556), tag:digest(1,zero-8,90,28),
        // The text of C lies entirely on its solid flag, independent of the waveform and Zoom shading.
        captions:centers.map(y=>digest(22,y-5,33,11)),
        arrows:[at(502,260),at(911,379),at(911,391),at(905,391)],
        joins:[at(558,260),at(558,320),at(911,407),at(735,407)],
        buttons:Array.from({length:5},(_,i)=>at(575,428+35*i)),
        previews:Array.from({length:5},(_,i)=>[609,775].map(left=>{
          let label=0,wave=0;
          for(let y=419+35*i;y<449+35*i;y++) for(let x=0;x<160;x++) {
            if(at(left+x,y)===0xbbca) { if(x<89) label++; else if(x>100) wave++; }
          }
          return {label,wave};
        }))
      };
    },symbols);
    function expectTable(a, style) {
      assert.deepEqual(a.layers,[...main,10]);
      assert.equal(a.popup,2); assert.equal(a.style,style);
      assert.deepEqual(a.buttons,styles.map(i=>i===style?blue:grey),"Exactly one selected style");
      assert.deepEqual(a.arrows,[blue,blue,blue,panelColor],"Math points right and Label Variants points down");
      for (const j of [0,2]) {
        assert.equal(a.joins[j],panelColor,"Missing join at its parent control");
        assert.notEqual(a.joins[j+1],panelColor,"Missing gap away from its parent control");
      }
      for(const [plain,signal] of a.previews) {
        assert.ok(plain.label>45 && signal.label>45,"Missing M marker in a preview");
        assert.equal(plain.wave,0,"Unexpected trace in the left preview");
        assert.ok(signal.wave>20,"Missing trace in the right preview");
      }
    }

    // Same channel positions, sources and gain as the design review.
    await drag(300,180); await tap(985,407);
    await worker.evaluate(async () => {
      const ext=(hz,vpp,phase)=>({route:"ext",wave:0,hz,vpp,phase,offset:0,duty:50});
      await handle({type:"settings",settings:{channels:[ext(40000,.48,0),ext(80000,.16,45)],
        cutoff:100000,filterType:"rc",q:1}});
    });
    await idle(); await tap(157,24); await tap(440,260); await tap(875,92); await drag(300,410); await tap(987,34);
    const grid=await read();
    const topGap = () => worker.evaluate(() => Array.from({length:4},(_,j)=>
      Array.from(panel.frame.subarray((44+j)*W+119,(44+j)*W+196))).flat());
    assert.ok((await topGap()).every(v=>v===0),"Stale join under the Function button");
    assert.deepEqual([grid.style,grid.on,grid.op,grid.hidden,grid.scale],[0,1,1,0,500000]);
    await tap(157,24); const fn=await read(); assert.equal(fn.popup,0); await save("01-function");
    assert.ok((await topGap()).filter(v=>v===panelColor).length>260,"Missing Function join on the first frame");
    await tap(505,260); const math=await read(); assert.equal(math.popup,1); await save("02-math");
    await tap(911,383); const a=await read(); expectTable(a,0); await save("03-label-variants");
    // Tapping a separator or the gap over the native waveform/toolbar must never pass through.
    for(const [x,y] of [[558,492],[740,407],[653,451],[558,567]]) {
      await tap(x,y); const unchanged=await read(); expectTable(unchanged,0);
      assert.equal(unchanged.graph,a.graph,"A gap or separator processed a touch at "+[x,y]);
    }
    await tap(635,383); assert.equal((await read()).flyouts,math.flyouts,"Child left pixels on the grid or toolbar");
    await tap(505,260); assert.equal((await read()).flyouts,fn.flyouts,"Math left pixels on the grid or toolbar");
    await tap(505,260); await tap(635,383);
    const tags=new Set();
    for(const x of [671,848]) for(const i of styles) {
      await tap(x,433+i*35); const s=await read(); expectTable(s,i); tags.add(s.tag);
      assert.deepEqual([s.on,s.op,s.hidden,s.scale,s.zero,s.channels],[1,1,0,500000,grid.zero,grid.channels]);
    }
    assert.equal(tags.size,5,"The five styles must change the left-hand marker immediately");
    await tap(835,504); const chosen=await read(); expectTable(chosen,2); await save("04-style-C");
    await tap(875,92); const closed=await read();
    assert.deepEqual(closed.layers,main); assert.equal(closed.graph,grid.graph,"Closing the stack left stale pixels");
    assert.ok((await topGap()).every(v=>v===0),"Function left its join on the toolbar");
    assert.equal(closed.tag,chosen.tag); await save("05-grid-C");
    await tap(157,24); assert.equal((await read()).popup,0,"Reopening Function must not reopen its children");
    await tap(505,260); await tap(911,383); expectTable(await read(),2);
    await tap(720,263); await tap(861,345); await tap(720,345);
    const sum=await read(); expectTable(sum,2); assert.deepEqual([sum.op,sum.hidden],[0,3]);
    await save("06-sum-hidden");
    await tap(720,345); await tap(861,345); await tap(720,294);
    await tap(440,260); await tap(674,574); const off=await read();
    expectTable(off,4); assert.equal(off.on,0,"Selecting a style turned Math on"); await save("07-math-off");
    await tap(440,260); await tap(835,504); await tap(875,92);
    console.log("PASS",expected,"Function, Math, both joins, gaps, one style per paired row, M+/M−, Math off, full restoration.");

    await page.mouse.move(...point(987,334)); await page.mouse.down();
    await page.waitForTimeout(1150); await idle(); await page.mouse.up(); await idle();
    const active=await read(); assert.equal(active.selected,1); assert.equal(active.style,2);
    assert.deepEqual(active.captions,chosen.captions);
    await tap(987,259); const small=await read(); assert.equal(small.scale,200000);
    assert.notDeepEqual(small.captions,active.captions,"M marker did not change from 500 to 200 mV/div");
    await tap(900,24); const zoom=await read(); assert.equal(zoom.zoom,1);
    assert.deepEqual(zoom.captions,[...small.captions,...small.captions],"Both Zoom labels must match the main scale");
    await save("08-zoom-200mV");
    await tap(987,407); const back=await read(); assert.equal(back.scale,500000);
    assert.deepEqual(back.captions,[...active.captions,...active.captions],"Neither Zoom pane should keep the old scale");
    assert.deepEqual(back.channels,grid.channels,"M scaling changed a physical gain or origin");
    await save("09-zoom-500mV");
    await tap(900,24); assert.equal((await read()).tag,closed.tag,"Exiting Zoom changed the restored marker");
    console.log("PASS live scale labels on the main grid and in both Zoom panes, unchanged physical gains and origins.");

    // Align M so the wide C flag covers the CH1 tip. The point at x=18,
    // dy=6 lies outside the old triangular M tip but inside the new shoulder.
    async function swipe(x, y, dx, dy) {
      await page.mouse.move(...point(x,y)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(x+dx,y+dy)); await idle();
      await page.mouse.up(); await idle();
    }
    const ch1Y=await worker.evaluate(()=>{
      const c=panel.cpu;
      return c.read(SYS+6,2)+c.read(SYS+10,2)-c.read(SYS+0x60)-1;
    });
    const checkMove=async (x, y, target, label)=>{
      const before=await read();
      await swipe(x,y,0,target-before.zero);
      const after=await read();
      assert.equal(after.zero,target,label+" must drag M");
      assert.deepEqual(after.channels,before.channels,label+" moved a physical input");
    };
    await checkMove(43,closed.zero,ch1Y-6,"Extended caption");
    assert.equal(await worker.evaluate(y=>panel.frame[y*W+18],ch1Y),0xbbca,"Need a visible M shoulder over CH1");
    await checkMove(18,ch1Y,ch1Y+38,"C shoulder over CH1");

    // Bring X1 to the label through the native cursor gesture. Its second
    // drag starts on top of M and has a Y component to expose misrouting.
    await tap(475,24);
    const x1=()=>worker.evaluate(()=>panel.cpu.read(SYS+0x808));
    const from=await x1();
    await swipe(from,265,43-from,0);
    const x=await x1(), under=await read();
    assert.ok(Math.abs(x-43)<=1,"X1 did not reach the caption");
    await swipe(x,under.zero,17,12);
    const end=await read();
    assert.equal(await x1(),x+17,"The visible cursor must take priority over the caption");
    assert.equal(end.zero,under.zero,"Dragging X1 moved M");
    assert.deepEqual(end.channels,under.channels,"Dragging X1 moved a physical input");
    await tap(475,24);
    console.log("PASS caption drag, C shoulder over CH1 and X1 priority across the extended label.");
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
