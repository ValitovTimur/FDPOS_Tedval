// Exercise the installed ISO through the LCD. The only injected controls
// are the two external sine waves. Drive the slider and trace grabs using real pointer events.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const { modName } = require("../firmware.json");
const root = path.resolve(__dirname, ".."), runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(root, "build/checks/waveform-light"));
const group = id => id < 0 ? 1 : id > 12 ? 2 : 0;
const kind = id => (Math.abs(id)-1)%12;
async function run() {
  const map = await fs.readFile(path.join(root,"build/math/math.map"),"utf8");
  const symbols = {};
  for (const name of ["measure_readings","math_enabled","math_zero_y","math_scale_uv","math_operation"]) {
    const m=map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+"+name+"\\s*$","mi"));
    assert.ok(m,"Missing "+name+" in math.map");
    symbols[name]=Number(m[1]);
  }
  const image=await fs.readFile(path.join(root,"build/math",modName+".iso"));
  const expected=crc32(image).toString(16).padStart(8,"0").toUpperCase();
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({executablePath:path.join(runtime,"edge/msedge.exe"),headless:true,
    args:["--disable-background-networking","--disable-sync","--no-first-run"]});
  try {
    const page=await browser.newPage({viewport:{width:1450,height:950},locale:"en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i,route=>route.abort());
    await page.goto(pathToFileURL(path.join(root,"local/simulator/FDPOS_Tedval.html")).href);
    const lcd=page.locator("#lcd"), worker=()=>page.workers()[0];
    async function idle() {
      await page.waitForFunction(()=>notice.error||ready&&!busy&&!operation&&!queue.length&&lastFrame);
      assert.ok(!await page.evaluate(()=>notice.error),await page.locator("#status").textContent());
    }
    await idle();
    assert.equal(await page.evaluate(()=>lastFrame.isoCRC),expected,"Wrong simulator ISO");
    const box=await lcd.boundingBox();
    const point=(x,y)=>[box.x+(x+.5)*box.width/1022,box.y+(y+.5)*box.height/600];
    async function tap(x,y) { await page.mouse.click(...point(x,y)); await idle(); }
    async function drag(from,to) {
      await page.mouse.move(...point(10,from)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(10,to)); await idle(); await page.mouse.up(); await idle();
    }
    async function shot(name) {
      const png=await lcd.evaluate(c=>c.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output,name+".png"),Buffer.from(png,"base64"));
    }
    const open=()=>tap(259,24), close=()=>tap(875,92);
    async function math() { await tap(157,24); await tap(440,260); await close(); }
    async function tile(id,on=true) {
      const ch=group(id), k=kind(id), row=Math.floor(k/6);
      assert.ok(on||ch<2);
      await tap(272+85*(k%6),on?119+153*ch+50*row:149+230*ch+85*row);
    }

    const slide=async (start,end)=>{
      await tap(157,24);
      await page.mouse.move(...point(start,137)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(end,137)); await idle(); await page.mouse.up(); await idle();
      await close();
    };
    const heat=async()=>{await tap(157,24);await tap(505,200);await close();};
    const grab=async (x,y,dy)=>{
      await page.mouse.move(...point(x,y)); await page.mouse.down(); await idle();
      await page.mouse.move(...point(x,y+dy)); await idle(); await page.mouse.up(); await idle();
    };
    // Hash only the opaque body of the arrow. A trace can cross behind its tip.
    async function read() {
      return worker().evaluate(s=>{
        const c=panel.cpu,b=off=>c.read(SYS+off,1),w=off=>c.read(SYS+off);
        const zoom=b(0x2aa), temp=b(0x653), light=b(0x654);
        const pos=c.read(s.math_zero_y), t=c.read(SYS+6,2), h=c.read(SYS+10,2);
        const y0=zoom?[t+Math.floor((pos-t+1)/3),t+Math.floor(h/3)+1+Math.floor(2*(pos-t+1)/3)]:[pos];
        const hash=(x,y,n,m)=>{
          const a=new Uint16Array(n*m);
          for(let j=0;j<m;j++) a.set(panel.frame.subarray((y+j)*W+x,(y+j)*W+x+n),n*j);
          return crc32(new Uint8Array(a.buffer));
        };
        const views=y0.map((y,i)=>{
          const r=zoom?(i?33:15):49, ink={};
          for(let x=352;x<607;x++)for(let j=y-r;j<=y+r;j++){
            const p=panel.frame[j*W+x];
            if(p>>11>(p&31)&&((p>>5)&63)<2*(p>>11)-1)ink[p]=(ink[p]||0)+1;
          }
          return {y,hash:hash(352,y-r,255,2*r+1),ink,tag:hash(2,y-5,10,11)};
        });
        return {light, zoom, temp, stop:b(0x3c), views, pos, digits:hash(11,518,930,24),
          state:[w(0x50),w(0x110),w(0x60),w(0x120),c.read(s.math_scale_uv),c.read(s.math_enabled,1),
            c.read(s.math_operation,1), ...[0x42ac7cf4,0x42b29f44].map(a=>crc32(new Uint8Array(c.m.buffer,a-RAM,2*w(0x454)))),
            crc32(new Uint8Array(c.m.buffer,s.measure_readings-RAM,96))]};
      },symbols);
    }
    await drag(300,118); await tap(985,407); await drag(300,238);
    await worker().evaluate(async()=>{
      const ext=vpp=>({route:"ext",wave:0,hz:40000,vpp,phase:0,offset:0,duty:50});
      await handle({type:"settings",settings:{channels:[ext(.96),ext(.32)],cutoff:100000,filterType:"rc",q:1}});
    });
    await idle(); await math(); await drag(300,379);
    await open();
    for(const id of [7,3,4,5,2,-6,18,4,-4,16])await tile(id);
    await close();
    const runFrame=await read();
    assert.equal(runFrame.stop,0);
    await tap(987,34);
    for(const zoom of [0,1]){
      if(zoom)await tap(900,24);
      for(const temp of [0,1]){
        if(temp)await heat();
        const scene=(zoom?"zoom":"normal")+(temp?"-heat":"-solid");
        const mid=await read();
        assert.deepEqual([mid.light,mid.temp,mid.zoom,mid.stop],[50,temp,zoom,1]);
        await shot(scene+"-50");
        await slide(331,167);
        const low=await read(); await shot(scene+"-low");
        await slide(167,536);
        const high=await read(); await shot(scene+"-high");
        assert.ok(low.light<=15 && high.light>=95,JSON.stringify([low.light,high.light]));
        for(const sample of [low,high]){
          assert.deepEqual(sample.state,mid.state,scene+" capture, scales or measurement values changed");
          assert.equal(sample.digits,mid.digits,scene+" Measure digits changed with brightness");
          for(const [i,pane] of sample.views.entries()){
            assert.equal(pane.tag,mid.views[i].tag,scene+" M marker changed in pane "+i);
            assert.notEqual(pane.hash,mid.views[i].hash,scene+" brightness did not change");
          }
        }
        if(!temp){
          for(let i=0;i<mid.views.length;i++) {
            const inks=[low,mid,high].map(f=>Object.entries(f.views[i].ink).sort((a,b)=>b[1]-a[1])[0]);
            assert.ok(inks.every(pair=>pair && pair[1]>=245),scene+" missing M trace "+JSON.stringify(inks));
            assert.equal(+inks[1][0],0xbbca);
            assert.ok(+inks[0][0]<+inks[1][0] && +inks[1][0]<+inks[2][0]);
            assert.equal(inks[0][1],inks[2][1],scene+" M geometry changed");
          }
          // Use an actual pixel, including outside the Zoom selection, where
          // the stock white veil changes RGB565 before the LCD is scanned out.
          const x=zoom?198:425, y=high.views[0].y, ink=+Object.keys(high.views[0].ink).sort((a,b)=>high.views[0].ink[b]-high.views[0].ink[a])[0];
          const hit=await worker().evaluate(({x,y,ink,zoom})=>{
            const veil=(v,n)=>Math.floor((4*((v+1)*(1<<n)-1)+255)/5)>>n;
            const key=zoom?(veil(ink>>11,3)<<11|veil(ink>>5&63,2)<<5|veil(ink&31,3)):ink;
            for(let yy=y-45;yy<=y+45;yy++)if(panel.frame[yy*W+x]===key)return yy;
          },{x,y,ink,zoom});
          assert.ok(hit,scene+" no trace at the grab position");
          await grab(x,hit,8);
          const moved=await read();
          assert.ok(Math.abs((moved.pos-high.pos)-(zoom?24:8))<=3,scene+" drag missed M");
          assert.deepEqual(moved.state,high.state,scene+" drag changed a physical input");
          await grab(x,hit+8,-8);
          assert.ok(Math.abs((await read()).pos-high.pos)<=2,scene+" return drag missed M");
        }
        console.log("PASS",scene,[low.light,mid.light,high.light],"stable readouts, markers and samples");
        await slide(536,331);
        if(temp)await heat();
      }
    }
    console.log("PASS",expected,"Function slider, full view, Zoom, temperature and M curve picking.");
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
