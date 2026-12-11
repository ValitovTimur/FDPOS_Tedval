// Operate both visibility controls on the real LCD. The signal generator is
// the only test input set outside the front panel.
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
const output = path.resolve(process.argv[2] || path.join(root, "build/checks/visibility"));
const main = [1, 2, 3, 4, 5];
const eyeInk = { visible: 0x045f, hidden: 0x8802, disabled: 0x52aa };

async function run() {
  const iso = await fs.readFile(path.join(root, "build/math", modName + ".iso"));
  const expectedCrc = crc32(iso).toString(16).padStart(8, "0").toUpperCase();
  const map = await fs.readFile(path.join(root, "build/math/math.map"), "utf8");
  const symbols = {};
  for (const key of ["math_trace_hidden_mask", "math_enabled", "math_operation", "math_zero_y"]) {
    const symbol = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + key + "\\s*$", "mi"));
    assert.ok(symbol, "Missing release symbol " + key);
    symbols[key] = Number(symbol[1]);
  }

  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    await fs.mkdir(output, {recursive: true});
    const page = await browser.newPage({viewport: {width: 1450, height: 950}, locale: "en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(root, "local/simulator/FDPOS_Tedval.html")).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), expectedCrc);
    const worker = page.workers()[0], lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const point = (x, y) => [box.x + (x+.5)*box.width/1022, box.y + (y+.5)*box.height/600];
    async function tap(x, y) { await page.mouse.click(...point(x,y)); await idle(); }
    async function move(x, y, dy) {
      await page.mouse.move(...point(x,y)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(x,y+dy)); await idle(); await page.mouse.up(); await idle();
    }
    async function saveFrame(name) {
      const url = await lcd.evaluate(c => c.toDataURL("image/png"));
      await fs.writeFile(path.join(output, "trace-visibility-" + name + ".png"),
        Buffer.from(url.slice(url.indexOf(",")+1), "base64"));
    }
    async function crop(x, y, width, height) {
      return lcd.evaluate((source, r) => {
        const cl = document.createElement("canvas");
        cl.width = r.width; cl.height = r.height;
        cl.getContext("2d").drawImage(source,r.x,r.y,r.width,r.height,0,0,r.width,r.height);
        return cl.toDataURL();
      }, {x,y,width,height});
    }
    // Fixed origins in this sequence. Check the entire gutter for stray ink,
    // including the old position after a drag or a visibility change.
    async function checkMarkers(mask, zoom = false, near = false) {
      const actual = await worker.evaluate(ink => {
        const pixels = [];
        for (let y=49; y<514; y++) for (let x=20; x<55; x++)
          if (panel.frame[y*W+x] === ink) pixels.push(y*W+x);
        return pixels;
      }, eyeInk.hidden);
      const rows = [".....#####.....", "...###...###...", "..##...#...##..", ".##...###...##.", "##...#####...##"];
      const expected = [];
      const levels = zoom ? [[132,384],[92,304]] : [[299],[near ? 295 : 179]];
      for (let ch=0; ch<2; ch++) if (mask & (1<<ch)) {
        const x = near && ch ? 39 : 22;
        for (const y of levels[ch]) for (let dy=-4; dy<=4; dy++)
          for (const [dx,pixel] of [...rows[4-Math.abs(dy)]].entries())
            if (pixel === "#") expected.push((y+dy)*1022+x+dx);
      }
      assert.deepEqual(actual, expected.sort((a,b)=>a-b), "Marker eyes, mask="+mask+" zoom="+zoom+" near="+near);
    }
    async function saveMarkerDetail() {
      const url = await lcd.evaluate(source => {
        const canvas = document.createElement("canvas");
        canvas.width = 480; canvas.height = 140;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        for (const [i,y] of [299,179].entries())
          ctx.drawImage(source,0,y-14,48,28,i*240,0,240,140);
        return canvas.toDataURL();
      });
      await fs.writeFile(path.join(output,"trace-visibility-marker-detail.png"),Buffer.from(url.split(",")[1],"base64"));
    }
    async function switches(mask, enable, mathOn) {
      const state = await worker.evaluate(s => {
        const c = panel.cpu;
        return [c.read(s.math_trace_hidden_mask,1), c.read(SYS+0x3e,1) | (c.read(SYS+0x102,1)<<1),
          c.read(s.math_enabled,1), c.read(s.math_operation,1)];
      }, symbols);
      assert.deepEqual(state,[mask,enable,mathOn,1],"Visibility, physical enables, Math ON, and CH1−CH2 selection");
    }
    // Both groups can be opened while Math is OFF.
    const close = () => tap(875,92);
    const options = async () => { await tap(157,24); await tap(505,260); };
    const tile = ch => tap(ch ? 861 : 720,345);
    const card = ch => tap(ch ? 153 : 16,563);
    const cardX = ch => ch ? 134 : 1;
    const eye = ch => tap(cardX(ch)+316,85);
    const math = async () => { await tap(157,24); await tap(440,260); await close(); };
    const heat = async () => { await tap(157,24); await tap(505,200); await close(); };
    async function checkTiles(selected) {
      const colors = await worker.evaluate(() => [669,811].map(x => panel.frame[338*W+x]));
      assert.deepEqual(colors, selected.map(on => on ? 0x045f : 0x4228), "Math visibility tile colors");
    }
    async function checkEye(ch, state) {
      const info = await worker.evaluate(({x,ch,ink}) => {
        const left=x+286, top=49+22;
        let x1=60,y1=28,x2=-1,y2=-1,count=0;
        for(let y=0;y<28;y++) for(let dx=0;dx<60;dx++) if(panel.frame[(top+y)*W+left+dx]===ink) {
          x1=Math.min(x1,dx); x2=Math.max(x2,dx); y1=Math.min(y1,y); y2=Math.max(y2,y); count++;
        }
        return {layers:panel.menu(), x1,y1,x2,y2,count};
      }, {x:cardX(ch),ch,ink:eyeInk[state]});
      assert.deepEqual(info.layers,[...main,13+ch]);
      assert.deepEqual([info.x1,info.y1,info.x2,info.y2],[12,5,47,22],"36×18 eye centered in its 60×28 touch area");
      assert.ok(info.count>60 && info.count<36*18,"Expected an eye silhouette in " + state + " color");
    }
    async function change(ch, via) {
      if (via==="card") { await card(ch); await eye(ch); } else { await options(); await tile(ch); }
      await close();
    }
    const ch1={route:"ext",wave:1,hz:40000,vpp:.54,phase:0,offset:0,duty:50};
    const ch2={...ch1,wave:0,hz:80000,vpp:.24,phase:45};
    async function inputs(a,b) {
      await worker.evaluate(async channels => { await handle({type:"settings",settings:{
        channels,cutoff:100000,filterType:"rc",q:1}}); },[a,b]); await idle();
    }

    // Sample complete pixel masks, in the unshaded central columns of each pane.
    // The test separates the three vertical baselines, so hiding either input
    // must preserve even the exact M pixels (and, with heat, their RGB values).
    async function graph() {
      const out = await worker.evaluate(s => {
        const c=panel.cpu,byte=o=>c.read(SYS+o,1),word=o=>c.read(SYS+o);
        const t=c.read(SYS+6,2),h=c.read(SYS+10,2),split=Math.floor(h/3),mZero=c.read(s.math_zero_y);
        const zoom=byte(0x2aa), temp=byte(0x653);
        const brightness=Math.sqrt(byte(0x654)/100),rg=Math.round(31*brightness),g=Math.round(63*brightness);
        const inks=temp ? [(rg<<11)|(g<<4),(rg<<11)|g] : [(rg<<11)|(g<<5),(g<<5)|rg];
        const pal=new Set(Array.from({length:193},(_,i)=>c.read(0x42e47b8c+2*i,2)));
        const panes=[];
        for(let view=0;view<(zoom?2:1);view++){
          const start=view?t+split+2:t+3, end=zoom&&!view?t+split-1:t+h-3;
          const zero=zoom?(view?t+split+1+Math.floor(2*(mZero-t+1)/3):t+Math.floor((mZero-t+1)/3)):mZero;
          const masks=[0,1,2].map(()=>new Uint16Array((end-start)*256));
          const count=[0,0,0], rows=new Set();
          for(let y=start;y<Math.min(end,513);y++)for(let x=352;x<608;x++){
            const col=panel.frame[y*W+x];
            let idx=inks.indexOf(col);
            if(idx<0 && (temp ? pal.has(col)&&Math.abs(y-zero)<(zoom?23+view*23:65) : col===0xbbca)) idx=2;
            if(idx<0)continue;
            count[idx]++; masks[idx][(y-start)*256+x-352]=col;
            if(idx===2) rows.add(y);
          }
          panes.push({count,hash:masks.map(m=>crc32(new Uint8Array(m.buffer))), rows: rows.size});
        }
        const groups=[];
        for(let k=0;k<Math.min(50,c.read(SYS+0x5f4,2));k++){
          const first=word(0x2c4+4*k), n=word(0x454+4*k);
          if(n&&first+n<=201000)groups.push([0x42ac7cf4,0x42b29f44].map(base =>
            crc32(new Uint8Array(c.m.buffer,base-RAM+2*first,2*n))));
        }
        return {panes,groups,zero:mZero,zoom,temp,stopped:byte(0x3c),menu:panel.menu(),
          hardware:[byte(0x3e),byte(0x102),word(0x50),word(0x110),word(0x60),word(0x120),
            byte(0x27a),byte(0x27b),byte(0x27c)], on:c.read(s.math_enabled,1), mask:c.read(s.math_trace_hidden_mask,1)};
      },symbols);
      assert.deepEqual(out.menu,main);
      await checkMarkers(out.mask, out.zoom);
      return out;
    }
    function checkTraces(s, mask, on) {
      assert.equal(s.mask,mask); assert.equal(s.on,on);
      for(const p of s.panes){
        for(let ch=0;ch<2;ch++) {
          if(mask&(1<<ch)) assert.equal(p.count[ch],0,"Hidden CH"+(ch+1)+" left pixels");
          else assert.ok(p.count[ch]>150,"Missing CH"+(ch+1)+" curve");
        }
        if(on) assert.ok(p.count[2]>150&&p.rows>6,"Missing nonconstant Math curve");
        else assert.equal(p.count[2],0,"Math is off");
      }
    }
    function compare(s, base, mask) {
      checkTraces(s,mask,1); assert.ok(s.stopped);
      assert.deepEqual(s.groups,base.groups,"Switching visibility changed ADC words");
      assert.deepEqual(s.hardware,base.hardware,"Switching visibility changed acquisition, gains, origins or trigger");
      for(let v=0;v<s.panes.length;v++){
        for(let c=0;c<3;c++) if(c===2||!(mask&(1<<c)))
          assert.equal(s.panes[v].hash[c],base.panes[v].hash[c],"Trace pixels or colors changed in pane "+v+", channel "+c);
      }
    }

    await move(10,300,-120); await tap(985,407); await inputs(ch1,ch2);
    await switches(0,3,0);
    async function exerciseEye(ch) {
      const x = cardX(ch), hidden = 1 << ch, enabled = 3 ^ hidden;
      const row = () => crop(x,63,450,47);
      await card(ch); await checkEye(ch,"visible");
      const visibleRow = await row();
      // Both corners lie inside the legacy hit area, outside the smaller drawing.
      await tap(x+288,73); await switches(hidden,3,0); await checkEye(ch,"hidden");
      const hiddenRow = await row();
      await tap(x+343,96); await switches(0,3,0);
      await eye(ch); await switches(hidden,3,0);
      await tap(x+356,85); await switches(hidden,3,0); // Gap before hardware switch.
      await tap(x+394,85); await switches(hidden,enabled,0); await checkEye(ch,"disabled");
      const disabledRow = await row();
      await eye(ch); await switches(hidden,enabled,0); await close();
      await checkMarkers(0);
      await options(); await checkTiles([ch!==0,ch!==1]);
      await tile(ch); await switches(hidden,enabled,0); await close();
      await card(ch); await tap(x+394,85); await switches(hidden,3,0);
      await checkEye(ch,"hidden"); await close();
      await checkMarkers(hidden);
      return [visibleRow,hiddenRow,disabledRow];
    }
    const cardRows = await exerciseEye(0);
    checkTraces(await graph(),1,0);
    await options(); await tile(0); await tile(1); await checkTiles([true,false]); await close();
    checkTraces(await graph(),2,0);
    await card(1); await checkEye(1,"hidden"); await eye(1); await checkEye(1,"visible"); await close();
    await math();
    const initial=await graph();
    await move(10,initial.zero,418-initial.zero);
    await tap(987,34); // Freeze a known capture.
    let optsImage;
    for(const zoom of [false,true]){
      if(zoom) await tap(900,24);
      const base=await graph(); compare(base,base,0); assert.equal(base.zoom,+zoom);
      if(!zoom) await saveFrame("all");
      await change(0,"card"); compare(await graph(),base,1);
      if(!zoom) await saveFrame("hidden-ch1");
      await options(); await checkTiles([false,true]);
      if(!zoom) optsImage=await crop(556,231,395,148);
      await tile(1); await checkTiles([false,false]); await close();
      compare(await graph(),base,3);
      await saveFrame(zoom?"zoom":"only-m");
      if(!zoom) await saveMarkerDetail();
      await change(0,"card"); compare(await graph(),base,2);
      await change(1,"math"); compare(await graph(),base,0);
    }
    await tap(900,24); await heat();
    const hot=await graph(); assert.equal(hot.temp,1);
    await change(0,"math"); await change(1,"card");
    compare(await graph(),hot,3);
    await heat(); await tap(987,34); // RUN with both lines hidden.
    const before=await graph(); assert.equal(before.stopped,0);
    await inputs(ch1,{...ch2,hz:55000,vpp:.52}); const after=await graph();
    checkTraces(after,3,1); assert.deepEqual(before.hardware,after.hardware);
    assert.notEqual(after.groups[0][1],before.groups[0][1],"Hidden CH2 did not publish fresh samples");
    assert.notEqual(after.panes[0].hash[2],before.panes[0].hash[2],"Math stopped following the hidden input");
    await math(); checkTraces(await graph(),3,0);
    await move(10,179,116); await checkMarkers(3,false,true);
    await saveFrame("near");
    await move(10,295,-116); await checkMarkers(3);
    await change(0,"card"); await change(1,"math"); checkTraces(await graph(),0,0);
    await exerciseEye(1);
    await change(1,"card"); await switches(0,3,0);

    // Lossless crops of the actual Math submenu and all three states of one card.
    const montage=await page.evaluate(async ({optsImage, rows})=>{
      async function source(url) {const i=new Image();i.src=url;await i.decode();return i;}
      const canvas=document.createElement("canvas"); canvas.width=855; canvas.height=149;
      const ctx=canvas.getContext("2d"); ctx.fillStyle="#101011";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(await source(optsImage),0,0);
      for(let i=0;i<rows.length;i++) ctx.drawImage(await source(rows[i]),405,51*i);
      return canvas.toDataURL("image/png");
    },{optsImage,rows:cardRows});
    await fs.writeFile(path.join(output,"trace-visibility-controls.png"),Buffer.from(montage.split(",")[1],"base64"));
    console.log("PASS",expectedCrc,"synchronized tiles/eyes, marker ink and overlap, three eye colors, all masks in both modes, unchanged Q6 and M in STOP and heat, new hidden CH2 capture in RUN.");
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
