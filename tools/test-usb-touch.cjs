// Mouse events on the real viewer drive the ISO's USB and GT911 code. The simulated
// USB controller and front-panel UI use separate ARM instances of the same image;
// their boundary is the native touch latch into the UI and the RGB565 scanout out.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {crc32} = require("node:zlib");
const {pathToFileURL} = require("node:url");
const {SnapshotProbe,TouchPoll} = require("./check-usb-snapshot.cjs");
const {installBridge,readCanvas565} = require("./test-usb-snapshot-e2e.cjs");
const {loadViewer} = require("./test-usb-viewer.cjs");
const {modName} = require("../firmware.json");
const root = path.resolve(__dirname,"..");
const output = path.resolve(process.argv[2] || path.join(root,"build/checks/usb-touch"));
const transport = process.argv[3] || "bulk";
assert.ok(["bulk","lossless"].includes(transport),"Use bulk or lossless for the tested stream");
const runtime = path.join(root,"local/tools/simulator");
const {chromium} = require(path.join(runtime,"playwright-core"));
const width = 1022, height = 600;

async function main() {
    await fs.mkdir(output,{recursive:true});
    const iso = await fs.readFile(path.join(root,"build/math",modName+".iso"));
    const crc = crc32(iso).toString(16).padStart(8,"0").toUpperCase();
    const browser = await chromium.launch({executablePath:path.join(runtime,"edge/msedge.exe"),
        headless:true,args:["--disable-background-networking","--no-first-run"]});
    try {
        const board = await browser.newPage({viewport:{width:1450,height:950}});
        await board.route(/^https?:\/\//i,route=>route.abort());
        await board.goto(pathToFileURL(path.join(root,"local/simulator/FDPOS_Tedval.html")).href);
        await board.waitForFunction(crc=>ready && lastFrame?.isoCRC===crc && !busy && !operation,crc,{timeout:90000});
        const worker = board.workers()[0];
        const usb = new SnapshotProbe(), touch = new TouchPoll(usb);
        const names = ["math_selected","math_zero_y","math_enabled","math_scale_uv"];
        const symbols = Object.fromEntries(names.map(name=>[name,usb.symbols.get(name)]));
        const state = () => worker.evaluate(s=>({
            menu:panel.menu().at(-1),math:panel.cpu.read(s.math_enabled,1),selected:panel.cpu.read(s.math_selected,1),
            zero:panel.cpu.read(s.math_zero_y),scale:panel.cpu.read(s.math_scale_uv),
            sourceZero:[panel.cpu.read(SYS+0x60),panel.cpu.read(SYS+0x120)],stop:panel.cpu.read(SYS+0x3c,1)
        }),symbols);
        const pixels = async () => Buffer.from(await worker.evaluate(()=>
            new Uint8Array(panel.cpu.m.buffer,LCD-RAM,W*H*2).toBase64()),"base64");
        // Prepare distinguishable inputs before bringing up the remote viewer.
        await worker.evaluate(async()=>{
            const ext=(hz,vpp)=>({route:"ext",wave:0,hz,vpp,phase:0,offset:0,duty:50});
            await handle({type:"settings",settings:{channels:[ext(40000,.48),ext(80000,.16)],
                cutoff:100000,filterType:"rc",q:1}});
        });
        usb.start();
        const viewer = await browser.newPage({viewport:{width:1180,height:890}});
        viewer.setDefaultTimeout(45000);
        const endpoint = {endpointNumber:1,direction:"in",type:"bulk",packetSize:512};
        let dirty = true, previousTime = Date.now(), captures = 0, remoteDowns = 0, physical = null;
        async function pollTouch() {
            const now = Date.now();
            const sample = touch.poll(physical,Math.max(17,now-previousTime));
            previousTime = now;
            if (!sample.edge && !sample.held) return;
            // Deliver the firmware's latched edge, origin, previous and current point,
            // not a fabricated browser event. Then run the stock UI dispatch and paint.
            await worker.evaluate(latch=>{
                const c=panel.cpu;
                for(let i=0;i<latch.length;i++) c.write(TOUCH+i,latch[i],1);
                for(const i of [20,21,23]) c.write(TOUCH+i,0,1);
                c.write(0x42e68cd8,Math.floor(performance.now()-panel.clockStart));
                c.run(0x40052098);
                panel.paint();
            },sample.latch);
            dirty = true;
        }
        let queue = Promise.resolve();
        function serial(fn) {
            const call = queue.then(fn);
            queue = call.catch(()=>{});
            return call;
        }
        await viewer.exposeFunction("armUsbIn",(setup,length)=>serial(async()=>{
            if (setup.request===0x41 || setup.request===0x46) {
                await pollTouch();
                if (dirty) {usb.setPixels(await pixels()); dirty=false;}
                captures++;
            }
            const result=usb.transfer(setup,length);
            if (setup.request>=0x80 && result[0]===1) {
                await pollTouch();
                if (setup.request<0x90) remoteDowns++;
            }
            return result.toString("base64");
        }));
        await viewer.exposeFunction("armUsbBulkIn",(ep,length)=>serial(()=>
            usb.transferBulk(ep,length).toString("base64")));
        await viewer.addInitScript(installBridge,endpoint);
        await loadViewer(viewer);
        await viewer.locator("#connect").click();
        if (transport === "bulk") {
            await viewer.locator("#debug").check();
            await viewer.locator("#transport").selectOption("bulk");
        }
        await viewer.locator("#stream").click();
        await viewer.waitForSelector("#screen[data-touch=active]");
        const screen=viewer.locator("#screen"), box=await screen.boundingBox();
        const at=(x,y)=>[box.x+(x+.5)*box.width/width,box.y+(y+.5)*box.height/height];
        const tap=(x,y)=>viewer.mouse.click(...at(x,y));
        async function until(label,read,predicate) {
            const deadline=Date.now()+15000;
            let value;
            while(Date.now()<deadline) {
                value=await read();
                if(predicate(value)) return value;
                await new Promise(resolve=>setTimeout(resolve,35));
            }
            throw Error(label+" timed out, latest: "+JSON.stringify(value)+"; viewer: "+await viewer.locator("#status").innerText());
        }
        const screenHash = async()=>crc32(await readCanvas565(screen));
        async function saveScreen(name) {
            const expected=await pixels();
            const expectedHash=crc32(expected);
            await until("scanout "+name,screenHash,actual=>actual===expectedHash);
            assert.ok((await readCanvas565(screen)).equals(expected),name+" RGB565 scanout differs");
            const png=await screen.evaluate(el=>el.toDataURL("image/png").split(",")[1]);
            await fs.writeFile(path.join(output,name+".png"),Buffer.from(png,"base64"));
        }
        const initial=await state();
        assert.equal(initial.math,0);
        await tap(157,24);
        const menu=await until("open Function",state,s=>s.menu>5 && s.menu!==initial.menu);
        await tap(440,260);
        await until("enable Math",state,s=>s.math===1 && s.menu===menu.menu);
        await saveScreen("remote-function");
        await tap(875,92);
        await until("close Function",state,s=>s.menu===initial.menu);
        await tap(987,34);
        await until("freeze acquisition",state,s=>s.stop===1);
        const before=await state(), target=before.zero+64;
        await viewer.mouse.move(...at(10,before.zero));
        await viewer.mouse.down();
        await viewer.mouse.move(...at(10,target));
        await until("drag M while held",state,s=>s.zero===target);
        await viewer.mouse.up();
        const moved=await until("released drag",state,s=>s.zero===target);
        assert.deepEqual(moved.sourceZero,before.sourceZero,"M drag moved a hardware channel");
        await viewer.mouse.move(...at(987,334)); await viewer.mouse.down();
        await until("1-second stationary hold selected M",state,s=>s.selected===1);
        await viewer.mouse.up();
        await tap(987,259);
        await until("change M scale after hold",state,s=>s.selected===1 && s.scale!==before.scale);
        await saveScreen("remote-math-scale");
        // A short CH click normally exits M. If a local Function tap interrupts the
        // remote press, only Function may activate, even after the host sends UP.
        const count=remoteDowns;
        await viewer.mouse.move(...at(987,334)); await viewer.mouse.down();
        await until("remote CH press delivered",async()=>remoteDowns,n=>n>count);
        await serial(async()=>{
            physical=[157,24];
            await pollTouch(); // cancellation at (0,0)
            await pollTouch(); // physical press
            physical=null;
            await pollTouch(); // physical release
        });
        await viewer.mouse.up();
        const local=await until("local Function tap preempted the mouse",state,s=>s.menu===menu.menu);
        assert.equal(local.selected,1,"Interrupted remote CH press was interpreted as a click");
        await viewer.locator("#stream").click();
        await viewer.waitForFunction(()=>!document.querySelector("#capture").disabled);
        await viewer.locator("#disconnect").click();
        assert.ok(captures>1);
        console.log("ISO "+crc+" over "+transport+": browser mouse opened Function, enabled Math, stopped acquisition, dragged only M by 64 pixels and held CH for M scale. Two returned RGB565 scanouts matched all "+(width*height)+" pixels.");
    } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
