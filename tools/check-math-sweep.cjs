// Execute the two live Roll call sites in the shipped ARM program. Only the
// cache flush and the stock label painter are isolated from the board model.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file));
// The project decoder also implements the ARM MLS used to reduce gain ratios.
const html = read("local/simulator/FDPOS_Tedval.html").toString();
const decoder = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = html.indexOf("class " + name + " ");
    const endLine = "globalThis." + name + "=" + name + ";";
    const end = html.indexOf(endLine, start);
    assert.ok(start !== -1 && end !== -1);
    vm.runInContext(html.slice(start, end + endLine.length), decoder);
}

const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const table = execFileSync(nm, ["-n", path.join(root, "build/math/math.elf")], {encoding: "utf8"});
function address(name) {
    const row = table.split(/\r?\n/).find(line => line.endsWith(" " + name));
    assert.ok(row, "Missing linked symbol " + name);
    return parseInt(row, 16);
}
const { modName } = JSON.parse(read("firmware.json"));
const image = read("build/math/" + modName + ".iso");
const ram = 0x40000000, sys = 0x40544e68;
const back = 0x41bfbf68, front = 0x41fb8fe8;
const buf = new ArrayBuffer(64 * 1024 * 1024);
new Uint8Array(buf).set(image.subarray(0x51020, 0xe6800));
const c = new decoder.DisplayCPU(new DataView(buf), new Map());
const set = (offset, value, width = 4) => c.write(sys + offset, value, width);
const get = (offset, width = 4) => c.read(sys + offset, width);
const wide = (offset, value) => c.m.setBigInt64(sys-ram+offset, BigInt(value), true);
const plane = base => new Uint16Array(buf, base - ram, 1022 * 600);
const panel = plane(back), lcd = plane(front);
const enableFlag = address("math_enabled"), scale = address("math_scale_uv");
const hiddenInputs = address("math_trace_hidden_mask");
const zero = 65, brown = 0xbbca, untouched = 0x1283;
const x0 = 4, y0 = 12, width = 64, height = 88;
const stop = g => { g.resumeAt = 0xfffffff0; };
c.hooks.set(0x400419a4, stop);  // following FPGA write in runtime_sweep_path
c.hooks.set(0x4003c534, stop);  // capture geometry follows the rearm markers
c.hooks.set(0x4003e6f4, () => {}); // frame cache clean
c.hooks.set(0x40024e14, () => {}); // stock markers have their own UI test

// R21 normally uses an artificial stack. Exercise the same addresses as the
// normal SVC frame; a bank guard catches an out-of-range scratch frame.
const svcTop = 0x42fe8d28, svcFloor = 0x42ee8d28, trampoline = 0x40000000;
let target, lowStack = svcTop;
c.hooks.set(trampoline, g => { g.r[13] = svcTop - 40; g.resumeAt = target; });
const writeGuest = c.write.bind(c);
c.write = (a,v,w) => {
    if (a >= svcFloor - 65536 && a < svcTop) {
        assert.ok(a >= svcFloor + 4096, "Roll paint ran into the SVC stack floor");
        lowStack = Math.min(lowStack, a);
    }
    return writeGuest(a,v,w);
};
function runAt(pc) { target = pc; c.run(trampoline); }

