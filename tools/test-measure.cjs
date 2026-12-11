// Exercise the installed ISO through the LCD. The only injected controls
// are the two external sine waves. All selection and profile changes use taps.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const { modName } = require("../firmware.json");
const root = path.resolve(__dirname, ".."), runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(root, "build/checks/measure"));
const channels = [1, -1, 13];
const all = channels.flatMap(first => Array.from({length:12}, (_, k) => first + Math.sign(first)*k));
const group = id => id < 0 ? 1 : id > 12 ? 2 : 0;
const kind = id => (Math.abs(id)-1)%12;
const physical = ids => ids.filter(id => id <= 12);
// Native gray label masks at the item origin, 28 x 21 pixels, MAX through Dt-.
// Digits and units are checked separately so a rounding change cannot alter the label test.
const labelCRC = [613588221,3522076040,2176805193,1925702503,1317237322,2781743075,
                  1761180564,2242630798,3348733960,2201831662,2745587310,1289918901];

async function run() {
  const map = await fs.readFile(path.join(root,"build/math/math.map"),"utf8");
  const symbols = {};
  for (const name of ["measure_panel_draw","measure_order","measure_readings","math_enabled","math_zero_y","math_scale_uv","math_operation"]) {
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
    const state=()=>worker().evaluate(s=>{
      const c=panel.cpu,byte=a=>c.read(a,1);
      const order=Array.from({length:36},(_,i)=>(byte(s.measure_order+i)<<24)>>24);
      const stock=Array.from({length:24},(_,i)=>(c.read(SYS+0x880+2*i,2)<<16)>>16);
      let bridge=0,stale=0;
      for(let y=44;y<48;y++)for(let x=225;x<=301;x++){
        const color=panel.frame[y*W+x];
        if(color===0x2104)bridge++;
        else if(color)stale++;
      }
      return {order,stock,bridge,stale,on:byte(s.math_enabled),op:byte(s.math_operation),
        zero:c.read(s.math_zero_y),scale:c.read(s.math_scale_uv),layers:panel.menu(),
        cursors:[byte(SYS+0x802),byte(SYS+0x803)],zoom:byte(SYS+0x2aa)};
    },symbols);
    async function expect(ids,on,where) {
      const s=await state(), padded=(a,n)=>a.concat(Array(n-a.length).fill(0));
      assert.equal(s.on,+on,where+" changed Math");
      assert.deepEqual(s.order,padded(ids,36),where+" changed the ordered selection");
      assert.deepEqual(s.stock,padded(physical(ids),24),where+" changed the native list");
      return s;
    }
    async function menu(ids,on) {
      const s=await expect(ids,on,"Measure");
      assert.equal(s.layers.at(-1),11);
      assert.equal(s.bridge,on?288:0,"Measure must join the toolbar only in the three-channel layout");
      const data=await worker().evaluate(enabled=>{
        const area=new Uint16Array(545*465);
        for(let i=0;i<465;i++)area.set(panel.frame.subarray((i+49)*W+212,(i+49)*W+757),i*545);
        const tiles=Array.from({length:enabled?36:24},(_,j)=>{
          const ch=Math.floor(j/12), row=Math.floor(j%12/6);
          const x=232+85*(j%6), y=enabled?99+153*ch+50*row:129+230*ch+85*row;
          const at=(u,v)=>panel.frame[(y+v)*W+x+u];
          return [at(1,1),at(78,38)];
        });
        return {tiles,crc:crc32(new Uint8Array(area.buffer))};
      },on);
      for(const [j,corners] of data.tiles.entries()){
        const color=ids.includes(all[j])?0x045f:0x4228;
        assert.deepEqual(corners,[color,color],"Tile "+all[j]+" selection or size");
      }
      return data.crc;
    }
    async function tile(id,on=true) {
      const ch=group(id), k=kind(id), row=Math.floor(k/6);
      assert.ok(on||ch<2);
      await tap(272+85*(k%6),on?119+153*ch+50*row:149+230*ch+85*row);
    }
    async function checkGrid(ids,on,compact=false) {
      const s=await expect(ids,on,"Closed grid"), shown=on?ids:physical(ids);
      assert.deepEqual(s.layers,[1,2,3,4,5]);
      assert.equal(s.bridge+s.stale,0,"Toolbar pixels left after closing Measure");
      const cells=await worker().evaluate(({count,compact,withX})=>{
        const at=(x,y)=>panel.frame[y*W+x];
        return Array.from({length:count},(_,i)=>{
          const col=i%6, row=Math.floor(i/6), narrow=compact&&row>=4;
          const x=narrow?155+130*col:16+162*col;
          const starts=withX ? [[518],[522,500],[522,499,476],[521,498,475,452,428,404]]
                             : [[523],[522,499],[521,498,475],[521,497,474,451,427,403]];
          const tops=starts[Math.min(3,Math.floor((count-1)/6))];
          const y=compact?tops[row]:518-24*row;
          const inks=[0,0,0], mask=new Uint16Array(28*21);
          let grey=0;
          const height=compact?(row?tops[row-1]:count<=6&&withX?542:545)-y:24;
          for(let v=0;v<height;v++)for(let u=0;u<(narrow?127:119);u++){
            const p=at(x+u,y+v);
            if(p===0xffe0) inks[0]++;
            if(p===0x07ff) inks[1]++;
            if(p===0xbbca) inks[2]++;
            if(p===0x8c51) {
              grey++;
              if(u<28&&v<21)mask[v*28+u]=1;
            }
          }
          return {inks,grey,crc:crc32(new Uint8Array(mask.buffer))};
        });
      },{count:shown.length,compact,withX:s.cursors[0]});
      for(const [i,id] of shown.entries()){
        const a=cells[i],info="Cell "+i+" for "+id+" "+JSON.stringify(a);
        assert.ok(a.inks[group(id)]>4,info+" lacks the channel's digits");
        assert.ok(a.grey>10,info+" lacks a label or unit");
        assert.equal(a.crc,labelCRC[kind(id)],info+" wrong measurement label");
      }
      return s;
    }
    async function checkCursorGaps(count,withX) {
      const rows=await worker().evaluate(()=>panel.measureCursorRects);
      assert.equal(rows.length,withX?17:12,"Missing cursor group");
      const end=rows.at(-1)[1]+rows.at(-1)[3];
      const ends=withX?[506,494,470,446]:[517,493,469,445];
      assert.equal(end,ends[Math.min(3,Math.floor((count-1)/6))],"Unexpected bottom of the cursor column");
      // Match the exact background before the two panels were painted.
      // A horizontal grid line can span the whole gap on a one-row list.
      const scans=await worker().evaluate(({count,end})=>{
        const at=(x,y)=>panel.frame[y*W+x];
        function gap(x,y,dx,dy,n) {
          if(!at(x-dx,y-dy)||!at(x+n*dx,y+n*dy))return false;
          for(let i=0;i<n;i++){
            const u=x+i*dx,v=y+i*dy;
            if(at(u,v)!==panel.measureBackground[(v-390)*W+u])return false;
          }
          return true;
        }
        let below=0,bottom=0;
        for(let x=11;x<=145;x++){
          const spare=count<=6&&end===506;
          if(gap(x,end,0,1,spare?12:6))below++;
          if(gap(x,spare?542:545,0,1,spare?9:6))bottom++;
        }
        const right=(count>30?[end-18,end-42]:count>24?[end-18]:[]).map(top=>{
          let clear=0;
          for(let y=top;y<Math.min(end,top+24);y++)if(gap(146,y,1,0,6))clear++;
          return clear;
        });
        return {below,bottom,right};
      },{count,end});
      const info=count+" readings, "+(withX?"X+Y":"Y")+" in Zoom "+JSON.stringify(scans);
      assert.ok(scans.below>=5,info+" incorrect gap below cursor");
      assert.ok(scans.right.every(n=>n>=3),info+" incorrect gap right of cursor");
      assert.ok(scans.bottom>=5,info+" incorrect gap above bottom frame");
    }
    async function profile(action,slot) {
      await tap(45,24); await tap(330,80); await tap(500,{save:80,read:140,power:200}[action]);
      assert.equal((await state()).layers.at(-1),8);
      await tap(830,80+60*(slot-1));
      assert.equal((await state()).layers.at(-1),7);
      await tap(980,410);
    }

    // Use the same input amplitudes, timebase and marker positions as the approved mockup.
    await drag(300,118); await tap(985,407); await drag(300,238);
    await worker().evaluate(async()=>{
      const ext=vpp=>({route:"ext",wave:0,hz:40000,vpp,phase:0,offset:0,duty:50});
      await handle({type:"settings",settings:{channels:[ext(.96),ext(.32)],cutoff:100000,filterType:"rc",q:1}});
    });
    await idle(); await open();
    const initial=[7,6,3,4,5,2], mixed=[6,-6,18,4,-4,16];
    assert.equal(await menu(initial,false),1346333232,"Default two-channel Measure differs from stock");
    await close(); await math(); await drag(300,353);
    await open();
    for(const id of [7,3,4,5,2,...mixed.slice(1)])await tile(id);
    await menu(mixed,true);
    await shot("02-math-on"); await close();
    const setup=await checkGrid(mixed,true);
    assert.deepEqual([setup.op,setup.scale],[1,500000]);
    // The pointer is projected through the scaled HTML canvas before the guest sees it.
    assert.ok(Math.abs(setup.zero-353)<=1,"M marker did not reach the reference position");
    // Inspect the actual 64-bit inputs to the stock number formatter, independently
    // of the ink seen on the LCD. M = 960 mVpp - 320 mVpp at 40 kHz, in phase.
    const values=await worker().evaluate(addr=>Array.from({length:12},(_,i)=>
      Number(panel.cpu.m.getBigInt64(addr-RAM+8*i,true))),symbols.measure_readings);
    const target=[320000,-320000,0,226274,320000,640000,40000000,25000000,12500000,12500000,5000,5000];
    const tolerance=[1000,1000,1000,1000,1000,2000,200000,125000,100000,100000,40,40];
    for(const [i,want] of target.entries()){
      // Either sign is legitimate for Vp on a waveform symmetrical about zero.
      const got=i===4?Math.abs(values[i]):values[i];
      assert.ok(Math.abs(got-want)<=tolerance[i],"Wrong M value "+(i+1)+": "+JSON.stringify(values));
    }
    await shot("03-grid");
    await profile("save",2);
    await math(); await open();
    assert.equal(await menu(mixed,false),3028317284,"Two-channel Measure changed with M hidden");
    await shot("01-math-off"); await close(); await checkGrid(mixed,false);
    await math(); await checkGrid(mixed,true);
    console.log("PASS",expected,"stock menu pixels, mixed CH1/CH2/M readouts, Math off/on without losing order.");

    // Re-select M Vpp at the tail. The seventh item starts a new row above column one.
    await open(); await tile(18); await tile(18); await tile(19);
    const reordered=[6,-6,4,-4,16,18,19];
    await menu(reordered,true); await close(); await checkGrid(reordered,true);
    await shot("04-reordered");
    await open();
    for(const id of reordered)await tile(id);
    await menu([],true);
    for(const id of all)await tile(id);
    await menu(all,true); await shot("05-full-menu"); await close();
    await checkGrid(all,true); await shot("06-full");
    console.log("PASS appended re-selection, row wrapping and all 36 measurement tiles and LCD positions.");

    // Observe the stock drawing calls without replacing their implementation.
    await worker().evaluate(draw=>{
      const c=panel.cpu;
      c.hooks.get=function(pc){
        if(pc===draw){
          const back=new Uint16Array(c.m.buffer,c.read(0x40095498)-RAM,W*600);
          panel.measureBackground=back.slice(390*W,552*W);
        }
        if(pc===0x40031794)panel.measureCursorRects=[];
        if(pc===0x4002ecc4&&c.r[2]===145&&panel.measureCursorRects)
          panel.measureCursorRects.push([c.r[0],c.r[1],c.r[2],c.r[3]]);
        return Map.prototype.get.call(this,pc);
      };
    },symbols.measure_panel_draw);
    await tap(475,24); await tap(578,24);
    for(const zoom of [0,1]){
      if(zoom)await tap(900,24);
      const s=await checkGrid(all,true,!!zoom);
      assert.deepEqual([s.zoom,...s.cursors],[zoom,1,1]);
      const rows=await worker().evaluate(()=>panel.measureCursorRects);
      assert.equal(rows.length,17,"Four cursor groups");
      for(const [i,[x,y,w,h]] of rows.entries()){
        assert.ok(x===1&&w===145&&h>=12,"Clipped cursor row "+i);
        if(i)assert.equal(y,rows[i-1][1]+rows[i-1][3],"Cursor row gap or overlap");
        assert.ok(y+h<=(zoom?446:398),"Cursor covered Measure row "+i);
      }
      await shot(zoom?"08-zoom-cursors":"07-cursors");
    }
    await checkCursorGaps(36,true);
    await tap(475,24);
    assert.deepEqual((await checkGrid(all,true,true)).cursors,[0,1]);
    await shot("09-zoom-y"); await checkCursorGaps(36,false);
    await tap(578,24); await checkGrid(all,true); // Zoom without cursors
    await tap(475,24); await checkGrid(all,true); // X alone
    await tap(578,24);

    // Cross both wrap boundaries, keeping M selected even at 24. Then
    // restore the factory-only list and re-add all M items in tap order.
    let previous=all;
    for(const n of [31,30,25,24]){
      const ids=n===24?[...all.slice(0,23),13]:all.slice(0,n);
      await open();
      for(const id of previous)if(!ids.includes(id))await tile(id);
      await close(); await checkGrid(ids,true,true);
      await shot("10-zoom-"+n);
      await checkCursorGaps(n,true);
      await tap(475,24); await checkGrid(ids,true,true); await checkCursorGaps(n,false);
      await tap(475,24);
      previous=ids;
    }
    await open(); await tile(13); await tile(-12); await close();
    await checkGrid(all.slice(0,24),true,true); await checkCursorGaps(24,true);
    await shot("11-zoom-stock-24");
    // With fewer selections the cursor rows grow. Verify that even two
    // and three Measure rows clear the cursor, including partial last rows.
    let used=24;
    for(const n of [19,18,13,12,7,6,1]){
      await open(); for(const id of all.slice(n,used))await tile(id);
      await close(); used=n;
      const ids=all.slice(0,n);
      await checkGrid(ids,true,true); await checkCursorGaps(n,true);
      await tap(475,24); await checkGrid(ids,true,true); await checkCursorGaps(n,false);
      await tap(475,24);
    }
    await open(); for(const id of all.slice(used))await tile(id);
    await close(); await checkGrid(all,true,true); await checkCursorGaps(36,true);
    await worker().evaluate(()=>{delete panel.cpu.hooks.get});
    await tap(900,24); await checkGrid(all,true);
    await tap(900,24); await checkGrid(all,true,true); await checkCursorGaps(36,true);
    await tap(900,24); await checkGrid(all,true);
    await tap(578,24); await tap(475,24); await checkGrid(all,true);
    console.log("PASS Zoom gaps with Y and X+Y, 1 to 36 readings across every wrap boundary, all labels and restored full grid.");

    // Removing a middle entry from a full list must never delete its final entry.
    await open(); await tile(2);
    const other=all.filter(id=>id!==2);
    await menu(other,true); await tile(2); other.push(2);
    await menu(other,true); await close();
    await math(); await open(); await tile(3,false);
    const off=other.filter(id=>id!==3);
    await menu(off,false); await tile(3,false); off.push(3);
    await menu(off,false); await close();
    await profile("save",4);
    await profile("read",2); await checkGrid(mixed,true);
    await profile("read",4); await expect(off,false,"Read slot 4");
    for(const [slot,ids,on] of [[2,mixed,true],[4,off,false]]){
      await profile("power",slot);
      await expect(ids,on,"Power-on selection "+slot);
      await page.reload(); await idle();
      assert.equal(await page.evaluate(()=>lastFrame.isoCRC),expected);
      await expect(ids,on,"Restart from slot "+slot);
    }
    await math(); await open(); await menu(off,true); await close();
    console.log("PASS full 24/36 removal, two independent saved orders, both power-on slots and dormant M flags.");
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
