// Compare the LCD while H is held and after release. Only pointer events and
// the simulator's external signal settings enter the guest instrument.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const player = path.resolve(process.argv[2] || path.join(root, "local/simulator/FDPOS_Tedval.html"));
const legacy = process.argv[3] === "--expect-v019-lag";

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

    const state = () => worker().evaluate(() => {
      const c=panel.cpu, wide=o=>Number(c.m.getBigInt64(SYS-RAM+o,true));
      const channelRows = [[],[],[]];
      for(let x=0;x<950;x++) {
        const points=[[],[],[]];
        for(let y=60;y<510;y++) {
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
        rows:channelRows};
    });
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
    console.log("ISO CRC32",await page.evaluate(()=>lastFrame.isoCRC));
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