set(4,x0,2); set(6,y0,2); set(8,width,2); set(10,height,2);
set(0x0c,width/2,2); set(0x1c,10,2); set(0x1c0,64);
set(0x3e,1,1); set(0x102,1,1); set(0x28,1,1); set(0x1b1,2,1);
set(0x2b0,128); set(0x38c,64); set(0x454,128); set(0x558,2);
set(0x5f4,1,2); set(0x5f8,2); set(0x6f4,8,2);
wide(0x530,1e9); wide(0x590,2e7);
for (const g of [0x50,0x58,0x110,0x118]) set(g,1e5);
for (const z of [0x60,0x64,0x120,0x124]) set(z,32);
for (let i=0;i<128;++i) {
    c.write(0x42ac7cf4+2*i,64*37,2);
    c.write(0x42b29f44+2*i,64*34,2);
}
c.write(0x40095498,back);
c.write(address("math_zero_y"),zero);
c.write(scale,1e5);
c.write(address("math_operation"),1,1); // CH1 - CH2 = +3 display pixels
c.run(0x4005db9c);
const palette = new Set(new Uint16Array(buf,0x42e47b8c-ram,193));
const clear = () => { panel.fill(untouched); lcd.fill(untouched); };
function prepare(old,step,samples,gate) {
    set(0x700,old); set(0x6fc,samples); set(0x708,gate);
    set(0x6f6,step*2,2); set(0x6f8,step,2); set(0x56c,old);
}
function tick(old,step,samples,gate) {
    prepare(old,step,samples,gate);
    runAt(0x400419a0);
    const visible = samples >= gate;
    assert.equal(get(0x6fc), samples + step*2, "Completed Q6 prefix");
    assert.equal(get(0x700), old + (visible ? step : 0), "Stock sweep cursor");
    assert.equal(get(0x56c), old + (visible ? step : 0), "Stock screen counter");
    assert.equal(get(0x704), (samples+step*2)%2, "Next capture bank offset");
}
function checkStrip(on,old,step,row) {
    const last = Math.min(x0+old+step,x0+width-1);
    for(let x=0;x<1022;x++) {
        const color=lcd[row*1022+x];
        if (x<=x0+old || x>last) assert.equal(color,untouched,"Unexpected LCD column " + x);
        else if (on) assert.ok(palette.has(color),"Missing heat at column " + x);
        else assert.equal(color,rollBrown,"Missing brown M at column " + x);
    }
}
// The factory live sweep uses a fixed pedestal of 16. In particular,
// a slider change must never stripe the 1- and 2-column partial updates.
function solidInk(base) {
    const level = 37 + base;
    return (level >> 1) << 11 | Math.round(level*30/46) << 5 | Math.round(level*10/46);
}
const render = address("math_render"), operation = address("math_operation");
const rollBrown = solidInk(16);
for (const on of [false,true]) for (const light of [0,50,100]) {
    set(0x654, light, 1);
    clear(); c.write(enableFlag,1,1); set(0x653,Number(on),1);
    tick(0,2,0,5);
    assert.ok(lcd.every(pixel => pixel===untouched),"Pre-trigger part presented");
    // Probe the curve beyond the 100 mV marker text and its black halo.
    // check-label-markers.cjs compares each strip inside that text.
    tick(59,2,124,5); checkStrip(on,59,2,zero-3);
    clear(); tick(59,1,124,3); checkStrip(on,59,1,zero-3);
    clear(); tick(width-2,2,126,5); checkStrip(on,width-2,2,zero-3);
    clear(); tick(width-1,2,126,5);
    assert.ok(lcd.every(pixel => pixel===untouched),"Right grid border was painted");
    clear(); set(0x3e,0,1); set(0x102,0,1);
    tick(59,2,124,5); checkStrip(on,59,2,zero);
    set(0x3e,1,1); set(0x102,1,1);
}
for (const [enabled,xy,freeze] of [[0,0,0],[1,1,0],[1,0,1]]) {
    clear(); c.write(enableFlag,enabled,1); set(0x652,xy,1); c.write(0x42e68bc7,freeze,1);
    tick(27,2,80,5);
    assert.ok(lcd.every(pixel=>pixel===untouched),"Stock-only Roll path presented Math");
}
clear(); set(0x652,0,1); c.write(0x42e68bc7,0,1); c.write(enableFlag,1,1);
runAt(0x4003c530);
assert.equal(panel[zero*1022+x0+1],brown,"The rearm repaint lost M's left tag");
tick(0,2,6,5);
assert.equal(lcd[zero*1022+x0+1],brown,"The live strip overwrote M's tag");
console.log("PASS live ARM Roll: partial 1/2-column scanout, stock counters, clipping, both palettes, disabled inputs, tags and SVC stack (observed "+(svcTop-lowStack)+" bytes).");

