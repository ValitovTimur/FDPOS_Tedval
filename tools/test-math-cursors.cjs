// Check the native cursor readouts, their LCD footprint and the touch path.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const project = path.resolve(__dirname, ".."), runtime = path.join(project,"local/tools/simulator");
const { chromium } = require(path.join(runtime,"playwright-core"));
const output = path.resolve(process.argv[2] || path.join(project,"build/checks/cursors"));
const player = path.resolve(process.argv[3] || path.join(project,"local/simulator/FDPOS_Tedval.html"));
const map = path.resolve(process.argv[4] || path.join(project,"build/math/math.map"));

async function run() {
  const text = await fs.readFile(map,"utf8");
  const names = ["math_enabled","math_zero_y","math_scale_uv"];
  const symbols = Object.fromEntries(names.map(name=>{
    const m=text.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+"+name+"\\s*$","mi"));
    assert.ok(m,"Missing "+name+" in map"); return [name,Number(m[1])];
  }));
  const browser = await chromium.launch({executablePath:path.join(runtime,"edge/msedge.exe"),headless:true,
    args:["--disable-background-networking","--disable-sync","--no-first-run"]});
  try {
    const page=await browser.newPage({viewport:{width:1450,height:950}}), lcd=page.locator("#lcd");
    page.setDefaultTimeout(60000);
    await page.route(/^https?:\/\//i,route=>route.abort());
    await page.goto(pathToFileURL(player).href);
    async function idle() {
      await page.waitForFunction(()=>notice.error || ready&&!busy&&!operation&&!queue.length&&lastFrame);
      assert.ok(!await page.evaluate(()=>notice.error),await page.locator("#status").textContent());
    }
    await idle();
    console.log("ISO CRC32",await page.evaluate(()=>lastFrame.isoCRC));
    const box=await lcd.boundingBox(), worker=page.workers()[0];
    const at=(x,y)=>[box.x+(x+.5)*box.width/1022,box.y+(y+.5)*box.height/600];
    async function tap(x,y) {
      await page.mouse.click(...at(x,y));
      await idle();
    }
    async function drag(x,y,dx,dy) {
      await page.mouse.move(...at(x,y));
      await page.mouse.down();
      await idle();
      await page.mouse.move(...at(x+dx,y+dy));
      await idle();
      await page.mouse.up();
      await idle();
    }
    const toggleX=()=>tap(475,24), toggleY=()=>tap(578,24), zoom=()=>tap(900,24);
    async function math() {
      await tap(157,24);
      await tap(440,260);
      await tap(875,92);
    }
    async function source(ch) {
      await tap(ch ? 153 : 16,563);
      await tap(ch ? 528 : 395,85);
      await tap(875,92);
    }
    // Keep only the last complete native cursor paint. Every original draw
    // executes; the observer records the strings sent to the font renderer.
    await worker.evaluate(()=>{
      const c=panel.cpu; let current, returnPC;
      c.hooks.get=function(pc) {
        if (current && pc===returnPC) {
          panel.cursorFrame = current;
          current = null;
        }
        if (pc===0x40031794) {
          current = {bounds: [], texts: []};
          returnPC = c.r[14] & ~1;
        }
        if (current&&pc===0x4002ecc4&&c.r[2]===145)
          current.bounds.push([c.r[0],c.r[1],c.r[2],c.r[3]]);
        if (current&&pc===0x4002ce7c) {
          let s = "";
          for (let i=0, b; i<24 && (b=c.read(c.r[2]+i,1)); i++) s += String.fromCharCode(b);
          current.texts.push([c.r[0],c.r[1],s]);
        }
        return Map.prototype.get.call(this,pc);
      };
    });
    async function state() {
      return worker.evaluate(s=>{
        const c=panel.cpu, word=a=>c.read(SYS+a)|0, half=a=>c.read(SYS+a,2), byte=a=>c.read(SYS+a,1);
        const frame=panel.cursorFrame; if (!frame)throw Error("Native cursor painter has not run");
        const measures = [];
        for (let i=0; i<24; i++) {
          const value = (half(0x880+2*i)<<16)>>16;
          if (!value) break;
          measures.push(value);
        }
        return {measures, measureHidden:byte(0x29), zoom:byte(0x2aa),xOn:byte(0x802),yOn:byte(0x803),enabled:[byte(0x3e),byte(0x102),c.read(s.math_enabled,1)],
          zero:[word(0x60),word(0x120),c.read(s.math_zero_y)|0],scale:[word(0x50),word(0x110),c.read(s.math_scale_uv)],
          top:half(6),height:half(10),div:half(0x20),x:[word(0x808),word(0x80c)],y:[word(0x810),word(0x814)],...frame,
          white:frame.bounds.map(([x,top,w,h])=>{
            let count = 0;
            for (let y=top; y<top+h; y++) {
              for (let col=x+32; col<x+w; col++)
                if (panel.frame[y*W+col] === 0xffff) count++;
            }
            return count;
          })};
      },symbols);
    }
    function verify(s,label) {
      const blocks=[];
      if (s.xOn)blocks.push(["HOR",["H1","H2","D-T","D-F"]]);
      if (s.yOn) {
        for (const [i,name] of ["CH1","CH2","M"].entries())
          if (s.enabled[i]) blocks.push([name,["V1","V2","D-V"]]);
      }
      const rows=blocks.flatMap(([n,labels])=>[n,...labels]);
      assert.equal(s.bounds.length,rows.length,label+": wrong number of rows for "+rows.join(" "));
      const areaTop=s.top+(s.zoom?Math.floor(s.height/3)+2:1), readings={};
      if (s.yOn && s.enabled[2] && !s.measureHidden && s.measures.length) {
        const firstMeasureY = 518 - 24 * Math.floor((s.measures.length-1) / 6);
        const [,lastTop,,lastHeight] = s.bounds.at(-1);
        assert.ok(lastTop+lastHeight <= firstMeasureY, label+": cursor panels overlap Measure at "+firstMeasureY);
      }
      let row=0;
      for (const [block,labels] of blocks) {
        readings[block]=[];
        for (const key of [block,...labels]) {
          const [x,y,w,h]=s.bounds[row];
          assert.equal(x,1);
          assert.equal(w,145);
          if (!row)assert.ok(Math.abs(y-areaTop)<=1,label+": panel in wrong viewport");
          else assert.equal(y,s.bounds[row-1][1]+s.bounds[row-1][3],label+": gap or overlap");
          assert.ok(y+h<=s.top+s.height&&h>=12,label+": panel clipped");
          const text=s.texts.filter(([,baseline])=>baseline>=y&&baseline<y+h);
          const title=text.filter(([left])=>left<x+27).map(item=>item[2]).join("");
          assert.equal(title,key,label+" row "+row+" at y="+y);
          if (key!==block) {
            const value=text.filter(([left])=>left>=x+27).map(item=>item[2]);
            assert.equal(value.length,2,label+" "+key+" "+value);
            const [number,unit]=value;
            assert.match(number,/^[+-]?\d+(?:\.\d+)?$/);
            assert.ok(s.white[row]>3,label+": number missing from LCD");
            readings[block].push(number+" "+unit);
            if (block!=="HOR") {
              const i=["CH1","CH2","M"].indexOf(block);
              const origin=i===2?s.zero[2]-s.top-1:s.height-2-s.zero[i];
              const uv=s.y.map(cursor=>Math.trunc((origin-cursor)*s.scale[i]/s.div));
              const wanted=key==="D-V"?Math.abs(uv[1]-uv[0]):uv[key==="V1"?0:1];
              if (key==="D-V")assert.doesNotMatch(number,/^[+-]/);else assert.match(number,/^[+-]/);
              const factor={uV:1,mV:1000,V:1000000,kV:1000000000}[unit];
              assert.ok(factor,label+": invalid voltage unit "+unit);
              const least=factor/10**(number.split(".")[1]||"").length;
              assert.ok(Math.abs(Number(number)*factor-wanted)<=least,
                label+" "+block+" "+key+": "+number+" "+unit+" expected "+wanted+" uV");
            }
          }
          row++;
        }
      }
      console.log("PASS",label,"row height",s.bounds[0]?.[3],JSON.stringify(readings));
      return readings;
    }
    const check=async label=>verify(await state(),label);
    async function capture(file) {
      const url=await lcd.evaluate(el=>el.toDataURL("image/png").split(",")[1]);
      await fs.mkdir(output,{recursive:true});
      await fs.writeFile(path.join(output,file),Buffer.from(url,"base64"));
    }
    const panelCRC=async()=>crc32(Buffer.from(await lcd.evaluate(el=>
      new Uint8Array(el.getContext("2d").getImageData(1,49,145,502).data.buffer).toBase64()),"base64"));
    // Separate the traces with visible left tags before enabling the cursor overlay.
    await drag(7,300,0,-94);
    await worker.evaluate(async()=>{
      const ext=(hz,vpp,phase)=>({route:"ext",wave:0,hz,vpp,phase,offset:0,duty:50});
      await handle({type:"settings",settings:{channels:[ext(40000,.48,0),ext(80000,.22,55)],cutoff:100000,filterType:"rc",q:1}});
    });
    await math();
    await drag(7,300,0,80);
    await math();
    await tap(987,34);
    const grid=await panelCRC();
    await toggleX();
    await toggleY();
    await check("stock layout with X and Y, Math off");
    await toggleY();
    await toggleX();
    assert.equal(await panelCRC(),grid,"Closing both cursor windows left pixels on the grid");
    await zoom();
    await toggleY();
    await toggleX();
    await check("stock layout in Zoom, Math off");
    await zoom();
    await math();
    let before=await state();
    const start=verify(before,"four native panels on the full grid");
    const cursorY=(s,i)=>s.top+(s.zoom?Math.floor(s.height/3)+2+Math.trunc(2*s.y[i]/3):1+s.y[i]);
    await drag(942,cursorY(before,0),0,29);
    let next=await state();
    assert.equal(next.y[0]-before.y[0],29);
    assert.equal(next.y[1],before.y[1]);
    assert.deepEqual(next.zero,before.zero);
    const first=verify(next,"move V1");
    assert.notEqual(first.M[0],start.M[0]);
    assert.equal(first.M[1],start.M[1]);
    before=next;
    await drag(942,cursorY(before,1),0,-32);
    next=await state();
    assert.equal(next.y[1]-before.y[1],-32);
    assert.equal(next.y[0],before.y[0]);
    const second=verify(next,"move V2");
    assert.equal(second.M[0],first.M[0]);
    assert.notEqual(second.M[1],first.M[1]);

    await page.mouse.move(...at(987,334));
    await page.mouse.down();
    await page.waitForTimeout(1150);
    await idle();
    await page.mouse.up();
    await idle();
    await tap(987,259);
    const scaled=await state(), gain=verify(scaled,"change only the M scale");
    assert.notEqual(scaled.scale[2],next.scale[2]);
    assert.deepEqual(scaled.scale.slice(0,2),next.scale.slice(0,2));
    assert.deepEqual(gain.CH1,second.CH1);
    assert.deepEqual(gain.CH2,second.CH2);
    assert.notDeepEqual(gain.M,second.M);

    // With cursors active their gestures have priority. Expose the left M
    // marker, move it and reopen the same cursors at their stored positions.
    await toggleX();
    await toggleY();
    await drag(7,scaled.zero[2],0,-24);
    await toggleY();
    await toggleX();
    const moved=await state(), shift=verify(moved,"move only the M zero");
    assert.equal(moved.zero[2],scaled.zero[2]-24);
    assert.deepEqual(moved.zero.slice(0,2),scaled.zero.slice(0,2));
    assert.deepEqual(shift.CH1,gain.CH1);
    assert.deepEqual(shift.CH2,gain.CH2);
    assert.notEqual(shift.M[0],gain.M[0]);
    assert.equal(shift.M[2],gain.M[2]);
    await capture("math-cursors.png");
    await zoom();
    let z=await state();
    const zoomReadings=verify(z,"four native panels in Zoom");
    for (const name of ["CH1","CH2","M"])assert.deepEqual(zoomReadings[name],shift[name]);
    assert.ok(z.bounds[0][3]<moved.bounds[0][3],"Zoom must compact the rows");
    await capture("math-cursors-zoom.png");
    await drag(z.x[0],z.top+Math.floor(z.height/3)+8,31,0);
    const panned=await state();
    assert.equal(panned.x[0]-z.x[0],31);
    assert.equal(panned.x[1],z.x[1]);
    assert.deepEqual(panned.y,z.y);
    const time=verify(panned,"move H1 in Zoom");
    assert.notEqual(time.HOR[0],zoomReadings.HOR[0]);
    assert.deepEqual(time.M,zoomReadings.M);
    await drag(942,cursorY(panned,0),0,-16);
    z=await state();
    assert.ok(z.y[0]<panned.y[0]);
    assert.equal(z.y[1],panned.y[1]);
    verify(z,"move V1 in Zoom");
    // Select actual Measure tiles until two, three and four rows are visible.
    // Check both the extension of the LCD stack and all formatted values.
    for (const goal of [7,13,19]) {
      await tap(259,24);
      const [left,top] = await worker.evaluate(() => [0xa0,0xa2].map(n=>panel.cpu.read(0x42e64520+n,2)));
      const active = (await state()).measures;
      const available = Array.from({length:24}, (_,i) => i<12 ? i+1 : 11-i).filter(v=>!active.includes(v));
      for (const v of available.slice(0,goal-active.length)) {
        const k = Math.abs(v)-1;
        await tap(left+20+85*(k%6)+35,top+(v>0?80:310)+85*Math.floor(k/6)+18);
      }
      await tap(875,92);
      const all = await state();
      assert.equal(all.measures.length,goal);
      verify(all, "four cursor windows above "+Math.ceil(goal/6)+" rows of Measure");
    }
    // The stock voltage formatter switches prefix at 1000 V. Exercise the
    // rendered kV suffix with the real scale control while Measure is full.
    const maxScale = 2000000000;
    let large = await state();
    while (large.scale[2] < maxScale) {
      const previous = large.scale[2];
      await tap(987,405);
      large = await state();
      assert.ok(large.scale[2] > previous, "M scale did not advance");
    }
    assert.equal(large.scale[2], maxScale);
    const maxReadings = verify(large, "M cursor units at 2000 V/div");
    assert.ok(maxReadings.M.every(value => value.endsWith(" kV")), "Missing kV on the LCD");
    await toggleX();
    await check("Y and M without X");
    await toggleY();
    await toggleX();
    await check("X only, Math enabled");
    await toggleY();
    await source(0);
    await check("CH2 and M");
    await source(1);
    await check("M with both physical channels off");
    await math();
    await check("only HOR with both channels off");
  } finally {await browser.close();}
}
run().catch (e => {
  console.error(e);
  process.exitCode = 1;
});
