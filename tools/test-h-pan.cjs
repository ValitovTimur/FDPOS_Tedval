// Check H drags and Math-only plot panning while held and after release. Only pointer events and
// the simulator's external signal settings enter the guest instrument.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const args = process.argv.slice(2);
const player = path.resolve(args.find(arg => !arg.startsWith("--")) || path.join(root, "local/simulator/FDPOS_Tedval.html"));
const legacy = args.includes("--expect-v019-lag");
const captureGuide = args.includes("--capture-guide");

function displacement(before, after, offset, channel) {
  // Compare LCD rows, allowing quantization. Require a second hypothesis
  // (stationary or moved) to be distinguishable from the expected one.
  const errors = [];
  for (let x = 170; x < 780; x++) {
    const a = before.rows[channel][x - offset], b = after.rows[channel][x];
    if (a !== null && b !== null) errors.push(Math.abs(a - b));
  }
  assert.ok(errors.length > 420, "enough visible LCD columns for " + channel);
  errors.sort((a, b) => a - b);
  return errors[Math.floor(errors.length * .75)];
}

async function run() {
  const browser = await chromium.launch({executablePath:path.join(runtime, "edge/msedge.exe"),
    headless:true, args:["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    const page = await browser.newPage({viewport:{width:1450,height:950}});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    const worker = () => page.workers()[0];
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    const box = await page.locator("#lcd").boundingBox();
    const at = (x,y) => [box.x+(x+.5)*box.width/1022, box.y+(y+.5)*box.height/600];
    async function tap(x,y) { await page.mouse.click(...at(x,y)); await idle(); }
    async function down(x,y) {
      await page.mouse.move(...at(x,y)); await page.mouse.down(); await idle();
    }
    async function move(x,y) { await page.mouse.move(...at(x,y)); await idle(); }
    async function up() { await page.mouse.up(); await idle(); }

    await down(10,300); await move(10,180); await up(); // separate the physical markers
    await worker().evaluate(async () => {
      const ext = (hz,vpp,phase) => ({route:"ext",wave:0,hz,vpp,offset:0,phase,duty:50});
      await handle({type:"settings",settings:{channels:[ext(40000,.42,0),ext(61700,.26,40)],
        cutoff:100000,filterType:"rc",q:1}});
    });
    await tap(157,24); await tap(440,260); await tap(875,92); // Math on
    await down(10,304); await move(10,424); await up(); // move M clear of CH1

    const state = (pane = 'main') => worker().evaluate(pane => {
      const c=panel.cpu, wide=o=>Number(c.m.getBigInt64(SYS-RAM+o,true));
      const split = c.read(SYS+6,2) + Math.floor(c.read(SYS+10,2)/3);
      const top = pane === "detail" ? split+5 : 60;
      const bottom = pane === "overview" ? split-5 : 510;
      const channelRows = [[],[],[]];
      for(let x=0;x<950;x++) {
        const points=[[],[],[]];
        for(let y=top;y<bottom;y++) {
          const pixel=panel.frame[y*W+x], r=pixel>>11, g=(pixel>>5)&63, b=pixel&31;
          if(pixel===0xbbca) points[2].push(y);
          else if(r>=12 && g>=2*r-4 && r-b>=8) points[0].push(y);
          else if(b>=12 && g>=2*b-4 && b-r>=8) points[1].push(y);
        }
        points.forEach((ys,k)=>channelRows[k].push(ys.length?ys[ys.length>>1]:null));
      }
      const start=c.read(SYS+0x2c4), count=c.read(SYS+0x454);
      return {delay:wide(0x570),captured:wide(0x5e0),div:wide(0x590),
        run:!c.read(SYS+0x3c,1), hold:!!c.read(TOUCH+0x0d,1),
        samples:[0x42ac7cf4,0x42b29f44].map(base=>crc32(new Uint8Array(c.m.buffer,base+2*start-RAM,2*count))),
        zoomDelay:wide(0x578),zoomDiv:wide(0x5a0),split,
        lensCenter:c.read(SYS+0x26,2), zoom:c.read(SYS+0x2aa,1),
        hidden:c.read(panel.hiddenTraceMask,1),inputs:[c.read(SYS+0x3e,1),c.read(SYS+0x102,1)],
        rows:channelRows};
    },pane);
    for(const mode of ["RUN","STOP"]) {
      if(mode==="STOP") await tap(987,34);
      const before=await state();
      const hx=475 + Math.round(before.delay/before.div);
      assert.equal(before.run,mode==="RUN");
      if(mode==="RUN") assert.equal(before.captured,before.delay);
      await down(hx,55);
      for(const dx of [36,-24,52]) {
        await move(hx+dx,55);
        const during=await state();
        assert.equal(during.hold,true);
        assert.equal(during.run,before.run);
        assert.deepEqual(during.samples,before.samples,"display refresh must retain Q6 in " + mode);
        assert.equal(during.captured,before.captured,"capture H must stay frozen under the finger");
        assert.equal(during.delay-before.delay,dx*before.div,"native H gesture displacement");
        for(let k=0;k<3;k++) {
          const expected = legacy && k===2 && mode==="RUN" ? 0 : dx;
          const error=displacement(before,during,expected,k);
          const other=displacement(before,during,expected ? 0 : dx,k);
          assert.ok(error<=3 && other>error+3,mode+" channel "+(k+1)+" dx="+dx+
            " expected="+expected+" LCD errors "+error+"/"+other);
        }
      }
      await up();
      const released=await state();
      assert.equal(released.hold,false);
      assert.equal(released.run,before.run);
      if(before.run) {
        assert.equal(released.captured,released.delay,"new acquisition inherits H");
        assert.notDeepEqual(released.samples,before.samples,"new signal epoch on release");
      } else {
        assert.equal(released.captured,before.captured);
        assert.deepEqual(released.samples,before.samples);
      }
      for(let k=0;k<3;k++) assert.ok(displacement(before,released,52,k)<=3,
        "once released, all three traces use the new window in "+mode);
      console.log("PASS",mode,"H drag +36 / -24 / +52, frozen Q6, release",
        legacy && before.run ? "(v0.1.9 M lag reproduced)" : "(all traces aligned)");
    }
    if (!legacy) {
      // Hide both inputs through Function → Math → Display, leaving them acquired.
      await tap(157,24); await tap(505,260); await tap(720,345); await tap(861,345); await tap(875,92);
      async function pan(pane, onMath, dx) {
        const before = await state(pane);
        assert.equal(before.hidden,3);
        assert.deepEqual(before.inputs,[1,1]);
        assert.equal(before.zoom,pane==="main" ? 0 : 1);
        const x = pane==="overview" ? before.lensCenter : 360;
        const trace = before.rows[2];
        const atX = trace[x];
        assert.notEqual(atX,null,"Missing Math signal at the test column in "+pane);
        const top = pane==="detail" ? before.split+30 : 80;
        const bottom = pane==="overview" ? before.split-20 : 490;
        let y = atX;
        if (!onMath) {
          // Keep the entire hit radius clear of M so the empty grid is tested separately.
          const near = trace.slice(x-10,x+11).filter(v=>v!==null);
          for (y=top;y<bottom && near.some(v=>Math.abs(v-y)<25);++y) {}
          assert.ok(y<bottom,"No empty grid near the test column in "+pane);
        }
        const label = (before.run ? "RUN " : "STOP ") + pane + (onMath ? " on M" : " on empty grid");
        const verify = frame => {
          assert.equal(frame.delay,before.delay+(pane==="main" ? dx*before.div : 0),label+" main delay");
          if (pane!=="main") {
            const delta = pane==="overview" ? -dx*before.div : dx*before.zoomDiv;
            assert.equal(frame.zoomDelay,before.zoomDelay+delta,label+" detail delay");
          }
          if (pane==="overview") {
            assert.ok(Math.abs(frame.lensCenter-before.lensCenter-dx)<=1,label+" selection center");
          } else {
            const error = displacement(before,frame,dx,2);
            const stationary = displacement(before,frame,0,2);
            assert.ok(error<=3 && stationary>error+3,label+" LCD errors, moved/stationary: "+error+"/"+stationary);
          }
        };
        // The guide uses the same stopped capture on both sides of the comparison.
        const savePair = captureGuide && !before.run && pane === "main" && !onMath;
        async function saveLCD(name) {
          const data = await page.locator("#lcd").evaluate(canvas => canvas.toDataURL("image/png").split(",")[1]);
          await fs.writeFile(path.join(root, "docs/evidence", name + ".png"), Buffer.from(data, "base64"));
        }
        if (savePair) await saveLCD("guide-m-only-before");
        await down(x,y); await move(x+dx,y);
        const held = await state(pane);
        verify(held);
        if (savePair) {
          assert.deepEqual(held.samples, before.samples, "the LCD pair must share an acquisition");
          await saveLCD("guide-m-only-held");
        }
        await up();
        verify(await state(pane));
        console.log("PASS",label,"drag",dx,"pixels, held and released");
      }
      for (const mode of ["STOP","RUN"]) {
        if (mode==="RUN") await tap(987,34);
        assert.equal((await state()).run,mode==="RUN");
        await pan("main",false,30);
        await pan("main",true,-24);
        await tap(900,24);
        await pan("detail",false,-80);
        await pan("detail",true,82);
        await pan("overview",false,30);
        await tap(900,24);
      }
    }
    console.log("ISO CRC32",await page.evaluate(()=>lastFrame.isoCRC));
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