// A live CH or M crossing must not erase the eye. Start each strip with
// overwritten pixels in both buffers and inspect the actual scanout.
const eyeY = y0 + height - 32 - 1, eyeX = 29;
for (const math of [0,1]) for (const step of [1,2]) {
    clear(); c.write(enableFlag,math,1); c.write(hiddenInputs,1,1);
    c.write(address("math_zero_y"),eyeY+3); // the difference crosses the pupil
    tick(eyeX-x0-1,step,80,5);
    for (let x=eyeX-1; x<=eyeX+step; ++x) {
        const expected = x>=eyeX && x<eyeX+step ? 0x8802 : untouched;
        for (const surface of [panel,lcd])
            assert.equal(surface[eyeY*1022+x],expected,"Roll must restore just the completed eye columns");
    }
}
c.write(address("math_zero_y"),zero); c.write(hiddenInputs,0,1);
console.log("PASS hidden marker on 1/2-column Roll crossings with and without M.");

// Compare both real rasterizers against the voltage result, including stale
// nonzero ADC words in disabled inputs. Choose distinct electrical zeros and
// three different V/div settings so a discarded gain ratio changes the row.
set(0x28,0,1); set(0x3c,0,1);
set(0x653,0,1); set(0x3e,0,1); set(0x102,0,1);
for (const stopped of [0,1]) {
    set(0x3c,stopped,1);
    // STOP after a live sweep has to return to the ordinary brightness ramp.
    set(0x28,stopped,1);
    let previous = 0;
    for (let light=0;light<=100;light++) {
        set(0x654,light,1); clear(); runAt(render);
        const ink=panel[zero*1022+x0+50];
        const base=2+Math.floor(Math.floor(Math.sqrt(light))*light*22/1000);
        assert.equal(ink,solidInk(base),"Solid M at "+light+"%, STOP="+stopped);
        assert.ok(ink>=previous && ink>0);
        if (light===50) assert.equal(ink,brown);
        previous=ink;
    }
}
set(0x654,50,1); set(0x28,0,1); set(0x3c,0,1);
console.log("PASS solid Waveform light: all 101 settings in RUN and after stopping Roll.");
for (const o of [0x50,0x58]) set(o,500000);
for (const o of [0x110,0x118]) set(o,200000);
for (const o of [0x60,0x64]) set(o,53);
for (const o of [0x120,0x124]) set(o,38);
c.write(scale,1000000);
for (const [source1,source2] of [[16,-25],[-14,20]]) {
    for (let i=0; i<128; ++i) {
        c.write(0x42ac7cf4+2*i,64*(53+source1),2);
        c.write(0x42b29f44+2*i,64*(38+source2),2);
    }
    for (let mask=0; mask<4; ++mask) {
        set(0x3e,mask&1,1); set(0x102,mask>>1,1);
        const a = mask&1 ? source1*0.5 : 0, b = mask&2 ? source2*0.2 : 0;
        for (const [op,value] of [a+b,a-b,b-a].entries()) {
            const row = zero-value;
            c.write(operation,op,1);
            for (const hidden of [0,1,2,3]) for (const thermal of [0,1]) {
                c.write(hiddenInputs,hidden,1);
                clear(); set(0x653,thermal,1); runAt(render);
                for (const x of [x0+9,x0+31,x0+50]) {
                    const rows = [];
                    for (let y=y0; y<y0+height; ++y) {
                        const pixel = panel[y*1022+x];
                        if (pixel===untouched) continue;
                        assert.ok(thermal ? palette.has(pixel) : pixel===brown);
                        rows.push(y);
                    }
                    assert.deepEqual(rows,thermal ? [row-1,row,row+1] : [row],
                        "Signed DC: physical="+mask+" hidden="+hidden+" op="+op+" heat="+thermal+" x="+x);
                }
            }
        }
    }
}
console.log("PASS 24 signed DC results at three independent V/div settings, full capture: three Math operations, four physical enable masks, four trace visibility masks, both rasterizers (192 frames).");
