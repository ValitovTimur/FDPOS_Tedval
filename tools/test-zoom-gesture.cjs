// Exercise Zoom with real LCD pointer events. Firmware coordinates and the painted
// window and channel tags must agree while the finger is held and after release.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const player = path.resolve(process.argv[2] || path.join(project, "local/simulator/FDPOS_Tedval.html"));
const map = path.resolve(process.argv[3] || path.join(project, "build/math/math.map"));
const capture = process.argv[4] && path.resolve(process.argv[4]);
const names = ["CH1", "CH2", "M"];

async function run() {
  const match = (await fs.readFile(map, "utf8")).match(/^\s*(0x[\da-f]+)\s+math_zero_y\s*$/mi);
  assert.ok(match, "Missing math_zero_y in the matching linker map");
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    const page = await browser.newPage({viewport: {width: 1450, height: 950}});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!(await page.evaluate(() => notice.error)), await page.locator("#status").textContent());
    }
    await idle();
    const crc = await page.evaluate(() => lastFrame.isoCRC);
    console.log("ISO CRC32", crc);
    const worker = page.workers()[0], lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const at = (x,y) => [box.x+(x+.5)*box.width/1022, box.y+(y+.5)*box.height/600];
    async function tap(x,y) { await page.mouse.click(...at(x,y)); await idle(); }
    async function move(x,y) { await page.mouse.move(...at(x,y)); await idle(); }
    async function down(x,y) { await move(x,y); await page.mouse.down(); await idle(); }
    async function up() { await page.mouse.up(); await idle(); }
    async function drag(x,y,toX,toY) { await down(x,y); await move(toX,toY); await up(); }

    await drag(10,300,10,180);
    await worker.evaluate(async () => {
      const ext = (hz,vpp,phase) => ({route:"ext",wave:0,hz,vpp,phase,offset:0,duty:50});
      await handle({type:"settings",settings:{channels:[ext(8000,.5,0),ext(16000,.24,45)],
        cutoff:100000, filterType:"rc", q:1}});
    });
    await tap(157,24); await tap(440,260); await tap(875,92); await drag(10,300,10,412);
    await tap(299,565); await tap(668,339); // 100 µs/div
    await tap(900,24);

    // Probe the visible rectangle boundaries, tag centres and actual line at a
    // candidate touch point. Read-only inspection of the finished guest frame.
    async function read(pick = null) {
      return worker.evaluate(({symbol,pick}) => {
        const c = panel.cpu, top = c.read(SYS+6,2), height = c.read(SYS+10,2);
        const split = top+Math.floor(height/3);
        function owner(x,y) {
          const pixel = panel.frame[y*W+x], r = pixel>>11, g = (pixel>>5)&63, b = pixel&31;
          if (r >= 12 && g >= 2*r-4 && r-b >= 8) return 0;
          if (b >= 12 && g >= 2*b-4 && b-r >= 8) return 1;
          if (r >= 16 && r-b >= 8 && g > 2*b+4 && g < 2*r-4) return 2;
          return -1;
        }
        const edges = [], tags = [[],[],[]];
        for (let x=1; x<949; x++) {
          let count=0;
          for (let y=top+20; y<split-25; y++) if (panel.frame[y*W+x] === 0xad55) count++;
          if (count > split-top-56) edges.push(x);
        }
        for (let y=top+7; y<split-5; y++) {
          const ch = owner(2,y);
          if (ch >= 0) tags[ch].push(y);
        }
        let point = null;
        if (pick !== null && edges.length === 2) {
          for (let x=edges[0]+85; x<edges[1]-85 && !point; x++) {
            const rows = [[],[],[]];
            for (let y=top+8; y<split-8; y++) {
              const ch = owner(x,y);
              if (ch >= 0) rows[ch].push(y);
            }
            if (pick >= 0 && rows[pick].length === 0) continue;
            const candidates = pick < 0 ? [top+17,split-34,top+55] : [rows[pick][rows[pick].length>>1]];
            for (const y of candidates) {
              if (rows.every((ys,k) => k===pick || ys.every(value => Math.abs(value-y)>16))) { point=[x,y]; break; }
            }
          }
        }
        return {edges, point, tags:tags.map(ys=>ys.length ? ys[ys.length>>1] : null),
          offsets:[c.read(SYS+0x60)|0,c.read(SYS+0x120)|0,c.read(symbol)|0],
          delays:[0x570,0x578].map(o=>Number(c.m.getBigInt64(SYS-RAM+o,true))),
          scales:[0x590,0x5a0].map(o=>Number(c.m.getBigInt64(SYS-RAM+o,true))),
          zoom:c.read(SYS+0x2aa,1), stop:c.read(SYS+0x3c,1), nativeTarget:c.read(0x42e68998,1)};
      }, {symbol:Number(match[1]), pick});
    }
    const frames = [];
    async function save(file,axis,point,state) {
      if (!capture) return;
      await fs.mkdir(capture,{recursive:true});
      const data = await lcd.evaluate(el=>el.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(capture,file),Buffer.from(data,"base64"));
      frames.push({file,axis,touch:point,edges:state.edges,tags:state.tags,offsets:state.offsets,delays:state.delays});
    }

    async function gesture(ch,axis,way,demo = false,tie = false) {
      const base = await read(ch);
      assert.equal(base.zoom,1);
      assert.equal(base.edges.length,2,"Missing boundaries of the overview selection");
      if (ch>=0) assert.notEqual(base.tags[ch],null,"Missing "+names[ch]+" marker on LCD");
      assert.ok(base.point,"Could not locate "+(names[ch] || "empty area")+" in the selection");
      const [x,y] = base.point, name = (base.stop ? "STOP" : "RUN")+" "+axis+" "+(names[ch] || "empty");
      const p1 = axis === "x" ? [x+way*(tie ? 6 : demo ? 85 : 17), y+(tie ? 6 : 1)] : [x+1,y+way*16];
      const moves = [p1, axis === "x" ? [x+way*(demo ? 96 : 29),y+53] : [x+(demo ? 3 : 70),y+way*24]];
      if (demo && axis === "y") moves.push([x+92,y+way*24]);
      const end = moves.at(-1);
      const prefix = axis === "x" ? "x" : "y";
      if (demo && axis === "x") await save("01-before.png","idle",null,base);
      await down(x,y);
      const pressed = await read();
      // On empty ink the factory picker may still assign the nearer CH1/CH2.
      const target = pressed.nativeTarget;
      const owner = ch<0 && target>=3 && target<=6 ? (target-3)&1 : ch;
      if (demo) await save(prefix+"-1-press.png",axis,[x,y],pressed);
      await move(x+2,y+2);
      const jitter = await read();
      assert.deepEqual(jitter.offsets,base.offsets,name+" jitter moved a trace");
      assert.deepEqual(jitter.delays,base.delays,name+" jitter moved time");
      assert.deepEqual(jitter.edges,base.edges,name+" jitter moved the painted frame");
      function verify(s,p) {
        const label = name+" touch ("+p.join(",")+") "+JSON.stringify(s);
        assert.equal(s.delays[0],base.delays[0],label+" moved the overview time origin");
        assert.deepEqual(s.scales,base.scales,label+" changed time/div");
        if (axis === "x") {
          assert.deepEqual(s.offsets,base.offsets,label+" moved a trace");
          assert.deepEqual(s.tags,base.tags,label+" moved a painted marker");
          const dx = p[0]-x;
          assert.equal(s.delays[1],base.delays[1]-dx*base.scales[0],label+" incorrect detail time");
          assert.equal(s.edges.length,2,label+" lost a painted frame boundary");
          assert.ok(s.edges.every((edge,i)=>Math.abs(edge-base.edges[i]-dx)<=2),label+" painted frame did not follow X");
        } else {
          assert.deepEqual(s.edges,base.edges,label+" shifted the painted frame");
          assert.deepEqual(s.delays,base.delays,label+" shifted the detail time");
          for (let i=0; i<3; i++) {
            if (i===owner) {
              const dy = p[1]-y;
              assert.equal(s.offsets[i]-base.offsets[i],dy*3*(i===2?1:-1),label+" wrong trace offset");
              assert.ok(Math.abs((s.tags[i]-base.tags[i])-dy)<=1,label+" painted marker did not follow Y");
            } else {
              assert.equal(s.offsets[i],base.offsets[i],label+" moved another trace");
              assert.equal(s.tags[i],base.tags[i],label+" moved another painted marker");
            }
          }
        }
      }
      for (const [i,p] of moves.entries()) {
        await move(...p);
        const state = await read();
        verify(state,p);
        if (demo) await save(prefix+"-"+(i+2)+"-move.png",axis,p,state);
      }
      await up();
      const last = await read();
      verify(last,end);
      if (demo) await save(prefix+"-"+(moves.length+2)+"-release.png",axis,null,last);
      console.log("PASS",name,"start",base.point,"held",end,"frame",base.edges,"->",last.edges,"tags",base.tags,"->",last.tags);
    }
    await gesture(0,"x",1,true);
    await gesture(2,"y",-1,true);
    if (capture) await fs.writeFile(path.join(capture,"frames.json"),JSON.stringify({crc,frames},null,2)+"\n");
    await gesture(-1,"x",-1);
    await gesture(0,"y",-1);
    await gesture(2,"y",1);
    await tap(987,34); assert.equal((await read()).stop,1);
    await gesture(2,"x",1,false,true);
    await gesture(1,"y",-1);
    await gesture(1,"x",-1);
    await gesture(-1,"y",1);
    // With both physical inputs off, M is the only ink. The empty overview
    // must still pan, while vertical motion on empty ink moves no channel.
    for (const [card,toggle] of [[16,395],[153,528]]) {
      await tap(card,563); await tap(toggle,85); await tap(875,92);
    }
    await gesture(-1,"x",-1);
    await gesture(-1,"y",1);
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error); process.exitCode=1;});
